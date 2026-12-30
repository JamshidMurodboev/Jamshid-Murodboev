import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { formatDate, formatCurrency } from "@/lib/utils";
import { computeDiscount } from "@/lib/payment-utils";

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}

const STATUS_NOTE = '\n\n🔄 Yangilangan holatni ko\'rish uchun "Mening Holatim" tugmasini bosing.';

const DEFAULT_TASK_TODAY =
  "🚨 <b>Bugun muddati!</b>\n\n📚 <b>{{lesson}}</b> uchun vazifa bugun topshirilishi kerak.\n\n📩 Iltimos, vazifangizni {{teacher}} ga yuboring!";
const DEFAULT_TASK_TOMORROW =
  "⚠️ <b>Ertaga muddat!</b>\n\n📚 <b>{{lesson}}</b> uchun vazifa muddate: <b>{{date}}</b>\n\n📩 Iltimos, vazifangizni {{teacher}} ga yuboring!";
const DEFAULT_TASK_DAYS =
  "📌 <b>Eslatma</b>\n\n📚 <b>{{lesson}}</b> uchun vazifa muddate: <b>{{date}}</b> ({{days}} kun qoldi)\n\n📩 Iltimos, vazifangizni {{teacher}} ga yuboring!";

async function fetchStudents(filter: string) {
  const where = { archived: false } as Record<string, unknown>;

  if (filter !== "all") {
    const colon = filter.indexOf(":");
    const type = filter.slice(0, colon);
    const value = filter.slice(colon + 1);

    if (type === "batch") where.batchId = value;
    else if (type === "package") where.packageId = value;
    else if (type === "scholarship")
      where.scholarships = { some: { scholarshipId: value } };
    else if (type === "students")
      where.id = { in: value.split(",").filter(Boolean) };
  }

  return db.student.findMany({
    where,
    select: {
      id: true,
      fullName: true,
      telegramChatId: true,
      discountAmount: true,
      discountType: { select: { discountValue: true, isPercentage: true } },
      package: { select: { listPrice: true } },
      payments: {
        orderBy: { dueDate: "asc" },
        select: { amountDue: true, amountPaid: true, dueDate: true, status: true },
      },
      marks: {
        include: {
          lesson: { select: { number: true, title: true, dueDate: true, assignmentCount: true } },
        },
      },
    },
    orderBy: { fullName: "asc" },
  });
}

