import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendTelegramMessage, answerCallbackQuery, STATUS_BUTTON_KEYBOARD } from "@/lib/telegram";
import { formatDate, formatCurrency } from "@/lib/utils";

// Telegram sends updates as POST to the webhook URL
export async function POST(req: Request) {
  try {
    const update = await req.json();

    // Handle callback queries (button presses)
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message.chat.id);
      await answerCallbackQuery(cq.id);

      if (cq.data === "my_status") {
        await sendStudentStatus(chatId);
      }
      return NextResponse.json({ ok: true });
    }

    const message = update.message;
    if (!message?.text) return NextResponse.json({ ok: true });

    const chatId = String(message.chat.id);
    const text: string = message.text.trim();

    // /start <token> — link student to this Telegram account
    if (text.startsWith("/start")) {
      const parts = text.split(" ");
      const token = parts[1]?.trim();

      if (!token) {
        // Check if already linked — if so, just show the menu
        const linked = await db.student.findFirst({ where: { telegramChatId: chatId } });
        if (linked) {
          await sendTelegramMessage(
            chatId,
            `Assalomu alaykum, <b>${linked.fullName}</b>! 👋\n\nSiz allaqachon tizimga ulangansiz. Holatini ko'rish uchun quyidagi tugmani bosing.`,
            STATUS_BUTTON_KEYBOARD,
          );
        } else {
          await sendTelegramMessage(
            chatId,
            "Assalomu alaykum! 👋\n\nBotga ulanish uchun o'qituvchingizdan maxsus kod oling va <b>/start KOD</b> ko'rinishida yuboring.",
          );
        }
        return NextResponse.json({ ok: true });
      }

      const student = await db.student.findUnique({ where: { linkToken: token } });
      if (!student) {
        await sendTelegramMessage(chatId, "❌ Kod noto'g'ri yoki muddati o'tgan. O'qituvchingizdan yangi kod so'rang.");
        return NextResponse.json({ ok: true });
      }

      // Check if this Telegram already linked to another student
      const existing = await db.student.findFirst({ where: { telegramChatId: chatId } });
      if (existing && existing.id !== student.id) {
        await sendTelegramMessage(chatId, "⚠️ Bu Telegram akkount allaqachon boshqa talabaga bog'langan.");
        return NextResponse.json({ ok: true });
      }

      await db.student.update({
        where: { id: student.id },
        data: { telegramChatId: chatId, linkToken: null },
      });

      await sendTelegramMessage(
        chatId,
        `✅ Tabriklaymiz, <b>${student.fullName}</b>! Hisobingiz muvaffaqiyatli bog'landi.\n\nQuyidagi tugma orqali holatingizni ko'rishingiz mumkin.`,
        STATUS_BUTTON_KEYBOARD,
      );
      return NextResponse.json({ ok: true });
    }

    // Any other message — if student is linked, show menu; else prompt to link
    const student = await db.student.findFirst({ where: { telegramChatId: chatId } });
    if (student) {
      await sendTelegramMessage(
        chatId,
        `Salom, <b>${student.fullName}</b>! 👋\n\nHolatингizni ko'rish uchun quyidagi tugmani bosing.`,
        STATUS_BUTTON_KEYBOARD,
      );
    } else {
      await sendTelegramMessage(
        chatId,
        "Salom! Botdan foydalanish uchun avval hisobingizni bog'lang.\n\nO'qituvchingizdan maxsus kod olib, <b>/start KOD</b> yuboring.",
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Webhook error:", err);
    return NextResponse.json({ ok: true });
  }
}

