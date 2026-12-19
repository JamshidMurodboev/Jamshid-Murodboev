import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireSession();
    const students = await db.student.findMany({
      where: { archived: false },
      select: {
        id: true,
        fullName: true,
        telegramChatId: true,
        linkToken: true,
        batch: { select: { id: true, name: true } },
        package: { select: { id: true, name: true } },
      },
      orderBy: { fullName: "asc" },
    });
    return NextResponse.json(students);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
