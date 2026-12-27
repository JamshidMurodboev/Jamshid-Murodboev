import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const logins = await db.scholarshipLogin.findMany({
    where: { studentId: id },
    include: { scholarship: { select: { id: true, name: true, shortCode: true } } },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json(logins);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const body = await req.json();
  const { scholarshipId, email, password } = body;
  if (!scholarshipId || !email || !password) {
    return NextResponse.json({ error: "scholarshipId, email and password required" }, { status: 400 });
  }
  const login = await db.scholarshipLogin.upsert({
    where: { studentId_scholarshipId: { studentId: id, scholarshipId } },
    create: { studentId: id, scholarshipId, email, password },
    update: { email, password },
    include: { scholarship: { select: { id: true, name: true, shortCode: true } } },
  });
  return NextResponse.json(login);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const { scholarshipId } = await req.json();
  await db.scholarshipLogin.delete({
    where: { studentId_scholarshipId: { studentId: id, scholarshipId } },
  });
  return NextResponse.json({ ok: true });
}
