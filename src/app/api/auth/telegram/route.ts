import { NextResponse } from "next/server";
import { createHmac, createHash } from "crypto";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";

// Telegram Login Widget sends these fields
interface TelegramAuthData {
  id: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: string;
  hash: string;
}

function verifyTelegramHash(data: TelegramAuthData, botToken: string): boolean {
  const { hash, ...rest } = data;
  // Build the data-check-string: sorted key=value pairs joined by \n, skip undefined
  const checkString = Object.entries(rest)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  // Telegram Login Widget: secret key = SHA-256 of the bot token (raw bytes, not hex)
  const secretKey = createHash("sha256").update(botToken).digest();
  const expectedHash = createHmac("sha256", secretKey).update(checkString).digest("hex");

  return expectedHash === hash;
}

function isAuthDateFresh(authDate: string): boolean {
  const ts = parseInt(authDate, 10);
  const ageSeconds = Math.floor(Date.now() / 1000) - ts;
  return ageSeconds < 86400; // reject if older than 24 hours
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const data: TelegramAuthData = {
    id: searchParams.get("id") ?? "",
    first_name: searchParams.get("first_name") ?? undefined,
    last_name: searchParams.get("last_name") ?? undefined,
    username: searchParams.get("username") ?? undefined,
    photo_url: searchParams.get("photo_url") ?? undefined,
    auth_date: searchParams.get("auth_date") ?? "",
    hash: searchParams.get("hash") ?? "",
  };

  if (!data.id || !data.hash || !data.auth_date) {
    return NextResponse.redirect(new URL("/login?error=missing", req.url));
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return NextResponse.redirect(new URL("/login?error=config", req.url));
  }

  if (!verifyTelegramHash(data, botToken)) {
    return NextResponse.redirect(new URL("/login?error=invalid", req.url));
  }

  if (!isAuthDateFresh(data.auth_date)) {
    return NextResponse.redirect(new URL("/login?error=expired", req.url));
  }

  const chatId = data.id;
  const user = await db.user.findFirst({ where: { telegramChatId: chatId } });

  if (!user) {
    // No account linked to this Telegram — redirect with info
    return NextResponse.redirect(new URL("/login?error=not_linked", req.url));
  }

  await createSession({ userId: user.id, email: user.email, role: user.role, name: user.name });
  return NextResponse.redirect(new URL("/dashboard", req.url));
}
