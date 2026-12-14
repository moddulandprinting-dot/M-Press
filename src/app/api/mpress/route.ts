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
import { canAccess, getSession } from '@/lib/auth';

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

    if (action === 'ASSIGN_SPK') {
      const { orderId, machineId, operatorId, taskStage } = body;
      if (!orderId || !machineId || !operatorId) return badRequest('orderId, machineId, operatorId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'NEW_FROM_WMS') throw new Error(`Order tidak bisa di-assign. Status saat ini: ${order.productionStatus}`);
        const [existingTask] = await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        if (existingTask) throw new Error('SPK untuk order ini sudah ada (double assign dicegah)');
        const [machine] = await tx.select().from(machines).where(eq(machines.id, machineId));
        if (!machine) throw new Error('Mesin tidak ditemukan');
        const [operator] = await tx.select().from(users).where(eq(users.id, operatorId));
        if (!operator || operator.role !== 'OPERATOR' || !operator.isActive) throw new Error('Operator tidak valid/aktif');
        const spkNumber = `SPK-${Date.now().toString().slice(-8)}`;
        await tx.insert(productionTasks).values({ spkNumber, orderId, taskStage: taskStage || 'PRINTING', assignedBy: session.id, operatorId, machineId });
        await tx.update(wmsOrders).set({ productionStatus: 'ASSIGNED' }).where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, 'NEW_FROM_WMS')));
        return { spkNumber };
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
    if (action === 'FINISH_TO_RACK') {
      const { taskId, orderId, machineId, actualQty, wasteQty, rackCode } = body;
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
        if (!['IN_PROGRESS', 'ON_HOLD'].includes(order.productionStatus)) throw new Error(`Order tidak bisa diselesaikan. Status saat ini: ${order.productionStatus}`);
        await tx.update(productionTasks).set({ completedAt: new Date(), actualQty: actual, wasteQty: waste, notes: `Disimpan di rak ${rackCode || 'FG-RAK-01'}` }).where(eq(productionTasks.id, taskId));
        const machineToUse = machineId || task.machineId;
        if (machineToUse) await tx.update(machines).set({ status: 'IDLE' }).where(eq(machines.id, machineToUse));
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
      const { orderId } = body;
      if (!orderId) return badRequest('orderId wajib diisi');
      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'READY_TO_SHIP') throw new Error(`Order belum siap kirim. Status: ${order.productionStatus}`);
        await tx.update(wmsOrders).set({ productionStatus: 'DELIVERED' }).where(eq(wmsOrders.id, orderId));
        await tx.insert(webhookLogs).values({ direction: 'OUTBOUND', wmsPoNumber: order.wmsPoNumber, eventType: 'ORDER_DELIVERED', payload: { wms_po_number: order.wmsPoNumber, production_status: 'DELIVERED', storage_rack_code: order.storageRackCode, delivered_at: new Date().toISOString() }, status: 'SUCCESS', httpCode: 200 });
        return { ok: true };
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
      const result = await db.transaction(async (tx) => {
        const soNo = `SO-${Date.now().toString().slice(-8)}`;
        const [so] = await tx.insert(stockOpnames).values({
          soNumber: soNo,
          soDate: new Date().toISOString().slice(0, 10),
          scope: scope || 'RAW_MATERIAL',
          status: 'IN_COUNTING',
          createdBy: session.id,
          notes: notes || 'Sesi Stock Opname',
        }).returning();
        return so;
      });
      return NextResponse.json({ success: true, so: result });
    }

    if (action === 'SUBMIT_STOCK_OPNAME') {
      const { bahanId, physicalQty, reason, soId } = body;
      if (!bahanId) return badRequest('bahanId wajib diisi');
      const phys = Number(physicalQty);
      if (!Number.isFinite(phys) || phys < 0) return badRequest('physicalQty tidak valid');
      const result = await db.transaction(async (tx) => {
        const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, bahanId));
        if (!bhn) throw new Error('Bahan tidak ditemukan');
        const sysQty = Number(bhn.currentStock);
        const diff = phys - sysQty;
        const unitCost = Number(bhn.movingAvgCost);
        const varianceVal = Math.abs(diff) * unitCost;
        let soNumber = `SO-${Date.now().toString().slice(-8)}`;
        let soRowId = soId as string | undefined;
        if (soRowId) {
          const [existingSo] = await tx.select().from(stockOpnames).where(eq(stockOpnames.id, soRowId));
          if (!existingSo) throw new Error('Sesi SO tidak ditemukan');
          soNumber = existingSo.soNumber;
        } else {
          const [so] = await tx.insert(stockOpnames).values({ soNumber, soDate: new Date().toISOString().slice(0, 10), scope: 'RAW_MATERIAL', status: 'PENDING_APPROVAL', createdBy: session.id, notes: reason || 'Stock Opname Harian Gudang' }).returning();
          soRowId = so.id;
        }
        await tx.insert(stockOpnameItems).values({ soId: soRowId!, itemType: 'RAW_MATERIAL', bahanId: bhn.id, rackLocation: bhn.rackLocation, systemQty: String(sysQty), physicalQty: String(phys), varianceQty: String(diff), unitCost: String(unitCost), varianceValue: String(varianceVal), reason });
        // keep as pending if session created, else auto approve for quick op
        if (!soId) {
          await tx.update(stockOpnames).set({ status: 'APPROVED', approvedBy: session.id }).where(eq(stockOpnames.id, soRowId!));
          if (diff !== 0) {
            await recordStockMovement(tx, { itemType: 'RAW_MATERIAL', bahanId: bhn.id, movementType: 'ADJUSTMENT_SO', referenceNo: soNumber, qtyIn: diff > 0 ? diff : 0, qtyOut: diff < 0 ? Math.abs(diff) : 0, unitCost, createdBy: session.id, allowNegative: false });
            await postAutoJournal(tx, { referenceNo: soNumber, sourceModule: 'STOCK_OPNAME', createdBy: session.id, lines: diff < 0 ? [
              { accountCode: '5205', description: `Selisih Kurang SO ${bhn.name}`, debit: varianceVal },
              { accountCode: '1141', description: `Penyesuaian Stok ${bhn.skuCode}`, credit: varianceVal },
            ] : [
              { accountCode: '1141', description: `Penyesuaian Lebih SO ${bhn.skuCode}`, debit: varianceVal },
              { accountCode: '5205', description: `Koreksi Selisih SO ${bhn.name}`, credit: varianceVal },
            ]});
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
        for (const item of items) {
          const diff = Number(item.varianceQty);
          const unitCost = Number(item.unitCost);
          const varianceVal = Math.abs(diff) * unitCost;
          if (diff !== 0 && item.bahanId) {
            // adjust stock from current system? use diff as delta
            await recordStockMovement(tx, { itemType: 'RAW_MATERIAL', bahanId: item.bahanId, movementType: 'ADJUSTMENT_SO', referenceNo: so.soNumber, qtyIn: diff > 0 ? diff : 0, qtyOut: diff < 0 ? Math.abs(diff) : 0, unitCost, createdBy: session.id, allowNegative: false });
            const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, item.bahanId));
            await postAutoJournal(tx, { referenceNo: so.soNumber, sourceModule: 'STOCK_OPNAME', createdBy: session.id, lines: diff < 0 ? [
              { accountCode: '5205', description: `Selisih Kurang SO ${bhn?.name || item.bahanId}`, debit: varianceVal },
              { accountCode: '1141', description: `Penyesuaian Stok ${bhn?.skuCode || ''}`, credit: varianceVal },
            ] : [
              { accountCode: '1141', description: `Penyesuaian Lebih SO ${bhn?.skuCode || ''}`, debit: varianceVal },
              { accountCode: '5205', description: `Koreksi Selisih SO ${bhn?.name || ''}`, credit: varianceVal },
            ]});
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

    return badRequest('Unknown action');
  } catch (error: any) {
    const msg = error?.message || 'Terjadi kesalahan';
    const status = msg === 'UNAUTHORIZED' ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
