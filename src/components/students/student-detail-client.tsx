"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronLeft, Plus, Pencil, Trash2, GraduationCap, Phone, Calendar, Eye, EyeOff, Copy } from "lucide-react";
import { formatDate, formatCurrency } from "@/lib/utils";
import { computeDiscount } from "@/lib/payment-utils";
import { useLanguage } from "@/context/lang-context";

interface Installment {
  id: string; amount: number; paidDate: string; notes?: string;
}
interface Payment {
  id: string; amountDue: number; amountPaid: number; dueDate: string;
  paidDate?: string; status: "PAID" | "PENDING" | "OVERDUE"; notes?: string;
  installments: Installment[];
}
interface Student {
  id: string; fullName: string; phone?: string; dob?: string;
  major?: string; degree?: string; priceCharged?: number;
  priceCurrency?: string; priceOriginalAmount?: number; notes?: string;
  finalResult: string; documentLinks: string[];
  batch: { id: string; name: string };
  package?: { id: string; name: string; listPrice: number };
  progressStage?: { id: string; name: string };
  discountType?: { id: string; name: string; discountValue: number; isPercentage: boolean };
  discountAmount?: number;
  telegramChatId?: string;
  linkToken?: string;
  scholarships: { scholarship: { id: string; shortCode: string; name: string } }[];
  payments: Payment[];
  createdBy?: { name: string };
  updatedBy?: { name: string };
}
interface ProgressStage { id: string; name: string }
interface Scholarship { id: string; name: string; shortCode: string }
interface Package { id: string; name: string; listPrice: number }
interface DiscountType { id: string; name: string }
interface Batch { id: string; name: string }
interface ScholarshipLogin {
  scholarshipId: string;
  email: string;
  password: string;
  scholarship: { id: string; name: string; shortCode: string };
}

const STATUS_VARIANT: Record<string, "success" | "warning" | "destructive"> = {
  PAID: "success", PENDING: "warning", OVERDUE: "destructive",
};

