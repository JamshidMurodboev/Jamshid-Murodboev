export function computeStatus(due: number, paid: number, dueDate: Date): "PAID" | "PENDING" | "OVERDUE" {
  if (paid >= due) return "PAID";
  if (new Date() > dueDate) return "OVERDUE";
  return "PENDING";
}

export function computeDiscount(
  discountType: { discountValue: number; isPercentage: boolean } | null | undefined,
  discountAmount: number | null | undefined,
  totalDue: number,
): number {
  if (!discountType && !discountAmount) return 0;
  if (discountType?.isPercentage) {
    return discountAmount ?? Math.round((totalDue * discountType.discountValue) / 100);
  }
  return discountAmount ?? 0;
}
