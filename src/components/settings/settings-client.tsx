"use client";
import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, GripVertical, Copy, Check, RefreshCw, Link, Unlink, Send } from "lucide-react";
import { useLanguage } from "@/context/lang-context";
import { ContentPlanSettings } from "@/components/settings/content-plan-settings";

interface Scholarship { id: string; name: string; shortCode: string; active: boolean }
interface DiscountType { id: string; name: string; discountValue: number; isPercentage: boolean; active: boolean }
interface ProgressStage { id: string; name: string; order: number }
interface AppUser { id: string; name: string; email: string; role: string; telegramChatId?: string }
interface TgStudent { id: string; fullName: string; telegramChatId: string | null; linkToken: string | null; batch: { name: string } | null }
interface WebhookInfo { ok: boolean; result?: { url: string; has_custom_certificate: boolean; pending_update_count: number } }

export function SettingsClient({ role }: { role: string }) {
  const isAdmin = role === "ADMIN";
  const { toast } = useToast();
  const { t } = useLanguage();

  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [discounts, setDiscounts] = useState<DiscountType[]>([]);
  const [stages, setStages] = useState<ProgressStage[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [alertDays, setAlertDays] = useState("3");
  const [weeklyEnabled, setWeeklyEnabled] = useState(false);
  const [weeklyDay, setWeeklyDay] = useState("1");

  const [tgStudents, setTgStudents] = useState<TgStudent[]>([]);
  const [webhookInfo, setWebhookInfo] = useState<WebhookInfo | null>(null);
  const [tgLoading, setTgLoading] = useState(false);
  const [registeringWebhook, setRegisteringWebhook] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tgActionLoading, setTgActionLoading] = useState<string | null>(null);

  const [scholarshipOpen, setScholarshipOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);

  const [editingScholarship, setEditingScholarship] = useState<Scholarship | null>(null);
  const [editingDiscount, setEditingDiscount] = useState<DiscountType | null>(null);
  const [editingStage, setEditingStage] = useState<ProgressStage | null>(null);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    Promise.all([
      fetch("/api/scholarships").then((r) => r.json()),
      fetch("/api/discount-types").then((r) => r.json()),
      fetch("/api/progress-stages").then((r) => r.json()),
      fetch("/api/users").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
    ]).then(([s, d, st, u, settings]) => {
      setScholarships(s);
      setDiscounts(d);
      setStages(st);
      setUsers(u);
      setAlertDays(settings.telegram_alert_days_before ?? "3");
      setWeeklyEnabled(settings.weekly_summary_enabled === "true");
      setWeeklyDay(settings.weekly_summary_day ?? "1");
    });
  }, [isAdmin]);

  async function saveTelegramSettings() {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        telegram_alert_days_before: alertDays,
        weekly_summary_enabled: String(weeklyEnabled),
        weekly_summary_day: weeklyDay,
      }),
    });
    toast({ title: t.common.saved });
  }

  async function loadTelegramData() {
    setTgLoading(true);
    const [students, webhook] = await Promise.all([
      fetch("/api/telegram/students").then((r) => r.ok ? r.json() : []),
      fetch("/api/telegram/setup").then((r) => r.ok ? r.json() : null),
    ]);
    setTgStudents(Array.isArray(students) ? students : []);
    setWebhookInfo(webhook);
    setTgLoading(false);
  }

  async function registerWebhook() {
    setRegisteringWebhook(true);
    const res = await fetch(`/api/telegram/setup?url=${window.location.origin}`, { method: "POST" });
    const data = await res.json();
    if (data.ok) {
      toast({ title: "Webhook muvaffaqiyatli ro'yxatdan o'tdi ✓" });
      loadTelegramData();
    } else {
      toast({ title: "Xato: " + (data.description ?? JSON.stringify(data)), variant: "destructive" });
    }
    setRegisteringWebhook(false);
  }

  async function generateToken(studentId: string) {
    setTgActionLoading(studentId);
    await fetch(`/api/students/${studentId}/link-token`, { method: "POST" });
    await loadTelegramData();
    setTgActionLoading(null);
  }

  async function unlinkStudent(studentId: string) {
    setTgActionLoading(studentId);
    await fetch(`/api/students/${studentId}/link-token`, { method: "DELETE" });
    await loadTelegramData();
    setTgActionLoading(null);
  }

  function copyToken(studentId: string, token: string) {
    navigator.clipboard.writeText(`/start ${token}`);
    setCopiedId(studentId);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleScholarship(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const body = { name: fd.get("name"), shortCode: fd.get("shortCode") };
    const url = editingScholarship ? `/api/scholarships/${editingScholarship.id}` : "/api/scholarships";
    const method = editingScholarship ? "PATCH" : "POST";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const updated = await fetch("/api/scholarships").then((r) => r.json());
    setScholarships(updated);
    setScholarshipOpen(false);
    setEditingScholarship(null);
    setSaving(false);
    toast({ title: editingScholarship ? "Scholarship updated" : "Scholarship added" });
  }

  async function deactivateScholarship(id: string) {
    await fetch(`/api/scholarships/${id}`, { method: "DELETE" });
    setScholarships((prev) => prev.map((s) => s.id === id ? { ...s, active: false } : s));
    toast({ title: "Scholarship deactivated" });
  }

  async function handleDiscount(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const body = {
      name: fd.get("name"),
      description: fd.get("description") || null,
      discountValue: fd.get("discountValue"),
      isPercentage: fd.get("isPercentage") === "true",
    };
    const url = editingDiscount ? `/api/discount-types/${editingDiscount.id}` : "/api/discount-types";
    const method = editingDiscount ? "PATCH" : "POST";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const updated = await fetch("/api/discount-types").then((r) => r.json());
    setDiscounts(updated);
    setDiscountOpen(false);
    setEditingDiscount(null);
    setSaving(false);
    toast({ title: "Discount type saved" });
  }

  async function deactivateDiscount(id: string) {
    await fetch(`/api/discount-types/${id}`, { method: "DELETE" });
    setDiscounts((prev) => prev.map((d) => d.id === id ? { ...d, active: false } : d));
    toast({ title: "Discount type deactivated" });
  }

  async function handleStage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const body = { name: fd.get("name") };
    const url = editingStage ? `/api/progress-stages/${editingStage.id}` : "/api/progress-stages";
    const method = editingStage ? "PATCH" : "POST";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const updated = await fetch("/api/progress-stages").then((r) => r.json());
    setStages(updated);
    setStageOpen(false);
    setEditingStage(null);
    setSaving(false);
    toast({ title: "Stage saved" });
  }

  async function deleteStage(id: string) {
    await fetch(`/api/progress-stages/${id}`, { method: "DELETE" });
    setStages((prev) => prev.filter((s) => s.id !== id));
    toast({ title: "Stage deleted" });
  }

  async function handleUser(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {
      name: fd.get("name"), email: fd.get("email"),
      role: fd.get("role"), telegramChatId: fd.get("telegramChatId") || null,
    };
    if (fd.get("password")) body.password = fd.get("password");
    const url = editingUser ? `/api/users/${editingUser.id}` : "/api/users";
    const method = editingUser ? "PATCH" : "POST";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const updated = await fetch("/api/users").then((r) => r.json());
    setUsers(updated);
    setUserOpen(false);
    setEditingUser(null);
    setSaving(false);
    toast({ title: editingUser ? "User updated" : "User created" });
  }

  async function deleteUser(id: string) {
    await fetch(`/api/users/${id}`, { method: "DELETE" });
    setUsers((prev) => prev.filter((u) => u.id !== id));
    toast({ title: "User deleted" });
  }

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">{t.settings.title}</h1>
        <p className="text-muted-foreground">{t.settings.adminOnly}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t.settings.title}</h1>

      <Tabs defaultValue="scholarships">
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="scholarships">{t.settings.scholarships}</TabsTrigger>
          <TabsTrigger value="discounts">{t.settings.discountTypes}</TabsTrigger>
          <TabsTrigger value="stages">{t.settings.progressStages}</TabsTrigger>
          <TabsTrigger value="users">{t.settings.users}</TabsTrigger>
          <TabsTrigger value="telegram" onClick={() => { if (tgStudents.length === 0 && !tgLoading) loadTelegramData(); }}>Telegram</TabsTrigger>
        </TabsList>

        {/* Scholarships Tab */}
        <TabsContent value="scholarships">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{t.settings.scholarships}</CardTitle>
              <Button size="sm" onClick={() => { setEditingScholarship(null); setScholarshipOpen(true); }}>
                <Plus className="mr-1 h-3.5 w-3.5" /> {t.common.add}
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {scholarships.map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-md border p-3">
                    <div className="flex items-center gap-3">
                      <Badge variant="outline">{s.shortCode}</Badge>
                      <span className="text-sm">{s.name}</span>
                      {!s.active && <Badge variant="secondary" className="text-xs">{t.common.inactive}</Badge>}
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7"
                        onClick={() => { setEditingScholarship(s); setScholarshipOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {s.active && (
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive"
                          onClick={() => deactivateScholarship(s.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Discount Types Tab */}
        <TabsContent value="discounts">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{t.settings.discountTypes}</CardTitle>
              <Button size="sm" onClick={() => { setEditingDiscount(null); setDiscountOpen(true); }}>
                <Plus className="mr-1 h-3.5 w-3.5" /> {t.common.add}
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {discounts.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded-md border p-3">
                    <div>
                      <p className="text-sm font-medium">{d.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {d.discountValue}{d.isPercentage ? "%" : " UZS"} {t.payments.discount.toLowerCase()}
                      </p>
                      {!d.active && <Badge variant="secondary" className="text-xs mt-1">{t.common.inactive}</Badge>}
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7"
                        onClick={() => { setEditingDiscount(d); setDiscountOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {d.active && (
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive"
                          onClick={() => deactivateDiscount(d.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Progress Stages Tab */}
        <TabsContent value="stages">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{t.settings.progressStages}</CardTitle>
              <Button size="sm" onClick={() => { setEditingStage(null); setStageOpen(true); }}>
                <Plus className="mr-1 h-3.5 w-3.5" /> {t.common.add}
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {stages.map((s, i) => (
                  <div key={s.id} className="flex items-center justify-between rounded-md border p-3">
                    <div className="flex items-center gap-3">
                      <GripVertical className="h-4 w-4 text-muted-foreground" />
                      <Badge variant="outline">{i + 1}</Badge>
                      <span className="text-sm">{s.name}</span>
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7"
                        onClick={() => { setEditingStage(s); setStageOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive"
                        onClick={() => deleteStage(s.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Users Tab */}
        <TabsContent value="users">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{t.settings.users}</CardTitle>
              <Button size="sm" onClick={() => { setEditingUser(null); setUserOpen(true); }}>
                <Plus className="mr-1 h-3.5 w-3.5" /> {t.settings.addUser}
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {users.map((u) => (
                  <div key={u.id} className="flex items-center justify-between rounded-md border p-3">
                    <div>
                      <p className="text-sm font-medium">{u.name}</p>
                      <p className="text-xs text-muted-foreground">{u.email}</p>
                      {u.telegramChatId && (
                        <p className="text-xs text-muted-foreground">TG: {u.telegramChatId}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={u.role === "ADMIN" ? "default" : "secondary"}>{u.role}</Badge>
                      <Button size="icon" variant="ghost" className="h-7 w-7"
                        onClick={() => { setEditingUser(u); setUserOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive"
                        onClick={() => deleteUser(u.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Telegram Tab */}
        <TabsContent value="telegram">
          <div className="space-y-4">
            {/* Webhook Status Card */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <CardTitle className="text-base">🤖 Webhook holati</CardTitle>
                <Button size="sm" variant="outline" onClick={loadTelegramData} disabled={tgLoading}>
                  <RefreshCw className={`h-3.5 w-3.5 mr-1 ${tgLoading ? "animate-spin" : ""}`} />
                  Yangilash
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {webhookInfo ? (
                  <div className="flex items-center gap-3">
                    {webhookInfo.result?.url ? (
                      <>
                        <Badge className="bg-green-500 text-white">✓ Ro&apos;yxatdan o&apos;tgan</Badge>
                        <span className="text-xs text-muted-foreground truncate max-w-sm">{webhookInfo.result.url}</span>
                        {(webhookInfo.result.pending_update_count ?? 0) > 0 && (
                          <Badge variant="secondary">{webhookInfo.result.pending_update_count} kutilmoqda</Badge>
                        )}
                      </>
                    ) : (
                      <Badge variant="destructive">✗ Ro&apos;yxatdan o&apos;tmagan</Badge>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Tekshirish uchun &quot;Yangilash&quot; tugmasini bosing</p>
                )}
                <Button onClick={registerWebhook} disabled={registeringWebhook} size="sm">
                  <Link className="h-3.5 w-3.5 mr-1" />
                  {registeringWebhook ? "Ro'yxatdan o'tilmoqda..." : "Webhook ro'yxatdan o'tkazish"}
                </Button>
              </CardContent>
            </Card>

            {/* Student Connections Card */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-base">👥 Talabalar ulanishi</CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">
                    Bog&apos;langan: {tgStudents.filter((s) => s.telegramChatId).length} &nbsp;|&nbsp;
                    Bog&apos;lanmagan: {tgStudents.filter((s) => !s.telegramChatId).length}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={loadTelegramData} disabled={tgLoading}>
                  <RefreshCw className={`h-3.5 w-3.5 ${tgLoading ? "animate-spin" : ""}`} />
                </Button>
              </CardHeader>
              <CardContent>
                {tgLoading ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">Yuklanmoqda...</p>
                ) : tgStudents.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    Talabalar topilmadi. &quot;Yangilash&quot; tugmasini bosing.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {tgStudents.map((s) => (
                      <div key={s.id} className="flex items-center justify-between rounded-md border p-3 gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{s.fullName}</p>
                          {s.batch && <p className="text-xs text-muted-foreground">{s.batch.name}</p>}
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          {s.telegramChatId ? (
                            <>
                              <Badge className="bg-green-500 text-white text-xs whitespace-nowrap">
                                <Send className="h-3 w-3 mr-1" />
                                Bog&apos;langan
                              </Badge>
                              <span className="text-xs text-muted-foreground">ID: {s.telegramChatId}</span>
                              <Button
                                size="sm" variant="outline"
                                className="h-7 text-xs text-destructive border-destructive/30 hover:bg-destructive/10"
                                disabled={tgActionLoading === s.id}
                                onClick={() => unlinkStudent(s.id)}
                              >
                                <Unlink className="h-3 w-3 mr-1" />
                                Uzish
                              </Button>
                            </>
                          ) : (
                            <>
                              <Badge variant="secondary" className="text-xs whitespace-nowrap">Bog&apos;lanmagan</Badge>
                              {s.linkToken ? (
                                <>
                                  <code className="text-xs bg-muted px-2 py-0.5 rounded font-mono">{s.linkToken}</code>
                                  <Button
                                    size="icon" variant="ghost" className="h-7 w-7"
                                    onClick={() => copyToken(s.id, s.linkToken!)}
                                    title="Botga yuborish uchun kodni nusxalash"
                                  >
                                    {copiedId === s.id ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                                  </Button>
                                  <Button
                                    size="sm" variant="outline" className="h-7 text-xs"
                                    disabled={tgActionLoading === s.id}
                                    onClick={() => generateToken(s.id)}
                                  >
                                    <RefreshCw className="h-3 w-3 mr-1" />
                                    Yangilash
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="sm" variant="outline" className="h-7 text-xs"
                                  disabled={tgActionLoading === s.id}
                                  onClick={() => generateToken(s.id)}
                                >
                                  <Link className="h-3 w-3 mr-1" />
                                  Kod yaratish
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {tgStudents.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-3">
                    💡 Talaba @jamshidbilanbot botga <code>/start KOD</code> yozganda avtomatik bog&apos;lanadi
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Reminder Settings Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t.settings.telegramAlertsTitle}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <p className="text-sm text-muted-foreground">{t.settings.telegramDesc}</p>

                <div className="space-y-3">
                  <h4 className="text-sm font-medium">{t.settings.dailyReminder}</h4>
                  <div className="flex items-center gap-3">
                    <Label htmlFor="alertDays">{t.settings.alertDays}</Label>
                    <Input
                      id="alertDays"
                      className="w-20"
                      type="number"
                      min={1}
                      max={30}
                      value={alertDays}
                      onChange={(e) => setAlertDays(e.target.value)}
                    />
                    <span className="text-sm text-muted-foreground">{t.settings.daysBefore}</span>
                  </div>
                </div>

                <div className="space-y-3 border-t pt-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-medium">{t.settings.weeklySummary}</h4>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={weeklyEnabled}
                      onClick={() => setWeeklyEnabled(!weeklyEnabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${weeklyEnabled ? "bg-primary" : "bg-muted"}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${weeklyEnabled ? "translate-x-6" : "translate-x-1"}`} />
                    </button>
                  </div>
                  {weeklyEnabled && (
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <Label>{t.settings.dayOfWeek}</Label>
                        <Select value={weeklyDay} onValueChange={setWeeklyDay}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {t.settings.days.map((day, i) => (
                              <SelectItem key={i} value={String(i)}>{day}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <p className="text-xs text-muted-foreground">{t.settings.notificationTime}</p>
                    </div>
                  )}
                </div>

                <Button onClick={saveTelegramSettings}>{t.common.save}</Button>
              </CardContent>
            </Card>
            <ContentPlanSettings />
          </div>
        </TabsContent>
      </Tabs>

      {/* Scholarship Dialog */}
      <Dialog open={scholarshipOpen} onOpenChange={(o) => { setScholarshipOpen(o); if (!o) setEditingScholarship(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingScholarship ? t.settings.scholarships : t.settings.addScholarship}</DialogTitle></DialogHeader>
          <form onSubmit={handleScholarship} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="s-name">{t.common.name}</Label>
              <Input id="s-name" name="name" defaultValue={editingScholarship?.name ?? ""} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="s-code">{t.settings.shortCode}</Label>
              <Input id="s-code" name="shortCode" maxLength={6} defaultValue={editingScholarship?.shortCode ?? ""} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setScholarshipOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.save}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Discount Dialog */}
      <Dialog open={discountOpen} onOpenChange={(o) => { setDiscountOpen(o); if (!o) setEditingDiscount(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingDiscount ? t.settings.discountTypes : t.settings.addDiscount}</DialogTitle></DialogHeader>
          <form onSubmit={handleDiscount} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="d-name">{t.common.name}</Label>
              <Input id="d-name" name="name" defaultValue={editingDiscount?.name ?? ""} required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="d-value">{t.settings.discountValue}</Label>
                <Input id="d-value" name="discountValue" type="number" min={0} defaultValue={editingDiscount?.discountValue ?? ""} required />
              </div>
              <div className="space-y-2">
                <Label>{t.common.status}</Label>
                <Select name="isPercentage" defaultValue={editingDiscount ? (editingDiscount.isPercentage ? "true" : "false") : "true"}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{t.payments.percentage}</SelectItem>
                    <SelectItem value="false">{t.payments.fixed}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="d-desc">{t.payments.description}</Label>
              <Input id="d-desc" name="description" defaultValue={""} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDiscountOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.save}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Stage Dialog */}
      <Dialog open={stageOpen} onOpenChange={(o) => { setStageOpen(o); if (!o) setEditingStage(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingStage ? t.settings.progressStages : t.settings.addStage}</DialogTitle></DialogHeader>
          <form onSubmit={handleStage} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="st-name">{t.settings.stageName}</Label>
              <Input id="st-name" name="name" defaultValue={editingStage?.name ?? ""} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStageOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.save}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* User Dialog */}
      <Dialog open={userOpen} onOpenChange={(o) => { setUserOpen(o); if (!o) setEditingUser(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editingUser ? t.settings.users : t.settings.addUser}</DialogTitle></DialogHeader>
          <form onSubmit={handleUser} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="u-name">{t.common.name}</Label>
              <Input id="u-name" name="name" defaultValue={editingUser?.name ?? ""} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-email">{t.auth.email}</Label>
              <Input id="u-email" name="email" type="email" defaultValue={editingUser?.email ?? ""} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-pass">{editingUser ? t.auth.password : t.auth.password}</Label>
              <Input id="u-pass" name="password" type="password" required={!editingUser} />
            </div>
            <div className="space-y-2">
              <Label>{t.settings.role}</Label>
              <Select name="role" defaultValue={editingUser?.role ?? "ASSISTANT"}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">{t.settings.admin}</SelectItem>
                  <SelectItem value="ASSISTANT">{t.settings.assistant}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-tg">{t.settings.telegramChatId}</Label>
              <Input id="u-tg" name="telegramChatId" defaultValue={editingUser?.telegramChatId ?? ""} placeholder="123456789" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUserOpen(false)}>{t.common.cancel}</Button>
              <Button type="submit" disabled={saving}>{saving ? t.common.loading : t.common.save}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
