import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendTelegramMessage, STATUS_BUTTON_KEYBOARD } from "@/lib/telegram";
import { formatDate } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth";

const STATUS_NOTE = '\n\n🔄 Yangilangan holatni ko\'rish uchun "Mening Holatim" tugmasini bosing.';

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
  });

  let sent = 0;
  let skipped = 0;

  const FIELDS = ["assignment", "assignment2", "assignment3"] as const;
  type LessonMeta = typeof students[0]["marks"][0]["lesson"];
  const taskLabel = (idx: number, count: number) =>
    count === 1 ? "Topshiriq" : `Topshiriq ${idx + 1}`;
  const taskTitle = (idx: number, l: LessonMeta) =>
    [l.assignmentTitle, l.assignmentTitle2, l.assignmentTitle3][idx] ?? null;
  const taskDue = (idx: number, l: LessonMeta) =>
    [l.dueDate, l.dueDate2, l.dueDate3][idx] ?? null;
  const daysLabel = (due: Date) => {
    const dueMidnight = new Date(due);
    dueMidnight.setUTCHours(0, 0, 0, 0);
    const d = Math.round((dueMidnight.getTime() - startOfToday.getTime()) / 86_400_000);
    return d < 0 ? `${Math.abs(d)} kun o'tdi` : d === 0 ? "bugun!" : d === 1 ? "ertaga" : `${d} kun qoldi`;
  };
  const daysUntilDue = (due: Date) => {
    const dueMidnight = new Date(due);
    dueMidnight.setUTCHours(0, 0, 0, 0);
    return Math.round((dueMidnight.getTime() - startOfToday.getTime()) / 86_400_000);
  };

  for (const student of students) {
    if (!student.telegramChatId) { skipped++; continue; }

    const pendingTaskLines: string[] = [];
    const missedTaskLines: string[] = [];
    let hasReminderWindowTask = false;

    for (const mark of student.marks) {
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
        const days = daysUntilDue(due);
        pendingTaskLines.push(`  — ${lName} — ${labelWithTitle} - muddati: ${formatDate(due)} (${daysLabel(due)})`);
        if (taskDays.includes(days)) hasReminderWindowTask = true;
      }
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
