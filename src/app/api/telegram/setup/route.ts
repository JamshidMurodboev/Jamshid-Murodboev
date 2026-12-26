import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";

// POST /api/telegram/setup?url=https://yourapp.vercel.app
// Registers the webhook with Telegram so the bot receives updates.
export async function POST(req: Request) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(req.url);
    const baseUrl = searchParams.get("url") ?? process.env.NEXT_PUBLIC_APP_URL ?? "";
    if (!baseUrl) {
      return NextResponse.json({ error: "url param or NEXT_PUBLIC_APP_URL required" }, { status: 400 });
    }

    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      return NextResponse.json({ error: "TELEGRAM_BOT_TOKEN not set" }, { status: 500 });
    }

    const webhookUrl = `${baseUrl}/api/telegram/webhook`;
    const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return NextResponse.json({ error: "TELEGRAM_WEBHOOK_SECRET not set" }, { status: 500 });
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: webhookUrl,
        allowed_updates: ["message", "callback_query"],
        secret_token: webhookSecret,
      }),
    });
    const data = await res.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
}

// GET /api/telegram/setup — check current webhook info
export async function GET() {
  try {
    await requireAdmin();
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) return NextResponse.json({ error: "TELEGRAM_BOT_TOKEN not set" }, { status: 500 });
    const res = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
    const data = await res.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
}
