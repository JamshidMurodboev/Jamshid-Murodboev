"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { formatDate, formatCurrency } from "@/lib/utils";
import { computeDiscount } from "@/lib/payment-utils";
import { downloadCSV, downloadExcel, openPrintWindow } from "@/lib/export";
import { useLanguage } from "@/context/lang-context";
import { CreditCard, AlertCircle, CheckCircle2, Clock, Download, FileSpreadsheet, FileText, Printer, Gift, Search } from "lucide-react";
import { Input } from "@/components/ui/input";

interface StudentInfo {
  id: string;
  fullName: string;
  priceCharged?: number | null;
  discountAmount?: number | null;
  batch: { id: string; name: string };
  package?: { id: string; name: string; listPrice?: number } | null;
  discountType?: { id: string; name: string; discountValue: number; isPercentage: boolean } | null;
  scholarships: { scholarship: { id: string; name: string; shortCode: string } }[];
}

interface PaymentRow {
  id: string;
  type: "payment" | "free";
  amountDue: number;
  amountPaid: number;
  dueDate: string | null;
  paidDate?: string | null;
  status: "PAID" | "PENDING" | "OVERDUE" | "FREE";
  notes?: string | null;
  student: StudentInfo;
}

const STATUS_VARIANT: Record<string, "success" | "warning" | "destructive"> = {
  PAID: "success", PENDING: "warning", OVERDUE: "destructive",
};

function discountLabel(student: StudentInfo): string {
  const parts: string[] = [];
  if (student.discountType) {
    parts.push(student.discountType.name);
  }
  if (student.scholarships.length > 0) {
    parts.push(student.scholarships.map((s) => s.scholarship.shortCode).join(", "));
  }
  return parts.join(" · ");
}

interface Batch { id: string; name: string }
interface AllPackage { id: string; name: string }

