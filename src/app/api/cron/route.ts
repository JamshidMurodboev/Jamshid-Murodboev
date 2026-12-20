import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { broadcastToAdmins, sendTelegramMessage, STATUS_BUTTON_KEYBOARD } from "@/lib/telegram";
import { formatDate, formatCurrency } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth";
import { effectiveDue } from "@/lib/payment-utils";

const DEFAULT_PAYMENT_TEMPLATE =
  "💳 <b>To'lov eslatmasi</b>\n\nAssalomu Alaykum, <b>{{name}}</b>!\n\nKeyingi to'lovingiz:\n• Jami summa: <b>{{totalDue}}</b>\n• To'langan: <b>{{paid}}</b>\n• Qoldiq: <b>{{amount}}</b>\n• Muddat: <b>{{date}}</b>\n\n📩 To'lovni amalga oshirgach, chekni {{teacher}} ga yuboring!";
const DEFAULT_ADMIN_PAYMENT_TEMPLATE =
  "🔔 <b>Yaqinlashayotgan to'lovlar ({{daysBefore}} kun ichida):</b>\n{{lines}}";
const DEFAULT_ADMIN_OVERDUE_TEMPLATE =
  "🚨 <b>Muddati o'tgan to'lovlar ({{count}}):</b>\n{{lines}}";
const DEFAULT_WEEKLY_TEMPLATE =
  "📊 <b>Haftalik to'lov xulosasi ({{count}} ta kutilmoqda):</b>\n\n{{lines}}";

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}

const STATUS_NOTE = '\n\n🔄 Yangilangan holatni ko\'rish uchun "Mening Holatim" tugmasini bosing.';

async function runPaymentReminders() {
  const settingsRows = await db.appSetting.findMany();
  const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));

  const now = new Date();
  const daysBefore = parseInt(settings.telegram_alert_days_before ?? "3", 10);
  const teacher = settings.teacher_handle ?? "@jamshid_bilan";

  const alertDate = new Date(now);
  alertDate.setDate(alertDate.getDate() + daysBefore);

  const dueSoon = await db.payment.findMany({
    where: {
      status: "PENDING",
      dueDate: { gte: now, lte: alertDate },
      reminderSentAt: null,
    },
    include: { student: { select: { fullName: true, telegramChatId: true } } },
  });

  // Mark overdue with per-row discount awareness
  const pendingPastDue = await db.payment.findMany({
    where: { status: "PENDING", dueDate: { lt: now } },
    include: { student: { select: { fullName: true, discountAmount: true, package: { select: { listPrice: true } } } } },
  });
  for (const p of pendingPastDue) {
    const effDue = effectiveDue(p.amountDue, p.student.package?.listPrice, p.student.discountAmount);
    if (p.amountPaid >= effDue) {
      await db.payment.update({ where: { id: p.id }, data: { status: "PAID" } });
    } else {
      await db.payment.update({ where: { id: p.id }, data: { status: "OVERDUE" } });
    }
  }

  const overdue = await db.payment.findMany({
    where: { status: "OVERDUE" },
    include: { student: { select: { fullName: true, discountAmount: true, package: { select: { listPrice: true } } } } },
  });
  const trueOverdue = overdue.filter(
    (p) => p.amountPaid < effectiveDue(p.amountDue, p.student.package?.listPrice, p.student.discountAmount),
  );

  const users = await db.user.findMany({
    where: { telegramChatId: { not: null } },
    select: { telegramChatId: true },
  });
  const chatIds = users.map((u) => u.telegramChatId!);

  const dailyMessages: string[] = [];

  if (dueSoon.length > 0) {
    const lines = dueSoon
      .map((p) => `• ${p.student.fullName}: <b>${formatCurrency(p.amountDue - p.amountPaid)}</b> — ${formatDate(p.dueDate)}`)
      .join("\n");
    const tpl = settings.admin_payment_template ?? DEFAULT_ADMIN_PAYMENT_TEMPLATE;
    dailyMessages.push(fill(tpl, { daysBefore: String(daysBefore), lines }));

    for (const p of dueSoon) {
      if (!p.student.telegramChatId) continue;
      const tplStudent = settings.payment_template ?? DEFAULT_PAYMENT_TEMPLATE;
      const msg = fill(tplStudent, {
        name: p.student.fullName,
        totalDue: formatCurrency(p.amountDue),
        paid: formatCurrency(p.amountPaid),
        amount: formatCurrency(p.amountDue - p.amountPaid),
        date: formatDate(p.dueDate),
        teacher,
      }) + STATUS_NOTE;
      await sendTelegramMessage(p.student.telegramChatId, msg, STATUS_BUTTON_KEYBOARD);
    }

    await db.payment.updateMany({
      where: { id: { in: dueSoon.map((p) => p.id) } },
      data: { reminderSentAt: now },
    });
  }

  if (trueOverdue.length > 0) {
    const lines = trueOverdue
      .map((p) => {
        const effDue = effectiveDue(p.amountDue, p.student.package?.listPrice, p.student.discountAmount);
        return `• ${p.student.fullName}: <b>${formatCurrency(effDue - p.amountPaid)}</b> (due ${formatDate(p.dueDate)})`;
      })
      .join("\n");
    const tpl = settings.admin_overdue_template ?? DEFAULT_ADMIN_OVERDUE_TEMPLATE;
    dailyMessages.push(fill(tpl, { count: String(trueOverdue.length), lines }));
  }

  if (chatIds.length > 0 && dailyMessages.length > 0) {
    await broadcastToAdmins(chatIds, dailyMessages.join("\n\n"));
  }

  const weeklyEnabled = settings.weekly_summary_enabled === "true";
  let weeklySent = false;

  if (weeklyEnabled && chatIds.length > 0) {
    const summaryDay = parseInt(settings.weekly_summary_day ?? "1", 10);
    if (now.getDay() === summaryDay) {
      const allPending = await db.payment.findMany({
        where: { status: { in: ["PENDING", "OVERDUE"] } },
        include: { student: { select: { fullName: true } } },
        orderBy: { dueDate: "asc" },
      });

      if (allPending.length > 0) {
        const lines = allPending
          .map((p) => {
            const icon = p.status === "OVERDUE" ? "🚨" : "📅";
            const remaining = formatCurrency(p.amountDue - p.amountPaid);
            return `${icon} ${p.student.fullName}: <b>${remaining}</b> — ${p.status === "OVERDUE" ? "OVERDUE" : `due ${formatDate(p.dueDate)}`}`;
          })
          .join("\n");
        const tpl = settings.weekly_template ?? DEFAULT_WEEKLY_TEMPLATE;
        await broadcastToAdmins(chatIds, fill(tpl, { count: String(allPending.length), lines }));
        weeklySent = true;
      }
    }
  }

  return { dueSoon: dueSoon.length, overdue: trueOverdue.length, weeklySent };
}

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runPaymentReminders();
  return NextResponse.json(result);
}

export async function POST() {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const result = await runPaymentReminders();
  return NextResponse.json(result);
}
