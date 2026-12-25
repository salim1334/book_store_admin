// Run after migrations: npm run seed:book-categories
const { PrismaClient } = require('@prisma/client');
const { createHash } = require('node:crypto');
const prisma = new PrismaClient();
const rows = [
  [
    "aqeedah",
    "ዐቂዳ",
    "العقيدة",
    "Aqeedah"
  ],
  [
    "fiqh",
    "ፊቅህ",
    "الفقه",
    "Fiqh"
  ],
  [
    "hadith",
    "ሐዲስ",
    "الحديث",
    "Hadith"
  ],
  [
    "manhaj",
    "መንሃጅ",
    "المنهج",
    "Manhaj"
  ],
  [
    "nahw_sarf",
    "ነህውና ሶርፍ",
    "النحو والصرف",
    "Arabic Grammar"
  ],
  [
    "muhadarah",
    "ሙሃዶራ",
    "المحاضرات",
    "Lectures"
  ]
];

function key(value) {
  return createHash('sha256').update(value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()).digest('hex');
}

async function main() {
  await prisma.$transaction(async (tx) => {
    for (const [index, [slug, nameAm, nameAr, nameEn]] of rows.entries()) {
      const id = 'builtin_' + slug;
      const expected = { nameAm, nameAr, nameEn, isSystem: true, sortOrder: index + 1 };
      const existing = await tx.category.findUnique({ where: { id } });
      if (existing) {
        if (Object.entries(expected).some(([field, value]) => existing[field] !== value) ||
            existing.nameAmKey !== key(nameAm) || existing.nameArKey !== key(nameAr) ||
            existing.nameEnKey !== key(nameEn)) {
          throw new Error('Built-in category mismatch: ' + id);
        }
      } else {
        await tx.category.create({ data: { id, ...expected,
          nameAmKey: key(nameAm), nameArKey: key(nameAr), nameEnKey: key(nameEn) } });
      }
    }
  });
}

main().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
