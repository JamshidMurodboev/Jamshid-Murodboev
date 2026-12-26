import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
    const { id } = await params;
    const student = await db.student.findUnique({
      where: { id },
      include: {
        batch: true,
        package: true,
        progressStage: true,
        discountType: true,
        scholarships: { include: { scholarship: true } },
        payments: {
          orderBy: { dueDate: "asc" },
          include: { installments: { orderBy: { paidDate: "asc" } } },
        },
        createdBy: { select: { name: true } },
        updatedBy: { select: { name: true } },
      },
    });
    if (!student) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(student);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const data = await req.json();

    const newPrice = data.priceCharged !== undefined ? (data.priceCharged ? parseFloat(data.priceCharged) : null) : undefined;

    const student = await db.$transaction(async (tx) => {
      const s = await tx.student.update({
        where: { id },
        data: {
          fullName: data.fullName,
          dob: data.dob !== undefined ? (data.dob ? new Date(data.dob) : null) : undefined,
          phone: data.phone,
          batchId: data.batchId,
          packageId: data.packageId ?? null,
          joiningDate: data.joiningDate ? new Date(data.joiningDate) : undefined,
          major: data.major,
          degree: data.degree ?? null,
          priceCharged: newPrice,
          priceCurrency: data.priceCurrency ?? undefined,
          priceOriginalAmount: data.priceOriginalAmount !== undefined ? (data.priceOriginalAmount ? parseFloat(data.priceOriginalAmount) : null) : undefined,
          discountTypeId: data.discountTypeId ?? null,
          discountAmount: data.discountAmount !== undefined ? (data.discountAmount ? parseFloat(data.discountAmount) : null) : undefined,
          progressStageId: data.progressStageId ?? null,
          finalResult: data.finalResult,
          notes: data.notes,
          archived: data.archived,
          updatedById: session.userId,
          ...(data.scholarshipIds !== undefined && {
            scholarships: {
              deleteMany: {},
              create: data.scholarshipIds.map((sid: string) => ({ scholarshipId: sid })),
            },
          }),
        },
        include: {
          batch: { select: { id: true, name: true } },
          package: true,
          progressStage: true,
          discountType: true,
          scholarships: { include: { scholarship: true } },
          payments: {
            orderBy: { dueDate: "asc" },
            include: { installments: { orderBy: { paidDate: "asc" } } },
          },
        },
      });

      // Sync first payment's amountDue when price changes
      if (newPrice !== undefined && newPrice !== null && newPrice > 0) {
        const { computeStatus, effectiveDue } = await import("@/lib/payment-utils");
        const discountAmt = s.discountAmount ?? 0;
        const listPrice = s.package?.listPrice ?? undefined;
        const effDue = effectiveDue(newPrice, listPrice, discountAmt);
        if (s.payments.length > 0) {
          const first = s.payments[0];
          await tx.payment.update({
            where: { id: first.id },
            data: {
              amountDue: newPrice,
              status: computeStatus(effDue, first.amountPaid, first.dueDate),
            },
          });
        } else if (data.paymentDueDate) {
          const dueDate = new Date(data.paymentDueDate);
          await tx.payment.create({
            data: {
              studentId: id,
              amountDue: newPrice,
              amountPaid: 0,
              dueDate,
              status: computeStatus(effDue, 0, dueDate),
              notes: null,
            },
          });
        }
      }

      return tx.student.findUniqueOrThrow({
        where: { id },
        include: {
          batch: { select: { id: true, name: true } },
          package: true,
          progressStage: true,
          discountType: true,
          scholarships: { include: { scholarship: true } },
          payments: {
            orderBy: { dueDate: "asc" },
            include: { installments: { orderBy: { paidDate: "asc" } } },
          },
        },
      });
    });

    return NextResponse.json(student);
  } catch (err) {
    if (err instanceof Error && (err.message === "Unauthorized" || err.message === "Forbidden")) {
      return NextResponse.json({ error: err.message }, { status: err.message === "Unauthorized" ? 401 : 403 });
    }
    console.error(err);
    return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  }
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
    const { id } = await params;
    await db.student.update({ where: { id }, data: { archived: true } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to archive" }, { status: 500 });
  }
}
