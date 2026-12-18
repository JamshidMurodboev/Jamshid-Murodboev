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
        await sendTelegramMessage(
          chatId,
          "Assalomu alaykum! 👋\n\nBotga ulanish uchun o'qituvchingizdan maxsus kod oling va <b>/start KOD</b> ko'rinishida yuboring.",
        );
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
        `✅ Tabriklaymiz, <b>${student.fullName}</b>! Hisobingiz muvaffaqiyatli bog'landi.\n\nQuyidagi tugma orqali holatингizni ko'rishingiz mumkin.`,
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
    },
  });

  if (!student) {
    await sendTelegramMessage(chatId, "❌ Hisobingiz topilmadi. /start KOD orqali bog'lang.");
    return;
  }

  const lines: string[] = [`📋 <b>${student.fullName} — Holat</b>\n`];

  // ── Pending tasks ──────────────────────────────────────────────────────────
  const pendingTasks: string[] = [];
  for (const mark of student.marks) {
    if (!mark.lesson.assignmentCount || mark.lesson.assignmentCount === 0) continue;
    const fields = ["assignment", "assignment2", "assignment3"].slice(0, mark.lesson.assignmentCount) as (keyof typeof mark)[];
    const hasSubmitted = fields.every((f) => mark[f] !== null && mark[f] !== undefined);
    if (!hasSubmitted) {
      const lessonName = mark.lesson.title ?? `Dars ${mark.lesson.number}`;
      const due = mark.lesson.dueDate ? ` (Muddat: ${formatDate(mark.lesson.dueDate)})` : "";
      pendingTasks.push(`• ${lessonName}${due}`);
    }
  }

  if (pendingTasks.length > 0) {
    lines.push(`📌 <b>Bajarilmagan vazifalar (${pendingTasks.length}):</b>`);
    lines.push(...pendingTasks.slice(0, 10));
    if (pendingTasks.length > 10) lines.push(`  ... va yana ${pendingTasks.length - 10} ta`);
    lines.push("");
  } else {
    lines.push("✅ <b>Barcha vazifalar bajarilgan!</b>\n");
  }

  // ── Payment balance ────────────────────────────────────────────────────────
  const totalDue = student.payments.reduce((s, p) => s + p.amountDue, 0);
  const totalPaid = student.payments.reduce((s, p) => s + p.amountPaid, 0);
  const balance = totalDue - totalPaid;

  lines.push("💳 <b>To'lov holati:</b>");
  if (totalDue === 0) {
    lines.push("• To'lov ma'lumoti yo'q");
  } else {
    lines.push(`• Jami: ${formatCurrency(totalDue)}`);
    lines.push(`• To'langan: ${formatCurrency(totalPaid)}`);
    lines.push(`• Qoldiq: <b>${formatCurrency(balance)}</b>`);

    const nextPending = student.payments.find((p) => p.status !== "PAID");
    if (nextPending) {
      lines.push(`• Keyingi muddat: ${formatDate(nextPending.dueDate)}`);
    }
  }
  lines.push("");

  // ── Attendance ─────────────────────────────────────────────────────────────
  let attended = 0, missed = 0, excused = 0;
  const missedLessons: string[] = [];
  const excusedLessons: string[] = [];

  for (const mark of student.marks) {
    if (!mark.lesson) continue;
    const name = mark.lesson.title ?? `Dars ${mark.lesson.number}`;
    if (mark.attendance === "done") attended++;
    else if (mark.attendance === "missed") { missed++; missedLessons.push(`${name} (${formatDate(mark.lesson.dueDate ?? null)})`); }
    else if (mark.attendance === "excused") { excused++; excusedLessons.push(`${name} (${formatDate(mark.lesson.dueDate ?? null)})`); }
  }

  lines.push("📅 <b>Davomat:</b>");
  lines.push(`• Qatnashgan: ${attended} ta`);
  lines.push(`• Qoldirilgan: ${missed} ta`);
  lines.push(`• Uzurli: ${excused} ta`);

  if (missedLessons.length > 0) {
    lines.push(`\n<i>Qoldirilgan darslar:</i>`);
    lines.push(...missedLessons.slice(0, 5).map((l) => `  — ${l}`));
    if (missedLessons.length > 5) lines.push(`  ... va yana ${missedLessons.length - 5} ta`);
  }
  if (excusedLessons.length > 0) {
    lines.push(`\n<i>Uzurli sabablar:</i>`);
    lines.push(...excusedLessons.slice(0, 5).map((l) => `  — ${l}`));
    if (excusedLessons.length > 5) lines.push(`  ... va yana ${excusedLessons.length - 5} ta`);
  }

  lines.push("\n📩 Topshiriqlarni @jamshid_bilan ga yuboring.");

  await sendTelegramMessage(chatId, lines.join("\n"), STATUS_BUTTON_KEYBOARD);
}
