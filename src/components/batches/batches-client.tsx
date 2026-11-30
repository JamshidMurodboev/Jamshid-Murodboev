"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Plus, Users, ChevronRight, Pencil, Search } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { useLanguage } from "@/context/lang-context";

interface Scholarship { id: string; name: string; shortCode: string }
interface Batch {
  id: string;
  name: string;
  startDate: string;
  endDate?: string;
  status: "ACTIVE" | "CLOSED";
  notes?: string;
  _count?: { students: number };
  scholarships: { scholarship: Scholarship }[];
  packages: { id: string; name: string; listPrice: number }[];
}

export function BatchesClient() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [allScholarships, setAllScholarships] = useState<Scholarship[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/batches").then((r) => r.json()),
      fetch("/api/scholarships").then((r) => r.json()),
    ]).then(([bs, ss]) => {
      setBatches(bs);
      setAllScholarships(ss);
    }).finally(() => setLoading(false));
  }, []);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fd.get("name"),
          startDate: fd.get("startDate"),
          endDate: fd.get("endDate") || null,
          notes: fd.get("notes") || null,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const batch = await res.json();
      setBatches((prev) => [batch, ...prev]);
      setOpen(false);
      toast({ title: t.batches.newBatch });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingBatch) return;
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const scholarshipIds = Array.from(fd.getAll("scholarshipIds")) as string[];
    try {
      const res = await fetch(`/api/batches/${editingBatch.id}`, {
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
      setBatches((prev) => prev.map((b) => b.id === editingBatch.id ? { ...b, ...updated } : b));
      setEditOpen(false);
      toast({ title: t.common.updated });
    } catch {
      toast({ title: t.common.error, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  function openEdit(e: React.MouseEvent, batch: Batch) {
    e.preventDefault();
    e.stopPropagation();
    setEditingBatch(batch);
    setEditOpen(true);
  }

  if (loading) return <div className="text-muted-foreground">{t.common.loading}</div>;

  const filteredBatches = batches.filter((b) => {
    if (search && !b.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (statusFilter !== "all" && b.status !== statusFilter) return false;
    if (dateFrom && b.startDate < dateFrom) return false;
    if (dateTo && b.startDate > dateTo) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t.batches.title}</h1>
        <Button onClick={() => setOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> {t.batches.newBatch}
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={t.batches.searchBatches}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t.batches.allStatuses}</SelectItem>
            <SelectItem value="ACTIVE">{t.common.active}</SelectItem>
            <SelectItem value="CLOSED">{t.batches.closeBatch}</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            className="w-36"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title={t.batches.startDate}
          />
          <span className="text-muted-foreground text-sm">—</span>
          <Input
            type="date"
            className="w-36"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title={t.batches.endDate}
          />
        </div>
      </div>

      {filteredBatches.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {t.batches.noBatches}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBatches.map((batch) => (
            <div key={batch.id} className="relative">
              <Link href={`/batches/${batch.id}`}>
                <Card className="cursor-pointer transition-shadow hover:shadow-md">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base pr-8">{batch.name}</CardTitle>
                      <Badge variant={batch.status === "ACTIVE" ? "default" : "secondary"}>
                        {batch.status === "ACTIVE" ? t.common.active : t.batches.closeBatch}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <p className="text-sm text-muted-foreground">
                      {formatDate(batch.startDate)}
                      {batch.endDate && ` → ${formatDate(batch.endDate)}`}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {batch.scholarships.map(({ scholarship: s }) => (
                        <Badge key={s.id} variant="outline" className="text-xs">
                          {s.shortCode}
                        </Badge>
                      ))}
                    </div>
                    <div className="flex items-center justify-between pt-1 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {batch._count?.students ?? 0} {t.dashboard.students}
                      </span>
                      <ChevronRight className="h-4 w-4" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
              <button
                onClick={(e) => openEdit(e, batch)}
                className="absolute top-3 right-10 z-10 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                title="Edit batch"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.batches.newBatch}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">{t.common.name}</Label>
              <Input id="name" name="name" placeholder="e.g. September 2026 SH+TB" required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="startDate">{t.batches.startDate}</Label>
                <Input id="startDate" name="startDate" type="date" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="endDate">{t.batches.endDate}</Label>
                <Input id="endDate" name="endDate" type="date" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">{t.common.notes}</Label>
              <Textarea id="notes" name="notes" rows={3} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.add}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t.batches.editBatch}</DialogTitle>
          </DialogHeader>
          {editingBatch && (
            <form onSubmit={handleEdit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="edit-name">{t.common.name}</Label>
                <Input id="edit-name" name="name" defaultValue={editingBatch.name} required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-startDate">{t.batches.startDate}</Label>
                  <Input id="edit-startDate" name="startDate" type="date"
                    defaultValue={editingBatch.startDate?.slice(0, 10)} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-endDate">{t.batches.endDate}</Label>
                  <Input id="edit-endDate" name="endDate" type="date"
                    defaultValue={editingBatch.endDate?.slice(0, 10) ?? ""} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>{t.common.status}</Label>
                <Select name="status" defaultValue={editingBatch.status}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE">{t.common.active}</SelectItem>
                    <SelectItem value="CLOSED">{t.batches.closeBatch}</SelectItem>
                  </SelectContent>
                </Select>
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
                        defaultChecked={editingBatch.scholarships.some((bs) => bs.scholarship.id === s.id)}
                        className="rounded"
                      />
                      {s.shortCode} — {s.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-notes">{t.common.notes}</Label>
                <Textarea id="edit-notes" name="notes" rows={3} defaultValue={editingBatch.notes ?? ""} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>{t.common.cancel}</Button>
                <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.save}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
