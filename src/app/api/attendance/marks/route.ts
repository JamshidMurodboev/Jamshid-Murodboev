import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireAdmin } from "@/lib/auth";
import { sendTelegramMessage } from "@/lib/telegram";

export async function GET(req: Request) {
  try {
    await requireSession();
    const { searchParams } = new URL(req.url);
    const batchId = searchParams.get("batchId");
    if (!batchId) return NextResponse.json({ error: "batchId required" }, { status: 400 });

    const marks = await db.mark.findMany({
      where: { lesson: { batchId } },
      select: { id: true, lessonId: true, studentId: true, attendance: true, assignment: true, assignment2: true, assignment3: true },
    });
    return NextResponse.json(marks);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

type MarkVal = "done" | "missed" | "excused" | null;

function markLabel(v: MarkVal): string {
  if (v === "done") return "✅ Bajarildi";
  if (v === "missed") return "❌ Bajarilmadi";
  if (v === "excused") return "⚠️ Uzurli";
  return "— (tozalandi)";
}

export async function PUT(req: Request) {
  let session;
  try {
    session = await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { lessonId, studentId, attendance, assignment, assignment2, assignment3 } = await req.json();
    if (!lessonId || !studentId) {
      return NextResponse.json({ error: "lessonId and studentId required" }, { status: 400 });
    }

    // Fetch old mark + related data for change detection
    const [oldMark, lesson, student] = await Promise.all([
      db.mark.findUnique({
        where: { lessonId_studentId: { lessonId, studentId } },
        select: { attendance: true, assignment: true, assignment2: true, assignment3: true },
      }),
      db.lesson.findUnique({
        where: { id: lessonId },
        select: { number: true, title: true, dueDate: true, dueDate2: true, dueDate3: true, assignmentCount: true },
      }),
      db.student.findUnique({
        where: { id: studentId },
        select: { fullName: true, telegramChatId: true },
      }),
    ]);

    const mark = await db.mark.upsert({
      where: { lessonId_studentId: { lessonId, studentId } },
      create: {
        lessonId,
        studentId,
        attendance: attendance ?? null,
        assignment: assignment ?? null,
        assignment2: assignment2 ?? null,
        assignment3: assignment3 ?? null,
        updatedBy: session.userId,
      },
      update: {
        attendance: attendance ?? null,
        assignment: assignment ?? null,
        assignment2: assignment2 ?? null,
        assignment3: assignment3 ?? null,
        updatedBy: session.userId,
      },
      select: { id: true, lessonId: true, studentId: true, attendance: true, assignment: true, assignment2: true, assignment3: true },
    });

    // Send Telegram notification if student is connected and something changed
    if (student?.telegramChatId && lesson) {
      const lessonName = lesson.title ?? `${lesson.number}-dars`;
      const fmtDate = (d: Date | null | undefined) =>
        d ? new Date(d).toLocaleDateString("uz-UZ", { day: "2-digit", month: "long", year: "numeric" }) : null;
      const lessonLine = (due: Date | null | undefined) => {
        const ds = fmtDate(due);
        return ds ? `${lessonName} (${ds})` : lessonName;
      };

      const changes: string[] = [];

      if ((attendance ?? null) !== (oldMark?.attendance ?? null)) {
        changes.push(`📅 <b>Davomat</b> — ${lessonLine(lesson.dueDate)}\n   ${markLabel(attendance ?? null)}`);
      }
      if ((assignment ?? null) !== (oldMark?.assignment ?? null)) {
        const due = fmtDate(lesson.dueDate);
        const line = due ? `${lessonName} (muddat: ${due})` : lessonName;
        changes.push(`📌 <b>Topshiriq</b> — ${line}\n   ${markLabel(assignment ?? null)}`);
      }
      if ((lesson.assignmentCount ?? 0) >= 2 && (assignment2 ?? null) !== (oldMark?.assignment2 ?? null)) {
        const due = fmtDate(lesson.dueDate2);
        const line = due ? `${lessonName} (muddat: ${due})` : lessonName;
        changes.push(`📌 <b>Topshiriq 2</b> — ${line}\n   ${markLabel(assignment2 ?? null)}`);
      }
      if ((lesson.assignmentCount ?? 0) >= 3 && (assignment3 ?? null) !== (oldMark?.assignment3 ?? null)) {
        const due = fmtDate(lesson.dueDate3);
        const line = due ? `${lessonName} (muddat: ${due})` : lessonName;
        changes.push(`📌 <b>Topshiriq 3</b> — ${line}\n   ${markLabel(assignment3 ?? null)}`);
      }

      if (changes.length > 0) {
        const msg =
          `🔔 <b>Baholash yangilandi</b>\n\n` +
          changes.join("\n\n") +
          `\n\n🔄 To'liq holatni ko'rish uchun "Mening Holatim" tugmasini bosing.`;
        // Fire-and-forget — don't block response
        sendTelegramMessage(student.telegramChatId, msg).catch(() => {});
      }
    }

    return NextResponse.json(mark);
  } catch (err) {
    console.error("[marks PUT]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
