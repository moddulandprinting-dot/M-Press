import { db } from '@/db';
import { coa, jurnalUmum, inventoryLedger, masterBahan, masterProduk } from '@/db/schema';
import { eq, sql } from 'drizzle-orm';

export interface JournalLineInput {
  accountCode: string;
  description: string;
  debit?: number;
  credit?: number;
}

export async function postAutoJournal(params: {
  referenceNo: string;
  sourceModule: 'PURCHASE' | 'PRODUCTION' | 'WIP' | 'SALES' | 'CASH' | 'STOCK_OPNAME';
  lines: JournalLineInput[];
  createdBy?: string;
}) {
  const totalDebit = params.lines.reduce((sum, l) => sum + Number(l.debit || 0), 0);
  const totalCredit = params.lines.reduce((sum, l) => sum + Number(l.credit || 0), 0);

  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new Error(`Jurnal tidak balance (${params.referenceNo}): Debit=${totalDebit}, Kredit=${totalCredit}`);
  }

  const allCoa = await db.select().from(coa);
  const coaMap = new Map(allCoa.map((c) => [c.accountCode, c.id]));

  const journalNo = `JRN-${Date.now()}`;
  const today = new Date().toISOString().slice(0, 10);

  const values = params.lines
    .filter((l) => Number(l.debit || 0) > 0 || Number(l.credit || 0) > 0)
    .map((line) => {
      const coaId = coaMap.get(line.accountCode);
      if (!coaId) throw new Error(`Kode akun COA tidak ditemukan: ${line.accountCode}`);
      return {
        journalNo,
        trxDate: today,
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
    await db.insert(jurnalUmum).values(values);
  }
  return journalNo;
}

export async function recordStockMovement(params: {
  itemType: 'RAW_MATERIAL' | 'FINISHED_GOOD';
  bahanId?: string;
  produkId?: string;
  orderId?: string;
  movementType: 'IN_PURCHASE' | 'OUT_PRODUCTION' | 'IN_FINISHED_GOOD' | 'OUT_DELIVERY' | 'ADJUSTMENT_SO';
  referenceNo: string;
  qtyIn?: number;
  qtyOut?: number;
  unitCost: number;
  createdBy?: string;
}) {
  const qtyIn = Number(params.qtyIn || 0);
  const qtyOut = Number(params.qtyOut || 0);
  let newBalance = 0;

  if (params.itemType === 'RAW_MATERIAL' && params.bahanId) {
    const [item] = await db.select().from(masterBahan).where(eq(masterBahan.id, params.bahanId));
    if (item) {
      newBalance = Number(item.currentStock) + qtyIn - qtyOut;
      await db
        .update(masterBahan)
        .set({ currentStock: String(newBalance.toFixed(2)) })
        .where(eq(masterBahan.id, params.bahanId));
    }
  } else if (params.itemType === 'FINISHED_GOOD' && params.produkId) {
    const [item] = await db.select().from(masterProduk).where(eq(masterProduk.id, params.produkId));
    if (item) {
      newBalance = Number(item.currentStock) + qtyIn - qtyOut;
      await db
        .update(masterProduk)
        .set({ currentStock: String(newBalance.toFixed(2)) })
        .where(eq(masterProduk.id, params.produkId));
    }
  }

  const totalValue = Math.abs(qtyIn - qtyOut) * params.unitCost;

  await db.insert(inventoryLedger).values({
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
    createdBy: params.createdBy,
  });

  return { newBalance, totalValue };
}
