import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { wmsOrders, webhookLogs, masterProduk } from '@/db/schema';
import { eq } from 'drizzle-orm';

export async function POST(req: NextRequest) {
  let rawBody: any = {};
  try {
    const webhookToken = process.env.MPRESS_API_TOKEN;
    if (!webhookToken) {
      return NextResponse.json({ error: 'Webhook token not configured' }, { status: 503 });
    }

    const authHeader = req.headers.get('authorization');
    const expectedToken = `Bearer ${webhookToken}`;

    if (authHeader !== expectedToken) {
      return NextResponse.json({ error: 'Unauthorized: Invalid MPRESS_API_TOKEN' }, { status: 401 });
    }

    rawBody = await req.json();
    const data = rawBody.data || rawBody;
    const item = Array.isArray(data.items) ? data.items[0] : data;

    const wmsPoNumber = data.wms_po_number;
    if (!wmsPoNumber) {
      return NextResponse.json({ error: 'wms_po_number wajib diisi' }, { status: 400 });
    }

    // Cari produk jika cocok product_code
    let produkId: string | undefined;
    if (item.product_code) {
      const [foundProd] = await db
        .select()
        .from(masterProduk)
        .where(eq(masterProduk.productCode, item.product_code));
      produkId = foundProd?.id;
    }

    const [upserted] = await db
      .insert(wmsOrders)
      .values({
        wmsPoNumber,
        wmsApprovedAt: rawBody.timestamp ? new Date(rawBody.timestamp) : new Date(),
        clientName: data.client_name || 'WMS Gudang Utama',
        produkId,
        itemName: item.item_name || 'Cetakan Custom WMS',
        quantityOrdered: Number(item.quantity || 100),
        unit: item.unit || 'Pcs',
        unitPrice: String(Number(item.unit_price || 15000)),
        specifications: item.specs || {},
        deadline: data.deadline ? new Date(data.deadline) : new Date(Date.now() + 3 * 86400000),
        productionStatus: 'NEW_FROM_WMS',
        billingStatus: 'UNBILLED',
      })
      .onConflictDoUpdate({
        target: wmsOrders.wmsPoNumber,
        set: {
          clientName: data.client_name || 'WMS Gudang Utama',
          quantityOrdered: Number(item.quantity || 100),
          specifications: item.specs || {},
        },
      })
      .returning();

    await db.insert(webhookLogs).values({
      direction: 'INBOUND',
      wmsPoNumber,
      eventType: rawBody.event || 'PO_APPROVED',
      payload: rawBody,
      status: 'SUCCESS',
      httpCode: 200,
    });

    return NextResponse.json({ success: true, order: upserted }, { status: 200 });
  } catch (error: any) {
    await db.insert(webhookLogs).values({
      direction: 'INBOUND',
      wmsPoNumber: rawBody?.data?.wms_po_number || 'UNKNOWN',
      eventType: rawBody?.event || 'PO_APPROVED',
      payload: rawBody,
      status: 'FAILED',
      httpCode: 500,
      errorMessage: error.message,
    });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
