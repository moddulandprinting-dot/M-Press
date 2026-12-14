# Panduan Proyek M-PRESS (MODULLAND)

## Stack & Infrastruktur
- **Framework:** Next.js (App Router, TypeScript, Tailwind CSS)
- **Database:** Neon Serverless PostgreSQL (`@neondatabase/serverless`) + Drizzle ORM
- **Skema Database:** `src/db/schema.ts` (16 tabel: Master Data, Inventory/SO, Produksi/WIP, FAT/Jurnal, Webhook)
- **Core Engine:** `src/lib/accounting-engine.ts` (`postAutoJournal` & `recordStockMovement`)
- **API Endpoints:** `src/app/api/mpress/route.ts` (aksi internal) & `src/app/api/webhooks/wms/route.ts` (integrasi Google Sheets WMS)

## Aturan Modifikasi Kode
1. Setiap perubahan pada skema tabel di `src/db/schema.ts` wajib diikuti perintah `npx drizzle-kit push` agar sinkron dengan branch Neon.
2. Setiap transaksi yang memengaruhi stok wajib melewati `recordStockMovement()` dan setiap transaksi finansial/persediaan wajib memanggil `postAutoJournal()` dengan posisi Debit = Kredit.
3. Pertahankan desain antarmuka **Mobile-First / Touch-Friendly** terutama pada tampilan `OPERATOR` dan `HOD`.
