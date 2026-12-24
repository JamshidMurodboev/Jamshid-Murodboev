"use client";
import { useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import {
  Plus, Search, Users, LayoutGrid, List, Download,
  FileSpreadsheet, FileText, Printer, X,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { computeDiscount } from "@/lib/payment-utils";
import { downloadCSV, downloadExcel, openPrintWindow } from "@/lib/export";
import { useLanguage } from "@/context/lang-context";

interface Batch { id: string; name: string }
interface Package { id: string; name: string; listPrice: number }
interface Scholarship { id: string; name: string; shortCode: string }
interface ProgressStage { id: string; name: string }
interface DiscountType { id: string; name: string; discountValue: number; isPercentage: boolean }
interface Payment { amountDue: number; amountPaid: number; status: string }
interface Student {
  id: string; fullName: string; phone?: string; dob?: string; degree?: string;
  major?: string; priceCharged?: number; priceCurrency?: string;
  priceOriginalAmount?: number; notes?: string;
  joiningDate: string;
  finalResult?: string;
  batch: { id: string; name: string };
  package?: Package;
  progressStage?: ProgressStage;
  discountType?: DiscountType;
  discountAmount?: number;
  scholarships: { scholarship: Scholarship }[];
  payments: Payment[];
}

const DEGREES = ["BACHELOR", "MASTER", "PHD", "EXCHANGE"];

export function StudentsClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { t } = useLanguage();

  const [students, setStudents] = useState<Student[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [stages, setStages] = useState<ProgressStage[]>([]);
  const [discounts, setDiscounts] = useState<DiscountType[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedBatch, setSelectedBatch] = useState(searchParams.get("batchId") ?? "all");
  const [stageFilter, setStageFilter] = useState("all");
  const [balanceFilter, setBalanceFilter] = useState("all");
  const [view, setView] = useState<"table" | "kanban">("table");
  const [formBatchId, setFormBatchId] = useState("");
  const [priceCurrency, setPriceCurrency] = useState("UZS");
  const [formDiscountId, setFormDiscountId] = useState("__none__");
  const [packageFilter, setPackageFilter] = useState("all");

  // Bulk action state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<"stage" | "batch" | "scholarship">("stage");
  const [bulkValue, setBulkValue] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);

  const loadStudents = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedBatch !== "all") params.set("batchId", selectedBatch);
    if (search) params.set("search", search);
    if (stageFilter !== "all") params.set("stage", stageFilter);
    const res = await fetch(`/api/students?${params}`);
    if (!res.ok) { setStudents([]); setSelectedIds(new Set()); return; }
    const data = await res.json();
    setStudents(Array.isArray(data) ? data : []);
    setSelectedIds(new Set());
  }, [selectedBatch, search, stageFilter]);

  useEffect(() => {
    Promise.all([
      fetch("/api/batches").then((r) => r.ok ? r.json() : []),
      fetch("/api/scholarships").then((r) => r.ok ? r.json() : []),
      fetch("/api/progress-stages").then((r) => r.ok ? r.json() : []),
      fetch("/api/discount-types").then((r) => r.ok ? r.json() : []),
    ]).then(([bs, ss, st, dt]) => {
      setBatches(Array.isArray(bs) ? bs : []);
      setScholarships(Array.isArray(ss) ? ss : []);
      setStages(Array.isArray(st) ? st : []);
      setDiscounts(Array.isArray(dt) ? dt : []);
    });
  }, []);

  useEffect(() => {
    setLoading(true);
    loadStudents().finally(() => setLoading(false));
  }, [loadStudents]);

  useEffect(() => {
    if (open) {
      setFormBatchId(selectedBatch !== "all" ? selectedBatch : "");
      setPriceCurrency("UZS");
      setFormDiscountId("__none__");
    }
  }, [open, selectedBatch]);

  useEffect(() => {
    if (formBatchId) {
      fetch(`/api/batches/${formBatchId}`)
        .then((r) => r.json())
        .then((b) => setPackages(b.packages ?? []));
    } else {
      setPackages([]);
    }
  }, [formBatchId]);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const scholarshipIds = Array.from(fd.getAll("scholarshipIds")) as string[];
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fd.get("fullName"),
          phone: fd.get("phone") || null,
          dob: fd.get("dob") || null,
          batchId: fd.get("batchId"),
          packageId: fd.get("packageId") || null,
          major: fd.get("major") || null,
          degree: fd.get("degree") || null,
          priceCharged: (priceCurrency === "TL" || priceCurrency === "USD") ? (fd.get("priceChargedUZS") || null) : (fd.get("priceCharged") || null),
          priceCurrency,
          priceOriginalAmount: (priceCurrency === "TL" || priceCurrency === "USD") ? (fd.get("priceCharged") || null) : null,
          discountTypeId: (fd.get("discountTypeId") === "__none__" ? null : fd.get("discountTypeId")) || null,
          discountAmount: fd.get("discountAmount") || null,
          progressStageId: (fd.get("progressStageId") === "__none__" ? null : fd.get("progressStageId")) || null,
          notes: fd.get("notes") || null,
          scholarshipIds,
          paymentDueDate: fd.get("paymentDueDate") || null,
          amountPaid: fd.get("amountPaid") || null,
          paymentNotes: fd.get("paymentNotes") || null,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      await loadStudents();
      setOpen(false);
      toast({ title: t.students.addStudent });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkApply() {
    if (!bulkValue || !selectedIds.size) return;
    setBulkSaving(true);
    try {
      const res = await fetch("/api/students/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentIds: Array.from(selectedIds), action: bulkAction, value: bulkValue }),
      });
      if (!res.ok) throw new Error("Failed");
      const { count } = await res.json();
      await loadStudents();
      setBulkOpen(false);
      setBulkValue("");
      toast({ title: t.common.updated });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setBulkSaving(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === displayedStudents.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(displayedStudents.map((s) => s.id)));
    }
  }

  // Export helpers
  function studentsToRows(list: Student[]) {
    return list.map((s) => ({
      "Full Name": s.fullName,
      "Phone": s.phone ?? "",
      "Date of Birth": s.dob ? s.dob.slice(0, 10) : "",
      "Batch": s.batch.name,
      "Package": s.package?.name ?? "",
      "Degree": s.degree ?? "",
      "Major": s.major ?? "",
      "Price (UZS)": s.priceCharged ?? "",
      "Currency": s.priceCurrency ?? "UZS",
      "TL Amount": s.priceOriginalAmount ?? "",
      "Discount": s.discountType?.name ?? "",
      "Stage": s.progressStage?.name ?? "",
      "Result": s.finalResult ?? "",
      "Scholarships": s.scholarships.map(({ scholarship: sc }) => sc.shortCode).join(", "),
      "Notes": s.notes ?? "",
    }));
  }

  function handleExportCSV() {
    const exportList = selectedIds.size > 0 ? displayedStudents.filter((s) => selectedIds.has(s.id)) : displayedStudents;
    downloadCSV(studentsToRows(exportList), "students");
  }

  function handleExportExcel() {
    const exportList = selectedIds.size > 0 ? displayedStudents.filter((s) => selectedIds.has(s.id)) : displayedStudents;
    downloadExcel(studentsToRows(exportList), "Students", "students");
  }

  function handleExportPDF() {
    const exportList = selectedIds.size > 0 ? displayedStudents.filter((s) => selectedIds.has(s.id)) : displayedStudents;
    const rows = exportList.map((s) => `
      <tr>
        <td>${s.fullName}</td>
        <td>${s.phone ?? ""}</td>
        <td>${s.batch.name}</td>
        <td>${s.package?.name ?? ""}</td>
        <td>${s.degree ?? ""}</td>
        <td>${s.progressStage?.name ?? ""}</td>
        <td>${s.finalResult ?? ""}</td>
        <td>${s.priceCharged ? s.priceCharged.toLocaleString() : ""} ${s.priceCurrency ?? "UZS"}</td>
        <td>${s.scholarships.map(({ scholarship: sc }) => sc.shortCode).join(", ")}</td>
      </tr>`).join("");
    openPrintWindow("Students Report", `
      <table>
        <thead><tr>
          <th>Name</th><th>Phone</th><th>Batch</th><th>Package</th><th>Degree</th>
          <th>Stage</th><th>Result</th><th>Price</th><th>Scholarships</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>`);
  }

  const isFreeStudent = (s: Student) => !s.package && s.payments.length === 0;

  const effectivePrice = (s: Student): number => {
    const sumAmountDue = s.payments.reduce((sum, p) => sum + p.amountDue, 0);
    const lp = s.package?.listPrice;
    const rawDiscount = computeDiscount(s.discountType, s.discountAmount);
    if (sumAmountDue === 0) return Math.max(0, (lp ?? 0) - rawDiscount);
    if (lp && Math.abs(sumAmountDue - lp) < 500) return Math.max(0, sumAmountDue - rawDiscount);
    return sumAmountDue;
  };

  const balance = (s: Student) => {
    if (isFreeStudent(s)) return 0;
    const totalPaid = s.payments.reduce((sum, p) => sum + p.amountPaid, 0);
    return Math.max(0, effectivePrice(s) - totalPaid);
  };

  const allPackages = Array.from(
    new Map(students.filter((s) => s.package).map((s) => [s.package!.name, s.package!])).values()
  );

  const displayedStudents = students.filter((s) => {
    if (balanceFilter === "withBalance" && balance(s) <= 0) return false;
    if (balanceFilter === "noBalance" && balance(s) > 0) return false;
    if (packageFilter !== "all" && s.package?.name !== packageFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t.students.title}</h1>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Download className="mr-1.5 h-3.5 w-3.5" />
                {t.attendance.exportMenu} {selectedIds.size > 0 ? `(${selectedIds.size})` : ""}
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
          <Button onClick={() => setOpen(true)}>
            <Plus className="mr-2 h-4 w-4" /> {t.students.addStudent}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={t.students.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={selectedBatch} onValueChange={setSelectedBatch}>
          <SelectTrigger className="w-36 sm:w-44">
            <SelectValue placeholder={t.students.allBatches} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t.students.allBatches}</SelectItem>
            {batches.map((b) => (
              <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={stageFilter} onValueChange={setStageFilter}>
          <SelectTrigger className="w-36 sm:w-44">
            <SelectValue placeholder={t.students.allStages} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t.students.allStages}</SelectItem>
            {stages.map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={balanceFilter} onValueChange={setBalanceFilter}>
          <SelectTrigger className="w-36 sm:w-44">
            <SelectValue placeholder={t.students.balanceStatus} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t.students.balanceStatus}</SelectItem>
            <SelectItem value="withBalance">{t.students.withBalance}</SelectItem>
            <SelectItem value="noBalance">{t.students.noBalance}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={packageFilter} onValueChange={setPackageFilter}>
          <SelectTrigger className="w-36 sm:w-44">
            <SelectValue placeholder={t.students.package} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t.students.package}</SelectItem>
            {allPackages.map((p) => (
              <SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex rounded-md border overflow-hidden">
          <button
            onClick={() => setView("table")}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm transition-colors ${
              view === "table" ? "bg-primary text-primary-foreground" : "hover:bg-muted"
            }`}
          >
            <List className="h-3.5 w-3.5" /> Table
          </button>
          <button
            onClick={() => setView("kanban")}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm transition-colors ${
              view === "kanban" ? "bg-primary text-primary-foreground" : "hover:bg-muted"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> Kanban
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : displayedStudents.length === 0 ? (
        <EmptyState onAdd={() => setOpen(true)} />
      ) : view === "kanban" ? (
        <KanbanView students={displayedStudents} stages={stages} balance={balance} onNavigate={(id) => router.push(`/students/${id}`)} />
      ) : (
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="w-10">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={displayedStudents.length > 0 && selectedIds.size === displayedStudents.length}
                    onChange={toggleSelectAll}
                  />
                </TableHead>
                <TableHead>{t.students.fullName}</TableHead>
                <TableHead className="hidden sm:table-cell">{t.batches.title}</TableHead>
                <TableHead className="hidden md:table-cell">{t.students.package}</TableHead>
                <TableHead className="hidden lg:table-cell">{t.students.scholarships}</TableHead>
                <TableHead className="hidden md:table-cell">{t.students.progressStage}</TableHead>
                <TableHead className="hidden lg:table-cell">{t.students.discountType}</TableHead>
                <TableHead className="hidden sm:table-cell">Narx</TableHead>
                <TableHead>{t.students.balance}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayedStudents.map((s) => (
                <TableRow
                  key={s.id}
                  className={`cursor-pointer hover:bg-muted/30 transition-colors ${selectedIds.has(s.id) ? "bg-primary/5" : ""}`}
                  onClick={() => router.push(`/students/${s.id}`)}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={selectedIds.has(s.id)}
                      onChange={() => toggleSelect(s.id)}
                    />
                  </TableCell>
                  <TableCell className="font-medium">{s.fullName}</TableCell>
                  <TableCell className="text-sm text-muted-foreground hidden sm:table-cell">{s.batch.name}</TableCell>
                  <TableCell className="hidden md:table-cell">{s.package?.name ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {s.scholarships.map(({ scholarship: sc }) => (
                        <Badge key={sc.id} variant="outline" className="text-xs">{sc.shortCode}</Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {s.progressStage ? (
                      <Badge variant="secondary" className="text-xs">{s.progressStage.name}</Badge>
                    ) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-sm hidden lg:table-cell">
                    {s.discountType ? (
                      <span>
                        {s.discountType.name}
                        {s.discountAmount ? <span className="text-muted-foreground ml-1">({formatCurrency(s.discountAmount)})</span> : null}
                      </span>
                    ) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell text-sm">
                    {isFreeStudent(s) || (s.package && effectivePrice(s) === 0) ? (
                      <span className="flex flex-col leading-tight">
                        {s.package?.listPrice && <span className="line-through text-muted-foreground text-xs">{formatCurrency(s.package.listPrice)}</span>}
                        <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 text-xs">Bepul</Badge>
                      </span>
                    ) : s.package?.listPrice && effectivePrice(s) < s.package.listPrice ? (
                      <span className="flex flex-col leading-tight">
                        <span className="line-through text-muted-foreground text-xs">{formatCurrency(s.package.listPrice)}</span>
                        <span className="font-medium">{formatCurrency(effectivePrice(s))}</span>
                      </span>
                    ) : (
                      <span className="font-medium">{formatCurrency(effectivePrice(s))}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {isFreeStudent(s) ? (
                      <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 text-xs">Bepul</Badge>
                    ) : balance(s) > 0 ? (
                      <span className="font-medium text-destructive">{formatCurrency(balance(s))}</span>
                    ) : (
                      <span className="font-medium text-green-600 dark:text-green-400">{t.payments.paid}</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Floating bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-4 inset-x-0 z-50 flex justify-center pointer-events-none px-4">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border bg-background px-5 py-2.5 shadow-xl">
            <span className="text-sm font-semibold">{selectedIds.size} {t.students.selectAll.toLowerCase()}</span>
            <div className="h-4 w-px bg-border mx-1" />
            <Button size="sm" variant="outline" className="rounded-full h-7 text-xs"
              onClick={() => { setBulkAction("stage"); setBulkValue(""); setBulkOpen(true); }}>
              {t.students.moveToStage}
            </Button>
            <Button size="sm" variant="outline" className="rounded-full h-7 text-xs"
              onClick={() => { setBulkAction("batch"); setBulkValue(""); setBulkOpen(true); }}>
              {t.students.moveToBatch}
            </Button>
            <Button size="sm" variant="outline" className="rounded-full h-7 text-xs"
              onClick={() => { setBulkAction("scholarship"); setBulkValue(""); setBulkOpen(true); }}>
              {t.students.addScholarship}
            </Button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="ml-1 rounded-full p-1 hover:bg-muted transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Bulk action dialog */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {bulkAction === "stage" ? t.students.moveToStage :
               bulkAction === "batch" ? t.students.moveToBatch : t.students.addScholarship}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              {t.students.bulkAction}: <strong>{selectedIds.size}</strong>
            </p>
            {bulkAction === "stage" && (
              <Select value={bulkValue} onValueChange={setBulkValue}>
                <SelectTrigger><SelectValue placeholder={t.students.progressStage} /></SelectTrigger>
                <SelectContent>
                  {stages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {bulkAction === "batch" && (
              <Select value={bulkValue} onValueChange={setBulkValue}>
                <SelectTrigger><SelectValue placeholder={t.batches.title} /></SelectTrigger>
                <SelectContent>
                  {batches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {bulkAction === "scholarship" && (
              <Select value={bulkValue} onValueChange={setBulkValue}>
                <SelectTrigger><SelectValue placeholder={t.students.scholarships} /></SelectTrigger>
                <SelectContent>
                  {scholarships.map((s) => <SelectItem key={s.id} value={s.id}>{s.shortCode} — {s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkOpen(false)}>{t.common.cancel}</Button>
            <Button disabled={!bulkValue || bulkSaving} onClick={handleBulkApply}>
              {bulkSaving ? t.common.loading : t.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Student Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{t.students.addStudent}</DialogTitle></DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label htmlFor="fullName">{t.students.fullName} *</Label>
                <Input id="fullName" name="fullName" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">{t.students.phoneTelegram}</Label>
                <Input id="phone" name="phone" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dob">{t.students.dob}</Label>
                <Input id="dob" name="dob" type="date" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t.batches.title} *</Label>
                <Select name="batchId" required value={formBatchId} onValueChange={setFormBatchId}>
                  <SelectTrigger><SelectValue placeholder={t.batches.title} /></SelectTrigger>
                  <SelectContent>
                    {batches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t.students.package}</Label>
                <Select name="packageId" disabled={packages.length === 0}>
                  <SelectTrigger><SelectValue placeholder={packages.length === 0 ? t.batches.title : t.students.package} /></SelectTrigger>
                  <SelectContent>
                    {packages.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} — {p.listPrice.toLocaleString()} UZS</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t.students.degree}</Label>
                <Select name="degree">
                  <SelectTrigger><SelectValue placeholder={t.students.degree} /></SelectTrigger>
                  <SelectContent>
                    {DEGREES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="major">{t.students.major}</Label>
                <Input id="major" name="major" />
              </div>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>{t.students.currency}</Label>
                  <Select value={priceCurrency} onValueChange={setPriceCurrency}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UZS">{t.students.uzs}</SelectItem>
                      <SelectItem value="TL">{t.students.tl}</SelectItem>
                      <SelectItem value="USD">{t.students.usd}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="priceCharged">{priceCurrency === "TL" ? t.students.tl : priceCurrency === "USD" ? t.students.usd : t.students.price}</Label>
                  <Input id="priceCharged" name="priceCharged" type="number" min={0} />
                </div>
              </div>
              {(priceCurrency === "TL" || priceCurrency === "USD") && (
                <div className="space-y-2">
                  <Label htmlFor="priceChargedUZS">{t.students.uzsEquivalent}</Label>
                  <Input id="priceChargedUZS" name="priceChargedUZS" type="number" min={0} />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t.students.discountType}</Label>
                <Select name="discountTypeId" value={formDiscountId} onValueChange={setFormDiscountId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{t.common.none}</SelectItem>
                    {discounts.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {formDiscountId !== "__none__" && (
                <div className="space-y-2">
                  <Label htmlFor="discountAmount">{t.students.discountAmount}</Label>
                  <Input id="discountAmount" name="discountAmount" type="number" min={0} placeholder="0" />
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>{t.students.progressStage}</Label>
              <Select name="progressStageId" defaultValue="__none__">
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t.common.none}</SelectItem>
                  {stages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t.students.scholarshipsFor}</Label>
              <div className="flex flex-wrap gap-2">
                {scholarships.map((s) => (
                  <label key={s.id} className="flex items-center gap-1.5 text-sm cursor-pointer">
                    <input type="checkbox" name="scholarshipIds" value={s.id} className="rounded" />
                    {s.shortCode} — {s.name}
                  </label>
                ))}
              </div>
            </div>
            {/* Payment info */}
            <div className="rounded-md border p-4 space-y-3 bg-muted/30">
              <p className="text-sm font-medium">{t.students.paymentSection}</p>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="paymentDueDate">{t.payments.finalDueDate ?? "To'lov muddati"}</Label>
                  <Input id="paymentDueDate" name="paymentDueDate" type="date" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="amountPaid">{t.students.amountPaid}</Label>
                  <Input id="amountPaid" name="amountPaid" type="number" min={0} placeholder="0" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="paymentNotes">{t.students.paymentNotes}</Label>
                <Input id="paymentNotes" name="paymentNotes" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">{t.common.notes}</Label>
              <Textarea id="notes" name="notes" rows={3} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.students.addStudent}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function KanbanView({ students, stages, balance, onNavigate }: {
  students: Student[];
  stages: ProgressStage[];
  balance: (s: Student) => number;
  onNavigate: (id: string) => void;
}) {
  const unstaged = students.filter((s) => !s.progressStage);
  const columns = [
    ...stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      students: students.filter((s) => s.progressStage?.id === stage.id),
    })),
    ...(unstaged.length > 0 ? [{ id: "none", name: "No Stage", students: unstaged }] : []),
  ];

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {columns.map((col) => (
        <div key={col.id} className="w-64 shrink-0">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">{col.name}</h3>
            <Badge variant="secondary" className="text-xs">{col.students.length}</Badge>
          </div>
          <div className="space-y-2">
            {col.students.length === 0 ? (
              <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                No students
              </div>
            ) : (
              col.students.map((s) => (
                <Card
                  key={s.id}
                  className="cursor-pointer transition-shadow hover:shadow-md"
                  onClick={() => onNavigate(s.id)}
                >
                  <CardContent className="p-3">
                    <p className="font-medium text-sm leading-tight">{s.fullName}</p>
                    <p className="text-xs text-muted-foreground mt-1">{s.batch.name}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex gap-1 flex-wrap">
                        {s.scholarships.map(({ scholarship: sc }) => (
                          <Badge key={sc.id} variant="outline" className="text-[10px] px-1 py-0">{sc.shortCode}</Badge>
                        ))}
                      </div>
                      {s.payments.length > 0 && (
                        <span className={`text-xs font-medium ${balance(s) > 0 ? "text-destructive" : "text-green-600 dark:text-green-400"}`}>
                          {balance(s) > 0 ? formatCurrency(balance(s)) : "Paid"}
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
        <Users className="h-6 w-6 text-muted-foreground" />
      </div>
      <h3 className="mt-4 text-base font-semibold">{t.students.noStudents}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t.students.addFirst}</p>
      <Button className="mt-4" size="sm" onClick={onAdd}>
        <Plus className="mr-2 h-4 w-4" /> {t.students.addStudent}
      </Button>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="rounded-md border overflow-hidden">
      <div className="bg-muted/40 p-3">
        <div className="grid grid-cols-7 gap-4">
          {["", "Name", "Batch", "Package", "Scholarships", "Stage", "Balance"].map((h, i) => (
            <Skeleton key={i} className="h-4 w-16" />
          ))}
        </div>
      </div>
      {[...Array(5)].map((_, i) => (
        <div key={i} className="border-t p-4">
          <div className="grid grid-cols-7 gap-4">
            <Skeleton className="h-4 w-4" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}