export function StudentDetailClient({ studentId }: { studentId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const { t } = useLanguage();
  const [student, setStudent] = useState<Student | null>(null);
  const [stages, setStages] = useState<ProgressStage[]>([]);
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [packages, setPackages] = useState<Package[]>([]);
  const [discounts, setDiscounts] = useState<DiscountType[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [editPriceCurrency, setEditPriceCurrency] = useState("UZS");
  const [editDiscountId, setEditDiscountId] = useState("__none__");
  const [expandedPaymentId, setExpandedPaymentId] = useState<string | null>(null);
  const [addInstOpen, setAddInstOpen] = useState(false);
  const [addInstPaymentId, setAddInstPaymentId] = useState<string | null>(null);
  const [instAmount, setInstAmount] = useState("");
  const [instDate, setInstDate] = useState("");
  const [instNotes, setInstNotes] = useState("");
  const [editInstId, setEditInstId] = useState<string | null>(null);
  const [editInstAmount, setEditInstAmount] = useState("");
  const [editInstDate, setEditInstDate] = useState("");
  const [editInstNotes, setEditInstNotes] = useState("");
  const [editPaymentDueDate, setEditPaymentDueDate] = useState("");
  const [scholLogins, setScholLogins] = useState<ScholarshipLogin[]>([]);
  const [scholLoginOpen, setScholLoginOpen] = useState(false);
  const [scholLoginId, setScholLoginId] = useState("");
  const [scholLoginEmail, setScholLoginEmail] = useState("");
  const [scholLoginPass, setScholLoginPass] = useState("");
  const [scholLoginSaving, setScholLoginSaving] = useState(false);
  const [visiblePassIds, setVisiblePassIds] = useState<Set<string>>(new Set());

  interface InstRow { amount: string; paidDate: string; notes: string }
  const emptyInstRow = (): InstRow => ({ amount: "", paidDate: "", notes: "" });
  const [newPayInstallments, setNewPayInstallments] = useState<InstRow[]>([emptyInstRow()]);

  function updateNewPayRow(idx: number, field: keyof InstRow, val: string) {
    setNewPayInstallments((prev) => prev.map((r, i) => i === idx ? { ...r, [field]: val } : r));
  }

  async function loadStudent() {
    const res = await fetch(`/api/students/${studentId}`);
    if (res.ok) setStudent(await res.json());
  }

  async function loadScholLogins() {
    const res = await fetch(`/api/students/${studentId}/scholarship-logins`);
    if (res.ok) setScholLogins(await res.json());
  }

  useEffect(() => {
    Promise.all([
      loadStudent(),
      fetch("/api/progress-stages").then((r) => r.ok ? r.json() : []),
      fetch("/api/scholarships").then((r) => r.ok ? r.json() : []),
      fetch("/api/discount-types").then((r) => r.ok ? r.json() : []),
      fetch("/api/batches").then((r) => r.ok ? r.json() : []),
      fetch(`/api/students/${studentId}/scholarship-logins`).then((r) => r.ok ? r.json() : []),
    ]).then(([, s, sc, dt, bs, sl]) => {
      setStages(Array.isArray(s) ? s : []);
      setScholarships(Array.isArray(sc) ? sc : []);
      setDiscounts(Array.isArray(dt) ? dt : []);
      setBatches(Array.isArray(bs) ? bs : []);
      setScholLogins(Array.isArray(sl) ? sl : []);
    }).finally(() => setLoading(false));
  }, [studentId]);

  async function updateStage(stageId: string) {
    await fetch(`/api/students/${studentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ progressStageId: stageId }),
    });
    await loadStudent();
    toast({ title: t.common.updated });
  }

  async function handleEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const scholarshipIds = Array.from(fd.getAll("scholarshipIds")) as string[];
    try {
      await fetch(`/api/students/${studentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fd.get("fullName"),
          phone: fd.get("phone") || null,
          dob: fd.get("dob") || null,
          major: fd.get("major") || null,
          degree: fd.get("degree") || null,
          batchId: fd.get("batchId") || null,
          packageId: fd.get("packageId") || null,
          discountTypeId: (fd.get("discountTypeId") === "__none__" ? null : fd.get("discountTypeId")) || null,
          discountAmount: fd.get("discountAmount") || null,
          progressStageId: (fd.get("progressStageId") === "__none__" ? null : fd.get("progressStageId")) || null,
          priceCharged: (editPriceCurrency === "TL" || editPriceCurrency === "USD") ? (fd.get("priceChargedUZS") || null) : (fd.get("priceCharged") || null),
          priceCurrency: editPriceCurrency,
          priceOriginalAmount: (editPriceCurrency === "TL" || editPriceCurrency === "USD") ? (fd.get("priceCharged") || null) : null,
          finalResult: fd.get("finalResult"),
          notes: fd.get("notes") || null,
          paymentDueDate: editPaymentDueDate || null,
          scholarshipIds,
        }),
      });
      await loadStudent();
      setEditOpen(false);
      toast({ title: t.common.updated });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function addPayment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          amountDue: fd.get("amountDue"),
          dueDate: fd.get("dueDate"),
          notes: fd.get("planNotes") || null,
        }),
      });
      if (!res.ok) throw new Error("Failed to create payment");
      const created = await res.json();
      // Create any installments that have an amount filled in
      const filledRows = newPayInstallments.filter((r) => r.amount && r.paidDate);
      const instResults = await Promise.allSettled(filledRows.map((r) =>
        fetch(`/api/payments/${created.id}/installments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount: r.amount, paidDate: r.paidDate, notes: r.notes || null }),
        })
      ));
      await loadStudent();
      setPayOpen(false);
      setNewPayInstallments([emptyInstRow()]);
      const failedCount = instResults.filter((r) => r.status === "rejected").length;
      if (failedCount > 0) {
        toast({ title: `${t.common.saved} (${failedCount} installment(s) failed)`, variant: "destructive" });
      } else {
        toast({ title: t.common.saved });
      }
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function addInstallment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!addInstPaymentId) return;
    setSaving(true);
    try {
      await fetch(`/api/payments/${addInstPaymentId}/installments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: instAmount, paidDate: instDate, notes: instNotes || null }),
      });
      await loadStudent();
      setAddInstOpen(false);
      setInstAmount(""); setInstDate(""); setInstNotes("");
      toast({ title: t.common.saved });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function deleteInstallment(paymentId: string, instId: string) {
    await fetch(`/api/payments/${paymentId}/installments/${instId}`, { method: "DELETE" });
    await loadStudent();
    toast({ title: t.common.deleted });
  }

  async function saveEditInstallment(paymentId: string) {
    if (!editInstId) return;
    setSaving(true);
    try {
      await fetch(`/api/payments/${paymentId}/installments/${editInstId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: editInstAmount, paidDate: editInstDate, notes: editInstNotes }),
      });
      await loadStudent();
      setEditInstId(null);
      toast({ title: t.common.updated });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function updatePayment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingPayment) return;
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    try {
      await fetch(`/api/payments/${editingPayment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountDue: fd.get("amountDue"),
          amountPaid: fd.get("amountPaid"),
          dueDate: fd.get("dueDate"),
          paidDate: fd.get("paidDate") || null,
          notes: fd.get("notes") || null,
        }),
      });
      await loadStudent();
      setEditingPayment(null);
      setPayOpen(false);
      toast({ title: t.common.updated });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function deletePayment(id: string) {
    await fetch(`/api/payments/${id}`, { method: "DELETE" });
    await loadStudent();
    toast({ title: t.common.deleted });
  }

  async function archiveStudent() {
    await fetch(`/api/students/${studentId}`, { method: "DELETE" });
    toast({ title: t.students.archiveStudent });
    router.push("/students");
  }

  function openEditDialog() {
    if (student) {
      setEditPriceCurrency(student.priceCurrency ?? "UZS");
      setEditDiscountId(student.discountType?.id ?? "__none__");
      setEditPaymentDueDate(student.payments[0]?.dueDate?.slice(0, 10) ?? "");
      fetch(`/api/batches/${student.batch.id}`)
        .then((r) => r.json())
        .then((b) => setPackages(b.packages ?? []));
    }
    setEditOpen(true);
  }

  async function saveScholLogin(e: React.FormEvent) {
    e.preventDefault();
    setScholLoginSaving(true);
    try {
      await fetch(`/api/students/${studentId}/scholarship-logins`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scholarshipId: scholLoginId, email: scholLoginEmail, password: scholLoginPass }),
      });
      await loadScholLogins();
      setScholLoginOpen(false);
      setScholLoginId(""); setScholLoginEmail(""); setScholLoginPass("");
      toast({ title: t.common.saved ?? "Saqlandi" });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setScholLoginSaving(false);
    }
  }

  async function deleteScholLogin(scholarshipId: string) {
    await fetch(`/api/students/${studentId}/scholarship-logins`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scholarshipId }),
    });
    await loadScholLogins();
    toast({ title: t.common.deleted ?? "O'chirildi" });
  }

  if (loading) return <StudentDetailSkeleton />;
  if (!student) return <div className="text-muted-foreground">{t.students.studentNotFound}</div>;

  const sumAmountDue = student.payments.reduce((sum, p) => sum + p.amountDue, 0);
  const listPrice = student.package?.listPrice;
  const totalPaid = student.payments.reduce((sum, p) => sum + p.amountPaid, 0);
  const isFreeStudent = !student.package && student.payments.length === 0;
  const rawDiscount = computeDiscount(student.discountType, student.discountAmount);

  let effectiveDue: number;
  if (sumAmountDue === 0) {
    // No payments yet — use listPrice minus discount
    effectiveDue = Math.max(0, (listPrice ?? 0) - rawDiscount);
  } else if (listPrice && Math.abs(sumAmountDue - listPrice) < 500) {
    // Case 1: amountDue ≈ listPrice — discount not yet applied to amountDue
    effectiveDue = Math.max(0, sumAmountDue - rawDiscount);
  } else {
    // Case 2 & 3: discount already applied OR extra fees — use sumAmountDue as effective
    effectiveDue = sumAmountDue;
  }
  // Displayed discount: what was actually deducted from listPrice
  const discountAmt = listPrice && listPrice > effectiveDue ? listPrice - effectiveDue : 0;
  const totalBalance = Math.max(0, effectiveDue - totalPaid);

  const initials = student.fullName.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);

  return (
    <div className="space-y-6">
      {/* Back button */}
      <Button variant="ghost" size="sm" className="-ml-2" onClick={() => router.back()}>
        <ChevronLeft className="mr-1 h-4 w-4" /> {t.common.back}
      </Button>

      {/* Profile Card */}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xl font-bold">
              {initials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold">{student.fullName}</h1>
                <Badge variant={student.finalResult === "WON" ? "success" : student.finalResult === "REJECTED" ? "destructive" : "secondary"}>
                  {student.finalResult === "WON" ? t.students.resultWon : student.finalResult === "REJECTED" ? t.students.resultRejected : t.students.resultPending}
                </Badge>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-3 text-sm text-muted-foreground">
                {student.degree && (
                  <span className="flex items-center gap-1">
                    <GraduationCap className="h-3.5 w-3.5" />
                    {student.degree}{student.major ? ` · ${student.major}` : ""}
                  </span>
                )}
                {student.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" /> {student.phone}
                  </span>
                )}
                {student.dob && (
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" /> {formatDate(student.dob)}
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge variant="outline" className="text-xs">{student.batch.name}</Badge>
                {student.package && <Badge variant="outline" className="text-xs">{student.package.name}</Badge>}
                {student.scholarships.map(({ scholarship: s }) => (
                  <Badge key={s.id} variant="secondary" className="text-xs">{s.shortCode}</Badge>
                ))}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={openEditDialog}>
              <Pencil className="mr-1 h-4 w-4" /> {t.common.edit}
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" size="sm"><Trash2 className="mr-1 h-4 w-4" />{t.students.archiveStudent}</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t.students.archiveStudent}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {t.common.confirm}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                  <AlertDialogAction onClick={archiveStudent}>{t.common.archive}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </div>

      {/* Quick Stage Selector */}
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-sm font-medium text-muted-foreground">{t.students.progressStage}:</span>
        <div className="flex flex-wrap gap-2">
          {stages.map((s) => (
            <button
              key={s.id}
              onClick={() => updateStage(s.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                student.progressStage?.id === s.id
                  ? "bg-primary text-primary-foreground"
                  : "border hover:bg-accent"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">{t.settings.info}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label={t.batches.title} value={student.batch.name} />
            <Row label={t.students.package} value={student.package?.name} />
            <Row label={t.students.degree} value={student.degree} />
            <Row label={t.students.major} value={student.major} />
            <Row label={t.students.dob} value={formatDate(student.dob)} />
            <Row label={t.students.phone} value={student.phone} />
            <Row label={t.students.scholarships}>
              <div className="flex flex-wrap gap-1">
                {student.scholarships.map(({ scholarship: s }) => (
                  <Badge key={s.id} variant="outline">{s.shortCode}</Badge>
                ))}
              </div>
            </Row>
            <Row label={t.students.discountType} value={student.discountType ? `${student.discountType.name}${student.discountAmount ? ` — ${formatCurrency(student.discountAmount)}` : ""}` : undefined} />
            <Row label={t.students.price} value={
              student.priceCharged
                ? (student.priceCurrency === "TL" || student.priceCurrency === "USD")
                  ? `${student.priceOriginalAmount?.toLocaleString()} ${student.priceCurrency} ≈ ${formatCurrency(student.priceCharged)}`
                  : formatCurrency(student.priceCharged)
                : undefined
            } />
            {student.notes && <Row label={t.common.notes} value={student.notes} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">{t.payments.title}</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {isFreeStudent ? (
              <div className="flex items-center gap-2">
                <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400">Bepul</Badge>
                <span className="text-muted-foreground text-xs">Bu talaba bepul o'qiydi</span>
              </div>
            ) : (
              <>
                {discountAmt > 0 && <Row label="Asl narx" value={formatCurrency(listPrice ?? sumAmountDue)} />}
                {discountAmt > 0 && (
                  <Row label="Chegirma">
                    <span className="text-violet-700 dark:text-violet-400">−{formatCurrency(discountAmt)}</span>
                  </Row>
                )}
                {effectiveDue > 0 ? (
                  <Row label={t.payments.amountDue} value={formatCurrency(effectiveDue)} />
                ) : discountAmt > 0 ? (
                  <Row label={t.payments.amountDue}>
                    <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400">Bepul</Badge>
                  </Row>
                ) : null}
                <Row label={t.payments.paid} value={totalPaid > 0 ? formatCurrency(totalPaid) : undefined} />
                {effectiveDue > 0 && (
                  <Row label={t.students.balance}>
                    <span className={totalBalance > 0 ? "text-destructive font-medium" : "text-green-600 dark:text-green-400 font-medium"}>
                      {totalBalance > 0 ? formatCurrency(totalBalance) : "✓ To'liq to'langan"}
                    </span>
                  </Row>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Telegram linking card */}
      <TelegramCard student={student} onUpdate={loadStudent} />

      {/* Scholarship Login Details */}
      {student.scholarships.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Stipendiya login ma'lumotlari</CardTitle>
            <Button size="sm" onClick={() => { setScholLoginId(""); setScholLoginEmail(""); setScholLoginPass(""); setScholLoginOpen(true); }}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Qo'shish
            </Button>
          </CardHeader>
          <CardContent>
            {scholLogins.length === 0 ? (
              <p className="text-sm text-muted-foreground">Hali login ma'lumotlari kiritilmagan.</p>
            ) : (
              <div className="space-y-2">
                {scholLogins.map((sl) => (
                  <div key={sl.scholarshipId} className="flex items-center justify-between rounded-md border p-3 text-sm gap-3">
                    <Badge variant="outline" className="shrink-0">{sl.scholarship.shortCode}</Badge>
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground text-xs">Email:</span>
                        <span className="font-medium truncate">{sl.email}</span>
                        <button className="text-muted-foreground hover:text-foreground" onClick={() => { navigator.clipboard.writeText(sl.email); toast({ title: "Nusxalandi" }); }}>
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground text-xs">Parol:</span>
                        <span className="font-medium font-mono">
                          {visiblePassIds.has(sl.scholarshipId) ? sl.password : "••••••••"}
                        </span>
                        <button className="text-muted-foreground hover:text-foreground" onClick={() => setVisiblePassIds((prev) => { const s = new Set(prev); s.has(sl.scholarshipId) ? s.delete(sl.scholarshipId) : s.add(sl.scholarshipId); return s; })}>
                          {visiblePassIds.has(sl.scholarshipId) ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                        </button>
                        <button className="text-muted-foreground hover:text-foreground" onClick={() => { navigator.clipboard.writeText(sl.password); toast({ title: "Nusxalandi" }); }}>
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setScholLoginId(sl.scholarshipId); setScholLoginEmail(sl.email); setScholLoginPass(sl.password); setScholLoginOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>O'chirishni tasdiqlaysizmi?</AlertDialogTitle>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                            <AlertDialogAction onClick={() => deleteScholLogin(sl.scholarshipId)}>{t.common.delete ?? "O'chirish"}</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Scholarship Login Dialog */}
      <Dialog open={scholLoginOpen} onOpenChange={setScholLoginOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{scholLoginId ? "Login ma'lumotlarini tahrirlash" : "Login ma'lumotlarini qo'shish"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveScholLogin} className="space-y-4">
            <div className="space-y-2">
              <Label>Stipendiya</Label>
              <Select value={scholLoginId} onValueChange={setScholLoginId} required>
                <SelectTrigger><SelectValue placeholder="Tanlang..." /></SelectTrigger>
                <SelectContent>
                  {student.scholarships.map(({ scholarship: s }) => (
                    <SelectItem key={s.id} value={s.id}>{s.name} ({s.shortCode})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="sl-email">Email</Label>
              <Input id="sl-email" type="text" value={scholLoginEmail} onChange={(e) => setScholLoginEmail(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sl-pass">Parol</Label>
              <Input id="sl-pass" type="text" value={scholLoginPass} onChange={(e) => setScholLoginPass(e.target.value)} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setScholLoginOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={scholLoginSaving || !scholLoginId}>{scholLoginSaving ? t.common.loading : t.common.save}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">{t.payments.title}</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              {isFreeStudent ? "Bepul o'qiydi" : `${t.payments.paid} ${formatCurrency(totalPaid)} of ${formatCurrency(effectiveDue)}`}
            </p>
          </div>
          <Button size="sm" onClick={() => { setEditingPayment(null); setPayOpen(true); }}>
            <Plus className="mr-1 h-3.5 w-3.5" /> {t.common.add}
          </Button>
        </CardHeader>
        <CardContent>
          {student.payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.payments.noInstallments}</p>
          ) : (
            <div className="space-y-3">
              {student.payments.map((p) => {
                // Distribute discount proportionally across installments
                const effectiveRowDue = sumAmountDue > 0
                  ? Math.round(p.amountDue * effectiveDue / sumAmountDue)
                  : p.amountDue;
                const remaining = Math.max(0, effectiveRowDue - p.amountPaid);
                const effectiveStatus = p.amountPaid >= effectiveRowDue ? "PAID" : p.status;
                const isExpanded = expandedPaymentId === p.id;
                return (
                  <div key={p.id} className="rounded-lg border overflow-hidden">
                    {/* Payment header row */}
                    <div className="flex items-center gap-3 px-4 py-3 bg-muted/30">
                      <button
                        className="flex-1 flex items-center gap-3 text-left"
                        onClick={() => setExpandedPaymentId(isExpanded ? null : p.id)}
                      >
                        <div className="flex-1 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                          <div>
                            <p className="text-xs text-muted-foreground">{t.payments.dueDate}</p>
                            <p className="font-medium">{formatDate(p.dueDate)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">{t.payments.amountDue}</p>
                            <p className="font-medium">{formatCurrency(effectiveRowDue)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">{t.payments.paid}</p>
                            <p className="font-medium text-green-600 dark:text-green-400">{formatCurrency(p.amountPaid)}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">{t.payments.remaining ?? "Remaining"}</p>
                            <p className={`font-medium ${remaining > 0 ? "text-destructive" : "text-green-600 dark:text-green-400"}`}>
                              {remaining > 0 ? formatCurrency(remaining) : "✓"}
                            </p>
                          </div>
                        </div>
                        <Badge variant={STATUS_VARIANT[effectiveStatus]} className="shrink-0">
                          {effectiveStatus === "PAID" ? t.payments.paid : effectiveStatus === "PENDING" ? t.payments.pending : t.payments.overdue}
                        </Badge>
                      </button>
                      <div className="flex gap-1 shrink-0">
                        <Button size="sm" variant="outline" className="h-7 px-2 text-xs"
                          onClick={() => { setAddInstPaymentId(p.id); setAddInstOpen(true); }}>
                          <Plus className="h-3 w-3 mr-1" />{t.payments.addInstallment ?? "Pay"}
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7"
                          onClick={() => { setEditingPayment(p); setPayOpen(true); }}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t.payments.deletePayment}</AlertDialogTitle>
                              <AlertDialogDescription>{t.payments.deleteConfirm}</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                              <AlertDialogAction onClick={() => deletePayment(p.id)}>{t.common.delete}</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>

                    {/* Installments (expanded) */}
                    {isExpanded && (
                      <div className="px-4 pb-3 pt-2 space-y-2 border-t bg-background">
                        {p.notes && (
                          <p className="text-xs text-muted-foreground italic">{p.notes}</p>
                        )}
                        {p.installments.length === 0 ? (
                          <p className="text-xs text-muted-foreground">{t.payments.noInstallmentsYet ?? "No partial payments recorded yet."}</p>
                        ) : (
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-xs text-muted-foreground border-b">
                                <th className="text-left pb-1">{t.payments.paidOn}</th>
                                <th className="text-left pb-1">{t.payments.paid}</th>
                                <th className="text-left pb-1">{t.common.notes}</th>
                                <th></th>
                              </tr>
                            </thead>
                            <tbody>
                              {p.installments.map((inst) => (
                                <tr key={inst.id} className="border-b last:border-0">
                                  {editInstId === inst.id ? (
                                    <>
                                      <td className="py-1.5 pr-1">
                                        <Input type="date" className="h-7 text-xs" value={editInstDate} onChange={(e) => setEditInstDate(e.target.value)} />
                                      </td>
                                      <td className="py-1.5 pr-1">
                                        <Input type="number" className="h-7 text-xs w-28" value={editInstAmount} onChange={(e) => setEditInstAmount(e.target.value)} />
                                      </td>
                                      <td className="py-1.5 pr-1">
                                        <Input className="h-7 text-xs" value={editInstNotes} onChange={(e) => setEditInstNotes(e.target.value)} placeholder={t.common.notes} />
                                      </td>
                                      <td className="py-1.5">
                                        <div className="flex gap-1">
                                          <Button size="sm" className="h-6 px-2 text-xs" onClick={() => saveEditInstallment(p.id)} disabled={saving}>{t.common.save}</Button>
                                          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setEditInstId(null)}>{t.common.cancel}</Button>
                                        </div>
                                      </td>
                                    </>
                                  ) : (
                                    <>
                                      <td className="py-1.5">{formatDate(inst.paidDate)}</td>
                                      <td className="py-1.5 text-green-600 dark:text-green-400">{formatCurrency(inst.amount)}</td>
                                      <td className="py-1.5 text-muted-foreground">{inst.notes ?? "—"}</td>
                                      <td className="py-1.5">
                                        <div className="flex gap-0.5">
                                          <Button size="icon" variant="ghost" className="h-6 w-6"
                                            onClick={() => { setEditInstId(inst.id); setEditInstAmount(String(inst.amount)); setEditInstDate(inst.paidDate.slice(0, 10)); setEditInstNotes(inst.notes ?? ""); }}>
                                            <Pencil className="h-3 w-3" />
                                          </Button>
                                          <AlertDialog>
                                            <AlertDialogTrigger asChild>
                                              <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive">
                                                <Trash2 className="h-3 w-3" />
                                              </Button>
                                            </AlertDialogTrigger>
                                            <AlertDialogContent>
                                              <AlertDialogHeader>
                                                <AlertDialogTitle>{t.payments.deletePayment}</AlertDialogTitle>
                                                <AlertDialogDescription>{t.payments.deleteConfirm}</AlertDialogDescription>
                                              </AlertDialogHeader>
                                              <AlertDialogFooter>
                                                <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                                                <AlertDialogAction onClick={() => deleteInstallment(p.id, inst.id)}>{t.common.delete}</AlertDialogAction>
                                              </AlertDialogFooter>
                                            </AlertDialogContent>
                                          </AlertDialog>
                                        </div>
                                      </td>
                                    </>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add/Edit Payment Plan Dialog */}
      <Dialog open={payOpen} onOpenChange={(o) => { setPayOpen(o); if (!o) { setEditingPayment(null); setNewPayInstallments([emptyInstRow()]); } }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingPayment ? t.payments.editPayment ?? t.common.edit : t.payments.addInstallments ?? t.common.add}</DialogTitle>
          </DialogHeader>
          <form onSubmit={editingPayment ? updatePayment : addPayment} className="space-y-4">
            {/* Total amount + due date */}
            <div className="space-y-2">
              <Label htmlFor="amountDue">{t.payments.totalAmount ?? "To'lanadigan umumiy miqdor"}</Label>
              <Input id="amountDue" name="amountDue" type="number" min={0} required
                defaultValue={editingPayment?.amountDue} placeholder="0" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dueDate">{t.payments.finalDueDate ?? "To'lov uchun oxirgi muddat"}</Label>
              <Input id="dueDate" name="dueDate" type="date" required
                defaultValue={editingPayment?.dueDate?.slice(0, 10)} />
            </div>

            {/* Installments shown in edit mode (read-only list; use the + Pay button to add) */}
            {editingPayment && editingPayment.installments.length > 0 && (
              <div className="space-y-2 pt-2 border-t">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t.payments.partialPayments ?? "Qisman to'lovlar"}</p>
                {editingPayment.installments.map((inst) => (
                  <div key={inst.id} className="flex items-center gap-2 text-sm">
                    <span className="w-28 text-muted-foreground">{formatDate(inst.paidDate)}</span>
                    <span className="font-medium text-green-600 dark:text-green-400">{formatCurrency(inst.amount)}</span>
                    {inst.notes && <span className="text-muted-foreground text-xs">· {inst.notes}</span>}
                  </div>
                ))}
              </div>
            )}

            {/* Installment rows — only shown when adding new */}
            {!editingPayment && (
              <div className="space-y-3 pt-2 border-t">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {t.payments.partialPayments ?? "Qisman to'lovlar"}
                </p>
                {newPayInstallments.map((row, idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">
                        {t.payments.installment ?? "To'lov"} {idx + 1}
                      </span>
                      {newPayInstallments.length > 1 && (
                        <button type="button" className="text-xs text-destructive hover:underline"
                          onClick={() => setNewPayInstallments((prev) => prev.filter((_, i) => i !== idx))}>
                          {t.common.delete}
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs">{t.payments.paidAmountN?.replace("{n}", String(idx + 1)) ?? `To'langan summa (${idx + 1})`}</Label>
                        <Input type="number" min={0} placeholder="0"
                          value={row.amount} onChange={(e) => updateNewPayRow(idx, "amount", e.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">{t.payments.paidDateN?.replace("{n}", String(idx + 1)) ?? `To'langan muddat (${idx + 1})`}</Label>
                        <Input type="date"
                          value={row.paidDate} onChange={(e) => updateNewPayRow(idx, "paidDate", e.target.value)} />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">{t.common.notes}</Label>
                      <Input placeholder={t.common.notes}
                        value={row.notes} onChange={(e) => updateNewPayRow(idx, "notes", e.target.value)} />
                    </div>
                  </div>
                ))}
                <button type="button"
                  className="w-full rounded-md border border-dashed py-2 text-sm text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
                  onClick={() => setNewPayInstallments((prev) => [...prev, emptyInstRow()])}>
                  + {t.payments.addInstallment ?? "To'lov qo'shish"}
                </button>
              </div>
            )}

            {/* Notes for the plan */}
            <div className="space-y-2">
              <Label htmlFor="pay-notes">{t.common.notes}</Label>
              {editingPayment ? (
                <Input id="pay-notes" name="notes" defaultValue={editingPayment.notes ?? ""} />
              ) : (
                <Input id="pay-notes" name="planNotes" placeholder={t.common.notes} />
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setPayOpen(false); setEditingPayment(null); setNewPayInstallments([emptyInstRow()]); }}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.save}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Installment to existing payment */}
      <Dialog open={addInstOpen} onOpenChange={(o) => { setAddInstOpen(o); if (!o) { setInstAmount(""); setInstDate(""); setInstNotes(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.payments.addInstallment ?? "To'lov qo'shish"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={addInstallment} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t.payments.paidAmountN?.replace("{n}", "") ?? "To'langan summa"}</Label>
                <Input type="number" min={0} required value={instAmount} onChange={(e) => setInstAmount(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>{t.payments.paidOn}</Label>
                <Input type="date" required value={instDate} onChange={(e) => setInstDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t.common.notes}</Label>
              <Input value={instNotes} onChange={(e) => setInstNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddInstOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.save}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Student Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{t.students.editStudent}</DialogTitle></DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-fullName">{t.students.fullName}</Label>
              <Input id="edit-fullName" name="fullName" defaultValue={student.fullName} required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-phone">{t.students.phone}</Label>
                <Input id="edit-phone" name="phone" defaultValue={student.phone ?? ""} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-dob">{t.students.dob}</Label>
                <Input id="edit-dob" name="dob" type="date" defaultValue={student.dob?.slice(0, 10) ?? ""} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-major">{t.students.major}</Label>
                <Input id="edit-major" name="major" defaultValue={student.major ?? ""} />
              </div>
              <div className="space-y-2">
                <Label>{t.students.degree}</Label>
                <Select name="degree" defaultValue={student.degree ?? ""}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    {["BACHELOR","MASTER","PHD","EXCHANGE"].map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t.students.course}</Label>
              <Select name="batchId" defaultValue={student.batch.id}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {batches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t.students.package}</Label>
                <Select name="packageId" defaultValue={student.package?.id ?? ""}>
                  <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    {packages.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t.students.discountType}</Label>
                <Select name="discountTypeId" value={editDiscountId} onValueChange={setEditDiscountId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{t.common.none}</SelectItem>
                    {discounts.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {editDiscountId !== "__none__" && (
              <div className="space-y-2">
                <Label htmlFor="edit-discountAmount">{t.students.discountAmount}</Label>
                <Input id="edit-discountAmount" name="discountAmount" type="number" min={0}
                  defaultValue={student.discountAmount ?? ""} placeholder="0" />
              </div>
            )}
            <div className="space-y-2">
              <Label>{t.students.progressStage}</Label>
              <Select name="progressStageId" defaultValue={student.progressStage?.id ?? "__none__"}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t.common.none}</SelectItem>
                  {stages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>{t.students.currency}</Label>
                  <Select value={editPriceCurrency} onValueChange={setEditPriceCurrency}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UZS">{t.students.uzs}</SelectItem>
                      <SelectItem value="TL">{t.students.tl}</SelectItem>
                      <SelectItem value="USD">{t.students.usd}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-price">{editPriceCurrency === "TL" ? t.students.tl : editPriceCurrency === "USD" ? t.students.usd : t.students.price}</Label>
                  <Input id="edit-price" name="priceCharged" type="number" min={0}
                    defaultValue={(editPriceCurrency === "TL" || editPriceCurrency === "USD") ? (student.priceOriginalAmount ?? "") : (student.priceCharged ?? "")} />
                </div>
              </div>
              {(editPriceCurrency === "TL" || editPriceCurrency === "USD") && (
                <div className="space-y-2">
                  <Label htmlFor="edit-priceUZS">{t.students.uzsEquivalent}</Label>
                  <Input id="edit-priceUZS" name="priceChargedUZS" type="number" min={0}
                    defaultValue={student.priceCharged ?? ""} />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t.students.result}</Label>
                <Select name="finalResult" defaultValue={student.finalResult}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PENDING">{t.students.resultPending}</SelectItem>
                    <SelectItem value="WON">{t.students.resultWon}</SelectItem>
                    <SelectItem value="REJECTED">{t.students.resultRejected}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t.students.scholarships}</Label>
              <div className="flex flex-wrap gap-2">
                {scholarships.map((s) => (
                  <label key={s.id} className="flex items-center gap-1.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      name="scholarshipIds"
                      value={s.id}
                      defaultChecked={student.scholarships.some((ss) => ss.scholarship.id === s.id)}
                      className="rounded"
                    />
                    {s.shortCode}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-paymentDue">{t.payments.finalDueDate ?? "To'lov muddati"}</Label>
              <Input id="edit-paymentDue" type="date" value={editPaymentDueDate} onChange={(e) => setEditPaymentDueDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-notes">{t.common.notes}</Label>
              <Textarea id="edit-notes" name="notes" rows={3} defaultValue={student.notes ?? ""} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.saveChanges}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StudentDetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-32" />
      <div className="rounded-xl border bg-card p-6">
        <div className="flex items-start gap-4">
          <Skeleton className="h-16 w-16 rounded-full" />
          <div className="space-y-2 flex-1">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-64" />
            <div className="flex gap-2 mt-1">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border p-4 space-y-3">
          {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-4 w-full" />)}
        </div>
        <div className="rounded-lg border p-4 space-y-3">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-4 w-full" />)}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, children }: { label: string; value?: string | null; children?: React.ReactNode }) {
  if (!value && !children) return null;
  return (
    <div className="flex items-start gap-2">
      <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
      <span className="text-foreground">{children ?? value}</span>
    </div>
  );
}

interface TelegramCardProps {
  student: { id: string; fullName: string; telegramChatId?: string; linkToken?: string };
  onUpdate: () => void;
}

function TelegramCard({ student, onUpdate }: TelegramCardProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  async function generateToken() {
    setLoading(true);
    try {
      const res = await fetch(`/api/students/${student.id}/link-token`, { method: "POST" });
      if (!res.ok) throw new Error();
      onUpdate();
      toast({ title: "Kod yaratildi" });
    } catch {
      toast({ title: "Xatolik", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function unlink() {
    setLoading(true);
    try {
      await fetch(`/api/students/${student.id}/link-token`, { method: "DELETE" });
      onUpdate();
      toast({ title: "Telegram bog'lanishi uzildi" });
    } catch {
      toast({ title: "Xatolik", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-base">Telegram Bot</CardTitle>
        {student.telegramChatId
          ? <Badge variant="success">Bog&apos;langan ✓</Badge>
          : <Badge variant="outline">Bog&apos;lanmagan</Badge>
        }
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {student.telegramChatId ? (
          <div className="flex items-center justify-between gap-4">
            <p className="text-muted-foreground">
              Talabaning Telegram hisobi bog&apos;langan. Bot orqali eslatmalar yetkaziladi.
            </p>
            <Button variant="outline" size="sm" onClick={unlink} disabled={loading}>
              Uzish
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-muted-foreground">
              Talabaga yagona kod bering. Kod bilan <b>@jamshidbilanbot</b> ga{" "}
              <code className="bg-muted px-1 rounded">/start KOD</code> yuborganda hisobi bog&apos;lanadi.
            </p>
            {student.linkToken ? (
              <div className="flex items-center gap-3">
                <code className="rounded bg-muted px-3 py-1.5 text-lg font-mono font-bold tracking-widest">
                  {student.linkToken}
                </code>
                <Button variant="outline" size="sm" onClick={generateToken} disabled={loading}>
                  Yangilash
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={generateToken} disabled={loading}>
                Kod yaratish
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
