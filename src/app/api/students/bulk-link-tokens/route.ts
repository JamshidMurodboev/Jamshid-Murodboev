import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { randomBytes } from "crypto";

// POST — generate tokens for a group of unconnected students
// body: { scope: "all" | "batch" | "package", id?: string }
export async function POST(req: Request) {
  try {
    await requireAdmin();
    const { scope, id } = await req.json();

    const where: Record<string, unknown> = {
      archived: false,
      telegramChatId: null,
    };
    if (scope === "batch" && id) where.batchId = id;
    if (scope === "package" && id) where.packageId = id;

    const students = await db.student.findMany({
      where,
      select: { id: true },
    });

    await Promise.all(
      students.map((s) =>
        db.student.update({
          where: { id: s.id },
          data: { linkToken: randomBytes(16).toString("hex").toUpperCase() },
        })
      )
    );

    return NextResponse.json({ generated: students.length });
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
}
