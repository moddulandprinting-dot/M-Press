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
import { postAutoJournal, recordStockMovement, resolveCoaAccount } from '@/lib/accounting-engine';
import { canAccess, getSession, hashPassword } from '@/lib/auth';

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}
function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function assertOperatorOwnsTask(session: { id: string; role: string }, task: { operatorId?: string | null } | null | undefined) {
  if (session.role === 'OPERATOR' && task?.operatorId !== session.id) {
    throw new Error('Akses ditolak: SPK ini bukan tugas Anda');
  }
}

async function assertActiveSessionUser(sessionId: string) {
  const [dbUser] = await db.select({ id: users.id, isActive: users.isActive }).from(users).where(eq(users.id, sessionId));
  if (!dbUser || !dbUser.isActive) {
    throw new Error('UNAUTHORIZED');
  }
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return unauthorized();
    await assertActiveSessionUser(session.id);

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
    await assertActiveSessionUser(session.id);

    const body = await req.json();
    const { action } = body;
    if (!action || typeof action !== 'string') return badRequest('Action wajib diisi');
    const isImportEarlyAllowed = action === 'ADMIN_IMPORT_DATA' && ['ADMIN', 'HOD', 'STAFF_ADMIN', 'FAT'].includes(session.role);
    if (!canAccess(session.role, action) && !isImportEarlyAllowed) return badRequest('Akses ditolak untuk role ini', 403);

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

    if (action === 'CREATE_INTERNAL_STOCK_ORDER') {
      const { produkId, quantityOrdered, deadline, notes } = body;
      if (!produkId) return badRequest('produkId wajib diisi');
      const qty = Number(quantityOrdered);
      if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0) return badRequest('quantityOrdered harus bilangan bulat > 0');
      const result = await db.transaction(async (tx) => {
        const [prod] = await tx.select().from(masterProduk).where(eq(masterProduk.id, produkId));
        if (!prod) throw new Error('Produk tidak ditemukan');
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        let poNum = '';
        let exists = true;
        for (let attempt = 0; attempt < 20 && exists; attempt++) {
          poNum = `SPK-STOK-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;
          const [dup] = await tx.select({ id: wmsOrders.id }).from(wmsOrders).where(eq(wmsOrders.wmsPoNumber, poNum));
          exists = !!dup;
        }
        if (exists) throw new Error('Gagal membuat nomor SPK stok yang unik');
        const [order] = await tx.insert(wmsOrders).values({
          wmsPoNumber: poNum,
          clientName: 'STOK INTERNAL MODULLAND',
          produkId: prod.id,
          itemName: prod.name,
          quantityOrdered: qty,
          unit: prod.unit,
          unitPrice: '0',
          specifications: { source: 'INTERNAL_STOCK', notes: notes || '' },
          deadline: deadline ? new Date(deadline) : null,
          productionStatus: 'NEW_FROM_WMS',
          billingStatus: 'UNBILLED',
          orderType: 'INTERNAL_STOCK',
        }).returning();
        return order;
      });
      return NextResponse.json({ success: true, order: result });
    }

    if (action === 'CREATE_CUSTOMER_ORDER') {
      const { clientName, customerId, produkId, quantityOrdered, unitPrice, deadline, notes, wmsPoNumber, itemName, unit, specifications } = body;
      if (!produkId) return badRequest('produkId wajib diisi untuk pesanan manual');
      if (!clientName && !customerId) return badRequest('clientName atau customerId wajib diisi');
      const qty = Number(quantityOrdered);
      if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0) return badRequest('quantityOrdered harus bilangan bulat > 0');
      if (unitPrice != null && (!Number.isFinite(Number(unitPrice)) || Number(unitPrice) < 0)) return badRequest('unitPrice tidak valid');
      const result = await db.transaction(async (tx) => {
        const [prod] = await tx.select().from(masterProduk).where(eq(masterProduk.id, produkId));
        if (!prod) throw new Error('Produk tidak ditemukan');
        let resolvedClientName = clientName ? String(clientName) : '';
        if (customerId) {
          const [cust] = await tx.select().from(masterCustomer).where(eq(masterCustomer.id, customerId));
          if (!cust) throw new Error('Customer tidak ditemukan');
          if (!resolvedClientName) resolvedClientName = cust.name;
        }
        const poNum = wmsPoNumber ? String(wmsPoNumber) : `PO-MANUAL-${Date.now().toString().slice(-8)}`;
        const [dup] = await tx.select({ id: wmsOrders.id }).from(wmsOrders).where(eq(wmsOrders.wmsPoNumber, poNum));
        if (dup) throw new Error('Nomor PO ' + poNum + ' sudah digunakan');
        const specs = specifications && typeof specifications === 'object' && !Array.isArray(specifications) ? specifications : {};
        const [order] = await tx.insert(wmsOrders).values({
          wmsPoNumber: poNum,
          customerId: customerId || null,
          clientName: resolvedClientName,
          produkId: prod.id,
          itemName: itemName || prod.name,
          quantityOrdered: qty,
          unit: unit || prod.unit,
          unitPrice: String(Number(unitPrice ?? prod.baseSellingPrice ?? 0)),
          specifications: { ...specs, source: 'MANUAL', notes: notes || '' },
          deadline: deadline ? new Date(deadline) : null,
          productionStatus: 'NEW_FROM_WMS',
          billingStatus: 'UNBILLED',
          orderType: 'CUSTOMER_ORDER',
        }).returning();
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
        if (!['NEW_FROM_WMS','ASSIGNED','ON_HOLD','IN_PROGRESS','READY_TO_SHIP','FINISHING_QC'].includes(order.productionStatus)) {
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
        if (['NEW_FROM_WMS', 'FINISHING_QC'].includes(order.productionStatus)) {
          await tx.update(wmsOrders).set({ productionStatus: 'ASSIGNED' }).where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, order.productionStatus)));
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
        assertOperatorOwnsTask(session, task);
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
      if (session.role === 'OPERATOR' && !taskId) return badRequest('taskId wajib diisi untuk operator');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (!['ASSIGNED', 'IN_PROGRESS'].includes(order.productionStatus)) throw new Error(`Status ${order.productionStatus} tidak bisa di-hold`);
        if (taskId) {
          const [taskToHold] = await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId));
          if (!taskToHold) throw new Error('Task SPK tidak ditemukan');
          if (taskToHold.orderId !== orderId) throw new Error('Task tidak sesuai order');
          assertOperatorOwnsTask(session, taskToHold);
          await tx.update(productionTasks).set({ issueCategory: reason || 'Kendala Produksi', notes: reason || 'Ditahan oleh HOD/Operator' }).where(eq(productionTasks.id, taskId));
          if (taskToHold.machineId) await tx.update(machines).set({ status: 'IDLE' }).where(eq(machines.id, taskToHold.machineId));
        }
        await tx.update(wmsOrders).set({ productionStatus: 'ON_HOLD' }).where(eq(wmsOrders.id, orderId));
        return { ok: true };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'RESUME_PRODUCTION') {
      const { orderId, taskId } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      if (session.role === 'OPERATOR' && !taskId) return badRequest('taskId wajib diisi untuk operator');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'ON_HOLD') throw new Error(`Status ${order.productionStatus} tidak bisa dilanjutkan`);
        const [task] = taskId ? await tx.select().from(productionTasks).where(eq(productionTasks.id, taskId)) : await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        if (!task) throw new Error('Task SPK tidak ditemukan');
        if (task.orderId !== orderId) throw new Error('Task tidak sesuai order');
        assertOperatorOwnsTask(session, task);
        const nextStatus = task.startedAt ? 'IN_PROGRESS' : 'ASSIGNED';
        if (task.machineId && nextStatus === 'IN_PROGRESS') await tx.update(machines).set({ status: 'RUNNING' }).where(eq(machines.id, task.machineId));
        await tx.update(productionTasks).set({ issueCategory: null, notes: 'Dilanjutkan oleh HOD' }).where(eq(productionTasks.id, task.id));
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
        assertOperatorOwnsTask(session, task);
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
        assertOperatorOwnsTask(session, task);
        if (!task.startedAt) throw new Error('Task belum dimulai, tidak bisa diselesaikan ke karantina QC');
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

        await tx.update(productionTasks).set({ completedAt: new Date(), actualQty: actual, wasteQty: waste, notes: notes || ('Disimpan di rak karantina ' + (rackCode || 'QC-RAK-01')), materialsConsumed: actualMaterials || [] }).where(eq(productionTasks.id, taskId));
        const [wip] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
        const totalWip = wip ? Number(wip.totalWipCost) : actual * 5000;
        const unitCogs = actual > 0 ? totalWip / actual : 0;
        const quarantineRack = rackCode || 'QC-RAK-01';
        // Nilai tetap di WIP (1142) sampai lolos QC: simpan estimasi unitCogs saja, jangan tutup WIP / jangan jurnal 1143 di sini.
        if (wip) await tx.update(wipValuations).set({ unitCogs: String(unitCogs.toFixed(2)) }).where(eq(wipValuations.id, wip.id));
        if (order.produkId) {
          await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: order.produkId, orderId: order.id, movementType: 'IN_QUARANTINE', stockBucket: 'QUARANTINE', referenceNo: order.wmsPoNumber, qtyIn: actual, unitCost: unitCogs, createdBy: session.id });
        }
        await tx.update(wmsOrders).set({ storageRackCode: quarantineRack, productionStatus: 'AWAITING_QC' }).where(eq(wmsOrders.id, orderId));
        await tx.insert(webhookLogs).values({ direction: 'OUTBOUND', wmsPoNumber: order.wmsPoNumber, eventType: 'ORDER_AWAITING_QC', payload: { wms_po_number: order.wmsPoNumber, production_status: 'AWAITING_QC', actual_qty: actual, storage_rack_code: quarantineRack }, status: 'SUCCESS', httpCode: 200 });
        return { totalWip, unitCogs, quarantineQty: actual };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'APPROVE_QC') {
      const { orderId, qtyPassed, qtyRejected } = body;
      const qcNotes = body.qcNotes ?? body.notes ?? '';
      if (!orderId) return badRequest('orderId wajib diisi');
      const passed = Number(qtyPassed);
      const rejected = Number(qtyRejected || 0);
      if (!Number.isFinite(passed) || passed < 0) return badRequest('qtyPassed tidak valid');
      if (!Number.isFinite(rejected) || rejected < 0) return badRequest('qtyRejected tidak valid');
      if (passed <= 0) return badRequest('qtyPassed harus > 0. Gunakan REJECT_QC untuk menolak seluruh batch.');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'AWAITING_QC') throw new Error('Order tidak sedang menunggu approval QC. Status: ' + order.productionStatus);
        if (!order.produkId) throw new Error('Order belum terpetakan ke produk, approval QC tidak dapat dilakukan');
        const [prod] = await tx.select().from(masterProduk).where(eq(masterProduk.id, order.produkId));
        if (!prod) throw new Error('Produk tidak ditemukan');
        const [wip] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
        const orderTasks = await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        const completedTask = orderTasks.filter((t:any) => t.completedAt && Number(t.actualQty || 0) > 0).sort((a:any,b:any) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())[0];
        const batchActual = completedTask ? Number(completedTask.actualQty) : Number(order.quantityOrdered);
        const ledgerRows = await tx.select().from(inventoryLedger).where(eq(inventoryLedger.orderId, orderId));
        const alreadyDisposed = ledgerRows.filter((l:any) => ['QC_APPROVED_TO_ACTIVE', 'OUT_QUARANTINE_REJECT'].includes(l.movementType)).reduce((sum:number,l:any) => sum + Number(l.qtyOut || 0), 0);
        const remainingBatch = Math.max(0, batchActual - alreadyDisposed);
        const quarantine = Number(prod.quarantineStock || 0);
        const totalDisposition = passed + rejected;
        if (totalDisposition > quarantine + 0.000001) throw new Error(`Qty QC (${totalDisposition}) melebihi stok karantina (${quarantine})`);
        if (totalDisposition > remainingBatch + 0.000001) throw new Error(`Qty QC (${totalDisposition}) melebihi sisa hasil batch (${remainingBatch})`);
        const totalWip = wip ? Number(wip.totalWipCost || 0) : 0;
        let unitCogsBatch = wip && Number(wip.unitCogs || 0) > 0 ? Number(wip.unitCogs) : (batchActual > 0 && totalWip > 0 ? totalWip / batchActual : 0);
        if (!unitCogsBatch || unitCogsBatch <= 0) unitCogsBatch = Number(prod.standardCost || 0);
        const oldActive = Number(prod.currentStock || 0);
        const oldAvg = Number(prod.avgCost || 0);
        const newAvgCost = passed > 0 ? ((oldActive * oldAvg) + (passed * unitCogsBatch)) / (oldActive + passed) : oldAvg;
        const passedValue = passed * unitCogsBatch;
        const rejectedValue = rejected * unitCogsBatch;
        if (passed > 0) {
          await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: prod.id, orderId: order.id, movementType: 'QC_APPROVED_TO_ACTIVE', stockBucket: 'QUARANTINE', referenceNo: order.wmsPoNumber, qtyOut: passed, unitCost: unitCogsBatch, createdBy: session.id });
          await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: prod.id, orderId: order.id, movementType: 'IN_FINISHED_GOOD', stockBucket: 'ACTIVE', referenceNo: order.wmsPoNumber, qtyIn: passed, unitCost: unitCogsBatch, createdBy: session.id });
        }
        if (rejected > 0) {
          await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: prod.id, orderId: order.id, movementType: 'OUT_QUARANTINE_REJECT', stockBucket: 'QUARANTINE', referenceNo: order.wmsPoNumber, qtyOut: rejected, unitCost: unitCogsBatch, createdBy: session.id });
        }
        if (passed > 0) {
          await tx.update(masterProduk).set({ avgCost: String(newAvgCost.toFixed(2)) }).where(eq(masterProduk.id, prod.id));
        }
        if (passedValue > 0) {
          await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule: 'PRODUCTION', createdBy: session.id, lines: [
            { accountCode: '1143', description: `Barang Jadi Lolos QC (${order.storageRackCode || 'FG-RAK-01'}) - ${order.wmsPoNumber}`, debit: passedValue },
            { accountCode: '1142', description: `Penyelesaian WIP QC ${order.wmsPoNumber}`, credit: passedValue },
          ]});
        }
        if (rejectedValue > 0) {
          await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule: 'PRODUCTION', createdBy: session.id, lines: [
            { accountCode: '5205', description: `Beban Reject QC ${order.wmsPoNumber}`, debit: rejectedValue },
            { accountCode: '1142', description: `Pengeluaran Reject QC dari WIP ${order.wmsPoNumber}`, credit: rejectedValue },
          ]});
        }
        const disposedAfter = alreadyDisposed + totalDisposition;
        const isFull = disposedAfter >= batchActual - 0.000001;
        const prevSpecs = (order.specifications as any) || {};
        const qcApproval = { qtyPassed: passed, qtyRejected: rejected, qcNotes: qcNotes || '', approvedBy: session.id, approvedAt: new Date().toISOString(), partial: !isFull };
        const nextProductionStatus = !isFull ? 'AWAITING_QC' : (order.orderType === 'INTERNAL_STOCK' ? 'STOCKED' : 'READY_TO_SHIP');
        if (wip) {
          if (isFull) await tx.update(wipValuations).set({ unitCogs: String(unitCogsBatch.toFixed(2)), status: 'TRANSFERRED_TO_FG', closedAt: new Date() }).where(eq(wipValuations.id, wip.id));
          else await tx.update(wipValuations).set({ unitCogs: String(unitCogsBatch.toFixed(2)) }).where(eq(wipValuations.id, wip.id));
        }
        if (isFull && order.orderType !== 'INTERNAL_STOCK') {
          await tx.update(wmsOrders).set({ productionStatus: 'READY_TO_SHIP', billingStatus: 'READY_TO_BILL', specifications: { ...prevSpecs, qcApproval } }).where(eq(wmsOrders.id, orderId));
          await tx.insert(webhookLogs).values({ direction: 'OUTBOUND', wmsPoNumber: order.wmsPoNumber, eventType: 'ORDER_READY_TO_SHIP', payload: { wms_po_number: order.wmsPoNumber, production_status: 'READY_TO_SHIP', actual_qty: passed, storage_rack_code: order.storageRackCode || null }, status: 'SUCCESS', httpCode: 200 });
        } else if (isFull) {
          await tx.update(wmsOrders).set({ productionStatus: 'STOCKED', specifications: { ...prevSpecs, qcApproval } }).where(eq(wmsOrders.id, orderId));
          await tx.insert(webhookLogs).values({ direction: 'OUTBOUND', wmsPoNumber: order.wmsPoNumber, eventType: 'STOCK_READY', payload: { wms_po_number: order.wmsPoNumber, production_status: 'STOCKED', order_type: 'INTERNAL_STOCK', actual_qty: passed, storage_rack_code: order.storageRackCode || null }, status: 'SUCCESS', httpCode: 200 });
        } else {
          await tx.update(wmsOrders).set({ specifications: { ...prevSpecs, qcApproval } }).where(eq(wmsOrders.id, orderId));
        }
        return { ok: true, orderId, qtyPassed: passed, qtyRejected: rejected, unitCogsBatch, passedValue, rejectedValue, newAvgCost, partial: !isFull, productionStatus: nextProductionStatus };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'REJECT_QC') {
      const { orderId } = body;
      const qcNotes = body.qcNotes ?? body.notes ?? body.reason ?? '';
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'AWAITING_QC') throw new Error('Order tidak sedang menunggu approval QC. Status: ' + order.productionStatus);
        if (!order.produkId) throw new Error('Order belum terpetakan ke produk, reject QC tidak dapat dilakukan');
        const [prod] = await tx.select().from(masterProduk).where(eq(masterProduk.id, order.produkId));
        if (!prod) throw new Error('Produk tidak ditemukan');
        const [wip] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
        const orderTasks = await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        const completedTask = orderTasks.filter((t:any) => t.completedAt && Number(t.actualQty || 0) > 0).sort((a:any,b:any) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())[0];
        const batchActual = completedTask ? Number(completedTask.actualQty) : Number(order.quantityOrdered);
        const ledgerRows = await tx.select().from(inventoryLedger).where(eq(inventoryLedger.orderId, orderId));
        const alreadyDisposed = ledgerRows.filter((l:any) => ['QC_APPROVED_TO_ACTIVE', 'OUT_QUARANTINE_REJECT'].includes(l.movementType)).reduce((sum:number,l:any) => sum + Number(l.qtyOut || 0), 0);
        const remainingBatch = Math.max(0, batchActual - alreadyDisposed);
        if (remainingBatch <= 0) throw new Error('Batch tidak memiliki sisa di karantina untuk direject');
        const quarantine = Number(prod.quarantineStock || 0);
        if (remainingBatch > quarantine + 0.000001) throw new Error(`Sisa batch (${remainingBatch}) melebihi stok karantina (${quarantine})`);
        const totalWip = wip ? Number(wip.totalWipCost || 0) : 0;
        let unitCogsBatch = wip && Number(wip.unitCogs || 0) > 0 ? Number(wip.unitCogs) : (batchActual > 0 && totalWip > 0 ? totalWip / batchActual : 0);
        if (!unitCogsBatch || unitCogsBatch <= 0) unitCogsBatch = Number(prod.standardCost || 0);
        const rejectedValue = remainingBatch * unitCogsBatch;
        await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: prod.id, orderId: order.id, movementType: 'OUT_QUARANTINE_REJECT', stockBucket: 'QUARANTINE', referenceNo: order.wmsPoNumber, qtyOut: remainingBatch, unitCost: unitCogsBatch, createdBy: session.id });
        if (rejectedValue > 0) {
          await postAutoJournal(tx, { referenceNo: order.wmsPoNumber, sourceModule: 'PRODUCTION', createdBy: session.id, lines: [
            { accountCode: '5205', description: `Beban Reject QC Seluruh Batch ${order.wmsPoNumber}`, debit: rejectedValue },
            { accountCode: '1142', description: `Pengeluaran Reject QC dari WIP ${order.wmsPoNumber}`, credit: rejectedValue },
          ]});
        }
        if (wip) await tx.update(wipValuations).set({ unitCogs: String(unitCogsBatch.toFixed(2)), status: 'TRANSFERRED_TO_FG', closedAt: new Date() }).where(eq(wipValuations.id, wip.id));
        const prevSpecs = (order.specifications as any) || {};
        const nextProductionStatus = order.orderType === 'INTERNAL_STOCK' ? 'STOCKED' : 'NEW_FROM_WMS';
        await tx.update(wmsOrders).set({ productionStatus: nextProductionStatus, specifications: { ...prevSpecs, qcRejection: { qtyRejected: remainingBatch, qcNotes: qcNotes || '', rejectedBy: session.id, rejectedAt: new Date().toISOString() } } }).where(eq(wmsOrders.id, orderId));
        return { ok: true, orderId, qtyRejected: remainingBatch, rejectedValue, unitCogsBatch, productionStatus: nextProductionStatus };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'CONFIRM_ORDER_ALLOCATION') {
      const { orderId } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.orderType !== 'CUSTOMER_ORDER') throw new Error('Konfirmasi alokasi hanya untuk pesanan pelanggan (CUSTOMER_ORDER)');
        if (order.productionStatus !== 'NEW_FROM_WMS') throw new Error('Order hanya dapat dikonfirmasi dari status NEW_FROM_WMS. Status saat ini: ' + order.productionStatus);
        if (!order.produkId) throw new Error('Order belum terpetakan ke produk, alokasi stok tidak dapat dilakukan');
        const [prod] = await tx.select().from(masterProduk).where(eq(masterProduk.id, order.produkId));
        if (!prod) throw new Error('Produk tidak ditemukan');
        const available = Number(prod.currentStock || 0);
        const qty = Number(order.quantityOrdered);
        if (available < qty) throw new Error(`Stok aktif siap jual tidak mencukupi (tersedia ${available}, butuh ${qty})`);
        const snapshotUnitCost = Number(prod.avgCost || 0) > 0 ? Number(prod.avgCost) : Number(prod.standardCost || 0);
        await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: prod.id, orderId: order.id, movementType: 'TO_ALLOCATED', stockBucket: 'ACTIVE', referenceNo: order.wmsPoNumber, qtyOut: qty, unitCost: snapshotUnitCost, createdBy: session.id });
        await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: prod.id, orderId: order.id, movementType: 'TO_ALLOCATED', stockBucket: 'ALLOCATED', referenceNo: order.wmsPoNumber, qtyIn: qty, unitCost: snapshotUnitCost, createdBy: session.id });
        await tx.update(wmsOrders).set({ allocatedQty: qty, allocatedUnitCost: String(snapshotUnitCost.toFixed(2)), allocatedAt: new Date(), allocatedBy: session.id, productionStatus: 'CONFIRMED_ALLOCATED' }).where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, 'NEW_FROM_WMS')));
        return { ok: true, orderId, allocatedQty: qty, allocatedUnitCost: snapshotUnitCost, productionStatus: 'CONFIRMED_ALLOCATED' };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'PACK_ORDER') {
      const { orderId } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'CONFIRMED_ALLOCATED') throw new Error('Order tidak dalam status CONFIRMED_ALLOCATED. Status saat ini: ' + order.productionStatus);
        await tx.update(wmsOrders).set({ productionStatus: 'READY_TO_SHIP' }).where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, 'CONFIRMED_ALLOCATED')));
        return { ok: true, orderId, productionStatus: 'READY_TO_SHIP' };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'DELIVER_ORDER') {
      const { orderId, sjNumber, recipientName, driverName, deliveryNotes } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (!['READY_TO_SHIP', 'CONFIRMED_ALLOCATED'].includes(order.productionStatus)) throw new Error('Order belum siap kirim. Status: ' + order.productionStatus);
        const sj = sjNumber || ('SJ-MDL-' + Date.now().toString().slice(-8));
        const isMtsAllocated = Number(order.allocatedQty || 0) > 0;
        if (isMtsAllocated && order.produkId) {
          await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: order.produkId, orderId: order.id, movementType: 'OUT_OF_ALLOCATION', stockBucket: 'ALLOCATED', referenceNo: sj, qtyOut: Number(order.allocatedQty), unitCost: Number(order.allocatedUnitCost || 0), createdBy: session.id });
        }
        const prevSpecs = (order.specifications as any) || {};
        const deliveryInfo = {
          sjNumber: sj,
          recipientName: recipientName || order.clientName,
          driverName: driverName || '-',
          deliveryNotes: deliveryNotes || '',
          deliveredAt: new Date().toISOString(),
          storageRackCode: order.storageRackCode || null,
        };
        await tx.update(wmsOrders).set({ productionStatus: 'DELIVERED', billingStatus: isMtsAllocated ? 'READY_TO_BILL' : (order.billingStatus === 'UNBILLED' ? 'READY_TO_BILL' : order.billingStatus), specifications: { ...prevSpecs, deliveryInfo } }).where(eq(wmsOrders.id, orderId));
        await tx.insert(webhookLogs).values({ direction: 'OUTBOUND', wmsPoNumber: order.wmsPoNumber, eventType: 'ORDER_DELIVERED', payload: { wms_po_number: order.wmsPoNumber, production_status: 'DELIVERED', storage_rack_code: order.storageRackCode, sj_number: sj, recipient_name: deliveryInfo.recipientName, delivered_at: deliveryInfo.deliveredAt }, status: 'SUCCESS', httpCode: 200 });
        return { ok: true, sjNumber: sj, deliveryInfo };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'CREATE_INVOICE') {
      const { orderId, nsfp, applyPph23, ppnEnabled } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.orderType === 'INTERNAL_STOCK') throw new Error('Order stok internal (INTERNAL_STOCK) tidak dapat diinvoice');
        if (!['READY_TO_SHIP', 'DELIVERED'].includes(order.productionStatus) || order.billingStatus !== 'READY_TO_BILL') {
          throw new Error(`Order belum siap ditagih. Status produksi: ${order.productionStatus}, billing: ${order.billingStatus}`);
        }
        const [existingInvoice] = await tx.select().from(invoices).where(eq(invoices.orderId, orderId));
        if (existingInvoice) throw new Error('Invoice untuk order ini sudah ada (double invoice dicegah)');
        const [task] = await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        const [wip] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
        const isMtsAllocated = Number(order.allocatedQty || 0) > 0;
        const qtyBilled = isMtsAllocated ? Number(order.allocatedQty) : (task && task.actualQty > 0 ? task.actualQty : order.quantityOrdered);
        const dpp = qtyBilled * Number(order.unitPrice);
        const usePpn = ppnEnabled !== false;
        const ppn = usePpn ? Math.round(dpp * 0.11) : 0;
        const pph23 = applyPph23 ? Math.round(dpp * 0.02) : 0;
        const piutangAmount = dpp + ppn - pph23;
        const invNo = `INV-MDL-${Date.now().toString().slice(-8)}`;
        const taxNo = String(nsfp || '').trim() || '010.000-26.00000001';
        await tx.insert(invoices).values({ orderId: order.id, invoiceNumber: invNo, taxInvoiceNumber: taxNo, dppAmount: String(dpp.toFixed(2)), ppnAmount: String(ppn.toFixed(2)), pph23Amount: String(pph23.toFixed(2)), totalAmount: String(piutangAmount.toFixed(2)), dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), issuedBy: session.id });
        let cogsTotal: number;
        if (isMtsAllocated) {
          cogsTotal = qtyBilled * Number(order.allocatedUnitCost || 0);
        } else {
          const finRows = await tx.select().from(inventoryLedger).where(and(eq(inventoryLedger.orderId, order.id), eq(inventoryLedger.movementType, 'IN_FINISHED_GOOD')));
          const ledgerCogs = finRows.reduce((sum:number,l:any) => sum + (Number(l.qtyIn || 0) * Number(l.unitCost || 0)), 0);
          cogsTotal = ledgerCogs > 0 ? ledgerCogs : (wip ? Number(wip.totalWipCost) : Math.round(dpp * 0.55));
        }
        const journalLines = [
          { accountCode: '1121', description: `Piutang Usaha ${order.clientName} (${invNo})`, debit: piutangAmount },
          ...(pph23 > 0 ? [{ accountCode: '1162', description: `PPh Pasal 23 Dibayar Dimuka (${invNo})`, debit: pph23 }] : []),
          { accountCode: '4101', description: `Pendapatan Cetak ${order.itemName}`, credit: dpp },
          ...(ppn > 0 ? [{ accountCode: '2131', description: `PPN Keluaran 11% (${invNo})`, credit: ppn }] : []),
          { accountCode: '5101', description: `HPP Produksi ${order.wmsPoNumber}`, debit: cogsTotal },
          { accountCode: '1143', description: `Pengeluaran Barang Jadi ${order.wmsPoNumber}`, credit: cogsTotal },
        ];
        await postAutoJournal(tx, { referenceNo: invNo, sourceModule: 'SALES', createdBy: session.id, lines: journalLines });
        // Jalur MTS: stok sudah keluar dari ember ALLOCATED saat DELIVER_ORDER, jangan potong lagi di invoice.
        // Jalur lama: record OUT_DELIVERY only if not already recorded for this order
        if (!isMtsAllocated) {
          const existingOut = await tx.select({ id: inventoryLedger.id }).from(inventoryLedger).where(and(eq(inventoryLedger.orderId, order.id), eq(inventoryLedger.movementType, 'OUT_DELIVERY')));
          if (order.produkId && existingOut.length === 0) {
            await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: order.produkId, orderId: order.id, movementType: 'OUT_DELIVERY', stockBucket: 'ACTIVE', referenceNo: invNo, qtyOut: qtyBilled, unitCost: qtyBilled > 0 ? cogsTotal / qtyBilled : 0, createdBy: session.id });
          }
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
            const fgUnitCost = Number(p.avgCost || 0) > 0 ? Number(p.avgCost) : Number(p.standardCost || 0);
            const fgCostStr = String(fgUnitCost.toFixed(2));
            items.push({ soId: so.id, itemType: 'FINISHED_GOOD', produkId: p.id, rackLocation: null, stockBucket: 'ACTIVE', systemQty: String(Number(p.currentStock).toFixed(2)), physicalQty: String(Number(p.currentStock).toFixed(2)), varianceQty: '0.00', unitCost: fgCostStr, varianceValue: '0.00', reason: null });
            if (Number(p.quarantineStock || 0) > 0) {
              items.push({ soId: so.id, itemType: 'FINISHED_GOOD', produkId: p.id, rackLocation: null, stockBucket: 'QUARANTINE', systemQty: String(Number(p.quarantineStock).toFixed(2)), physicalQty: String(Number(p.quarantineStock).toFixed(2)), varianceQty: '0.00', unitCost: fgCostStr, varianceValue: '0.00', reason: null });
            }
            if (Number(p.allocatedStock || 0) > 0) {
              items.push({ soId: so.id, itemType: 'FINISHED_GOOD', produkId: p.id, rackLocation: null, stockBucket: 'ALLOCATED', systemQty: String(Number(p.allocatedStock).toFixed(2)), physicalQty: String(Number(p.allocatedStock).toFixed(2)), varianceQty: '0.00', unitCost: fgCostStr, varianceValue: '0.00', reason: null });
            }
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
          targetName = p.name;
          sysQty = Number(p.currentStock);
          unitCost = Number(p.avgCost || 0) > 0 ? Number(p.avgCost) : Number(p.standardCost || 0);
          rack = null;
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
              if (varianceVal > 0) {
                await postAutoJournal(tx, { referenceNo: soNumber, sourceModule: 'STOCK_OPNAME', createdBy: session.id, lines: diff < 0 ? [
                  { accountCode: '5205', description: 'Selisih Kurang SO Barang Jadi ' + targetName, debit: varianceVal },
                  { accountCode: '1143', description: 'Penyesuaian Stok Barang Jadi ' + targetName, credit: varianceVal },
                ] : [
                  { accountCode: '1143', description: 'Penyesuaian Lebih SO Barang Jadi ' + targetName, debit: varianceVal },
                  { accountCode: '5205', description: 'Koreksi Selisih SO Barang Jadi ' + targetName, credit: varianceVal },
                ]});
              }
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
            const [prod] = await tx.select().from(masterProduk).where(eq(masterProduk.id, item.produkId));
            const bucket = (((item as any).stockBucket || 'ACTIVE') as 'ACTIVE' | 'QUARANTINE' | 'ALLOCATED');
            const effectiveUnitCost = prod ? (Number(prod.avgCost || 0) > 0 ? Number(prod.avgCost) : Number(prod.standardCost || 0)) : unitCost;
            const fgUnitCost = effectiveUnitCost > 0 ? effectiveUnitCost : unitCost;
            const fgVarianceVal = Math.abs(diff) * fgUnitCost;
            if (fgUnitCost !== unitCost) {
              await tx.update(stockOpnameItems).set({ varianceValue: String(fgVarianceVal.toFixed(2)) }).where(eq(stockOpnameItems.id, item.id));
            }
            await recordStockMovement(tx, { itemType: 'FINISHED_GOOD', produkId: item.produkId, movementType: 'ADJUSTMENT_SO', stockBucket: bucket, referenceNo: so.soNumber, qtyIn: diff > 0 ? diff : 0, qtyOut: diff < 0 ? Math.abs(diff) : 0, unitCost: fgUnitCost, createdBy: session.id, allowNegative: false });
            if (fgVarianceVal > 0) {
              await postAutoJournal(tx, { referenceNo: so.soNumber, sourceModule: 'STOCK_OPNAME', createdBy: session.id, lines: diff < 0 ? [
                { accountCode: '5205', description: 'Selisih Kurang SO Barang Jadi [' + bucket + '] ' + (prod?.name || item.produkId), debit: fgVarianceVal },
                { accountCode: '1143', description: 'Penyesuaian Stok Barang Jadi [' + bucket + '] ' + (prod?.productCode || ''), credit: fgVarianceVal },
              ] : [
                { accountCode: '1143', description: 'Penyesuaian Lebih SO Barang Jadi [' + bucket + '] ' + (prod?.productCode || ''), debit: fgVarianceVal },
                { accountCode: '5205', description: 'Koreksi Selisih SO Barang Jadi [' + bucket + '] ' + (prod?.name || ''), credit: fgVarianceVal },
              ]});
            }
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
      const { supplierId, bahanId, qty, unitCost, paymentMethod, supplierInvoiceNo, purchaseDate, ppnEnabled, items, cashCoaCode } = body;
      const rawItems = Array.isArray(items) && items.length > 0
        ? items
        : [{ bahanId, qty, unitCost }];
      if (!supplierId) return badRequest('supplierId wajib diisi');
      if (!rawItems.length) return badRequest('Minimal 1 item bahan wajib diisi');
      const normItems = rawItems.map((it: any, idx: number) => {
        const q = Number(it.qty);
        const uc = Number(it.unitCost);
        if (!it.bahanId) throw new Error(`Item #${idx + 1}: bahanId wajib diisi`);
        if (!Number.isFinite(q) || q <= 0) throw new Error(`Item #${idx + 1}: qty tidak valid`);
        if (!Number.isFinite(uc) || uc < 0) throw new Error(`Item #${idx + 1}: harga satuan tidak valid`);
        return { bahanId: String(it.bahanId), qty: q, unitCost: uc };
      });
      const result = await db.transaction(async (tx) => {
        const [supplier] = await tx.select().from(masterSupplier).where(eq(masterSupplier.id, supplierId));
        if (!supplier) throw new Error('Supplier tidak ditemukan');
        const bahanRows = await tx.select().from(masterBahan);
        const bahanMap = new Map(bahanRows.map((b: any) => [b.id, b]));
        for (const it of normItems) {
          if (!bahanMap.get(it.bahanId)) throw new Error('Bahan baku tidak ditemukan');
        }
        const subtotal = normItems.reduce((s: number, it: any) => s + (it.qty * it.unitCost), 0);
        const usePpn = ppnEnabled !== false; // default true (kompatibel), bisa dimatikan via toggle
        const ppn = usePpn ? Math.round(subtotal * 0.11) : 0;
        const total = subtotal + ppn;
        const purchaseNo = `PO-MAT-${Date.now().toString().slice(-8)}`;
        const pDate = String(purchaseDate || new Date().toISOString().slice(0, 10));
        const method = String(paymentMethod || 'CREDIT').toUpperCase() === 'CASH' ? 'CASH' : 'CREDIT';
        const [purchase] = await tx.insert(pembelian).values({
          purchaseNo,
          supplierId,
          purchaseDate: pDate,
          paymentMethod: method,
          subtotal: String(subtotal.toFixed(2)),
          ppnAmount: String(ppn.toFixed(2)),
          totalAmount: String(total.toFixed(2)),
          status: method === 'CASH' ? 'PAID' : 'POSTED',
          createdBy: session.id,
        }).returning();

        for (const it of normItems) {
          const bhn = bahanMap.get(it.bahanId)!;
          const oldQty = Number(bhn.currentStock || 0);
          const oldAvg = Number(bhn.movingAvgCost || 0);
          await recordStockMovement(tx, { itemType: 'RAW_MATERIAL', bahanId: it.bahanId, movementType: 'IN_PURCHASE', referenceNo: purchaseNo, qtyIn: it.qty, unitCost: it.unitCost, createdBy: session.id });
          const newQty = oldQty + it.qty;
          const newAvg = newQty > 0 ? ((oldQty * oldAvg) + (it.qty * it.unitCost)) / newQty : it.unitCost;
          await tx.update(masterBahan).set({ movingAvgCost: String(newAvg.toFixed(2)) }).where(eq(masterBahan.id, it.bahanId));
          // update local map so next item (same bahan) uses updated base
          bhn.currentStock = String(newQty.toFixed(2));
          bhn.movingAvgCost = String(newAvg.toFixed(2));
        }

        const itemNames = normItems.map((it: any) => bahanMap.get(it.bahanId)?.name || 'Bahan').slice(0, 3).join(', ');
        const suffix = normItems.length > 3 ? ` +${normItems.length - 3} item` : '';
        const descBase = `Pembelian bahan ${itemNames}${suffix}${supplierInvoiceNo ? ` (No Faktur: ${supplierInvoiceNo})` : ''}`;
        const cashCode = String(cashCoaCode || '1112'); // default bank/cash
        const journalLines: any[] = [
          { accountCode: '1141', description: descBase, debit: subtotal },
          ...(ppn > 0 ? [{ accountCode: '1161', description: `PPN Masukan ${purchaseNo}`, debit: ppn }] : []),
          { accountCode: method === 'CASH' ? cashCode : '2111', description: method === 'CASH' ? `Pembayaran tunai/bank ${purchaseNo}` : `Utang usaha ${supplier.name}`, credit: total },
        ];
        await postAutoJournal(tx, { referenceNo: purchaseNo, sourceModule: 'PURCHASE', createdBy: session.id, trxDate: pDate, lines: journalLines });

        // if cash purchase, also record cash transaction
        if (method === 'CASH') {
          const allCoa = await tx.select().from(coa);
          const cashAcc = resolveCoaAccount(allCoa as any, cashCode) || resolveCoaAccount(allCoa as any, 'CASH_BANK');
          const invAcc = resolveCoaAccount(allCoa as any, '1141');
          if (cashAcc && invAcc) {
            const trxNo = `COUT-${Date.now().toString().slice(-8)}`;
            await tx.insert(cashTransactions).values({
              trxNumber: trxNo,
              trxType: 'OUT_PAYMENT',
              trxDate: pDate,
              coaCashId: cashAcc.id,
              coaContraId: invAcc.id,
              pembelianId: purchase.id,
              amount: String(total.toFixed(2)),
              notes: `Pembayaran pembelian bahan ${purchaseNo}`,
              createdBy: session.id,
            });
          }
        }
        return { purchaseNo, total, itemCount: normItems.length };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'PAY_INVOICE') {
      const { invoiceId, amount, cashCoaCode, cashCoaId } = body;
      if (!invoiceId || !amount) return badRequest('invoiceId dan amount wajib diisi');
      const amt = Number(amount);
      if (amt <= 0) return badRequest('Amount tidak valid');
      const result = await db.transaction(async (tx) => {
        const [inv] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId));
        if (!inv) throw new Error('Invoice tidak ditemukan');
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, inv.orderId));
        const remaining = Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0);
        if (amt - remaining > 0.01) throw new Error(`Nominal melebihi sisa tagihan (${remaining.toFixed(2)})`);
        const paid = Number(inv.paidAmount || 0) + amt;
        const total = Number(inv.totalAmount || 0);
        const isFull = paid + 0.01 >= total;
        await tx.update(invoices).set({ paidAmount: String(paid.toFixed(2)), paidAt: isFull ? new Date() : inv.paidAt }).where(eq(invoices.id, invoiceId));
        await tx.update(wmsOrders).set({ billingStatus: isFull ? 'PAID' : 'PARTIAL_PAID' }).where(eq(wmsOrders.id, inv.orderId));
        const trxNo = `CIN-${Date.now().toString().slice(-8)}`;
        const allCoa = await tx.select().from(coa);
        const cashAcc = (cashCoaId ? allCoa.find((c:any)=>c.id===cashCoaId) : null)
          || resolveCoaAccount(allCoa as any, String(cashCoaCode || '1112'))
          || resolveCoaAccount(allCoa as any, 'CASH_BANK');
        const arAcc = resolveCoaAccount(allCoa as any, '1121') || resolveCoaAccount(allCoa as any, 'AR');
        if (!cashAcc || !arAcc) throw new Error('Akun Kas/Bank atau Piutang Usaha tidak ditemukan di COA');
        await tx.insert(cashTransactions).values({ trxNumber: trxNo, trxType: 'IN_RECEIPT', trxDate: new Date().toISOString().slice(0, 10), coaCashId: cashAcc.id, coaContraId: arAcc.id, invoiceId: inv.id, amount: String(amt.toFixed(2)), notes: `Pelunasan ${inv.invoiceNumber}` , createdBy: session.id });
        await postAutoJournal(tx, { referenceNo: trxNo, sourceModule: 'CASH', createdBy: session.id, lines: [
          { accountCode: cashAcc.accountCode, description: `Penerimaan piutang ${inv.invoiceNumber}`, debit: amt },
          { accountCode: arAcc.accountCode, description: `Pelunasan piutang ${order?.clientName || ''}`, credit: amt },
        ]});
        return { ok: true, paid, isFull, remaining: Math.max(0, total - paid) };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'PAY_PURCHASE') {
      const { purchaseId, amount, cashCoaCode, cashCoaId } = body;
      if (!purchaseId || !amount) return badRequest('purchaseId dan amount wajib diisi');
      const amt = Number(amount);
      if (amt <= 0) return badRequest('Amount tidak valid');
      const result = await db.transaction(async (tx) => {
        const [purchase] = await tx.select().from(pembelian).where(eq(pembelian.id, purchaseId));
        if (!purchase) throw new Error('Pembelian tidak ditemukan');
        const [supplier] = await tx.select().from(masterSupplier).where(eq(masterSupplier.id, purchase.supplierId));
        const paidRows = await tx.select().from(cashTransactions).where(eq(cashTransactions.pembelianId, purchaseId));
        const alreadyPaid = paidRows.reduce((s: number, r: any) => s + Number(r.amount || 0), 0);
        const total = Number(purchase.totalAmount || 0);
        const remaining = total - alreadyPaid;
        if (amt - remaining > 0.01) throw new Error(`Nominal melebihi sisa utang (${remaining.toFixed(2)})`);
        const trxNo = `COUT-${Date.now().toString().slice(-8)}`;
        const allCoa = await tx.select().from(coa);
        const cashAcc = (cashCoaId ? allCoa.find((c:any)=>c.id===cashCoaId) : null)
          || resolveCoaAccount(allCoa as any, String(cashCoaCode || '1112'))
          || resolveCoaAccount(allCoa as any, 'CASH_BANK');
        const apAcc = resolveCoaAccount(allCoa as any, '2111') || resolveCoaAccount(allCoa as any, 'AP');
        if (!cashAcc || !apAcc) throw new Error('Akun Kas/Bank atau Utang Usaha tidak ditemukan di COA');
        await tx.insert(cashTransactions).values({
          trxNumber: trxNo,
          trxType: 'OUT_PAYMENT',
          trxDate: new Date().toISOString().slice(0, 10),
          coaCashId: cashAcc.id,
          coaContraId: apAcc.id,
          pembelianId: purchase.id,
          amount: String(amt.toFixed(2)),
          notes: `Pembayaran utang ${purchase.purchaseNo}${supplier ? ' - ' + supplier.name : ''}`,
          createdBy: session.id,
        });
        await postAutoJournal(tx, { referenceNo: trxNo, sourceModule: 'CASH', createdBy: session.id, lines: [
          { accountCode: apAcc.accountCode, description: `Pembayaran utang usaha ${purchase.purchaseNo}`, debit: amt },
          { accountCode: cashAcc.accountCode, description: `Pembayaran utang ke ${supplier?.name || 'supplier'}`, credit: amt },
        ]});
        const newRemaining = remaining - amt;
        if (newRemaining <= 0.01) {
          await tx.update(pembelian).set({ status: 'PAID' }).where(eq(pembelian.id, purchaseId));
        }
        return { ok: true, remaining: Math.max(0, newRemaining), isFull: newRemaining <= 0.01 };
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === 'CREATE_MANUAL_JOURNAL') {
      const { trxDate, referenceNo, description, lines } = body;
      if (!Array.isArray(lines) || lines.length < 2) return badRequest('Minimal 2 baris jurnal (debit & kredit)');
      const normLines = lines.map((l: any, idx: number) => {
        const accountCode = String(l.accountCode || '').trim();
        const desc = String(l.description || description || '').trim();
        const debit = Number(l.debit || 0);
        const credit = Number(l.credit || 0);
        if (!accountCode) throw new Error(`Baris #${idx + 1}: accountCode wajib diisi`);
        if (debit < 0 || credit < 0) throw new Error(`Baris #${idx + 1}: nominal tidak boleh negatif`);
        if (debit === 0 && credit === 0) throw new Error(`Baris #${idx + 1}: debit atau kredit harus > 0`);
        if (debit > 0 && credit > 0) throw new Error(`Baris #${idx + 1}: tidak boleh debit dan kredit sekaligus`);
        return { accountCode, description: desc || `Jurnal Manual ${referenceNo || ''}`.trim(), debit, credit };
      });
      const totalDebit = normLines.reduce((s:number,l:any)=>s+Number(l.debit||0),0);
      const totalCredit = normLines.reduce((s:number,l:any)=>s+Number(l.credit||0),0);
      if (Math.abs(totalDebit - totalCredit) > 0.01) return badRequest(`Jurnal tidak balance. Debit=${totalDebit.toFixed(2)} Kredit=${totalCredit.toFixed(2)}`);
      const ref = String(referenceNo || `MANUAL-${Date.now().toString().slice(-8)}`).trim();
      const result = await db.transaction(async (tx) => {
        const journalNo = await postAutoJournal(tx, {
          referenceNo: ref,
          sourceModule: 'CASH', // enum terbatas; gunakan CASH sebagai modul umum manual adjustment
          createdBy: session.id,
          trxDate: String(trxDate || new Date().toISOString().slice(0, 10)),
          lines: normLines,
        });
        return { journalNo, referenceNo: ref };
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
      const { skuCode, name, category, unit, rackLocation, minStockThreshold, movingAvgCost, initialStock, notes, isActive } = body;
      if (!skuCode || !name || !category || !unit) return badRequest('skuCode,name,category,unit wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [b] = await tx.insert(masterBahan).values({ skuCode, name, category, unit, rackLocation: rackLocation || null, minStockThreshold: String(Number(minStockThreshold||0)), movingAvgCost: String(Number(movingAvgCost||0)), currentStock: String(Number(initialStock||0)), notes: notes || null, isActive: typeof isActive === 'boolean' ? isActive : true }).returning();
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
      const { bahanId, skuCode, name, category, unit, rackLocation, minStockThreshold, movingAvgCost, notes, isActive } = body;
      if (!bahanId) return badRequest('bahanId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [b] = await tx.select().from(masterBahan).where(eq(masterBahan.id,bahanId)); if(!b) throw new Error('Bahan tidak ditemukan');
        await tx.update(masterBahan).set({ skuCode: skuCode ?? b.skuCode, name: name ?? b.name, category: category ?? b.category, unit: unit ?? b.unit, rackLocation: rackLocation ?? b.rackLocation, minStockThreshold: minStockThreshold!=null?String(Number(minStockThreshold)):b.minStockThreshold, movingAvgCost: movingAvgCost!=null?String(Number(movingAvgCost)):b.movingAvgCost, notes: notes ?? (b as any).notes ?? null, isActive: typeof isActive === 'boolean' ? isActive : ((b as any).isActive ?? true) }).where(eq(masterBahan.id,bahanId));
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
      const { productCode,name,category,unit,baseSellingPrice,minStockThreshold,standardCost,notes,isActive,defaultSpecs,currentStock } = body;
      if(!productCode||!name||!unit) return badRequest('productCode,name,unit wajib diisi');
      const result = await db.transaction(async (tx)=>{
        const stdCost = Number(standardCost||0);
        const [p]=await tx.insert(masterProduk).values({ productCode,name,category: category||null,unit,baseSellingPrice:String(Number(baseSellingPrice||0)), minStockThreshold:String(Number(minStockThreshold||0)), standardCost:String(stdCost.toFixed(2)), notes: notes||null, isActive: typeof isActive==='boolean'?isActive:true, defaultSpecs: defaultSpecs||{}, currentStock:String(Number(currentStock||0)), avgCost:String(stdCost.toFixed(2)) }).returning();
        return p;
      });
      return NextResponse.json({success:true, produk:result});
    }
    if (action === 'ADMIN_UPDATE_PRODUK') {
      needAdmin();
      const { produkId,productCode,name,category,unit,baseSellingPrice,minStockThreshold,standardCost,notes,isActive,defaultSpecs,currentStock } = body;
      if(!produkId) return badRequest('produkId wajib diisi');
      const result = await db.transaction(async (tx)=>{
        const [p]=await tx.select().from(masterProduk).where(eq(masterProduk.id,produkId)); if(!p) throw new Error('Produk tidak ditemukan');
        const nextStandardCost = standardCost!=null ? Number(standardCost) : Number((p as any).standardCost || 0);
        const patch:any = { productCode:productCode??p.productCode,name:name??p.name,category:category ?? (p as any).category ?? null,unit:unit??p.unit,baseSellingPrice:baseSellingPrice!=null?String(Number(baseSellingPrice)):p.baseSellingPrice,minStockThreshold:minStockThreshold!=null?String(Number(minStockThreshold)):(p as any).minStockThreshold,standardCost:String(nextStandardCost.toFixed(2)),notes:notes ?? (p as any).notes ?? null,isActive: typeof isActive==='boolean'?isActive:((p as any).isActive ?? true), defaultSpecs: defaultSpecs ?? p.defaultSpecs, currentStock: currentStock!=null?String(Number(currentStock)):p.currentStock };
        if (Number((p as any).avgCost || 0) <= 0 && nextStandardCost > 0) {
          patch.avgCost = String(nextStandardCost.toFixed(2));
        }
        await tx.update(masterProduk).set(patch).where(eq(masterProduk.id,produkId));
        return {ok:true};
      });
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
      const { accountCode,accountName,accountType,normalBalance,isActive,subCategory } = body; if(!accountCode||!accountName||!accountType||!normalBalance) return badRequest('accountCode,accountName,accountType,normalBalance wajib diisi');
      await db.transaction(async (tx)=>{ await tx.insert(coa).values({accountCode,accountName,accountType,subCategory: subCategory || null, normalBalance,isActive: isActive ?? true}); });
      return NextResponse.json({success:true,ok:true});
    }
    if (action === 'ADMIN_UPDATE_COA') {
      needAdmin();
      const { coaId,accountCode,accountName,accountType,normalBalance,isActive,subCategory } = body; if(!coaId) return badRequest('coaId wajib diisi');
      await db.transaction(async (tx)=>{ const [c]=await tx.select().from(coa).where(eq(coa.id,coaId)); if(!c) throw new Error('COA tidak ditemukan'); await tx.update(coa).set({accountCode:accountCode??c.accountCode,accountName:accountName??c.accountName,accountType:accountType??c.accountType,subCategory: subCategory ?? (c as any).subCategory ?? null, normalBalance:normalBalance??c.normalBalance,isActive: typeof isActive==='boolean'?isActive:c.isActive}).where(eq(coa.id,coaId)); });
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
          if (l.movementType === 'OUT_DELIVERY' && l.produkId && ((l as any).stockBucket || 'ACTIVE') === 'ACTIVE') {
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
﻿    if (action === 'ADMIN_IMPORT_DATA') {
      const { entity, mode, rows } = body;
      if (!entity || !Array.isArray(rows)) return badRequest('entity dan rows wajib diisi');
      const importAllowed = entity === 'internal_spk'
        ? ['ADMIN', 'HOD'].includes(session.role)
        : entity === 'wms_orders'
          ? ['ADMIN', 'HOD', 'STAFF_ADMIN'].includes(session.role)
          : entity === 'jurnal_saldo_awal'
            ? ['ADMIN', 'FAT'].includes(session.role)
            : session.role === 'ADMIN';
      if (!importAllowed) throw new Error('Akses import untuk entitas ' + entity + ' ditolak untuk role ' + session.role);
      const m = (mode || 'PREVIEW').toUpperCase();
      if (!['PREVIEW','COMMIT'].includes(m)) return badRequest('mode harus PREVIEW atau COMMIT');
      const allowed = ['users','bahan','produk','bom','machines','customers','suppliers','coa','wms_orders','jurnal_saldo_awal','internal_spk'];
      if (!allowed.includes(entity)) return badRequest('entity tidak didukung');

      const normBool = (v:any, def:boolean|null=null) => {
        const t = String(v ?? '').trim().toLowerCase();
        if (t === '') return def;
        if (['true','1','ya','yes','y','aktif','active'].includes(t)) return true;
        if (['false','0','tidak','no','n','nonaktif','non aktif','inactive'].includes(t)) return false;
        return def;
      };
      const normNum = (v:any) => {
        let t = String(v ?? '').trim();
        if (t === '') return null;
        t = t.replace(/\s+/g,'').replace(/^Rp\.?/i,'');
        // Indonesian thousands: 437.000 or 1.234.567
        if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g,'');
        // Indonesian thousands + decimal comma: 1.234.567,89
        else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g,'').replace(',', '.');
        // decimal comma: 123,45
        else if (/^-?\d+,\d+$/.test(t)) t = t.replace(',', '.');
        // fallback remove grouping commas
        else t = t.replace(/,/g,'');
        const n = Number(t);
        return Number.isFinite(n) ? n : NaN;
      };
      const normInt = (v:any) => { const n = normNum(v); if (n===null) return null; if (!Number.isFinite(n)) return NaN; return Math.trunc(n as number); };
      const normStr = (v:any) => String(v ?? '').trim();
      const normDate = (v:any) => {
        const t = String(v ?? '').trim(); if (!t) return null;
        const d = new Date(t); if (!isNaN(d.getTime())) return d;
        const n = Number(t); if (Number.isFinite(n) && n > 20000 && n < 60000) { const dd = new Date(Math.round((n - 25569) * 86400 * 1000)); if(!isNaN(dd.getTime())) return dd; }
        return 'INVALID';
      };
      const err = (rowNum:number, key:string, message:string, normalized?:any) => ({ rowNum, key, status:'ERROR' as const, message, normalized });
      const ok = (rowNum:number, key:string, status:'INSERT'|'UPDATE', message:string, normalized?:any) => ({ rowNum, key, status, message, normalized });

      const [dbUsers, dbBahan, dbProduk, dbBom, dbMachines, dbCustomers, dbSuppliers, dbCoa, dbOrders] = await Promise.all([
        db.select().from(users),
        db.select().from(masterBahan),
        db.select().from(masterProduk),
        db.select().from(masterStandarProduk),
        db.select().from(machines),
        db.select().from(masterCustomer),
        db.select().from(masterSupplier),
        db.select().from(coa),
        db.select().from(wmsOrders),
      ]);

      const byEmail = new Map(dbUsers.map((u:any)=>[String(u.email).toLowerCase(), u]));
      const bySku = new Map(dbBahan.map((b:any)=>[String(b.skuCode).toLowerCase(), b]));
      const byProduct = new Map(dbProduk.map((p:any)=>[String(p.productCode).toLowerCase(), p]));
      const byBom = new Map(dbBom.map((b:any)=>[String(b.productId)+'::'+String(b.bahanId), b]));
      const byMachine = new Map(dbMachines.map((m:any)=>[String(m.machineCode).toLowerCase(), m]));
      const byCustomer = new Map(dbCustomers.map((c:any)=>[String(c.customerCode).toLowerCase(), c]));
      const bySupplier = new Map(dbSuppliers.map((s:any)=>[String(s.supplierCode).toLowerCase(), s]));
      const byCoa = new Map(dbCoa.map((c:any)=>[String(c.accountCode).toLowerCase(), c]));
      const byPo = new Map(dbOrders.map((o:any)=>[String(o.wmsPoNumber).toLowerCase(), o]));

      const seen = new Set<string>();
      const preview: any[] = [];

      for (let i=0;i<rows.length;i++) {
        const r = rows[i] || {};
        const rowNum = Number(r.__rowNum || (i+2));
        try {
          if (entity === 'users') {
            const email = normStr(r.email).toLowerCase();
            const name = normStr(r.name);
            const password = normStr(r.password);
            const role = normStr(r.role).toUpperCase();
            const isActive = normBool(r.is_active, true);
            if (!email) { preview.push(err(rowNum, email, 'email wajib diisi')); continue; }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { preview.push(err(rowNum,email,'Format email tidak valid')); continue; }
            const key = 'email:'+email;
            if (seen.has(key)) { preview.push(err(rowNum,email,'Duplikat email di file import')); continue; }
            seen.add(key);
            const existing = byEmail.get(email);
            if (!existing) {
              if (!name || !password || !role) { preview.push(err(rowNum,email,'User baru wajib isi name,password,role')); continue; }
              if (!['ADMIN','HOD','OPERATOR','FAT','STAFF_ADMIN'].includes(role)) { preview.push(err(rowNum,email,'role tidak valid (ADMIN|HOD|OPERATOR|FAT|STAFF_ADMIN)')); continue; }
              preview.push(ok(rowNum,email,'INSERT','User baru akan dibuat', { email,name,role,isActive:!!isActive, hasPassword:true }));
            } else {
              if (role && !['ADMIN','HOD','OPERATOR','FAT','STAFF_ADMIN'].includes(role)) { preview.push(err(rowNum,email,'role tidak valid')); continue; }
              if (existing.id === session.id && ((role && role !== 'ADMIN') || isActive === false)) { preview.push(err(rowNum,email,'Tidak boleh menurunkan role/nonaktifkan akun sendiri')); continue; }
              preview.push(ok(rowNum,email,'UPDATE','User existing akan diupdate' + (password ? ' (password direset)' : ''), { email,name:name||existing.name,role:role||existing.role,isActive: isActive==null?existing.isActive:!!isActive, hasPassword: !!password }));
            }
          } else if (entity === 'bahan') {
            const sku = normStr(r.sku_code);
            const name = normStr(r.name);
            let category = normStr(r.category).toUpperCase();
            const unit = normStr(r.unit);
            const rack = normStr(r.rack_location) || null;
            const notes = normStr(r.notes || r.description || r.keterangan) || null;
            const isActive = normBool(r.is_active ?? r.status ?? r.aktif, true);
            const minStock = normNum(r.min_stock_threshold); const avg = normNum(r.moving_avg_cost); const stock = normNum(r.current_stock);
            if (!sku) { preview.push(err(rowNum, sku, 'kode_bahan/sku_code wajib diisi')); continue; }
            const key='sku:'+sku.toLowerCase(); if (seen.has(key)) { preview.push(err(rowNum,sku,'Duplikat kode_bahan di file import')); continue; } seen.add(key);
            if ([minStock,avg,stock].some(v=>Number.isNaN(v))) { preview.push(err(rowNum,sku,'stok_minimum/harga_beli/stok_saat_ini harus angka')); continue; }
            if ((minStock??0) < 0 || (avg??0) < 0 || (stock??0) < 0) { preview.push(err(rowNum,sku,'Nilai angka tidak boleh negatif')); continue; }
            // auto-detect category when empty
            if (!category) {
              const nm = name.toLowerCase();
              if (/(kertas|hvs|ncr|samson|art carton|karton|ivory|duplek|bc|bondek|folio|bookpaper)/i.test(nm)) category = 'PAPER';
              else if (/(tinta|ink|toner)/i.test(nm)) category = 'INK';
              else if (/(plat|plate|ctp)/i.test(nm)) category = 'PLATE';
              else if (/(laminasi|lamination|laminating|doff|glossy)/i.test(nm)) category = 'LAMINATION';
              else category = 'CONSUMABLE';
            } else {
              const catMap: Record<string,string> = { PAPER:'PAPER', KERTAS:'PAPER', INK:'INK', TINTA:'INK', PLATE:'PLATE', PLAT:'PLATE', LAMINATION:'LAMINATION', LAMINASI:'LAMINATION', CONSUMABLE:'CONSUMABLE', 'BAHAN BAKU':'CONSUMABLE', CONSUMEABLE:'CONSUMABLE' };
              category = catMap[category] || category;
            }
            const existing = bySku.get(sku.toLowerCase());
            if (!existing) {
              if (!name || !unit) { preview.push(err(rowNum,sku,'Bahan baru wajib isi nama_bahan dan satuan')); continue; }
              if (!['PAPER','INK','PLATE','LAMINATION','CONSUMABLE'].includes(category)) { preview.push(err(rowNum,sku,'category/kategori tidak valid')); continue; }
              preview.push(ok(rowNum,sku,'INSERT','Bahan baru akan dibuat', { sku_code:sku,name,category,unit,rack_location:rack,min_stock_threshold:minStock??0,moving_avg_cost:avg??0,current_stock:stock??0, notes, is_active: isActive==null?true:!!isActive }));
            } else {
              if (category && !['PAPER','INK','PLATE','LAMINATION','CONSUMABLE'].includes(category)) { preview.push(err(rowNum,sku,'category/kategori tidak valid')); continue; }
              const newStock = stock==null ? null : Number(stock);
              const diff = newStock==null ? 0 : (newStock - Number(existing.currentStock));
              preview.push(ok(rowNum,sku,'UPDATE','Bahan existing akan diupdate' + (newStock!=null && diff!==0 ? (' (stok ' + existing.currentStock + ' -> ' + newStock + ', adjustment)') : ''), { sku_code:sku,name:name||existing.name,category:category||existing.category,unit:unit||existing.unit,rack_location:rack ?? existing.rackLocation,min_stock_threshold:minStock??Number(existing.minStockThreshold),moving_avg_cost:avg??Number(existing.movingAvgCost),current_stock:newStock, notes: notes ?? (existing as any).notes ?? null, is_active: isActive==null?((existing as any).isActive ?? true):!!isActive, stockDiff: diff }));
            }
          } else if (entity === 'produk') {
            const code = normStr(r.product_code); const name = normStr(r.name); const unit = normStr(r.unit);
            const category = normStr(r.category) || null;
            const price = normNum(r.base_selling_price); const stock = normNum(r.current_stock);
            const minStock = normNum(r.min_stock_threshold); const standardCost = normNum(r.standard_cost);
            const quarantineStock = normNum(r.quarantine_stock); const allocatedStock = normNum(r.allocated_stock);
            const notes = normStr(r.notes || r.description || r.keterangan) || null;
            const isActive = normBool(r.is_active ?? r.status ?? r.aktif, true);
            const specs = { material: normStr(r.material), size: normStr(r.size), color: normStr(r.color), finishing: normStr(r.finishing) };
            if (!code) { preview.push(err(rowNum,code,'kode_produk/product_code wajib diisi')); continue; }
            const key='prd:'+code.toLowerCase(); if (seen.has(key)) { preview.push(err(rowNum,code,'Duplikat kode_produk di file import')); continue; } seen.add(key);
            if ([price,stock,minStock,standardCost,quarantineStock,allocatedStock].some(v=>Number.isNaN(v))) { preview.push(err(rowNum,code,'harga_jual/stok_minimum/hpp_standar/stok_saat_ini/stok_karantina/stok_alokasi harus angka')); continue; }
            if ((price??0) < 0 || (stock??0) < 0 || (minStock??0) < 0 || (standardCost??0) < 0 || (quarantineStock??0) < 0 || (allocatedStock??0) < 0) { preview.push(err(rowNum,code,'Nilai angka tidak boleh negatif')); continue; }
            const existing = byProduct.get(code.toLowerCase());
            if (!existing) {
              if (!name || !unit) { preview.push(err(rowNum,code,'Produk baru wajib isi nama_produk dan satuan')); continue; }
              preview.push(ok(rowNum,code,'INSERT','Produk baru akan dibuat', { product_code:code,name,category,unit,base_selling_price:price??0,min_stock_threshold:minStock??0,standard_cost:standardCost??0,notes,is_active:isActive==null?true:!!isActive,current_stock:stock??0,quarantine_stock:quarantineStock??0,allocated_stock:allocatedStock??0,specs }));
            } else {
              const newStock = stock==null ? null : Number(stock);
              const diff = newStock==null ? 0 : (newStock - Number(existing.currentStock));
              preview.push(ok(rowNum,code,'UPDATE','Produk existing akan diupdate' + (newStock!=null && diff!==0 ? (' (stok ' + existing.currentStock + ' -> ' + newStock + ')') : ''), { product_code:code,name:name||existing.name,category:category ?? (existing as any).category ?? null,unit:unit||existing.unit,base_selling_price:price??Number(existing.baseSellingPrice),min_stock_threshold:minStock??Number((existing as any).minStockThreshold||0),standard_cost:standardCost??Number((existing as any).standardCost||0),notes:notes ?? (existing as any).notes ?? null,is_active:isActive==null?((existing as any).isActive ?? true):!!isActive,current_stock:newStock,quarantine_stock:quarantineStock,allocated_stock:allocatedStock,specs,stockDiff:diff }));
            }
          } else if (entity === 'bom') {
            const pcode = normStr(r.product_code); const scode = normStr(r.sku_code);
            const qty = normNum(r.qty_per_unit); const waste = normNum(String(r.waste_allowance_pct).replace('%',''));
            if (!pcode || !scode) { preview.push(err(rowNum, pcode+'+'+scode, 'product_code dan sku_code wajib diisi')); continue; }
            const key='bom:'+pcode.toLowerCase()+'::'+scode.toLowerCase(); if (seen.has(key)) { preview.push(err(rowNum,pcode+'+'+scode,'Duplikat kombinasi product_code+sku_code di file')); continue; } seen.add(key);
            const prod = byProduct.get(pcode.toLowerCase()); const bhn = bySku.get(scode.toLowerCase());
            if (!prod) { preview.push(err(rowNum,pcode+'+'+scode,'product_code "' + pcode + '" tidak ditemukan di master_produk')); continue; }
            if (!bhn) { preview.push(err(rowNum,pcode+'+'+scode,'sku_code "' + scode + '" tidak ditemukan di master_bahan')); continue; }
            if (qty==null || Number.isNaN(qty) || qty <= 0) { preview.push(err(rowNum,pcode+'+'+scode,'qty_per_unit wajib dan harus > 0')); continue; }
            if (Number.isNaN(waste) || (waste??0) < 0) { preview.push(err(rowNum,pcode+'+'+scode,'waste_allowance_pct tidak valid')); continue; }
            const existing = byBom.get(String(prod.id)+'::'+String(bhn.id));
            preview.push(ok(rowNum,pcode+' + '+scode, existing?'UPDATE':'INSERT', existing?'BOM existing akan diupdate':'BOM baru akan ditambahkan', { product_id:prod.id,bahan_id:bhn.id,product_code:pcode,sku_code:scode,qty_per_unit:qty,waste_allowance_pct:waste??0 }));
          } else if (entity === 'machines') {
            const code = normStr(r.machine_code); const name = normStr(r.name); const category = normStr(r.category).toUpperCase(); const status = normStr(r.status).toUpperCase() || 'IDLE';
            if (!code) { preview.push(err(rowNum,code,'machine_code wajib diisi')); continue; }
            const key='m:'+code.toLowerCase(); if (seen.has(key)) { preview.push(err(rowNum,code,'Duplikat machine_code di file')); continue; } seen.add(key);
            const existing = byMachine.get(code.toLowerCase());
            if (!existing && (!name || !category)) { preview.push(err(rowNum,code,'Mesin baru wajib isi name,category')); continue; }
            if (category && !['OFFSET','DIGITAL','FINISHING'].includes(category)) { preview.push(err(rowNum,code,'category tidak valid')); continue; }
            if (status && !['IDLE','RUNNING','MAINTENANCE'].includes(status)) { preview.push(err(rowNum,code,'status tidak valid')); continue; }
            preview.push(ok(rowNum,code, existing?'UPDATE':'INSERT', existing?'Mesin existing akan diupdate':'Mesin baru akan dibuat', { machine_code:code,name:name||(existing?.name||''),category:category||(existing?.category||'OFFSET'),status:status||existing?.status||'IDLE' }));
          } else if (entity === 'customers') {
            const code = normStr(r.customer_code); const name = normStr(r.name); const npwp = normStr(r.npwp)||null; const address = normStr(r.address)||null; const terms = normInt(r.payment_terms_days); const isWms = normBool(r.is_wms_entity, false);
            if (!code) { preview.push(err(rowNum,code,'customer_code wajib diisi')); continue; }
            const key='c:'+code.toLowerCase(); if (seen.has(key)) { preview.push(err(rowNum,code,'Duplikat customer_code di file')); continue; } seen.add(key);
            const existing = byCustomer.get(code.toLowerCase());
            if (!existing && !name) { preview.push(err(rowNum,code,'Customer baru wajib isi name')); continue; }
            if (Number.isNaN(terms) || (terms??0) < 0) { preview.push(err(rowNum,code,'payment_terms_days tidak valid')); continue; }
            preview.push(ok(rowNum,code, existing?'UPDATE':'INSERT', existing?'Customer existing akan diupdate':'Customer baru akan dibuat', { customer_code:code,name:name||(existing?.name||''),npwp,address,payment_terms_days:terms??existing?.paymentTermsDays??30,is_wms_entity:!!isWms }));
          } else if (entity === 'suppliers') {
            const code = normStr(r.supplier_code); const name = normStr(r.name); const npwp = normStr(r.npwp)||null; const phone = normStr(r.phone)||null; const terms = normInt(r.payment_terms_days);
            if (!code) { preview.push(err(rowNum,code,'supplier_code wajib diisi')); continue; }
            const key='s:'+code.toLowerCase(); if (seen.has(key)) { preview.push(err(rowNum,code,'Duplikat supplier_code di file')); continue; } seen.add(key);
            const existing = bySupplier.get(code.toLowerCase());
            if (!existing && !name) { preview.push(err(rowNum,code,'Supplier baru wajib isi name')); continue; }
            if (Number.isNaN(terms) || (terms??0) < 0) { preview.push(err(rowNum,code,'payment_terms_days tidak valid')); continue; }
            preview.push(ok(rowNum,code, existing?'UPDATE':'INSERT', existing?'Supplier existing akan diupdate':'Supplier baru akan dibuat', { supplier_code:code,name:name||(existing?.name||''),npwp,phone,payment_terms_days:terms??existing?.paymentTermsDays??30 }));
          } else if (entity === 'coa') {
            const code = normStr(r.account_code || r.kode_akun);
            const name = normStr(r.account_name || r.nama_akun);
            const rawType = normStr(r.account_type || r.kelompok).toUpperCase();
            const subCategory = normStr(r.sub_category || r.sub_kelompok) || null;
            const rawNb = normStr(r.normal_balance || r.saldo_normal).toUpperCase();
            const isActive = normBool(r.is_active ?? r.aktif, true);
            const typeMap: Record<string,string> = { AKTIVA:'ASSET', ASET:'ASSET', ASSET:'ASSET', LIABILITAS:'LIABILITY', KEWAJIBAN:'LIABILITY', HUTANG:'LIABILITY', UTANG:'LIABILITY', LIABILITY:'LIABILITY', EKUITAS:'EQUITY', MODAL:'EQUITY', EQUITY:'EQUITY', PENDAPATAN:'REVENUE', REVENUE:'REVENUE', HPP:'COGS', 'HARGA POKOK PENJUALAN':'COGS', COGS:'COGS', BEBAN:'EXPENSE', 'BEBAN OPERASIONAL':'EXPENSE', 'BIAYA PRODUKSI':'EXPENSE', 'BIAYA OPERASIONAL':'EXPENSE', 'BIAYA NON OPERASIONAL':'EXPENSE', EXPENSE:'EXPENSE' };
            const nbMap: Record<string,string> = { DEBIT:'DEBIT', D:'DEBIT', KREDIT:'CREDIT', CREDIT:'CREDIT', K:'CREDIT' };
            const type = rawType ? (typeMap[rawType] || rawType) : '';
            const nb = rawNb ? (nbMap[rawNb] || rawNb) : '';
            if (!code) { preview.push(err(rowNum,code,'account_code/kode_akun wajib diisi')); continue; }
            const key='coa:'+code.toLowerCase(); if (seen.has(key)) { preview.push(err(rowNum,code,'Duplikat account_code di file')); continue; } seen.add(key);
            const existing = byCoa.get(code.toLowerCase());
            if (!existing && (!name || !type || !nb)) { preview.push(err(rowNum,code,'COA baru wajib isi nama_akun,kelompok,saldo_normal')); continue; }
            if (type && !['ASSET','LIABILITY','EQUITY','REVENUE','COGS','EXPENSE'].includes(type)) { preview.push(err(rowNum,code,'kelompok/account_type tidak valid: ' + rawType)); continue; }
            if (nb && !['DEBIT','CREDIT'].includes(nb)) { preview.push(err(rowNum,code,'saldo_normal/normal_balance tidak valid: ' + rawNb)); continue; }
            preview.push(ok(rowNum,code, existing?'UPDATE':'INSERT', existing?'COA existing akan diupdate':'COA baru akan dibuat', { account_code:code,account_name:name||(existing?.accountName||''),account_type:type||(existing?.accountType||'ASSET'),sub_category:subCategory ?? ((existing as any)?.subCategory ?? null),normal_balance:nb||(existing?.normalBalance||'DEBIT'),is_active:isActive==null?(existing?.isActive??true):!!isActive }));
          } else if (entity === 'wms_orders') {
            const po = normStr(r.wms_po_number); const client = normStr(r.client_name); const pcode = normStr(r.product_code);
            const itemName = normStr(r.item_name); const qty = normInt(r.quantity_ordered); const unit = normStr(r.unit); const price = normNum(r.unit_price); const deadline = normDate(r.deadline);
            if (!po) { preview.push(err(rowNum,po,'wms_po_number wajib diisi')); continue; }
            const key='po:'+po.toLowerCase(); if (seen.has(key)) { preview.push(err(rowNum,po,'Duplikat wms_po_number di file')); continue; } seen.add(key);
            const existing = byPo.get(po.toLowerCase());
            const prod = pcode ? byProduct.get(pcode.toLowerCase()) : null;
            if (pcode && !prod) { preview.push(err(rowNum,po,'product_code "' + pcode + '" tidak ditemukan')); continue; }
            if (!existing) {
              if (!client || !itemName || !qty || !unit) { preview.push(err(rowNum,po,'Order baru wajib isi client_name,item_name,quantity_ordered,unit')); continue; }
              if (!Number.isFinite(qty) || (qty as number) <= 0) { preview.push(err(rowNum,po,'quantity_ordered harus integer > 0')); continue; }
              if (Number.isNaN(price) || (price??0) < 0) { preview.push(err(rowNum,po,'unit_price tidak valid')); continue; }
              if (deadline === 'INVALID') { preview.push(err(rowNum,po,'Format deadline tidak valid (gunakan YYYY-MM-DD)')); continue; }
              preview.push(ok(rowNum,po,'INSERT','Order WMS baru akan dibuat', { wms_po_number:po,client_name:client,product_code:pcode||null,produk_id:prod?.id||null,item_name:itemName,quantity_ordered:qty,unit,unit_price:price??0,deadline: deadline instanceof Date ? deadline.toISOString() : null }));
            } else {
              if (existing.productionStatus !== 'NEW_FROM_WMS') { preview.push(err(rowNum,po,'Order sudah berjalan (' + existing.productionStatus + '), update massal ditolak. Hanya NEW_FROM_WMS.')); continue; }
              if (qty!=null && (!Number.isFinite(qty) || (qty as number) <= 0)) { preview.push(err(rowNum,po,'quantity_ordered harus integer > 0')); continue; }
              if (Number.isNaN(price) || (price??0) < 0) { preview.push(err(rowNum,po,'unit_price tidak valid')); continue; }
              if (deadline === 'INVALID') { preview.push(err(rowNum,po,'Format deadline tidak valid')); continue; }
              preview.push(ok(rowNum,po,'UPDATE','Order WMS existing akan diupdate', { wms_po_number:po,client_name:client||existing.clientName,product_code:pcode||null,produk_id:prod?.id||existing.produkId,item_name:itemName||existing.itemName,quantity_ordered:qty??existing.quantityOrdered,unit:unit||existing.unit,unit_price:price??Number(existing.unitPrice),deadline: deadline instanceof Date ? deadline.toISOString() : (existing.deadline ? new Date(existing.deadline).toISOString() : null) }));
            }
          } else if (entity === 'internal_spk') {
            const pcode = normStr(r.product_code);
            const targetQty = normInt(r.target_qty ?? r.quantity_ordered);
            const deadline = normDate(r.deadline);
            const notes = normStr(r.notes) || null;
            if (!pcode) { preview.push(err(rowNum,pcode,'product_code wajib diisi')); continue; }
            const key='spk-stok:'+pcode.toLowerCase()+':'+rowNum; seen.add(key);
            const prod = byProduct.get(pcode.toLowerCase());
            if (!prod) { preview.push(err(rowNum,pcode,'product_code "' + pcode + '" tidak ditemukan')); continue; }
            if (targetQty==null || Number.isNaN(targetQty) || (targetQty as number) <= 0) { preview.push(err(rowNum,pcode,'Target Qty harus bilangan bulat > 0')); continue; }
            if (deadline === 'INVALID') { preview.push(err(rowNum,pcode,'Format deadline tidak valid (gunakan YYYY-MM-DD)')); continue; }
            preview.push(ok(rowNum,pcode,'INSERT','SPK target stok internal akan dibuat untuk ' + prod.name, { product_code:pcode, produk_id:prod.id, item_name:prod.name, unit:prod.unit, target_qty:targetQty, deadline: deadline instanceof Date ? deadline.toISOString() : null, notes }));
          } else if (entity === 'jurnal_saldo_awal') {
            const refNo = normStr(r.reference_no || r.no_referensi);
            const tanggal = normDate(r.tanggal);
            const accountCode = normStr(r.account_code || r.kode_akun);
            const description = normStr(r.description || r.keterangan);
            const debit = normNum(r.debit);
            const credit = normNum(r.credit ?? r.kredit);
            if (!refNo) { preview.push(err(rowNum, refNo, 'No Referensi wajib diisi')); continue; }
            if (tanggal === 'INVALID') { preview.push(err(rowNum, refNo, 'Format tanggal tidak valid (gunakan YYYY-MM-DD)')); continue; }
            if (!tanggal) { preview.push(err(rowNum, refNo, 'Tanggal wajib diisi')); continue; }
            if (!accountCode) { preview.push(err(rowNum, refNo, 'Kode Akun wajib diisi')); continue; }
            const akun = byCoa.get(accountCode.toLowerCase()) || resolveCoaAccount(dbCoa as any, accountCode);
            if (!akun) { preview.push(err(rowNum, refNo, 'Kode Akun "' + accountCode + '" tidak ditemukan di COA')); continue; }
            if (Number.isNaN(debit) || Number.isNaN(credit)) { preview.push(err(rowNum, refNo, 'Debit/Kredit harus angka')); continue; }
            const d = Number(debit || 0); const c = Number(credit || 0);
            if (d < 0 || c < 0) { preview.push(err(rowNum, refNo, 'Debit/Kredit tidak boleh negatif')); continue; }
            if (d === 0 && c === 0) { preview.push(err(rowNum, refNo, 'Salah satu Debit atau Kredit harus > 0')); continue; }
            if (d > 0 && c > 0) { preview.push(err(rowNum, refNo, 'Satu baris tidak boleh memiliki Debit dan Kredit sekaligus')); continue; }
            preview.push(ok(rowNum, refNo + ' / ' + accountCode, 'INSERT', 'Baris jurnal akan diposting', { reference_no: refNo, tanggal: (tanggal as Date).toISOString().slice(0,10), account_code: accountCode, coa_id: (akun as any).id, description: description || ('Saldo awal / jurnal ' + refNo), debit: d, credit: c }));
          }
        } catch (e:any) {
          preview.push(err(rowNum, '', 'Gagal memproses baris: ' + (e?.message||'unknown')));
        }
      }

      let balanceError: string | null = null;
      if (entity === 'jurnal_saldo_awal') {
        const valid = preview.filter((r:any)=>r.status!=='ERROR');
        const totalDebit = valid.reduce((sum:number,r:any)=> sum + Number(r.normalized?.debit||0), 0);
        const totalCredit = valid.reduce((sum:number,r:any)=> sum + Number(r.normalized?.credit||0), 0);
        if (valid.length > 0 && Math.abs(totalDebit - totalCredit) > 0.01) {
          balanceError = 'Total Debit (' + totalDebit.toFixed(2) + ') harus sama dengan Total Kredit (' + totalCredit.toFixed(2) + ')';
          preview.push({ rowNum: 0, key: 'BALANCE', status:'ERROR', message: balanceError, normalized: null });
        }
      }

      const summary = {
        total: preview.length,
        insert: preview.filter((r:any)=>r.status==='INSERT').length,
        update: preview.filter((r:any)=>r.status==='UPDATE').length,
        error: preview.filter((r:any)=>r.status==='ERROR').length,
        valid: preview.filter((r:any)=>r.status!=='ERROR').length,
      };

      if (m === 'PREVIEW') {
        return NextResponse.json({ success:true, mode:'PREVIEW', entity, summary, rows: preview, balanceError });
      }

      if (balanceError) return badRequest(balanceError);
      const validRows = preview.filter((r:any)=>r.status!=='ERROR');
      const result = await db.transaction(async (tx) => {
        let inserted=0, updated=0;
        for (const row of validRows) {
          const n = row.normalized || {};
          if (entity === 'users') {
            const existing = byEmail.get(String(n.email).toLowerCase());
            const orig = rows.find((rr:any)=>Number(rr.__rowNum||0)===Number(row.rowNum));
            const rawPass = normStr(orig?.password);
            if (!existing) {
              const passwordHash = await hashPassword(String(rawPass || 'password123'));
              await tx.insert(users).values({ name:n.name, email:String(n.email).toLowerCase(), passwordHash, role:n.role, isActive: !!n.isActive });
              inserted++;
            } else {
              const patch:any = { name:n.name || existing.name, role:n.role || existing.role, isActive: typeof n.isActive==='boolean'?n.isActive:existing.isActive };
              if (rawPass) patch.passwordHash = await hashPassword(rawPass);
              await tx.update(users).set(patch).where(eq(users.id, existing.id));
              updated++;
            }
          } else if (entity === 'bahan') {
            const existing = bySku.get(String(n.sku_code).toLowerCase());
            if (!existing) {
              const [b] = await tx.insert(masterBahan).values({ skuCode:n.sku_code, name:n.name, category:n.category, unit:n.unit, rackLocation:n.rack_location||null, minStockThreshold:String(Number(n.min_stock_threshold||0)), movingAvgCost:String(Number(n.moving_avg_cost||0)), currentStock:String(Number(n.current_stock||0)), notes: n.notes || null, isActive: typeof n.is_active==='boolean' ? n.is_active : true }).returning();
              const initQty = Number(n.current_stock||0); const initCost = Number(n.moving_avg_cost||0);
              if (initQty > 0) {
                await tx.insert(inventoryLedger).values({ itemType:'RAW_MATERIAL', bahanId:b.id, movementType:'SALDO_AWAL', referenceNo:'IMPORT-INIT-'+b.skuCode, qtyIn:String(initQty.toFixed(2)), qtyOut:'0.00', balanceQty:String(initQty.toFixed(2)), unitCost:String(initCost.toFixed(2)), totalValue:String((initQty*initCost).toFixed(2)), createdBy: session.id });
              }
              inserted++;
            } else {
              const patch:any = { skuCode:n.sku_code, name:n.name, category:n.category, unit:n.unit, rackLocation:n.rack_location ?? existing.rackLocation, minStockThreshold:String(Number(n.min_stock_threshold ?? existing.minStockThreshold)), movingAvgCost:String(Number(n.moving_avg_cost ?? existing.movingAvgCost)), notes: n.notes ?? (existing as any).notes ?? null, isActive: typeof n.is_active==='boolean' ? n.is_active : ((existing as any).isActive ?? true) };
              const newStock = n.current_stock==null ? null : Number(n.current_stock);
              if (newStock != null && Number(newStock) !== Number(existing.currentStock)) {
                const diff = newStock - Number(existing.currentStock);
                const unitCost = Number(n.moving_avg_cost ?? existing.movingAvgCost);
                patch.currentStock = String(newStock.toFixed(2));
                await tx.insert(inventoryLedger).values({ itemType:'RAW_MATERIAL', bahanId:existing.id, movementType:'ADJUSTMENT_SO', referenceNo:'IMPORT-ADJ-'+existing.skuCode+'-'+Date.now().toString().slice(-6), qtyIn: diff>0?String(diff.toFixed(2)):'0.00', qtyOut: diff<0?String(Math.abs(diff).toFixed(2)):'0.00', balanceQty:String(newStock.toFixed(2)), unitCost:String(unitCost.toFixed(2)), totalValue:String((Math.abs(diff)*unitCost).toFixed(2)), createdBy: session.id });
              }
              await tx.update(masterBahan).set(patch).where(eq(masterBahan.id, existing.id));
              updated++;
            }
          } else if (entity === 'produk') {
            const existing = byProduct.get(String(n.product_code).toLowerCase());
            const mergedSpecs = { ...((existing?.defaultSpecs as any) || {}) };
            for (const k of ['material','size','color','finishing']) { const val = normStr((n.specs||{})[k]); if (val) mergedSpecs[k] = val; else if (mergedSpecs[k] == null) mergedSpecs[k] = ''; }
            if (!existing) {
              const stdCost = Number(n.standard_cost||0);
              const [p] = await tx.insert(masterProduk).values({ productCode:n.product_code, name:n.name, category:n.category||null, unit:n.unit, baseSellingPrice:String(Number(n.base_selling_price||0)), minStockThreshold:String(Number(n.min_stock_threshold||0)), standardCost:String(stdCost.toFixed(2)), notes:n.notes||null, isActive: typeof n.is_active==='boolean'?n.is_active:true, defaultSpecs: mergedSpecs, currentStock:String(Number(n.current_stock||0)), quarantineStock:String(Number(n.quarantine_stock||0)), allocatedStock:String(Number(n.allocated_stock||0)), avgCost:String(stdCost.toFixed(2)) }).returning();
              const initQty = Number(n.current_stock||0);
              if (initQty > 0) {
                await tx.insert(inventoryLedger).values({ itemType:'FINISHED_GOOD', produkId:p.id, movementType:'SALDO_AWAL', referenceNo:'IMPORT-INIT-'+p.productCode, qtyIn:String(initQty.toFixed(2)), qtyOut:'0.00', balanceQty:String(initQty.toFixed(2)), unitCost:String(Number(n.standard_cost || n.base_selling_price||0).toFixed(2)), totalValue:String((initQty*Number(n.standard_cost || n.base_selling_price||0)).toFixed(2)), createdBy: session.id });
              }
              inserted++;
            } else {
              const nextStandardCost = Number(n.standard_cost ?? (existing as any).standardCost ?? 0);
              const patch:any = { productCode:n.product_code, name:n.name, category:n.category ?? (existing as any).category ?? null, unit:n.unit, baseSellingPrice:String(Number(n.base_selling_price ?? existing.baseSellingPrice)), minStockThreshold:String(Number(n.min_stock_threshold ?? (existing as any).minStockThreshold ?? 0)), standardCost:String(nextStandardCost.toFixed(2)), notes:n.notes ?? (existing as any).notes ?? null, isActive: typeof n.is_active==='boolean'?n.is_active:((existing as any).isActive ?? true), defaultSpecs: mergedSpecs };
              if (Number((existing as any).avgCost || 0) <= 0 && nextStandardCost > 0) {
                patch.avgCost = String(nextStandardCost.toFixed(2));
              }
              const newStock = n.current_stock==null ? null : Number(n.current_stock);
              if (newStock != null && Number(newStock) !== Number(existing.currentStock)) {
                const diff = newStock - Number(existing.currentStock);
                patch.currentStock = String(newStock.toFixed(2));
                await tx.insert(inventoryLedger).values({ itemType:'FINISHED_GOOD', produkId:existing.id, movementType:'ADJUSTMENT_SO', referenceNo:'IMPORT-ADJ-'+existing.productCode+'-'+Date.now().toString().slice(-6), qtyIn: diff>0?String(diff.toFixed(2)):'0.00', qtyOut: diff<0?String(Math.abs(diff).toFixed(2)):'0.00', balanceQty:String(newStock.toFixed(2)), unitCost:String(Number(n.standard_cost ?? (existing as any).standardCost ?? n.base_selling_price ?? existing.baseSellingPrice).toFixed(2)), totalValue:String((Math.abs(diff)*Number(n.standard_cost ?? (existing as any).standardCost ?? n.base_selling_price ?? existing.baseSellingPrice)).toFixed(2)), createdBy: session.id });
              }
              const newQuarantine = n.quarantine_stock==null ? null : Number(n.quarantine_stock);
              if (newQuarantine != null && Number(newQuarantine) !== Number((existing as any).quarantineStock || 0)) {
                const diffQ = newQuarantine - Number((existing as any).quarantineStock || 0);
                patch.quarantineStock = String(newQuarantine.toFixed(2));
                await tx.insert(inventoryLedger).values({ itemType:'FINISHED_GOOD', produkId:existing.id, movementType:'ADJUSTMENT_SO', stockBucket:'QUARANTINE', referenceNo:'IMPORT-ADJ-Q-'+existing.productCode+'-'+Date.now().toString().slice(-6), qtyIn: diffQ>0?String(diffQ.toFixed(2)):'0.00', qtyOut: diffQ<0?String(Math.abs(diffQ).toFixed(2)):'0.00', balanceQty:String(newQuarantine.toFixed(2)), unitCost:String(Number(n.standard_cost ?? (existing as any).standardCost ?? n.base_selling_price ?? existing.baseSellingPrice).toFixed(2)), totalValue:String((Math.abs(diffQ)*Number(n.standard_cost ?? (existing as any).standardCost ?? n.base_selling_price ?? existing.baseSellingPrice)).toFixed(2)), createdBy: session.id });
              }
              const newAllocated = n.allocated_stock==null ? null : Number(n.allocated_stock);
              if (newAllocated != null && Number(newAllocated) !== Number((existing as any).allocatedStock || 0)) {
                const diffA = newAllocated - Number((existing as any).allocatedStock || 0);
                patch.allocatedStock = String(newAllocated.toFixed(2));
                await tx.insert(inventoryLedger).values({ itemType:'FINISHED_GOOD', produkId:existing.id, movementType:'ADJUSTMENT_SO', stockBucket:'ALLOCATED', referenceNo:'IMPORT-ADJ-A-'+existing.productCode+'-'+Date.now().toString().slice(-6), qtyIn: diffA>0?String(diffA.toFixed(2)):'0.00', qtyOut: diffA<0?String(Math.abs(diffA).toFixed(2)):'0.00', balanceQty:String(newAllocated.toFixed(2)), unitCost:String(Number(n.standard_cost ?? (existing as any).standardCost ?? n.base_selling_price ?? existing.baseSellingPrice).toFixed(2)), totalValue:String((Math.abs(diffA)*Number(n.standard_cost ?? (existing as any).standardCost ?? n.base_selling_price ?? existing.baseSellingPrice)).toFixed(2)), createdBy: session.id });
              }
              await tx.update(masterProduk).set(patch).where(eq(masterProduk.id, existing.id));
              updated++;
            }
          } else if (entity === 'bom') {
            const existing = byBom.get(String(n.product_id)+'::'+String(n.bahan_id));
            if (!existing) {
              await tx.insert(masterStandarProduk).values({ productId:n.product_id, bahanId:n.bahan_id, qtyPerUnit:String(Number(n.qty_per_unit)), wasteAllowancePct:String(Number(n.waste_allowance_pct||0)) });
              inserted++;
            } else {
              await tx.update(masterStandarProduk).set({ qtyPerUnit:String(Number(n.qty_per_unit)), wasteAllowancePct:String(Number(n.waste_allowance_pct||0)) }).where(eq(masterStandarProduk.id, existing.id));
              updated++;
            }
          } else if (entity === 'machines') {
            const existing = byMachine.get(String(n.machine_code).toLowerCase());
            if (!existing) { await tx.insert(machines).values({ machineCode:n.machine_code, name:n.name, category:n.category, status:n.status||'IDLE' }); inserted++; }
            else { await tx.update(machines).set({ machineCode:n.machine_code, name:n.name, category:n.category||existing.category, status:n.status||existing.status }).where(eq(machines.id, existing.id)); updated++; }
          } else if (entity === 'customers') {
            const existing = byCustomer.get(String(n.customer_code).toLowerCase());
            if (!existing) { await tx.insert(masterCustomer).values({ customerCode:n.customer_code, name:n.name, npwp:n.npwp||null, address:n.address||null, paymentTermsDays:Number(n.payment_terms_days||30), isWmsEntity: !!n.is_wms_entity }); inserted++; }
            else { await tx.update(masterCustomer).set({ customerCode:n.customer_code, name:n.name, npwp:n.npwp??existing.npwp, address:n.address??existing.address, paymentTermsDays:Number(n.payment_terms_days ?? existing.paymentTermsDays), isWmsEntity: !!n.is_wms_entity }).where(eq(masterCustomer.id, existing.id)); updated++; }
          } else if (entity === 'suppliers') {
            const existing = bySupplier.get(String(n.supplier_code).toLowerCase());
            if (!existing) { await tx.insert(masterSupplier).values({ supplierCode:n.supplier_code, name:n.name, npwp:n.npwp||null, phone:n.phone||null, paymentTermsDays:Number(n.payment_terms_days||30) }); inserted++; }
            else { await tx.update(masterSupplier).set({ supplierCode:n.supplier_code, name:n.name, npwp:n.npwp??existing.npwp, phone:n.phone??existing.phone, paymentTermsDays:Number(n.payment_terms_days ?? existing.paymentTermsDays) }).where(eq(masterSupplier.id, existing.id)); updated++; }
          } else if (entity === 'coa') {
            const existing = byCoa.get(String(n.account_code).toLowerCase());
            if (!existing) { await tx.insert(coa).values({ accountCode:n.account_code, accountName:n.account_name, accountType:n.account_type, subCategory: n.sub_category || null, normalBalance:n.normal_balance, isActive: typeof n.is_active==='boolean'?n.is_active:true }); inserted++; }
            else { await tx.update(coa).set({ accountCode:n.account_code, accountName:n.account_name, accountType:n.account_type||existing.accountType, subCategory: n.sub_category ?? (existing as any).subCategory ?? null, normalBalance:n.normal_balance||existing.normalBalance, isActive: typeof n.is_active==='boolean'?n.is_active:existing.isActive }).where(eq(coa.id, existing.id)); updated++; }
          } else if (entity === 'wms_orders') {
            const existing = byPo.get(String(n.wms_po_number).toLowerCase());
            if (!existing) {
              await tx.insert(wmsOrders).values({ wmsPoNumber:n.wms_po_number, clientName:n.client_name, produkId:n.produk_id||null, itemName:n.item_name, quantityOrdered:Number(n.quantity_ordered), unit:n.unit, unitPrice:String(Number(n.unit_price||0)), deadline: n.deadline ? new Date(n.deadline) : null, specifications: {}, productionStatus:'NEW_FROM_WMS', billingStatus:'UNBILLED' });
              inserted++;
            } else {
              await tx.update(wmsOrders).set({ clientName:n.client_name, produkId:n.produk_id||existing.produkId, itemName:n.item_name, quantityOrdered:Number(n.quantity_ordered), unit:n.unit, unitPrice:String(Number(n.unit_price ?? existing.unitPrice)), deadline: n.deadline ? new Date(n.deadline) : existing.deadline }).where(eq(wmsOrders.id, existing.id));
              updated++;
            }
          } else if (entity === 'internal_spk') {
            const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            let poNum = '';
            let exists = true;
            for (let attempt = 0; attempt < 20 && exists; attempt++) {
              poNum = `SPK-STOK-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;
              const [dup] = await tx.select({ id: wmsOrders.id }).from(wmsOrders).where(eq(wmsOrders.wmsPoNumber, poNum));
              exists = !!dup;
            }
            if (exists) throw new Error('Gagal membuat nomor SPK stok yang unik');
            await tx.insert(wmsOrders).values({ wmsPoNumber:poNum, clientName:'STOK INTERNAL MODULLAND', produkId:n.produk_id, itemName:n.item_name, quantityOrdered:Number(n.target_qty), unit:n.unit, unitPrice:'0', deadline: n.deadline ? new Date(n.deadline) : null, specifications:{ source:'INTERNAL_STOCK', imported:true, notes:n.notes||'' }, productionStatus:'NEW_FROM_WMS', billingStatus:'UNBILLED', orderType:'INTERNAL_STOCK' });
            inserted++;
          } else if (entity === 'jurnal_saldo_awal') {
            const journalNo = 'JU-IMP-' + Date.now().toString().slice(-8) + '-' + String(inserted+updated+1).padStart(3,'0');
            await tx.insert(jurnalUmum).values({
              journalNo,
              trxDate: String(n.tanggal),
              sourceModule: 'CASH',
              referenceNo: String(n.reference_no),
              coaId: String(n.coa_id),
              description: String(n.description || ('Saldo awal / jurnal ' + n.reference_no)),
              debit: String(Number(n.debit||0).toFixed(2)),
              credit: String(Number(n.credit||0).toFixed(2)),
              createdBy: session.id,
            });
            inserted++;
          }
        }
        return { inserted, updated };
      });

      return NextResponse.json({ success:true, mode:'COMMIT', entity, summary, committed: result, rows: preview });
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








