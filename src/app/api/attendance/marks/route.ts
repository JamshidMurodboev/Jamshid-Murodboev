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

type MarkVal = "done" | "missed" | "excused" | "free" | null;

function markLabel(v: MarkVal): string {
  if (v === "done") return "✅ Bajarildi";
  if (v === "missed") return "❌ Bajarilmadi";
  if (v === "excused") return "⚠️ Uzurli";
  if (v === "free") return "⬜ Erkin";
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
        select: { number: true, title: true, dueDate: true, dueDate2: true, dueDate3: true, assignmentCount: true, assignmentTitle: true, assignmentTitle2: true, assignmentTitle3: true },
      }).catch(() =>
        db.lesson.findUnique({
          where: { id: lessonId },
          select: { number: true, title: true, dueDate: true, dueDate2: true, dueDate3: true, assignmentCount: true },
        }).then((l) => l ? { ...l, assignmentTitle: null, assignmentTitle2: null, assignmentTitle3: null } : null)
      ),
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
      const lessonName = lesson.title ? `${lesson.number}-dars: ${lesson.title}` : `${lesson.number}-dars`;
      const fmtDate = (d: Date | null | undefined) =>
        d ? new Date(d).toLocaleDateString("uz-UZ", { day: "numeric", month: "long", year: "numeric" }) : null;

      const isMultiTask = (lesson.assignmentCount ?? 1) >= 2;

      const attendanceChanged = (attendance ?? null) !== (oldMark?.attendance ?? null);
      const assignment1Changed = (assignment ?? null) !== (oldMark?.assignment ?? null);
      const assignment2Changed = (lesson.assignmentCount ?? 0) >= 2 && (assignment2 ?? null) !== (oldMark?.assignment2 ?? null);
      const assignment3Changed = (lesson.assignmentCount ?? 0) >= 3 && (assignment3 ?? null) !== (oldMark?.assignment3 ?? null);

      const makeAttendanceMsg = (val: MarkVal) => {
        const statusLine =
          val === "done" ? "✅ Siz ushbu darsga qatnashdingiz deb belgilandingiz."
          : val === "missed" ? "❌ Siz ushbu darsga qatnashmadingiz deb belgilandingiz."
          : val === "excused" ? "⚠️ Siz ushbu darsga uzurli sabab bilan qatnashmadingiz deb belgilandingiz."
          : "— Davomat belgisi tozalandi.";
        return `🔔 <b>Baholash yangilandi</b>\n\n📅 <b>Davomat</b> — ${lessonName}\n${statusLine}\n\n🔄 To'liq holatni ko'rish uchun "Mening Holatim" tugmasini bosing.`;
      };

      const makeTaskMsg = (taskNum: number | null, val: MarkVal, due: Date | null | undefined, taskTitle: string | null | undefined, missedSection: string = "") => {
        const dueStr = fmtDate(due);
        const header = taskNum ? `📌 <b>${taskNum}-topshiriq</b> — ${lessonName}` : `📌 <b>Topshiriq</b> — ${lessonName}`;
        const deadlineLine = dueStr ? `Muddat: ${dueStr}` : null;
        const titlePart = taskTitle ? ` [${taskTitle}]` : "";
        const statusLine =
          val === "done" ? `✅ Sizning ${taskNum ? `${taskNum}-` : ""}topshirig'ingiz${titlePart} Bajarildi deb belgilandi.`
          : val === "missed" ? `❌ Sizning ${taskNum ? `${taskNum}-` : ""}topshirig'ingiz${titlePart} Bajarilmadi deb belgilandi.`
          : val === "excused" ? `⚠️ Sizning ${taskNum ? `${taskNum}-` : ""}topshirig'ingiz${titlePart} Uzurli deb belgilandi.`
          : `— Topshiriq belgisi tozalandi.`;
        const lines = [header, deadlineLine, statusLine].filter(Boolean).join("\n");
        return `🔔 <b>Baholash yangilandi</b>\n\n${lines}${missedSection}\n\n🔄 To'liq holatni ko'rish uchun "Mening Holatim" tugmasini bosing.`;
      };

      let missedSection = "";
      if (assignment1Changed || assignment2Changed || assignment3Changed) {
        const allMarks = await db.mark.findMany({
          where: { studentId },
          include: { lesson: { select: { number: true, title: true, assignmentCount: true } } },
        });
        const missedLines: string[] = [];
        const fLabel = (f: string) => f === "assignment" ? "Topshiriq" : f === "assignment2" ? "Topshiriq 2" : "Topshiriq 3";
        for (const m of allMarks) {
          const ml = m.lesson;
          if (!ml.assignmentCount || ml.assignmentCount === 0) continue;
          const fields = ["assignment", "assignment2", "assignment3"].slice(0, ml.assignmentCount);
          const missed = fields.filter((f) => (m as Record<string, unknown>)[f] === "missed");
          if (missed.length === 0) continue;
          const lName = ml.title ?? `Dars ${ml.number}`;
          missedLines.push(`  — ${lName} — ${missed.map(fLabel).join(", ")}`);
        }
        if (missedLines.length > 0) {
          const overflow = missedLines.length > 8 ? `\n  ... va yana ${missedLines.length - 8} ta` : "";
          missedSection = `\n\n📋 <b>Qoldirilgan topshiriqlar jami: ${missedLines.length} ta</b>\n${missedLines.slice(0, 8).join("\n")}${overflow}`;
        }
      }

      const msgs: string[] = [];
      if (attendanceChanged) msgs.push(makeAttendanceMsg(attendance ?? null));
      if (assignment1Changed) msgs.push(makeTaskMsg(isMultiTask ? 1 : null, assignment ?? null, lesson.dueDate, lesson.assignmentTitle, missedSection));
      if (assignment2Changed) msgs.push(makeTaskMsg(2, assignment2 ?? null, lesson.dueDate2, lesson.assignmentTitle2, missedSection));
      if (assignment3Changed) msgs.push(makeTaskMsg(3, assignment3 ?? null, lesson.dueDate3, lesson.assignmentTitle3, missedSection));

      for (const msg of msgs) {
        sendTelegramMessage(student.telegramChatId, msg).catch(() => {});
      }
    }

    return NextResponse.json(mark);
  } catch (err) {
    console.error("[marks PUT]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
