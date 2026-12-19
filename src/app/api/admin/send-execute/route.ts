import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { sendTelegramMessage, STATUS_BUTTON_KEYBOARD } from "@/lib/telegram";

type SendItem = { chatId: string; message: string };

export async function POST(req: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json() as { items: SendItem[] };
  const items: SendItem[] = Array.isArray(body.items) ? body.items : [];

  let sent = 0;
  let failed = 0;

  for (const item of items) {
    if (!item.chatId || !item.message) { failed++; continue; }
    try {
      await sendTelegramMessage(item.chatId, item.message, STATUS_BUTTON_KEYBOARD);
      sent++;
    } catch {
      failed++;
    }
  }

  return NextResponse.json({ sent, failed });
}
