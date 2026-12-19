export function computeStatus(due: number, paid: number, dueDate: Date): "PAID" | "PENDING" | "OVERDUE" {
  if (paid >= due) return "PAID";
  if (new Date() > dueDate) return "OVERDUE";
  return "PENDING";
}

export function computeDiscount(
  discountType: { discountValue: number; isPercentage: boolean } | null | undefined,
  discountAmount: number | null | undefined,
): number {
  if (!discountType) return 0;
  return discountAmount ?? 0;
}
