import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendTelegramMessage, STATUS_BUTTON_KEYBOARD } from "@/lib/telegram";
import { formatDate } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth";

const STATUS_NOTE = '\n\n🔄 Yangilangan holatni ko\'rish uchun "Mening Holatim" tugmasini bosing.';

const fLbl = (f: string) =>
  f === "assignment" ? "Topshiriq" : f === "assignment2" ? "Topshiriq 2" : "Topshiriq 3";

async function runTaskReminders() {
  const settingsRows = await db.appSetting.findMany();
  const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));

  const now = new Date();
  const teacher = settings.teacher_handle ?? "@jamshid_bilan";
  const taskDays = (settings.task_reminder_days ?? "0,1,3")
    .split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n));

  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);
  const maxOffset = Math.max(...taskDays, 0);
  const targetEnd = new Date(startOfToday);
  targetEnd.setDate(targetEnd.getDate() + maxOffset + 1);

  // Find all students who have at least one lesson with a deadline in the reminder window
  const students = await db.student.findMany({
    where: {
      archived: false,
      telegramChatId: { not: null },
      marks: {
        some: {
          lesson: {
            dueDate: { gte: startOfToday, lt: targetEnd },
            assignmentCount: { gt: 0 },
          },
        },
      },
    },
    select: {
      id: true,
      fullName: true,
      telegramChatId: true,
      marks: {
        include: {
          lesson: { select: { number: true, title: true, dueDate: true, assignmentCount: true } },
        },
      },
    },
  });

  let sent = 0;
  let skipped = 0;

  for (const student of students) {
    if (!student.telegramChatId) { skipped++; continue; }

    const pendingTaskLines: string[] = [];
    const missedTaskLines: string[] = [];
    let hasReminderWindowTask = false;

    for (const mark of student.marks) {
      const l = mark.lesson;
      if (!l.assignmentCount || l.assignmentCount === 0) continue;
      const fields = ["assignment", "assignment2", "assignment3"].slice(0, l.assignmentCount);
      const lName = l.title ?? `Dars ${l.number}`;

      // Missed tasks
      const missedFields = fields.filter((f) => (mark as Record<string, unknown>)[f] === "missed");
      if (missedFields.length > 0) {
        missedTaskLines.push(`  — ${lName} — ${missedFields.map(fLbl).join(", ")}`);
      }

      // Pending tasks (not graded, has a deadline)
      if (!l.dueDate) continue;
      const pendingFields = fields.filter((f) => {
        const v = (mark as Record<string, unknown>)[f];
        return v === null || v === undefined;
      });
      if (pendingFields.length === 0) continue;

      const dueMidnight = new Date(l.dueDate);
      dueMidnight.setUTCHours(0, 0, 0, 0);
      const daysUntil = Math.round((dueMidnight.getTime() - startOfToday.getTime()) / 86_400_000);
      const dateStr = formatDate(l.dueDate);
      const daysStr =
        daysUntil < 0 ? `${Math.abs(daysUntil)} kun o'tdi` :
        daysUntil === 0 ? "bugun!" :
        daysUntil === 1 ? "ertaga" :
        `${daysUntil} kun qoldi`;
      pendingTaskLines.push(`  — ${lName} — muddati: ${dateStr} (${daysStr})`);

      if (taskDays.includes(daysUntil)) hasReminderWindowTask = true;
    }

    // Only send if at least one task falls within the configured reminder window
    if (!hasReminderWindowTask) { skipped++; continue; }
    if (pendingTaskLines.length === 0 && missedTaskLines.length === 0) { skipped++; continue; }

    let text = "📌 <b>Vazifalar eslatmasi</b>";
    if (pendingTaskLines.length > 0) {
      text += `\n\n📚 <b>Bajarilishi kerak bo'lgan vazifalar:</b>\n${pendingTaskLines.join("\n")}`;
    }
    if (missedTaskLines.length > 0) {
      const overflow = missedTaskLines.length > 8 ? `\n  ... va yana ${missedTaskLines.length - 8} ta` : "";
      text += `\n\n📋 <b>Qoldirilgan topshiriqlar: ${missedTaskLines.length} ta</b>\n${missedTaskLines.slice(0, 8).join("\n")}${overflow}`;
    }
    text += `\n\n📩 Iltimos, vazifangizni ${teacher} ga yuboring!`;

    await sendTelegramMessage(student.telegramChatId, text + STATUS_NOTE, STATUS_BUTTON_KEYBOARD);
    sent++;
  }

  return { sent, skipped };
}

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runTaskReminders());
}

export async function POST() {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json(await runTaskReminders());
}
