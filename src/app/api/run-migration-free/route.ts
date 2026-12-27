import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  try {
    await db.$executeRawUnsafe(`ALTER TYPE "MarkValue" ADD VALUE IF NOT EXISTS 'free';`);
    return NextResponse.json({ success: true, message: "Migration complete: free added to MarkValue enum." });
  } catch (e) {
    return NextResponse.json({ success: false, error: String(e) }, { status: 500 });
  }
}
