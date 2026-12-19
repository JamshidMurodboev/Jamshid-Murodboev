import { db } from "@/lib/db";
import { SendClient } from "@/components/send/send-client";

export const metadata = { title: "Xabar yuborish" };

export default async function SendPage() {
  const [batches, packages, scholarships, students] = await Promise.all([
    db.batch.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.package.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, batch: { select: { name: true } } } }),
    db.scholarship.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.student.findMany({
      where: { archived: false, telegramChatId: { not: null } },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
  ]);

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">📤 Xabar yuborish</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Talabalar va guruhlarga Telegram orqali xabar yuboring. Yuborishdan oldin ko&apos;rib chiqing.
        </p>
      </div>
      <SendClient
        batches={batches}
        packages={packages}
        scholarships={scholarships}
        students={students}
      />
    </div>
  );
}
