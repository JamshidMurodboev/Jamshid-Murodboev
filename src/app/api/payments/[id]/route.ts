import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { computeStatus, effectiveDue } from "@/lib/payment-utils";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
    const { id } = await params;
    const data = await req.json();

    const existing = await db.payment.findUniqueOrThrow({
      where: { id },
      include: { student: { select: { discountAmount: true, package: { select: { listPrice: true } } } } },
    });
    const amountDue = data.amountDue !== undefined ? parseFloat(data.amountDue) : existing.amountDue;
    const dueDate = data.dueDate ? new Date(data.dueDate) : existing.dueDate;
    const effDue = effectiveDue(amountDue, existing.student.package?.listPrice, existing.student.discountAmount);

    const payment = await db.payment.update({
      where: { id },
      data: {
        amountDue,
        dueDate,
        status: computeStatus(effDue, existing.amountPaid, dueDate),
        notes: data.notes !== undefined ? data.notes : existing.notes,
      },
      include: { installments: { orderBy: { paidDate: "asc" } } },
    });
    return NextResponse.json(payment);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  }
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
    const { id } = await params;
    await db.payment.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}
