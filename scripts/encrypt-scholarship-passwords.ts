/**
 * One-time migration script: encrypt existing plaintext scholarship passwords.
 *
 * Run ONCE after adding SCHOLARSHIP_ENCRYPTION_KEY to your env:
 *   npx tsx scripts/encrypt-scholarship-passwords.ts
 *
 * Safe to re-run: already-encrypted rows (detected by iv:tag:ct format) are skipped.
 */
import { PrismaClient } from "@prisma/client";
import { encrypt, isEncrypted } from "../src/lib/encrypt";

const db = new PrismaClient();

async function main() {
  const logins = await db.scholarshipLogin.findMany();
  console.log(`Found ${logins.length} scholarship login(s).`);

  let updated = 0;
  let skipped = 0;

  for (const login of logins) {
    if (isEncrypted(login.password)) {
      skipped++;
      continue;
    }
    await db.scholarshipLogin.update({
      where: { id: login.id },
      data: { password: encrypt(login.password) },
    });
    updated++;
  }

  console.log(`Done. Updated: ${updated}, already encrypted (skipped): ${skipped}.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
