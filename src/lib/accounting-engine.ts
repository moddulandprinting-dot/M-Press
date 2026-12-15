import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { coa, jurnalUmum, inventoryLedger, masterBahan, masterProduk } from '@/db/schema';

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;

export interface JournalLineInput {
  accountCode: string;
  description: string;
  debit?: number;
  credit?: number;
}

type CoaRow = typeof coa.$inferSelect;

type CoaSemanticKey =
  | 'CASH_BANK'
  | 'AR'
  | 'RAW_MATERIAL'
  | 'WIP'
  | 'FINISHED_GOOD'
  | 'AP'
  | 'VAT_OUT'
  | 'VAT_IN'
  | 'PPH23_PREPAID'
  | 'REVENUE'
  | 'COGS'
  | 'INVENTORY_VARIANCE';

const CODE_ALIASES: Record<CoaSemanticKey, string[]> = {
  // Format lama & format baru ber-strip (Modduland COA)
  CASH_BANK: ['1111', '1112', '1-101', '1-102', '1101', '1102'],
  AR: ['1121', '1-201', '1131', '1201'],
  RAW_MATERIAL: ['1141', '1-301', '1301'],
  WIP: ['1142', '1-302', '1302'],
  FINISHED_GOOD: ['1143', '1-303', '1303'],
  AP: ['2111', '2-110', '2101'],
  VAT_OUT: ['2131', '2-120', '2102'],
  VAT_IN: ['1161', '1-401', '1-150', '1151'],
  PPH23_PREPAID: ['1162', '1-402', '1-151', '1152'],
  REVENUE: ['4101', '4-100', '4001'],
  COGS: ['5101', '5-100', '5001'],
  INVENTORY_VARIANCE: ['5205', '5-205', '5201', '5301'],
};

const NAME_HINTS: Record<CoaSemanticKey, RegExp[]> = {
  CASH_BANK: [/kas/i, /bank/i],
  AR: [/piutang( usaha)?/i],
  RAW_MATERIAL: [/persediaan.*(bahan|baku)/i, /bahan baku/i],
  WIP: [/wip/i, /barang.*proses/i, /persediaan.*proses/i],
  FINISHED_GOOD: [/barang jadi/i, /persediaan.*jadi/i],
  AP: [/utang( usaha)?/i, /hutang( usaha)?/i],
  VAT_OUT: [/ppn.*keluar/i, /pajak keluaran/i],
  VAT_IN: [/ppn.*masuk/i, /pajak masukan/i],
  PPH23_PREPAID: [/pph.*23/i, /pph23/i],
  REVENUE: [/pendapatan/i, /penjualan/i],
  COGS: [/harga pokok/i, /hpp/i, /cogs/i],
  INVENTORY_VARIANCE: [/selisih.*(persediaan|stok|so)/i, /beban.*selisih/i],
};

function normCode(code: string) {
  return String(code || '').trim().toLowerCase();
}

function detectSemanticKey(codeHint: string): CoaSemanticKey | null {
  const hint = normCode(codeHint);
  if (!hint) return null;
  for (const [key, codes] of Object.entries(CODE_ALIASES) as [CoaSemanticKey, string[]][]) {
    if (codes.map(normCode).includes(hint)) return key;
  }
  // Also allow passing semantic key name directly
  const upper = String(codeHint || '').trim().toUpperCase() as CoaSemanticKey;
  if ((CODE_ALIASES as any)[upper]) return upper;
  return null;
}

export function resolveCoaAccount(allCoa: CoaRow[], codeHint: string): CoaRow | undefined {
  const hint = String(codeHint || '').trim();
  if (!hint) return undefined;

  // 1) Exact code match
  const exact = allCoa.find((c) => normCode(c.accountCode) === normCode(hint));
  if (exact) return exact;

  // 2) Alias-group match (old/new format)
  const semantic = detectSemanticKey(hint);
  if (semantic) {
    const aliases = CODE_ALIASES[semantic].map(normCode);
    // prefer active, then exact alias order
    for (const alias of aliases) {
      const found = allCoa.find((c) => normCode(c.accountCode) === alias && c.isActive !== false);
      if (found) return found;
    }
    const anyAlias = allCoa.find((c) => aliases.includes(normCode(c.accountCode)));
    if (anyAlias) return anyAlias;

    // 3) Name/category fallback for semantic key
    const hints = NAME_HINTS[semantic] || [];
    const byName = allCoa.find((c) => hints.some((rx) => rx.test(String(c.accountName || ''))));
    if (byName) return byName;

    // category fallback for some keys
    if (semantic === 'REVENUE') {
      const rev = allCoa.find((c) => c.accountType === 'REVENUE' && c.isActive !== false);
      if (rev) return rev;
    }
    if (semantic === 'COGS') {
      const cogs = allCoa.find((c) => c.accountType === 'COGS' && c.isActive !== false);
      if (cogs) return cogs;
    }
  }

  return undefined;
}