export async function POST(req: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json() as {
    type: "payment" | "task" | "custom";
    filter: string;
    customMessage?: string;
  };

  const settingsRows = await db.appSetting.findMany();
  const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));
  const teacher = settings.teacher_handle ?? "@jamshid_bilan";
  const now = new Date();

  const students = await fetchStudents(body.filter || "all");

  type RecipientRow = {
    id: string;
    fullName: string;
    chatId: string | null;
    messages: string[];
    skipReason: string | null;
  };

  const rows: RecipientRow[] = [];

  for (const s of students) {
    if (body.type === "payment") {
      if (s.payments.length === 0) {
        rows.push({ id: s.id, fullName: s.fullName, chatId: s.telegramChatId, messages: [], skipReason: "To'lov ma'lumoti yo'q" });
        continue;
      }

      // Compute effective totals with case-aware discount logic
      const listPrice = s.package?.listPrice;
      const rawDiscount = computeDiscount(s.discountType, s.discountAmount);
      const sumAmountDue = s.payments.reduce((sum, p) => sum + p.amountDue, 0);

      let effectiveDue: number;
      if (sumAmountDue === 0) {
        effectiveDue = Math.max(0, (listPrice ?? 0) - rawDiscount);
      } else if (listPrice && Math.abs(sumAmountDue - listPrice) < 500) {
        // Case 1: amountDue ≈ listPrice — discount not yet applied to payments
        effectiveDue = Math.max(0, sumAmountDue - rawDiscount);
      } else {
        // Case 2/3: discount already baked in or extra fees — use as-is
        effectiveDue = sumAmountDue;
      }

      const totalPaid = s.payments.reduce((sum, p) => sum + p.amountPaid, 0);
      const remaining = Math.max(0, effectiveDue - totalPaid);
      const discountAmt = listPrice && listPrice > effectiveDue ? listPrice - effectiveDue : 0;

      if (remaining === 0) {
        rows.push({ id: s.id, fullName: s.fullName, chatId: s.telegramChatId, messages: [], skipReason: "To'liq to'langan" });
        continue;
      }

      // Next pending/overdue payment for the deadline date
      const nextPayment = s.payments.find((p) => p.status === "PENDING" || p.status === "OVERDUE");
      const dueDate = nextPayment?.dueDate ?? s.payments[s.payments.length - 1].dueDate;

      // Build message with full breakdown
      const discountLine = discountAmt > 0
        ? `\n• Chegirma: <b>-${formatCurrency(discountAmt)}</b>`
        : "";
      const listPriceLine = discountAmt > 0
        ? `\n• Asl narx: <b>${formatCurrency(listPrice ?? sumAmountDue)}</b>`
        : "";

      const msg =
        `💳 <b>To'lov eslatmasi</b>\n\nAssalomu Alaykum, <b>${s.fullName}</b>!\n\nTo'lov ma'lumoti:${listPriceLine}${discountLine}\n• To'lov miqdori: <b>${formatCurrency(effectiveDue)}</b>\n• To'langan: <b>${formatCurrency(totalPaid)}</b>\n• Qoldiq: <b>${formatCurrency(remaining)}</b>\n• Muddat: <b>${formatDate(dueDate)}</b>\n\n📩 To'lovni amalga oshirgach, chekni ${teacher} ga yuboring!` +
        STATUS_NOTE;

      rows.push({ id: s.id, fullName: s.fullName, chatId: s.telegramChatId, messages: [msg], skipReason: null });
    } else if (body.type === "task") {
      const taskDays = (settings.task_reminder_days ?? "0,1,3")
        .split(",").map((x) => parseInt(x.trim(), 10)).filter((n) => !isNaN(n));
      const startOfToday = new Date(now);
      startOfToday.setUTCHours(0, 0, 0, 0);
      const maxOffset = Math.max(...taskDays, 0);
      const targetEnd = new Date(startOfToday);
      targetEnd.setDate(targetEnd.getDate() + maxOffset + 1);

      const missedTaskLines: string[] = [];
      {
        const fLbl = (f: string) => f === "assignment" ? "Topshiriq" : f === "assignment2" ? "Topshiriq 2" : "Topshiriq 3";
        for (const m of s.marks) {
          const ml = m.lesson;
          if (!ml.assignmentCount || ml.assignmentCount === 0) continue;
          const mFields = ["assignment", "assignment2", "assignment3"].slice(0, ml.assignmentCount);
          const mMissed = mFields.filter((f) => (m as Record<string, unknown>)[f] === "missed");
          if (mMissed.length === 0) continue;
          const mName = ml.title ?? `Dars ${ml.number}`;
          missedTaskLines.push(`  — ${mName} — ${mMissed.map(fLbl).join(", ")}`);
        }
      }
      const missedSection = missedTaskLines.length > 0
        ? `\n\n📋 <b>Qoldirilgan topshiriqlar: ${missedTaskLines.length} ta</b>\n${missedTaskLines.slice(0, 8).join("\n")}${missedTaskLines.length > 8 ? `\n  ... va yana ${missedTaskLines.length - 8} ta` : ""}`
        : "";

      const msgs: string[] = [];
      for (const mark of s.marks) {
        const l = mark.lesson;
        if (!l.dueDate || !l.assignmentCount || l.assignmentCount === 0) continue;
        const dueDate = l.dueDate;
        if (dueDate < startOfToday || dueDate >= targetEnd) continue;
        const dueMidnight = new Date(dueDate);
        dueMidnight.setUTCHours(0, 0, 0, 0);
        const daysUntil = Math.round((dueMidnight.getTime() - startOfToday.getTime()) / 86_400_000);
        if (!taskDays.includes(daysUntil)) continue;

        const fields = ["assignment", "assignment2", "assignment3"].slice(0, l.assignmentCount);
        const allDone = fields.every((f) => {
          const v = (mark as Record<string, unknown>)[f];
          return v !== null && v !== undefined;
        });
        if (allDone) continue;

        const lessonName = l.title ?? `Dars ${l.number}`;
        let text = "";
        if (daysUntil === 0)
          text = fill(settings.task_today_template ?? DEFAULT_TASK_TODAY, { lesson: lessonName, teacher });
        else if (daysUntil === 1)
          text = fill(settings.task_tomorrow_template ?? DEFAULT_TASK_TOMORROW, { lesson: lessonName, date: formatDate(dueDate), teacher });
        else
          text = fill(settings.task_days_template ?? DEFAULT_TASK_DAYS, { lesson: lessonName, date: formatDate(dueDate), days: String(daysUntil), teacher });
        msgs.push(text + missedSection + STATUS_NOTE);
      }

      const skipReason = msgs.length === 0 ? "Topshiriq eslatmasi yo'q" : null;
      rows.push({ id: s.id, fullName: s.fullName, chatId: s.telegramChatId, messages: msgs, skipReason });
    } else {
      const msg = (body.customMessage ?? "").trim();
      rows.push({ id: s.id, fullName: s.fullName, chatId: s.telegramChatId, messages: msg ? [msg] : [], skipReason: msg ? null : "Xabar bo'sh" });
    }
  }

  const willSend = rows.filter((r) => r.chatId && r.messages.length > 0).length;
  const totalMessages = rows.filter((r) => r.chatId).reduce((s, r) => s + r.messages.length, 0);

  return NextResponse.json({ recipients: rows, willSend, totalMessages, total: rows.length });
}
