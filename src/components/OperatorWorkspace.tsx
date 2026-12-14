'use client';
import React, { useState } from 'react';
function fmt(n:any){return Number(n||0).toLocaleString('id-ID');}
function badge(s:string){const m:any={ASSIGNED:'bg-blue-50 text-blue-700',IN_PROGRESS:'bg-indigo-50 text-indigo-700',ON_HOLD:'bg-rose-50 text-rose-700',READY_TO_SHIP:'bg-emerald-50 text-emerald-700',NEW_FROM_WMS:'bg-amber-50 text-amber-700',DELIVERED:'bg-slate-100 text-slate-700'}; return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${m[s]||'bg-slate-100 text-slate-700'}`}>{s}</span>;}

export default function OperatorWorkspace({menu,data,session,runAction,busy}:any){
  const tasks=(data.tasks||[]);
  const orders=(data.orders||[]);
  const bahan=(data.bahan||[]);
  const machines=(data.machines||[]);
  const myTasks = tasks.filter((t:any)=>!session?.id || t.operatorId===session.id || session.role==='ADMIN');
  const [actualQtyMap,setActualQtyMap]=useState<Record<string,string>>({});
  const [wasteQtyMap,setWasteQtyMap]=useState<Record<string,string>>({});
  const [rackMap,setRackMap]=useState<Record<string,string>>({});
  const [reasonMap,setReasonMap]=useState<Record<string,string>>({});
  const [soBahanId,setSoBahanId]=useState(bahan[0]?.id||'');
  const [soPhysicalQty,setSoPhysicalQty]=useState('');
  const [soReason,setSoReason]=useState('');

  if(menu==='tasks'){
    const open = myTasks.filter((t:any)=>{const o=orders.find((x:any)=>x.id===t.orderId); return o && ['ASSIGNED','IN_PROGRESS','ON_HOLD'].includes(o.productionStatus);});
    return <div className="space-y-3">{open.length===0 && <div className="bg-white rounded-xl border p-6 text-sm text-slate-500">Tidak ada tugas aktif.</div>}{open.map((t:any)=>{const o=orders.find((x:any)=>x.id===t.orderId); if(!o) return null; return <div key={t.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2"><div className="flex items-center justify-between gap-2"><span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2 py-1 rounded">{t.spkNumber}</span>{badge(o.productionStatus)}</div><div className="font-bold">{o.itemName}</div><div className="text-xs text-slate-500">{o.wmsPoNumber} • Target {fmt(o.quantityOrdered)} {o.unit}</div><div className="text-xs text-slate-500">Mesin: {machines.find((m:any)=>m.id===t.machineId)?.name||'-'}</div></div>;})}</div>;
  }

  if(menu==='active'){
    const active = myTasks.filter((t:any)=>{const o=orders.find((x:any)=>x.id===t.orderId); return o && ['ASSIGNED','IN_PROGRESS','ON_HOLD'].includes(o.productionStatus);});
    return <div className="space-y-4">{active.length===0 && <div className="bg-white rounded-xl border p-6 text-sm text-slate-500">Belum ada job aktif.</div>}{active.map((t:any)=>{const o=orders.find((x:any)=>x.id===t.orderId); if(!o) return null; return <div key={t.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"><div className="flex items-center justify-between"><div><div className="font-mono text-xs font-bold text-blue-700">{t.spkNumber} • {o.wmsPoNumber}</div><div className="font-bold text-base mt-1">{o.itemName}</div><div className="text-xs text-slate-500">Target {fmt(o.quantityOrdered)} {o.unit}</div></div>{badge(o.productionStatus)}</div>
      {o.productionStatus==='ASSIGNED' && <button disabled={busy} onClick={()=>runAction({action:'START_PRODUCTION', taskId:t.id, orderId:o.id, machineId:t.machineId})} className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">MULAI CETAK (POTONG BAHAN & BUKA WIP)</button>}
      {o.productionStatus==='IN_PROGRESS' && <div className="space-y-3">
        <button disabled={busy} onClick={()=>{const reason = reasonMap[t.id]||prompt('Alasan kendala:')||'Kendala'; setReasonMap({...reasonMap,[t.id]:reason}); runAction({action:'HOLD_PRODUCTION', orderId:o.id, taskId:t.id, reason});}} className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded-xl text-sm disabled:opacity-50">LAPOR KENDALA / HOLD</button>
        <div className="grid grid-cols-3 gap-2"><div><label className="text-[11px] font-semibold text-slate-600">Hasil Baik</label><input type="number" className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2 text-sm" value={actualQtyMap[t.id] ?? String(o.quantityOrdered)} onChange={(e)=>setActualQtyMap({...actualQtyMap,[t.id]:e.target.value})}/></div><div><label className="text-[11px] font-semibold text-slate-600">Waste</label><input type="number" className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2 text-sm" value={wasteQtyMap[t.id] ?? '0'} onChange={(e)=>setWasteQtyMap({...wasteQtyMap,[t.id]:e.target.value})}/></div><div><label className="text-[11px] font-semibold text-slate-600">Kode Rak</label><input className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2 text-sm" value={rackMap[t.id] ?? 'FG-RAK-01'} onChange={(e)=>setRackMap({...rackMap,[t.id]:e.target.value})}/></div></div>
        <button disabled={busy} onClick={()=>runAction({action:'FINISH_TO_RACK', taskId:t.id, orderId:o.id, machineId:t.machineId, actualQty:Number(actualQtyMap[t.id] ?? o.quantityOrdered), wasteQty:Number(wasteQtyMap[t.id] ?? 0), rackCode:rackMap[t.id] ?? 'FG-RAK-01'})} className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-sm disabled:opacity-50">SELESAI & SIMPAN KE RAK (READY TO SHIP)</button>
      </div>}
      {o.productionStatus==='ON_HOLD' && <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-sm text-rose-700">Job sedang ON_HOLD. Menunggu HOD melanjutkan (Resume). {t.issueCategory?`Alasan: ${t.issueCategory}`:''}</div>}
    </div>;})}</div>;
  }

  if(menu==='storage'){
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h3 className="font-bold">Penyimpanan & Stock Opname (SO) Mobile</h3>
        <p className="text-sm text-slate-500">Input hasil hitung fisik bahan baku. Sistem akan menghitung selisih vs stok sistem.</p>
        <select value={soBahanId} onChange={(e)=>setSoBahanId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white">{bahan.map((b:any)=>(<option key={b.id} value={b.id}>{b.name} (Sistem: {fmt(b.currentStock)} {b.unit})</option>))}</select>
        <input type="number" placeholder="Qty fisik di rak" value={soPhysicalQty} onChange={(e)=>setSoPhysicalQty(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
        <input placeholder="Catatan / alasan selisih" value={soReason} onChange={(e)=>setSoReason(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
        <button disabled={busy||!soPhysicalQty||!soBahanId} onClick={()=>{runAction({action:'SUBMIT_STOCK_OPNAME', bahanId:soBahanId, physicalQty:Number(soPhysicalQty), reason:soReason}); setSoPhysicalQty(''); setSoReason('');}} className="w-full bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-lg px-4 py-2.5 text-sm disabled:opacity-50">Posting Hasil SO</button>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold mb-2">Stok Bahan Baku</h3>
        <div className="space-y-2">{bahan.map((b:any)=>(<div key={b.id} className="flex items-center justify-between text-sm border-b border-slate-100 pb-2"><div><div className="font-medium">{b.name}</div><div className="text-xs text-slate-500">{b.rackLocation||'-'}</div></div><div className="font-semibold">{fmt(b.currentStock)} {b.unit}</div></div>))}</div>
      </div>
    </div>;
  }

  // history / machines
  const done = tasks.filter((t:any)=>{const o=orders.find((x:any)=>x.id===t.orderId); return o && ['READY_TO_SHIP','DELIVERED'].includes(o.productionStatus);});
  return <div className="space-y-4">
    <div className="bg-white rounded-xl border border-slate-200 p-4"><h3 className="font-bold mb-3">Riwayat Tugas Selesai</h3>{done.length===0?<p className="text-sm text-slate-500">Belum ada riwayat.</p>:<div className="space-y-2">{done.map((t:any)=>{const o=orders.find((x:any)=>x.id===t.orderId); return <div key={t.id} className="border border-slate-100 rounded-lg p-3 text-sm"><div className="flex items-center justify-between"><span className="font-mono text-xs">{t.spkNumber}</span>{o&&badge(o.productionStatus)}</div><div className="font-medium">{o?.itemName}</div><div className="text-xs text-slate-500">Hasil: {fmt(t.actualQty)} • Waste: {fmt(t.wasteQty)} • Rak: {o?.storageRackCode||'-'}</div></div>;})}</div>}</div>
    <div className="bg-white rounded-xl border border-slate-200 p-4"><h3 className="font-bold mb-3">Status Mesin</h3><div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{machines.map((m:any)=>(<div key={m.id} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between"><div><div className="font-medium text-sm">{m.name}</div><div className="text-xs text-slate-500">{m.machineCode}</div></div><span className={`px-2 py-1 rounded-full text-xs font-bold ${m.status==='RUNNING'?'bg-emerald-100 text-emerald-700':m.status==='MAINTENANCE'?'bg-amber-100 text-amber-700':'bg-slate-100 text-slate-700'}`}>{m.status}</span></div>))}</div></div>
  </div>;
}
