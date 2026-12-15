import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { coa, jurnalUmum, inventoryLedger, masterBahan, masterProduk } from '@/db/schema';

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;

export interface JournalLineInput {
  accountCode: string;
  description: string;
  debit?: number;
  credit?: number;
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
  const coaMap = new Map(allCoa.map((c) => [c.accountCode, c.id]));

  const journalNo = `JRN-${Date.now()}-${Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, '0')}`;
  const trxDate = params.trxDate || new Date().toISOString().slice(0, 10);

  const values = params.lines
    .filter((l) => Number(l.debit || 0) > 0 || Number(l.credit || 0) > 0)
    .map((line) => {
      const coaId = coaMap.get(line.accountCode);
      if (!coaId) throw new Error(`Kode akun COA tidak ditemukan: ${line.accountCode}`);
      return {
        journalNo,
        trxDate,
        referenceNo: params.referenceNo,
        sourceModule: params.sourceModule,
        coaId,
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
