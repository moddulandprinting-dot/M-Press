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
import { desc, eq } from 'drizzle-orm';
import { postAutoJournal, recordStockMovement } from '@/lib/accounting-engine';

export async function GET() {
  try {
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
      users: allUsers,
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
    const body = await req.json();
    const { action } = body;

    // 1. SIMULASI WEBHOOK PO BARU DARI WMS GOOGLE SHEETS
    if (action === 'SIMULATE_WMS_PO') {
      const rand = Math.floor(1000 + Math.random() * 9000);
      const poNum = `PO-WMS-202612-${rand}`;
      const [prod] = await db.select().from(masterProduk).limit(1);

      const [order] = await db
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

      await db.insert(webhookLogs).values({
        direction: 'INBOUND',
        wmsPoNumber: poNum,
        eventType: 'PO_APPROVED',
        payload: { source: 'Google Sheets WMS', wms_po_number: poNum, qty: order.quantityOrdered },
        status: 'SUCCESS',
        httpCode: 200,
      });

      return NextResponse.json({ success: true, order });
    }

    // 2. HOD: TERBITKAN SPK & ASSIGN KE MESIN + OPERATOR
    if (action === 'ASSIGN_SPK') {
      const { orderId, machineId, operatorId, hodId } = body;
      const spkNumber = `SPK-${Date.now().toString().slice(-6)}`;

      await db.insert(productionTasks).values({
        spkNumber,
        orderId,
        taskStage: 'PRINTING',
        assignedBy: hodId,
        operatorId,
        machineId,
      });

      await db
        .update(wmsOrders)
        .set({ productionStatus: 'ASSIGNED' })
        .where(eq(wmsOrders.id, orderId));

      return NextResponse.json({ success: true, spkNumber });
    }

    // 3. OPERATOR: MULAI CETAK (POTONG BAHAN BAKU BOM -> MASUK WIP + AUTO JOURNAL)
    if (action === 'START_PRODUCTION') {
      const { taskId, orderId, machineId, operatorId } = body;
      const [order] = await db.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));

      await db
        .update(productionTasks)
        .set({ startedAt: new Date() })
        .where(eq(productionTasks.id, taskId));

      if (machineId) {
        await db.update(machines).set({ status: 'RUNNING' }).where(eq(machines.id, machineId));
      }

      // Hitung kebutuhan bahan baku dari BOM atau fallback bahan pertama
      const bomList = order.produkId
        ? await db.select().from(masterStandarProduk).where(eq(masterStandarProduk.productId, order.produkId))
        : [];

      let totalMaterialCost = 0;

      if (bomList.length > 0) {
        for (const bom of bomList) {
          const [bhn] = await db.select().from(masterBahan).where(eq(masterBahan.id, bom.bahanId));
          if (bhn) {
            const qtyNeeded = Number(bom.qtyPerUnit) * order.quantityOrdered;
            const unitCost = Number(bhn.movingAvgCost);
            const { totalValue } = await recordStockMovement({
              itemType: 'RAW_MATERIAL',
              bahanId: bhn.id,
              orderId: order.id,
              movementType: 'OUT_PRODUCTION',
              referenceNo: order.wmsPoNumber,
              qtyOut: qtyNeeded,
              unitCost,
              createdBy: operatorId,
            });
            totalMaterialCost += totalValue;
          }
        }
      } else {
        const [firstBahan] = await db.select().from(masterBahan).limit(1);
        if (firstBahan) {
          const qtyNeeded = order.quantityOrdered * 2;
          const unitCost = Number(firstBahan.movingAvgCost);
          const { totalValue } = await recordStockMovement({
            itemType: 'RAW_MATERIAL',
            bahanId: firstBahan.id,
            orderId: order.id,
            movementType: 'OUT_PRODUCTION',
            referenceNo: order.wmsPoNumber,
            qtyOut: qtyNeeded,
            unitCost,
            createdBy: operatorId,
          });
          totalMaterialCost += totalValue;
        }
      }

      // Buat WIP Valuation & Posting Jurnal Pemakaian Bahan (D: 1142 WIP, K: 1141 Bahan Baku)
      const batchNumber = `BATCH-${Date.now().toString().slice(-6)}`;
      await db.insert(wipValuations).values({
        orderId: order.id,
        batchNumber,
        rawMaterialCost: String(totalMaterialCost.toFixed(2)),
        totalWipCost: String(totalMaterialCost.toFixed(2)),
        status: 'WIP_ACTIVE',
      });

      if (totalMaterialCost > 0) {
        await postAutoJournal({
          referenceNo: order.wmsPoNumber,
          sourceModule: 'WIP',
          createdBy: operatorId,
          lines: [
            { accountCode: '1142', description: `Alokasi WIP Produksi ${order.wmsPoNumber}`, debit: totalMaterialCost },
            { accountCode: '1141', description: `Pemakaian Bahan Baku ${order.wmsPoNumber}`, credit: totalMaterialCost },
          ],
        });
      }

      await db
        .update(wmsOrders)
        .set({ productionStatus: 'IN_PROGRESS' })
        .where(eq(wmsOrders.id, orderId));

      return NextResponse.json({ success: true });
    }

    // 4. OPERATOR: SELESAI CETAK & MASUK RAK PENYIMPANAN (READY_TO_SHIP + WIP -> FG + CALLBACK WMS)
    if (action === 'FINISH_TO_RACK') {
      const { taskId, orderId, machineId, operatorId, actualQty, wasteQty, rackCode } = body;
      const [order] = await db.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));

      await db
        .update(productionTasks)
        .set({
          completedAt: new Date(),
          actualQty: Number(actualQty),
          wasteQty: Number(wasteQty || 0),
          notes: `Disimpan di rak ${rackCode}`,
        })
        .where(eq(productionTasks.id, taskId));

      if (machineId) {
        await db.update(machines).set({ status: 'IDLE' }).where(eq(machines.id, machineId));
      }

      // Tutup WIP -> Transfer ke Persediaan Barang Jadi (1143)
      const [wip] = await db.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));
      const totalWip = wip ? Number(wip.totalWipCost) : Number(actualQty) * 5000;
      const unitCogs = Number(actualQty) > 0 ? totalWip / Number(actualQty) : 0;

      if (wip) {
        await db
          .update(wipValuations)
          .set({
            unitCogs: String(unitCogs.toFixed(2)),
            status: 'TRANSFERRED_TO_FG',
            closedAt: new Date(),
          })
          .where(eq(wipValuations.id, wip.id));
      }

      if (order.produkId) {
        await recordStockMovement({
          itemType: 'FINISHED_GOOD',
          produkId: order.produkId,
          orderId: order.id,
          movementType: 'IN_FINISHED_GOOD',
          referenceNo: order.wmsPoNumber,
          qtyIn: Number(actualQty),
          unitCost: unitCogs,
          createdBy: operatorId,
        });
      }

      await postAutoJournal({
        referenceNo: order.wmsPoNumber,
        sourceModule: 'PRODUCTION',
        createdBy: operatorId,
        lines: [
          { accountCode: '1143', description: `Barang Jadi Siap Kirim (${rackCode}) - ${order.wmsPoNumber}`, debit: totalWip },
          { accountCode: '1142', description: `Penyelesaian WIP ${order.wmsPoNumber}`, credit: totalWip },
        ],
      });

      await db
        .update(wmsOrders)
        .set({
          storageRackCode: rackCode || 'FG-RAK-01',
          productionStatus: 'READY_TO_SHIP',
          billingStatus: 'READY_TO_BILL',
        })
        .where(eq(wmsOrders.id, orderId));

      // Catat Outbound Callback ke WMS Google Sheets
      await db.insert(webhookLogs).values({
        direction: 'OUTBOUND',
        wmsPoNumber: order.wmsPoNumber,
        eventType: 'ORDER_READY_TO_SHIP',
        payload: {
          wms_po_number: order.wmsPoNumber,
          production_status: 'READY_TO_SHIP',
          actual_qty: Number(actualQty),
          storage_rack_code: rackCode || 'FG-RAK-01',
        },
        status: 'SUCCESS',
        httpCode: 200,
      });

      return NextResponse.json({ success: true });
    }

    // 5. FAT: TERBITKAN INVOICE & E-FAKTUR PAJAK (PPN 11% + PPH 23 + JURNAL PENJUALAN & HPP)
    if (action === 'CREATE_INVOICE') {
      const { orderId, nsfp, applyPph23, fatUserId } = body;
      const [order] = await db.select().from(wmsOrders).where(eq(wmsOrders.id, orderId));
      const [task] = await db.select().from(productionTasks).where(eq(productionTasks.orderId, orderId));
      const [wip] = await db.select().from(wipValuations).where(eq(wipValuations.orderId, orderId));

      const qtyBilled = task && task.actualQty > 0 ? task.actualQty : order.quantityOrdered;
      const dpp = qtyBilled * Number(order.unitPrice);
      const ppn = Math.round(dpp * 0.11);
      const pph23 = applyPph23 ? Math.round(dpp * 0.02) : 0;
      const totalAmount = dpp + ppn - pph23;
      const invNo = `INV-MDL-${Date.now().toString().slice(-6)}`;

      await db.insert(invoices).values({
        orderId: order.id,
        invoiceNumber: invNo,
        taxInvoiceNumber: nsfp || '010.000-26.00000001',
        dppAmount: String(dpp.toFixed(2)),
        ppnAmount: String(ppn.toFixed(2)),
        pph23Amount: String(pph23.toFixed(2)),
        totalAmount: String(totalAmount.toFixed(2)),
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        issuedBy: fatUserId,
      });

      const cogsTotal = wip ? Number(wip.totalWipCost) : Math.round(dpp * 0.55);

      await postAutoJournal({
        referenceNo: invNo,
        sourceModule: 'SALES',
        createdBy: fatUserId,
        lines: [
          { accountCode: '1121', description: `Piutang Usaha ${order.clientName} (${invNo})`, debit: dpp + ppn },
          { accountCode: '4101', description: `Pendapatan Cetak ${order.itemName}`, credit: dpp },
          { accountCode: '2131', description: `PPN Keluaran 11% (${invNo})`, credit: ppn },
          { accountCode: '5101', description: `HPP Produksi ${order.wmsPoNumber}`, debit: cogsTotal },
          { accountCode: '1143', description: `Pengeluaran Barang Jadi ${order.wmsPoNumber}`, credit: cogsTotal },
        ],
      });

      if (order.produkId) {
        await recordStockMovement({
          itemType: 'FINISHED_GOOD',
          produkId: order.produkId,
          orderId: order.id,
          movementType: 'OUT_DELIVERY',
          referenceNo: invNo,
          qtyOut: qtyBilled,
          unitCost: qtyBilled > 0 ? cogsTotal / qtyBilled : 0,
          createdBy: fatUserId,
        });
      }

      await db
        .update(wmsOrders)
        .set({ productionStatus: 'DELIVERED', billingStatus: 'INVOICED' })
        .where(eq(wmsOrders.id, orderId));

      return NextResponse.json({ success: true, invoiceNumber: invNo });
    }

    // 6. STOCK OPNAME (SO) CEPAT & JURNAL PENYESUAIAN SELISIH
    if (action === 'SUBMIT_STOCK_OPNAME') {
      const { bahanId, physicalQty, reason, userId } = body;
      const [bhn] = await db.select().from(masterBahan).where(eq(masterBahan.id, bahanId));
      if (!bhn) throw new Error('Bahan tidak ditemukan');

      const sysQty = Number(bhn.currentStock);
      const physQty = Number(physicalQty);
      const diff = physQty - sysQty;
      const unitCost = Number(bhn.movingAvgCost);
      const varianceVal = Math.abs(diff) * unitCost;
      const soNo = `SO-${Date.now().toString().slice(-6)}`;

      const [so] = await db
        .insert(stockOpnames)
        .values({
          soNumber: soNo,
          soDate: new Date().toISOString().slice(0, 10),
          scope: 'RAW_MATERIAL',
          status: 'APPROVED',
          createdBy: userId,
          approvedBy: userId,
          notes: reason || 'Stock Opname Harian Gudang',
        })
        .returning();

      await db.insert(stockOpnameItems).values({
        soId: so.id,
        itemType: 'RAW_MATERIAL',
        bahanId: bhn.id,
        rackLocation: bhn.rackLocation,
        systemQty: String(sysQty),
        physicalQty: String(physQty),
        varianceQty: String(diff),
        unitCost: String(unitCost),
        varianceValue: String(varianceVal),
        reason,
      });

      if (diff !== 0) {
        await recordStockMovement({
          itemType: 'RAW_MATERIAL',
          bahanId: bhn.id,
          movementType: 'ADJUSTMENT_SO',
          referenceNo: soNo,
          qtyIn: diff > 0 ? diff : 0,
          qtyOut: diff < 0 ? Math.abs(diff) : 0,
          unitCost,
          createdBy: userId,
        });

        await postAutoJournal({
          referenceNo: soNo,
          sourceModule: 'STOCK_OPNAME',
          createdBy: userId,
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

      return NextResponse.json({ success: true, soNumber: soNo });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
