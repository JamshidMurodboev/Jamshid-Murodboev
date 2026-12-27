import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const data = await req.json();
    const updateData = {
      ...(data.title !== undefined && { title: data.title || null }),
      ...(data.order !== undefined && { order: data.order }),
      ...(data.hasAttendance !== undefined && { hasAttendance: data.hasAttendance }),
      ...(data.assignmentCount !== undefined && { assignmentCount: Math.max(0, Math.min(3, data.assignmentCount)) }),
      ...(data.dueDate !== undefined && { dueDate: data.dueDate ? new Date(data.dueDate) : null }),
      ...(data.dueDate2 !== undefined && { dueDate2: data.dueDate2 ? new Date(data.dueDate2) : null }),
      ...(data.dueDate3 !== undefined && { dueDate3: data.dueDate3 ? new Date(data.dueDate3) : null }),
    };
    let lesson;
    try {
      lesson = await db.lesson.update({
        where: { id },
        data: {
          ...updateData,
          ...(data.assignmentTitle !== undefined && { assignmentTitle: data.assignmentTitle || null }),
          ...(data.assignmentTitle2 !== undefined && { assignmentTitle2: data.assignmentTitle2 || null }),
          ...(data.assignmentTitle3 !== undefined && { assignmentTitle3: data.assignmentTitle3 || null }),
        },
      });
    } catch {
      lesson = await db.lesson.update({ where: { id }, data: updateData });
    }
    return NextResponse.json(lesson);
  } catch (err) {
    console.error("[lessons PATCH]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { id } = await params;
    await db.lesson.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[lessons DELETE]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
