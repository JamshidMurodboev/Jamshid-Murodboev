const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

export async function sendTelegramMessage(chatId: string, text: string, keyboard?: object) {
  if (!BOT_TOKEN) {
    console.warn("TELEGRAM_BOT_TOKEN not set — skipping notification");
    return;
  }
  const body: Record<string, unknown> = { chat_id: chatId, text, parse_mode: "HTML" };
  if (keyboard) body.reply_markup = keyboard;
  const res = await fetch(`${API_BASE}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error("Telegram send failed:", await res.text());
  }
}

export async function broadcastToAdmins(chatIds: string[], text: string) {
  await Promise.allSettled(chatIds.map((id) => sendTelegramMessage(id, text)));
}

export async function answerCallbackQuery(callbackQueryId: string) {
  if (!BOT_TOKEN) return;
  await fetch(`${API_BASE}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId }),
  });
}

export const STATUS_BUTTON_KEYBOARD = {
  inline_keyboard: [[{ text: "📊 Mening holatim", callback_data: "my_status" }]],
};
