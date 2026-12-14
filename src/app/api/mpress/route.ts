import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
  users,
  machines,
  coa,
  masterBahan,
  masterProduk,
  masterStandarProduk,
  wmsOrders,
  productionTasks,
  wipValuations,
  inventoryLedger,
  invoices,
  jurnalUmum,
  webhookLogs,
  stockOpnames,
  stockOpnameItems,
  masterCustomer,
  masterSupplier,
  pembelian,
  cashTransactions,
} from '@/db/schema';
import { and, desc, eq } from 'drizzle-orm';
import { postAutoJournal, recordStockMovement } from '@/lib/accounting-engine';
import { canAccess, getSession, hashPassword } from '@/lib/auth';

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}
function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return unauthorized();

    const [
      allUsers,
      allMachines,
      allCoa,
      allBahan,
      allProduk,
      allBom,
      allOrders,
      allTasks,
      allWip,
      allLedger,
      allInvoices,
      allJurnal,
      allLogs,
      allSo,
      allSoItems,
      allCustomers,
      allSuppliers,
      allPurchases,
      allCash,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(machines),
      db.select().from(coa),
      db.select().from(masterBahan),
      db.select().from(masterProduk),
      db.select().from(masterStandarProduk),
      db.select().from(wmsOrders).orderBy(desc(wmsOrders.createdAt)),
      db.select().from(productionTasks).orderBy(desc(productionTasks.startedAt)),
      db.select().from(wipValuations),
      db.select().from(inventoryLedger).orderBy(desc(inventoryLedger.createdAt)).limit(100),
      db.select().from(invoices).orderBy(desc(invoices.issuedAt)),
      db.select().from(jurnalUmum).orderBy(desc(jurnalUmum.createdAt)).limit(100),
      db.select().from(webhookLogs).orderBy(desc(webhookLogs.createdAt)).limit(50),
      db.select().from(stockOpnames).orderBy(desc(stockOpnames.soDate)),
      db.select().from(stockOpnameItems),
      db.select().from(masterCustomer),
      db.select().from(masterSupplier),
      db.select().from(pembelian).orderBy(desc(pembelian.purchaseDate)),
      db.select().from(cashTransactions).orderBy(desc(cashTransactions.trxDate)),
    ]);

    return NextResponse.json({
      session,
      users: allUsers.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.isActive })),
      machines: allMachines,
      coa: allCoa,
      bahan: allBahan,
      produk: allProduk,
      bom: allBom,
      orders: allOrders,
      tasks: allTasks,
      wip: allWip,
      ledger: allLedger,
      invoices: allInvoices,
      jurnal: allJurnal,
      webhookLogs: allLogs,
      stockOpnames: allSo,
      stockOpnameItems: allSoItems,
      customers: allCustomers,
      suppliers: allSuppliers,
      purchases: allPurchases,
      cashTransactions: allCash,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return unauthorized();

    const body = await req.json();
    const { action } = body;
    if (!action || typeof action !== 'string') return badRequest('Action wajib diisi');
    if (!canAccess(session.role, action)) return badRequest('Akses ditolak untuk role ini', 403);

    if (action === 'SIMULATE_WMS_PO') {
      const result = await db.transaction(async (tx) => {
        const rand = Math.floor(1000 + Math.random() * 9000);
        const poNum = `PO-WMS-202612-${rand}`;
        const [prod] = await tx.select().from(masterProduk).limit(1);
        const [order] = await tx.insert(wmsOrders).values({
          wmsPoNumber: poNum,
          wmsApprovedAt: new Date(),
          clientName: body.clientName || 'WMS Cabang Denpasar',
          produkId: prod?.id,
          itemName: body.itemName || 'Modul Expro PU & LKS (Batch Baru)',
          quantityOrdered: Number(body.quantity || 1000),
          unit: 'Buku',
          unitPrice: '19000',
          specifications: { material: 'Cover AC 260gsm + Isi HVS 80gsm', size: 'A4', finishing: 'Laminasi Glossy + Jahit Kawat' },
          deadline: new Date(Date.now() + 3 * 86400000),
          productionStatus: 'NEW_FROM_WMS',
          billingStatus: 'UNBILLED',
        }).returning();
        await tx.insert(webhookLogs).values({ direction: 'INBOUND', wmsPoNumber: poNum, eventType: 'PO_APPROVED', payload: { source: 'Google Sheets WMS (Simulasi)', wms_po_number: poNum, qty: order.quantityOrdered }, status: 'SUCCESS', httpCode: 200 });
        return order;
      });
      return NextResponse.json({ success: true, order: result });
    }

    if (action === 'UPDATE_ORDER_PRE_SPK') {
      const { orderId, deadline, notes, designVerified } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'NEW_FROM_WMS') throw new Error('Order hanya bisa diedit saat status NEW_FROM_WMS');
        const prevSpecs = (order.specifications as any) || {};
        const nextSpecs = { ...prevSpecs, notes: notes ?? prevSpecs.notes, designVerified: typeof designVerified === 'boolean' ? designVerified : !!prevSpecs.designVerified, designVerifiedAt: typeof designVerified === 'boolean' ? (designVerified ? new Date().toISOString() : null) : (prevSpecs.designVerifiedAt || null), designVerifiedBy: typeof designVerified === 'boolean' ? (designVerified ? session.name : prevSpecs.designVerifiedBy || null) : (prevSpecs.designVerifiedBy || null) };
        await tx.update(wmsOrders).set({ deadline: deadline ? new Date(deadline) : order.deadline, specifications: nextSpecs }).where(eq(wmsOrders.id, orderId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'ASSIGN_SPK') {
      const { orderId, machineId, operatorId, taskStage } = body;
      if (!orderId || !machineId || !operatorId) return badRequest('orderId, machineId, operatorId wajib diisi');
      const stage = taskStage || 'PRINTING';
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (!['NEW_FROM_WMS','ASSIGNED','ON_HOLD','IN_PROGRESS','READY_TO_SHIP'].includes(order.productionStatus)) {
          throw new Error('Order tidak bisa dibuatkan SPK pada status saat ini: ' + order.productionStatus);
        }
        const orderTasks = await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        const activeSameStage = orderTasks.find((t) => t.taskStage === stage && !t.completedAt);
        if (activeSameStage) throw new Error('SPK aktif untuk tahap ' + stage + ' sudah ada. Selesaikan/batalkan dulu sebelum buat baru.');
        const [machine] = await tx.select().from(machines).where(eq(machines.id, machineId));
        if (!machine) throw new Error('Mesin tidak ditemukan');
        if (['RUNNING','MAINTENANCE'].includes(machine.status)) throw new Error('Mesin sedang ' + machine.status + '. Pilih mesin lain atau tunggu selesai/idle.');
        const [operator] = await tx.select().from(users).where(eq(users.id, operatorId));
        if (!operator || operator.role !== 'OPERATOR' || !operator.isActive) throw new Error('Operator tidak valid/aktif');
        const spkNumber = 'SPK-' + Date.now().toString().slice(-8);
        await tx.insert(productionTasks).values({ spkNumber, orderId, taskStage: stage, assignedBy: session.id, operatorId, machineId });
        if (['NEW_FROM_WMS'].includes(order.productionStatus)) {
          await tx.update(wmsOrders).set({ productionStatus: 'ASSIGNED' }).where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, 'NEW_FROM_WMS')));
        }
        return { spkNumber };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'REASSIGN_SPK') {
      const { taskId, machineId, operatorId, notes } = body;
      if (!taskId || !machineId || !operatorId) return badRequest('taskId,machineId,operatorId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [task] = await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId));
        if (!task) throw new Error('Task SPK tidak ditemukan');
        if (task.startedAt && !task.completedAt) throw new Error('SPK yang sudah berjalan tidak bisa di-reassign langsung. Hold dulu atau selesaikan.');
        if (task.completedAt) throw new Error('SPK yang sudah selesai tidak bisa di-reassign');
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, task.orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (!['ASSIGNED','ON_HOLD','NEW_FROM_WMS'].includes(order.productionStatus)) throw new Error('Reassign hanya untuk order ASSIGNED/ON_HOLD');
        const [machine] = await tx.select().from(machines).where(eq(machines.id, machineId));
        if (!machine) throw new Error('Mesin tidak ditemukan');
        if (['RUNNING','MAINTENANCE'].includes(machine.status) && machine.id !== task.machineId) throw new Error('Mesin sedang ' + machine.status + '. Pilih mesin lain.');
        const [operator] = await tx.select().from(users).where(eq(users.id, operatorId));
        if (!operator || operator.role !== 'OPERATOR' || !operator.isActive) throw new Error('Operator tidak valid/aktif');
        await tx.update(productionTasks).set({ machineId, operatorId, notes: notes || 'Reassign oleh HOD', issueCategory: null }).where(eq(productionTasks.id, taskId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'CANCEL_SPK') {
      const { taskId, reason } = body;
      if (!taskId) return badRequest('taskId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [task] = await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId));
        if (!task) throw new Error('Task SPK tidak ditemukan');
        if (task.startedAt) throw new Error('SPK yang sudah dimulai tidak bisa dibatalkan. Gunakan hold/selesaikan.');
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, task.orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        await tx.delete(productionTasks).where(eq(productionTasks.id, taskId));
        const remaining = await tx.select().from(productionTasks).where(eq(productionTasks.orderId, task.orderId));
        if (remaining.length === 0) {
          await tx.update(wmsOrders).set({ productionStatus: 'NEW_FROM_WMS' }).where(eq(wmsOrders.id, task.orderId));
        }
        return { ok: true, reason: reason || 'Dibatalkan HOD' };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'START_PRODUCTION') {
      const { taskId, orderId, machineId } = body;
      if (!taskId || !orderId) return badRequest('taskId dan orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [task] = await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId));
        if (!task) throw new Error('Task SPK tidak ditemukan');
        if (task.orderId !== orderId) throw new Error('Task tidak sesuai order');
        if (task.startedAt) throw new Error('Produksi sudah dimulai sebelumnya');
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'ASSIGNED') throw new Error(`Order tidak bisa dimulai. Status saat ini: ${order.productionStatus}`);
        await tx.update(productionTasks).set({ startedAt: new Date() }).where(eq(productionTasks.id, taskId));
        const machineToUse = machineId || task.machineId;
        if (machineToUse) await tx.update(machines).set({ status: 'RUNNING' }).where(eq(machines.id, machineToUse));
        const bomList = order.produkId ? await tx.select().from(masterStandarProduk).where(eq(masterStandarProduk.productId, order.produkId)) : [];
        let totalMaterialCost = 0;
        if (bomList.length > 0) {
          for (const bom of bomList) {
            const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, bom.bahanId));
            if (!bhn) throw new Error('Bahan BOM tidak ditemukan');
            const wasteFactor = 1 + (Number(bom.wasteAllowancePct || 0) / 100);
            const qtyNeeded = Number(bom.qtyPerUnit) * Number(order.quantityOrdered) * wasteFactor;
            const unitCost = Number(bhn.movingAvgCost);
            const { totalValue } = await recordStockMovement(tx, { itemType: 'RAW_MATERIAL', bahanId: bhn.id, orderId: order.id, movementType: 'OUT_PRODUCTION', referenceNo: order.wmsPoNumber, qtyOut: qtyNeeded, unitCost, createdBy: session.id });
            totalMaterialCost += totalValue;
          }
        } else {
          const [firstBahan] = await tx.select().from(masterBahan).limit(1);
          if (!firstBahan) throw new Error('Tidak ada bahan baku tersedia');
          const qtyNeeded = Number(order.quantityOrdered) * 2;
          const unitCost = Number(firstBahan.movingAvgCost);
          const { totalValue } = await recordStockMovement(tx, { itemType: 'RAW_MATERIAL', bahanId: firstBahan.id, orderId: order.id, movementType: 'OUT_PRODUCTION', referenceNo: order.wmsPoNumber, qtyOut: qtyNeeded, unitCost, createdBy: session.id });
          totalMaterialCost += totalValue;
        }
        const batchNumber = `BATCH-${Date.now().toString().slice(-8)}`;
        await tx.insert(wipValuations).values({ orderId: order.id, batchNumber, rawMaterialCost: String(totalMaterialCost.toFixed(2)), totalWipCost: String(totalMaterialCost.toFixed(2)), status: 'WIP_ACTIVE' });
        if (totalMaterialCost > 0) {
          await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule: 'WIP', createdBy: session.id, lines: [
            { accountCode: '1142', description: `Alokasi WIP Produksi ${order.wmsPoNumber}`, debit: totalMaterialCost },
            { accountCode: '1141', description: `Pemakaian Bahan Baku ${order.wmsPoNumber}`, credit: totalMaterialCost },
          ]});
        }
        await tx.update(wmsOrders).set({ productionStatus: 'IN_PROGRESS' }).where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, 'ASSIGNED')));
        return { batchNumber, totalMaterialCost };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'HOLD_PRODUCTION') {
      const { orderId, taskId, reason } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (!['ASSIGNED', 'IN_PROGRESS'].includes(order.productionStatus)) throw new Error(`Status ${order.productionStatus} tidak bisa di-hold`);
        if (taskId) {
          await tx.update(productionTasks).set({ issueCategory: reason || 'Kendala Produksi', notes: reason || 'Ditahan oleh HOD/Operator' }).where(eq(productionTasks.id, taskId));
          const [task] = await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId));
          if (task?.machineId) await tx.update(machines).set({ status: 'IDLE' }).where(eq(machines.id, task.machineId));
        }
        await tx.update(wmsOrders).set({ productionStatus: 'ON_HOLD' }).where(eq(wmsOrders.id, orderId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'RESUME_PRODUCTION') {
      const { orderId, taskId } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'ON_HOLD') throw new Error(`Status ${order.productionStatus} tidak bisa dilanjutkan`);
        const [task] = taskId ? await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId)) : await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        const nextStatus = task?.startedAt ? 'IN_PROGRESS' : 'ASSIGNED';
        if (task?.machineId && nextStatus === 'IN_PROGRESS') await tx.update(machines).set({ status: 'RUNNING' }).where(eq(machines.id, task.machineId));
        if (task) await tx.update(productionTasks).set({ issueCategory: null, notes: 'Dilanjutkan oleh HOD' }).where(eq(productionTasks.id, task.id));
        await tx.update(wmsOrders).set({ productionStatus: nextStatus }).where(eq(wmsOrders.id, orderId));
        return { nextStatus };
      });
      return NextResponse.json({ success: true, ...result });
    }
    if (action === 'FINISH_STAGE_CONTINUE') {
      const { taskId, orderId, actualQty, wasteQty, notes, actualMaterials } = body;
      if (!taskId || !orderId) return badRequest('taskId dan orderId wajib diisi');
      const actual = Number(actualQty); const waste = Number(wasteQty || 0);
      if (!Number.isFinite(actual) || actual <= 0) return badRequest('actualQty harus lebih dari 0');
      if (!Number.isFinite(waste) || waste < 0) return badRequest('wasteQty tidak valid');
      const result = await db.transaction(async (tx) => {
        const [task] = await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId));
        if (!task) throw new Error('Task SPK tidak ditemukan');
        if (task.orderId !== orderId) throw new Error('Task tidak sesuai order');
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (!['IN_PROGRESS','ON_HOLD'].includes(order.productionStatus)) throw new Error('Order tidak bisa diselesaikan tahapnya. Status: ' + order.productionStatus);
        const machineToUse = task.machineId;
        if (machineToUse) await tx.update(machines).set({ status: 'IDLE' }).where(eq(machines.id, machineToUse));

        // material adjustment if actualMaterials provided
        let materialAdjCost = 0;
        if (Array.isArray(actualMaterials) && actualMaterials.length > 0 && order.produkId) {
          const bomList = await tx.select().from(masterStandarProduk).where(eq(masterStandarProduk.productId, order.produkId));
          for (const am of actualMaterials) {
            const bomLine = bomList.find((b:any)=>b.bahanId === am.bahanId);
            if (!bomLine) continue;
            const planned = Number(bomLine.qtyPerUnit) * Number(order.quantityOrdered) * (1 + Number(bomLine.wasteAllowancePct||0)/100);
            const actualUsed = Number(am.actualUsedQty);
            if (!Number.isFinite(actualUsed) || actualUsed < 0) continue;
            const delta = actualUsed - planned;
            if (Math.abs(delta) < 0.0001) continue;
            const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, am.bahanId));
            if (!bhn) continue;
            const unitCost = Number(bhn.movingAvgCost);
            if (delta > 0) {
              const { totalValue } = await recordStockMovement(tx, { itemType:'RAW_MATERIAL', bahanId:bhn.id, orderId:order.id, movementType:'OUT_PRODUCTION', referenceNo: order.wmsPoNumber, qtyOut: delta, unitCost, createdBy: session.id });
              materialAdjCost += totalValue;
            } else {
              const qtyBack = Math.abs(delta);
              const { totalValue } = await recordStockMovement(tx, { itemType:'RAW_MATERIAL', bahanId:bhn.id, orderId:order.id, movementType:'ADJUSTMENT_SO', referenceNo: order.wmsPoNumber, qtyIn: qtyBack, unitCost, createdBy: session.id, allowNegative:false });
              materialAdjCost -= totalValue;
            }
          }
          if (Math.abs(materialAdjCost) > 0.01) {
            const [wip] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
            if (wip) {
              const newTotal = Number(wip.totalWipCost) + materialAdjCost;
              const newRaw = Number(wip.rawMaterialCost) + materialAdjCost;
              await tx.update(wipValuations).set({ totalWipCost: String(newTotal.toFixed(2)), rawMaterialCost: String(newRaw.toFixed(2)) }).where(eq(wipValuations.id, wip.id));
            }
            if (materialAdjCost > 0) {
              await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule:'WIP', createdBy: session.id, lines:[
                { accountCode:'1142', description:'Penyesuaian WIP (pemakaian aktual lebih) ' + order.wmsPoNumber, debit: materialAdjCost },
                { accountCode:'1141', description:'Koreksi bahan baku aktual ' + order.wmsPoNumber, credit: materialAdjCost },
              ]});
            } else {
              const amt = Math.abs(materialAdjCost);
              await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule:'WIP', createdBy: session.id, lines:[
                { accountCode:'1141', description:'Pengembalian sisa bahan ke stok ' + order.wmsPoNumber, debit: amt },
                { accountCode:'1142', description:'Koreksi WIP (sisa bahan) ' + order.wmsPoNumber, credit: amt },
              ]});
            }
          }
        }

        await tx.update(productionTasks).set({ completedAt: new Date(), actualQty: actual, wasteQty: waste, notes: notes || 'Selesai tahap, lanjut tahap berikutnya', materialsConsumed: actualMaterials || [] }).where(eq(productionTasks.id, taskId));
        await tx.update(wmsOrders).set({ productionStatus: 'FINISHING_QC' }).where(eq(wmsOrders.id, orderId));
        return { ok: true, materialAdjCost };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'FINISH_TO_RACK') {
      const { taskId, orderId, machineId, actualQty, wasteQty, rackCode, actualMaterials, notes } = body;
      if (!taskId || !orderId) return badRequest('taskId dan orderId wajib diisi');
      const actual = Number(actualQty);
      const waste = Number(wasteQty || 0);
      if (!Number.isFinite(actual) || actual <= 0) return badRequest('actualQty harus lebih dari 0');
      if (!Number.isFinite(waste) || waste < 0) return badRequest('wasteQty tidak valid');
      const result = await db.transaction(async (tx) => {
        const [task] = await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId));
        if (!task) throw new Error('Task SPK tidak ditemukan');
        if (task.orderId !== orderId) throw new Error('Task tidak sesuai order');
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (!['IN_PROGRESS', 'ON_HOLD', 'FINISHING_QC'].includes(order.productionStatus)) throw new Error('Order tidak bisa diselesaikan. Status saat ini: ' + order.productionStatus);
        const machineToUse = machineId || task.machineId;
        if (machineToUse) await tx.update(machines).set({ status: 'IDLE' }).where(eq(machines.id, machineToUse));

        // material adjustment if actualMaterials provided
        let materialAdjCost = 0;
        if (Array.isArray(actualMaterials) && actualMaterials.length > 0 && order.produkId) {
          const bomList = await tx.select().from(masterStandarProduk).where(eq(masterStandarProduk.productId, order.produkId));
          for (const am of actualMaterials) {
            const bomLine = bomList.find((b:any)=>b.bahanId === am.bahanId);
            if (!bomLine) continue;
            const planned = Number(bomLine.qtyPerUnit) * Number(order.quantityOrdered) * (1 + Number(bomLine.wasteAllowancePct||0)/100);
            const actualUsed = Number(am.actualUsedQty);
            if (!Number.isFinite(actualUsed) || actualUsed < 0) continue;
            const delta = actualUsed - planned;
            if (Math.abs(delta) < 0.0001) continue;
            const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, am.bahanId));
            if (!bhn) continue;
            const unitCost = Number(bhn.movingAvgCost);
            if (delta > 0) {
              const { totalValue } = await recordStockMovement(tx, { itemType:'RAW_MATERIAL', bahanId:bhn.id, orderId:order.id, movementType:'OUT_PRODUCTION', referenceNo: order.wmsPoNumber, qtyOut: delta, unitCost, createdBy: session.id });
              materialAdjCost += totalValue;
            } else {
              const qtyBack = Math.abs(delta);
              await recordStockMovement(tx, { itemType:'RAW_MATERIAL', bahanId:bhn.id, orderId:order.id, movementType:'ADJUSTMENT_SO', referenceNo: order.wmsPoNumber, qtyIn: qtyBack, unitCost, createdBy: session.id, allowNegative:false });
              materialAdjCost -= qtyBack * unitCost;
            }
          }
          if (Math.abs(materialAdjCost) > 0.01) {
            const [wipRow] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
            if (wipRow) {
              const newTotal = Number(wipRow.totalWipCost) + materialAdjCost;
              const newRaw = Number(wipRow.rawMaterialCost) + materialAdjCost;
              await tx.update(wipValuations).set({ totalWipCost: String(newTotal.toFixed(2)), rawMaterialCost: String(newRaw.toFixed(2)) }).where(eq(wipValuations.id, wipRow.id));
            }
            if (materialAdjCost > 0) {
              await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule:'WIP', createdBy: session.id, lines:[
                { accountCode:'1142', description:'Penyesuaian WIP (pemakaian aktual lebih) ' + order.wmsPoNumber, debit: materialAdjCost },
                { accountCode:'1141', description:'Koreksi bahan baku aktual ' + order.wmsPoNumber, credit: materialAdjCost },
              ]});
            } else {
              const amt = Math.abs(materialAdjCost);
              await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule:'WIP', createdBy: session.id, lines:[
                { accountCode:'1141', description:'Pengembalian sisa bahan ke stok ' + order.wmsPoNumber, debit: amt },
                { accountCode:'1142', description:'Koreksi WIP (sisa bahan) ' + order.wmsPoNumber, credit: amt },
              ]});
            }
          }
        }

        await tx.update(productionTasks).set({ completedAt: new Date(), actualQty: actual, wasteQty: waste, notes: notes || ('Disimpan di rak ' + (rackCode || 'FG-RAK-01')), materialsConsumed: actualMaterials || [] }).where(eq(productionTasks.id, taskId));
        const [wip] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
        const totalWip = wip ? Number(wip.totalWipCost) : actual * 5000;
        const unitCogs = totalWip / actual;
        if (wip) await tx.update(wipValuations).set({ unitCogs: String(unitCogs.toFixed(2)), status: 'TRANSFERRED_TO_FG', closedAt: new Date() }).where(eq(wipValuations.id, wip.id));
        if (order.produkId) {
          await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: order.produkId, orderId: order.id, movementType: 'IN_FINISHED_GOOD', referenceNo: order.wmsPoNumber, qtyIn: actual, unitCost: unitCogs, createdBy: session.id });
        }
        await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule: 'PRODUCTION', createdBy: session.id, lines: [
          { accountCode: '1143', description: `Barang Jadi Siap Kirim (${rackCode || 'FG-RAK-01'}) - ${order.wmsPoNumber}`, debit: totalWip },
          { accountCode: '1142', description: `Penyelesaian WIP ${order.wmsPoNumber}`, credit: totalWip },
        ]});
        await tx.update(wmsOrders).set({ storageRackCode: rackCode || 'FG-RAK-01', productionStatus: 'READY_TO_SHIP', billingStatus: 'READY_TO_BILL' }).where(eq(wmsOrders.id, orderId));
        await tx.insert(webhookLogs).values({ direction: 'OUTBOUND', wmsPoNumber: order.wmsPoNumber, eventType: 'ORDER_READY_TO_SHIP', payload: { wms_po_number: order.wmsPoNumber, production_status: 'READY_TO_SHIP', actual_qty: actual, storage_rack_code: rackCode || 'FG-RAK-01' }, status: 'SUCCESS', httpCode: 200 });
        return { totalWip, unitCogs };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'DELIVER_ORDER') {
      const { orderId, sjNumber, recipientName, driverName, deliveryNotes } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'READY_TO_SHIP') throw new Error('Order belum siap kirim. Status: ' + order.productionStatus);
        const sj = sjNumber || ('SJ-MDL-' + Date.now().toString().slice(-8));
        const prevSpecs = (order.specifications as any) || {};
        const deliveryInfo = {
          sjNumber: sj,
          recipientName: recipientName || order.clientName,
          driverName: driverName || '-',
          deliveryNotes: deliveryNotes || '',
          deliveredAt: new Date().toISOString(),
          storageRackCode: order.storageRackCode || null,
        };
        await tx.update(wmsOrders).set({ productionStatus: 'DELIVERED', billingStatus: order.billingStatus === 'UNBILLED' ? 'READY_TO_BILL' : order.billingStatus, specifications: { ...prevSpecs, deliveryInfo } }).where(eq(wmsOrders.id, orderId));
        await tx.insert(webhookLogs).values({ direction: 'OUTBOUND', wmsPoNumber: order.wmsPoNumber, eventType: 'ORDER_DELIVERED', payload: { wms_po_number: order.wmsPoNumber, production_status: 'DELIVERED', storage_rack_code: order.storageRackCode, sj_number: sj, recipient_name: deliveryInfo.recipientName, delivered_at: deliveryInfo.deliveredAt }, status: 'SUCCESS', httpCode: 200 });
        return { ok: true, sjNumber: sj, deliveryInfo };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'CREATE_INVOICE') {
      const { orderId, nsfp, applyPph23 } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (!['READY_TO_SHIP', 'DELIVERED'].includes(order.productionStatus) || order.billingStatus !== 'READY_TO_BILL') {
          throw new Error(`Order belum siap ditagih. Status produksi: ${order.productionStatus}, billing: ${order.billingStatus}`);
        }
        const [existingInvoice] = await tx.select().from(invoices).where(eq(invoices.orderId, orderId));
        if (existingInvoice) throw new Error('Invoice untuk order ini sudah ada (double invoice dicegah)');
        const [task] = await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        const [wip] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
        const qtyBilled = task && task.actualQty > 0 ? task.actualQty : order.quantityOrdered;
        const dpp = qtyBilled * Number(order.unitPrice);
        const ppn = Math.round(dpp * 0.11);
        const pph23 = applyPph23 ? Math.round(dpp * 0.02) : 0;
        const piutangAmount = dpp + ppn - pph23;
        const invNo = `INV-MDL-${Date.now().toString().slice(-8)}`;
        await tx.insert(invoices).values({ orderId: order.id, invoiceNumber: invNo, taxInvoiceNumber: nsfp || '010.000-26.00000001', dppAmount: String(dpp.toFixed(2)), ppnAmount: String(ppn.toFixed(2)), pph23Amount: String(pph23.toFixed(2)), totalAmount: String(piutangAmount.toFixed(2)), dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), issuedBy: session.id });
        const cogsTotal = wip ? Number(wip.totalWipCost) : Math.round(dpp * 0.55);
        const journalLines = [
          { accountCode: '1121', description: `Piutang Usaha ${order.clientName} (${invNo})`, debit: piutangAmount },
          ...(pph23 > 0 ? [{ accountCode: '1162', description: `PPh Pasal 23 Dibayar Dimuka (${invNo})`, debit: pph23 }] : []),
          { accountCode: '4101', description: `Pendapatan Cetak ${order.itemName}`, credit: dpp },
          { accountCode: '2131', description: `PPN Keluaran 11% (${invNo})`, credit: ppn },
          { accountCode: '5101', description: `HPP Produksi ${order.wmsPoNumber}`, debit: cogsTotal },
          { accountCode: '1143', description: `Pengeluaran Barang Jadi ${order.wmsPoNumber}`, credit: cogsTotal },
        ];
        await postAutoJournal(tx, { referenceNo: invNo, sourceModule: 'SALES', createdBy: session.id, lines: journalLines });
        // record OUT_DELIVERY only if not already recorded for this order
        const existingOut = await tx.select({ id: inventoryLedger.id }).from(inventoryLedger).where(and(eq(inventoryLedger.orderId, order.id), eq(inventoryLedger.movementType, 'OUT_DELIVERY')));
        if (order.produkId && existingOut.length === 0) {
          await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: order.produkId, orderId: order.id, movementType: 'OUT_DELIVERY', referenceNo: invNo, qtyOut: qtyBilled, unitCost: qtyBilled > 0 ? cogsTotal / qtyBilled : 0, createdBy: session.id });
        }
        await tx.update(wmsOrders).set({ billingStatus: 'INVOICED', productionStatus: order.productionStatus === 'READY_TO_SHIP' ? 'DELIVERED' : order.productionStatus }).where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.billingStatus, 'READY_TO_BILL')));
        return { invoiceNumber: invNo, dpp, ppn, pph23, totalAmount: piutangAmount };
      });
      return NextResponse.json({ success: true, ...result });
    }
    if (action === 'CREATE_SO_SESSION') {
      const { scope, notes } = body;
      const scopeVal = scope || 'RAW_MATERIAL';
      const result = await db.transaction(async (tx) => {
        const soNo = 'SO-' + Date.now().toString().slice(-8);
        const [so] = await tx.insert(stockOpnames).values({
          soNumber: soNo,
          soDate: new Date().toISOString().slice(0, 10),
          scope: scopeVal,
          status: 'IN_COUNTING',
          createdBy: session.id,
          notes: notes || 'Sesi Stock Opname',
        }).returning();
        const items: any[] = [];
        if (scopeVal === 'RAW_MATERIAL' || scopeVal === 'ALL') {
          const bahanRows = await tx.select().from(masterBahan);
          for (const b of bahanRows) {
            items.push({ soId: so.id, itemType: 'RAW_MATERIAL', bahanId: b.id, rackLocation: b.rackLocation, systemQty: String(Number(b.currentStock).toFixed(2)), physicalQty: String(Number(b.currentStock).toFixed(2)), varianceQty: '0.00', unitCost: String(Number(b.movingAvgCost).toFixed(2)), varianceValue: '0.00', reason: null });
          }
        }
        if (scopeVal === 'FINISHED_GOOD' || scopeVal === 'ALL') {
          const produkRows = await tx.select().from(masterProduk);
          for (const p of produkRows) {
            items.push({ soId: so.id, itemType: 'FINISHED_GOOD', produkId: p.id, rackLocation: null, systemQty: String(Number(p.currentStock).toFixed(2)), physicalQty: String(Number(p.currentStock).toFixed(2)), varianceQty: '0.00', unitCost: String(Number(p.baseSellingPrice || 0).toFixed(2)), varianceValue: '0.00', reason: null });
          }
        }
        if (items.length > 0) await tx.insert(stockOpnameItems).values(items);
        return { ...so, itemCount: items.length };
      });
      return NextResponse.json({ success: true, so: result });
    }

    if (action === 'SUBMIT_STOCK_OPNAME') {
      const { bahanId, produkId, physicalQty, reason, soId, itemId } = body;
      const phys = Number(physicalQty);
      if (!Number.isFinite(phys) || phys < 0) return badRequest('physicalQty tidak valid');
      if (!bahanId && !produkId && !itemId) return badRequest('bahanId/produkId/itemId wajib diisi');
      const result = await db.transaction(async (tx) => {
        // session-based item update
        if (itemId) {
          const [item] = await tx.select().from(stockOpnameItems).where(eq(stockOpnameItems.id, itemId));
          if (!item) throw new Error('Item SO tidak ditemukan');
          const [so] = await tx.select().from(stockOpnames).where(eq(stockOpnames.id, item.soId));
          if (!so) throw new Error('Sesi SO tidak ditemukan');
          if (so.status === 'APPROVED') throw new Error('SO sudah di-approve, tidak bisa diubah');
          const sysQty = Number(item.systemQty);
          const diff = phys - sysQty;
          const unitCost = Number(item.unitCost || 0);
          await tx.update(stockOpnameItems).set({ physicalQty: String(phys.toFixed(2)), varianceQty: String(diff.toFixed(2)), varianceValue: String((Math.abs(diff)*unitCost).toFixed(2)), reason: reason || item.reason }).where(eq(stockOpnameItems.id, itemId));
          if (so.status === 'DRAFT' || so.status === 'IN_COUNTING') await tx.update(stockOpnames).set({ status: 'IN_COUNTING' }).where(eq(stockOpnames.id, so.id));
          return { ok: true, soNumber: so.soNumber, diff };
        }

        // quick opname (legacy/quick mode)
        const isFg = !!produkId;
        let targetName = ''; let sysQty = 0; let unitCost = 0; let rack: string | null = null;
        if (isFg) {
          const [p] = await tx.select().from(masterProduk).where(eq(masterProduk.id, produkId));
          if (!p) throw new Error('Produk tidak ditemukan');
          targetName = p.name; sysQty = Number(p.currentStock); unitCost = Number(p.baseSellingPrice || 0); rack = null;
        } else {
          const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, bahanId));
          if (!bhn) throw new Error('Bahan tidak ditemukan');
          targetName = bhn.name; sysQty = Number(bhn.currentStock); unitCost = Number(bhn.movingAvgCost); rack = bhn.rackLocation;
        }
        const diff = phys - sysQty;
        const varianceVal = Math.abs(diff) * unitCost;
        let soNumber = 'SO-' + Date.now().toString().slice(-8);
        let soRowId = soId as string | undefined;
        if (soRowId) {
          const [existingSo] = await tx.select().from(stockOpnames).where(eq(stockOpnames.id, soRowId));
          if (!existingSo) throw new Error('Sesi SO tidak ditemukan');
          soNumber = existingSo.soNumber;
        } else {
          const [so] = await tx.insert(stockOpnames).values({ soNumber, soDate: new Date().toISOString().slice(0, 10), scope: isFg ? 'FINISHED_GOOD' : 'RAW_MATERIAL', status: 'PENDING_APPROVAL', createdBy: session.id, notes: reason || 'Stock Opname Harian' }).returning();
          soRowId = so.id;
        }
        await tx.insert(stockOpnameItems).values({ soId: soRowId!, itemType: isFg ? 'FINISHED_GOOD' : 'RAW_MATERIAL', bahanId: bahanId || null, produkId: produkId || null, rackLocation: rack, systemQty: String(sysQty.toFixed(2)), physicalQty: String(phys.toFixed(2)), varianceQty: String(diff.toFixed(2)), unitCost: String(unitCost.toFixed(2)), varianceValue: String(varianceVal.toFixed(2)), reason });
        if (!soId) {
          await tx.update(stockOpnames).set({ status: 'APPROVED', approvedBy: session.id }).where(eq(stockOpnames.id, soRowId!));
          if (diff !== 0) {
            if (isFg) {
              await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId, movementType: 'ADJUSTMENT_SO', referenceNo: soNumber, qtyIn: diff > 0 ? diff : 0, qtyOut: diff < 0 ? Math.abs(diff) : 0, unitCost, createdBy: session.id, allowNegative: false });
            } else {
              await recordStockMovement(tx, { itemType: 'RAW_MATERIAL', bahanId, movementType: 'ADJUSTMENT_SO', referenceNo: soNumber, qtyIn: diff > 0 ? diff : 0, qtyOut: diff < 0 ? Math.abs(diff) : 0, unitCost, createdBy: session.id, allowNegative: false });
              await postAutoJournal(tx, { referenceNo: soNumber, sourceModule: 'STOCK_OPNAME', createdBy: session.id, lines: diff < 0 ? [
                { accountCode: '5205', description: 'Selisih Kurang SO ' + targetName, debit: varianceVal },
                { accountCode: '1141', description: 'Penyesuaian Stok ' + targetName, credit: varianceVal },
              ] : [
                { accountCode: '1141', description: 'Penyesuaian Lebih SO ' + targetName, debit: varianceVal },
                { accountCode: '5205', description: 'Koreksi Selisih SO ' + targetName, credit: varianceVal },
              ]});
            }
          }
        } else {
          await tx.update(stockOpnames).set({ status: 'PENDING_APPROVAL' }).where(eq(stockOpnames.id, soRowId!));
        }
        return { soNumber, diff, varianceVal };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'APPROVE_SO') {
      const { soId } = body;
      if (!soId) return badRequest('soId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [so] = await tx.select().from(stockOpnames).where(eq(stockOpnames.id, soId));
        if (!so) throw new Error('SO tidak ditemukan');
        if (so.status === 'APPROVED') throw new Error('SO sudah di-approve');
        const items = await tx.select().from(stockOpnameItems).where(eq(stockOpnameItems.soId, soId));
        if (items.length === 0) throw new Error('Tidak ada item SO untuk di-approve');
        for (const item of items) {
          const diff = Number(item.physicalQty) - Number(item.systemQty);
          const unitCost = Number(item.unitCost || 0);
          const varianceVal = Math.abs(diff) * unitCost;
          // keep variance fields in sync
          await tx.update(stockOpnameItems).set({ varianceQty: String(diff.toFixed(2)), varianceValue: String(varianceVal.toFixed(2)) }).where(eq(stockOpnameItems.id, item.id));
          if (diff === 0) continue;
          if (item.itemType === 'RAW_MATERIAL' && item.bahanId) {
            await recordStockMovement(tx, { itemType: 'RAW_MATERIAL', bahanId: item.bahanId, movementType: 'ADJUSTMENT_SO', referenceNo: so.soNumber, qtyIn: diff > 0 ? diff : 0, qtyOut: diff < 0 ? Math.abs(diff) : 0, unitCost, createdBy: session.id, allowNegative: false });
            const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, item.bahanId));
            await postAutoJournal(tx, { referenceNo: so.soNumber, sourceModule: 'STOCK_OPNAME', createdBy: session.id, lines: diff < 0 ? [
              { accountCode: '5205', description: 'Selisih Kurang SO ' + (bhn?.name || item.bahanId), debit: varianceVal },
              { accountCode: '1141', description: 'Penyesuaian Stok ' + (bhn?.skuCode || ''), credit: varianceVal },
            ] : [
              { accountCode: '1141', description: 'Penyesuaian Lebih SO ' + (bhn?.skuCode || ''), debit: varianceVal },
              { accountCode: '5205', description: 'Koreksi Selisih SO ' + (bhn?.name || ''), credit: varianceVal },
            ]});
          } else if (item.itemType === 'FINISHED_GOOD' && item.produkId) {
            await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: item.produkId, movementType: 'ADJUSTMENT_SO', referenceNo: so.soNumber, qtyIn: diff > 0 ? diff : 0, qtyOut: diff < 0 ? Math.abs(diff) : 0, unitCost, createdBy: session.id, allowNegative: false });
            // Optional FG adjustment journal can be added later; keep stock accurate now.
          }
        }
        await tx.update(stockOpnames).set({ status: 'APPROVED', approvedBy: session.id }).where(eq(stockOpnames.id, soId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'UPDATE_MACHINE_STATUS') {
      const { machineId, status } = body;
      if (!machineId || !status) return badRequest('machineId dan status wajib diisi');
      const allowed = ['IDLE', 'RUNNING', 'MAINTENANCE'];
      if (!allowed.includes(status)) return badRequest('Status mesin tidak valid');
      const result = await db.transaction(async (tx) => {
        await tx.update(machines).set({ status }).where(eq(machines.id, machineId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'PURCHASE_MATERIAL') {
      const { supplierId, bahanId, qty, unitCost, paymentMethod } = body;
      if (!supplierId || !bahanId || !qty || !unitCost) return badRequest('supplierId, bahanId, qty, unitCost wajib diisi');
      const q = Number(qty); const uc = Number(unitCost);
      if (q <= 0 || uc < 0) return badRequest('Qty/unitCost tidak valid');
      const result = await db.transaction(async (tx) => {
        const [supplier] = await tx.select().from(masterSupplier).where(eq(masterSupplier.id, supplierId));
        const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, bahanId));
        if (!supplier || !bhn) throw new Error('Supplier/bahan tidak ditemukan');
        const subtotal = q * uc;
        const ppn = Math.round(subtotal * 0.11);
        const total = subtotal + ppn;
        const purchaseNo = `PO-MAT-${Date.now().toString().slice(-8)}`;
        const [purchase] = await tx.insert(pembelian).values({ purchaseNo, supplierId, purchaseDate: new Date().toISOString().slice(0, 10), paymentMethod: paymentMethod || 'CREDIT', subtotal: String(subtotal.toFixed(2)), ppnAmount: String(ppn.toFixed(2)), totalAmount: String(total.toFixed(2)), status: 'POSTED', createdBy: session.id }).returning();
        await recordStockMovement(tx, { itemType: 'RAW_MATERIAL', bahanId, movementType: 'IN_PURCHASE', referenceNo: purchaseNo, qtyIn: q, unitCost: uc, createdBy: session.id });
        // update moving avg simple
        const oldQty = Number(bhn.currentStock) - q; // after movement currentStock already updated
        const newQty = oldQty + q;
        const newAvg = newQty > 0 ? ((oldQty * Number(bhn.movingAvgCost)) + (q * uc)) / newQty : uc;
        await tx.update(masterBahan).set({ movingAvgCost: String(newAvg.toFixed(2)) }).where(eq(masterBahan.id, bahanId));
        await postAutoJournal(tx, { referenceNo: purchaseNo, sourceModule: 'PURCHASE', createdBy: session.id, lines: [
          { accountCode: '1141', description: `Pembelian bahan ${bhn.name}`, debit: subtotal },
          { accountCode: '1161', description: `PPN Masukan ${purchaseNo}`, debit: ppn },
          { accountCode: paymentMethod === 'CASH' ? '1112' : '2111', description: paymentMethod === 'CASH' ? `Pembayaran tunai ${purchaseNo}` : `Utang usaha ${supplier.name}`, credit: total },
        ]});
        return { purchaseNo, total };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'PAY_INVOICE') {
      const { invoiceId, amount } = body;
      if (!invoiceId || !amount) return badRequest('invoiceId dan amount wajib diisi');
      const amt = Number(amount);
      if (amt <= 0) return badRequest('Amount tidak valid');
      const result = await db.transaction(async (tx) => {
        const [inv] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId));
        if (!inv) throw new Error('Invoice tidak ditemukan');
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, inv.orderId));
        const paid = Number(inv.paidAmount || 0) + amt;
        const total = Number(inv.totalAmount || 0);
        const isFull = paid + 0.01 >= total;
        await tx.update(invoices).set({ paidAmount: String(paid.toFixed(2)), paidAt: isFull ? new Date() : inv.paidAt }).where(eq(invoices.id, invoiceId));
        await tx.update(wmsOrders).set({ billingStatus: isFull ? 'PAID' : 'PARTIAL_PAID' }).where(eq(wmsOrders.id, inv.orderId));
        const trxNo = `CIN-${Date.now().toString().slice(-8)}`;
        const [cashCoa] = await tx.select().from(coa).where(eq(coa.accountCode, '1112'));
        const [arCoa] = await tx.select().from(coa).where(eq(coa.accountCode, '1121'));
        if (cashCoa && arCoa) {
          await tx.insert(cashTransactions).values({ trxNumber: trxNo, trxType: 'IN_RECEIPT', trxDate: new Date().toISOString().slice(0, 10), coaCashId: cashCoa.id, coaContraId: arCoa.id, invoiceId: inv.id, amount: String(amt.toFixed(2)), notes: `Pelunasan ${inv.invoiceNumber}` , createdBy: session.id });
          await postAutoJournal(tx, { referenceNo: trxNo, sourceModule: 'CASH', createdBy: session.id, lines: [
            { accountCode: '1112', description: `Penerimaan piutang ${inv.invoiceNumber}`, debit: amt },
            { accountCode: '1121', description: `Pelunasan piutang ${order?.clientName || ''}`, credit: amt },
          ]});
        }
        return { ok: true, paid, isFull };
      });
      return NextResponse.json({ success: true, ...result });
    }

    // ==================== ADMIN GOD MODE ACTIONS ====================
    const isAdmin = session.role === 'ADMIN';
    const needAdmin = () => { if (!isAdmin) throw new Error('Akses khusus ADMIN'); };

    if (action === 'ADMIN_CREATE_USER') {
      needAdmin();
      const { name, email, password, role, isActive } = body;
      if (!name || !email || !password || !role) return badRequest('name,email,password,role wajib diisi');
      const result = await db.transaction(async (tx) => {
        const exists = await tx.select({id: users.id}).from(users).where(eq(users.email, String(email).toLowerCase()));
        if (exists.length) throw new Error('Email sudah terdaftar');
        const passwordHash = await hashPassword(String(password));
        const [u] = await tx.insert(users).values({ name: String(name), email: String(email).toLowerCase(), passwordHash, role, isActive: isActive ?? true }).returning();
        return { id: u.id, email: u.email };
      });
      return NextResponse.json({ success: true, ...result });
    }
    if (action === 'ADMIN_UPDATE_USER') {
      needAdmin();
      const { userId, name, email, role, isActive } = body;
      if (!userId) return badRequest('userId wajib diisi');
      if (userId === session.id && (role !== 'ADMIN' || isActive === false)) throw new Error('Tidak boleh menurunkan role atau menonaktifkan akun sendiri');
      const result = await db.transaction(async (tx) => {
        const [u] = await tx.select().from(users).where(eq(users.id, userId));
        if (!u) throw new Error('User tidak ditemukan');
        if (u.id === session.id && (role !== 'ADMIN' || isActive === false)) throw new Error('Tidak boleh menurunkan role atau menonaktifkan akun sendiri');
        await tx.update(users).set({ name: name ?? u.name, email: email ? String(email).toLowerCase() : u.email, role: role ?? u.role, isActive: typeof isActive === 'boolean' ? isActive : u.isActive }).where(eq(users.id, userId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }
    if (action === 'ADMIN_RESET_PASSWORD') {
      needAdmin();
      const { userId, newPassword } = body;
      if (!userId || !newPassword) return badRequest('userId dan newPassword wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [u] = await tx.select().from(users).where(eq(users.id, userId));
        if (!u) throw new Error('User tidak ditemukan');
        const passwordHash = await hashPassword(String(newPassword));
        await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }
    if (action === 'ADMIN_DELETE_USER') {
      needAdmin();
      const { userId } = body;
      if (!userId) return badRequest('userId wajib diisi');
      if (userId === session.id) throw new Error('Tidak bisa menghapus akun sendiri');
      const result = await db.transaction(async (tx) => {
        const refs = await Promise.all([
          tx.select({id: productionTasks.id}).from(productionTasks).where(eq(productionTasks.operatorId, userId)).limit(1),
          tx.select({id: productionTasks.id}).from(productionTasks).where(eq(productionTasks.assignedBy, userId)).limit(1),
          tx.select({id: jurnalUmum.id}).from(jurnalUmum).where(eq(jurnalUmum.createdBy, userId)).limit(1),
          tx.select({id: invoices.id}).from(invoices).where(eq(invoices.issuedBy, userId)).limit(1),
          tx.select({id: inventoryLedger.id}).from(inventoryLedger).where(eq(inventoryLedger.createdBy, userId)).limit(1),
          tx.select({id: stockOpnames.id}).from(stockOpnames).where(eq(stockOpnames.createdBy, userId)).limit(1),
          tx.select({id: stockOpnames.id}).from(stockOpnames).where(eq(stockOpnames.approvedBy, userId)).limit(1),
        ]);
        if (refs.some(r => r.length > 0)) throw new Error('User sudah terikat histori transaksi. Gunakan nonaktifkan (isActive=false), bukan hapus.');
        await tx.delete(users).where(eq(users.id, userId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }
    if (action === 'ADMIN_CREATE_BAHAN') {
      needAdmin();
      const { skuCode, name, category, unit, rackLocation, minStockThreshold, movingAvgCost, initialStock } = body;
      if (!skuCode || !name || !category || !unit) return badRequest('skuCode,name,category,unit wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [b] = await tx.insert(masterBahan).values({ skuCode, name, category, unit, rackLocation: rackLocation || null, minStockThreshold: String(Number(minStockThreshold||0)), movingAvgCost: String(Number(movingAvgCost||0)), currentStock: String(Number(initialStock||0)) }).returning();
        const initQty = Number(initialStock||0); const initCost = Number(movingAvgCost||0);
        if (initQty > 0) {
          await tx.insert(inventoryLedger).values({ itemType:'RAW_MATERIAL', bahanId:b.id, movementType:'SALDO_AWAL', referenceNo:"INIT-" + b.skuCode, qtyIn:String(initQty.toFixed(2)), qtyOut:'0.00', balanceQty:String(initQty.toFixed(2)), unitCost:String(initCost.toFixed(2)), totalValue:String((initQty*initCost).toFixed(2)), createdBy: session.id });
        }
        return b;
      });
      return NextResponse.json({ success:true, bahan: result });
    }
    if (action === 'ADMIN_UPDATE_BAHAN') {
      needAdmin();
      const { bahanId, skuCode, name, category, unit, rackLocation, minStockThreshold, movingAvgCost } = body;
      if (!bahanId) return badRequest('bahanId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [b] = await tx.select().from(masterBahan).where(eq(masterBahan.id,bahanId)); if(!b) throw new Error('Bahan tidak ditemukan');
        await tx.update(masterBahan).set({ skuCode: skuCode ?? b.skuCode, name: name ?? b.name, category: category ?? b.category, unit: unit ?? b.unit, rackLocation: rackLocation ?? b.rackLocation, minStockThreshold: minStockThreshold!=null?String(Number(minStockThreshold)):b.minStockThreshold, movingAvgCost: movingAvgCost!=null?String(Number(movingAvgCost)):b.movingAvgCost }).where(eq(masterBahan.id,bahanId));
        return {ok:true};
      });
      return NextResponse.json({ success:true, ...result });
    }
    if (action === 'ADMIN_OVERRIDE_BAHAN_STOCK') {
      needAdmin();
      const { bahanId, newStock, newAvgCost, reason } = body;
      if (!bahanId || newStock==null) return badRequest('bahanId dan newStock wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [b] = await tx.select().from(masterBahan).where(eq(masterBahan.id,bahanId)); if(!b) throw new Error('Bahan tidak ditemukan');
        const old = Number(b.currentStock); const next = Number(newStock); const diff = next - old; const unitCost = Number(newAvgCost ?? b.movingAvgCost);
        await tx.update(masterBahan).set({ currentStock: String(next.toFixed(2)), movingAvgCost: String(unitCost.toFixed(2)) }).where(eq(masterBahan.id,bahanId));
        const ref = 'ADJ-ADMIN-' + Date.now().toString().slice(-8);
        await tx.insert(inventoryLedger).values({ itemType:'RAW_MATERIAL', bahanId:b.id, movementType:'ADJUSTMENT_SO', referenceNo:ref, qtyIn: diff>0?String(diff.toFixed(2)):'0.00', qtyOut: diff<0?String(Math.abs(diff).toFixed(2)):'0.00', balanceQty:String(next.toFixed(2)), unitCost:String(unitCost.toFixed(2)), totalValue:String((Math.abs(diff)*unitCost).toFixed(2)), createdBy: session.id });
        return {ok:true, ref, diff};
      });
      return NextResponse.json({ success:true, ...result });
    }
    if (action === 'ADMIN_DELETE_BAHAN') {
      needAdmin();
      const { bahanId } = body; if(!bahanId) return badRequest('bahanId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const bomRef = await tx.select({id: masterStandarProduk.id}).from(masterStandarProduk).where(eq(masterStandarProduk.bahanId,bahanId)).limit(1);
        const ledgerRef = await tx.select({id: inventoryLedger.id}).from(inventoryLedger).where(eq(inventoryLedger.bahanId,bahanId)).limit(1);
        const soRef = await tx.select({id: stockOpnameItems.id}).from(stockOpnameItems).where(eq(stockOpnameItems.bahanId,bahanId)).limit(1);
        if (bomRef.length||ledgerRef.length||soRef.length) throw new Error('Bahan sudah terpakai (BOM/ledger/SO). Hapus ditolak demi integritas data.');
        await tx.delete(masterBahan).where(eq(masterBahan.id,bahanId));
        return {ok:true};
      });
      return NextResponse.json({ success:true, ...result });
    }
    if (action === 'ADMIN_CREATE_PRODUK') {
      needAdmin();
      const { productCode,name,unit,baseSellingPrice,defaultSpecs,currentStock } = body;
      if(!productCode||!name||!unit) return badRequest('productCode,name,unit wajib diisi');
      const result = await db.transaction(async (tx)=>{ const [p]=await tx.insert(masterProduk).values({ productCode,name,unit,baseSellingPrice:String(Number(baseSellingPrice||0)), defaultSpecs: defaultSpecs||{}, currentStock:String(Number(currentStock||0)) }).returning(); return p; });
      return NextResponse.json({success:true, produk:result});
    }
    if (action === 'ADMIN_UPDATE_PRODUK') {
      needAdmin();
      const { produkId,productCode,name,unit,baseSellingPrice,defaultSpecs,currentStock } = body;
      if(!produkId) return badRequest('produkId wajib diisi');
      const result = await db.transaction(async (tx)=>{ const [p]=await tx.select().from(masterProduk).where(eq(masterProduk.id,produkId)); if(!p) throw new Error('Produk tidak ditemukan');
        await tx.update(masterProduk).set({ productCode:productCode??p.productCode,name:name??p.name,unit:unit??p.unit,baseSellingPrice:baseSellingPrice!=null?String(Number(baseSellingPrice)):p.baseSellingPrice, defaultSpecs: defaultSpecs ?? p.defaultSpecs, currentStock: currentStock!=null?String(Number(currentStock)):p.currentStock }).where(eq(masterProduk.id,produkId)); return {ok:true}; });
      return NextResponse.json({success:true,...result});
    }
    if (action === 'ADMIN_DELETE_PRODUK') {
      needAdmin();
      const { produkId } = body; if(!produkId) return badRequest('produkId wajib diisi');
      const result = await db.transaction(async (tx)=>{
        const refs = await Promise.all([
          tx.select({id:wmsOrders.id}).from(wmsOrders).where(eq(wmsOrders.produkId,produkId)).limit(1),
          tx.select({id:inventoryLedger.id}).from(inventoryLedger).where(eq(inventoryLedger.produkId,produkId)).limit(1),
          tx.select({id:stockOpnameItems.id}).from(stockOpnameItems).where(eq(stockOpnameItems.produkId,produkId)).limit(1),
        ]);
        if (refs.some(r=>r.length>0)) throw new Error('Produk sudah dipakai transaksi/order/ledger. Hapus ditolak.');
        await tx.delete(masterStandarProduk).where(eq(masterStandarProduk.productId,produkId));
        await tx.delete(masterProduk).where(eq(masterProduk.id,produkId));
        return {ok:true};
      });
      return NextResponse.json({success:true,...result});
    }
    if (action === 'ADMIN_UPSERT_BOM') {
      needAdmin();
      const { productId,bahanId,qtyPerUnit,wasteAllowancePct,bomId } = body;
      if(!productId||!bahanId||qtyPerUnit==null) return badRequest('productId,bahanId,qtyPerUnit wajib diisi');
      const result = await db.transaction(async (tx)=>{
        if (bomId) { await tx.update(masterStandarProduk).set({ productId,bahanId,qtyPerUnit:String(Number(qtyPerUnit)), wasteAllowancePct:String(Number(wasteAllowancePct||0)) }).where(eq(masterStandarProduk.id,bomId)); return {ok:true,mode:'update'}; }
        const existing = await tx.select().from(masterStandarProduk).where(and(eq(masterStandarProduk.productId,productId), eq(masterStandarProduk.bahanId,bahanId)));
        if (existing.length) { await tx.update(masterStandarProduk).set({ qtyPerUnit:String(Number(qtyPerUnit)), wasteAllowancePct:String(Number(wasteAllowancePct||0)) }).where(eq(masterStandarProduk.id, existing[0].id)); return {ok:true,mode:'updated'}; }
        await tx.insert(masterStandarProduk).values({ productId,bahanId,qtyPerUnit:String(Number(qtyPerUnit)), wasteAllowancePct:String(Number(wasteAllowancePct||0)) });
        return {ok:true,mode:'insert'};
      });
      return NextResponse.json({success:true,...result});
    }
    if (action === 'ADMIN_DELETE_BOM') {
      needAdmin();
      const { bomId } = body; if(!bomId) return badRequest('bomId wajib diisi');
      await db.transaction(async (tx)=>{ await tx.delete(masterStandarProduk).where(eq(masterStandarProduk.id,bomId)); });
      return NextResponse.json({success:true, ok:true});
    }

    if (action === 'ADMIN_CREATE_MACHINE') {
      needAdmin();
      const { machineCode,name,category,status } = body; if(!machineCode||!name||!category) return badRequest('machineCode,name,category wajib diisi');
      const result = await db.transaction(async (tx)=>{ const [m]=await tx.insert(machines).values({machineCode,name,category,status: status||'IDLE'}).returning(); return m; });
      return NextResponse.json({success:true,machine:result});
    }
    if (action === 'ADMIN_UPDATE_MACHINE') {
      needAdmin();
      const { machineId,machineCode,name,category,status } = body; if(!machineId) return badRequest('machineId wajib diisi');
      await db.transaction(async (tx)=>{ const [m]=await tx.select().from(machines).where(eq(machines.id,machineId)); if(!m) throw new Error('Mesin tidak ditemukan'); await tx.update(machines).set({machineCode:machineCode??m.machineCode,name:name??m.name,category:category??m.category,status:status??m.status}).where(eq(machines.id,machineId)); });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_MACHINE') {
      needAdmin();
      const { machineId } = body; if(!machineId) return badRequest('machineId wajib diisi');
      await db.transaction(async (tx)=>{ const ref=await tx.select({id:productionTasks.id}).from(productionTasks).where(eq(productionTasks.machineId,machineId)).limit(1); if(ref.length) throw new Error('Mesin sudah dipakai task produksi. Hapus ditolak.'); await tx.delete(machines).where(eq(machines.id,machineId)); });
      return NextResponse.json({success:true,ok:true});
    }

    if (action === 'ADMIN_CREATE_CUSTOMER') {
      needAdmin();
      const { customerCode,name,npwp,address,paymentTermsDays,isWmsEntity } = body; if(!customerCode||!name) return badRequest('customerCode,name wajib diisi');
      await db.transaction(async (tx)=>{ await tx.insert(masterCustomer).values({customerCode,name,npwp:npwp||null,address:address||null,paymentTermsDays:Number(paymentTermsDays||30),isWmsEntity: !!isWmsEntity}); });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_UPDATE_CUSTOMER') {
      needAdmin();
      const { customerId,customerCode,name,npwp,address,paymentTermsDays,isWmsEntity } = body; if(!customerId) return badRequest('customerId wajib diisi');
      await db.transaction(async (tx)=>{ const [c]=await tx.select().from(masterCustomer).where(eq(masterCustomer.id,customerId)); if(!c) throw new Error('Customer tidak ditemukan'); await tx.update(masterCustomer).set({customerCode:customerCode??c.customerCode,name:name??c.name,npwp:npwp??c.npwp,address:address??c.address,paymentTermsDays:paymentTermsDays!=null?Number(paymentTermsDays):c.paymentTermsDays,isWmsEntity: typeof isWmsEntity==='boolean'?isWmsEntity:c.isWmsEntity}).where(eq(masterCustomer.id,customerId)); });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_CUSTOMER') {
      needAdmin();
      const { customerId } = body; if(!customerId) return badRequest('customerId wajib diisi');
      await db.transaction(async (tx)=>{ const ref=await tx.select({id:wmsOrders.id}).from(wmsOrders).where(eq(wmsOrders.customerId,customerId)).limit(1); if(ref.length) throw new Error('Customer sudah dipakai order. Hapus ditolak.'); await tx.delete(masterCustomer).where(eq(masterCustomer.id,customerId)); });
      return NextResponse.json({success:true,ok:true});
    }

    if (action === 'ADMIN_CREATE_SUPPLIER') {
      needAdmin();
      const { supplierCode,name,npwp,phone,paymentTermsDays } = body; if(!supplierCode||!name) return badRequest('supplierCode,name wajib diisi');
      await db.transaction(async (tx)=>{ await tx.insert(masterSupplier).values({supplierCode,name,npwp:npwp||null,phone:phone||null,paymentTermsDays:Number(paymentTermsDays||30)}); });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_UPDATE_SUPPLIER') {
      needAdmin();
      const { supplierId,supplierCode,name,npwp,phone,paymentTermsDays } = body; if(!supplierId) return badRequest('supplierId wajib diisi');
      await db.transaction(async (tx)=>{ const [s]=await tx.select().from(masterSupplier).where(eq(masterSupplier.id,supplierId)); if(!s) throw new Error('Supplier tidak ditemukan'); await tx.update(masterSupplier).set({supplierCode:supplierCode??s.supplierCode,name:name??s.name,npwp:npwp??s.npwp,phone:phone??s.phone,paymentTermsDays:paymentTermsDays!=null?Number(paymentTermsDays):s.paymentTermsDays}).where(eq(masterSupplier.id,supplierId)); });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_SUPPLIER') {
      needAdmin();
      const { supplierId } = body; if(!supplierId) return badRequest('supplierId wajib diisi');
      await db.transaction(async (tx)=>{ const ref=await tx.select({id:pembelian.id}).from(pembelian).where(eq(pembelian.supplierId,supplierId)).limit(1); if(ref.length) throw new Error('Supplier sudah dipakai pembelian. Hapus ditolak.'); await tx.delete(masterSupplier).where(eq(masterSupplier.id,supplierId)); });
      return NextResponse.json({success:true,ok:true});
    }

    if (action === 'ADMIN_CREATE_COA') {
      needAdmin();
      const { accountCode,accountName,accountType,normalBalance,isActive } = body; if(!accountCode||!accountName||!accountType||!normalBalance) return badRequest('accountCode,accountName,accountType,normalBalance wajib diisi');
      await db.transaction(async (tx)=>{ await tx.insert(coa).values({accountCode,accountName,accountType,normalBalance,isActive: isActive ?? true}); });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_UPDATE_COA') {
      needAdmin();
      const { coaId,accountCode,accountName,accountType,normalBalance,isActive } = body; if(!coaId) return badRequest('coaId wajib diisi');
      await db.transaction(async (tx)=>{ const [c]=await tx.select().from(coa).where(eq(coa.id,coaId)); if(!c) throw new Error('COA tidak ditemukan'); await tx.update(coa).set({accountCode:accountCode??c.accountCode,accountName:accountName??c.accountName,accountType:accountType??c.accountType,normalBalance:normalBalance??c.normalBalance,isActive: typeof isActive==='boolean'?isActive:c.isActive}).where(eq(coa.id,coaId)); });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_COA') {
      needAdmin();
      const { coaId } = body; if(!coaId) return badRequest('coaId wajib diisi');
      await db.transaction(async (tx)=>{ const refs=await Promise.all([tx.select({id:jurnalUmum.id}).from(jurnalUmum).where(eq(jurnalUmum.coaId,coaId)).limit(1), tx.select({id:cashTransactions.id}).from(cashTransactions).where(eq(cashTransactions.coaCashId,coaId)).limit(1), tx.select({id:cashTransactions.id}).from(cashTransactions).where(eq(cashTransactions.coaContraId,coaId)).limit(1)]); if(refs.some(r=>r.length>0)) throw new Error('COA sudah dipakai jurnal/kas. Hapus ditolak, gunakan nonaktifkan (isActive=false).'); await tx.delete(coa).where(eq(coa.id,coaId)); });
      return NextResponse.json({success:true,ok:true});
    }    if (action === 'ADMIN_DELETE_JOURNAL') {
      needAdmin();
      const { journalId, journalNo } = body;
      if(!journalId && !journalNo) return badRequest('journalId atau journalNo wajib diisi');
      await db.transaction(async (tx)=>{
        if (journalId) await tx.delete(jurnalUmum).where(eq(jurnalUmum.id,journalId));
        else await tx.delete(jurnalUmum).where(eq(jurnalUmum.journalNo,journalNo));
      });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_INVOICE') {
      needAdmin();
      const { invoiceId } = body; if(!invoiceId) return badRequest('invoiceId wajib diisi');
      await db.transaction(async (tx)=>{
        const [inv] = await tx.select().from(invoices).where(eq(invoices.id,invoiceId)); if(!inv) throw new Error('Invoice tidak ditemukan');
        // reverse OUT_DELIVERY ledger for this invoice ref (best-effort)
        const ledgers = await tx.select().from(inventoryLedger).where(eq(inventoryLedger.referenceNo, inv.invoiceNumber));
        for (const l of ledgers) {
          if (l.movementType === 'OUT_DELIVERY' && l.produkId) {
            const [p] = await tx.select().from(masterProduk).where(eq(masterProduk.id,l.produkId));
            if (p) {
              const restored = Number(p.currentStock) + Number(l.qtyOut||0);
              await tx.update(masterProduk).set({ currentStock: String(restored.toFixed(2)) }).where(eq(masterProduk.id,p.id));
            }
          }
        }
        await tx.delete(inventoryLedger).where(eq(inventoryLedger.referenceNo, inv.invoiceNumber));
        await tx.delete(jurnalUmum).where(eq(jurnalUmum.referenceNo, inv.invoiceNumber));
        await tx.delete(cashTransactions).where(eq(cashTransactions.invoiceId, invoiceId));
        await tx.delete(invoices).where(eq(invoices.id,invoiceId));
        await tx.update(wmsOrders).set({ billingStatus:'READY_TO_BILL' }).where(eq(wmsOrders.id, inv.orderId));
      });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_PURCHASE') {
      needAdmin();
      const { pembelianId } = body; if(!pembelianId) return badRequest('pembelianId wajib diisi');
      await db.transaction(async (tx)=>{
        const [p] = await tx.select().from(pembelian).where(eq(pembelian.id,pembelianId)); if(!p) throw new Error('Pembelian tidak ditemukan');
        const ledgers = await tx.select().from(inventoryLedger).where(eq(inventoryLedger.referenceNo,p.purchaseNo));
        for (const l of ledgers) {
          if (l.movementType==='IN_PURCHASE' && l.bahanId) {
            const [b] = await tx.select().from(masterBahan).where(eq(masterBahan.id,l.bahanId));
            if (b) {
              const newStock = Number(b.currentStock) - Number(l.qtyIn||0);
              await tx.update(masterBahan).set({ currentStock: String(newStock.toFixed(2)) }).where(eq(masterBahan.id,b.id));
            }
          }
        }
        await tx.delete(inventoryLedger).where(eq(inventoryLedger.referenceNo,p.purchaseNo));
        await tx.delete(jurnalUmum).where(eq(jurnalUmum.referenceNo,p.purchaseNo));
        await tx.delete(cashTransactions).where(eq(cashTransactions.pembelianId,pembelianId));
        await tx.delete(pembelian).where(eq(pembelian.id,pembelianId));
      });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_ORDER') {
      needAdmin();
      const { orderId } = body; if(!orderId) return badRequest('orderId wajib diisi');
      await db.transaction(async (tx)=>{
        const [o] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id,orderId)); if(!o) throw new Error('Order tidak ditemukan');
        const invs = await tx.select().from(invoices).where(eq(invoices.orderId,orderId));
        for (const inv of invs) {
          await tx.delete(cashTransactions).where(eq(cashTransactions.invoiceId,inv.id));
          await tx.delete(jurnalUmum).where(eq(jurnalUmum.referenceNo,inv.invoiceNumber));
          await tx.delete(inventoryLedger).where(eq(inventoryLedger.referenceNo,inv.invoiceNumber));
        }
        await tx.delete(invoices).where(eq(invoices.orderId,orderId));
        await tx.delete(jurnalUmum).where(eq(jurnalUmum.referenceNo,o.wmsPoNumber));
        await tx.delete(inventoryLedger).where(eq(inventoryLedger.orderId,orderId));
        await tx.delete(wipValuations).where(eq(wipValuations.orderId,orderId));
        await tx.delete(productionTasks).where(eq(productionTasks.orderId,orderId));
        await tx.delete(wmsOrders).where(eq(wmsOrders.id,orderId));
      });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_SO') {
      needAdmin();
      const { soId } = body; if(!soId) return badRequest('soId wajib diisi');
      await db.transaction(async (tx)=>{
        const [so] = await tx.select().from(stockOpnames).where(eq(stockOpnames.id,soId)); if(!so) throw new Error('SO tidak ditemukan');
        // best-effort: delete journals/ledger by soNumber (does not auto-reverse stock)
        await tx.delete(jurnalUmum).where(eq(jurnalUmum.referenceNo,so.soNumber));
        await tx.delete(inventoryLedger).where(eq(inventoryLedger.referenceNo,so.soNumber));
        await tx.delete(stockOpnameItems).where(eq(stockOpnameItems.soId,soId));
        await tx.delete(stockOpnames).where(eq(stockOpnames.id,soId));
      });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_DELETE_WEBHOOK_LOGS') {
      needAdmin();
      const { olderThanDays } = body;
      await db.transaction(async (tx)=>{
        if (olderThanDays) {
          const cutoff = new Date(Date.now() - Number(olderThanDays)*86400000);
          // delete older logs via raw-ish approach: fetch ids then delete
          const all = await tx.select().from(webhookLogs);
          const ids = all.filter((l:any)=> new Date(l.createdAt) < cutoff).map((l:any)=>l.id);
          for (const id of ids) await tx.delete(webhookLogs).where(eq(webhookLogs.id,id));
        } else {
          await tx.delete(webhookLogs);
        }
      });
      return NextResponse.json({success:true,ok:true});
    }    return badRequest('Unknown action');
  } catch (error: any) {
    const msg = error?.message || 'Terjadi kesalahan';
    const status = msg === 'UNAUTHORIZED' ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}








