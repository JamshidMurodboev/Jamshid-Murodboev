import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { randomBytes } from "crypto";

// POST — generate or regenerate a link token for a student
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await params;

    // 128-bit token (32 hex chars) for adequate entropy against guessing
    const token = randomBytes(16).toString("hex").toUpperCase();

    const student = await db.student.update({
      where: { id },
      data: { linkToken: token, telegramChatId: null },
      select: { id: true, fullName: true, linkToken: true, telegramChatId: true },
    });

    return NextResponse.json(student);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
}

// DELETE — unlink the student's Telegram
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await params;

    const student = await db.student.update({
      where: { id },
      data: { linkToken: null, telegramChatId: null },
      select: { id: true, fullName: true, linkToken: true, telegramChatId: true },
    });

    return NextResponse.json(student);
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
}
