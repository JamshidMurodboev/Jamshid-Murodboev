import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await requireSession();
    const user = await db.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, email: true, role: true, telegramChatId: true },
    });
    return NextResponse.json(user);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}

// Allow logged-in user to update their own telegramChatId only
export async function PATCH(req: Request) {
  try {
    const session = await requireSession();
    const { telegramChatId } = await req.json();

    const user = await db.user.update({
      where: { id: session.userId },
      data: { telegramChatId: telegramChatId ?? null },
      select: { id: true, name: true, email: true, role: true, telegramChatId: true },
    });
    return NextResponse.json(user);
  } catch {
    return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  }
}
