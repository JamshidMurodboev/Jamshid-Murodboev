import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendTelegramMessage, STATUS_BUTTON_KEYBOARD } from "@/lib/telegram";
import { formatDate } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth";

const DEFAULT_TASK_TODAY =
  "🚨 <b>Bugun muddati!</b>\n\n📚 <b>{{lesson}}</b> uchun vazifa bugun topshirilishi kerak.\n\n📩 Iltimos, vazifangizni {{teacher}} ga yuboring!";
const DEFAULT_TASK_TOMORROW =
  "⚠️ <b>Ertaga muddat!</b>\n\n📚 <b>{{lesson}}</b> uchun vazifa muddate: <b>{{date}}</b>\n\n📩 Iltimos, vazifangizni {{teacher}} ga yuboring!";
const DEFAULT_TASK_DAYS =
  "📌 <b>Eslatma</b>\n\n📚 <b>{{lesson}}</b> uchun vazifa muddate: <b>{{date}}</b> ({{days}} kun qoldi)\n\n📩 Iltimos, vazifangizni {{teacher}} ga yuboring!";

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}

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

  const lessons = await db.lesson.findMany({
    where: {
      dueDate: { gte: startOfToday, lt: targetEnd },
      assignmentCount: { gt: 0 },
    },
    include: {
      marks: {
        include: {
          student: { select: { id: true, fullName: true, telegramChatId: true } },
        },
      },
    },
  });

  let sent = 0;
  let skipped = 0;

  for (const lesson of lessons) {
    const dueDate = lesson.dueDate!;
    const dueMidnight = new Date(dueDate);
    dueMidnight.setUTCHours(0, 0, 0, 0);

    const daysUntil = Math.round((dueMidnight.getTime() - startOfToday.getTime()) / 86_400_000);
    if (!taskDays.includes(daysUntil)) { skipped++; continue; }

    const lessonName = lesson.title ?? `Dars ${lesson.number}`;
    const fields = ["assignment", "assignment2", "assignment3"].slice(0, lesson.assignmentCount) as (keyof typeof lesson.marks[0])[];

    for (const mark of lesson.marks) {
      if (!mark.student.telegramChatId) { skipped++; continue; }

      const allSubmitted = fields.every((f) => {
        const val = mark[f as keyof typeof mark];
        return val !== null && val !== undefined;
      });
      if (allSubmitted) { skipped++; continue; }

      let text = "";
      if (daysUntil === 0) {
        text = fill(settings.task_today_template ?? DEFAULT_TASK_TODAY, { lesson: lessonName, teacher });
      } else if (daysUntil === 1) {
        text = fill(settings.task_tomorrow_template ?? DEFAULT_TASK_TOMORROW, { lesson: lessonName, date: formatDate(dueDate), teacher });
      } else {
        text = fill(settings.task_days_template ?? DEFAULT_TASK_DAYS, { lesson: lessonName, date: formatDate(dueDate), days: String(daysUntil), teacher });
      }

      await sendTelegramMessage(mark.student.telegramChatId, text + STATUS_NOTE, STATUS_BUTTON_KEYBOARD);
      sent++;
    }
  }

  return { sent, skipped, lessonsChecked: lessons.length };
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
