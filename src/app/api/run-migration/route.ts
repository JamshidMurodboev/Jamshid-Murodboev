import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  try {
    await db.$executeRawUnsafe(`
      ALTER TABLE "Lesson"
      ADD COLUMN IF NOT EXISTS "assignmentTitle" TEXT,
      ADD COLUMN IF NOT EXISTS "assignmentTitle2" TEXT,
      ADD COLUMN IF NOT EXISTS "assignmentTitle3" TEXT;
    `);
    return NextResponse.json({ success: true, message: "Migration complete: 3 columns added to Lesson table." });
  } catch (error) {
    return NextResponse.json({ success: false, error: String(error) }, { status: 500 });
  }
}
