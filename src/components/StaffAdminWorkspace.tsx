'use client';
import React, { useState } from 'react';
import { downloadImportTemplate, exportToExcel, parseImportFile } from '@/lib/excel-import';

function fmt(n: any) { return Number(n || 0).toLocaleString('id-ID'); }

function ModalShell({ title, children, onClose }: any) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4"><h3 className="font-bold text-lg text-[#0A3665]">{title}</h3><button onClick={onClose} className="px-2 py-1 text-slate-500">✕</button></div>
        {children}
      </div>
    </div>
  );
}

function InputField({ label, className, ...props }: any) {
  return (<label className="block text-sm"><span className="text-slate-600 text-xs font-medium">{label}</span><input {...props} className={`mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm ${className || ''}`} /></label>);
}

function SelectField({ label, children, className, ...props }: any) {
  return (<label className="block text-sm"><span className="text-slate-600 text-xs font-medium">{label}</span><select {...props} className={`mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white ${className || ''}`}>{children}</select></label>);
}

function ImportModal({ open, onClose, title, busy, preview, summary, onFile, onCommit }: any) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-5xl max-h-[92vh] overflow-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4 gap-3">
          <div><h3 className="font-bold text-lg text-[#0A3665]">{title}</h3><p className="text-xs text-slate-500">Upload .xlsx/.csv, periksa *preview* validasi, lalu simpan baris valid.</p></div>
          <button onClick={onClose} className="px-2 py-1 text-slate-500">✕</button>
        </div>
        <div className="flex flex-wrap gap-2 items-center mb-4">
          <button onClick={() => downloadImportTemplate('wms_orders')} className="px-3 py-2.5 rounded-xl bg-slate-100 text-xs font-semibold">Download Template (.xlsx)</button>
          <label className="px-3 py-2.5 rounded-xl bg-[#0068B7] hover:bg-[#005291] text-white text-xs font-semibold cursor-pointer">
            Pilih File Excel/CSV
            <input type="file" accept=".xlsx,.csv" className="hidden" onChange={onFile} />
          </label>
          {preview?.length > 0 && <button disabled={busy || !summary || summary.valid === 0} onClick={onCommit} className="px-3 py-2.5 rounded-xl bg-[#009944] text-white text-xs font-semibold disabled:opacity-50">Simpan & Jalankan Import ({summary?.valid || 0} baris valid)</button>}
        </div>
        {summary && <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4 text-xs">
          <div className="bg-slate-50 border border-[#E2E8F0] rounded-xl p-2"><div className="text-slate-500">Total Baris</div><div className="font-bold text-lg">{summary.total}</div></div>
          <div className="bg-emerald-50 border border-[#E2E8F0] rounded-xl p-2"><div className="text-[#009944]">Insert Baru</div><div className="font-bold text-lg text-[#009944]">{summary.insert}</div></div>
          <div className="bg-blue-50 border border-[#E2E8F0] rounded-xl p-2"><div className="text-[#0068B7]">Update</div><div className="font-bold text-lg text-[#0068B7]">{summary.update}</div></div>
          <div className="bg-rose-50 border border-[#E2E8F0] rounded-xl p-2"><div className="text-[#E4007F]">Error</div><div className="font-bold text-lg text-[#E4007F]">{summary.error}</div></div>
          <div className="bg-amber-50 border border-[#E2E8F0] rounded-xl p-2"><div className="text-[#E85212]">Valid</div><div className="font-bold text-lg">{summary.valid}</div></div>
        </div>}
        <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
          <table className="w-full text-xs">
            <thead className="bg-slate-50"><tr><th className="p-2 text-left">Row</th><th className="p-2 text-left">Key</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">Pesan</th></tr></thead>
            <tbody className="divide-y">
              {(preview || []).map((r: any, idx: number) => (
                <tr key={idx} className={r.status === 'ERROR' ? 'bg-rose-50/40' : r.status === 'UPDATE' ? 'bg-blue-50/30' : 'bg-emerald-50/20'}>
                  <td className="p-2 font-mono">{r.rowNum}</td>
                  <td className="p-2 font-mono">{r.key || '-'}</td>
                  <td className="p-2"><span className="px-2 py-0.5 rounded-full font-semibold bg-slate-100">{r.status}</span></td>
                  <td className="p-2">{r.message}</td>
                </tr>
              ))}
              {(!preview || preview.length === 0) && <tr><td className="p-4 text-slate-500" colSpan={4}>Belum ada file di-*preview*. Unduh template lalu unggah file berisi.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function StaffAdminWorkspace({ menu, data, session, runAction, busy }: any) {
  const orders = data.orders || [];
  const produk = data.produk || [];
  const customers = data.customers || [];

  const [orderOpen, setOrderOpen] = useState(false);
  const [orderForm, setOrderForm] = useState<any>({ clientName: '', customerId: '', produkId: '', quantityOrdered: '', unitPrice: '', deadline: '', notes: '' });
  const [sjModal, setSjModal] = useState<any>(null);
  const [sjForm, setSjForm] = useState<any>({});
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<any[]>([]);
  const [importPreview, setImportPreview] = useState<any[]>([]);
  const [importSummary, setImportSummary] = useState<any>(null);
  const [importBusy, setImportBusy] = useState(false);

  const customerOrders = orders.filter((o: any) => o.orderType !== 'INTERNAL_STOCK');
  const incoming = customerOrders.filter((o: any) => o.productionStatus === 'NEW_FROM_WMS');
  const confirmed = customerOrders.filter((o: any) => o.productionStatus === 'CONFIRMED_ALLOCATED');
  const readyToShip = customerOrders.filter((o: any) => o.productionStatus === 'READY_TO_SHIP');
  const historyOrders = customerOrders.filter((o: any) => o.productionStatus === 'DELIVERED');

  const prodOf = (o: any) => produk.find((p: any) => p.id === o.produkId);
  const selectedProd = produk.find((p: any) => p.id === orderForm.produkId);

  const runImportPreview = async (rows: any[]) => {
    setImportBusy(true);
    try {
      const res = await fetch('/api/mpress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ADMIN_IMPORT_DATA', entity: 'wms_orders', mode: 'PREVIEW', rows }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Preview gagal');
      setImportPreview(json.rows || []); setImportSummary(json.summary || null);
    } catch (e: any) { alert(e.message || 'Preview import gagal'); }
    finally { setImportBusy(false); }
  };
  const handleImportFile = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportOpen(true);
    try { const rows = await parseImportFile(file); setImportRows(rows); await runImportPreview(rows); }
    catch (err: any) { alert(err.message || 'Gagal membaca file'); }
    finally { e.target.value = ''; }
  };
  const commitImport = async () => {
    if (!importRows.length) return;
    if (!confirm('Jalankan import pesanan untuk baris valid?')) return;
    setImportBusy(true);
    try {
      const res = await fetch('/api/mpress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ADMIN_IMPORT_DATA', entity: 'wms_orders', mode: 'COMMIT', rows: importRows }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Import gagal');
      alert('Import selesai. Insert: ' + (json.committed?.inserted || 0) + ', Update: ' + (json.committed?.updated || 0));
      window.location.reload();
    } catch (err: any) { alert(err.message || 'Import gagal'); }
    finally { setImportBusy(false); }
  };

  const exportStock = () => exportToExcel('stok-siap-jual.xlsx', 'Stok Siap Jual', produk.map((p: any) => ({
    'Kode Produk': p.productCode, 'Nama Produk': p.name,
    'Stok Aktif (Siap Jual)': Number(p.currentStock || 0), 'Terkunci Pesanan': Number(p.allocatedStock || 0), 'Karantina QC': Number(p.quarantineStock || 0),
    'Stok Minimum': Number(p.minStockThreshold || 0), 'Satuan': p.unit,
    Status: Number(p.currentStock || 0) <= Number(p.minStockThreshold || 0) ? 'Menipis' : 'Aman',
  })));

  const exportHistory = () => exportToExcel('riwayat-pesanan.xlsx', 'Riwayat Pesanan', historyOrders.map((o: any) => ({
    'No PO': o.wmsPoNumber, Klien: o.clientName, Item: o.itemName, Qty: o.quantityOrdered, Satuan: o.unit,
    'Status Produksi': o.productionStatus, 'Status Tagihan': o.billingStatus,
    'Qty Terkunci': o.allocatedQty || 0, 'No SJ': o.specifications?.deliveryInfo?.sjNumber || '-',
    'Tanggal Kirim': o.specifications?.deliveryInfo?.deliveredAt || '-',
  })));

  const exportOrdersReport = () => exportToExcel('laporan-pesanan.xlsx', 'Pesanan', customerOrders.map((o: any) => ({
    'No PO': o.wmsPoNumber, Klien: o.clientName, Item: o.itemName, Qty: o.quantityOrdered, Satuan: o.unit, 'Harga Satuan': Number(o.unitPrice || 0),
    'Status Produksi': o.productionStatus, 'Status Tagihan': o.billingStatus, 'Deadline': o.deadline || '-',
  })));

  const printSj = (o: any, form: any) => {
    const qty = Number(o.allocatedQty || 0) > 0 ? Number(o.allocatedQty) : Number(o.quantityOrdered || 0);
    const html = `<!doctype html><html><head><title>${form.sjNumber}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#0A3665}h1{margin:0 0 4px;font-size:22px}.muted{color:#555}.box{border:1px solid #ccc;padding:12px;border-radius:8px;margin-top:12px}table{width:100%;border-collapse:collapse;margin-top:12px}td,th{border:1px solid #ddd;padding:8px;text-align:left}.sign{margin-top:40px;display:flex;justify-content:space-between}.sign div{width:30%;text-align:center}</style></head><body><h1>SURAT JALAN / BAST</h1><div class="muted">M-PRESS MODULLAND</div><div class="box"><div><b>No SJ:</b> ${form.sjNumber}</div><div><b>Tanggal:</b> ${new Date().toLocaleString('id-ID')}</div><div><b>PO:</b> ${o.wmsPoNumber}</div></div><div class="box"><div><b>Penerima/Klien:</b> ${form.recipientName}</div><div><b>Kurir/Driver:</b> ${form.driverName}</div><div><b>Catatan:</b> ${form.deliveryNotes || '-'}</div></div><table><tr><th>Item</th><th>Qty</th><th>Satuan</th><th>Keterangan</th></tr><tr><td>${o.itemName}</td><td>${qty}</td><td>${o.unit}</td><td>Stok lolos QC, terkunci untuk pesanan ini</td></tr></table><div class="sign"><div>Disiapkan<br><br><br>___________</div><div>Kurir<br><br><br>___________</div><div>Diterima<br><br><br>___________</div></div><script>window.print()<\/script></body></html>`;
    const w = window.open('', '_blank'); if (!w) return alert('Popup diblokir browser. Izinkan popup untuk cetak.'); w.document.write(html); w.document.close();
  };

  const toolbar = (
    <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4 flex flex-wrap gap-2 items-center">
      <button disabled={busy} onClick={() => setOrderOpen(true)} className="px-4 py-3 min-h-[48px] rounded-xl bg-[#0068B7] hover:bg-[#005291] text-white text-sm font-bold disabled:opacity-50">+ Input Pesanan Baru</button>
      <button onClick={() => downloadImportTemplate('wms_orders')} className="px-4 py-3 min-h-[48px] rounded-xl bg-white border border-[#E2E8F0] text-sm font-semibold text-[#0A3665]">Template Pesanan (.xlsx)</button>
      <label className="px-4 py-3 min-h-[48px] inline-flex items-center rounded-xl bg-white border border-[#0068B7] text-[#0068B7] text-sm font-semibold cursor-pointer">
        Import Pesanan (.xlsx/.csv)
        <input type="file" accept=".xlsx,.csv" className="hidden" onChange={handleImportFile} />
      </label>
      <button onClick={exportOrdersReport} className="px-4 py-3 min-h-[48px] rounded-xl bg-[#009944] text-white text-sm font-semibold">Export Laporan (.xlsx)</button>
    </div>
  );

  const orderModal = orderOpen && (
    <ModalShell title="Input Pesanan Pelanggan Baru" onClose={() => setOrderOpen(false)}>
      <div className="grid md:grid-cols-2 gap-3">
        <InputField label="Nama Klien *" value={orderForm.clientName || ''} onChange={(e: any) => setOrderForm({ ...orderForm, clientName: e.target.value })} placeholder="Nama klien / perusahaan" />
        <SelectField label="Customer (opsional)" value={orderForm.customerId || ''} onChange={(e: any) => { const c = customers.find((x: any) => x.id === e.target.value); setOrderForm({ ...orderForm, customerId: e.target.value, clientName: c ? c.name : orderForm.clientName }); }}>
          <option value="">— Input nama manual di atas —</option>
          {customers.map((c: any) => <option key={c.id} value={c.id}>{c.customerCode} — {c.name}</option>)}
        </SelectField>
        <SelectField label="Produk *" value={orderForm.produkId || ''} onChange={(e: any) => setOrderForm({ ...orderForm, produkId: e.target.value })}>
          <option value="">— Pilih produk —</option>
          {produk.map((p: any) => <option key={p.id} value={p.id}>{p.productCode} — {p.name} (Stok Aktif: {fmt(p.currentStock)} {p.unit})</option>)}
        </SelectField>
        <InputField label="Qty Pesanan *" type="number" min="1" value={orderForm.quantityOrdered || ''} onChange={(e: any) => setOrderForm({ ...orderForm, quantityOrdered: e.target.value })} placeholder="1000" />
        <InputField label={selectedProd ? `Harga Satuan (default ${fmt(selectedProd.baseSellingPrice)})` : 'Harga Satuan (opsional)'} type="number" min="0" value={orderForm.unitPrice || ''} onChange={(e: any) => setOrderForm({ ...orderForm, unitPrice: e.target.value })} placeholder="Kosongkan untuk harga standar produk" />
        <InputField label="Deadline (opsional)" type="datetime-local" value={orderForm.deadline || ''} onChange={(e: any) => setOrderForm({ ...orderForm, deadline: e.target.value })} />
        <label className="block text-sm md:col-span-2"><span className="text-slate-600 text-xs font-medium">Catatan</span><textarea value={orderForm.notes || ''} onChange={(e: any) => setOrderForm({ ...orderForm, notes: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm min-h-[80px]" placeholder="Catatan pesanan (opsional)" /></label>
        {selectedProd && <div className="md:col-span-2 text-xs rounded-xl border border-[#E2E8F0] bg-slate-50 p-3">Stok Aktif Lolos QC saat ini: <b style={{ color: Number(selectedProd.currentStock || 0) >= Number(orderForm.quantityOrdered || 0) ? '#009944' : '#E4007F' }}>{fmt(selectedProd.currentStock)} {selectedProd.unit}</b>{Number(orderForm.quantityOrdered || 0) > 0 && Number(selectedProd.currentStock || 0) < Number(orderForm.quantityOrdered) ? ' — stok kurang, pesanan tetap dapat dicatat dan menunggu produksi stok.' : ''}</div>}
        <div className="md:col-span-2 flex justify-end gap-2">
          <button onClick={() => setOrderOpen(false)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-sm font-semibold">Batal</button>
          <button disabled={busy || !orderForm.produkId || !orderForm.clientName || !(Number(orderForm.quantityOrdered) > 0)} onClick={async () => { await runAction({ action: 'CREATE_CUSTOMER_ORDER', clientName: orderForm.clientName, customerId: orderForm.customerId || undefined, produkId: orderForm.produkId, quantityOrdered: Number(orderForm.quantityOrdered), unitPrice: orderForm.unitPrice === '' ? undefined : Number(orderForm.unitPrice), deadline: orderForm.deadline ? new Date(orderForm.deadline).toISOString() : undefined, notes: orderForm.notes || '' }); setOrderOpen(false); setOrderForm({ clientName: '', customerId: '', produkId: '', quantityOrdered: '', unitPrice: '', deadline: '', notes: '' }); }} className="px-4 py-2.5 rounded-xl bg-[#0068B7] hover:bg-[#005291] text-white text-sm font-bold disabled:opacity-50">Simpan Pesanan</button>
        </div>
      </div>
    </ModalShell>
  );

  const importModal = <ImportModal open={importOpen} onClose={() => setImportOpen(false)} title="Import Pesanan Pelanggan" busy={importBusy} preview={importPreview} summary={importSummary} onFile={handleImportFile} onCommit={commitImport} />;

  if (menu === 'incoming') {
    return <div className="space-y-4">
      {toolbar}
      {orderModal}
      {importModal}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4"><h3 className="font-bold text-[#0A3665]">Pesanan Masuk (Menunggu Konfirmasi)</h3><p className="text-sm text-slate-500">Periksa nama klien, produk, dan kecukupan Stok Aktif Lolos QC. Satu tombol untuk mengunci stok pesanan ini.</p></div>
      {incoming.length === 0 && <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 text-sm text-slate-500">Belum ada pesanan baru yang menunggu konfirmasi.</div>}
      {incoming.map((o: any) => {
        const prod = prodOf(o);
        const active = prod ? Number(prod.currentStock || 0) : 0;
        const enough = !!prod && active >= Number(o.quantityOrdered || 0);
        return <div key={o.id} className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-mono text-xs bg-slate-100 inline-block px-2 py-1 rounded-lg font-bold">{o.wmsPoNumber}</div>
              <div className="font-bold text-[#0A3665] mt-1.5">{o.clientName}</div>
              <div className="text-sm text-slate-600">{o.itemName}{prod ? ` · ${prod.productCode}` : ''}</div>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-amber-50 text-[#E85212] border border-amber-200">Menunggu Konfirmasi</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-slate-50 border border-[#E2E8F0] p-3"><div className="text-xs text-slate-500">Qty Pesanan</div><div className="font-bold text-[#0A3665]">{fmt(o.quantityOrdered)} {o.unit}</div></div>
            <div className="rounded-xl border p-3" style={{ backgroundColor: enough ? '#00994414' : '#E4007F14', borderColor: enough ? '#00994455' : '#E4007F55' }}>
              <div className="text-xs text-slate-500">Stok Aktif Lolos QC</div>
              <div className="font-bold" style={{ color: enough ? '#009944' : '#E4007F' }}>{!prod ? 'Produk belum terpetakan' : `${fmt(active)} ${prod.unit} · ${enough ? 'CUKUP' : 'KURANG'}`}</div>
            </div>
          </div>
          <div className="text-xs text-slate-400">Deadline: {o.deadline ? new Date(o.deadline).toLocaleString('id-ID') : '-'}</div>
          <button disabled={busy || !enough} onClick={() => runAction({ action: 'CONFIRM_ORDER_ALLOCATION', orderId: o.id })} className="w-full min-h-[52px] rounded-xl bg-[#0068B7] hover:bg-[#005291] text-white font-bold text-base disabled:opacity-50">
            {!prod ? 'Belum Terpetakan ke Produk' : enough ? 'Konfirmasi & Kunci Stok' : 'Stok Kurang — Menunggu Produksi Stok'}
          </button>
        </div>;
      })}
    </div>;
  }

  if (menu === 'stock') {
    return <div className="space-y-4">
      {toolbar}
      {orderModal}
      {importModal}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-bold text-[#0A3665]">Stok Siap Jual (Lolos QC)</h3><p className="text-sm text-slate-500">Hanya <b>Stok Aktif</b> yang dapat dikunci untuk pesanan. Karantina QC belum dapat dijual.</p></div>
        <button onClick={exportStock} className="px-4 py-3 min-h-[48px] rounded-xl bg-[#009944] text-white text-sm font-bold">Export Stok (.xlsx)</button>
      </div>
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600"><tr><th className="p-3 text-left">Produk</th><th className="p-3 text-right">Stok Aktif (Siap Jual)</th><th className="p-3 text-right">Terkunci Pesanan</th><th className="p-3 text-right">Karantina QC</th><th className="p-3 text-center">Status</th></tr></thead>
          <tbody className="divide-y">{produk.map((p: any) => { const low = Number(p.currentStock || 0) <= Number(p.minStockThreshold || 0); return <tr key={p.id}><td className="p-3"><div className="font-semibold text-[#0A3665]">{p.name}</div><div className="text-xs text-slate-500">{p.productCode} · Min {fmt(p.minStockThreshold)} {p.unit}</div></td><td className="p-3 text-right font-bold" style={{ color: low ? '#E4007F' : '#009944' }}>{fmt(p.currentStock)} {p.unit}</td><td className="p-3 text-right">{fmt(p.allocatedStock)} {p.unit}</td><td className="p-3 text-right" style={{ color: Number(p.quarantineStock || 0) > 0 ? '#E85212' : undefined }}>{fmt(p.quarantineStock)} {p.unit}</td><td className="p-3 text-center"><span className={`px-2.5 py-1 rounded-full text-xs font-bold ${low ? 'bg-rose-50 text-[#E4007F] border border-rose-200' : 'bg-emerald-50 text-[#009944] border border-emerald-200'}`}>{low ? 'Menipis' : 'Aman'}</span></td></tr>; })}{produk.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Belum ada produk.</td></tr>}</tbody>
        </table></div>
      </div>
    </div>;
  }

  if (menu === 'shipping') {
    return <div className="space-y-4">
      {toolbar}
      {orderModal}
      {importModal}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4"><h3 className="font-bold text-[#0A3665]">Siap Kirim & Surat Jalan</h3><p className="text-sm text-slate-500">Langkah 1: siapkan barang yang stoknya sudah terkunci. Langkah 2: buat surat jalan dan tandai terkirim.</p></div>
      {confirmed.length === 0 && readyToShip.length === 0 && <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 text-sm text-slate-500">Belum ada pesanan yang siap disiapkan/dikirim.</div>}
      {confirmed.map((o: any) => (
        <div key={o.id} className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5 space-y-3">
          <div className="flex items-start justify-between gap-2 flex-wrap"><div><div className="font-mono text-xs bg-slate-100 inline-block px-2 py-1 rounded-lg font-bold">{o.wmsPoNumber}</div><div className="font-bold text-[#0A3665] mt-1">{o.itemName}</div><div className="text-sm text-slate-500">{o.clientName}</div></div><span className="text-xs px-2.5 py-1 rounded-full font-bold bg-blue-50 text-[#0068B7] border border-blue-200">Stok Terkunci</span></div>
          <div className="text-sm">Qty terkunci: <b>{fmt(o.allocatedQty || o.quantityOrdered)} {o.unit}</b></div>
          <button disabled={busy} onClick={() => runAction({ action: 'PACK_ORDER', orderId: o.id })} className="w-full min-h-[52px] rounded-xl bg-[#0068B7] hover:bg-[#005291] text-white font-bold text-base disabled:opacity-50">Siapkan Barang</button>
        </div>
      ))}
      {readyToShip.map((o: any) => (
        <div key={o.id} className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5 space-y-3">
          <div className="flex items-start justify-between gap-2 flex-wrap"><div><div className="font-mono text-xs bg-slate-100 inline-block px-2 py-1 rounded-lg font-bold">{o.wmsPoNumber}</div><div className="font-bold text-[#0A3665] mt-1">{o.itemName}</div><div className="text-sm text-slate-500">{o.clientName}</div></div><span className="text-xs px-2.5 py-1 rounded-full font-bold bg-emerald-50 text-[#009944] border border-emerald-200">Siap Kirim</span></div>
          <div className="text-sm">Qty kirim: <b>{fmt(o.allocatedQty || o.quantityOrdered)} {o.unit}</b>{o.storageRackCode ? ` · Rak ${o.storageRackCode}` : ''}</div>
          <button disabled={busy} onClick={() => { setSjModal(o); setSjForm({ sjNumber: `SJ-MDL-${Date.now().toString().slice(-8)}`, recipientName: o.clientName, driverName: '', deliveryNotes: '' }); }} className="w-full min-h-[52px] rounded-xl bg-[#009944] text-white font-bold text-base disabled:opacity-50">Buat & Cetak Surat Jalan</button>
        </div>
      ))}
      {sjModal && (
        <ModalShell title={`Surat Jalan - ${sjModal.wmsPoNumber}`} onClose={() => setSjModal(null)}>
          <div className="space-y-3">
            <div className="grid md:grid-cols-2 gap-3">
              <InputField label="No. Surat Jalan" value={sjForm.sjNumber || ''} onChange={(e: any) => setSjForm({ ...sjForm, sjNumber: e.target.value })} />
              <InputField label="Penerima / Klien" value={sjForm.recipientName || ''} onChange={(e: any) => setSjForm({ ...sjForm, recipientName: e.target.value })} />
              <InputField label="Kurir / Driver" value={sjForm.driverName || ''} onChange={(e: any) => setSjForm({ ...sjForm, driverName: e.target.value })} placeholder="Nama kurir" />
              <InputField label="Kode Rak" value={sjModal.storageRackCode || '-'} disabled />
            </div>
            <label className="block text-sm"><span className="text-slate-600 text-xs font-medium">Catatan Pengiriman</span><textarea value={sjForm.deliveryNotes || ''} onChange={(e: any) => setSjForm({ ...sjForm, deliveryNotes: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm min-h-[80px]" /></label>
            <div className="bg-slate-50 border border-[#E2E8F0] rounded-xl p-3 text-sm"><div className="font-semibold mb-1 text-[#0A3665]">Ringkasan Kirim</div><div>No SJ: {sjForm.sjNumber}</div><div>Item: {sjModal.itemName}</div><div>Qty: {fmt(sjModal.allocatedQty || sjModal.quantityOrdered)} {sjModal.unit}</div><div>Penerima: {sjForm.recipientName}</div></div>
            <div className="flex justify-end gap-2 flex-wrap">
              <button onClick={() => printSj(sjModal, sjForm)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-sm font-semibold">Cetak SJ</button>
              <button onClick={() => setSjModal(null)} className="px-4 py-2.5 rounded-xl bg-white border border-[#E2E8F0] text-sm">Batal</button>
              <button disabled={busy} onClick={async () => { await runAction({ action: 'DELIVER_ORDER', orderId: sjModal.id, sjNumber: sjForm.sjNumber, recipientName: sjForm.recipientName, driverName: sjForm.driverName, deliveryNotes: sjForm.deliveryNotes }); setSjModal(null); }} className="px-4 py-2.5 rounded-xl bg-[#009944] text-white text-sm font-bold disabled:opacity-50">Simpan SJ & Tandai Terkirim</button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>;
  }

  // history (default)
  const billingLabel: Record<string, string> = { READY_TO_BILL: 'Menunggu Invoice FAT', INVOICED: 'Sudah Diinvoice FAT', PARTIAL_PAID: 'Tagihan Dibayar Sebagian', PAID: 'Lunas', UNBILLED: 'Belum Ditagih' };
  return <div className="space-y-4">
    {toolbar}
    {orderModal}
    {importModal}
    <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-bold text-[#0A3665]">Riwayat Pesanan Terkirim</h3><p className="text-sm text-slate-500">Pesanan yang sudah dikirim beserta status tagihan oleh Staff FAT.</p></div>
      <button onClick={exportHistory} className="px-4 py-3 min-h-[48px] rounded-xl bg-[#009944] text-white text-sm font-bold">Export Riwayat (.xlsx)</button>
    </div>
    {historyOrders.length === 0 && <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 text-sm text-slate-500">Belum ada pesanan terkirim.</div>}
    {historyOrders.map((o: any) => (
      <div key={o.id} className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5 space-y-2">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div><div className="font-mono text-xs bg-slate-100 inline-block px-2 py-1 rounded-lg font-bold">{o.wmsPoNumber}</div><div className="font-bold text-[#0A3665] mt-1">{o.itemName}</div><div className="text-sm text-slate-500">{o.clientName} · Qty {fmt(o.allocatedQty || o.quantityOrdered)} {o.unit}</div></div>
          <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-blue-50 text-[#0068B7] border border-blue-200">{billingLabel[o.billingStatus] || o.billingStatus}</span>
        </div>
        <div className="text-xs text-slate-400">SJ: {o.specifications?.deliveryInfo?.sjNumber || '-'} · Terkirim: {o.specifications?.deliveryInfo?.deliveredAt ? new Date(o.specifications.deliveryInfo.deliveredAt).toLocaleString('id-ID') : '-'}</div>
      </div>
    ))}
  </div>;
}
