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
  "⚠️ <b>Ertaga muddat!</b>\n\n📚 <b>{{lesson}}</b> uchun vazifa muddati: <b>{{date}}</b>\n\n📩 Iltimos, vazifangizni {{teacher}} ga yuboring!";
const DEFAULT_TASK_DAYS =
  "📌 <b>Eslatma</b>\n\n📚 <b>{{lesson}}</b> uchun vazifa muddati: <b>{{date}}</b> ({{days}} kun qoldi)\n\n📩 Iltimos, vazifangizni {{teacher}} ga yuboring!";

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
          lesson: {
            select: {
              number: true, title: true, assignmentCount: true,
              dueDate: true, dueDate2: true, dueDate3: true,
              assignmentTitle: true, assignmentTitle2: true, assignmentTitle3: true,
            },
          },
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
      const startOfToday = new Date(now);
      startOfToday.setUTCHours(0, 0, 0, 0);

      const FIELDS = ["assignment", "assignment2", "assignment3"] as const;
      type LessonMeta = typeof s.marks[0]["lesson"];
      const taskLabel = (idx: number, count: number) =>
        count === 1 ? "Topshiriq" : `Topshiriq ${idx + 1}`;
      const taskTitle = (idx: number, l: LessonMeta) =>
        [l.assignmentTitle, l.assignmentTitle2, l.assignmentTitle3][idx] ?? null;
      const taskDue = (idx: number, l: LessonMeta) =>
        [l.dueDate, l.dueDate2, l.dueDate3][idx] ?? null;
      const daysStr = (due: Date) => {
        const dueMidnight = new Date(due);
        dueMidnight.setUTCHours(0, 0, 0, 0);
        const d = Math.round((dueMidnight.getTime() - startOfToday.getTime()) / 86_400_000);
        return d < 0 ? `${Math.abs(d)} kun o'tdi` : d === 0 ? "bugun!" : d === 1 ? "ertaga" : `${d} kun qoldi`;
      };

      // Collect all pending tasks (not graded yet) and missed tasks — one line per task
      const pendingTaskLines: string[] = [];
      const missedTaskLines: string[] = [];

      for (const mark of s.marks) {
        const l = mark.lesson;
        if (!l.assignmentCount || l.assignmentCount === 0) continue;
        const lName = l.title ?? `Dars ${l.number}`;
        const count = l.assignmentCount;

        for (let i = 0; i < count; i++) {
          const field = FIELDS[i];
          const val = (mark as Record<string, unknown>)[field];
          const label = taskLabel(i, count);
          const title = taskTitle(i, l);
          const labelWithTitle = title ? `${label}: ${title}` : label;

          if (val === "missed") {
            missedTaskLines.push(`  — ${lName} — ${labelWithTitle}`);
            continue;
          }
          if (val !== null && val !== undefined) continue; // done/excused

          // Pending — needs a deadline
          const due = taskDue(i, l);
          if (!due) continue;
          pendingTaskLines.push(`  — ${lName} — ${labelWithTitle} - muddati: ${formatDate(due)} (${daysStr(due)})`);
        }
      }

      const msgs: string[] = [];
      if (pendingTaskLines.length > 0 || missedTaskLines.length > 0) {
        let text = "📌 <b>Vazifalar eslatmasi</b>";
        if (pendingTaskLines.length > 0) {
          text += `\n\n📚 <b>Bajarilishi kerak bo'lgan vazifalar:</b>\n${pendingTaskLines.join("\n")}`;
        }
        if (missedTaskLines.length > 0) {
          const overflow = missedTaskLines.length > 8 ? `\n  ... va yana ${missedTaskLines.length - 8} ta` : "";
          text += `\n\n📋 <b>Qoldirilgan topshiriqlar: ${missedTaskLines.length} ta</b>\n${missedTaskLines.slice(0, 8).join("\n")}${overflow}`;
        }
        text += `\n\n📩 Iltimos, vazifangizni ${teacher} ga yuboring!`;
        msgs.push(text + STATUS_NOTE);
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