async function sendStudentStatus(chatId: string) {
  const student = await db.student.findFirst({
    where: { telegramChatId: chatId },
    include: {
      payments: { orderBy: { dueDate: "asc" } },
      marks: {
        include: { lesson: { select: { number: true, title: true, dueDate: true, assignmentCount: true } } },
      },
      discountType: true,
      package: { select: { id: true, name: true, listPrice: true } },
    },
  });

  if (!student) {
    await sendTelegramMessage(chatId, "❌ Hisobingiz topilmadi. /start KOD orqali bog'lang.");
    return;
  }

  const lines: string[] = [`📋 <b>${student.fullName} — Holat</b>\n`];

  // ── Assignments breakdown ──────────────────────────────────────────────────
  type AssignRow = { lesson: string; fields: string[] };
  const assignMissed: AssignRow[] = [];
  const assignExcused: AssignRow[] = [];
  const assignPending: string[] = [];

  const fieldLabel = (f: string) =>
    f === "assignment" ? "Topshiriq" : f === "assignment2" ? "Topshiriq 2" : "Topshiriq 3";

  for (const mark of student.marks) {
    if (!mark.lesson.assignmentCount || mark.lesson.assignmentCount === 0) continue;
    const fields = ["assignment", "assignment2", "assignment3"].slice(0, mark.lesson.assignmentCount);
    const lessonName = mark.lesson.title ?? `Dars ${mark.lesson.number}`;
    const due = mark.lesson.dueDate ? ` (${formatDate(mark.lesson.dueDate)})` : "";

    const missed = fields.filter((f) => (mark as Record<string, unknown>)[f] === "missed");
    const excused = fields.filter((f) => (mark as Record<string, unknown>)[f] === "excused");
    const notDone = fields.filter((f) => {
      const v = (mark as Record<string, unknown>)[f];
      return v === null || v === undefined;
    });

    if (missed.length > 0) assignMissed.push({ lesson: `${lessonName}${due}`, fields: missed.map(fieldLabel) });
    if (excused.length > 0) assignExcused.push({ lesson: `${lessonName}${due}`, fields: excused.map(fieldLabel) });
    if (notDone.length > 0) assignPending.push(`• ${lessonName}${due} — ${notDone.map(fieldLabel).join(", ")}`);
  }

  if (assignMissed.length === 0 && assignExcused.length === 0 && assignPending.length === 0) {
    lines.push("✅ <b>Barcha vazifalar bajarilgan!</b>\n");
  } else {
    if (assignMissed.length > 0) {
      lines.push(`❌ <b>Qoldirilgan topshiriqlar (${assignMissed.length}):</b>`);
      assignMissed.slice(0, 8).forEach((r) => lines.push(`  • ${r.lesson} — ${r.fields.join(", ")}`));
      if (assignMissed.length > 8) lines.push(`  ... va yana ${assignMissed.length - 8} ta`);
      lines.push("");
    }
    if (assignExcused.length > 0) {
      lines.push(`⚠️ <b>Uzurli topshiriqlar (${assignExcused.length}):</b>`);
      assignExcused.slice(0, 8).forEach((r) => lines.push(`  • ${r.lesson} — ${r.fields.join(", ")}`));
      if (assignExcused.length > 8) lines.push(`  ... va yana ${assignExcused.length - 8} ta`);
      lines.push("");
    }
    if (assignPending.length > 0) {
      lines.push(`📌 <b>Topshirilmagan vazifalar (${assignPending.length}):</b>`);
      assignPending.slice(0, 8).forEach((l) => lines.push(`  ${l}`));
      if (assignPending.length > 8) lines.push(`  ... va yana ${assignPending.length - 8} ta`);
      lines.push("");
    }
  }

  // ── Payment balance ────────────────────────────────────────────────────────
  const sumAmountDue = student.payments.reduce((s, p) => s + p.amountDue, 0);
  const totalDue = student.package?.listPrice ?? sumAmountDue;
  const totalPaid = student.payments.reduce((s, p) => s + p.amountPaid, 0);

  // Compute discount amount using listPrice as base (not amountDue which may already be discounted)
  let discountAmt = 0;
  if (student.discountType?.isPercentage) {
    discountAmt = student.discountAmount ?? Math.round((totalDue * student.discountType.discountValue) / 100);
  } else if (student.discountAmount) {
    discountAmt = student.discountAmount;
  }
  const effectiveDue = Math.max(0, totalDue - discountAmt);
  const balance = Math.max(0, effectiveDue - totalPaid);

  lines.push("💳 <b>To'lov holati:</b>");
  if (totalDue === 0) {
    lines.push("• To'lov ma'lumoti yo'q");
  } else {
    lines.push(`• Jami: ${formatCurrency(totalDue)}`);
    if (discountAmt > 0) {
      const name = student.discountType?.name ?? "Chegirma";
      const pctStr = student.discountType?.isPercentage ? ` (${student.discountType.discountValue}%)` : "";
      lines.push(`• Chegirma: ${name}${pctStr} — −${formatCurrency(discountAmt)}`);
      lines.push(`• To'lash kerak: ${formatCurrency(effectiveDue)}`);
    }
    lines.push(`• To'langan: ${formatCurrency(totalPaid)}`);
    lines.push(`• Qoldiq: <b>${formatCurrency(balance)}</b>`);

    const nextPending = student.payments.find((p) => p.status !== "PAID");
    if (nextPending) {
      lines.push(`• To'lov uchun oxirgi muddat: ${formatDate(nextPending.dueDate)}`);
    }
  }
  lines.push("");

  // ── Attendance ─────────────────────────────────────────────────────────────
  let attended = 0, missedCount = 0, excusedCount = 0;
  const missedLessons: string[] = [];
  const excusedLessons: string[] = [];

  for (const mark of student.marks) {
    if (!mark.lesson) continue;
    const name = mark.lesson.title ?? `Dars ${mark.lesson.number}`;
    const dateStr = formatDate(mark.lesson.dueDate ?? null);
    if (mark.attendance === "done") attended++;
    else if (mark.attendance === "missed") { missedCount++; missedLessons.push(`${name} (${dateStr})`); }
    else if (mark.attendance === "excused") { excusedCount++; excusedLessons.push(`${name} (${dateStr})`); }
  }

  lines.push("📅 <b>Davomat:</b>");
  lines.push(`• Qatnashgan: ${attended} ta`);
  lines.push(`• Qoldirilgan: ${missedCount} ta`);
  lines.push(`• Uzurli: ${excusedCount} ta`);

  if (missedLessons.length > 0) {
    lines.push("");
    lines.push(`❌ <b>Qoldirilgan darslar (${missedLessons.length}):</b>`);
    missedLessons.slice(0, 6).forEach((l) => lines.push(`  — ${l}`));
    if (missedLessons.length > 6) lines.push(`  ... va yana ${missedLessons.length - 6} ta`);
  }
  if (excusedLessons.length > 0) {
    lines.push("");
    lines.push(`⚠️ <b>Uzurli darslar (${excusedLessons.length}):</b>`);
    excusedLessons.slice(0, 6).forEach((l) => lines.push(`  — ${l}`));
    if (excusedLessons.length > 6) lines.push(`  ... va yana ${excusedLessons.length - 6} ta`);
  }

  // ── Threshold warnings ─────────────────────────────────────────────────────
  const warnings: string[] = [];
  if (assignExcused.length >= 2)
    warnings.push(`⚠️ Sizda <b>${assignExcused.length} ta uzurli topshiriq</b> bor — o'qituvchi bilan gaplashing!`);
  if (missedCount >= 2)
    warnings.push(`🚨 Sizda <b>${missedCount} ta qoldirilgan dars</b> bor — davomat yaxshilanishi kerak!`);

  if (warnings.length > 0) {
    lines.push("\n" + "─".repeat(28));
    lines.push("🔔 <b>Diqqat:</b>");
    warnings.forEach((w) => lines.push(`  ${w}`));
  }

  const settingsRows = await db.appSetting.findMany({ where: { key: "teacher_handle" } });
  const teacherHandle = settingsRows[0]?.value ?? "@jamshid_bilan";
  lines.push(`\n📩 Topshiriqlarni ${teacherHandle} ga yuboring.`);

  await sendTelegramMessage(chatId, lines.join("\n"), STATUS_BUTTON_KEYBOARD);
}
