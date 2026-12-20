"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/context/lang-context";

const BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;

const ERROR_MESSAGES: Record<string, string> = {
  missing: "Telegram ma'lumotlari to'liq emas.",
  invalid: "Telegram autentifikatsiyasi tekshirilmadi.",
  expired: "Telegram sessiyasi muddati o'tgan. Qayta urinib ko'ring.",
  not_linked: "Bu Telegram hisob CRM foydalanuvchisiga bog'lanmagan. Avval sozlamalarda bog'lang.",
  config: "Bot sozlanmagan. Administrator bilan bog'laning.",
};

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const telegramRef = useRef<HTMLDivElement>(null);

  // Show Telegram callback errors
  useEffect(() => {
    const error = searchParams.get("error");
    if (error && ERROR_MESSAGES[error]) {
      toast({ title: "Telegram orqali kirish muvaffaqiyatsiz", description: ERROR_MESSAGES[error], variant: "destructive" });
    }
  }, [searchParams, toast]);

  // Inject Telegram Login Widget script
  useEffect(() => {
    if (!BOT_USERNAME || !telegramRef.current) return;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? window.location.origin;

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", BOT_USERNAME);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-auth-url", `${appUrl}/api/auth/telegram`);
    script.setAttribute("data-request-access", "write");
    script.async = true;
    telegramRef.current.appendChild(script);

    return () => { telegramRef.current?.replaceChildren(); };
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    const fd = new FormData(e.currentTarget);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: fd.get("email"),
          password: fd.get("password"),
        }),
      });

      if (!res.ok) {
        const { error } = await res.json();
        toast({ title: t.auth.loginFailed, description: error, variant: "destructive" });
      } else {
        router.push("/dashboard");
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.auth.signIn}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">{t.auth.email}</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">{t.auth.password}</Label>
            <Input id="password" name="password" type="password" required autoComplete="current-password" />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? t.auth.signingIn : t.auth.signIn}
          </Button>
        </form>

        {BOT_USERNAME && (
          <>
            <div className="relative flex items-center gap-3 text-xs text-muted-foreground">
              <div className="flex-1 border-t" />
              <span>yoki</span>
              <div className="flex-1 border-t" />
            </div>
            <div ref={telegramRef} className="flex justify-center" />
          </>
        )}
      </CardContent>
    </Card>
  );
}
