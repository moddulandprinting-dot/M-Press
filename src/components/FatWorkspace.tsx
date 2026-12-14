'use client';
import React, { useState } from 'react';
function fmt(n:any){return Number(n||0).toLocaleString('id-ID');}
function money(n:any){return `Rp ${fmt(n)}`;}

export default function FatWorkspace({menu,data,session,runAction,busy}:any){
  const orders=data.orders||[]; const invoices=data.invoices||[]; const jurnal=data.jurnal||[]; const coa=data.coa||[];
  const suppliers=data.suppliers||[]; const bahan=data.bahan||[]; const purchases=data.purchases||[]; const cash=data.cashTransactions||[];
  const [applyPph23,setApplyPph23]=useState(false);
  const [buy,setBuy]=useState({supplierId:suppliers[0]?.id||'', bahanId:bahan[0]?.id||'', qty:'100', unitCost:'', paymentMethod:'CREDIT'});
  const [payAmt,setPayAmt]=useState<Record<string,string>>({});

  const readyToBill = orders.filter((o:any)=>o.billingStatus==='READY_TO_BILL');
  const unpaid = invoices.filter((inv:any)=>Number(inv.paidAmount||0) < Number(inv.totalAmount||0));
  const aging = unpaid.map((inv:any)=>{const due=inv.dueDate?new Date(inv.dueDate):null; const days = due? Math.floor((Date.now()-due.getTime())/86400000):0; return {...inv, overdueDays:days};});

  if(menu==='dashboard'){
    const totalPiutang = unpaid.reduce((s:number,inv:any)=>s+Number(inv.totalAmount||0)-Number(inv.paidAmount||0),0);
    const overdue = aging.filter((a:any)=>a.overdueDays>0).reduce((s:number,a:any)=>s+Number(a.totalAmount||0)-Number(a.paidAmount||0),0);
    return <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['Antrean Siap Tagih', readyToBill.length,'text-amber-600'],['Invoice Belum Lunas', unpaid.length,'text-rose-600'],['Total Piutang', money(totalPiutang),'text-slate-800'],['Piutang Overdue', money(overdue),'text-rose-700']].map(([l,v,c]:any)=>(<div key={l} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm"><div className="text-xs text-slate-500">{l}</div><div className={`text-xl md:text-2xl font-bold ${c}`}>{v}</div></div>))}
      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-4"><h3 className="font-bold mb-3">Aging Piutang</h3><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Invoice</th><th className="p-2 text-left">Jatuh Tempo</th><th className="p-2 text-right">Sisa</th><th className="p-2 text-right">Umur (hari)</th></tr></thead><tbody className="divide-y">{aging.map((a:any)=>(<tr key={a.id}><td className="p-2 font-mono">{a.invoiceNumber}</td><td className="p-2">{a.dueDate||'-'}</td><td className="p-2 text-right font-semibold">{money(Number(a.totalAmount)-Number(a.paidAmount||0))}</td><td className={`p-2 text-right font-bold ${a.overdueDays>0?'text-rose-600':'text-emerald-600'}`}>{a.overdueDays>0?`${a.overdueDays} (Overdue)`:'Belum jatuh tempo'}</td></tr>))}{aging.length===0 && <tr><td className="p-3 text-slate-500" colSpan={4}>Tidak ada piutang terbuka.</td></tr>}</tbody></table></div></div>
    </div>;
  }

  if(menu==='billing'){
    return <div className="space-y-4"><div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3"><div><h3 className="font-bold">Antrean Siap Tagih</h3><p className="text-sm text-slate-500">Order READY_TO_BILL dari produksi.</p></div><label className="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={applyPph23} onChange={(e)=>setApplyPph23(e.target.checked)} />Potong PPh 23 (2%)</label></div>
      {readyToBill.length===0 && <div className="bg-white rounded-xl border p-6 text-sm text-slate-500">Tidak ada order siap tagih.</div>}
      {readyToBill.map((o:any)=>(<div key={o.id} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"><div><div className="font-mono text-xs font-bold bg-slate-100 inline-block px-2 py-1 rounded">{o.wmsPoNumber}</div><div className="font-bold mt-1">{o.itemName}</div><div className="text-sm text-slate-500">{o.clientName} • Qty {fmt(o.quantityOrdered)} • {money(o.unitPrice)}/unit</div></div><button disabled={busy} onClick={()=>runAction({action:'CREATE_INVOICE', orderId:o.id, applyPph23})} className="bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold px-4 py-2.5 rounded-lg disabled:opacity-50">Terbitkan Invoice + e-Faktur & Jurnal</button></div>))}
    </div>;
  }

  if(menu==='invoices'){
    return <div className="space-y-4"><div className="bg-white rounded-xl border border-slate-200 p-4"><h3 className="font-bold">Invoice & e-Faktur Pajak (PPN/PPh 23)</h3><p className="text-sm text-slate-500">Daftar invoice, status bayar, dan pelunasan (CASH IN).</p></div>
      {invoices.map((inv:any)=>{ const sisa = Number(inv.totalAmount||0)-Number(inv.paidAmount||0); return <div key={inv.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><div><div className="font-mono text-xs font-bold">{inv.invoiceNumber}</div><div className="text-xs text-slate-500">Faktur Pajak: {inv.taxInvoiceNumber||'-'} • Jatuh tempo: {inv.dueDate||'-'}</div></div><span className={`px-2 py-1 rounded-full text-xs font-semibold ${sisa<=0?'bg-emerald-100 text-emerald-700':'bg-amber-100 text-amber-700'}`}>{sisa<=0?'LUNAS':'BELUM LUNAS'}</span></div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs"><div className="bg-slate-50 p-2 rounded"><div className="text-slate-500">DPP</div><div className="font-semibold">{money(inv.dppAmount)}</div></div><div className="bg-slate-50 p-2 rounded"><div className="text-slate-500">PPN</div><div className="font-semibold">{money(inv.ppnAmount)}</div></div><div className="bg-slate-50 p-2 rounded"><div className="text-slate-500">PPh23</div><div className="font-semibold">{money(inv.pph23Amount)}</div></div><div className="bg-slate-50 p-2 rounded"><div className="text-slate-500">Total Tagihan</div><div className="font-semibold">{money(inv.totalAmount)}</div></div><div className="bg-slate-50 p-2 rounded"><div className="text-slate-500">Sisa</div><div className="font-semibold">{money(sisa)}</div></div></div>
        {sisa>0 && <div className="flex gap-2"><input type="number" className="border border-slate-300 rounded-lg px-3 py-2 text-sm flex-1" placeholder="Nominal pelunasan" value={payAmt[inv.id] ?? String(sisa)} onChange={(e)=>setPayAmt({...payAmt,[inv.id]:e.target.value})} /><button disabled={busy} onClick={()=>runAction({action:'PAY_INVOICE', invoiceId:inv.id, amount:Number(payAmt[inv.id] ?? sisa)})} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold disabled:opacity-50">Catat Pelunasan (Cash In)</button></div>}
      </div>;})}
      {invoices.length===0 && <div className="bg-white rounded-xl border p-6 text-sm text-slate-500">Belum ada invoice.</div>}
    </div>;
  }
  if(menu==='purchase'){
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <h3 className="font-bold">Pembelian Bahan Baku (AP) & Jurnal Otomatis</h3>
        <div className="grid md:grid-cols-5 gap-2">
          <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={buy.supplierId} onChange={(e)=>setBuy({...buy,supplierId:e.target.value})}>{suppliers.map((s:any)=>(<option key={s.id} value={s.id}>{s.name}</option>))}</select>
          <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={buy.bahanId} onChange={(e)=>setBuy({...buy,bahanId:e.target.value})}>{bahan.map((b:any)=>(<option key={b.id} value={b.id}>{b.name}</option>))}</select>
          <input type="number" className="border border-slate-300 rounded-lg px-3 py-2 text-sm" placeholder="Qty" value={buy.qty} onChange={(e)=>setBuy({...buy,qty:e.target.value})} />
          <input type="number" className="border border-slate-300 rounded-lg px-3 py-2 text-sm" placeholder="Harga Satuan" value={buy.unitCost} onChange={(e)=>setBuy({...buy,unitCost:e.target.value})} />
          <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm" value={buy.paymentMethod} onChange={(e)=>setBuy({...buy,paymentMethod:e.target.value})}><option value="CREDIT">CREDIT (Utang)</option><option value="CASH">CASH/Bank</option></select>
        </div>
        <button disabled={busy||!buy.supplierId||!buy.bahanId} onClick={()=>runAction({action:'PURCHASE_MATERIAL', supplierId:buy.supplierId, bahanId:buy.bahanId, qty:Number(buy.qty), unitCost:Number(buy.unitCost), paymentMethod:buy.paymentMethod})} className="bg-slate-900 text-white px-4 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50">Posting Pembelian + Stok Masuk + Jurnal</button>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 p-4"><h3 className="font-bold mb-3">Riwayat Pembelian</h3><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">No</th><th className="p-2 text-left">Tanggal</th><th className="p-2 text-left">Supplier</th><th className="p-2 text-right">Total</th><th className="p-2 text-left">Metode</th></tr></thead><tbody className="divide-y">{purchases.map((p:any)=>(<tr key={p.id}><td className="p-2 font-mono">{p.purchaseNo}</td><td className="p-2">{p.purchaseDate}</td><td className="p-2">{suppliers.find((s:any)=>s.id===p.supplierId)?.name||'-'}</td><td className="p-2 text-right font-semibold">{money(p.totalAmount)}</td><td className="p-2">{p.paymentMethod}</td></tr>))}{purchases.length===0 && <tr><td className="p-3 text-slate-500" colSpan={5}>Belum ada pembelian.</td></tr>}</tbody></table></div></div>
      <div className="bg-white rounded-xl border border-slate-200 p-4"><h3 className="font-bold mb-3">Kas/Bank Masuk (Pelunasan Piutang)</h3><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">No</th><th className="p-2 text-left">Tanggal</th><th className="p-2 text-left">Tipe</th><th className="p-2 text-right">Amount</th><th className="p-2 text-left">Catatan</th></tr></thead><tbody className="divide-y">{cash.map((c:any)=>(<tr key={c.id}><td className="p-2 font-mono">{c.trxNumber}</td><td className="p-2">{c.trxDate}</td><td className="p-2">{c.trxType}</td><td className="p-2 text-right font-semibold">{money(c.amount)}</td><td className="p-2">{c.notes||'-'}</td></tr>))}{cash.length===0 && <tr><td className="p-3 text-slate-500" colSpan={5}>Belum ada transaksi kas.</td></tr>}</tbody></table></div></div>
    </div>;
  }

  // journal & COA
  return <div className="space-y-4">
    <div className="bg-white rounded-xl border border-slate-200 p-4"><h3 className="font-bold mb-3">Master COA</h3><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Kode</th><th className="p-2 text-left">Nama Akun</th><th className="p-2 text-left">Tipe</th><th className="p-2 text-left">Normal</th></tr></thead><tbody className="divide-y">{coa.map((a:any)=>(<tr key={a.id}><td className="p-2 font-mono font-bold">{a.accountCode}</td><td className="p-2">{a.accountName}</td><td className="p-2">{a.accountType}</td><td className="p-2">{a.normalBalance}</td></tr>))}</tbody></table></div></div>
    <div className="bg-white rounded-xl border border-slate-200 p-4"><h3 className="font-bold mb-3">Jurnal Umum Otomatis</h3><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">No Jurnal</th><th className="p-2 text-left">Tanggal</th><th className="p-2 text-left">Ref</th><th className="p-2 text-left">Modul</th><th className="p-2 text-left">Keterangan</th><th className="p-2 text-right">Debit</th><th className="p-2 text-right">Kredit</th></tr></thead><tbody className="divide-y">{jurnal.map((j:any)=>(<tr key={j.id}><td className="p-2 font-mono">{j.journalNo}</td><td className="p-2">{j.trxDate}</td><td className="p-2 font-mono">{j.referenceNo}</td><td className="p-2">{j.sourceModule}</td><td className="p-2">{j.description}</td><td className="p-2 text-right text-emerald-700">{Number(j.debit)>0?money(j.debit):'-'}</td><td className="p-2 text-right text-rose-700">{Number(j.credit)>0?money(j.credit):'-'}</td></tr>))}</tbody></table></div></div>
  </div>;
}
