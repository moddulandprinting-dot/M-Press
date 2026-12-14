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
      allOrders,
      allTasks,
      allWip,
      allLedger,
      allInvoices,
      allJurnal,
      allLogs,
      allSo,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(machines),
      db.select().from(coa),
      db.select().from(masterBahan),
      db.select().from(masterProduk),
      db.select().from(wmsOrders).orderBy(desc(wmsOrders.createdAt)),
      db.select().from(productionTasks),
      db.select().from(wipValuations),
      db.select().from(inventoryLedger).orderBy(desc(inventoryLedger.createdAt)).limit(50),
      db.select().from(invoices).orderBy(desc(invoices.issuedAt)),
      db.select().from(jurnalUmum).orderBy(desc(jurnalUmum.createdAt)).limit(60),
      db.select().from(webhookLogs).orderBy(desc(webhookLogs.createdAt)).limit(30),
      db.select().from(stockOpnames),
    ]);

    return NextResponse.json({
      session,
      users: allUsers.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.isActive })),
      machines: allMachines,
      coa: allCoa,
      bahan: allBahan,
      produk: allProduk,
      orders: allOrders,
      tasks: allTasks,
      wip: allWip,
      ledger: allLedger,
      invoices: allInvoices,
      jurnal: allJurnal,
      webhookLogs: allLogs,
      stockOpnames: allSo,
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

    // 1. SIMULASI WEBHOOK PO BARU DARI WMS GOOGLE SHEETS
    if (action === 'SIMULATE_WMS_PO') {
      const result = await db.transaction(async (tx) => {
        const rand = Math.floor(1000 + Math.random() * 9000);
        const poNum = `PO-WMS-202612-${rand}`;
        const [prod] = await tx.select().from(masterProduk).limit(1);

        const [order] = await tx
          .insert(wmsOrders)
          .values({
            wmsPoNumber: poNum,
            wmsApprovedAt: new Date(),
            clientName: body.clientName || 'WMS Cabang Denpasar',
            produkId: prod?.id,
            itemName: body.itemName || 'Modul Expro PU & LKS (Batch Baru)',
            quantityOrdered: Number(body.quantity || 1000),
            unit: 'Buku',
            unitPrice: '19000',
            specifications: {
              material: 'Cover AC 260gsm + Isi HVS 80gsm',
              size: 'A4',
              finishing: 'Laminasi Glossy + Jahit Kawat',
            },
            deadline: new Date(Date.now() + 3 * 86400000),
            productionStatus: 'NEW_FROM_WMS',
            billingStatus: 'UNBILLED',
          })
          .returning();

        await tx.insert(webhookLogs).values({
          direction: 'INBOUND',
          wmsPoNumber: poNum,
          eventType: 'PO_APPROVED',
          payload: { source: 'Google Sheets WMS (Simulasi)', wms_po_number: poNum, qty: order.quantityOrdered },
          status: 'SUCCESS',
          httpCode: 200,
        });

        return order;
      });
      return NextResponse.json({ success: true, order: result });
    }

    // 2. HOD: TERBITKAN SPK & ASSIGN KE MESIN + OPERATOR
    if (action === 'ASSIGN_SPK') {
      const { orderId, machineId, operatorId } = body;
      if (!orderId || !machineId || !operatorId) return badRequest('orderId, machineId, operatorId wajib diisi');

      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'NEW_FROM_WMS') {
          throw new Error(`Order tidak bisa di-assign. Status saat ini: ${order.productionStatus}`);
        }

        const [existingTask] = await tx.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
        if (existingTask) throw new Error('SPK untuk order ini sudah ada (double assign dicegah)');

        const [machine] = await tx.select().from(machines).where(eq(machines.id, machineId));
        if (!machine) throw new Error('Mesin tidak ditemukan');
        const [operator] = await tx.select().from(users).where(eq(users.id, operatorId));
        if (!operator || operator.role !== 'OPERATOR' || !operator.isActive) {
          throw new Error('Operator tidak valid/aktif');
        }

        const spkNumber = `SPK-${Date.now().toString().slice(-8)}`;
        await tx.insert(productionTasks).values({
          spkNumber,
          orderId,
          taskStage: 'PRINTING',
          assignedBy: session.id,
          operatorId,
          machineId,
        });

        await tx
          .update(wmsOrders)
          .set({ productionStatus: 'ASSIGNED' })
          .where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, 'NEW_FROM_WMS')));

        return { spkNumber };
      });

      return NextResponse.json({ success: true, ...result });
    }

    // 3. OPERATOR: MULAI CETAK (POTONG BAHAN BAKU BOM -> MASUK WIP + AUTO JOURNAL)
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
        if (order.productionStatus !== 'ASSIGNED') {
          throw new Error(`Order tidak bisa dimulai. Status saat ini: ${order.productionStatus}`);
        }

        await tx.update(productionTasks).set({ startedAt: new Date() }).where(eq(productionTasks.id, taskId));

        const machineToUse = machineId || task.machineId;
        if (machineToUse) {
          await tx.update(machines).set({ status: 'RUNNING' }).where(eq(machines.id, machineToUse));
        }

        const bomList = order.produkId
          ? await tx.select().from(masterStandarProduk).where(eq(masterStandarProduk.productId, order.produkId))
          : [];

        let totalMaterialCost = 0;

        if (bomList.length > 0) {
          for (const bom of bomList) {
            const [bhn] = await tx.select().from(masterBahan).where(eq(masterBahan.id, bom.bahanId));
            if (!bhn) throw new Error('Bahan BOM tidak ditemukan');
            const qtyNeeded = Number(bom.qtyPerUnit) * Number(order.quantityOrdered);
            const unitCost = Number(bhn.movingAvgCost);
            const { totalValue } = await recordStockMovement(tx, {
              itemType: 'RAW_MATERIAL',
              bahanId: bhn.id,
              orderId: order.id,
              movementType: 'OUT_PRODUCTION',
              referenceNo: order.wmsPoNumber,
              qtyOut: qtyNeeded,
              unitCost,
              createdBy: session.id,
            });
            totalMaterialCost += totalValue;
          }
        } else {
          // Fallback aman: ambil bahan pertama tapi tetap validasi stok cukup
          const [firstBahan] = await tx.select().from(masterBahan).limit(1);
          if (!firstBahan) throw new Error('Tidak ada bahan baku tersedia');
          const qtyNeeded = Number(order.quantityOrdered) * 2;
          const unitCost = Number(firstBahan.movingAvgCost);
          const { totalValue } = await recordStockMovement(tx, {
            itemType: 'RAW_MATERIAL',
            bahanId: firstBahan.id,
            orderId: order.id,
            movementType: 'OUT_PRODUCTION',
            referenceNo: order.wmsPoNumber,
            qtyOut: qtyNeeded,
            unitCost,
            createdBy: session.id,
          });
          totalMaterialCost += totalValue;
        }

        const batchNumber = `BATCH-${Date.now().toString().slice(-8)}`;
        await tx.insert(wipValuations).values({
          orderId: order.id,
          batchNumber,
          rawMaterialCost: String(totalMaterialCost.toFixed(2)),
          totalWipCost: String(totalMaterialCost.toFixed(2)),
          status: 'WIP_ACTIVE',
        });

        if (totalMaterialCost > 0) {
          await postAutoJournal(tx, {
            referenceNo: order.wmsPoNumber,
            sourceModule: 'WIP',
            createdBy: session.id,
            lines: [
              { accountCode: '1142', description: `Alokasi WIP Produksi ${order.wmsPoNumber}`, debit: totalMaterialCost },
              { accountCode: '1141', description: `Pemakaian Bahan Baku ${order.wmsPoNumber}`, credit: totalMaterialCost },
            ],
          });
        }

        await tx
          .update(wmsOrders)
          .set({ productionStatus: 'IN_PROGRESS' })
          .where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, 'ASSIGNED')));

        return { batchNumber, totalMaterialCost };
      });

      return NextResponse.json({ success: true, ...result });
    }

    // 4. OPERATOR: SELESAI CETAK & MASUK RAK PENYIMPANAN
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
        if (order.productionStatus !== 'IN_PROGRESS') {
          throw new Error(`Order tidak bisa diselesaikan. Status saat ini: ${order.productionStatus}`);
        }

        await tx
          .update(productionTasks)
          .set({
            completedAt: new Date(),
            actualQty: actual,
            wasteQty: waste,
            notes: `Disimpan di rak ${rackCode || 'FG-RAK-01'}`,
          })
          .where(eq(productionTasks.id, taskId));

        const machineToUse = machineId || task.machineId;
        if (machineToUse) {
          await tx.update(machines).set({ status: 'IDLE' }).where(eq(machines.id, machineToUse));
        }

        const [wip] = await tx.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
        const totalWip = wip ? Number(wip.totalWipCost) : actual * 5000;
        const unitCogs = totalWip / actual;

        if (wip) {
          await tx
            .update(wipValuations)
            .set({ unitCogs: String(unitCogs.toFixed(2)), status: 'TRANSFERRED_TO_FG', closedAt: new Date() })
            .where(eq(wipValuations.id, wip.id));
        }

        if (order.produkId) {
          await recordStockMovement(tx, {
            itemType: 'FINISHED_GOOD',
            produkId: order.produkId,
            orderId: order.id,
            movementType: 'IN_FINISHED_GOOD',
            referenceNo: order.wmsPoNumber,
            qtyIn: actual,
            unitCost: unitCogs,
            createdBy: session.id,
          });
        }

        await postAutoJournal(tx, {
          referenceNo: order.wmsPoNumber,
          sourceModule: 'PRODUCTION',
          createdBy: session.id,
          lines: [
            { accountCode: '1143', description: `Barang Jadi Siap Kirim (${rackCode || 'FG-RAK-01'}) - ${order.wmsPoNumber}`, debit: totalWip },
            { accountCode: '1142', description: `Penyelesaian WIP ${order.wmsPoNumber}`, credit: totalWip },
          ],
        });

        await tx
          .update(wmsOrders)
          .set({
            storageRackCode: rackCode || 'FG-RAK-01',
            productionStatus: 'READY_TO_SHIP',
            billingStatus: 'READY_TO_BILL',
          })
          .where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.productionStatus, 'IN_PROGRESS')));

        await tx.insert(webhookLogs).values({
          direction: 'OUTBOUND',
          wmsPoNumber: order.wmsPoNumber,
          eventType: 'ORDER_READY_TO_SHIP',
          payload: {
            wms_po_number: order.wmsPoNumber,
            production_status: 'READY_TO_SHIP',
            actual_qty: actual,
            storage_rack_code: rackCode || 'FG-RAK-01',
          },
          status: 'SUCCESS',
          httpCode: 200,
        });

        return { totalWip, unitCogs };
      });

      return NextResponse.json({ success: true, ...result });
    }

    // 5. FAT: TERBITKAN INVOICE & E-FAKTUR PAJAK
    if (action === 'CREATE_INVOICE') {
      const { orderId, nsfp, applyPph23 } = body;
      if (!orderId) return badRequest('orderId wajib diisi');

      const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
        if (!order) throw new Error('Order tidak ditemukan');
        if (order.productionStatus !== 'READY_TO_SHIP' || order.billingStatus !== 'READY_TO_BILL') {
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
        // Piutang bersih setelah potong PPh23 (PPh23 dicatat sebagai uang muka pajak dibayar dimuka)
        const piutangAmount = dpp + ppn - pph23;
        const invNo = `INV-MDL-${Date.now().toString().slice(-8)}`;

        await tx.insert(invoices).values({
          orderId: order.id,
          invoiceNumber: invNo,
          taxInvoiceNumber: nsfp || '010.000-26.00000001',
          dppAmount: String(dpp.toFixed(2)),
          ppnAmount: String(ppn.toFixed(2)),
          pph23Amount: String(pph23.toFixed(2)),
          totalAmount: String(piutangAmount.toFixed(2)),
          dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          issuedBy: session.id,
        });

        const cogsTotal = wip ? Number(wip.totalWipCost) : Math.round(dpp * 0.55);

        const journalLines = [
          { accountCode: '1121', description: `Piutang Usaha ${order.clientName} (${invNo})`, debit: piutangAmount },
          ...(pph23 > 0
            ? [{ accountCode: '1162', description: `PPh Pasal 23 Dibayar Dimuka (${invNo})`, debit: pph23 }]
            : []),
          { accountCode: '4101', description: `Pendapatan Cetak ${order.itemName}`, credit: dpp },
          { accountCode: '2131', description: `PPN Keluaran 11% (${invNo})`, credit: ppn },
          { accountCode: '5101', description: `HPP Produksi ${order.wmsPoNumber}`, debit: cogsTotal },
          { accountCode: '1143', description: `Pengeluaran Barang Jadi ${order.wmsPoNumber}`, credit: cogsTotal },
        ];

        await postAutoJournal(tx, {
          referenceNo: invNo,
          sourceModule: 'SALES',
          createdBy: session.id,
          lines: journalLines,
        });

        if (order.produkId) {
          await recordStockMovement(tx, {
            itemType: 'FINISHED_GOOD',
            produkId: order.produkId,
            orderId: order.id,
            movementType: 'OUT_DELIVERY',
            referenceNo: invNo,
            qtyOut: qtyBilled,
            unitCost: qtyBilled > 0 ? cogsTotal / qtyBilled : 0,
            createdBy: session.id,
          });
        }

        await tx
          .update(wmsOrders)
          .set({ productionStatus: 'DELIVERED', billingStatus: 'INVOICED' })
          .where(and(eq(wmsOrders.id, orderId), eq(wmsOrders.billingStatus, 'READY_TO_BILL')));

        return { invoiceNumber: invNo, dpp, ppn, pph23, totalAmount: piutangAmount };
      });

      return NextResponse.json({ success: true, ...result });
    }

    // 6. STOCK OPNAME (SO) CEPAT & JURNAL PENYESUAIAN SELISIH
    if (action === 'SUBMIT_STOCK_OPNAME') {
      const { bahanId, physicalQty, reason } = body;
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
        const soNo = `SO-${Date.now().toString().slice(-8)}`;

        const [so] = await tx
          .insert(stockOpnames)
          .values({
            soNumber: soNo,
            soDate: new Date().toISOString().slice(0, 10),
            scope: 'RAW_MATERIAL',
            status: 'APPROVED',
            createdBy: session.id,
            approvedBy: session.id,
            notes: reason || 'Stock Opname Harian Gudang',
          })
          .returning();

        await tx.insert(stockOpnameItems).values({
          soId: so.id,
          itemType: 'RAW_MATERIAL',
          bahanId: bhn.id,
          rackLocation: bhn.rackLocation,
          systemQty: String(sysQty),
          physicalQty: String(phys),
          varianceQty: String(diff),
          unitCost: String(unitCost),
          varianceValue: String(varianceVal),
          reason,
        });

        if (diff !== 0) {
          await recordStockMovement(tx, {
            itemType: 'RAW_MATERIAL',
            bahanId: bhn.id,
            movementType: 'ADJUSTMENT_SO',
            referenceNo: soNo,
            qtyIn: diff > 0 ? diff : 0,
            qtyOut: diff < 0 ? Math.abs(diff) : 0,
            unitCost,
            createdBy: session.id,
            allowNegative: false,
          });

          await postAutoJournal(tx, {
            referenceNo: soNo,
            sourceModule: 'STOCK_OPNAME',
            createdBy: session.id,
            lines:
              diff < 0
                ? [
                    { accountCode: '5205', description: `Selisih Kurang SO ${bhn.name}`, debit: varianceVal },
                    { accountCode: '1141', description: `Penyesuaian Stok ${bhn.skuCode}`, credit: varianceVal },
                  ]
                : [
                    { accountCode: '1141', description: `Penyesuaian Lebih SO ${bhn.skuCode}`, debit: varianceVal },
                    { accountCode: '5205', description: `Koreksi Selisih SO ${bhn.name}`, credit: varianceVal },
                  ],
          });
        }

        return { soNumber: soNo, diff, varianceVal };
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
