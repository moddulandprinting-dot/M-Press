import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { db } from './index';
import {
  users,
  machines,
  coa,
  masterBahan,
  masterProduk,
  masterStandarProduk,
  masterCustomer,
  masterSupplier,
  wmsOrders,
  inventoryLedger,
} from './schema';

async function hash(password: string) {
  return bcrypt.hash(password, 10);
}

async function seed() {
  console.log('Memulai seeding data awal M-PRESS ke Neon...');

  // 1. Seed Users (4 Role) - upsert by email
  const userSeeds = [
    { name: 'Admin Sistem', email: 'admin@modulland.id', password: 'admin123', role: 'ADMIN' as const },
    { name: 'Budi Santoso (HOD)', email: 'hod@modulland.id', password: 'hod123', role: 'HOD' as const },
    { name: 'Andi Pratama (Operator)', email: 'operator@modulland.id', password: 'op123', role: 'OPERATOR' as const },
    { name: 'Siska Putri (FAT)', email: 'fat@modulland.id', password: 'fat123', role: 'FAT' as const },
  ];

  for (const u of userSeeds) {
    const passwordHash = await hash(u.password);
    await db
      .insert(users)
      .values({ name: u.name, email: u.email, passwordHash, role: u.role, isActive: true })
      .onConflictDoUpdate({
        target: users.email,
        set: { name: u.name, passwordHash, role: u.role, isActive: true },
      });
  }
  const allUsers = await db.select().from(users);
  const hodUser = allUsers.find((u) => u.role === 'HOD');

  // 2. Seed Machines
  await db
    .insert(machines)
    .values([
      { machineCode: 'MCH-OFF-01', name: 'Heidelberg Speedmaster SM 52', category: 'OFFSET', status: 'IDLE' },
      { machineCode: 'MCH-DIG-01', name: 'Ricoh Pro C7200x Digital', category: 'DIGITAL', status: 'IDLE' },
      { machineCode: 'MCH-FIN-01', name: 'Mesin Pond, Laminasi & Jahit Kawat', category: 'FINISHING', status: 'IDLE' },
    ])
    .onConflictDoNothing();

  // 3. Seed Chart of Accounts (COA)
  await db
    .insert(coa)
    .values([
      { accountCode: '1111', accountName: 'Kas Kecil Produksi', accountType: 'ASSET', normalBalance: 'DEBIT' },
      { accountCode: '1112', accountName: 'Bank Operasional BCA', accountType: 'ASSET', normalBalance: 'DEBIT' },
      { accountCode: '1121', accountName: 'Piutang Usaha', accountType: 'ASSET', normalBalance: 'DEBIT' },
      { accountCode: '1141', accountName: 'Persediaan Bahan Baku', accountType: 'ASSET', normalBalance: 'DEBIT' },
      { accountCode: '1142', accountName: 'Persediaan Barang Dalam Proses (WIP)', accountType: 'ASSET', normalBalance: 'DEBIT' },
      { accountCode: '1143', accountName: 'Persediaan Barang Jadi', accountType: 'ASSET', normalBalance: 'DEBIT' },
      { accountCode: '1161', accountName: 'PPN Masukan', accountType: 'ASSET', normalBalance: 'DEBIT' },
      { accountCode: '1162', accountName: 'PPh Pasal 23 Dibayar Dimuka', accountType: 'ASSET', normalBalance: 'DEBIT' },
      { accountCode: '2111', accountName: 'Utang Usaha Supplier', accountType: 'LIABILITY', normalBalance: 'CREDIT' },
      { accountCode: '2131', accountName: 'PPN Keluaran', accountType: 'LIABILITY', normalBalance: 'CREDIT' },
      { accountCode: '3101', accountName: 'Modal Disetor MODDULAND', accountType: 'EQUITY', normalBalance: 'CREDIT' },
      { accountCode: '4101', accountName: 'Pendapatan Penjualan Percetakan', accountType: 'REVENUE', normalBalance: 'CREDIT' },
      { accountCode: '5101', accountName: 'Harga Pokok Penjualan (HPP)', accountType: 'COGS', normalBalance: 'DEBIT' },
      { accountCode: '5205', accountName: 'Beban Selisih & Susut Stock Opname', accountType: 'EXPENSE', normalBalance: 'DEBIT' },
    ])
    .onConflictDoNothing();

  // 4. Seed Master Bahan Baku
  await db
    .insert(masterBahan)
    .values([
      { skuCode: 'BHN-HVS-80A4', name: 'Kertas HVS 80gsm Plano / A4', category: 'PAPER', unit: 'Lembar', rackLocation: 'RM-RAK-01', minStockThreshold: '5000', movingAvgCost: '150', currentStock: '25000' },
      { skuCode: 'BHN-AC-260', name: 'Art Carton 260gsm (Cover)', category: 'PAPER', unit: 'Lembar', rackLocation: 'RM-RAK-02', minStockThreshold: '1000', movingAvgCost: '850', currentStock: '4500' },
      { skuCode: 'BHN-INK-CMYK', name: 'Tinta Offset CMYK Set', category: 'INK', unit: 'Kaleng', rackLocation: 'RM-RAK-03', minStockThreshold: '10', movingAvgCost: '180000', currentStock: '32' },
      { skuCode: 'BHN-LAM-GLS', name: 'Film Laminasi Glossy Thermal', category: 'LAMINATION', unit: 'Roll', rackLocation: 'RM-RAK-04', minStockThreshold: '5', movingAvgCost: '320000', currentStock: '14' },
    ])
    .onConflictDoNothing();
  const allBahan = await db.select().from(masterBahan);

  // 5. Seed Master Produk & BOM
  await db
    .insert(masterProduk)
    .values([
      {
        productCode: 'PRD-MDL-001',
        name: 'Modul Membaca Level 1 (Edisi Revisi)',
        defaultSpecs: { material: 'Cover AC 260gsm + Isi HVS 80gsm (64 Hal)', size: 'A4 (21 x 29.7 cm)', finishing: 'Laminasi Glossy + Jahit Kawat' },
        unit: 'Buku',
        baseSellingPrice: '18500',
        currentStock: '200',
      },
    ])
    .onConflictDoNothing();
  const allProduk = await db.select().from(masterProduk);
  const produkModul = allProduk.find((p) => p.productCode === 'PRD-MDL-001');
  const bahanHvs = allBahan.find((b) => b.skuCode === 'BHN-HVS-80A4');
  const bahanAc = allBahan.find((b) => b.skuCode === 'BHN-AC-260');

  if (produkModul && bahanHvs && bahanAc) {
    await db
      .insert(masterStandarProduk)
      .values([
        { productId: produkModul.id, bahanId: bahanHvs.id, qtyPerUnit: '16.0000', wasteAllowancePct: '3.00' },
        { productId: produkModul.id, bahanId: bahanAc.id, qtyPerUnit: '0.5000', wasteAllowancePct: '2.00' },
      ])
      .onConflictDoNothing();
  }

  // 6. Seed Master Customer & Supplier
  await db
    .insert(masterCustomer)
    .values([
      { customerCode: 'CUST-WMS-01', name: 'WMS Pusat - Gudang Utama', npwp: '01.234.567.8-901.000', address: 'Denpasar, Bali', paymentTermsDays: 14, isWmsEntity: true },
    ])
    .onConflictDoNothing();
  const allCustomers = await db.select().from(masterCustomer);

  await db
    .insert(masterSupplier)
    .values([
      { supplierCode: 'SUP-KRT-01', name: 'PT Kertas Nusantara Jaya', npwp: '02.345.678.9-902.000', phone: '081234567890', paymentTermsDays: 30 },
    ])
    .onConflictDoNothing();

  // 7. Seed Saldo Awal Kartu Stok (idempotent)
  if (bahanHvs) {
    const existing = await db
      .select({ id: inventoryLedger.id })
      .from(inventoryLedger)
      .where(and(eq(inventoryLedger.referenceNo, 'INIT-2026-001'), eq(inventoryLedger.bahanId, bahanHvs.id)));
    if (existing.length === 0) {
      await db.insert(inventoryLedger).values({
        itemType: 'RAW_MATERIAL',
        bahanId: bahanHvs.id,
        movementType: 'SALDO_AWAL',
        referenceNo: 'INIT-2026-001',
        qtyIn: '25000',
        qtyOut: '0',
        balanceQty: '25000',
        unitCost: '150',
        totalValue: '3750000',
        createdBy: hodUser?.id,
      });
    }
  }

  // 8. Seed Sample Order WMS (idempotent by unique PO)
  const samplePo = 'PO-WMS-202612-0089';
  const existingOrder = await db.select({ id: wmsOrders.id }).from(wmsOrders).where(eq(wmsOrders.wmsPoNumber, samplePo));
  if (existingOrder.length === 0) {
    await db.insert(wmsOrders).values({
      wmsPoNumber: samplePo,
      wmsApprovedAt: new Date(),
      customerId: allCustomers.find((c) => c.customerCode === 'CUST-WMS-01')?.id,
      clientName: 'WMS Pusat - Gudang Utama',
      produkId: produkModul?.id,
      itemName: 'Modul Membaca Level 1 (Edisi Revisi)',
      quantityOrdered: 1500,
      unit: 'Buku',
      unitPrice: '18500',
      specifications: {
        material: 'Cover AC 260gsm + Isi HVS 80gsm (64 Hal)',
        size: 'A4 (21 x 29.7 cm)',
        color: 'Cover 4/0 CMYK, Isi 1/1 Black',
        finishing: 'Laminasi Glossy + Jahit Kawat',
      },
      deadline: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
      productionStatus: 'NEW_FROM_WMS',
      billingStatus: 'UNBILLED',
    });
  }

  console.log('Seeding selesai! Data COA, User (bcrypt), Mesin, Bahan, BOM, dan PO WMS siap digunakan.');
}

seed()
  .catch((err) => {
    console.error('Gagal seeding:', err);
    process.exit(1);
  })
  .finally(() => process.exit(0));

