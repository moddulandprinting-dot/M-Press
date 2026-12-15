'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { exportToExcel } from '@/lib/excel-import';

function fmt(n: any) { return Number(n || 0).toLocaleString('id-ID'); }
function badge(s: string) { const m: any = { ASSIGNED: 'bg-blue-50 text-blue-700', IN_PROGRESS: 'bg-indigo-50 text-indigo-700', ON_HOLD: 'bg-rose-50 text-rose-700', READY_TO_SHIP: 'bg-emerald-50 text-emerald-700', NEW_FROM_WMS: 'bg-amber-50 text-amber-700', DELIVERED: 'bg-slate-100 text-slate-700', FINISHING_QC: 'bg-purple-50 text-purple-700', AWAITING_QC: 'bg-orange-50 text-[#E85212]', CONFIRMED_ALLOCATED: 'bg-blue-50 text-[#0068B7]', STOCKED: 'bg-emerald-50 text-[#009944]' }; return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${m[s] || 'bg-slate-100 text-slate-700'}`}>{s}</span>; }
function stageBadge(stage: string) { const m: any = { PRINTING: 'bg-sky-100 text-sky-700', FINISHING: 'bg-violet-100 text-violet-700', QC: 'bg-teal-100 text-teal-700' }; return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${m[stage] || 'bg-slate-100 text-slate-700'}`}>{stage || '-'}</span>; }
function fmtDur(ms: number) { if (!ms || ms < 0) ms = 0; const s = Math.floor(ms / 1000); const hh = String(Math.floor(s / 3600)).padStart(2, '0'); const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0'); const ss = String(s % 60).padStart(2, '0'); return `${hh}:${mm}:${ss}`; }
function ModalShell({ title, children, onClose }: any) { return (<div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}><div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-auto p-5" onClick={(e) => e.stopPropagation()}><div className="flex items-center justify-between mb-4"><h3 className="font-bold text-lg">{title}</h3><button onClick={onClose} className="px-2 py-1 text-slate-500">✕</button></div>{children}</div></div>); }

export default function OperatorWorkspace({ menu, data, session, runAction, busy }: any) {
  const tasks = (data.tasks || []);
  const orders = (data.orders || []);
  const bahan = (data.bahan || []);
  const produk = (data.produk || []);
  const bom = (data.bom || []);
  const machines = (data.machines || []);
  const sos = (data.stockOpnames || []);
  const soItems = (data.stockOpnameItems || []);

  const isAdmin = session?.role === 'ADMIN';
  const myTasks = tasks.filter((t: any) => isAdmin ? true : t.operatorId === session?.id);
  const myActive = myTasks.filter((t: any) => { const o = orders.find((x: any) => x.id === t.orderId); return o && ['ASSIGNED', 'IN_PROGRESS', 'ON_HOLD', 'FINISHING_QC', 'AWAITING_QC'].includes(o.productionStatus); });
  const sortedActive = [...myActive].sort((a: any, b: any) => { const oa = orders.find((o: any) => o.id === a.orderId); const ob = orders.find((o: any) => o.id === b.orderId); return new Date(oa?.deadline || oa?.createdAt || 0).getTime() - new Date(ob?.deadline || ob?.createdAt || 0).getTime(); });

  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  const [actualQtyMap, setActualQtyMap] = useState<Record<string, string>>({});
  const [wasteQtyMap, setWasteQtyMap] = useState<Record<string, string>>({});
  const [rackMap, setRackMap] = useState<Record<string, string>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [materialMap, setMaterialMap] = useState<Record<string, Record<string, string>>>({});
  const [holdModal, setHoldModal] = useState<any>(null);
  const [holdForm, setHoldForm] = useState({ category: 'Mesin Error', notes: '' });

  // SO state
  const [selectedSoId, setSelectedSoId] = useState('');
  const [soTab, setSoTab] = useState<'session' | 'quick'>('session');
  const [quickBahanId, setQuickBahanId] = useState(bahan[0]?.id || '');
  const [quickQty, setQuickQty] = useState('');
  const [quickReason, setQuickReason] = useState('');

  const activeSessions = sos.filter((s: any) => ['IN_COUNTING', 'PENDING_APPROVAL', 'DRAFT'].includes(s.status));
  const selectedSo = sos.find((s: any) => s.id === (selectedSoId || activeSessions[0]?.id)) || activeSessions[0];
  const selectedItems = soItems.filter((it: any) => it.soId === selectedSo?.id);

  const getSpecs = (o: any) => o?.specifications || {};
  const getBomLines = (order: any) => bom.filter((b: any) => b.productId === order?.produkId).map((l: any) => { const mat = bahan.find((x: any) => x.id === l.bahanId); const planned = Number(l.qtyPerUnit) * Number(order.quantityOrdered) * (1 + Number(l.wasteAllowancePct || 0) / 100); return { ...l, mat, planned }; });

  const ensureMaterialDefaults = (taskId: string, order: any) => {
    if (materialMap[taskId]) return;
    const lines = getBomLines(order);
    if (lines.length === 0) return;
    const next: Record<string, string> = {};
    for (const l of lines) next[l.bahanId] = String(Number(l.planned.toFixed(2)));
    setMaterialMap((prev) => ({ ...prev, [taskId]: next }));
  };

  const buildActualMaterials = (taskId: string, order: any) => {
    const lines = getBomLines(order);
    const vals = materialMap[taskId] || {};
    return lines.map((l: any) => ({ bahanId: l.bahanId, actualUsedQty: Number(vals[l.bahanId] ?? l.planned) }));
  };
  if (menu === 'tasks') {
    return <div className="space-y-3">
      {sortedActive.length === 0 && <div className="bg-white rounded-xl border p-6 text-sm text-slate-500">Tidak ada tugas aktif untuk Anda.</div>}
      {sortedActive.map((t: any) => {
        const o = orders.find((x: any) => x.id === t.orderId); if (!o) return null; const specs = getSpecs(o);
        return <div key={t.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap"><div className="flex items-center gap-2 flex-wrap"><span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2 py-1 rounded">{t.spkNumber}</span>{stageBadge(t.taskStage)}</div>{badge(o.productionStatus)}</div>
          <div className="font-bold text-base">{o.itemName}</div>
          <div className="text-xs text-slate-500">{o.wmsPoNumber} • Target {fmt(o.quantityOrdered)} {o.unit} • Deadline: {o.deadline ? new Date(o.deadline).toLocaleString('id-ID') : '-'}</div>
          <div className="text-xs text-slate-600">Mesin: <b>{machines.find((m: any) => m.id === t.machineId)?.name || '-'}</b></div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs space-y-1">
            <div><b>Spek:</b> {specs.material || '-'} | {specs.size || '-'} | {specs.color || '-'} | {specs.finishing || '-'}</div>
            <div><b>Catatan HOD:</b> {specs.notes || '-'} {specs.designVerified ? <span className="ml-2 text-emerald-700 font-semibold">✓ Desain Terverifikasi</span> : <span className="ml-2 text-amber-700 font-semibold">! Belum verifikasi desain</span>}</div>
          </div>
        </div>;
      })}
    </div>;
  }
  if (menu === 'active') {
    return <div className="space-y-4">
      {sortedActive.length === 0 && <div className="bg-white rounded-xl border p-6 text-sm text-slate-500">Belum ada job aktif.</div>}
      {sortedActive.map((t: any) => {
        const o = orders.find((x: any) => x.id === t.orderId); if (!o) return null;
        const specs = getSpecs(o);
        const bomLines = getBomLines(o);
        const matVals = materialMap[t.id] || Object.fromEntries(bomLines.map((l: any) => [l.bahanId, String(Number(l.planned.toFixed(2)))]));
        const runningMs = t.startedAt ? (now - new Date(t.startedAt).getTime()) : 0;
        return <div key={t.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 flex-wrap"><span className="font-mono text-xs font-bold text-blue-700">{t.spkNumber}</span>{stageBadge(t.taskStage)}<span className="text-[11px] text-slate-500">{o.wmsPoNumber}</span></div>
              <div className="font-bold text-base mt-1">{o.itemName}</div>
              <div className="text-xs text-slate-500">Target {fmt(o.quantityOrdered)} {o.unit} • Deadline {o.deadline ? new Date(o.deadline).toLocaleDateString('id-ID') : '-'}</div>
              <div className="text-xs text-slate-600 mt-1">Mesin: <b>{machines.find((m: any) => m.id === t.machineId)?.name || '-'}</b></div>
            </div>
            <div className="text-right">{badge(o.productionStatus)}{o.productionStatus === 'IN_PROGRESS' && t.startedAt && <div className="mt-2 text-xs text-slate-500">Durasi</div>}{o.productionStatus === 'IN_PROGRESS' && t.startedAt && <div className="font-mono text-lg font-bold text-emerald-700">{fmtDur(runningMs)}</div>}</div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs space-y-1">
            <div><b>Spek:</b> {specs.material || '-'} | {specs.size || '-'} | {specs.color || '-'} | {specs.finishing || '-'}</div>
            <div><b>Catatan HOD:</b> {specs.notes || '-'} {specs.designVerified ? <span className="ml-1 text-emerald-700 font-semibold">✓ Desain OK</span> : <span className="ml-1 text-amber-700 font-semibold">! Belum verifikasi</span>}</div>
          </div>

          {o.productionStatus === 'ASSIGNED' && <button disabled={busy} onClick={() => runAction({ action: 'START_PRODUCTION', taskId: t.id, orderId: o.id, machineId: t.machineId })} className="w-full min-h-[52px] py-3 bg-[#0068B7] hover:bg-[#005291] text-white font-bold rounded-xl text-base disabled:opacity-50">MULAI CETAK (POTONG BAHAN & BUKA WIP)</button>}

          {o.productionStatus === 'IN_PROGRESS' && <div className="space-y-3">
            <button disabled={busy} onClick={() => { setHoldModal({ task: t, order: o }); setHoldForm({ category: 'Mesin Error', notes: '' }); }} className="w-full py-3 bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded-xl text-sm disabled:opacity-50">LAPOR KENDALA / HOLD</button>

            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-[11px] font-semibold text-slate-600">Hasil Baik (actualQty)</label><input inputMode="numeric" type="number" min="0" className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-3 text-sm" value={actualQtyMap[t.id] ?? String(o.quantityOrdered)} onChange={(e) => setActualQtyMap({ ...actualQtyMap, [t.id]: e.target.value })} /></div>
              <div><label className="text-[11px] font-semibold text-slate-600">Gagal / Waste</label><input inputMode="numeric" type="number" min="0" className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-3 text-sm" value={wasteQtyMap[t.id] ?? '0'} onChange={(e) => setWasteQtyMap({ ...wasteQtyMap, [t.id]: e.target.value })} /></div>
            </div>

            <div><label className="text-[11px] font-semibold text-slate-600">Catatan Penyelesaian</label><input className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-3 text-sm" placeholder="Catatan QC / hasil kerja" value={notesMap[t.id] ?? ''} onChange={(e) => setNotesMap({ ...notesMap, [t.id]: e.target.value })} /></div>

            {bomLines.length > 0 && <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
              <div className="text-xs font-bold text-amber-800">Pemakaian Bahan Aktual (opsional, koreksi jika ada selisih)</div>
              {bomLines.map((l: any) => (<div key={l.bahanId} className="grid grid-cols-2 gap-2 items-center"><div className="text-xs text-slate-700"><div className="font-medium">{l.mat?.name || 'Bahan'}</div><div className="text-slate-500">Estimasi BOM: {fmt(l.planned.toFixed(2))} {l.mat?.unit || ''}</div></div><input inputMode="decimal" type="number" min="0" step="0.01" className="w-full border border-amber-300 rounded-lg px-3 py-2 text-sm bg-white" value={matVals[l.bahanId] ?? String(Number(l.planned.toFixed(2)))} onChange={(e) => setMaterialMap({ ...materialMap, [t.id]: { ...matVals, [l.bahanId]: e.target.value } })} /></div>))}
            </div>}

            <div className="grid grid-cols-1 gap-2">
              <button disabled={busy} onClick={() => runAction({ action: 'FINISH_STAGE_CONTINUE', taskId: t.id, orderId: o.id, actualQty: Number(actualQtyMap[t.id] ?? o.quantityOrdered), wasteQty: Number(wasteQtyMap[t.id] ?? 0), notes: notesMap[t.id] || 'Selesai tahap, lanjut berikutnya', actualMaterials: bomLines.length ? bomLines.map((l: any) => ({ bahanId: l.bahanId, actualUsedQty: Number((materialMap[t.id] || matVals)[l.bahanId] ?? l.planned) })) : [] })} className="w-full min-h-[52px] py-3 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl text-base disabled:opacity-50">SELESAI TAHAP & LANJUT TAHAP BERIKUTNYA (FINISHING_QC)</button>
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 space-y-2">
                <label className="text-[11px] font-semibold text-slate-600">Kode Rak Karantina QC (untuk selesai final)</label>
                <select className="w-full border border-emerald-300 rounded-lg px-3 py-2.5 text-sm bg-white" value={rackMap[t.id] ?? 'QC-RAK-01'} onChange={(e) => setRackMap({ ...rackMap, [t.id]: e.target.value })}>
                  {['QC-RAK-01','QC-RAK-02','QC-RAK-03'].map((r)=>(<option key={r} value={r}>{r}</option>))}
                </select>
                <button disabled={busy} onClick={() => runAction({ action: 'FINISH_TO_RACK', taskId: t.id, orderId: o.id, machineId: t.machineId, actualQty: Number(actualQtyMap[t.id] ?? o.quantityOrdered), wasteQty: Number(wasteQtyMap[t.id] ?? 0), rackCode: rackMap[t.id] ?? 'QC-RAK-01', notes: notesMap[t.id] || '', actualMaterials: bomLines.length ? bomLines.map((l: any) => ({ bahanId: l.bahanId, actualUsedQty: Number((materialMap[t.id] || matVals)[l.bahanId] ?? l.planned) })) : [] })} className="w-full min-h-[52px] py-3 bg-[#E85212] hover:opacity-90 text-white font-bold rounded-xl text-base disabled:opacity-50">SELESAI CETAK — KIRIM KE KARANTINA QC</button>
              </div>
            </div>
          </div>}

          {o.productionStatus === 'ON_HOLD' && <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-sm text-rose-700">Job sedang ON_HOLD. Menunggu HOD melanjutkan (Resume). {t.issueCategory ? `Alasan: ${t.issueCategory}` : ''} {t.notes ? `• ${t.notes}` : ''}</div>}
          {o.productionStatus === 'FINISHING_QC' && <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-sm text-purple-700">Tahap ini selesai dan menunggu HOD menerbitkan SPK tahap berikutnya / QC final.</div>}
          {o.productionStatus === 'AWAITING_QC' && <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 text-sm text-[#E85212] font-semibold">Hasil cetak sudah masuk Karantina QC ({o.storageRackCode || 'QC-RAK-01'}). Menunggu Approval QC HOD sebelum menjadi Stok Aktif.</div>}
        </div>;
      })}

      {holdModal && <ModalShell title="Lapor Kendala / Hold" onClose={() => setHoldModal(null)}>
        <div className="space-y-3">
          <label className="text-sm block"><span className="text-xs text-slate-600">Kategori Kendala</span>
            <select value={holdForm.category} onChange={(e) => setHoldForm({ ...holdForm, category: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-3 text-sm bg-white">
              <option value="Bahan Habis">Bahan Habis</option>
              <option value="Mesin Error">Mesin Error</option>
              <option value="Revisi File Desain">Revisi File Desain</option>
              <option value="Antrian Mesin">Antrian Mesin</option>
              <option value="Lainnya">Lainnya</option>
            </select>
          </label>
          <label className="text-sm block"><span className="text-xs text-slate-600">Catatan Kendala</span><textarea value={holdForm.notes} onChange={(e) => setHoldForm({ ...holdForm, notes: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-3 text-sm min-h-[90px]" placeholder="Jelaskan kendala singkat..." /></label>
          <div className="flex gap-2"><button onClick={() => setHoldModal(null)} className="flex-1 py-3 rounded-xl bg-slate-100 text-sm font-semibold">Batal</button><button disabled={busy} onClick={async () => { await runAction({ action: 'HOLD_PRODUCTION', orderId: holdModal.order.id, taskId: holdModal.task.id, reason: holdForm.category + (holdForm.notes ? ' - ' + holdForm.notes : '') }); setHoldModal(null); }} className="flex-1 py-3 rounded-xl bg-rose-600 text-white text-sm font-bold disabled:opacity-50">Kirim Kendala</button></div>
        </div>
      </ModalShell>}
    </div>;
  }
  if (menu === 'storage') {
    const currentSo = selectedSo || activeSessions[0];
    const currentItems = soItems.filter((it: any) => it.soId === currentSo?.id);
    const countedItems = currentItems.filter((it: any) => Number(it.physicalQty) !== Number(it.systemQty) || (it.reason && String(it.reason).length > 0));
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2"><h3 className="font-bold">Stock Opname (SO) Mobile</h3><div className="flex gap-1 text-xs">{['session','quick'].map((k:any)=>(<button key={k} onClick={()=>setSoTab(k)} className={`px-3 py-1.5 rounded-lg font-semibold ${soTab===k?'bg-slate-900 text-white':'bg-slate-100 text-slate-700'}`}>{k==='session'?'Sesi HOD':'Quick SO'}</button>))}</div></div>
        {soTab==='session' ? <>
          <p className="text-sm text-slate-500">Pilih sesi SO aktif yang dibuka HOD, lalu input qty fisik per item.</p>
          {activeSessions.length === 0 ? <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">Belum ada sesi SO aktif dari HOD. Gunakan Quick SO jika perlu.</div> : <>
            <select value={currentSo?.id || ''} onChange={(e)=>setSelectedSoId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-3 text-sm bg-white">{activeSessions.map((s:any)=>(<option key={s.id} value={s.id}>{s.soNumber} • {s.scope} • {s.status}</option>))}</select>
            {currentSo && <div className="text-xs text-slate-600">Progress: <b>{countedItems.length}/{currentItems.length}</b> item berubah/terisi selisih. Status sesi: <b>{currentSo.status}</b></div>}
            <div className="space-y-2 max-h-[50vh] overflow-auto">
              {currentItems.map((it:any)=>{ const name = it.itemType==='RAW_MATERIAL' ? (bahan.find((b:any)=>b.id===it.bahanId)?.name || 'Bahan') : (produk.find((p:any)=>p.id===it.produkId)?.name || 'Produk'); const loc = it.rackLocation || (it.itemType==='RAW_MATERIAL' ? bahan.find((b:any)=>b.id===it.bahanId)?.rackLocation : '-') || '-'; const diff = Number(it.physicalQty)-Number(it.systemQty); return <div key={it.id} className="border border-slate-200 rounded-lg p-3 space-y-2"><div className="flex items-start justify-between gap-2"><div><div className="font-medium text-sm">{name}</div><div className="text-[11px] text-slate-500">{it.itemType} • Rak: {loc} • Sistem: {fmt(it.systemQty)}</div></div><div className={`text-xs font-bold ${diff===0?'text-slate-500':diff<0?'text-rose-600':'text-emerald-600'}`}>Selisih {fmt(diff)}</div></div><div className="grid grid-cols-2 gap-2"><input inputMode="decimal" type="number" min="0" step="0.01" defaultValue={String(it.physicalQty)} id={`phys-${it.id}`} className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm" /><input placeholder="Alasan selisih (opsional)" defaultValue={it.reason||''} id={`reason-${it.id}`} className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm" /></div><button disabled={busy || currentSo?.status==='APPROVED'} onClick={()=>{ const physEl=document.getElementById(`phys-${it.id}`) as HTMLInputElement|null; const reasonEl=document.getElementById(`reason-${it.id}`) as HTMLInputElement|null; runAction({action:'SUBMIT_STOCK_OPNAME', itemId: it.id, physicalQty: Number(physEl?.value ?? it.physicalQty), reason: reasonEl?.value || ''}); }} className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold disabled:opacity-50">Simpan Hitung Item</button></div>; })}
              {currentItems.length===0 && <div className="text-sm text-slate-500">Sesi ini belum memiliki item.</div>}
            </div>
          </>}
        </> : <>
          <p className="text-sm text-slate-500">Quick SO mandiri (langsung posting). Gunakan hanya jika tidak ada sesi HOD.</p>
          <select value={quickBahanId} onChange={(e)=>setQuickBahanId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-3 text-sm bg-white">{bahan.map((b:any)=>(<option key={b.id} value={b.id}>{b.name} (Sistem: {fmt(b.currentStock)} {b.unit})</option>))}</select>
          <input inputMode="decimal" type="number" min="0" step="0.01" placeholder="Qty fisik di rak" value={quickQty} onChange={(e)=>setQuickQty(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-3 text-sm" />
          <input placeholder="Catatan / alasan selisih" value={quickReason} onChange={(e)=>setQuickReason(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-3 text-sm" />
          <button disabled={busy||!quickQty||!quickBahanId} onClick={()=>{runAction({action:'SUBMIT_STOCK_OPNAME', bahanId:quickBahanId, physicalQty:Number(quickQty), reason:quickReason}); setQuickQty(''); setQuickReason('');}} className="w-full bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-xl px-4 py-3 text-sm disabled:opacity-50">Posting Hasil Quick SO</button>
        </>}
      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold mb-2">Stok Bahan Baku</h3>
        <div className="space-y-2">{bahan.map((b:any)=>(<div key={b.id} className="flex items-center justify-between text-sm border-b border-slate-100 pb-2"><div><div className="font-medium">{b.name}</div><div className="text-xs text-slate-500">{b.rackLocation||'-'}</div></div><div className="font-semibold">{fmt(b.currentStock)} {b.unit}</div></div>))}</div>
      </div>
    </div>;
  }
  if (menu === 'history') {
    const myMachineIds = new Set(myTasks.filter((t:any)=>{ const o=orders.find((x:any)=>x.id===t.orderId); return o && ['ASSIGNED','IN_PROGRESS','ON_HOLD'].includes(o.productionStatus); }).map((t:any)=>t.machineId).filter(Boolean));
    const myMachines = machines.filter((m:any)=>myMachineIds.has(m.id));
    const done = myTasks.filter((t:any)=>{ const o=orders.find((x:any)=>x.id===t.orderId); return o && ['READY_TO_SHIP','DELIVERED','FINISHING_QC','AWAITING_QC','STOCKED'].includes(o.productionStatus) && t.completedAt; }).sort((a:any,b:any)=>new Date(b.completedAt).getTime()-new Date(a.completedAt).getTime());
    return <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4 flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-bold text-[#0A3665]">Log Kerja Saya</h3><p className="text-sm text-slate-500">Unduh riwayat tugas selesai dalam format Excel.</p></div>
        <button onClick={()=>exportToExcel('log-kerja.xlsx','Log Kerja', done.map((t:any)=>{ const o=orders.find((x:any)=>x.id===t.orderId); return {'No SPK':t.spkNumber,'Tahap':t.taskStage,'Item':o?.itemName||'-','No PO/SPK Stok':o?.wmsPoNumber||'-','Hasil Baik':t.actualQty||0,'Waste':t.wasteQty||0,'Rak':o?.storageRackCode||'-','Status':o?.productionStatus||'-','Selesai':t.completedAt?new Date(t.completedAt).toLocaleString('id-ID'):'-','Catatan':t.notes||''}; }))} className="px-4 py-3 min-h-[48px] rounded-xl bg-[#009944] text-white text-sm font-bold">Export Log Kerja (.xlsx)</button>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold mb-3">Mesin yang Sedang Saya Operasikan</h3>
        {myMachines.length===0 ? <p className="text-sm text-slate-500">Tidak ada mesin aktif milik tugas Anda saat ini.</p> : <div className="grid gap-3">{myMachines.map((m:any)=>{ const t = myActive.find((x:any)=>x.machineId===m.id); const o = t ? orders.find((x:any)=>x.id===t.orderId) : null; return <div key={m.id} className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-3"><div className="flex items-center justify-between gap-2"><div><div className="font-semibold">{m.name}</div><div className="text-xs text-slate-500">{m.machineCode} • {t?.spkNumber || '-'} {o?`• ${o.itemName}`:''}</div></div><span className={`px-2 py-1 rounded-full text-xs font-bold ${m.status==='RUNNING'?'bg-emerald-100 text-emerald-700':m.status==='MAINTENANCE'?'bg-amber-100 text-amber-700':'bg-slate-100 text-slate-700'}`}>{m.status}</span></div><div className="flex gap-2 mt-2"><button disabled={busy} onClick={()=>runAction({action:'UPDATE_MACHINE_STATUS', machineId:m.id, status:'IDLE'})} className="flex-1 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Set IDLE</button><button disabled={busy} onClick={()=>runAction({action:'UPDATE_MACHINE_STATUS', machineId:m.id, status:'MAINTENANCE'})} className="flex-1 py-2 rounded-lg bg-amber-100 text-amber-800 text-xs font-semibold">Maintenance</button></div></div>; })}</div>}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold mb-3">Riwayat Tugas Saya</h3>
        <div className="space-y-2">{done.map((t:any)=>{ const o=orders.find((x:any)=>x.id===t.orderId); if(!o) return null; const dur = (t.startedAt && t.completedAt) ? (new Date(t.completedAt).getTime()-new Date(t.startedAt).getTime()) : 0; return <div key={t.id} className="border border-slate-200 rounded-lg p-3 text-sm"><div className="flex items-center justify-between gap-2 flex-wrap"><div className="flex items-center gap-2 flex-wrap"><span className="font-mono text-xs font-bold">{t.spkNumber}</span>{stageBadge(t.taskStage)}{badge(o.productionStatus)}</div><div className="text-xs text-slate-500">{t.completedAt ? new Date(t.completedAt).toLocaleString('id-ID') : '-'}</div></div><div className="font-medium mt-1">{o.itemName}</div><div className="text-xs text-slate-500 mt-1">Hasil: {fmt(t.actualQty||0)} • Waste: {fmt(t.wasteQty||0)} • Rak: {o.storageRackCode||'-'} • Durasi: {dur?fmtDur(dur):'-'}</div>{t.notes && <div className="text-xs text-slate-600 mt-1">Catatan: {t.notes}</div>}</div>; })}{done.length===0 && <p className="text-sm text-slate-500">Belum ada riwayat.</p>}</div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold mb-3">Status Mesin (Semua)</h3>
        <div className="space-y-2">{machines.map((m:any)=>(<div key={m.id} className="flex items-center justify-between border border-slate-100 rounded-lg px-3 py-2"><div><div className="font-medium text-sm">{m.name}</div><div className="text-xs text-slate-500">{m.machineCode}</div></div><span className={`px-2 py-1 rounded-full text-xs font-bold ${m.status==='RUNNING'?'bg-emerald-100 text-emerald-700':m.status==='MAINTENANCE'?'bg-amber-100 text-amber-700':'bg-slate-100 text-slate-700'}`}>{m.status}</span></div>))}</div>
      </div>
    </div>;
  }

  return null;
}
