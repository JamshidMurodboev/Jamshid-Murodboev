"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Plus, Trash2, ChevronLeft, Pencil } from "lucide-react";
import { formatDate, formatCurrency } from "@/lib/utils";
import { AttendanceTable } from "@/components/attendance/attendance-table";
import { useLanguage } from "@/context/lang-context";

interface PackageDetail extends Package { description?: string }

interface Scholarship { id: string; name: string; shortCode: string }
interface Package { id: string; name: string; listPrice: number; earlyBirdPrice?: number }
interface Student {
  id: string; fullName: string; phone?: string; package?: Package;
  progressStage?: { name: string };
  payments: { amountDue: number; amountPaid: number; status: string }[];
}
interface Batch {
  id: string; name: string; startDate: string; endDate?: string;
  status: "ACTIVE" | "CLOSED"; notes?: string;
  maxMissed: number; maxExcused: number; noteText: string | null;
  scholarships: { scholarship: Scholarship }[];
  packages: Package[];
  students: Student[];
}

export function BatchDetailClient({ batchId, isAdmin }: { batchId: string; isAdmin?: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const { t } = useLanguage();
  const [batch, setBatch] = useState<Batch | null>(null);
  const [allScholarships, setAllScholarships] = useState<Scholarship[]>([]);
  const [loading, setLoading] = useState(true);
  const [pkgOpen, setPkgOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<PackageDetail | null>(null);
  const [pkgEditOpen, setPkgEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch(`/api/batches/${batchId}`).then((r) => r.json()),
      fetch("/api/scholarships").then((r) => r.json()),
    ]).then(([b, ss]) => {
      setBatch(b);
      setAllScholarships(ss);
    }).finally(() => setLoading(false));
  }, [batchId]);

  async function handleEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!batch) return;
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const scholarshipIds = Array.from(fd.getAll("scholarshipIds")) as string[];
    try {
      const res = await fetch(`/api/batches/${batchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fd.get("name"),
          startDate: fd.get("startDate"),
          endDate: fd.get("endDate") || null,
          status: fd.get("status"),
          notes: fd.get("notes") || null,
          scholarshipIds,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const updated = await res.json();
      setBatch((prev) => prev ? { ...prev, ...updated } : prev);
      setEditOpen(false);
      toast({ title: t.common.updated });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function addPackage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId,
          name: fd.get("name"),
          listPrice: fd.get("listPrice"),
          earlyBirdPrice: fd.get("earlyBirdPrice") || null,
          description: fd.get("description") || null,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const pkg = await res.json();
      setBatch((prev) => prev ? { ...prev, packages: [...prev.packages, pkg] } : prev);
      setPkgOpen(false);
      toast({ title: t.settings.addPackage });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function handleEditPackage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingPkg) return;
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch(`/api/packages/${editingPkg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fd.get("name"),
          listPrice: parseFloat(fd.get("listPrice") as string),
          earlyBirdPrice: fd.get("earlyBirdPrice") ? parseFloat(fd.get("earlyBirdPrice") as string) : null,
          description: fd.get("description") || null,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const updated = await res.json();
      setBatch((prev) => prev ? {
        ...prev,
        packages: prev.packages.map((p) => p.id === editingPkg.id ? { ...p, ...updated } : p),
      } : prev);
      setPkgEditOpen(false);
      toast({ title: t.common.updated });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePackage(pkgId: string) {
    try {
      const res = await fetch(`/api/packages/${pkgId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
      setBatch((prev) => prev ? {
        ...prev,
        packages: prev.packages.filter((p) => p.id !== pkgId),
      } : prev);
      toast({ title: t.common.deleted });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    }
  }

  async function closeBatch() {
    await fetch(`/api/batches/${batchId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CLOSED" }),
    });
    setBatch((prev) => prev ? { ...prev, status: "CLOSED" } : prev);
    toast({ title: t.batches.closeBatch });
  }

  async function deleteBatch() {
    const res = await fetch(`/api/batches/${batchId}`, { method: "DELETE" });
    if (!res.ok) {
      toast({ title: t.common.error, variant: "destructive" });
      return;
    }
    toast({ title: t.batches.deleteBatch });
    router.push("/batches");
  }

  if (loading) return <div className="text-muted-foreground">{t.common.loading}</div>;
  if (!batch) return <div className="text-muted-foreground">{t.batches.batchNotFound}</div>;

  const totalExpected = batch.students.flatMap((s) => s.payments).reduce((sum, p) => sum + p.amountDue, 0);
  const totalPaid = batch.students.flatMap((s) => s.payments).reduce((sum, p) => sum + p.amountPaid, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => router.back()}>
            <ChevronLeft className="mr-1 h-4 w-4" /> {t.common.back}
          </Button>
          <h1 className="text-2xl font-bold">{batch.name}</h1>
          <Badge variant={batch.status === "ACTIVE" ? "default" : "secondary"}>
            {batch.status === "ACTIVE" ? t.common.active : t.batches.closedBatches}
          </Badge>
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
          <Pencil className="mr-1 h-4 w-4" /> {t.batches.editBatch}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="text-sm">{t.payments.period}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm">{formatDate(batch.startDate)}{batch.endDate && ` → ${formatDate(batch.endDate)}`}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t.batches.revenue}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-lg font-bold">{formatCurrency(totalPaid)}</p>
            <p className="text-xs text-muted-foreground">of {formatCurrency(totalExpected)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t.dashboard.students}</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-bold">{batch.students.length}</p></CardContent>
        </Card>
      </div>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">{t.batches.overview}</TabsTrigger>
          <TabsTrigger value="attendance">{t.attendance.tab}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6 pt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{t.settings.packages}</CardTitle>
              <Button size="sm" onClick={() => setPkgOpen(true)}>
                <Plus className="mr-1 h-3.5 w-3.5" /> {t.common.add}
              </Button>
            </CardHeader>
            <CardContent>
              {batch.packages.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t.settings.noPackages}</p>
              ) : (
                <div className="flex flex-wrap gap-3">
                  {batch.packages.map((p) => (
                    <div key={p.id} className="rounded-md border p-3 text-sm relative group">
                      <div className="absolute top-1.5 right-1.5 hidden group-hover:flex gap-1">
                        <button
                          type="button"
                          className="rounded p-1 hover:bg-muted"
                          onClick={() => { setEditingPkg(p); setPkgEditOpen(true); }}
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <button type="button" className="rounded p-1 hover:bg-destructive/10 text-destructive">
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t.settings.deletePackage}</AlertDialogTitle>
                              <AlertDialogDescription>Delete &quot;{p.name}&quot;?</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeletePackage(p.id)} className="bg-destructive text-destructive-foreground">{t.common.delete}</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                      <p className="font-medium pr-12">{p.name}</p>
                      <p className="text-muted-foreground">{formatCurrency(p.listPrice)}</p>
                      {p.earlyBirdPrice && (
                        <p className="text-xs text-green-600">EB: {formatCurrency(p.earlyBirdPrice)}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{t.dashboard.students} ({batch.students.length})</CardTitle>
              <Link href={`/students?batchId=${batchId}`}>
                <Button size="sm" variant="outline">{t.common.viewAll}</Button>
              </Link>
            </CardHeader>
            <CardContent>
              {batch.students.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t.batches.noStudents}</p>
              ) : (
                <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t.students.fullName}</TableHead>
                      <TableHead>{t.students.package}</TableHead>
                      <TableHead>{t.students.progressStage}</TableHead>
                      <TableHead>{t.students.balance}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batch.students.map((s) => {
                      const balance = s.payments.reduce((sum, p) => sum + (p.amountDue - p.amountPaid), 0);
                      return (
                        <TableRow key={s.id} className="cursor-pointer" onClick={() => router.push(`/students/${s.id}`)}>
                          <TableCell className="font-medium">{s.fullName}</TableCell>
                          <TableCell>{s.package?.name ?? "—"}</TableCell>
                          <TableCell>{s.progressStage?.name ?? "—"}</TableCell>
                          <TableCell className={balance > 0 ? "text-destructive font-medium" : "text-green-600"}>
                            {balance > 0 ? formatCurrency(balance) : t.payments.paid}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex gap-2">
            {batch.status === "ACTIVE" && (
              <Button variant="outline" onClick={closeBatch}>{t.batches.closeBatch}</Button>
            )}
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" size="sm"><Trash2 className="mr-1 h-4 w-4" />{t.batches.deleteBatch}</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t.batches.deleteBatch}</AlertDialogTitle>
                  <AlertDialogDescription>{t.batches.deleteConfirm}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                  <AlertDialogAction onClick={deleteBatch} className="bg-destructive text-destructive-foreground">{t.common.delete}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </TabsContent>

        <TabsContent value="attendance" className="pt-4">
          <AttendanceTable
            batchId={batchId}
            batchName={batch.name}
            isAdmin={isAdmin ?? false}
            maxMissed={batch.maxMissed}
            maxExcused={batch.maxExcused}
            noteText={batch.noteText}
          />
        </TabsContent>
      </Tabs>

      {/* Edit Batch Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{t.batches.editBatch}</DialogTitle></DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">{t.common.name}</Label>
              <Input id="edit-name" name="name" defaultValue={batch.name} required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-start">{t.batches.startDate}</Label>
                <Input id="edit-start" name="startDate" type="date" defaultValue={batch.startDate?.slice(0, 10)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-end">{t.batches.endDate}</Label>
                <Input id="edit-end" name="endDate" type="date" defaultValue={batch.endDate?.slice(0, 10) ?? ""} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t.common.status}</Label>
              <select name="status" defaultValue={batch.status}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm">
                <option value="ACTIVE">{t.common.active}</option>
                <option value="CLOSED">{t.batches.closeBatch}</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>{t.settings.scholarships}</Label>
              <div className="flex flex-wrap gap-2">
                {allScholarships.map((s) => (
                  <label key={s.id} className="flex items-center gap-1.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      name="scholarshipIds"
                      value={s.id}
                      defaultChecked={batch.scholarships.some((bs) => bs.scholarship.id === s.id)}
                      className="rounded"
                    />
                    {s.shortCode} — {s.name}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-notes">{t.common.notes}</Label>
              <textarea id="edit-notes" name="notes" rows={3} defaultValue={batch.notes ?? ""}
                className="flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.saveChanges}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Package Dialog */}
      <Dialog open={pkgEditOpen} onOpenChange={setPkgEditOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t.settings.editPackage}</DialogTitle></DialogHeader>
          {editingPkg && (
            <form onSubmit={handleEditPackage} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="epkg-name">{t.common.name}</Label>
                <Input id="epkg-name" name="name" defaultValue={editingPkg.name} required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="epkg-price">{t.settings.listPrice}</Label>
                  <Input id="epkg-price" name="listPrice" type="number" min={0} defaultValue={editingPkg.listPrice} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="epkg-eb">{t.payments.earlyBird}</Label>
                  <Input id="epkg-eb" name="earlyBirdPrice" type="number" min={0} defaultValue={editingPkg.earlyBirdPrice ?? ""} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="epkg-desc">{t.payments.description}</Label>
                <Input id="epkg-desc" name="description" defaultValue={editingPkg.description ?? ""} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setPkgEditOpen(false)}>{t.common.cancel}</Button>
                <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.saveChanges}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={pkgOpen} onOpenChange={setPkgOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t.settings.addPackage}</DialogTitle></DialogHeader>
          <form onSubmit={addPackage} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pkg-name">{t.common.name}</Label>
              <Input id="pkg-name" name="name" placeholder="Basic / Standart / VIP" required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="pkg-price">{t.settings.listPrice}</Label>
                <Input id="pkg-price" name="listPrice" type="number" min={0} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pkg-eb">{t.payments.earlyBird}</Label>
                <Input id="pkg-eb" name="earlyBirdPrice" type="number" min={0} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pkg-desc">{t.payments.description}</Label>
              <Input id="pkg-desc" name="description" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPkgOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.settings.addPackage}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
