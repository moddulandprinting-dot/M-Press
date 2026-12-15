'use client';
import React, { useMemo, useState } from 'react';
import { downloadImportTemplate, exportToExcel, parseImportFile, type ImportEntity } from '@/lib/excel-import';

function fmt(n: any) { return Number(n || 0).toLocaleString('id-ID'); }
function badge(status: string) {
  const map: Record<string,string> = { NEW_FROM_WMS:'bg-amber-50 text-amber-700', ASSIGNED:'bg-blue-50 text-blue-700', IN_PROGRESS:'bg-indigo-50 text-indigo-700', ON_HOLD:'bg-rose-50 text-rose-700', READY_TO_SHIP:'bg-emerald-50 text-emerald-700', DELIVERED:'bg-slate-100 text-slate-700', FINISHING_QC:'bg-purple-50 text-purple-700', AWAITING_QC:'bg-orange-50 text-[#E85212]', CONFIRMED_ALLOCATED:'bg-blue-50 text-[#0068B7]', STOCKED:'bg-emerald-50 text-[#009944]' };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${map[status]||'bg-slate-100 text-slate-700'}`}>{status}</span>;
}

function ModalShell({title, children, onClose}:any) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-auto p-5" onClick={(e)=>e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4"><h3 className="font-bold text-lg">{title}</h3><button onClick={onClose} className="px-2 py-1 text-slate-500">✕</button></div>
        {children}
      </div>
    </div>
  );
}

function ImportModal({ open, onClose, entity, title, busy, onCommit, preview, summary, onFile }: any) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-5xl max-h-[92vh] overflow-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4 gap-3">
          <div><h3 className="font-bold text-lg text-[#0A3665]">{title}</h3><p className="text-xs text-slate-500">Upload .xlsx/.csv, periksa *preview* validasi, lalu simpan baris valid.</p></div>
          <button onClick={onClose} className="px-2 py-1 text-slate-500">✕</button>
        </div>
        <div className="flex flex-wrap gap-2 items-center mb-4">
          <button onClick={() => downloadImportTemplate(entity)} className="px-3 py-2.5 rounded-xl bg-slate-100 text-xs font-semibold">Download Template (.xlsx)</button>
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
                  <td className="p-2 font-mono">{r.rowNum}</td><td className="p-2 font-mono">{r.key || '-'}</td>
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

export default function HodWorkspace({ menu, data, session, runAction, busy }: any) {
  const [selMachine, setSelMachine] = useState<Record<string,string>>({});
  const [selOperator, setSelOperator] = useState<Record<string,string>>({});
  const [selStage, setSelStage] = useState<Record<string,string>>({});
  const [holdReason, setHoldReason] = useState<Record<string,string>>({});
  const [soNote, setSoNote] = useState('');
  const [soScope, setSoScope] = useState<'RAW_MATERIAL'|'FINISHED_GOOD'|'ALL'>('RAW_MATERIAL');
  const [editOrder, setEditOrder] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [finishModal, setFinishModal] = useState<any>(null);
  const [finishForm, setFinishForm] = useState<any>({});
  const [sjModal, setSjModal] = useState<any>(null);
  const [sjForm, setSjForm] = useState<any>({});
  const [reassignModal, setReassignModal] = useState<any>(null);
  const [reassignForm, setReassignForm] = useState<any>({});
  const [selectedSoId, setSelectedSoId] = useState<string>('');
  const [qcFormMap, setQcFormMap] = useState<Record<string, { passed: string; rejected: string; notes: string }>>({});
  const [stockOrderOpen, setStockOrderOpen] = useState(false);
  const [stockForm, setStockForm] = useState<any>({ produkId: '', quantityOrdered: '', deadline: '', notes: '' });

  // Import SPK stok internal (HOD/ADMIN)
  const [importEntity, setImportEntity] = useState<ImportEntity | null>(null);
  const [importRows, setImportRows] = useState<any[]>([]);
  const [importPreview, setImportPreview] = useState<any[]>([]);
  const [importSummary, setImportSummary] = useState<any>(null);
  const [importBusy, setImportBusy] = useState(false);
  const openImport = (entity: ImportEntity) => { setImportEntity(entity); setImportRows([]); setImportPreview([]); setImportSummary(null); };
  const closeImport = () => { setImportEntity(null); setImportRows([]); setImportPreview([]); setImportSummary(null); };
  const runImportPreview = async (entity: ImportEntity, rows: any[]) => {
    setImportBusy(true);
    try {
      const res = await fetch('/api/mpress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ADMIN_IMPORT_DATA', entity, mode: 'PREVIEW', rows }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Preview gagal');
      setImportPreview(json.rows || []); setImportSummary(json.summary || null);
    } catch (e: any) { alert(e.message || 'Preview import gagal'); }
    finally { setImportBusy(false); }
  };
  const handleImportFile = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file || !importEntity) return;
    try { const rows = await parseImportFile(file); setImportRows(rows); await runImportPreview(importEntity, rows); }
    catch (err: any) { alert(err.message || 'Gagal membaca file'); }
    finally { e.target.value = ''; }
  };
  const commitImport = async () => {
    if (!importEntity || importRows.length === 0) return;
    if (!confirm('Jalankan import SPK stok untuk baris valid?')) return;
    setImportBusy(true);
    try {
      const res = await fetch('/api/mpress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ADMIN_IMPORT_DATA', entity: importEntity, mode: 'COMMIT', rows: importRows }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Import gagal');
      alert('Import selesai. Insert: ' + (json.committed?.inserted || 0) + ', Update: ' + (json.committed?.updated || 0));
      window.location.reload();
    } catch (err: any) { alert(err.message || 'Import gagal'); }
    finally { setImportBusy(false); }
  };

  const orders = data.orders || [];
  const tasks = data.tasks || [];
  const bahan = data.bahan || [];
  const produk = data.produk || [];
  const bom = data.bom || [];
  const machines = data.machines || [];
  const operators = (data.users || []).filter((u:any)=>u.role==='OPERATOR');
  const ledger = data.ledger || [];
  const sos = data.stockOpnames || [];
  const soItems = data.stockOpnameItems || [];

  const handleInternalFile = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportEntity('internal_spk');
    try { const rows = await parseImportFile(file); setImportRows(rows); await runImportPreview('internal_spk', rows); }
    catch (err: any) { alert(err.message || 'Gagal membaca file'); }
    finally { e.target.value = ''; }
  };
  const exportProduksi = () => exportToExcel('laporan-produksi.xlsx', 'Produksi', orders.map((o: any) => ({
    'No PO/SPK': o.wmsPoNumber, Jenis: o.orderType === 'INTERNAL_STOCK' ? 'Stok Internal' : 'Pesanan Pelanggan',
    Klien: o.clientName, Item: o.itemName, Qty: o.quantityOrdered, Satuan: o.unit,
    'Status Produksi': o.productionStatus, 'Status Tagihan': o.billingStatus, Deadline: o.deadline || '-',
  })));

  const stockToolbar = (
    <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4 flex flex-wrap gap-2 items-center">
      <button disabled={busy} onClick={() => setStockOrderOpen(true)} className="px-4 py-3 min-h-[48px] rounded-xl bg-[#E85212] text-white text-sm font-bold disabled:opacity-50">+ Buat SPK Target Stok</button>
      <button onClick={() => downloadImportTemplate('internal_spk')} className="px-4 py-3 min-h-[48px] rounded-xl bg-white border border-[#E2E8F0] text-sm font-semibold text-[#0A3665]">Template SPK Stok (.xlsx)</button>
      <label className="px-4 py-3 min-h-[48px] inline-flex items-center rounded-xl bg-white border border-[#E85212] text-[#E85212] text-sm font-semibold cursor-pointer">
        Import SPK Stok (.xlsx)
        <input type="file" accept=".xlsx,.csv" className="hidden" onChange={handleInternalFile} />
      </label>
      <button onClick={exportProduksi} className="px-4 py-3 min-h-[48px] rounded-xl bg-[#009944] text-white text-sm font-semibold">Export Produksi (.xlsx)</button>
    </div>
  );

  const stockOrderModal = stockOrderOpen && (
    <ModalShell title="Buat SPK Target Stok Internal" onClose={() => setStockOrderOpen(false)}>
      <div className="grid md:grid-cols-2 gap-3">
        <label className="text-sm md:col-span-2"><span className="text-slate-600 text-xs font-medium">Produk *</span><select value={stockForm.produkId || ''} onChange={(e) => setStockForm({ ...stockForm, produkId: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white"><option value="">— Pilih produk —</option>{produk.map((p: any) => <option key={p.id} value={p.id}>{p.productCode} — {p.name} (Aktif: {fmt(p.currentStock)} {p.unit})</option>)}</select></label>
        <label className="text-sm"><span className="text-slate-600 text-xs font-medium">Target Qty *</span><input type="number" min="1" value={stockForm.quantityOrdered || ''} onChange={(e) => setStockForm({ ...stockForm, quantityOrdered: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" placeholder="1000" /></label>
        <label className="text-sm"><span className="text-slate-600 text-xs font-medium">Deadline (opsional)</span><input type="datetime-local" value={stockForm.deadline || ''} onChange={(e) => setStockForm({ ...stockForm, deadline: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" /></label>
        <label className="text-sm md:col-span-2"><span className="text-slate-600 text-xs font-medium">Catatan</span><textarea value={stockForm.notes || ''} onChange={(e) => setStockForm({ ...stockForm, notes: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm min-h-[80px]" placeholder="Alasan target stok (opsional)" /></label>
        <div className="md:col-span-2 flex justify-end gap-2">
          <button onClick={() => setStockOrderOpen(false)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-sm font-semibold">Batal</button>
          <button disabled={busy || !stockForm.produkId || !(Number(stockForm.quantityOrdered) > 0)} onClick={async () => { await runAction({ action: 'CREATE_INTERNAL_STOCK_ORDER', produkId: stockForm.produkId, quantityOrdered: Number(stockForm.quantityOrdered), deadline: stockForm.deadline ? new Date(stockForm.deadline).toISOString() : undefined, notes: stockForm.notes || '' }); setStockOrderOpen(false); setStockForm({ produkId: '', quantityOrdered: '', deadline: '', notes: '' }); }} className="px-4 py-2.5 rounded-xl bg-[#E85212] text-white text-sm font-bold disabled:opacity-50">Buat SPK Stok</button>
        </div>
      </div>
    </ModalShell>
  );

  const importModalEl = <ImportModal open={!!importEntity} onClose={closeImport} entity={importEntity} title="Import SPK Target Stok Internal" busy={importBusy} preview={importPreview} summary={importSummary} onFile={handleImportFile} onCommit={commitImport} />;

  const lowStock = bahan.filter((b:any)=>Number(b.currentStock) <= Number(b.minStockThreshold));
  const urgentOrders = [...orders].filter((o:any)=>['NEW_FROM_WMS','ASSIGNED','IN_PROGRESS','ON_HOLD'].includes(o.productionStatus)).sort((a:any,b:any)=>new Date(a.deadline||a.createdAt).getTime()-new Date(b.deadline||b.createdAt).getTime()).slice(0,6);

  const reservedByBahan = useMemo(() => {
    const map: Record<string, number> = {};
    for (const o of orders) {
      if (!['ASSIGNED','IN_PROGRESS','ON_HOLD'].includes(o.productionStatus) || !o.produkId) continue;
      const lines = bom.filter((b:any)=>b.productId===o.produkId);
      for (const l of lines) {
        const need = Number(o.quantityOrdered) * Number(l.qtyPerUnit) * (1 + Number(l.wasteAllowancePct||0)/100);
        map[l.bahanId] = (map[l.bahanId] || 0) + need;
      }
    }
    return map;
  }, [orders, bom]);

  const bomForOrder = (order:any) => {
    const productBom = bom.filter((b:any)=>b.productId === order.produkId);
    return productBom.map((line:any) => {
      const mat = bahan.find((b:any)=>b.id===line.bahanId);
      const need = Number(order.quantityOrdered) * Number(line.qtyPerUnit) * (1 + Number(line.wasteAllowancePct||0)/100);
      const available = Number(mat?.currentStock||0);
      const reserved = reservedByBahan[line.bahanId] || 0;
      const free = Math.max(0, available - Math.max(0, reserved - need)); // approximate: don't double count current order
      return { ...line, mat, need, available, reserved, free, ok: available >= need };
    });
  };


  if (menu === 'dashboard') {
    const qcCount = orders.filter((o:any)=>o.productionStatus==='AWAITING_QC').length;
    const waitingStock = orders.filter((o:any)=>{ if(o.orderType==='INTERNAL_STOCK' || o.productionStatus!=='NEW_FROM_WMS') return false; const p=produk.find((x:any)=>x.id===o.produkId); return !p || Number(p.currentStock||0) < Number(o.quantityOrdered||0); }).length;
    const runningSpk = orders.filter((o:any)=>['ASSIGNED','IN_PROGRESS'].includes(o.productionStatus)).length;
    const totalActive = produk.reduce((s:number,p:any)=>s+Number(p.currentStock||0),0);
    return <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Perlu Approval QC', qcCount, '#E85212'],
          ['Pesanan Menunggu Stok', waitingStock, '#E4007F'],
          ['SPK Berjalan', runningSpk, '#0068B7'],
          ['Stok Aktif Total', fmt(totalActive), '#009944'],
        ].map(([label,val,color]:any)=>(<div key={label} className="bg-white p-4 rounded-2xl border-2 shadow-sm" style={{borderColor: color+'66'}}><p className="text-xs font-semibold text-slate-500">{label}</p><p className="text-2xl md:text-3xl font-bold mt-1" style={{color}}>{val}</p></div>))}
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 font-semibold">Order Baru WMS: {orders.filter((o:any)=>o.productionStatus==='NEW_FROM_WMS').length}</span>
        <span className="px-3 py-1.5 rounded-full bg-rose-50 text-rose-700 font-semibold">Kendala: {orders.filter((o:any)=>o.productionStatus==='ON_HOLD').length}</span>
        <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-[#009944] font-semibold">Siap Kirim: {orders.filter((o:any)=>o.productionStatus==='READY_TO_SHIP').length}</span>
        <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 font-semibold">Mesin Aktif: {machines.filter((m:any)=>m.status==='RUNNING').length}/{machines.length}</span>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <h3 className="font-bold mb-3">Peringatan Stok Minimum (Low Stock Alert)</h3>
          {lowStock.length===0 ? <p className="text-sm text-emerald-600">Semua stok bahan baku aman.</p> : <div className="space-y-2">{lowStock.map((b:any)=>(<div key={b.id} className="flex items-center justify-between bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 text-sm"><div><div className="font-semibold text-rose-800">{b.name}</div><div className="text-xs text-rose-600">Rak {b.rackLocation || '-'} • Min {fmt(b.minStockThreshold)} {b.unit}</div></div><div className="font-bold text-rose-700">{fmt(b.currentStock)} {b.unit}</div></div>))}</div>}
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <h3 className="font-bold mb-3">Order Mendesak / SPK ON_HOLD</h3>
          <div className="space-y-2">{urgentOrders.map((o:any)=>(<div key={o.id} className="flex items-center justify-between border border-slate-100 rounded-lg px-3 py-2"><div><div className="text-sm font-semibold">{o.itemName}</div><div className="text-xs text-slate-500">{o.wmsPoNumber} • Deadline: {o.deadline ? new Date(o.deadline).toLocaleDateString('id-ID') : '-'}</div></div>{badge(o.productionStatus)}</div>))}{urgentOrders.length===0 && <p className="text-sm text-slate-500">Tidak ada order mendesak.</p>}</div>
        </div>
      </div>
    </div>;
  }

  if (menu === 'orders') {
    const incoming = orders.filter((o:any)=>o.productionStatus==='NEW_FROM_WMS' && o.orderType!=='INTERNAL_STOCK');
    const internalOrders = orders.filter((o:any)=>o.orderType==='INTERNAL_STOCK');
    return <div className="space-y-4">
      {stockToolbar}
      {stockOrderModal}
      {importModalEl}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4">
        <h3 className="font-bold text-[#0A3665]">SPK Target Stok Internal</h3>
        <p className="text-sm text-slate-500 mb-3">Produksi nyetok untuk mengisi Stok Aktif. Terbitkan SPK dari sini, hasil cetak masuk karantina QC lalu menunggu Approval QC.</p>
        {internalOrders.length===0 && <p className="text-sm text-slate-500">Belum ada SPK target stok. Gunakan tombol + Buat SPK Target Stok di atas.</p>}
        <div className="space-y-3">
          {internalOrders.map((order:any)=>(
            <div key={order.id} className="border border-orange-200 bg-orange-50/40 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs bg-white px-2 py-1 rounded-lg font-bold border border-[#E2E8F0]">{order.wmsPoNumber}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E85212] text-white font-bold">STOK INTERNAL</span>
                {badge(order.productionStatus)}
                <span className="text-xs text-slate-500">Target: {fmt(order.quantityOrdered)} {order.unit}{order.deadline ? ` · Deadline ${new Date(order.deadline).toLocaleDateString('id-ID')}` : ''}</span>
              </div>
              <div className="font-semibold text-[#0A3665]">{order.itemName}</div>
              {order.productionStatus==='NEW_FROM_WMS' && (
                <div className="grid md:grid-cols-3 gap-2">
                  <select className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white" value={selMachine[order.id]||machines[0]?.id||''} onChange={(e)=>setSelMachine({...selMachine,[order.id]:e.target.value})}>{machines.map((m:any)=>(<option key={m.id} value={m.id}>{m.name} ({m.status})</option>))}</select>
                  <select className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white" value={selOperator[order.id]||operators[0]?.id||''} onChange={(e)=>setSelOperator({...selOperator,[order.id]:e.target.value})}>{operators.map((op:any)=>(<option key={op.id} value={op.id}>{op.name}</option>))}</select>
                  <button disabled={busy} onClick={()=>runAction({action:'ASSIGN_SPK', orderId:order.id, machineId: selMachine[order.id]||machines[0]?.id, operatorId: selOperator[order.id]||operators[0]?.id, taskStage:'PRINTING'})} className="bg-[#E85212] hover:opacity-90 text-white rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50">Terbitkan SPK Stok</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4 flex items-center justify-between gap-3">
        <div><h3 className="font-bold text-[#0A3665]">Order Pelanggan Masuk (NEW_FROM_WMS)</h3><p className="text-sm text-slate-500">Review spesifikasi, verifikasi desain, cek simulasi BOM, lalu terbitkan SPK (jalur warisan) atau konfirmasi alokasi stok oleh Staff Admin.</p></div>
        <button disabled={busy} onClick={()=>runAction({action:'SIMULATE_WMS_PO'})} className="bg-[#0068B7] hover:bg-[#005291] text-white text-sm font-semibold px-4 py-3 rounded-xl disabled:opacity-50">Simulasi Order WMS</button>
      </div>
      {incoming.length===0 && <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">Belum ada order baru dari WMS.</div>}
      {incoming.map((order:any)=>{
        const lines = bomForOrder(order);
        const allOk = lines.length === 0 ? true : lines.every((l:any)=>l.ok);
        const specs = order.specifications || {};
        return <div key={order.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap"><span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded font-bold">{order.wmsPoNumber}</span>{badge(order.productionStatus)}<span className="text-xs text-slate-500">Deadline: {order.deadline ? new Date(order.deadline).toLocaleString('id-ID') : '-'}</span>{specs.designVerified ? <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">Desain Terverifikasi</span> : <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">Belum Verifikasi Desain</span>}</div>
              <h3 className="font-bold text-lg mt-1">{order.itemName}</h3>
              <p className="text-sm text-slate-600">Klien: <b>{order.clientName}</b> • Qty: <b>{fmt(order.quantityOrdered)} {order.unit}</b></p>
            </div>
            <button onClick={()=>{ setEditOrder(order); setEditForm({ deadline: order.deadline ? new Date(order.deadline).toISOString().slice(0,16) : '', notes: specs.notes || '', designVerified: !!specs.designVerified }); }} className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-semibold">Edit & Verifikasi Desain</button>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <h4 className="font-semibold text-sm mb-2">Spesifikasi Lengkap</h4>
              <div className="text-xs text-slate-700 space-y-1">
                <div><b>Material:</b> {specs.material || '-'}</div><div><b>Ukuran:</b> {specs.size || '-'}</div><div><b>Warna:</b> {specs.color || '-'}</div><div><b>Finishing:</b> {specs.finishing || '-'}</div>
                <div><b>Link Desain:</b> {specs.design_url ? <a className="text-blue-600 underline" href={specs.design_url} target="_blank">{specs.design_url}</a> : '-'}</div>
                <div><b>Catatan HOD:</b> {specs.notes || '-'}</div>
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <h4 className="font-semibold text-sm mb-2">Simulasi Kebutuhan Bahan (BOM)</h4>
              {lines.length===0 ? <p className="text-xs text-amber-700">BOM belum dipetakan untuk produk ini (fallback bahan akan dipakai saat mulai produksi).</p> : <div className="space-y-2">{lines.map((l:any, idx:number)=>(<div key={idx} className="flex items-center justify-between text-xs border-b border-slate-200 pb-1 last:border-0"><div><div className="font-medium">{l.mat?.name || 'Bahan'}</div><div className="text-slate-500">Butuh: {fmt(l.need.toFixed(2))} {l.mat?.unit||''} • Stok: {fmt(l.available)} • Terpesan: {fmt(l.reserved.toFixed(2))}</div></div><span className={`px-2 py-0.5 rounded-full font-bold ${l.ok?'bg-emerald-100 text-emerald-700':'bg-rose-100 text-rose-700'}`}>{l.ok?'CUKUP':'KURANG'}</span></div>))}</div>}
              <div className={`mt-2 text-xs font-semibold ${allOk?'text-emerald-700':'text-rose-700'}`}>{allOk?'Status: Siap diproduksi (stok cukup)':'Status: Ada bahan kurang / perlu cek stok terpesan.'}</div>
            </div>
          </div>
          <div className="grid md:grid-cols-4 gap-2">
            <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={selStage[order.id]||'PRINTING'} onChange={(e)=>setSelStage({...selStage,[order.id]:e.target.value})}><option value="PRINTING">Tahap PRINTING</option><option value="FINISHING">Tahap FINISHING</option><option value="QC">Tahap QC</option></select>
            <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={selMachine[order.id]||machines[0]?.id||''} onChange={(e)=>setSelMachine({...selMachine,[order.id]:e.target.value})}>{machines.map((m:any)=>(<option key={m.id} value={m.id}>{m.name} ({m.status})</option>))}</select>
            <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={selOperator[order.id]||operators[0]?.id||''} onChange={(e)=>setSelOperator({...selOperator,[order.id]:e.target.value})}>{operators.map((op:any)=>(<option key={op.id} value={op.id}>{op.name}</option>))}</select>
            <button disabled={busy} onClick={()=>runAction({action:'ASSIGN_SPK', orderId:order.id, machineId: selMachine[order.id]||machines[0]?.id, operatorId: selOperator[order.id]||operators[0]?.id, taskStage: selStage[order.id]||'PRINTING'})} className="bg-slate-900 hover:bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">Validasi & Terbitkan SPK</button>
          </div>
        </div>;
      })}
      {editOrder && <ModalShell title={`Edit & Verifikasi Desain - ${editOrder.wmsPoNumber}`} onClose={()=>setEditOrder(null)}>
        <div className="grid gap-3">
          <label className="text-sm"><span className="text-xs text-slate-600">Deadline Produksi</span><input type="datetime-local" value={editForm.deadline||''} onChange={(e)=>setEditForm({...editForm,deadline:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" /></label>
          <label className="text-sm"><span className="text-xs text-slate-600">Catatan HOD / Spesifikasi Tambahan</span><textarea value={editForm.notes||''} onChange={(e)=>setEditForm({...editForm,notes:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm min-h-[90px]" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!editForm.designVerified} onChange={(e)=>setEditForm({...editForm,designVerified:e.target.checked})} /> Tandai desain sudah diverifikasi</label>
          <div className="flex justify-end gap-2"><button onClick={()=>setEditOrder(null)} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={async()=>{ await runAction({action:'UPDATE_ORDER_PRE_SPK', orderId:editOrder.id, deadline: editForm.deadline?new Date(editForm.deadline).toISOString():null, notes: editForm.notes, designVerified: !!editForm.designVerified}); setEditOrder(null); }} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>
      </ModalShell>}
    </div>;
  }
  if (menu === 'spk') {
    return <div className="space-y-4">
      {stockToolbar}
      {stockOrderModal}
      {importModalEl}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4"><h3 className="font-bold text-[#0A3665]">Jadwal & Distribusi SPK</h3><p className="text-sm text-slate-500">Kontrol HOD: tahan (ON_HOLD), lanjutkan, reassign, batalkan SPK salah, buat tahap lanjutan, dan selesaikan tahap dengan form terstruktur.</p></div>
      {tasks.length===0 && <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">Belum ada SPK.</div>}
      {tasks.map((t:any)=>{
        const order = orders.find((o:any)=>o.id===t.orderId);
        if(!order) return null;
        const canReassign = !t.startedAt && !t.completedAt && ['ASSIGNED','ON_HOLD','NEW_FROM_WMS'].includes(order.productionStatus);
        const canCancel = !t.startedAt && !t.completedAt;
        return <div key={t.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div><div className="flex items-center gap-2 flex-wrap"><span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded font-bold">{t.spkNumber}</span>{badge(order.productionStatus)}{order.orderType==='INTERNAL_STOCK' && <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E85212] text-white font-bold">STOK INTERNAL</span>}<span className="text-xs text-slate-500">Tahap: {t.taskStage}</span>{t.completedAt && <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">SELESAI</span>}</div><div className="font-semibold mt-1">{order.itemName} <span className="text-slate-400 font-normal">({order.wmsPoNumber})</span></div><div className="text-xs text-slate-500">Qty: {fmt(order.quantityOrdered)} {order.unit} • Mesin: {machines.find((m:any)=>m.id===t.machineId)?.name || '-'} • Operator: {(data.users||[]).find((u:any)=>u.id===t.operatorId)?.name || '-'}</div>{t.issueCategory && <div className="text-xs text-rose-700 mt-1">Kendala: {t.issueCategory} {t.notes?`- ${t.notes}`:''}</div>}</div>
          </div>
          <div className="flex flex-col md:flex-row gap-2 md:items-center flex-wrap">
            {['ASSIGNED','IN_PROGRESS'].includes(order.productionStatus) && <><input className="border border-slate-300 rounded-lg px-3 py-2 text-sm md:w-72" placeholder="Alasan kendala (untuk Hold)" value={holdReason[t.id]||''} onChange={(e)=>setHoldReason({...holdReason,[t.id]:e.target.value})} /><button disabled={busy} onClick={()=>runAction({action:'HOLD_PRODUCTION', orderId:order.id, taskId:t.id, reason: holdReason[t.id]||'Kendala mesin/material'})} className="px-3 py-2 rounded-lg text-sm font-semibold bg-rose-600 text-white disabled:opacity-50">Tahan / Hold</button></>}
            {order.productionStatus==='ON_HOLD' && <button disabled={busy} onClick={()=>runAction({action:'RESUME_PRODUCTION', orderId:order.id, taskId:t.id})} className="px-3 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white disabled:opacity-50">Lanjutkan (Resume)</button>}
            {canReassign && <button disabled={busy} onClick={()=>{ setReassignModal(t); setReassignForm({ machineId: t.machineId || machines[0]?.id || '', operatorId: t.operatorId || operators[0]?.id || '', notes: '' }); }} className="px-3 py-2 rounded-lg text-sm font-semibold bg-amber-100 text-amber-800 disabled:opacity-50">Reassign Mesin/Operator</button>}
            {canCancel && <button disabled={busy} onClick={()=>{ const reason = prompt('Alasan batal SPK:','Salah terbit SPK'); if(reason!==null) runAction({action:'CANCEL_SPK', taskId:t.id, reason}); }} className="px-3 py-2 rounded-lg text-sm font-semibold bg-slate-100 text-slate-800 disabled:opacity-50">Batal SPK</button>}
            {['IN_PROGRESS','ON_HOLD'].includes(order.productionStatus) && !t.completedAt && <button disabled={busy} onClick={()=>{ setFinishModal({ task:t, order }); setFinishForm({ actualQty: String(order.quantityOrdered), wasteQty:'0', rackCode: order.storageRackCode || 'FG-RAK-01', qcNotes:'' }); }} className="px-3 py-2 rounded-lg text-sm font-semibold bg-emerald-600 text-white disabled:opacity-50">Selesaikan & Kirim ke Karantina QC</button>}
            {!['DELIVERED'].includes(order.productionStatus) && <button disabled={busy} onClick={()=>{ setReassignModal({ ...t, nextStage:true, orderId: order.id }); setReassignForm({ stage: t.taskStage==='PRINTING'?'FINISHING':t.taskStage==='FINISHING'?'QC':'PRINTING', machineId: machines[0]?.id||'', operatorId: operators[0]?.id||'', notes:'' }); }} className="px-3 py-2 rounded-lg text-sm font-semibold bg-indigo-50 text-indigo-700 disabled:opacity-50">Buat SPK Tahap Lanjut</button>}
          </div>
        </div>;
      })}

      {finishModal && <ModalShell title={`Selesaikan & Kirim ke Karantina QC - ${finishModal.task.spkNumber}`} onClose={()=>setFinishModal(null)}>
        <div className="grid md:grid-cols-2 gap-3">
          <label className="text-sm"><span className="text-xs text-slate-600">Qty Hasil Baik</span><input type="number" value={finishForm.actualQty} onChange={(e)=>setFinishForm({...finishForm,actualQty:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" /></label>
          <label className="text-sm"><span className="text-xs text-slate-600">Qty Waste / Gagal</span><input type="number" value={finishForm.wasteQty} onChange={(e)=>setFinishForm({...finishForm,wasteQty:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" /></label>
          <label className="text-sm"><span className="text-xs text-slate-600">Kode Rak Karantina QC</span><input value={finishForm.rackCode} onChange={(e)=>setFinishForm({...finishForm,rackCode:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" placeholder="FG-RAK-01" /></label>
          <label className="text-sm"><span className="text-xs text-slate-600">Catatan QC</span><input value={finishForm.qcNotes} onChange={(e)=>setFinishForm({...finishForm,qcNotes:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" placeholder="Lolos QC / catatan" /></label>
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={()=>setFinishModal(null)} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={async()=>{ await runAction({action:'FINISH_TO_RACK', taskId:finishModal.task.id, orderId:finishModal.order.id, machineId:finishModal.task.machineId, actualQty:Number(finishForm.actualQty), wasteQty:Number(finishForm.wasteQty||0), rackCode:finishForm.rackCode, qcNotes:finishForm.qcNotes}); setFinishModal(null); }} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">Simpan & Selesaikan</button></div>
        </div>
      </ModalShell>}

      {reassignModal && <ModalShell title={reassignModal.nextStage ? 'Buat SPK Tahap Lanjut' : `Reassign SPK - ${reassignModal.spkNumber}`} onClose={()=>setReassignModal(null)}>
        <div className="grid md:grid-cols-2 gap-3">
          {reassignModal.nextStage && <label className="text-sm"><span className="text-xs text-slate-600">Tahap</span><select value={reassignForm.stage} onChange={(e)=>setReassignForm({...reassignForm,stage:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"><option value="PRINTING">PRINTING</option><option value="FINISHING">FINISHING</option><option value="QC">QC</option></select></label>}
          <label className="text-sm"><span className="text-xs text-slate-600">Mesin</span><select value={reassignForm.machineId} onChange={(e)=>setReassignForm({...reassignForm,machineId:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">{machines.map((m:any)=>(<option key={m.id} value={m.id}>{m.name} ({m.status})</option>))}</select></label>
          <label className="text-sm"><span className="text-xs text-slate-600">Operator</span><select value={reassignForm.operatorId} onChange={(e)=>setReassignForm({...reassignForm,operatorId:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">{operators.map((op:any)=>(<option key={op.id} value={op.id}>{op.name}</option>))}</select></label>
          <label className="text-sm md:col-span-2"><span className="text-xs text-slate-600">Catatan</span><input value={reassignForm.notes||''} onChange={(e)=>setReassignForm({...reassignForm,notes:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" /></label>
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={()=>setReassignModal(null)} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={async()=>{ if(reassignModal.nextStage){ await runAction({action:'ASSIGN_SPK', orderId: reassignModal.orderId, machineId: reassignForm.machineId, operatorId: reassignForm.operatorId, taskStage: reassignForm.stage}); } else { await runAction({action:'REASSIGN_SPK', taskId: reassignModal.id, machineId: reassignForm.machineId, operatorId: reassignForm.operatorId, notes: reassignForm.notes}); } setReassignModal(null); }} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>
      </ModalShell>}
    </div>;
  }
  if (menu === 'qc') {
    const awaiting = orders.filter((o:any)=>o.productionStatus==='AWAITING_QC');
    const qcTotal = produk.reduce((s:number,p:any)=>s+Number(p.quarantineStock||0),0);
    return <div className="space-y-4">
      <div className="bg-white rounded-2xl border-2 shadow-sm p-5" style={{borderColor:'#E8521266'}}>
        <h3 className="font-bold text-[#0A3665] text-lg">Approval QC — Menunggu Keputusan</h3>
        <p className="text-sm text-slate-500">Barang hasil cetak berada di <b>Karantina QC</b> dan belum dapat dijual. Total unit di karantina saat ini: <b className="text-[#E85212]">{fmt(qcTotal)}</b> unit.</p>
      </div>
      {awaiting.length===0 && <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 text-sm text-slate-500">Tidak ada batch yang menunggu approval QC.</div>}
      {awaiting.map((o:any)=>{
        const prod = produk.find((p:any)=>p.id===o.produkId);
        const task = tasks.filter((t:any)=>t.orderId===o.id && t.completedAt).sort((a:any,b:any)=>new Date(b.completedAt).getTime()-new Date(a.completedAt).getTime())[0];
        const batchQty = task?.actualQty || o.quantityOrdered;
        const form = qcFormMap[o.id] || { passed: String(batchQty), rejected: '0', notes: '' };
        return <div key={o.id} className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded-lg font-bold">{o.wmsPoNumber}</span>
            {o.orderType==='INTERNAL_STOCK' && <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E85212] text-white font-bold">STOK INTERNAL</span>}
            {badge(o.productionStatus)}
            <span className="text-xs text-slate-500">Rak: {o.storageRackCode || 'QC-RAK-01'}</span>
          </div>
          <div>
            <div className="font-bold text-[#0A3665]">{o.itemName}</div>
            <div className="text-sm text-slate-500">{prod ? `${prod.productCode} · ` : ''}{o.clientName} · Hasil batch: <b>{fmt(batchQty)} {o.unit}</b>{task ? ` · Waste tercatat: ${fmt(task.wasteQty||0)}` : ''} · Karantina produk ini: {fmt(prod?.quarantineStock||0)} {o.unit}</div>
            {task?.notes && <div className="text-xs text-slate-400 mt-1">Catatan operator: {task.notes}</div>}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            <div><label className="text-[11px] font-semibold text-slate-600">Qty Lolos QC (masuk Stok Aktif)</label><input inputMode="numeric" type="number" min="0" className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-3 text-sm" value={form.passed} onChange={(e)=>setQcFormMap({...qcFormMap,[o.id]:{...form,passed:e.target.value}})} /></div>
            <div><label className="text-[11px] font-semibold text-slate-600">Qty Reject</label><input inputMode="numeric" type="number" min="0" className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-3 text-sm" value={form.rejected} onChange={(e)=>setQcFormMap({...qcFormMap,[o.id]:{...form,rejected:e.target.value}})} /></div>
            <div className="col-span-2 md:col-span-1"><label className="text-[11px] font-semibold text-slate-600">Catatan QC</label><input className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-3 text-sm" value={form.notes} onChange={(e)=>setQcFormMap({...qcFormMap,[o.id]:{...form,notes:e.target.value}})} placeholder="Catatan pemeriksaan" /></div>
          </div>
          <div className="grid md:grid-cols-2 gap-2">
            <button disabled={busy} onClick={()=>runAction({action:'APPROVE_QC', orderId:o.id, qtyPassed:Number(form.passed), qtyRejected:Number(form.rejected||0), qcNotes:form.notes})} className="min-h-[52px] rounded-xl bg-[#009944] text-white font-bold text-base disabled:opacity-50">Lolos QC → Masuk Stok Aktif</button>
            <button disabled={busy} onClick={()=>{ if(confirm('Tolak seluruh sisa batch ini dari karantina QC? Barang reject akan dibebankan sebagai selisih.')) runAction({action:'REJECT_QC', orderId:o.id, qcNotes:form.notes}); }} className="min-h-[52px] rounded-xl bg-white border-2 border-[#E4007F] text-[#E4007F] font-bold text-base disabled:opacity-50">Tolak Batch</button>
          </div>
        </div>;
      })}
    </div>;
  }
  if (menu === 'shipping') {
    const ready = orders.filter((o:any)=>o.productionStatus==='READY_TO_SHIP');
    const printSj = (o:any, form:any) => {
      const task = tasks.find((t:any)=>t.orderId===o.id);
      const html = `<!doctype html><html><head><title>${form.sjNumber}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{margin:0 0 4px;font-size:22px}.muted{color:#555}.box{border:1px solid #ccc;padding:12px;border-radius:8px;margin-top:12px}table{width:100%;border-collapse:collapse;margin-top:12px}td,th{border:1px solid #ddd;padding:8px;text-align:left}.sign{margin-top:40px;display:flex;justify-content:space-between}.sign div{width:30%;text-align:center}</style></head><body><h1>SURAT JALAN / BAST</h1><div class="muted">M-PRESS MODDULAND</div><div class="box"><div><b>No SJ:</b> ${form.sjNumber}</div><div><b>Tanggal:</b> ${new Date().toLocaleString('id-ID')}</div><div><b>PO WMS:</b> ${o.wmsPoNumber}</div></div><div class="box"><div><b>Penerima/Klien:</b> ${form.recipientName}</div><div><b>Kurir/Driver:</b> ${form.driverName}</div><div><b>Catatan:</b> ${form.deliveryNotes||'-'}</div></div><table><tr><th>Item</th><th>Qty Aktual</th><th>Rak</th><th>Keterangan</th></tr><tr><td>${o.itemName}</td><td>${task?.actualQty || o.quantityOrdered} ${o.unit}</td><td>${o.storageRackCode||'-'}</td><td>Siap kirim / QC lolos</td></tr></table><div class="sign"><div>Disiapkan<br><br><br>___________</div><div>Kurir<br><br><br>___________</div><div>Diterima<br><br><br>___________</div></div><script>window.print()</script></body></html>`;
      const w = window.open('', '_blank'); if(!w) return alert('Popup diblokir browser. Izinkan popup untuk cetak.'); w.document.write(html); w.document.close();
    };
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4"><h3 className="font-bold">Penyimpanan & Ready to Ship</h3><p className="text-sm text-slate-500">Order lolos QC/siap kirim. Terbitkan & cetak Surat Jalan (BAST), lalu tandai DELIVERED.</p></div>
      {ready.length===0 && <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">Belum ada order READY_TO_SHIP.</div>}
      <div className="grid md:grid-cols-2 gap-4">
        {ready.map((o:any)=>{
          const task = tasks.find((t:any)=>t.orderId===o.id);
          return <div key={o.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded font-bold">{o.wmsPoNumber}</span>{badge(o.productionStatus)}</div>
            <div><div className="font-bold">{o.itemName}</div><div className="text-sm text-slate-500">{o.clientName}</div></div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold">Rak: {o.storageRackCode || '-'}</span>
              <span className="px-2 py-1 rounded bg-blue-50 text-blue-700 font-semibold">Qty Aktual: {fmt(task?.actualQty || o.quantityOrdered)} {o.unit}</span>
              <span className="px-2 py-1 rounded bg-slate-100 text-slate-700 font-semibold">Billing: {o.billingStatus}</span>
            </div>
            <button disabled={busy} onClick={()=>{ setSjModal(o); setSjForm({ sjNumber: `SJ-MDL-${Date.now().toString().slice(-8)}`, recipientName: o.clientName, driverName:'', deliveryNotes:'' }); }} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg px-4 py-2.5 text-sm disabled:opacity-50">Buat / Cetak Surat Jalan & Kirim</button>
          </div>;
        })}
      </div>
      {sjModal && <ModalShell title={`Surat Jalan (BAST) - ${sjModal.wmsPoNumber}`} onClose={()=>setSjModal(null)}>
        <div className="space-y-3">
          <div className="grid md:grid-cols-2 gap-3">
            <label className="text-sm"><span className="text-xs text-slate-600">No. Surat Jalan</span><input value={sjForm.sjNumber} onChange={(e)=>setSjForm({...sjForm,sjNumber:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" /></label>
            <label className="text-sm"><span className="text-xs text-slate-600">Penerima / Klien</span><input value={sjForm.recipientName} onChange={(e)=>setSjForm({...sjForm,recipientName:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" /></label>
            <label className="text-sm"><span className="text-xs text-slate-600">Kurir / Driver</span><input value={sjForm.driverName} onChange={(e)=>setSjForm({...sjForm,driverName:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" /></label>
            <label className="text-sm"><span className="text-xs text-slate-600">Kode Rak</span><input value={sjModal.storageRackCode||''} disabled className="mt-1 w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-sm" /></label>
          </div>
          <label className="text-sm block"><span className="text-xs text-slate-600">Catatan Pengiriman</span><textarea value={sjForm.deliveryNotes} onChange={(e)=>setSjForm({...sjForm,deliveryNotes:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm min-h-[80px]" /></label>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm"><div className="font-semibold mb-1">Preview</div><div>No SJ: {sjForm.sjNumber}</div><div>Item: {sjModal.itemName}</div><div>Qty Aktual: {fmt((tasks.find((t:any)=>t.orderId===sjModal.id)?.actualQty) || sjModal.quantityOrdered)} {sjModal.unit}</div><div>Rak: {sjModal.storageRackCode||'-'}</div></div>
          <div className="flex justify-end gap-2 flex-wrap"><button onClick={()=>printSj(sjModal,sjForm)} className="px-4 py-2 rounded-lg bg-slate-100 text-sm font-semibold">Print / Cetak SJ</button><button onClick={()=>setSjModal(null)} className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-sm">Batal</button><button disabled={busy} onClick={async()=>{ await runAction({action:'DELIVER_ORDER', orderId:sjModal.id, sjNumber:sjForm.sjNumber, recipientName:sjForm.recipientName, driverName:sjForm.driverName, deliveryNotes:sjForm.deliveryNotes}); setSjModal(null); }} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">Simpan SJ & Tandai DELIVERED</button></div>
        </div>
      </ModalShell>}
    </div>;
  }
  if (menu === 'stock') {
    const selectedSo = sos.find((s:any)=>s.id===selectedSoId) || sos[0];
    const selectedItems = soItems.filter((it:any)=>it.soId === (selectedSo?.id));
    const counted = selectedItems.filter((it:any)=>Number(it.physicalQty) !== Number(it.systemQty) || it.reason || true).length; // all prefilled; better count those explicitly changed? use reason or variance!=0 or physicalQty!=systemQty
    const changed = selectedItems.filter((it:any)=>Number(it.physicalQty) !== Number(it.systemQty)).length;
    const progressPct = selectedItems.length ? Math.round((changed / selectedItems.length) * 100) : 0;
    return <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div><h3 className="font-bold text-[#0A3665]">Stok Gudang — Barang Jadi (3 Ember)</h3><p className="text-xs text-slate-500">Aktif siap jual · Karantina QC menunggu approval · Terkunci order yang sudah dikonfirmasi Staff Admin.</p></div>
          <button onClick={()=>exportToExcel('stok-gudang.xlsx','Stok Gudang', produk.map((p:any)=>({'Kode Produk':p.productCode,'Nama Produk':p.name,'Stok Aktif':Number(p.currentStock||0),'Karantina QC':Number(p.quarantineStock||0),'Terkunci Order':Number(p.allocatedStock||0),'Avg Cost':Number(p.avgCost||0),'HPP Standar':Number(p.standardCost||0),'Stok Minimum':Number(p.minStockThreshold||0),'Satuan':p.unit})))} className="px-4 py-2.5 rounded-xl bg-[#009944] text-white text-sm font-bold">Export Stok (.xlsx)</button>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-2 text-left">Produk</th><th className="p-2 text-right">Stok Aktif</th><th className="p-2 text-right">Karantina QC</th><th className="p-2 text-right">Terkunci Order</th><th className="p-2 text-right">Avg Cost</th><th className="p-2 text-right">Min</th></tr></thead><tbody className="divide-y">{produk.map((p:any)=>(<tr key={p.id}><td className="p-2"><div className="font-semibold text-[#0A3665]">{p.name}</div><div className="text-slate-500">{p.productCode}</div></td><td className="p-2 text-right font-bold text-[#009944]">{fmt(p.currentStock)} {p.unit}</td><td className="p-2 text-right font-bold" style={{color:Number(p.quarantineStock||0)>0?'#E85212':undefined}}>{fmt(p.quarantineStock)} {p.unit}</td><td className="p-2 text-right font-bold text-[#0068B7]">{fmt(p.allocatedStock)} {p.unit}</td><td className="p-2 text-right">Rp {fmt(p.avgCost||p.standardCost)}</td><td className="p-2 text-right">{fmt(p.minStockThreshold)}</td></tr>))}{produk.length===0 && <tr><td className="p-3 text-slate-500" colSpan={6}>Belum ada produk.</td></tr>}</tbody></table></div>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="flex items-center justify-between mb-3"><h3 className="font-bold">Kartu Stok Bahan Baku (Real-time)</h3></div>
          <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-2 text-left">Bahan</th><th className="p-2 text-left">Rak</th><th className="p-2 text-right">Stok</th><th className="p-2 text-right">Min</th></tr></thead><tbody className="divide-y">{bahan.map((b:any)=>(<tr key={b.id}><td className="p-2"><div className="font-semibold">{b.name}</div><div className="text-slate-500">{b.skuCode}</div></td><td className="p-2">{b.rackLocation||'-'}</td><td className={`p-2 text-right font-bold ${Number(b.currentStock)<=Number(b.minStockThreshold)?'text-rose-600':'text-slate-800'}`}>{fmt(b.currentStock)} {b.unit}</td><td className="p-2 text-right">{fmt(b.minStockThreshold)}</td></tr>))}</tbody></table></div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <h3 className="font-bold mb-3">Sesi Stock Opname (SO)</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mb-3">
            <select value={soScope} onChange={(e)=>setSoScope(e.target.value as any)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"><option value="RAW_MATERIAL">Bahan Baku</option><option value="FINISHED_GOOD">Barang Jadi</option><option value="ALL">Semua Item</option></select>
            <input className="border border-slate-300 rounded-lg px-3 py-2 text-sm" placeholder="Catatan sesi SO" value={soNote} onChange={(e)=>setSoNote(e.target.value)} />
            <button disabled={busy} onClick={async()=>{ await runAction({action:'CREATE_SO_SESSION', scope: soScope, notes: soNote}); setSoNote(''); }} className="px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold disabled:opacity-50">Buka Sesi SO</button>
          </div>
          <div className="space-y-2 max-h-72 overflow-auto">
            {sos.map((so:any)=>{ const items = soItems.filter((it:any)=>it.soId===so.id); const diffCount = items.filter((it:any)=>Number(it.physicalQty)!==Number(it.systemQty)).length; return <button key={so.id} onClick={()=>setSelectedSoId(so.id)} className={`w-full text-left border rounded-lg p-3 text-sm ${selectedSo?.id===so.id?'border-emerald-400 bg-emerald-50/40':'border-slate-200'}`}><div className="flex items-center justify-between gap-2"><div><div className="font-semibold">{so.soNumber}</div><div className="text-xs text-slate-500">{so.scope} • {so.status} • {so.soDate} • Item: {items.length} • Selisih: {diffCount}</div></div>{so.status!=='APPROVED' && <span className="text-[10px] px-2 py-1 rounded bg-amber-100 text-amber-700">Perlu review</span>}</div></button>; })}
            {sos.length===0 && <p className="text-sm text-slate-500">Belum ada sesi SO.</p>}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div><h3 className="font-bold">Detail Sesi SO {selectedSo ? `- ${selectedSo.soNumber}` : ''}</h3>{selectedSo && <p className="text-xs text-slate-500">Scope: {selectedSo.scope} • Status: {selectedSo.status} • Item: {selectedItems.length} • Item berselisih: {changed} ({progressPct}%)</p>}</div>
          {selectedSo && selectedSo.status!=='APPROVED' && <button disabled={busy || selectedItems.length===0} onClick={()=>runAction({action:'APPROVE_SO', soId:selectedSo.id})} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">Approve Berita Acara SO</button>}
        </div>
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-2 text-left">Item</th><th className="p-2 text-left">Tipe</th><th className="p-2 text-right">Sistem</th><th className="p-2 text-right">Fisik</th><th className="p-2 text-right">Selisih</th><th className="p-2 text-left">Catatan</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{selectedItems.map((it:any)=>{ const name = it.itemType==='RAW_MATERIAL' ? bahan.find((b:any)=>b.id===it.bahanId)?.name : produk.find((p:any)=>p.id===it.produkId)?.name; const diff = Number(it.physicalQty)-Number(it.systemQty); return <tr key={it.id}><td className="p-2 font-medium">{name||'-'}</td><td className="p-2">{it.itemType}</td><td className="p-2 text-right">{fmt(it.systemQty)}</td><td className="p-2 text-right">{fmt(it.physicalQty)}</td><td className={`p-2 text-right font-semibold ${diff===0?'text-slate-600':diff<0?'text-rose-600':'text-emerald-600'}`}>{fmt(diff)}</td><td className="p-2">{it.reason||'-'}</td><td className="p-2">{selectedSo?.status!=='APPROVED' && <button disabled={busy} onClick={()=>{ const phys = prompt('Qty fisik untuk '+(name||'item')+':', String(it.physicalQty)); if(phys===null) return; const reason = prompt('Catatan selisih (opsional):', it.reason||'')||''; runAction({action:'SUBMIT_STOCK_OPNAME', itemId: it.id, physicalQty:Number(phys), reason}); }} className="px-2 py-1 rounded bg-blue-50 text-blue-700">Input Fisik</button>}</td></tr>; })}{selectedItems.length===0 && <tr><td className="p-3 text-slate-500" colSpan={7}>Pilih sesi SO untuk melihat item.</td></tr>}</tbody></table></div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <h3 className="font-bold mb-3">Mutasi Kartu Stok (Inventory Ledger)</h3>
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-2 text-left">Waktu</th><th className="p-2 text-left">Ref</th><th className="p-2 text-left">Tipe</th><th className="p-2 text-left">Item</th><th className="p-2 text-right">Masuk</th><th className="p-2 text-right">Keluar</th><th className="p-2 text-right">Saldo</th></tr></thead><tbody className="divide-y">{ledger.map((l:any)=>{ const name = l.bahanId ? bahan.find((b:any)=>b.id===l.bahanId)?.name : produk.find((p:any)=>p.id===l.produkId)?.name; return <tr key={l.id}><td className="p-2 whitespace-nowrap">{new Date(l.createdAt).toLocaleString('id-ID')}</td><td className="p-2 font-mono">{l.referenceNo}</td><td className="p-2">{l.movementType}</td><td className="p-2">{name || '-'}</td><td className="p-2 text-right text-emerald-700">{Number(l.qtyIn)>0?fmt(l.qtyIn):'-'}</td><td className="p-2 text-right text-rose-700">{Number(l.qtyOut)>0?fmt(l.qtyOut):'-'}</td><td className="p-2 text-right font-semibold">{fmt(l.balanceQty)}</td></tr>; })}</tbody></table></div>
      </div>
    </div>;
  }
  if (menu === 'machines') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4"><h3 className="font-bold">Monitoring Mesin Real-time</h3><p className="text-sm text-slate-500">Pantau status mesin, SPK berjalan, dan ubah status (IDLE / RUNNING / MAINTENANCE). Status juga berubah otomatis saat start/hold/finish SPK.</p></div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {machines.map((m:any)=>{
          const activeTask = tasks.find((t:any)=>t.machineId===m.id && orders.find((o:any)=>o.id===t.orderId && ['ASSIGNED','IN_PROGRESS','ON_HOLD'].includes(o.productionStatus)));
          const activeOrder = activeTask ? orders.find((o:any)=>o.id===activeTask.orderId) : null;
          return <div key={m.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex items-start justify-between gap-2"><div><div className="font-bold">{m.name}</div><div className="text-xs text-slate-500">{m.machineCode} • {m.category}</div></div><span className={`px-2 py-1 rounded-full text-xs font-bold ${m.status==='RUNNING'?'bg-emerald-100 text-emerald-700':m.status==='MAINTENANCE'?'bg-amber-100 text-amber-700':'bg-slate-100 text-slate-700'}`}>{m.status}</span></div>
            <div className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 min-h-[72px]">{activeTask ? <><div className="font-semibold">{activeTask.spkNumber}</div><div className="text-xs text-slate-600">{activeOrder?.itemName || '-'}</div><div className="text-xs text-slate-500 mt-1">Status order: {activeOrder?.productionStatus}</div></> : <div className="text-slate-500 text-sm">Tidak ada SPK aktif.</div>}</div>
            <div className="flex gap-2"><button disabled={busy} onClick={()=>runAction({action:'UPDATE_MACHINE_STATUS', machineId:m.id, status:'IDLE'})} className="flex-1 px-2 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold">Set IDLE</button><button disabled={busy} onClick={()=>runAction({action:'UPDATE_MACHINE_STATUS', machineId:m.id, status:'MAINTENANCE'})} className="flex-1 px-2 py-2 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-semibold">Maintenance</button></div>
          </div>;
        })}
      </div>
    </div>;
  }

  return null;
}

