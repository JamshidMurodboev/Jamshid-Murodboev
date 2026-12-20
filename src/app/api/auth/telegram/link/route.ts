import { NextResponse } from "next/server";
import { createHash, createHmac } from "crypto";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";

function verifyTelegramHash(params: URLSearchParams, botToken: string): boolean {
  const hash = params.get("hash");
  if (!hash) return false;

  const checkString = Array.from(params.entries())
    .filter(([k]) => k !== "hash")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = createHash("sha256").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(checkString).digest("hex");
  return expected === hash;
}

function isAuthDateFresh(authDate: string | null): boolean {
  if (!authDate) return false;
  return Math.floor(Date.now() / 1000) - parseInt(authDate, 10) < 86400;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return NextResponse.redirect(new URL("/account?error=config", req.url));

  if (!verifyTelegramHash(searchParams, botToken)) {
    return NextResponse.redirect(new URL("/account?error=invalid", req.url));
  }

  if (!isAuthDateFresh(searchParams.get("auth_date"))) {
    return NextResponse.redirect(new URL("/account?error=expired", req.url));
  }

  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", req.url));

  const chatId = searchParams.get("id");
  if (!chatId) return NextResponse.redirect(new URL("/account?error=missing", req.url));

  // Make sure this chat ID is not already linked to another user
  const existing = await db.user.findFirst({ where: { telegramChatId: chatId } });
  if (existing && existing.id !== session.userId) {
    return NextResponse.redirect(new URL("/account?error=taken", req.url));
  }

  await db.user.update({
    where: { id: session.userId },
    data: { telegramChatId: chatId },
  });

  return NextResponse.redirect(new URL("/account?linked=1", req.url));
}
