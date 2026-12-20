import { NextResponse } from "next/server";
import { createHmac } from "crypto";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";

function verifyWebAppData(initData: string, botToken: string): boolean {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return false;

  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  return expected === hash;
}

export async function POST(req: Request) {
  try {
    const { initData } = await req.json();
    if (!initData) return NextResponse.json({ error: "missing" }, { status: 400 });

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) return NextResponse.json({ error: "config" }, { status: 500 });

    if (!verifyWebAppData(initData, botToken)) {
      return NextResponse.json({ error: "invalid" }, { status: 401 });
    }

    const params = new URLSearchParams(initData);
    const authDate = params.get("auth_date");
    if (!authDate || Math.floor(Date.now() / 1000) - parseInt(authDate, 10) > 86400) {
      return NextResponse.json({ error: "expired" }, { status: 401 });
    }

    const userParam = params.get("user");
    if (!userParam) return NextResponse.json({ error: "missing_user" }, { status: 400 });

    const tgUser = JSON.parse(userParam);
    const chatId = String(tgUser.id);

    const user = await db.user.findFirst({ where: { telegramChatId: chatId } });
    if (!user) return NextResponse.json({ error: "not_linked" }, { status: 403 });

    await createSession({ userId: user.id, email: user.email, role: user.role as "ADMIN" | "ASSISTANT", name: user.name ?? user.email });
    return NextResponse.json({ ok: true, redirect: "/dashboard" });
  } catch {
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
