"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

declare global {
  interface Window {
    Telegram?: { WebApp?: { initData: string; ready: () => void; expand: () => void } };
  }
}

export function TelegramWebAppAuth() {
  const router = useRouter();

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (!tg?.initData) return;

    tg.ready();
    tg.expand();

    fetch("/api/auth/telegram/webapp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData: tg.initData }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.ok) router.push(data.redirect ?? "/dashboard");
      })
      .catch(() => {/* not in Telegram or not linked — stay on current page */});
  }, [router]);

  return null;
}
