import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendTelegramMessage, STATUS_BUTTON_KEYBOARD } from "@/lib/telegram";
import { formatDate } from "@/lib/utils";

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  // Build target dates: 3 days, 1 day, and today
  const targets = [0, 1, 3].map((offset) => {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() + offset);
    return d;
  });

  // Get all lessons with a dueDate within our target windows
  const targetEnd = new Date(startOfToday);
  targetEnd.setDate(targetEnd.getDate() + 4); // slightly beyond max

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
    dueMidnight.setHours(0, 0, 0, 0);

    const daysUntil = Math.round((dueMidnight.getTime() - startOfToday.getTime()) / 86_400_000);
    if (![0, 1, 3].includes(daysUntil)) { skipped++; continue; }

    const lessonName = lesson.title ?? `Dars ${lesson.number}`;
    const fields = ["assignment", "assignment2", "assignment3"].slice(0, lesson.assignmentCount) as (keyof typeof lesson.marks[0])[];

    for (const mark of lesson.marks) {
      if (!mark.student.telegramChatId) { skipped++; continue; }

      // Check if assignment is already submitted (all relevant fields are set)
      const allSubmitted = fields.every((f) => {
        const val = mark[f as keyof typeof mark];
        return val !== null && val !== undefined;
      });
      if (allSubmitted) { skipped++; continue; }

      let text = "";
      if (daysUntil === 0) {
        text = `🚨 <b>Bugun muddati!</b>\n\n📚 <b>${lessonName}</b> uchun vazifa bugun topshirilishi kerak.\n\n📩 Iltimos, vazifangizni @jamshid_bilan ga yuboring!`;
      } else if (daysUntil === 1) {
        text = `⚠️ <b>Ertaga muddat!</b>\n\n📚 <b>${lessonName}</b> uchun vazifa muddate: <b>${formatDate(dueDate)}</b>\n\n📩 Iltimos, vazifangizni @jamshid_bilan ga yuboring!`;
      } else {
        text = `📌 <b>Eslatma</b>\n\n📚 <b>${lessonName}</b> uchun vazifa muddate: <b>${formatDate(dueDate)}</b> (${daysUntil} kun qoldi)\n\n📩 Iltimos, vazifangizni @jamshid_bilan ga yuboring!`;
      }

      await sendTelegramMessage(mark.student.telegramChatId, text, STATUS_BUTTON_KEYBOARD);
      sent++;
    }
  }

  return NextResponse.json({ sent, skipped, lessonsChecked: lessons.length });
}