export function PaymentsClient() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("all");
  const [batchFilter, setBatchFilter] = useState("all");
  const [packageFilter, setPackageFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [allPackages, setAllPackages] = useState<AllPackage[]>([]);

  useEffect(() => {
    setLoading(true);
    const url = status === "all" ? "/api/payments" : `/api/payments?status=${status}`;
    fetch(url)
      .then((r) => r.json())
      .then(setRows)
      .finally(() => setLoading(false));
  }, [status]);

  useEffect(() => {
    fetch("/api/batches").then((r) => r.json()).then(setBatches);
  }, []);

  useEffect(() => {
    const pkgs = Array.from(
      new Map(rows.filter((r) => r.student.package).map((r) => [r.student.package!.name, r.student.package!])).values()
    );
    setAllPackages(pkgs);
  }, [rows]);

  const filteredRows = rows.filter((r) => {
    if (batchFilter !== "all" && r.student.batch.id !== batchFilter) return false;
    if (packageFilter !== "all" && r.student.package?.name !== packageFilter) return false;
    if (search && !r.student.fullName.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const paymentRows = filteredRows.filter((r) => r.type === "payment");
  const freeRows = filteredRows.filter((r) => r.type === "free");

  // Effective due for a row: subtract discount when amountDue ≈ listPrice (Case 1)
  const rowEffective = (p: PaymentRow): number => {
    const lp = p.student.package?.listPrice;
    const raw = computeDiscount(p.student.discountType, p.student.discountAmount);
    if (lp && Math.abs(p.amountDue - lp) < 500) return Math.max(0, p.amountDue - raw);
    return p.amountDue;
  };
  const getEffectiveStatus = (p: PaymentRow) => {
    const eff = rowEffective(p);
    return eff > 0 && p.amountPaid >= eff ? "PAID" : p.status;
  };
  const overdue = paymentRows.filter((p) => getEffectiveStatus(p) === "OVERDUE");
  const paid = paymentRows.filter((p) => getEffectiveStatus(p) === "PAID");
  const pending = paymentRows.filter((p) => getEffectiveStatus(p) === "PENDING");
  const totalDue = paymentRows.reduce((s, p) => s + p.amountDue, 0);
  const totalPaid = paymentRows.reduce((s, p) => s + p.amountPaid, 0);

  function toExportRows() {
    return filteredRows.map((p) => ({
      Student: p.student.fullName,
      Batch: p.student.batch.name,
      Package: p.student.package?.name ?? "",
      Discount: discountLabel(p.student),
      "Due Date": p.dueDate ? formatDate(p.dueDate) : "",
      "Amount Due": p.amountDue,
      Paid: p.amountPaid,
      Balance: p.amountDue - p.amountPaid,
      "Paid On": p.paidDate ? formatDate(p.paidDate) : "",
      Status: p.status,
      Notes: p.notes ?? "",
    }));
  }

  function handleExportCSV() { downloadCSV(toExportRows(), "payments"); }
  function handleExportExcel() { downloadExcel(toExportRows(), "Payments", "payments"); }
  function handleExportPDF() {
    const cols = ["Student", "Batch", "Package", "Discount", "Due Date", "Amount Due", "Paid", "Balance", "Paid On", "Status"];
    const exportRows = toExportRows();
    const tableHtml = `<table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${exportRows.map((r) => `<tr>${cols.map((c) => `<td>${(r as Record<string, unknown>)[c] ?? ""}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    openPrintWindow("Payments", tableHtml);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h1 className="text-2xl font-bold">{t.payments.title}</h1>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Talabani qidirish..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 max-w-xs"
          />
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t.common.all}</SelectItem>
              <SelectItem value="PENDING">{t.payments.pending}</SelectItem>
              <SelectItem value="OVERDUE">{t.payments.overdue}</SelectItem>
              <SelectItem value="PAID">{t.payments.paid}</SelectItem>
              <SelectItem value="FREE">{t.payments.free}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={batchFilter} onValueChange={setBatchFilter}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder={t.batches.title} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t.batches.title}: {t.common.all}</SelectItem>
              {batches.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {allPackages.length > 0 && (
            <Select value={packageFilter} onValueChange={setPackageFilter}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder={t.students.package} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.students.package}: {t.common.all}</SelectItem>
                {allPackages.map((p) => (
                  <SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" disabled={rows.length === 0}>
                <Download className="mr-1.5 h-4 w-4" /> {t.attendance.exportMenu}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleExportCSV}>
                <FileText className="mr-2 h-4 w-4" /> {t.attendance.exportCsv}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportExcel}>
                <FileSpreadsheet className="mr-2 h-4 w-4" /> {t.attendance.exportExcel}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportPDF}>
                <Printer className="mr-2 h-4 w-4" /> {t.attendance.exportPdf}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

      {/* Summary tiles */}
      {!loading && rows.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <SummaryTile
            icon={<CreditCard className="h-4 w-4" />}
            label={t.payments.amountDue}
            value={formatCurrency(totalDue)}
            color="blue"
          />
          <SummaryTile
            icon={<CheckCircle2 className="h-4 w-4" />}
            label={`${t.payments.paid} (${paid.length})`}
            value={formatCurrency(totalPaid)}
            color="green"
          />
          <SummaryTile
            icon={<Clock className="h-4 w-4" />}
            label={`${t.payments.pending} (${pending.length})`}
            value={formatCurrency(pending.reduce((s, p) => s + Math.max(0, rowEffective(p) - p.amountPaid), 0))}
            color="amber"
          />
          <SummaryTile
            icon={<AlertCircle className="h-4 w-4" />}
            label={`${t.payments.overdue} (${overdue.length})`}
            value={formatCurrency(overdue.reduce((s, p) => s + Math.max(0, rowEffective(p) - p.amountPaid), 0))}
            color="red"
          />
          <SummaryTile
            icon={<Gift className="h-4 w-4" />}
            label={`${t.payments.free} (${freeRows.length})`}
            value={`${freeRows.length} ${t.dashboard.students.toLowerCase()}`}
            color="purple"
          />
        </div>
      )}

      {overdue.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            <strong>{overdue.length}</strong> {t.payments.overdue.toLowerCase()}
          </span>
        </div>
      )}

      {loading ? (
        <PaymentsSkeleton />
      ) : filteredRows.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
            <CreditCard className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="mt-4 text-base font-semibold">{t.payments.noPayments}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {status !== "all" ? t.common.noData : t.payments.noPaymentsYet}
          </p>
        </div>
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>{t.payments.student}</TableHead>
                <TableHead className="hidden sm:table-cell">{t.batches.title}</TableHead>
                <TableHead className="hidden md:table-cell">{t.students.package}</TableHead>
                <TableHead className="hidden md:table-cell">{t.payments.discount}</TableHead>
                <TableHead className="hidden sm:table-cell">{t.payments.dueDate}</TableHead>
                <TableHead>{t.payments.amountDue}</TableHead>
                <TableHead>{t.payments.paid}</TableHead>
                <TableHead>{t.students.balance}</TableHead>
                <TableHead className="hidden sm:table-cell">{t.payments.paidOn}</TableHead>
                <TableHead>{t.common.status}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((p) => {
                const discount = discountLabel(p.student);
                const isFree = p.type === "free";
                const listPrice = p.student.package?.listPrice;
                const effDue = rowEffective(p);
                const balance = Math.max(0, effDue - p.amountPaid);
                // Show discount strikethrough when effective due differs from stored amountDue
                const showDiscount = effDue !== p.amountDue || (listPrice != null && listPrice !== p.amountDue);
                const effectiveStatus = effDue > 0 && p.amountPaid >= effDue ? "PAID" : p.status;
                const isOverdue = effectiveStatus === "OVERDUE";
                return (
                  <TableRow key={p.id} className={isOverdue ? "bg-destructive/5" : isFree ? "bg-emerald-50/40 dark:bg-emerald-900/10" : ""}>
                    <TableCell>
                      <Link href={`/students/${p.student.id}`} className="font-medium hover:underline">
                        {p.student.fullName}
                      </Link>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground hidden sm:table-cell">{p.student.batch.name}</TableCell>
                    <TableCell className="text-sm hidden md:table-cell">{p.student.package?.name ?? <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-sm hidden md:table-cell">
                      {discount
                        ? <span className="text-violet-700 dark:text-violet-400">{discount}</span>
                        : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{p.dueDate ? formatDate(p.dueDate) : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell>
                      {showDiscount && listPrice ? (
                        <span className="flex flex-col gap-0.5">
                          <span className="line-through text-muted-foreground text-xs">{formatCurrency(listPrice)}</span>
                          <span>{formatCurrency(effDue)}</span>
                        </span>
                      ) : (
                        formatCurrency(effDue)
                      )}
                    </TableCell>
                    <TableCell>{formatCurrency(p.amountPaid)}</TableCell>
                    <TableCell className={balance > 0 ? "text-destructive font-medium" : "text-green-600 dark:text-green-400"}>
                      {balance > 0 ? formatCurrency(balance) : "—"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{p.paidDate ? formatDate(p.paidDate) : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell>
                      {isFree
                        ? <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400">FREE</Badge>
                        : <Badge variant={STATUS_VARIANT[effectiveStatus]}>{effectiveStatus}</Badge>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function SummaryTile({ icon, label, value, color }: {
  icon: React.ReactNode; label: string; value: string;
  color: "blue" | "green" | "amber" | "red" | "purple";
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400",
    green: "bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400",
    red: "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400",
    purple: "bg-violet-50 text-violet-700 dark:bg-violet-900/20 dark:text-violet-400",
  }[color];
  return (
    <div className={`rounded-lg p-3 ${colors}`}>
      <div className="flex items-center gap-2 mb-1 opacity-80">{icon}<span className="text-xs font-medium">{label}</span></div>
      <p className="text-sm font-bold">{value}</p>
    </div>
  );
}

function PaymentsSkeleton() {
  return (
    <div className="rounded-md border overflow-hidden">
      <div className="bg-muted/40 p-3">
        <div className="grid grid-cols-10 gap-4">
          {[...Array(10)].map((_, i) => <Skeleton key={i} className="h-4 w-16" />)}
        </div>
      </div>
      {[...Array(6)].map((_, i) => (
        <div key={i} className="border-t p-4">
          <div className="grid grid-cols-10 gap-4">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
