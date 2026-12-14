'use client';
import React, { useMemo, useState } from 'react';

function fmt(n: any) { return Number(n || 0).toLocaleString('id-ID'); }
function badge(status: string) {
  const map: Record<string,string> = { NEW_FROM_WMS:'bg-amber-50 text-amber-700', ASSIGNED:'bg-blue-50 text-blue-700', IN_PROGRESS:'bg-indigo-50 text-indigo-700', ON_HOLD:'bg-rose-50 text-rose-700', READY_TO_SHIP:'bg-emerald-50 text-emerald-700', DELIVERED:'bg-slate-100 text-slate-700', FINISHING_QC:'bg-purple-50 text-purple-700' };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${map[status]||'bg-slate-100 text-slate-700'}`}>{status}</span>;
}

export default function HodWorkspace({ menu, data, session, runAction, busy }: any) {
  const [selMachine, setSelMachine] = useState<Record<string,string>>({});
  const [selOperator, setSelOperator] = useState<Record<string,string>>({});
  const [selStage, setSelStage] = useState<Record<string,string>>({});
  const [holdReason, setHoldReason] = useState<Record<string,string>>({});
  const [soNote, setSoNote] = useState('');
  const [soPhysical, setSoPhysical] = useState<Record<string,string>>({});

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

  const lowStock = bahan.filter((b:any)=>Number(b.currentStock) <= Number(b.minStockThreshold));
  const urgentOrders = [...orders].filter((o:any)=>['NEW_FROM_WMS','ASSIGNED','IN_PROGRESS','ON_HOLD'].includes(o.productionStatus)).sort((a:any,b:any)=>new Date(a.deadline||a.createdAt).getTime()-new Date(b.deadline||b.createdAt).getTime()).slice(0,6);

  const bomForOrder = (order:any) => {
    const productBom = bom.filter((b:any)=>b.productId === order.produkId);
    return productBom.map((line:any) => {
      const mat = bahan.find((b:any)=>b.id===line.bahanId);
      const need = Number(order.quantityOrdered) * Number(line.qtyPerUnit) * (1 + Number(line.wasteAllowancePct||0)/100);
      const available = Number(mat?.currentStock||0);
      return { ...line, mat, need, available, ok: available >= need };
    });
  };

  if (menu === 'dashboard') {
    return <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          ['Order Baru WMS', orders.filter((o:any)=>o.productionStatus==='NEW_FROM_WMS').length, 'text-amber-600'],
          ['Sedang Cetak (WIP)', orders.filter((o:any)=>['ASSIGNED','IN_PROGRESS'].includes(o.productionStatus)).length, 'text-blue-600'],
          ['Kendala (ON_HOLD)', orders.filter((o:any)=>o.productionStatus==='ON_HOLD').length, 'text-rose-600'],
          ['Siap Kirim', orders.filter((o:any)=>o.productionStatus==='READY_TO_SHIP').length, 'text-emerald-600'],
          ['Mesin Aktif', `${machines.filter((m:any)=>m.status==='RUNNING').length}/${machines.length}`, 'text-slate-800'],
        ].map(([label,val,cls]:any)=>(<div key={label} className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm"><p className="text-xs text-slate-500">{label}</p><p className={`text-2xl font-bold ${cls}`}>{val}</p></div>))}
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <h3 className="font-bold mb-3">Peringatan Stok Minimum (Low Stock Alert)</h3>
          {lowStock.length===0 ? <p className="text-sm text-emerald-600">Semua stok bahan baku aman.</p> : <div className="space-y-2">{lowStock.map((b:any)=>(<div key={b.id} className="flex items-center justify-between bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 text-sm"><div><div className="font-semibold text-rose-800">{b.name}</div><div className="text-xs text-rose-600">Rak {b.rackLocation || '-'} • Min {fmt(b.minStockThreshold)} {b.unit}</div></div><div className="font-bold text-rose-700">{fmt(b.currentStock)} {b.unit}</div></div>))}</div>}
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <h3 className="font-bold mb-3">Order Mendesak / SPK ON_HOLD</h3>
          <div className="space-y-2">
            {urgentOrders.map((o:any)=>(<div key={o.id} className="flex items-center justify-between border border-slate-100 rounded-lg px-3 py-2"><div><div className="text-sm font-semibold">{o.itemName}</div><div className="text-xs text-slate-500">{o.wmsPoNumber} • Deadline: {o.deadline ? new Date(o.deadline).toLocaleDateString('id-ID') : '-'}</div></div>{badge(o.productionStatus)}</div>))}
            {urgentOrders.length===0 && <p className="text-sm text-slate-500">Tidak ada order mendesak.</p>}
          </div>
        </div>
      </div>
    </div>;
  }
  if (menu === 'orders') {
    const incoming = orders.filter((o:any)=>o.productionStatus==='NEW_FROM_WMS');
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex items-center justify-between gap-3">
        <div><h3 className="font-bold">Order Masuk dari WMS (NEW_FROM_WMS)</h3><p className="text-sm text-slate-500">Review spesifikasi, cek simulasi BOM, lalu terbitkan SPK.</p></div>
        <button disabled={busy} onClick={()=>runAction({action:'SIMULATE_WMS_PO'})} className="bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold px-4 py-2 rounded-lg disabled:opacity-50">Simulasi Order WMS</button>
      </div>
      {incoming.length===0 && <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">Belum ada order baru dari WMS.</div>}
      {incoming.map((order:any)=>{
        const lines = bomForOrder(order);
        const allOk = lines.length === 0 ? true : lines.every((l:any)=>l.ok);
        return <div key={order.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap"><span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded font-bold">{order.wmsPoNumber}</span>{badge(order.productionStatus)}<span className="text-xs text-slate-500">Deadline: {order.deadline ? new Date(order.deadline).toLocaleString('id-ID') : '-'}</span></div>
              <h3 className="font-bold text-lg mt-1">{order.itemName}</h3>
              <p className="text-sm text-slate-600">Klien: <b>{order.clientName}</b> • Qty: <b>{fmt(order.quantityOrdered)} {order.unit}</b></p>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <h4 className="font-semibold text-sm mb-2">Spesifikasi Lengkap</h4>
              <div className="text-xs text-slate-700 space-y-1">
                <div><b>Material:</b> {order.specifications?.material || '-'}</div>
                <div><b>Ukuran:</b> {order.specifications?.size || '-'}</div>
                <div><b>Warna:</b> {order.specifications?.color || '-'}</div>
                <div><b>Finishing:</b> {order.specifications?.finishing || '-'}</div>
                <div><b>Link Desain:</b> {order.specifications?.design_url ? <a className="text-blue-600 underline" href={order.specifications.design_url} target="_blank">{order.specifications.design_url}</a> : '-'}</div>
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <h4 className="font-semibold text-sm mb-2">Simulasi Kebutuhan Bahan (BOM)</h4>
              {lines.length===0 ? <p className="text-xs text-amber-700">BOM belum dipetakan untuk produk ini (fallback bahan akan dipakai saat mulai produksi).</p> : (
                <div className="space-y-2">
                  {lines.map((l:any, idx:number)=>(<div key={idx} className="flex items-center justify-between text-xs border-b border-slate-200 pb-1 last:border-0"><div><div className="font-medium">{l.mat?.name || 'Bahan'}</div><div className="text-slate-500">Butuh: {fmt(l.need.toFixed(2))} {l.mat?.unit||''} • Stok: {fmt(l.available)} {l.mat?.unit||''}</div></div><span className={`px-2 py-0.5 rounded-full font-bold ${l.ok?'bg-emerald-100 text-emerald-700':'bg-rose-100 text-rose-700'}`}>{l.ok?'CUKUP':'KURANG'}</span></div>))}
                </div>
              )}
              <div className={`mt-2 text-xs font-semibold ${allOk?'text-emerald-700':'text-rose-700'}`}>{allOk?'Status: Siap diproduksi (stok cukup)':'Status: Ada bahan kurang, tetap bisa terbitkan SPK tapi START akan ditolak jika stok tidak cukup.'}</div>
            </div>
          </div>
          <div className="grid md:grid-cols-4 gap-2">
            <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={selStage[order.id]||'PRINTING'} onChange={(e)=>setSelStage({...selStage,[order.id]:e.target.value})}>
              <option value="PRINTING">Tahap PRINTING</option>
              <option value="FINISHING">Tahap FINISHING</option>
              <option value="QC">Tahap QC</option>
            </select>
            <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={selMachine[order.id]||machines[0]?.id||''} onChange={(e)=>setSelMachine({...selMachine,[order.id]:e.target.value})}>
              {machines.map((m:any)=>(<option key={m.id} value={m.id}>{m.name} ({m.status})</option>))}
            </select>
            <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={selOperator[order.id]||operators[0]?.id||''} onChange={(e)=>setSelOperator({...selOperator,[order.id]:e.target.value})}>
              {operators.map((op:any)=>(<option key={op.id} value={op.id}>{op.name}</option>))}
            </select>
            <button disabled={busy} onClick={()=>runAction({action:'ASSIGN_SPK', orderId:order.id, machineId: selMachine[order.id]||machines[0]?.id, operatorId: selOperator[order.id]||operators[0]?.id, taskStage: selStage[order.id]||'PRINTING'})} className="bg-slate-900 hover:bg-slate-800 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">Validasi & Terbitkan SPK</button>
          </div>
        </div>;
      })}
    </div>;
  }
  if (menu === 'spk') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4"><h3 className="font-bold">Jadwal & Distribusi SPK</h3><p className="text-sm text-slate-500">Kontrol HOD: tahan (ON_HOLD), lanjutkan, atau override penyelesaian tahap.</p></div>
      {tasks.length===0 && <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">Belum ada SPK.</div>}
      {tasks.map((t:any)=>{
        const order = orders.find((o:any)=>o.id===t.orderId);
        if(!order) return null;
        return <div key={t.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div><div className="flex items-center gap-2 flex-wrap"><span className="font-mono text-xs bg-slate-100 px-2 py-1 rounded font-bold">{t.spkNumber}</span>{badge(order.productionStatus)}<span className="text-xs text-slate-500">Tahap: {t.taskStage}</span></div><div className="font-semibold mt-1">{order.itemName} <span className="text-slate-400 font-normal">({order.wmsPoNumber})</span></div><div className="text-xs text-slate-500">Qty: {fmt(order.quantityOrdered)} {order.unit} • Mesin: {machines.find((m:any)=>m.id===t.machineId)?.name || '-'} • Operator: {(data.users||[]).find((u:any)=>u.id===t.operatorId)?.name || '-'}</div>{t.issueCategory && <div className="text-xs text-rose-700 mt-1">Kendala: {t.issueCategory} {t.notes?`- ${t.notes}`:''}</div>}</div>
          </div>
          <div className="flex flex-col md:flex-row gap-2 md:items-center">
            {['ASSIGNED','IN_PROGRESS'].includes(order.productionStatus) && <>
              <input className="border border-slate-300 rounded-lg px-3 py-2 text-sm md:w-72" placeholder="Alasan kendala (untuk Hold)" value={holdReason[t.id]||''} onChange={(e)=>setHoldReason({...holdReason,[t.id]:e.target.value})} />
              <button disabled={busy} onClick={()=>runAction({action:'HOLD_PRODUCTION', orderId:order.id, taskId:t.id, reason: holdReason[t.id]||'Kendala mesin/material'})} className="px-3 py-2 rounded-lg text-sm font-semibold bg-rose-600 text-white disabled:opacity-50">Tahan / Hold</button>
            </>}
            {order.productionStatus==='ON_HOLD' && <button disabled={busy} onClick={()=>runAction({action:'RESUME_PRODUCTION', orderId:order.id, taskId:t.id})} className="px-3 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white disabled:opacity-50">Lanjutkan (Resume)</button>}
            {['IN_PROGRESS','ON_HOLD'].includes(order.productionStatus) && <button disabled={busy} onClick={()=>{ const actual = prompt('Qty aktual hasil baik:', String(order.quantityOrdered)); if(actual===null) return; const waste = prompt('Qty waste/gagal:', '0')||'0'; const rack = prompt('Kode rak penyimpanan:', order.storageRackCode||'FG-RAK-01')||'FG-RAK-01'; runAction({action:'FINISH_TO_RACK', taskId:t.id, orderId:order.id, machineId:t.machineId, actualQty:Number(actual), wasteQty:Number(waste), rackCode:rack}); }} className="px-3 py-2 rounded-lg text-sm font-semibold bg-emerald-600 text-white disabled:opacity-50">Override / Selesaikan Tahap</button>}
          </div>
        </div>;
      })}
    </div>;
  }
  if (menu === 'shipping') {
    const ready = orders.filter((o:any)=>o.productionStatus==='READY_TO_SHIP');
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4"><h3 className="font-bold">Penyimpanan & Ready to Ship</h3><p className="text-sm text-slate-500">Order lolos QC/siap kirim. Validasi QC lalu terbitkan Surat Jalan (DELIVERED) dan kirim log outbound ke WMS.</p></div>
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
            <button disabled={busy} onClick={()=>runAction({action:'DELIVER_ORDER', orderId:o.id})} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg px-4 py-2.5 text-sm disabled:opacity-50">Validasi QC & Terbitkan Surat Jalan (DELIVERED)</button>
          </div>;
        })}
      </div>
    </div>;
  }
  if (menu === 'stock') {
    return <div className="space-y-4">
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <div className="flex items-center justify-between mb-3"><h3 className="font-bold">Kartu Stok Bahan Baku (Real-time)</h3></div>
          <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-2 text-left">Bahan</th><th className="p-2 text-left">Rak</th><th className="p-2 text-right">Stok</th><th className="p-2 text-right">Min</th></tr></thead><tbody className="divide-y">{bahan.map((b:any)=>(<tr key={b.id}><td className="p-2"><div className="font-semibold">{b.name}</div><div className="text-slate-500">{b.skuCode}</div></td><td className="p-2">{b.rackLocation||'-'}</td><td className={`p-2 text-right font-bold ${Number(b.currentStock)<=Number(b.minStockThreshold)?'text-rose-600':'text-slate-800'}`}>{fmt(b.currentStock)} {b.unit}</td><td className="p-2 text-right">{fmt(b.minStockThreshold)}</td></tr>))}</tbody></table></div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <h3 className="font-bold mb-3">Sesi Stock Opname (SO)</h3>
          <div className="flex gap-2 mb-3">
            <input className="border border-slate-300 rounded-lg px-3 py-2 text-sm flex-1" placeholder="Catatan sesi SO" value={soNote} onChange={(e)=>setSoNote(e.target.value)} />
            <button disabled={busy} onClick={()=>{runAction({action:'CREATE_SO_SESSION', scope:'RAW_MATERIAL', notes: soNote}); setSoNote('');}} className="px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold disabled:opacity-50">Buka Sesi SO</button>
          </div>
          <div className="space-y-2 max-h-72 overflow-auto">
            {sos.map((so:any)=>(<div key={so.id} className="border border-slate-200 rounded-lg p-3 text-sm"><div className="flex items-center justify-between gap-2"><div><div className="font-semibold">{so.soNumber}</div><div className="text-xs text-slate-500">{so.scope} • {so.status} • {so.soDate}</div></div>{so.status!=='APPROVED' && <button disabled={busy} onClick={()=>runAction({action:'APPROVE_SO', soId:so.id})} className="px-2.5 py-1.5 rounded bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50">Approve BA SO</button>}</div></div>))}
            {sos.length===0 && <p className="text-sm text-slate-500">Belum ada sesi SO.</p>}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <h3 className="font-bold mb-3">Mutasi Kartu Stok (Inventory Ledger)</h3>
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-2 text-left">Waktu</th><th className="p-2 text-left">Ref</th><th className="p-2 text-left">Tipe</th><th className="p-2 text-left">Item</th><th className="p-2 text-right">Masuk</th><th className="p-2 text-right">Keluar</th><th className="p-2 text-right">Saldo</th></tr></thead><tbody className="divide-y">{ledger.map((l:any)=>{ const name = l.bahanId ? bahan.find((b:any)=>b.id===l.bahanId)?.name : produk.find((p:any)=>p.id===l.produkId)?.name; return <tr key={l.id}><td className="p-2 whitespace-nowrap">{new Date(l.createdAt).toLocaleString('id-ID')}</td><td className="p-2 font-mono">{l.referenceNo}</td><td className="p-2">{l.movementType}</td><td className="p-2">{name || '-'}</td><td className="p-2 text-right text-emerald-700">{Number(l.qtyIn)>0?fmt(l.qtyIn):'-'}</td><td className="p-2 text-right text-rose-700">{Number(l.qtyOut)>0?fmt(l.qtyOut):'-'}</td><td className="p-2 text-right font-semibold">{fmt(l.balanceQty)}</td></tr>; })}</tbody></table></div>
      </div>
    </div>;
  }
  if (menu === 'machines') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4"><h3 className="font-bold">Monitoring Mesin Real-time</h3><p className="text-sm text-slate-500">Pantau status mesin, SPK berjalan, dan ubah status (IDLE / RUNNING / MAINTENANCE).</p></div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {machines.map((m:any)=>{
          const activeTask = tasks.find((t:any)=>t.machineId===m.id && orders.find((o:any)=>o.id===t.orderId && ['ASSIGNED','IN_PROGRESS','ON_HOLD'].includes(o.productionStatus)));
          const activeOrder = activeTask ? orders.find((o:any)=>o.id===activeTask.orderId) : null;
          return <div key={m.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex items-start justify-between gap-2"><div><div className="font-bold">{m.name}</div><div className="text-xs text-slate-500">{m.machineCode} • {m.category}</div></div><span className={`px-2 py-1 rounded-full text-xs font-bold ${m.status==='RUNNING'?'bg-emerald-100 text-emerald-700':m.status==='MAINTENANCE'?'bg-amber-100 text-amber-700':'bg-slate-100 text-slate-700'}`}>{m.status}</span></div>
            <div className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 min-h-[72px]">
              {activeTask ? <><div className="font-semibold">{activeTask.spkNumber}</div><div className="text-xs text-slate-600">{activeOrder?.itemName || '-'}</div><div className="text-xs text-slate-500 mt-1">Status order: {activeOrder?.productionStatus}</div></> : <div className="text-slate-500 text-sm">Tidak ada SPK aktif.</div>}
            </div>
            <div className="flex gap-2">
              <button disabled={busy} onClick={()=>runAction({action:'UPDATE_MACHINE_STATUS', machineId:m.id, status:'IDLE'})} className="flex-1 px-2 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold">Set IDLE</button>
              <button disabled={busy} onClick={()=>runAction({action:'UPDATE_MACHINE_STATUS', machineId:m.id, status:'MAINTENANCE'})} className="flex-1 px-2 py-2 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-semibold">Maintenance</button>
            </div>
          </div>;
        })}
      </div>
    </div>;
  }

  return null;
}
