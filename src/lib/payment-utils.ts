export function computeStatus(due: number, paid: number, dueDate: Date): "PAID" | "PENDING" | "OVERDUE" {
  if (paid >= due) return "PAID";
  if (new Date() > dueDate) return "OVERDUE";
  return "PENDING";
}

/** Compute the effective amount due after discount. Mirrors rowEffective logic in payments-client. */
export function effectiveDue(
  amountDue: number,
  listPrice: number | null | undefined,
  discountAmount: number | null | undefined,
): number {
  const discount = discountAmount ?? 0;
  if (listPrice != null && Math.abs(amountDue - listPrice) < 500) {
    return Math.max(0, amountDue - discount);
  }
  return amountDue;
}

export function computeDiscount(
  discountType: { discountValue: number; isPercentage: boolean } | null | undefined,
  discountAmount: number | null | undefined,
): number {
  if (!discountType) return 0;
  return discountAmount ?? 0;
}
