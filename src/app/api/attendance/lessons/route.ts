import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireAdmin } from "@/lib/auth";

export async function GET(req: Request) {
  try {
    await requireSession();
    const { searchParams } = new URL(req.url);
    const batchId = searchParams.get("batchId");
    if (!batchId) return NextResponse.json({ error: "batchId required" }, { status: 400 });

    const lessons = await db.lesson.findMany({
      where: { batchId },
      orderBy: { order: "asc" },
    });
    return NextResponse.json(lessons);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { batchId, title, hasAttendance, assignmentCount, dueDate, dueDate2, dueDate3, assignmentTitle, assignmentTitle2, assignmentTitle3 } = await req.json();
    if (!batchId) return NextResponse.json({ error: "batchId required" }, { status: 400 });

    const existing = await db.lesson.findMany({ where: { batchId }, orderBy: { order: "asc" } });
    const nextNumber = existing.length + 1;
    const nextOrder = existing.length > 0 ? existing[existing.length - 1].order + 1 : 0;

    const baseData = {
      batchId,
      number: nextNumber,
      title: title ?? null,
      order: nextOrder,
      hasAttendance: hasAttendance !== false,
      assignmentCount: typeof assignmentCount === "number" ? Math.max(0, Math.min(3, assignmentCount)) : 1,
      dueDate: dueDate ? new Date(dueDate) : null,
      dueDate2: dueDate2 ? new Date(dueDate2) : null,
      dueDate3: dueDate3 ? new Date(dueDate3) : null,
    };
    let lesson;
    try {
      lesson = await db.lesson.create({ data: { ...baseData, assignmentTitle: assignmentTitle ?? null, assignmentTitle2: assignmentTitle2 ?? null, assignmentTitle3: assignmentTitle3 ?? null } });
    } catch {
      lesson = await db.lesson.create({ data: baseData });
    }
    return NextResponse.json(lesson, { status: 201 });
  } catch (err) {
    console.error("[lessons POST]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
