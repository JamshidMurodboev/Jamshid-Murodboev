"use client";
import { Fragment, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { ChevronDown, ChevronLeft, ChevronUp, Send, Eye, CheckCircle, AlertCircle, XCircle, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";

interface Batch { id: string; name: string }
interface Package { id: string; name: string; batch: { name: string } }
interface Scholarship { id: string; name: string }
interface StudentOption { id: string; fullName: string }

interface RecipientRow {
  id: string;
  fullName: string;
  chatId: string | null;
  messages: string[];
  skipReason: string | null;
}

interface PreviewResult {
  recipients: RecipientRow[];
  willSend: number;
  totalMessages: number;
  total: number;
}

interface Props {
  batches: Batch[];
  packages: Package[];
  scholarships: Scholarship[];
  students: StudentOption[];
}

type Step = "compose" | "preview" | "done";
type NotifType = "payment" | "task" | "custom";
type FilterKind = "all" | "batch" | "package" | "scholarship" | "students";

function stripHtml(html: string) {
  return html.replace(/<[^>]+>/g, "").replace(/\n/g, " ");
}

export function SendClient({ batches, packages, scholarships, students }: Props) {
  const { toast } = useToast();

  const [step, setStep] = useState<Step>("compose");
  const [type, setType] = useState<NotifType>("payment");
  const [filterKind, setFilterKind] = useState<FilterKind>("all");
  const [selectedBatch, setSelectedBatch] = useState("");
  const [selectedPackage, setSelectedPackage] = useState("");
  const [selectedScholarship, setSelectedScholarship] = useState("");
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [customMessage, setCustomMessage] = useState("");
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ sent: number; failed: number } | null>(null);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [previewFilter, setPreviewFilter] = useState<"all" | "sending" | "skipped">("all");
  const [studentSearch, setStudentSearch] = useState("");
  const [recipientSearch, setRecipientSearch] = useState("");
  const [deselected, setDeselected] = useState<Set<string>>(new Set());

  function buildFilter(): string {
    if (filterKind === "batch") return selectedBatch ? `batch:${selectedBatch}` : "all";
    if (filterKind === "package") return selectedPackage ? `package:${selectedPackage}` : "all";
    if (filterKind === "scholarship") return selectedScholarship ? `scholarship:${selectedScholarship}` : "all";
    if (filterKind === "students") return selectedStudents.length > 0 ? `students:${selectedStudents.join(",")}` : "all";
    return "all";
  }

  async function handlePreview() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/send-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, filter: buildFilter(), customMessage }),
      });
      if (!res.ok) throw new Error("Xatolik");
      setPreview(await res.json());
      setStep("preview");
    } catch {
      toast({ title: "❌ Xatolik", description: "Preview yuklanmadi", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function handleSend() {
    if (!preview) return;
    setSending(true);
    const items = preview.recipients
      .filter((r) => r.chatId && r.messages.length > 0 && !deselected.has(r.id))
      .flatMap((r) => r.messages.map((msg) => ({ chatId: r.chatId!, message: msg })));

    try {
      const res = await fetch("/api/admin/send-execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      if (!res.ok) throw new Error("Xatolik");
      setResult(await res.json());
      setStep("done");
    } catch {
      toast({ title: "❌ Yuborish xatolik", variant: "destructive" });
    } finally {
      setSending(false);
    }
  }

  function resetAll() {
    setStep("compose");
    setPreview(null);
    setResult(null);
    setCustomMessage("");
    setExpandedRow(null);
    setRecipientSearch("");
    setStudentSearch("");
    setDeselected(new Set());
  }

  function toggleStudent(id: string) {
    setSelectedStudents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  // ── Step: Compose ──────────────────────────────────────────────────────────
  if (step === "compose") {
    return (
      <div className="max-w-2xl space-y-6">
        <Card>
          <CardHeader><CardTitle>1. Xabar turini tanlang</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {(["payment", "task", "custom"] as NotifType[]).map((t) => (
              <button
                key={t}
                onClick={() => setType(t)}
                className={`w-full text-left rounded-lg border px-4 py-3 text-sm transition-colors ${type === t ? "border-primary bg-primary/5 font-medium" : "hover:bg-muted/50"}`}
              >
                {t === "payment" && "💳 To'lov eslatmasi — muddaqli to'lovlar haqida xabar"}
                {t === "task" && "📌 Topshiriq eslatmasi — yaqinlashayotgan vazifalar haqida xabar"}
                {t === "custom" && "✉️ Maxsus xabar — o'zingiz yozgan xabar"}
              </button>
            ))}
            {type === "custom" && (
              <div className="mt-3">
                <Label className="mb-1 block">Xabar matni (HTML teglari ishlaydi: &lt;b&gt;, &lt;i&gt;)</Label>
                <Textarea
                  rows={6}
                  placeholder="Xabaringizni shu yerga yozing..."
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>2. Kimga yuborilsin?</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Select value={filterKind} onValueChange={(v) => setFilterKind(v as FilterKind)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">🌐 Barcha ulangan talabalar</SelectItem>
                <SelectItem value="batch">📚 Kurs bo&apos;yicha</SelectItem>
                <SelectItem value="package">📦 Paket bo&apos;yicha</SelectItem>
                <SelectItem value="scholarship">🎓 Stipendiya bo&apos;yicha</SelectItem>
                <SelectItem value="students">👤 Tanlangan talabalar</SelectItem>
              </SelectContent>
            </Select>

            {filterKind === "batch" && (
              <Select value={selectedBatch} onValueChange={setSelectedBatch}>
                <SelectTrigger><SelectValue placeholder="Kursni tanlang..." /></SelectTrigger>
                <SelectContent>
                  {batches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}

            {filterKind === "package" && (
              <Select value={selectedPackage} onValueChange={setSelectedPackage}>
                <SelectTrigger><SelectValue placeholder="Paketni tanlang..." /></SelectTrigger>
                <SelectContent>
                  {packages.map((p) => <SelectItem key={p.id} value={p.id}>{p.batch.name} — {p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}

            {filterKind === "scholarship" && (
              <Select value={selectedScholarship} onValueChange={setSelectedScholarship}>
                <SelectTrigger><SelectValue placeholder="Stipendiyani tanlang..." /></SelectTrigger>
                <SelectContent>
                  {scholarships.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}

            {filterKind === "students" && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Talaba ismi bo'yicha qidiring..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    className="pl-8 pr-8"
                  />
                  {studentSearch && (
                    <button onClick={() => setStudentSearch("")} className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="max-h-56 overflow-y-auto rounded-md border divide-y">
                  {students
                    .filter((s) => s.fullName.toLowerCase().includes(studentSearch.toLowerCase()))
                    .map((s) => {
                      const checked = selectedStudents.includes(s.id);
                      return (
                        <label key={s.id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-muted/50">
                          <input type="checkbox" checked={checked} onChange={() => toggleStudent(s.id)} className="h-4 w-4" />
                          <span className="text-sm">{s.fullName}</span>
                        </label>
                      );
                    })}
                  {students.filter((s) => s.fullName.toLowerCase().includes(studentSearch.toLowerCase())).length === 0 && (
                    <p className="p-3 text-sm text-muted-foreground">Talabalar topilmadi</p>
                  )}
                </div>
                {selectedStudents.length > 0 && (
                  <p className="text-xs text-muted-foreground">{selectedStudents.length} ta talaba tanlandi</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={handlePreview} disabled={loading || (type === "custom" && !customMessage.trim())}>
            <Eye className="mr-2 h-4 w-4" />
            {loading ? "Yuklanmoqda..." : "Ko'rib chiqish →"}
          </Button>
        </div>
      </div>
    );
  }

  // ── Step: Preview ──────────────────────────────────────────────────────────
  if (step === "preview" && preview) {
    const sendable = preview.recipients.filter((r) => r.chatId && r.messages.length > 0);
    const skipped = preview.recipients.filter((r) => !r.chatId || r.messages.length === 0);
    const willSendCount = sendable.filter((r) => !deselected.has(r.id)).length;
    const allSelected = sendable.length > 0 && sendable.every((r) => !deselected.has(r.id));
    const noneSelected = sendable.every((r) => deselected.has(r.id));

    function toggleDeselect(id: string, e: React.MouseEvent) {
      e.stopPropagation();
      setDeselected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
    }
    function toggleAll(e: React.MouseEvent) {
      e.stopPropagation();
      if (noneSelected || !allSelected) {
        setDeselected(new Set());
      } else {
        setDeselected(new Set(sendable.map((r) => r.id)));
      }
    }

    const baseList =
      previewFilter === "sending" ? sendable :
      previewFilter === "skipped" ? skipped :
      preview.recipients;
    const filteredRecipients = recipientSearch.trim()
      ? baseList.filter((r) => r.fullName.toLowerCase().includes(recipientSearch.toLowerCase()))
      : baseList;

    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => { setStep("compose"); setRecipientSearch(""); setDeselected(new Set()); }}>
            <ChevronLeft className="mr-1 h-4 w-4" /> Orqaga
          </Button>
          <h2 className="font-semibold text-lg">Ko&apos;rib chiqish</h2>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Card className="p-4 text-center">
            <div className="text-2xl font-bold">{preview.total}</div>
            <div className="text-xs text-muted-foreground mt-1">Jami talabalar</div>
          </Card>
          <Card className="p-4 text-center border-green-500/40">
            <div className="text-2xl font-bold text-green-600">{willSendCount}</div>
            <div className="text-xs text-muted-foreground mt-1">Yuboriladi ({preview.totalMessages} ta xabar)</div>
          </Card>
          <Card className="p-4 text-center border-red-500/30">
            <div className="text-2xl font-bold text-red-500">{skipped.length + (sendable.length - willSendCount)}</div>
            <div className="text-xs text-muted-foreground mt-1">O&apos;tkazib yuboriladi</div>
          </Card>
        </div>

        {/* Filter toggle + search */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex gap-2 flex-wrap">
            {(["all", "sending", "skipped"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setPreviewFilter(f)}
                className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                  previewFilter === f
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border bg-muted/40 hover:bg-muted"
                }`}
              >
                {f === "all" && `Barchasi (${preview.total})`}
                {f === "sending" && `✅ Yuboriladi (${sendable.length})`}
                {f === "skipped" && `❌ O'tkaziladi (${skipped.length})`}
              </button>
            ))}
          </div>
          <div className="relative sm:ml-auto sm:w-56">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Ism bo'yicha qidiring..."
              value={recipientSearch}
              onChange={(e) => setRecipientSearch(e.target.value)}
              className="pl-8 pr-8 h-8 text-sm"
            />
            {recipientSearch && (
              <button onClick={() => setRecipientSearch("")} className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40">
                  <tr>
                    <th className="px-4 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() => {}}
                        onClick={toggleAll}
                        className="h-4 w-4 cursor-pointer"
                        title={allSelected ? "Hammasini olib tashlash" : "Hammasini tanlash"}
                      />
                    </th>
                    <th className="px-4 py-3 text-left font-medium">Talaba</th>
                    <th className="px-4 py-3 text-left font-medium">Telegram</th>
                    <th className="px-4 py-3 text-left font-medium">Xabarlar</th>
                    <th className="px-4 py-3 text-left font-medium w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredRecipients.map((r) => {
                    const willSend = !!(r.chatId && r.messages.length > 0);
                    const isDeselected = deselected.has(r.id);
                    const isExpanded = expandedRow === r.id;
                    return (
                      <Fragment key={r.id}>
                        <tr
                          className={`transition-colors cursor-pointer hover:bg-muted/30 ${(!willSend || isDeselected) ? "opacity-50" : ""}`}
                          onClick={() => setExpandedRow(isExpanded ? null : r.id)}
                        >
                          <td className="px-4 py-3">
                            {willSend ? (
                              <input
                                type="checkbox"
                                checked={!isDeselected}
                                onChange={() => {}}
                                onClick={(e) => toggleDeselect(r.id, e)}
                                className="h-4 w-4 cursor-pointer"
                              />
                            ) : (
                              <input type="checkbox" disabled checked={false} className="h-4 w-4 opacity-30" />
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{r.fullName}</div>
                            {!willSend && r.skipReason && (
                              <div className="text-xs text-red-400 mt-0.5">{r.skipReason}</div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {r.chatId
                              ? <Badge variant="outline" className="text-green-600 border-green-500/50 text-xs">✅ Ulangan</Badge>
                              : <Badge variant="outline" className="text-red-500 border-red-500/50 text-xs">❌ Telegram yo&apos;q</Badge>
                            }
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {willSend
                              ? <span className="inline-flex items-center gap-1.5 text-xs">
                                  {willSend ? <CheckCircle className="h-3.5 w-3.5 text-green-500 shrink-0" /> : <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />}
                                  {r.messages.length} ta xabar — bosib ko&apos;ring
                                </span>
                              : <span className="inline-flex items-center gap-1.5 text-xs">
                                  <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                                  Yuborilmaydi
                                </span>
                            }
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {isExpanded
                              ? <ChevronUp className="h-4 w-4" />
                              : <ChevronDown className="h-4 w-4" />
                            }
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr>
                            <td colSpan={5} className="px-5 pb-4 pt-0 bg-muted/20">
                              {willSend
                                ? <div className="space-y-2 mt-2">
                                    {r.messages.map((msg, i) => (
                                      <div key={i}>
                                        {r.messages.length > 1 && (
                                          <div className="text-xs text-muted-foreground mb-1">{i + 1}-xabar</div>
                                        )}
                                        <div
                                          className="rounded-xl bg-[#17212b] text-[#e1e8f0] p-4 text-sm leading-relaxed whitespace-pre-wrap shadow-sm"
                                          dangerouslySetInnerHTML={{ __html: msg.replace(/\n/g, "<br/>") }}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                : <div className="mt-2 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/20 dark:border-red-800 px-4 py-3 text-sm text-red-600 dark:text-red-400">
                                    <span className="font-medium">Sabab: </span>
                                    {r.skipReason ?? (r.chatId ? "Xabar yo'q" : "Telegram ulanmagan")}
                                  </div>
                              }
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  {filteredRecipients.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">
                        Bu filtr bo&apos;yicha talabalar yo&apos;q.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {willSendCount > 0 && (
          <div className="flex justify-between items-center">
            <p className="text-sm text-muted-foreground">
              <AlertCircle className="inline h-4 w-4 mr-1" />
              Tugmani bosganingizdan so&apos;ng xabarlar darhol yuboriladi.
            </p>
            <Button onClick={handleSend} disabled={sending} className="min-w-40">
              <Send className="mr-2 h-4 w-4" />
              {sending ? "Yuborilmoqda..." : `✅ Yuborish (${willSendCount} ta talaba)`}
            </Button>
          </div>
        )}
        {willSendCount === 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">
            Hech kim xabar olmaydi. Filtr yoki xabar turini o&apos;zgartiring.
          </p>
        )}
      </div>
    );
  }

  // ── Step: Done ─────────────────────────────────────────────────────────────
  if (step === "done" && result) {
    return (
      <div className="max-w-md mx-auto text-center space-y-6 py-12">
        <div className="text-6xl">✅</div>
        <div>
          <h2 className="text-xl font-semibold">Xabarlar yuborildi!</h2>
          <p className="text-muted-foreground mt-2">
            {result.sent} ta xabar muvaffaqiyatli yuborildi.
            {result.failed > 0 && ` ${result.failed} ta xabar yuborilmadi.`}
          </p>
        </div>
        <Button onClick={resetAll} className="w-full">
          Yangi xabar yuborish
        </Button>
      </div>
    );
  }

  return null;
}
