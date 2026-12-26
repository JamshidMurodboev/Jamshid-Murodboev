import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendTelegramMessage, answerCallbackQuery, STATUS_BUTTON_KEYBOARD } from "@/lib/telegram";
import { formatDate, formatCurrency } from "@/lib/utils";
import { effectiveDue } from "@/lib/payment-utils";

// Telegram sends updates as POST to the webhook URL
export async function POST(req: Request) {
  try {
    // Verify the request came from Telegram using the shared secret token
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (expectedSecret) {
      const incoming = req.headers.get("x-telegram-bot-api-secret-token");
      if (incoming !== expectedSecret) {
        return new Response(null, { status: 401 });
      }
    }

    const update = await req.json();

    // Handle callback queries (button presses)
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message.chat.id);
      await answerCallbackQuery(cq.id);

      if (cq.data === "my_status") {
        await sendStudentStatus(chatId, {});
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

    // /admin PASSWORD — owner authentication
    if (text.startsWith("/admin")) {
      const parts = text.split(" ");
      const password = parts[1]?.trim();
      const ownerRows = await db.appSetting.findMany({ where: { key: { in: ["owner_code", "owner_chat_id"] } } });
      const ownerCode = ownerRows.find((r) => r.key === "owner_code")?.value;
      const ownerChatId = ownerRows.find((r) => r.key === "owner_chat_id")?.value;

      if (!ownerCode) {
        await sendTelegramMessage(chatId, "⚙️ Owner kodi hali sozlanmagan. CRM da Settings → owner_code ni kiriting.");
        return NextResponse.json({ ok: true });
      }

      if (password === ownerCode) {
        // Save this chat as owner
        await db.appSetting.upsert({ where: { key: "owner_chat_id" }, update: { value: chatId }, create: { key: "owner_chat_id", value: chatId } });
        await sendTelegramMessage(chatId, "✅ <b>Owner sifatida tasdiqlandi!</b>\n\nMavjud buyruqlar:\n• /stats — umumiy statistika\n• /overdue — to'lovi qolgan talabalar\n• /broadcast MATN — barcha talabaga xabar yuborish");
      } else if (chatId === ownerChatId) {
        await sendOwnerMenu(chatId);
      } else {
        await sendTelegramMessage(chatId, "❌ Noto'g'ri kod.");
      }
      return NextResponse.json({ ok: true });
    }

    // /myid — returns the sender's Telegram chat ID
    if (text === "/myid") {
      await sendTelegramMessage(chatId, `Sizning Telegram Chat ID: <code>${chatId}</code>`);
      return NextResponse.json({ ok: true });
    }

    // Owner commands
    const ownerChatSetting = await db.appSetting.findFirst({ where: { key: "owner_chat_id" } });
    if (ownerChatSetting?.value === chatId) {
      if (text === "/stats") { await sendOwnerStats(chatId); return NextResponse.json({ ok: true }); }
      if (text === "/overdue") { await sendOverdueList(chatId); return NextResponse.json({ ok: true }); }
      if (text.startsWith("/broadcast ")) {
        const msg = text.slice("/broadcast ".length).trim();
        if (msg) { await broadcastToStudents(chatId, msg); }
        else { await sendTelegramMessage(chatId, "Foydalanish: /broadcast MATN"); }
        return NextResponse.json({ ok: true });
      }
      if (text === "/menu") { await sendOwnerMenu(chatId); return NextResponse.json({ ok: true }); }
      if (text.startsWith("/linkuser")) {
        const parts = text.split(" ");
        const email = parts[1]?.trim();
        const targetChatId = parts[2]?.trim();
        if (!email || !targetChatId) {
          await sendTelegramMessage(chatId, "❌ Format: /linkuser EMAIL CHATID\nMisol: /linkuser admin@email.com 123456789");
        } else {
          const user = await db.user.findUnique({ where: { email } });
          if (!user) {
            await sendTelegramMessage(chatId, `❌ ${email} email bilan foydalanuvchi topilmadi.`);
          } else {
            await db.user.update({ where: { email }, data: { telegramChatId: targetChatId } });
            await sendTelegramMessage(chatId, `✅ <b>${user.name || user.email}</b> foydalanuvchisining Telegram bog'landi.\nChat ID: <code>${targetChatId}</code>`);
          }
        }
        return NextResponse.json({ ok: true });
      }
    }

    // Any other message — keyword shortcuts or fallback to status button
    const student = await db.student.findFirst({ where: { telegramChatId: chatId } });
    if (student) {
      const lc = text.toLowerCase();
      const isPayment = /to['']lov|tolov|pay|pul|qarzdor|qarz/.test(lc);
      const isAssignment = /topshiriq|vazifa|homework|dars|task/.test(lc);
      const isAttendance = /davomat|qatnash|attend|darsda/.test(lc);
      const isGreeting = /^(rahmat|ok|yaxshi|zo['']r|super|tushund|ha|thanks|good)/.test(lc);

      if (isGreeting) {
        await sendTelegramMessage(chatId, `Marhamat, <b>${student.fullName}</b>! 😊\n\nBoshqa savollar bo'lsa yozing.`, STATUS_BUTTON_KEYBOARD);
      } else if (isPayment || isAssignment || isAttendance) {
        await sendStudentStatus(chatId, {
          payment: isPayment,
          assignment: isAssignment,
          attendance: isAttendance,
        });
      } else {
        await sendTelegramMessage(
          chatId,
          `Salom, <b>${student.fullName}</b>! 👋\n\nHolatingizni ko'rish uchun quyidagi tugmani bosing.`,
          STATUS_BUTTON_KEYBOARD,
        );
      }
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

interface StatusFilter { payment?: boolean; assignment?: boolean; attendance?: boolean }

async function sendStudentStatus(chatId: string, filter: StatusFilter = {}) {
  // Empty filter = show all sections
  const showAll = !filter.payment && !filter.assignment && !filter.attendance;
  const showPayment = showAll || filter.payment;
  const showAssignment = showAll || filter.assignment;
  const showAttendance = showAll || filter.attendance;
  const student = await db.student.findFirst({
    where: { telegramChatId: chatId },
    include: {
      payments: { orderBy: { dueDate: "asc" } },
      marks: {
        include: { lesson: { select: { number: true, title: true, dueDate: true, dueDate2: true, dueDate3: true, assignmentCount: true } } },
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

  const fieldDue = (f: string, lesson: { dueDate: Date | null; dueDate2: Date | null; dueDate3: Date | null }) => {
    const d = f === "assignment" ? lesson.dueDate : f === "assignment2" ? lesson.dueDate2 : lesson.dueDate3;
    return d ? ` (muddat: ${formatDate(d)})` : "";
  };

  for (const mark of student.marks) {
    if (!mark.lesson.assignmentCount || mark.lesson.assignmentCount === 0) continue;
    const fields = ["assignment", "assignment2", "assignment3"].slice(0, mark.lesson.assignmentCount);
    const lessonName = mark.lesson.title ?? `Dars ${mark.lesson.number}`;

    const missed = fields.filter((f) => (mark as Record<string, unknown>)[f] === "missed");
    const excused = fields.filter((f) => (mark as Record<string, unknown>)[f] === "excused");
    const notDone = fields.filter((f) => {
      const v = (mark as Record<string, unknown>)[f];
      return v === null || v === undefined;
    });

    if (missed.length > 0) assignMissed.push({ lesson: lessonName, fields: missed.map((f) => `${fieldLabel(f)}${fieldDue(f, mark.lesson)}`) });
    if (excused.length > 0) assignExcused.push({ lesson: lessonName, fields: excused.map((f) => `${fieldLabel(f)}${fieldDue(f, mark.lesson)}`) });
    if (notDone.length > 0) assignPending.push(`• ${lessonName} — ${notDone.map((f) => `${fieldLabel(f)}${fieldDue(f, mark.lesson)}`).join(", ")}`);
  }

  // ── Assignments section ────────────────────────────────────────────────────
  if (showAssignment) {
    if (assignPending.length > 0) {
      lines.push("📚 <b>Bajarilishi kerak bo'lgan topshiriqlar:</b>");
      assignPending.slice(0, 8).forEach((l) => lines.push(`  ${l}`));
      if (assignPending.length > 8) lines.push(`  ... va yana ${assignPending.length - 8} ta`);
      lines.push("");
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
    }
  }

  // ── Payment balance ────────────────────────────────────────────────────────
  const sumAmountDue = student.payments.reduce((s, p) => s + p.amountDue, 0);
  const totalDue = student.package?.listPrice ?? sumAmountDue;
  const totalPaid = student.payments.reduce((s, p) => s + p.amountPaid, 0);

  let discountAmt = 0;
  if (student.discountType?.isPercentage) {
    discountAmt = student.discountAmount ?? Math.round((totalDue * student.discountType.discountValue) / 100);
  } else if (student.discountAmount) {
    discountAmt = student.discountAmount;
  }
  const effectiveDue = Math.max(0, totalDue - discountAmt);
  const balance = Math.max(0, effectiveDue - totalPaid);

  if (showPayment) {
    lines.push("💳 <b>To'lov holati:</b>");
    if (totalDue === 0) {
      lines.push("• To'lov ma'lumoti yo'q");
    } else {
      lines.push(`• Jami: ${formatCurrency(totalDue)}`);
      if (discountAmt > 0) {
        lines.push(`• Chegirma: −${formatCurrency(discountAmt)}`);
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
  }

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

  if (showAttendance) {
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
  }

  // ── Threshold warnings (only on full status) ──────────────────────────────
  if (showAll) {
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
  }

  const settingsRows = await db.appSetting.findMany({ where: { key: "teacher_handle" } });
  const teacherHandle = settingsRows[0]?.value ?? "@jamshid_bilan";
  lines.push(`\n📩 Topshiriqlarni ${teacherHandle} ga yuboring.`);

  await sendTelegramMessage(chatId, lines.join("\n"), STATUS_BUTTON_KEYBOARD);
}

async function sendOwnerStats(chatId: string) {
  const [totalStudents, linkedStudents, payments] = await Promise.all([
    db.student.count(),
    db.student.count({ where: { telegramChatId: { not: null } } }),
    db.payment.findMany(),
  ]);
  const totalPaid = payments.reduce((s, p) => s + p.amountPaid, 0);
  const totalDue = payments.reduce((s, p) => s + p.amountDue, 0);
  const totalBalance = Math.max(0, totalDue - totalPaid);

  const lines = [
    "📊 <b>Umumiy statistika</b>\n",
    `👨‍🎓 Jami talabalar: <b>${totalStudents}</b>`,
    `📱 Telegram ulangan: <b>${linkedStudents}</b>`,
    "",
    "💰 <b>To'lovlar:</b>",
    `• Jami to'lash kerak: ${formatCurrency(totalDue)}`,
    `• To'langan: ${formatCurrency(totalPaid)}`,
    `• Qoldiq: <b>${formatCurrency(totalBalance)}</b>`,
  ];
  await sendTelegramMessage(chatId, lines.join("\n"));
}

async function sendOverdueList(chatId: string) {
  const payments = await db.payment.findMany({
    where: { status: { not: "PAID" }, amountDue: { gt: 0 } },
    include: { student: { select: { fullName: true, telegramChatId: true, discountAmount: true, package: { select: { listPrice: true } } } } },
    orderBy: { dueDate: "asc" },
  });

  const unpaid = payments.filter((p) => {
    const effDue = effectiveDue(p.amountDue, p.student.package?.listPrice, p.student.discountAmount);
    return p.amountPaid < effDue;
  });

  if (unpaid.length === 0) {
    await sendTelegramMessage(chatId, "✅ Hech qanday qarzlik yo'q!");
    return;
  }

  const lines = [`💸 <b>To'lovi qolgan talabalar (${unpaid.length}):</b>\n`];
  unpaid.slice(0, 20).forEach((p) => {
    const linked = p.student.telegramChatId ? "📱" : "❌";
    const effDue = effectiveDue(p.amountDue, p.student.package?.listPrice, p.student.discountAmount);
    const balance = Math.max(0, effDue - p.amountPaid);
    lines.push(`${linked} ${p.student.fullName} — <b>${formatCurrency(balance)}</b> (${formatDate(p.dueDate)})`);
  });
  if (unpaid.length > 20) lines.push(`\n... va yana ${unpaid.length - 20} ta`);

  await sendTelegramMessage(chatId, lines.join("\n"));
}

async function broadcastToStudents(ownerChatId: string, msg: string) {
  const students = await db.student.findMany({
    where: { telegramChatId: { not: null } },
    select: { telegramChatId: true },
  });

  let sent = 0;
  for (const s of students) {
    if (!s.telegramChatId) continue;
    try {
      await sendTelegramMessage(s.telegramChatId, `📢 <b>E'lon:</b>\n\n${msg}`);
      sent++;
    } catch {}
  }
  await sendTelegramMessage(ownerChatId, `✅ Xabar ${sent} ta talabaga yuborildi.`);
}

async function sendOwnerMenu(chatId: string) {
  const lines = [
    "🔧 <b>Owner menyusi</b>\n",
    "• /stats — umumiy statistika",
    "• /overdue — to'lovi qolgan talabalar",
    "• /broadcast MATN — barcha talabaga e'lon yuborish",
    "• /menu — ushbu menyuni ko'rsatish",
  ];
  await sendTelegramMessage(chatId, lines.join("\n"));
}
