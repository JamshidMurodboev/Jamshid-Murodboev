"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

const LINK_ERRORS: Record<string, string> = {
  invalid: "Telegram autentifikatsiyasi tekshirilmadi.",
  expired: "Telegram sessiyasi muddati o'tgan.",
  taken: "Bu Telegram hisob boshqa foydalanuvchiga bog'langan.",
  missing: "Telegram ma'lumotlari to'liq emas.",
  config: "Bot sozlanmagan.",
};

const BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;

interface Me {
  id: string;
  name: string;
  email: string;
  role: string;
  telegramChatId: string | null;
}

export function AccountClient() {
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const telegramRef = useRef<HTMLDivElement>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [unlinking, setUnlinking] = useState(false);

  useEffect(() => {
    fetch("/api/users/me")
      .then((r) => r.json())
      .then((data) => { setMe(data); setLoading(false); });
  }, []);

  useEffect(() => {
    if (searchParams.get("linked") === "1") {
      toast({ title: "✅ Telegram muvaffaqiyatli bog'landi!" });
    }
    const err = searchParams.get("error");
    if (err && LINK_ERRORS[err]) {
      toast({ title: "Bog'lash muvaffaqiyatsiz", description: LINK_ERRORS[err], variant: "destructive" });
    }
  }, [searchParams, toast]);

  // Inject Telegram Login Widget for account linking
  // The widget calls our callback which saves the chat ID via PATCH /api/users/me
  useEffect(() => {
    if (!BOT_USERNAME || !telegramRef.current || !me || me.telegramChatId) return;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? window.location.origin;

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", BOT_USERNAME);
    script.setAttribute("data-size", "medium");
    script.setAttribute("data-auth-url", `${appUrl}/api/auth/telegram/link`);
    script.setAttribute("data-request-access", "write");
    script.async = true;
    telegramRef.current.appendChild(script);

    return () => { telegramRef.current?.replaceChildren(); };
  }, [me]);

  async function handleUnlink() {
    setUnlinking(true);
    try {
      const res = await fetch("/api/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telegramChatId: null }),
      });
      if (res.ok) {
        const updated = await res.json();
        setMe(updated);
        toast({ title: "Telegram bog'liq uzildi" });
      }
    } finally {
      setUnlinking(false);
    }
  }

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Yuklanmoqda...</div>;
  if (!me) return null;

  return (
    <div className="space-y-6 max-w-lg">
      <h1 className="text-2xl font-bold">Mening hisobim</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Profil</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Ism</span>
            <span className="font-medium">{me.name}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Email</span>
            <span>{me.email}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Rol</span>
            <Badge variant={me.role === "ADMIN" ? "default" : "secondary"}>{me.role}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Telegram bog'lash</CardTitle>
          <CardDescription>
            Telegram hisobingizni bog'lashingiz kerak, shunda botdan turib saytga kirishingiz mumkin bo'ladi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {me.telegramChatId ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-sm text-green-600 font-medium">✅ Bog'langan</span>
                <span className="text-xs text-muted-foreground">Chat ID: {me.telegramChatId}</span>
              </div>
              <Button variant="outline" size="sm" onClick={handleUnlink} disabled={unlinking}>
                {unlinking ? "Uzilmoqda..." : "Telegram bog'lig'ini uzish"}
              </Button>
            </div>
          ) : BOT_USERNAME ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Quyidagi tugmani bosib Telegram orqali bog'lang:
              </p>
              <div ref={telegramRef} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Bot hali sozlanmagan (NEXT_PUBLIC_TELEGRAM_BOT_USERNAME kerak).
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