export async function postAutoJournal(
  tx: DbTx,
  params: {
    referenceNo: string;
    sourceModule: 'PURCHASE' | 'PRODUCTION' | 'WIP' | 'SALES' | 'CASH' | 'STOCK_OPNAME';
    lines: JournalLineInput[];
    createdBy?: string;
    trxDate?: string;
  },
) {
  const totalDebit = params.lines.reduce((sum, l) => sum + Number(l.debit || 0), 0);
  const totalCredit = params.lines.reduce((sum, l) => sum + Number(l.credit || 0), 0);

  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new Error(`Jurnal tidak balance (${params.referenceNo}): Debit=${totalDebit}, Kredit=${totalCredit}`);
  }

  const allCoa = await tx.select().from(coa);

  const journalNo = `JRN-${Date.now()}-${Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, '0')}`;
  const trxDate = params.trxDate || new Date().toISOString().slice(0, 10);

  const values = params.lines
    .filter((l) => Number(l.debit || 0) > 0 || Number(l.credit || 0) > 0)
    .map((line) => {
      const resolved = resolveCoaAccount(allCoa, line.accountCode);
      if (!resolved) throw new Error(`Kode akun COA tidak ditemukan: ${line.accountCode}`);
      return {
        journalNo,
        trxDate,
        referenceNo: params.referenceNo,
        sourceModule: params.sourceModule,
        coaId: resolved.id,
        description: line.description,
        debit: String(Number(line.debit || 0).toFixed(2)),
        credit: String(Number(line.credit || 0).toFixed(2)),
        createdBy: params.createdBy,
      };
    });

  if (values.length > 0) {
    await tx.insert(jurnalUmum).values(values);
  }
  return journalNo;
}

export async function recordStockMovement(
  tx: DbTx,
  params: {
    itemType: 'RAW_MATERIAL' | 'FINISHED_GOOD';
    bahanId?: string;
    produkId?: string;
    orderId?: string;
    movementType: 'SALDO_AWAL' | 'IN_PURCHASE' | 'OUT_PRODUCTION' | 'IN_FINISHED_GOOD' | 'OUT_DELIVERY' | 'ADJUSTMENT_SO' | 'IN_QUARANTINE' | 'QC_APPROVED_TO_ACTIVE' | 'OUT_QUARANTINE_REJECT' | 'TO_ALLOCATED' | 'OUT_OF_ALLOCATION';
    stockBucket?: 'ACTIVE' | 'QUARANTINE' | 'ALLOCATED';
    referenceNo: string;
    qtyIn?: number;
    qtyOut?: number;
    unitCost: number;
    createdBy?: string;
    allowNegative?: boolean;
  },
) {
  const qtyIn = Number(params.qtyIn || 0);
  const qtyOut = Number(params.qtyOut || 0);
  if (qtyIn < 0 || qtyOut < 0) throw new Error('Qty stok tidak boleh negatif');
  const stockBucket = params.stockBucket || 'ACTIVE';

  let newBalance = 0;

  if (params.itemType === 'RAW_MATERIAL' && params.bahanId) {
    const [item] = await tx.select().from(masterBahan).where(eq(masterBahan.id, params.bahanId));
    if (!item) throw new Error('Bahan baku tidak ditemukan');
    const current = Number(item.currentStock);
    if (!params.allowNegative && qtyOut > 0 && current < qtyOut) {
      throw new Error(
        `Stok tidak cukup untuk ${item.name}. Tersedia: ${current} ${item.unit}, dibutuhkan: ${qtyOut} ${item.unit}`,
      );
    }
    newBalance = current + qtyIn - qtyOut;
    await tx
      .update(masterBahan)
      .set({ currentStock: String(newBalance.toFixed(2)) })
      .where(eq(masterBahan.id, params.bahanId));
  } else if (params.itemType === 'FINISHED_GOOD' && params.produkId) {
    const [item] = await tx.select().from(masterProduk).where(eq(masterProduk.id, params.produkId));
    if (!item) throw new Error('Produk jadi tidak ditemukan');
    const current =
      stockBucket === 'QUARANTINE'
        ? Number(item.quarantineStock || 0)
        : stockBucket === 'ALLOCATED'
          ? Number(item.allocatedStock || 0)
          : Number(item.currentStock || 0);
    if (!params.allowNegative && qtyOut > 0 && current < qtyOut) {
      throw new Error(`Stok barang jadi tidak cukup untuk ${item.name} [${stockBucket}]. Tersedia: ${current}, dibutuhkan: ${qtyOut}`);
    }
    newBalance = current + qtyIn - qtyOut;
    if (stockBucket === 'QUARANTINE') {
      await tx.update(masterProduk).set({ quarantineStock: String(newBalance.toFixed(2)) }).where(eq(masterProduk.id, params.produkId));
    } else if (stockBucket === 'ALLOCATED') {
      await tx.update(masterProduk).set({ allocatedStock: String(newBalance.toFixed(2)) }).where(eq(masterProduk.id, params.produkId));
    } else {
      await tx
        .update(masterProduk)
        .set({ currentStock: String(newBalance.toFixed(2)) })
        .where(eq(masterProduk.id, params.produkId));
    }
  } else {
    throw new Error('Target stok tidak valid (bahanId/produkId wajib sesuai itemType)');
  }

  const movementQty = qtyIn > 0 ? qtyIn : qtyOut;
  const totalValue = movementQty * params.unitCost;

  await tx.insert(inventoryLedger).values({
    itemType: params.itemType,
    bahanId: params.bahanId,
    produkId: params.produkId,
    orderId: params.orderId,
    movementType: params.movementType,
    referenceNo: params.referenceNo,
    qtyIn: String(qtyIn.toFixed(2)),
    qtyOut: String(qtyOut.toFixed(2)),
    balanceQty: String(newBalance.toFixed(2)),
    unitCost: String(params.unitCost.toFixed(2)),
    totalValue: String(totalValue.toFixed(2)),
    stockBucket,
    createdBy: params.createdBy,
  });

  return { newBalance, totalValue };
}
