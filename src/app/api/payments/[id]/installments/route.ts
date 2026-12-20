import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { computeStatus } from "@/lib/payment-utils";
import { sendTelegramMessage } from "@/lib/telegram";

function formatCurrency(n: number) {
  return n.toLocaleString("uz-UZ") + " UZS";
}

function formatDate(d: Date | string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("uz-UZ", { day: "2-digit", month: "long", year: "numeric" });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
    const { id: paymentId } = await params;
    const data = await req.json();

    const thisAmount = parseFloat(data.amount);
    const thisDate = new Date(data.paidDate);

    await db.installment.create({
      data: {
        paymentId,
        amount: thisAmount,
        paidDate: thisDate,
        notes: data.notes ?? null,
      },
    });

    // Recompute amountPaid from all installments
    const allInstallments = await db.installment.findMany({ where: { paymentId } });
    const totalPaid = allInstallments.reduce((sum, i) => sum + i.amount, 0);

    const payment = await db.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: {
        student: { select: { id: true, fullName: true, telegramChatId: true, discountAmount: true, discountType: true } },
        installments: false,
      },
    });

    const lastPaidDate = allInstallments
      .map((i) => i.paidDate)
      .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

    // Compute discount so status reflects effective due (not raw list price)
    const { student } = payment;
    let discountAmt = 0;
    if (student?.discountType?.isPercentage) {
      discountAmt = student.discountAmount ?? (payment.amountDue * student.discountType.discountValue) / 100;
    } else if (student?.discountAmount) {
      discountAmt = student.discountAmount;
    }
    const effDue = Math.max(0, payment.amountDue - discountAmt);

    const updated = await db.payment.update({
      where: { id: paymentId },
      data: {
        amountPaid: totalPaid,
        paidDate: totalPaid >= effDue ? lastPaidDate : null,
        status: computeStatus(effDue, totalPaid, payment.dueDate),
      },
      include: { installments: { orderBy: { paidDate: "asc" } } },
    });

    // Send Telegram notification to student
    if (student?.telegramChatId) {
      const effectiveDue = effDue;
      const remaining = Math.max(0, effectiveDue - totalPaid);

      let msg =
        `💳 <b>To'lov qabul qilindi!</b>\n\n` +
        `👤 ${student.fullName}\n\n` +
        `💵 <b>Bu safar to'langan:</b> ${formatCurrency(thisAmount)}\n` +
        `📅 <b>To'lov sanasi:</b> ${formatDate(thisDate)}\n\n` +
        `📊 <b>Umumiy holat:</b>\n`;

      if (discountAmt > 0) {
        const name = student.discountType?.name ?? "Chegirma";
        msg += `• Jami summa: ${formatCurrency(payment.amountDue)}\n`;
        msg += `• Chegirma (${name}): −${formatCurrency(discountAmt)}\n`;
        msg += `• To'lash kerak: ${formatCurrency(effectiveDue)}\n`;
      } else {
        msg += `• Jami summa: ${formatCurrency(payment.amountDue)}\n`;
      }

      msg +=
        `• To'langan: ${formatCurrency(totalPaid)}\n` +
        `• Qoldiq: <b>${formatCurrency(remaining)}</b>\n` +
        `• Muddat: ${formatDate(payment.dueDate)}\n`;

      if (remaining <= 0) {
        msg += `\n✅ <b>To'lov to'liq amalga oshirildi!</b>`;
      }

      msg += `\n\n🔄 To'liq holatni ko'rish uchun "Mening Holatim" tugmasini bosing.`;

      sendTelegramMessage(student.telegramChatId, msg).catch(() => {});
    }

    return NextResponse.json(updated, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Failed to add installment" }, { status: 500 });
  }
}
