'use client';
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, Plus, Printer, Wallet, X } from 'lucide-react';
import { exportToExcel } from '@/lib/excel-import';

function fmt(n: any) { const v = Number(n || 0); return Number.isFinite(v) ? v.toLocaleString('id-ID') : '0'; }
function money(n: any) { return `Rp ${fmt(n)}`; }
function num(v: any) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function ymd(d?: any) { if (!d) return new Date().toISOString().slice(0, 10); const dt = new Date(d); return isNaN(dt.getTime()) ? String(d).slice(0, 10) : dt.toISOString().slice(0, 10); }

const inputCls = 'w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm min-h-[44px] focus:outline-none focus:ring-2 focus:ring-[#B3D6EC]';
const btnPrimary = 'min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#0A3665] hover:bg-[#0068B7] disabled:opacity-50';
const btnGreen = 'min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-[#009944] hover:bg-[#00813a] disabled:opacity-50';
const btnGhost = 'min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-300 bg-white hover:bg-slate-50';

function isCashBankAccount(a: any) {
  const code = String(a?.accountCode || '').trim();
  const name = String(a?.accountName || '').toLowerCase();
  return ['1111', '1112', '1-101', '1-102', '1101', '1102'].includes(code) || /kas|bank/.test(name);
}
function isAR(a: any) { const code = String(a?.accountCode || ''); const name = String(a?.accountName || '').toLowerCase(); return ['1121', '1-201', '1201'].includes(code) || /piutang/.test(name); }
function isAP(a: any) { const code = String(a?.accountCode || ''); const name = String(a?.accountName || '').toLowerCase(); return ['2111', '2-110', '2101'].includes(code) || /utang usaha|hutang usaha/.test(name); }

function ModalShell({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-end md:items-center justify-center p-0 md:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`bg-white w-full ${wide ? 'md:max-w-5xl' : 'md:max-w-2xl'} md:rounded-2xl rounded-t-2xl shadow-2xl max-h-[92vh] overflow-hidden flex flex-col`}>
        <div className="px-4 md:px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <h3 className="font-bold text-[#0A3665] text-base md:text-lg">{title}</h3>
          <button onClick={onClose} className="w-10 h-10 rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-100"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-4 md:p-5 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body
  );
}

function PayInvoiceModal({ inv, cashAccounts, busy, onClose, onSubmit }: any) {
  const sisa = Math.max(0, num(inv?.totalAmount) - num(inv?.paidAmount));
  const [amount, setAmount] = useState(String(sisa));
  const [cashCoaId, setCashCoaId] = useState(cashAccounts[0]?.id || '');
  const [full, setFull] = useState(true);
  return (
    <ModalShell title={`Catat Pelunasan ${inv?.invoiceNumber || ''}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="bg-slate-50 rounded-xl p-3 text-sm grid grid-cols-2 gap-2">
          <div><div className="text-slate-500 text-xs">Total Tagihan</div><div className="font-bold">{money(inv?.totalAmount)}</div></div>
          <div><div className="text-slate-500 text-xs">Sisa</div><div className="font-bold text-rose-700">{money(sisa)}</div></div>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={full} onChange={(e) => { setFull(e.target.checked); if (e.target.checked) setAmount(String(sisa)); }} />Pelunasan penuh</label>
        <div>
          <label className="text-xs font-semibold text-slate-600">Nominal Pembayaran</label>
          <input type="number" className={inputCls} value={amount} onChange={(e) => { setAmount(e.target.value); setFull(false); }} min={1} max={sisa} />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600">Terima ke Akun (Kas/Bank)</label>
          <select className={inputCls} value={cashCoaId} onChange={(e) => setCashCoaId(e.target.value)}>
            {cashAccounts.map((a: any) => <option key={a.id} value={a.id}>{a.accountCode} - {a.accountName}</option>)}
          </select>
        </div>
        <div className="flex gap-2 pt-2">
          <button className={btnGhost} onClick={onClose}>Batal</button>
          <button className={btnGreen} disabled={busy || !cashCoaId || num(amount) <= 0} onClick={() => onSubmit({ invoiceId: inv.id, amount: num(amount), cashCoaId })}>Simpan Pelunasan</button>
        </div>
      </div>
    </ModalShell>
  );
}

function PayPurchaseModal({ purchase, supplier, cashAccounts, busy, onClose, onSubmit }: any) {
  const sisa = Math.max(0, num(purchase?.totalAmount) - num(purchase?.paidAmountCalc));
  const [amount, setAmount] = useState(String(sisa));
  const [cashCoaId, setCashCoaId] = useState(cashAccounts[0]?.id || '');
  return (
    <ModalShell title="Bayar Utang Supplier" onClose={onClose}>
      <div className="space-y-3">
        <div className="bg-slate-50 rounded-xl p-3 text-sm">
          <div className="font-semibold text-[#0A3665]">{purchase?.purchaseNo}</div>
          <div className="text-slate-600">{supplier?.name || '-'} • Sisa utang: <span className="font-bold text-rose-700">{money(sisa)}</span></div>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600">Nominal Bayar</label>
          <input type="number" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} min={1} max={sisa} />
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600">Bayar dari (Kas/Bank)</label>
          <select className={inputCls} value={cashCoaId} onChange={(e) => setCashCoaId(e.target.value)}>
            {cashAccounts.map((a: any) => <option key={a.id} value={a.id}>{a.accountCode} - {a.accountName}</option>)}
          </select>
        </div>
        <p className="text-xs text-slate-500">Jurnal otomatis: Dr Utang Usaha / Cr Kas atau Bank.</p>
        <div className="flex gap-2 pt-2">
          <button className={btnGhost} onClick={onClose}>Batal</button>
          <button className={btnGreen} disabled={busy || !cashCoaId || num(amount) <= 0} onClick={() => onSubmit({ purchaseId: purchase.id, amount: num(amount), cashCoaId })}>Bayar Utang</button>
        </div>
      </div>
    </ModalShell>
  );
}

function PurchaseModal({ suppliers, bahan, cashAccounts, busy, onClose, onSubmit }: any) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(ymd(new Date()));
  const [paymentMethod, setPaymentMethod] = useState('CREDIT');
  const [ppnEnabled, setPpnEnabled] = useState(true);
  const [cashCoaCode, setCashCoaCode] = useState(cashAccounts[0]?.accountCode || '1112');
  const [items, setItems] = useState<any[]>([{ bahanId: bahan[0]?.id || '', qty: '1', unitCost: String(bahan[0]?.movingAvgCost || '') }]);
  const subtotal = items.reduce((s, it) => s + (num(it.qty) * num(it.unitCost)), 0);
  const ppn = ppnEnabled ? Math.round(subtotal * 0.11) : 0;
  const total = subtotal + ppn;
  const setItem = (idx: number, patch: any) => setItems((prev) => prev.map((it, i) => i === idx ? { ...it, ...patch } : it));
  const addItem = () => setItems((prev) => [...prev, { bahanId: bahan[0]?.id || '', qty: '1', unitCost: '' }]);
  const removeItem = (idx: number) => setItems((prev) => prev.filter((_, i) => i !== idx));
  return (
    <ModalShell title="Input Faktur Pembelian Bahan" onClose={onClose} wide>
      <div className="space-y-4">
        <div className="grid md:grid-cols-2 gap-3">
          <div><label className="text-xs font-semibold text-slate-600">Supplier</label><select className={inputCls} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>{suppliers.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div><label className="text-xs font-semibold text-slate-600">No. Faktur Supplier</label><input className={inputCls} value={supplierInvoiceNo} onChange={(e) => setSupplierInvoiceNo(e.target.value)} placeholder="Contoh: INV-SUP-001" /></div>
          <div><label className="text-xs font-semibold text-slate-600">Tanggal</label><input type="date" className={inputCls} value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} /></div>
          <div><label className="text-xs font-semibold text-slate-600">Metode Pembayaran</label><select className={inputCls} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}><option value="CREDIT">Kredit / Utang Usaha</option><option value="CASH">Tunai / Bank</option></select></div>
          {paymentMethod === 'CASH' && <div><label className="text-xs font-semibold text-slate-600">Akun Kas/Bank</label><select className={inputCls} value={cashCoaCode} onChange={(e) => setCashCoaCode(e.target.value)}>{cashAccounts.map((a: any) => <option key={a.id} value={a.accountCode}>{a.accountCode} - {a.accountName}</option>)}</select></div>}
          <div className="flex items-end"><label className="flex items-center gap-2 text-sm font-medium min-h-[44px]"><input type="checkbox" checked={ppnEnabled} onChange={(e) => setPpnEnabled(e.target.checked)} />PPN Masukan 11%</label></div>
        </div>

        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="font-semibold text-sm text-[#0A3665]">Item Bahan Baku</div>
            <button className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-bold" onClick={addItem}>+ Tambah Item</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white"><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="p-2">Bahan</th><th className="p-2 w-28">Qty</th><th className="p-2 w-40">Harga Satuan</th><th className="p-2 w-36 text-right">Subtotal</th><th className="p-2 w-16"></th></tr></thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx} className="border-b border-slate-100">
                    <td className="p-2"><select className={inputCls} value={it.bahanId} onChange={(e) => { const b = bahan.find((x: any) => x.id === e.target.value); setItem(idx, { bahanId: e.target.value, unitCost: it.unitCost || String(b?.movingAvgCost || '') }); }}>{bahan.map((b: any) => <option key={b.id} value={b.id}>{b.skuCode} - {b.name} ({b.unit})</option>)}</select></td>
                    <td className="p-2"><input type="number" className={inputCls} value={it.qty} onChange={(e) => setItem(idx, { qty: e.target.value })} min={1} /></td>
                    <td className="p-2"><input type="number" className={inputCls} value={it.unitCost} onChange={(e) => setItem(idx, { unitCost: e.target.value })} min={0} /></td>
                    <td className="p-2 text-right font-semibold">{money(num(it.qty) * num(it.unitCost))}</td>
                    <td className="p-2 text-center">{items.length > 1 && <button className="text-rose-600 text-xs font-bold px-2 py-2" onClick={() => removeItem(idx)}>Hapus</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-slate-50 rounded-xl p-3 text-sm space-y-1">
          <div className="flex justify-between"><span>Subtotal</span><span className="font-semibold">{money(subtotal)}</span></div>
          <div className="flex justify-between"><span>PPN Masukan (11%)</span><span className="font-semibold">{money(ppn)}</span></div>
          <div className="flex justify-between text-base font-bold text-[#0A3665]"><span>Total</span><span>{money(total)}</span></div>
          <p className="text-xs text-slate-500 pt-1">Stok bahan bertambah otomatis dan moving average cost diperbarui. Jurnal otomatis diposting (balance).</p>
        </div>

        <div className="flex gap-2 justify-end">
          <button className={btnGhost} onClick={onClose}>Batal</button>
          <button className={btnPrimary} disabled={busy || !supplierId || items.length === 0} onClick={() => onSubmit({ supplierId, supplierInvoiceNo, purchaseDate, paymentMethod, ppnEnabled, cashCoaCode, items: items.map((it) => ({ bahanId: it.bahanId, qty: num(it.qty), unitCost: num(it.unitCost) })) })}>Posting Pembelian</button>
        </div>
      </div>
    </ModalShell>
  );
}

function ManualJournalModal({ coa, busy, onClose, onSubmit }: any) {
  const [trxDate, setTrxDate] = useState(ymd(new Date()));
  const [referenceNo, setReferenceNo] = useState(`MANUAL-${Date.now().toString().slice(-6)}`);
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<any[]>([
    { accountCode: coa[0]?.accountCode || '', description: '', debit: '', credit: '' },
    { accountCode: coa[1]?.accountCode || '', description: '', debit: '', credit: '' },
  ]);
  const totalDebit = lines.reduce((s, l) => s + num(l.debit), 0);
  const totalCredit = lines.reduce((s, l) => s + num(l.credit), 0);
  const balanced = Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;
  const setLine = (idx: number, patch: any) => setLines((prev) => prev.map((l, i) => i === idx ? { ...l, ...patch } : l));
  const addLine = () => setLines((prev) => [...prev, { accountCode: coa[0]?.accountCode || '', description: '', debit: '', credit: '' }]);
  const removeLine = (idx: number) => setLines((prev) => prev.filter((_, i) => i !== idx));
  return (
    <ModalShell title="Input Jurnal Manual / Memorial" onClose={onClose} wide>
      <div className="space-y-4">
        <div className="grid md:grid-cols-3 gap-3">
          <div><label className="text-xs font-semibold text-slate-600">Tanggal</label><input type="date" className={inputCls} value={trxDate} onChange={(e) => setTrxDate(e.target.value)} /></div>
          <div><label className="text-xs font-semibold text-slate-600">No. Referensi</label><input className={inputCls} value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} /></div>
          <div><label className="text-xs font-semibold text-slate-600">Keterangan Umum</label><input className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Contoh: Biaya listrik Desember" /></div>
        </div>
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="font-semibold text-sm text-[#0A3665]">Baris Jurnal</div>
            <button className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-bold" onClick={addLine}>+ Tambah Baris</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="p-2">Akun COA</th><th className="p-2">Keterangan</th><th className="p-2 w-36">Debit</th><th className="p-2 w-36">Kredit</th><th className="p-2 w-16"></th></tr></thead>
              <tbody>
                {lines.map((l, idx) => (
                  <tr key={idx} className="border-b border-slate-100">
                    <td className="p-2"><select className={inputCls} value={l.accountCode} onChange={(e) => setLine(idx, { accountCode: e.target.value })}>{coa.map((a: any) => <option key={a.id} value={a.accountCode}>{a.accountCode} - {a.accountName}</option>)}</select></td>
                    <td className="p-2"><input className={inputCls} value={l.description} onChange={(e) => setLine(idx, { description: e.target.value })} placeholder={description || 'Keterangan baris'} /></td>
                    <td className="p-2"><input type="number" className={inputCls} value={l.debit} onChange={(e) => setLine(idx, { debit: e.target.value, credit: e.target.value ? '' : l.credit })} min={0} /></td>
                    <td className="p-2"><input type="number" className={inputCls} value={l.credit} onChange={(e) => setLine(idx, { credit: e.target.value, debit: e.target.value ? '' : l.debit })} min={0} /></td>
                    <td className="p-2 text-center">{lines.length > 2 && <button className="text-rose-600 text-xs font-bold px-2 py-2" onClick={() => removeLine(idx)}>Hapus</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
                <div className={`rounded-xl p-3 text-sm flex flex-wrap gap-4 items-center ${balanced ? 'bg-emerald-50 border border-emerald-200' : 'bg-amber-50 border border-amber-200'}`}>
          <div>Total Debit: <span className="font-bold">{money(totalDebit)}</span></div>
          <div>Total Kredit: <span className="font-bold">{money(totalCredit)}</span></div>
          <div className={`font-bold ${balanced ? 'text-emerald-700' : 'text-amber-700'}`}>{balanced ? 'BALANCE ✓' : 'BELUM BALANCE'}</div>
        </div>
        <div className="flex gap-2 justify-end">
          <button className={btnGhost} onClick={onClose}>Batal</button>
          <button className={btnPrimary} disabled={busy || !balanced} onClick={() => onSubmit({ trxDate, referenceNo, description, lines: lines.map((l) => ({ accountCode: l.accountCode, description: l.description || description, debit: num(l.debit), credit: num(l.credit) })) })}>Posting Jurnal</button>
        </div>
      </div>
    </ModalShell>
  );
}

function InvoicePreviewModal({ inv, order, onClose }: any) {
  const sisa = Math.max(0, num(inv?.totalAmount) - num(inv?.paidAmount));
  const printInvoice = () => {
    const safe = (v: any) => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const html = '<!doctype html><html><head><meta charset="utf-8"/><title>' + safe(inv?.invoiceNumber || 'Invoice') + '</title>' +
      '<style>body{font-family:Arial,sans-serif;color:#0f172a;padding:24px;max-width:900px;margin:0 auto}.hdr{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;border-bottom:3px solid #0A3665;padding-bottom:16px;margin-bottom:16px}.brand{color:#0A3665}.brand h1{margin:0;font-size:28px;letter-spacing:1px}.muted{color:#475569;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{padding:10px;border-bottom:1px solid #e2e8f0;font-size:13px}th{background:#f8fafc;text-align:left}.right{text-align:right}.totals{margin-top:16px;margin-left:auto;max-width:360px}.totals .row{display:flex;justify-content:space-between;padding:6px 0}.grand{font-size:18px;font-weight:700;color:#0A3665;border-top:2px solid #0A3665;padding-top:8px}.badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;background:' + (sisa<=0?'#dcfce7':'#fef3c7') + ';color:' + (sisa<=0?'#166534':'#92400e') + '}@media print{.no-print{display:none}}</style></head>' +
      '<body>' +
      '<div class="hdr"><div style="display:flex;gap:14px;align-items:center"><img src="/logo-modduland.png?v=4" alt="Modduland" style="height:56px;width:auto;object-fit:contain" onerror="this.style.display=\'none\'"/><div class="brand"><h1>MODDULAND</h1><div class="muted">Percetakan &amp; Produksi Modul</div><div class="muted">Invoice Komersial / e-Faktur Pendukung</div></div></div>' +
      '<div style="text-align:right"><div style="font-size:20px;font-weight:700;color:#0A3665">' + safe(inv?.invoiceNumber || '-') + '</div><div class="muted">Faktur Pajak: ' + safe(inv?.taxInvoiceNumber || '-') + '</div><div class="muted">Tanggal: ' + safe(ymd(inv?.issuedAt || new Date())) + '</div><div class="muted">Jatuh Tempo: ' + safe(inv?.dueDate || '-') + '</div><div style="margin-top:8px"><span class="badge">' + (sisa<=0?'LUNAS':'BELUM LUNAS') + '</span></div></div></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:10px"><div><div class="muted">Tagihan Kepada</div><div style="font-weight:700;font-size:15px">' + safe(order?.clientName || '-') + '</div><div class="muted">No. PO WMS: ' + safe(order?.wmsPoNumber || '-') + '</div></div><div><div class="muted">Keterangan</div><div style="font-weight:600">' + safe(order?.itemName || '-') + '</div><div class="muted">Qty: ' + safe(fmt(order?.quantityOrdered || 0)) + ' ' + safe(order?.unit || '') + '</div></div></div>' +
      '<table><thead><tr><th>Deskripsi</th><th class="right">Qty</th><th class="right">Harga</th><th class="right">Jumlah (DPP)</th></tr></thead><tbody><tr><td>' + safe(order?.itemName || 'Pesanan Cetak') + '<div class="muted">PO ' + safe(order?.wmsPoNumber || '-') + '</div></td><td class="right">' + safe(fmt(order?.quantityOrdered || 0)) + '</td><td class="right">' + safe(money(order?.unitPrice || 0)) + '</td><td class="right">' + safe(money(inv?.dppAmount || 0)) + '</td></tr></tbody></table>' +
      '<div class="totals"><div class="row"><span>DPP</span><strong>' + safe(money(inv?.dppAmount || 0)) + '</strong></div><div class="row"><span>PPN (11%)</span><strong>' + safe(money(inv?.ppnAmount || 0)) + '</strong></div><div class="row"><span>PPh 23 (2%)</span><strong>(' + safe(money(inv?.pph23Amount || 0)) + ')</strong></div><div class="row grand"><span>Total Tagihan</span><span>' + safe(money(inv?.totalAmount || 0)) + '</span></div><div class="row"><span>Terbayar</span><strong>' + safe(money(inv?.paidAmount || 0)) + '</strong></div><div class="row"><span>Sisa</span><strong style="color:' + (sisa<=0?'#166534':'#b91c1c') + '">' + safe(money(sisa)) + '</strong></div></div>' +
      '<div style="margin-top:36px;display:grid;grid-template-columns:1fr 1fr;gap:24px;font-size:12px"><div><div class="muted">Catatan</div><div>Terima kasih atas kepercayaan Anda. Pembayaran mohon sesuai nominal tagihan.</div></div><div style="text-align:center"><div class="muted">Hormat kami,</div><div style="height:64px"></div><div style="font-weight:700;color:#0A3665">Modduland</div><div class="muted">Finance, Accounting &amp; Tax</div></div></div>' +
      '<script>window.onload=function(){window.print();}<' + '/script></body></html>';
    const w = window.open('', '_blank', 'width=980,height=800');
    if (!w) return alert('Popup diblokir browser. Izinkan popup untuk cetak invoice.');
    w.document.open(); w.document.write(html); w.document.close();
  };
  return (
    <ModalShell title={`Pratinjau Invoice ${inv?.invoiceNumber || ''}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="border border-slate-200 rounded-xl p-4 bg-white">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b-2 border-[#0A3665] pb-4">
            <div className="flex items-center gap-3">
              <img src="/logo-modduland.png?v=4" alt="Modduland" className="h-12 w-auto object-contain" onError={(e) => { (e.currentTarget as any).style.display = 'none'; }} />
              <div>
                <div className="text-2xl font-extrabold tracking-wide text-[#0A3665]">MODDULAND</div>
                <div className="text-xs text-slate-500">Invoice Komersial / Pendukung e-Faktur</div>
              </div>
            </div>
            <div className="text-sm md:text-right">
              <div className="font-mono font-bold text-[#0A3665] text-lg">{inv?.invoiceNumber}</div>
              <div className="text-slate-500">Faktur Pajak: {inv?.taxInvoiceNumber || '-'}</div>
              <div className="text-slate-500">Jatuh Tempo: {inv?.dueDate || '-'}</div>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-3 mt-4 text-sm">
            <div><div className="text-xs text-slate-500">Tagihan Kepada</div><div className="font-bold">{order?.clientName || '-'}</div><div className="text-slate-500">PO: {order?.wmsPoNumber || '-'}</div></div>
            <div><div className="text-xs text-slate-500">Item</div><div className="font-semibold">{order?.itemName || '-'}</div><div className="text-slate-500">Qty {fmt(order?.quantityOrdered || 0)} {order?.unit || ''} @ {money(order?.unitPrice || 0)}</div></div>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Deskripsi</th><th className="p-2 text-right">DPP</th><th className="p-2 text-right">PPN</th><th className="p-2 text-right">PPh 23</th><th className="p-2 text-right">Total</th></tr></thead>
              <tbody><tr className="border-t"><td className="p-2">{order?.itemName || '-'}</td><td className="p-2 text-right">{money(inv?.dppAmount)}</td><td className="p-2 text-right">{money(inv?.ppnAmount)}</td><td className="p-2 text-right">({money(inv?.pph23Amount)})</td><td className="p-2 text-right font-bold">{money(inv?.totalAmount)}</td></tr></tbody>
            </table>
          </div>
          <div className="mt-3 flex justify-end"><div className="w-full max-w-xs text-sm space-y-1"><div className="flex justify-between"><span>Sisa Tagihan</span><span className={`font-bold ${sisa<=0?'text-emerald-700':'text-rose-700'}`}>{money(sisa)}</span></div></div></div>
        </div>
        <div className="flex gap-2 justify-end">
          <button className={btnGhost} onClick={onClose}>Tutup</button>
          <button className={btnPrimary} onClick={printInvoice}><span className="inline-flex items-center gap-2"><Printer className="w-4 h-4"/>Cetak / Simpan PDF</span></button>
        </div>
      </div>
    </ModalShell>
  );
}

export default function FatWorkspace({ menu, data, session, runAction, busy }: any) {
  const orders = data.orders || [];
  const invoices = data.invoices || [];
  const jurnal = data.jurnal || [];
  const coa = data.coa || [];
  const suppliers = data.suppliers || [];
  const bahan = data.bahan || [];
  const purchases = data.purchases || [];
  const cash = data.cashTransactions || [];

  const cashAccounts = useMemo(() => {
    const list = (coa || []).filter((a: any) => isCashBankAccount(a));
    return list.length > 0 ? list : (coa || []).filter((a: any) => a.accountType === 'ASSET');
  }, [coa]);

  const purchasePaidMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cash || []) {
      if (c.pembelianId && String(c.trxType) === 'OUT_PAYMENT') {
        m.set(c.pembelianId, (m.get(c.pembelianId) || 0) + num(c.amount));
      }
    }
    return m;
  }, [cash]);

  const apRows = useMemo(() => {
    return (purchases || [])
      .map((p: any) => {
        const paid = purchasePaidMap.get(p.id) || (String(p.status) === 'PAID' && String(p.paymentMethod) === 'CREDIT' ? num(p.totalAmount) : 0);
        const remaining = Math.max(0, num(p.totalAmount) - paid);
        return { ...p, paidAmountCalc: paid, remainingAmount: remaining };
      })
      .filter((p: any) => String(p.paymentMethod) === 'CREDIT' && p.remainingAmount > 0.01);
  }, [purchases, purchasePaidMap]);

  const totalUtangUsaha = useMemo(() => apRows.reduce((s: number, p: any) => s + p.remainingAmount, 0), [apRows]);

  const arRows = useMemo(() => {
    return (invoices || []).map((inv: any) => {
      const sisa = Math.max(0, num(inv.totalAmount) - num(inv.paidAmount));
      const due = inv.dueDate ? new Date(inv.dueDate) : null;
      const overdueDays = due ? Math.floor((Date.now() - due.getTime()) / 86400000) : 0;
      const bucket = sisa <= 0 ? 'LUNAS' : (overdueDays <= 30 ? '0-30' : overdueDays <= 60 ? '31-60' : '>60');
      const order = (orders || []).find((o: any) => o.id === inv.orderId);
      return { ...inv, sisa, overdueDays, bucket, order };
    });
  }, [invoices, orders]);

  const unpaidAR = useMemo(() => arRows.filter((r: any) => r.sisa > 0.01), [arRows]);
  const totalPiutang = useMemo(() => unpaidAR.reduce((s: number, r: any) => s + r.sisa, 0), [unpaidAR]);

  const ppnKeluaran = useMemo(() => (invoices || []).reduce((s: number, inv: any) => s + num(inv.ppnAmount), 0), [invoices]);
  const ppnMasukan = useMemo(() => (purchases || []).reduce((s: number, p: any) => s + num(p.ppnAmount), 0), [purchases]);

  const labaKotorBulanIni = useMemo(() => {
    const now = new Date();
    const m = now.getMonth(); const y = now.getFullYear();
    // prefer jurnal SALES lines: revenue (credit 4101/4-100/REVENUE) minus COGS (debit 5101/5-100/COGS)
    let revenue = 0; let cogs = 0; let found = false;
    for (const j of (jurnal || [])) {
      const d = new Date(j.trxDate || j.createdAt);
      if (isNaN(d.getTime()) || d.getMonth() !== m || d.getFullYear() !== y) continue;
      if (String(j.sourceModule) !== 'SALES') continue;
      const acc = (coa || []).find((a: any) => a.id === j.coaId);
      const code = String(acc?.accountCode || '');
      const name = String(acc?.accountName || '').toLowerCase();
      const isRevenue = ['4101', '4-100', '4001'].includes(code) || /pendapatan|penjualan/.test(name) || acc?.accountType === 'REVENUE';
      const isCogs = ['5101', '5-100', '5001'].includes(code) || /hpp|harga pokok|cogs/.test(name) || acc?.accountType === 'COGS';
      if (isRevenue) { revenue += num(j.credit) - num(j.debit); found = true; }
      if (isCogs) { cogs += num(j.debit) - num(j.credit); found = true; }
    }
    if (found) return revenue - cogs;
    // fallback from invoices this month
    const invMonth = (invoices || []).filter((inv: any) => { const d = new Date(inv.issuedAt || inv.dueDate || ''); return !isNaN(d.getTime()) && d.getMonth() === m && d.getFullYear() === y; });
    const dpp = invMonth.reduce((s: number, inv: any) => s + num(inv.dppAmount), 0);
    // rough fallback if no jurnal detail
    return dpp * 0.35;
  }, [jurnal, coa, invoices]);

  const readyToBill = useMemo(() => (orders || []).filter((o: any) => String(o.billingStatus) === 'READY_TO_BILL' && ['READY_TO_BILL', 'READY_TO_SHIP', 'DELIVERED', 'STOCKED'].includes(String(o.productionStatus))), [orders]);

  // local UI state
  const [payInv, setPayInv] = useState<any | null>(null);
  const [payPurchase, setPayPurchase] = useState<any | null>(null);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [showManualJournal, setShowManualJournal] = useState(false);
  const [previewInv, setPreviewInv] = useState<any | null>(null);
  const [billDraft, setBillDraft] = useState<Record<string, any>>({});
  const [glFilter, setGlFilter] = useState('');
  const [importingJurnal, setImportingJurnal] = useState(false);

  const getDraft = (orderId: string) => ({ ppnEnabled: true, applyPph23: false, nsfp: '', ...(billDraft[orderId] || {}) });
  const setDraft = (orderId: string, patch: any) => setBillDraft((prev) => ({ ...prev, [orderId]: { ...getDraft(orderId), ...patch } }));

  const doAction = async (payload: any, after?: () => void) => {
    await runAction(payload);
    if (after) after();
  };

  const onImportJurnal = async (file: File) => {
    try {
      setImportingJurnal(true);
      const { parseImportFile } = await import('@/lib/excel-import');
      const rows = await parseImportFile(file);
      // preview first
      const preview = await fetch('/api/mpress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ADMIN_IMPORT_DATA', entity: 'jurnal_saldo_awal', mode: 'PREVIEW', rows }) }).then(r => r.json());
      if (preview?.error) throw new Error(preview.error);
      const summary = preview.summary || {};
      if ((summary.error || 0) > 0) {
        const firstErr = (preview.rows || []).find((r: any) => r.status === 'ERROR');
        throw new Error(`Import gagal divalidasi. Error: ${summary.error}. Contoh: baris ${firstErr?.rowNum || '-'} ${firstErr?.message || ''}`);
      }
      if (!confirm(`Preview import jurnal/saldo awal:\nTotal: ${summary.total}\nValid: ${summary.valid}\nInsert: ${summary.insert}\n\nLanjut commit?`)) return;
      const commit = await fetch('/api/mpress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ADMIN_IMPORT_DATA', entity: 'jurnal_saldo_awal', mode: 'COMMIT', rows }) }).then(r => r.json());
      if (commit?.error) throw new Error(commit.error);
      alert(`Import jurnal berhasil. Inserted: ${commit?.committed?.inserted || 0}`);
      window.location.reload();
    } catch (e: any) {
      alert(e?.message || 'Gagal import jurnal');
    } finally {
      setImportingJurnal(false);
    }
  };

  const agingBuckets = useMemo(() => {
    const b = { '0-30': 0, '31-60': 0, '>60': 0 } as Record<string, number>;
    for (const r of unpaidAR) { b[r.bucket] = (b[r.bucket] || 0) + r.sisa; }
    return b;
  }, [unpaidAR]);

  const filteredJurnal = useMemo(() => {
    if (!glFilter) return jurnal;
    return (jurnal || []).filter((j: any) => j.coaId === glFilter);
  }, [jurnal, glFilter]);

  const trialBalance = useMemo(() => {
    const map = new Map<string, { account: any; debit: number; credit: number }>();
    for (const j of (jurnal || [])) {
      const acc = (coa || []).find((a: any) => a.id === j.coaId);
      const key = j.coaId || 'unknown';
      if (!map.has(key)) map.set(key, { account: acc || { accountCode: '-', accountName: '(Akun tidak ditemukan)', accountType: '-', normalBalance: 'DEBIT' }, debit: 0, credit: 0 });
      const row = map.get(key)!;
      row.debit += num(j.debit);
      row.credit += num(j.credit);
    }
    return Array.from(map.values()).sort((a, b) => String(a.account.accountCode).localeCompare(String(b.account.accountCode)));
  }, [jurnal, coa]);

  const labaRugi = useMemo(() => {
    let revenue = 0, cogs = 0, expense = 0;
    for (const j of (jurnal || [])) {
      const acc = (coa || []).find((a: any) => a.id === j.coaId);
      if (!acc) continue;
      if (acc.accountType === 'REVENUE') revenue += num(j.credit) - num(j.debit);
      if (acc.accountType === 'COGS') cogs += num(j.debit) - num(j.credit);
      if (acc.accountType === 'EXPENSE') expense += num(j.debit) - num(j.credit);
    }
    return { revenue, cogs, expense, grossProfit: revenue - cogs, netProfit: revenue - cogs - expense };
  }, [jurnal, coa]);

  if (menu === 'dashboard') {
    return <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ['Total Piutang Usaha (AR)', money(totalPiutang), 'text-[#0A3665]'],
          ['Total Utang Usaha (AP)', money(totalUtangUsaha), 'text-rose-700'],
          ['PPN Keluaran / Masukan', `${money(ppnKeluaran)} / ${money(ppnMasukan)}`, 'text-amber-700'],
          ['Estimasi Laba Kotor Bulan Ini', money(labaKotorBulanIni), labaKotorBulanIni >= 0 ? 'text-emerald-700' : 'text-rose-700'],
        ].map(([label, value, cls]: any) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500 leading-snug">{label}</div>
            <div className={`mt-1 text-lg md:text-2xl font-bold break-words ${cls}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid md:grid-cols-3 gap-3">
        {[{k:'0-30', label:'Aging 0-30 Hari', color:'bg-emerald-50 border-emerald-200 text-emerald-800'},{k:'31-60', label:'Aging 31-60 Hari', color:'bg-amber-50 border-amber-200 text-amber-800'},{k:'>60', label:'Aging > 60 Hari', color:'bg-rose-50 border-rose-200 text-rose-800'}].map((b:any)=> (
          <div key={b.k} className={`rounded-xl border p-4 ${b.color}`}><div className="text-xs font-semibold">{b.label}</div><div className="text-xl font-bold mt-1">{money((agingBuckets as any)[b.k] || 0)}</div></div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-bold text-[#0A3665]">Aging Piutang</h3>
            <p className="text-xs text-slate-500">Bucket berdasarkan umur jatuh tempo (hari).</p>
          </div>
          <button onClick={() => exportToExcel('aging-piutang.xlsx', 'Aging Piutang', unpaidAR.map((r: any) => ({
            'Invoice': r.invoiceNumber,
            'Klien': r.order?.clientName || '-',
            'Jatuh Tempo': r.dueDate || '-',
            'Umur (Hari)': r.overdueDays,
            'Bucket': r.bucket,
            'Total (Rp)': num(r.totalAmount),
            'Terbayar (Rp)': num(r.paidAmount),
            'Sisa Piutang (Rp)': r.sisa,
          })))} className={btnGreen}><span className="inline-flex items-center gap-2"><Download className="w-4 h-4"/>Export Aging Piutang (.xlsx)</span></button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs md:text-sm">
            <thead className="bg-slate-50"><tr><th className="p-2 text-left">Invoice</th><th className="p-2 text-left">Klien</th><th className="p-2 text-left">Jatuh Tempo</th><th className="p-2 text-right">Umur</th><th className="p-2 text-center">Bucket</th><th className="p-2 text-right">Sisa</th></tr></thead>
            <tbody className="divide-y">
              {unpaidAR.map((r: any) => (
                <tr key={r.id}>
                  <td className="p-2 font-mono font-semibold">{r.invoiceNumber}</td>
                  <td className="p-2">{r.order?.clientName || '-'}</td>
                  <td className="p-2">{r.dueDate || '-'}</td>
                  <td className={`p-2 text-right font-semibold ${r.overdueDays > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{r.overdueDays > 0 ? `${r.overdueDays} hari` : 'Belum jatuh tempo'}</td>
                  <td className="p-2 text-center"><span className={`px-2 py-1 rounded-full text-[11px] font-bold ${r.bucket === '0-30' ? 'bg-emerald-100 text-emerald-700' : r.bucket === '31-60' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'}`}>{r.bucket}</span></td>
                  <td className="p-2 text-right font-bold">{money(r.sisa)}</td>
                </tr>
              ))}
              {unpaidAR.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Tidak ada piutang terbuka.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>;
  }

  if (menu === 'billing') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold text-[#0A3665]">Penjualan & e-Faktur Pajak (Antrean Siap Tagih)</h3>
        <p className="text-sm text-slate-500">Order dengan status billing <b>READY_TO_BILL</b> (termasuk order delivered). Verifikasi qty, atur PPN/PPh 23, isi NSFP, lalu terbitkan invoice.</p>
      </div>
      {readyToBill.length === 0 && <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">Tidak ada order siap tagih.</div>}
      {readyToBill.map((o: any) => {
        const d = getDraft(o.id);
        const qty = Number(o.allocatedQty || o.quantityOrdered || 0);
        const dpp = qty * num(o.unitPrice);
        const ppn = d.ppnEnabled ? Math.round(dpp * 0.11) : 0;
        const pph = d.applyPph23 ? Math.round(dpp * 0.02) : 0;
        const total = dpp + ppn - pph;
        return (
          <div key={o.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold bg-slate-100 px-2 py-1 rounded">{o.wmsPoNumber}</span>
                  <span className="text-[11px] px-2 py-1 rounded-full bg-amber-100 text-amber-700 font-semibold">{o.productionStatus}</span>
                  <span className="text-[11px] px-2 py-1 rounded-full bg-blue-100 text-blue-700 font-semibold">{o.billingStatus}</span>
                </div>
                <div className="font-bold mt-2 text-slate-800">{o.itemName}</div>
                <div className="text-sm text-slate-500">{o.clientName} • Qty {fmt(qty)} {o.unit || ''} • {money(o.unitPrice)}/unit</div>
              </div>
              <div className="text-sm bg-slate-50 rounded-xl p-3 min-w-[220px]">
                <div className="flex justify-between"><span>DPP</span><span className="font-semibold">{money(dpp)}</span></div>
                <div className="flex justify-between"><span>PPN</span><span className="font-semibold">{money(ppn)}</span></div>
                <div className="flex justify-between"><span>PPh 23</span><span className="font-semibold">({money(pph)})</span></div>
                <div className="flex justify-between font-bold text-[#0A3665] border-t border-slate-200 mt-1 pt-1"><span>Total Tagihan</span><span>{money(total)}</span></div>
              </div>
            </div>
            <div className="grid md:grid-cols-4 gap-3">
              <label className="flex items-center gap-2 text-sm font-medium min-h-[44px]"><input type="checkbox" checked={!!d.ppnEnabled} onChange={(e) => setDraft(o.id, { ppnEnabled: e.target.checked })} />PKP / PPN 11%</label>
              <label className="flex items-center gap-2 text-sm font-medium min-h-[44px]"><input type="checkbox" checked={!!d.applyPph23} onChange={(e) => setDraft(o.id, { applyPph23: e.target.checked })} />Potong PPh 23 (2%)</label>
              <div className="md:col-span-2"><label className="text-xs font-semibold text-slate-600">Nomor Seri Faktur Pajak (NSFP)</label><input className={inputCls} placeholder="Contoh: 010.000-26.00000001" value={d.nsfp} onChange={(e) => setDraft(o.id, { nsfp: e.target.value })} /></div>
            </div>
            <div className="flex justify-end">
              <button disabled={busy} onClick={() => doAction({ action: 'CREATE_INVOICE', orderId: o.id, nsfp: d.nsfp, applyPph23: !!d.applyPph23, ppnEnabled: !!d.ppnEnabled })} className={btnPrimary}>Terbitkan Invoice + e-Faktur + Jurnal</button>
            </div>
          </div>
        );
      })}
    </div>;
  }

  if (menu === 'invoices') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-[#0A3665]">Invoice & e-Faktur Pajak (PPN/PPh 23)</h3>
          <p className="text-sm text-slate-500">Daftar invoice terbit, cetak invoice komersial, catat pelunasan (penuh/cicilan), dan export laporan.</p>
        </div>
        <button onClick={() => exportToExcel('laporan-penjualan-pajak.xlsx', 'Penjualan & Pajak', arRows.map((r: any) => ({
          'Invoice': r.invoiceNumber,
          'No PO': r.order?.wmsPoNumber || '-',
          'Klien': r.order?.clientName || '-',
          'Item': r.order?.itemName || '-',
          'Faktur Pajak': r.taxInvoiceNumber || '-',
          'Tanggal Terbit': r.issuedAt ? ymd(r.issuedAt) : '-',
          'Jatuh Tempo': r.dueDate || '-',
          'DPP (Rp)': num(r.dppAmount),
          'PPN (Rp)': num(r.ppnAmount),
          'PPh23 (Rp)': num(r.pph23Amount),
          'Total (Rp)': num(r.totalAmount),
          'Terbayar (Rp)': num(r.paidAmount),
          'Sisa (Rp)': r.sisa,
          'Status': r.sisa <= 0 ? 'LUNAS' : 'BELUM LUNAS',
        })))} className={btnGreen}><span className="inline-flex items-center gap-2"><Download className="w-4 h-4"/>Export Laporan Penjualan & Pajak (.xlsx)</span></button>
      </div>

      {arRows.map((r: any) => (
        <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-mono text-sm font-bold text-[#0A3665]">{r.invoiceNumber}</div>
              <div className="text-xs text-slate-500">PO: {r.order?.wmsPoNumber || '-'} • {r.order?.clientName || '-'} • Faktur Pajak: {r.taxInvoiceNumber || '-'}</div>
              <div className="text-xs text-slate-500">Jatuh tempo: {r.dueDate || '-'} {r.overdueDays > 0 && r.sisa > 0 ? <span className="text-rose-600 font-semibold">(Overdue {r.overdueDays} hari)</span> : null}</div>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${r.sisa <= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{r.sisa <= 0 ? 'LUNAS' : 'BELUM LUNAS'}</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
            {[['DPP', r.dppAmount], ['PPN', r.ppnAmount], ['PPh23', r.pph23Amount], ['Total', r.totalAmount], ['Terbayar', r.paidAmount], ['Sisa', r.sisa]].map(([label, val]: any) => (
              <div key={label} className="bg-slate-50 p-2 rounded-lg"><div className="text-slate-500">{label}</div><div className="font-semibold">{money(val)}</div></div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={btnGhost} onClick={() => setPreviewInv(r)}><span className="inline-flex items-center gap-2"><Printer className="w-4 h-4"/>Cetak Invoice Komersial</span></button>
            {r.sisa > 0 && <button className={btnGreen} onClick={() => setPayInv(r)}><span className="inline-flex items-center gap-2"><Wallet className="w-4 h-4"/>Catat Pelunasan</span></button>}
          </div>
        </div>
      ))}
      {arRows.length === 0 && <div className="bg-white rounded-xl border p-6 text-sm text-slate-500">Belum ada invoice.</div>}

      {payInv && <PayInvoiceModal inv={payInv} cashAccounts={cashAccounts} busy={busy} onClose={() => setPayInv(null)} onSubmit={(payload: any) => doAction({ action: 'PAY_INVOICE', ...payload }, () => setPayInv(null))} />}
      {previewInv && <InvoicePreviewModal inv={previewInv} order={previewInv.order} onClose={() => setPreviewInv(null)} />}
    </div>;
  }

  if (menu === 'purchase') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-[#0A3665]">Pembelian Bahan & Utang Usaha (AP)</h3>
          <p className="text-sm text-slate-500">Input faktur pembelian (multi-item), posting stok + jurnal otomatis, dan kelola pelunasan utang supplier.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button className={btnPrimary} onClick={() => setShowPurchaseModal(true)}><span className="inline-flex items-center gap-2"><Plus className="w-4 h-4"/>Input Faktur Pembelian Bahan</span></button>
          <button className={btnGreen} onClick={() => exportToExcel('laporan-pembelian.xlsx', 'Pembelian', (purchases || []).map((p: any) => {
            const paid = purchasePaidMap.get(p.id) || (String(p.status) === 'PAID' ? num(p.totalAmount) : 0);
            const sisa = Math.max(0, num(p.totalAmount) - paid);
            return {
              'No Pembelian': p.purchaseNo,
              'Tanggal': p.purchaseDate,
              'Supplier': suppliers.find((s: any) => s.id === p.supplierId)?.name || '-',
              'Subtotal (Rp)': num(p.subtotal),
              'PPN Masukan (Rp)': num(p.ppnAmount),
              'Total (Rp)': num(p.totalAmount),
              'Terbayar (Rp)': paid,
              'Sisa Utang (Rp)': sisa,
              'Metode': p.paymentMethod,
              'Status': p.status,
            };
          }))}><span className="inline-flex items-center gap-2"><Download className="w-4 h-4"/>Export Pembelian (.xlsx)</span></button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold mb-3 text-[#0A3665]">Tagihan Utang Usaha (AP) Belum Lunas</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs md:text-sm">
            <thead className="bg-slate-50"><tr><th className="p-2 text-left">No Pembelian</th><th className="p-2 text-left">Supplier</th><th className="p-2 text-left">Tanggal</th><th className="p-2 text-right">Total</th><th className="p-2 text-right">Sisa Utang</th><th className="p-2 text-left">Aksi</th></tr></thead>
            <tbody className="divide-y">
              {apRows.map((p: any) => (
                <tr key={p.id}>
                  <td className="p-2 font-mono font-semibold">{p.purchaseNo}</td>
                  <td className="p-2">{suppliers.find((s: any) => s.id === p.supplierId)?.name || '-'}</td>
                  <td className="p-2">{p.purchaseDate}</td>
                  <td className="p-2 text-right">{money(p.totalAmount)}</td>
                  <td className="p-2 text-right font-bold text-rose-700">{money(p.remainingAmount)}</td>
                  <td className="p-2"><button className="px-3 py-2 rounded-lg bg-[#009944] text-white text-xs font-bold min-h-[40px]" onClick={() => setPayPurchase(p)}>Bayar Utang Supplier</button></td>
                </tr>
              ))}
              {apRows.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={6}>Tidak ada utang usaha terbuka.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold mb-3 text-[#0A3665]">Riwayat Pembelian Bahan</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs md:text-sm">
            <thead className="bg-slate-50"><tr><th className="p-2 text-left">No</th><th className="p-2 text-left">Tanggal</th><th className="p-2 text-left">Supplier</th><th className="p-2 text-right">Subtotal</th><th className="p-2 text-right">PPN</th><th className="p-2 text-right">Total</th><th className="p-2 text-left">Metode</th><th className="p-2 text-left">Status</th></tr></thead>
            <tbody className="divide-y">
              {(purchases || []).map((p: any) => (
                <tr key={p.id}>
                  <td className="p-2 font-mono">{p.purchaseNo}</td>
                  <td className="p-2">{p.purchaseDate}</td>
                  <td className="p-2">{suppliers.find((s: any) => s.id === p.supplierId)?.name || '-'}</td>
                  <td className="p-2 text-right">{money(p.subtotal)}</td>
                  <td className="p-2 text-right">{money(p.ppnAmount)}</td>
                  <td className="p-2 text-right font-semibold">{money(p.totalAmount)}</td>
                  <td className="p-2">{p.paymentMethod === 'CASH' ? 'Tunai/Bank' : 'Kredit/Utang'}</td>
                  <td className="p-2"><span className={`px-2 py-1 rounded-full text-[11px] font-bold ${String(p.status) === 'PAID' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{p.status}</span></td>
                </tr>
              ))}
              {(purchases || []).length === 0 && <tr><td className="p-4 text-slate-500" colSpan={8}>Belum ada pembelian.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold mb-3 text-[#0A3665]">Riwayat Kas/Bank (Masuk & Keluar)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs md:text-sm">
            <thead className="bg-slate-50"><tr><th className="p-2 text-left">No</th><th className="p-2 text-left">Tanggal</th><th className="p-2 text-left">Tipe</th><th className="p-2 text-right">Amount</th><th className="p-2 text-left">Catatan</th></tr></thead>
            <tbody className="divide-y">
              {(cash || []).map((c: any) => (
                <tr key={c.id}><td className="p-2 font-mono">{c.trxNumber}</td><td className="p-2">{c.trxDate}</td><td className="p-2">{c.trxType}</td><td className={`p-2 text-right font-semibold ${c.trxType === 'IN_RECEIPT' ? 'text-emerald-700' : 'text-rose-700'}`}>{money(c.amount)}</td><td className="p-2">{c.notes || '-'}</td></tr>
              ))}
              {(cash || []).length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Belum ada transaksi kas/bank.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {showPurchaseModal && <PurchaseModal suppliers={suppliers} bahan={bahan} cashAccounts={cashAccounts} busy={busy} onClose={() => setShowPurchaseModal(false)} onSubmit={(payload: any) => doAction({ action: 'PURCHASE_MATERIAL', ...payload }, () => setShowPurchaseModal(false))} />}
      {payPurchase && <PayPurchaseModal purchase={payPurchase} supplier={suppliers.find((s: any) => s.id === payPurchase.supplierId)} cashAccounts={cashAccounts} busy={busy} onClose={() => setPayPurchase(null)} onSubmit={(payload: any) => doAction({ action: 'PAY_PURCHASE', ...payload }, () => setPayPurchase(null))} />}
    </div>;
  }

  // journal & COA
  const selectedCoa = (coa || []).find((a: any) => a.id === glFilter);
  return <div className="space-y-4">
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-bold text-[#0A3665]">Jurnal Umum, Memorial & Laporan Keuangan</h3>
        <p className="text-sm text-slate-500">Posting jurnal manual/memorial, import saldo awal, lihat buku besar per akun, neraca saldo, dan laba rugi.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={btnPrimary} onClick={() => setShowManualJournal(true)}><span className="inline-flex items-center gap-2"><Plus className="w-4 h-4"/>Input Jurnal Manual / Memorial</span></button>
        <button className={btnGhost} onClick={async () => { const m = await import('@/lib/excel-import'); m.downloadImportTemplate('jurnal_saldo_awal'); }}><span className="inline-flex items-center gap-2"><Download className="w-4 h-4"/>Template Jurnal (.xlsx)</span></button>
        <label className={`${btnGhost} cursor-pointer ${importingJurnal ? 'opacity-60 pointer-events-none' : ''}`}>
          <span className="inline-flex items-center gap-2"><FileText className="w-4 h-4"/>{importingJurnal ? 'Mengimpor...' : 'Import Jurnal / Saldo Awal (.xlsx/.csv)'}</span>
          <input type="file" accept=".xlsx,.csv,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onImportJurnal(f); e.currentTarget.value=''; }} />
        </label>
        <button className={btnGreen} onClick={() => exportToExcel('jurnal-umum-buku-besar.xlsx', 'Jurnal Umum', (filteredJurnal || []).map((j: any) => {
          const acc = (coa || []).find((a: any) => a.id === j.coaId);
          return {
            'No Jurnal': j.journalNo,
            'Tanggal': j.trxDate,
            'Referensi': j.referenceNo,
            'Modul': j.sourceModule,
            'Kode Akun': acc?.accountCode || '-',
            'Nama Akun': acc?.accountName || '-',
            'Keterangan': j.description,
            'Debit (Rp)': num(j.debit),
            'Kredit (Rp)': num(j.credit),
          };
        }))}><span className="inline-flex items-center gap-2"><Download className="w-4 h-4"/>Export Jurnal Umum & Buku Besar (.xlsx)</span></button>
      </div>
    </div>

    <div className="grid lg:grid-cols-2 gap-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold text-[#0A3665] mb-3">Ringkasan Laba Rugi</h3>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between"><span>Pendapatan</span><span className="font-semibold">{money(labaRugi.revenue)}</span></div>
          <div className="flex justify-between"><span>HPP / COGS</span><span className="font-semibold text-rose-700">({money(labaRugi.cogs)})</span></div>
          <div className="flex justify-between border-t pt-2 font-bold"><span>Laba Kotor</span><span className={labaRugi.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{money(labaRugi.grossProfit)}</span></div>
          <div className="flex justify-between"><span>Beban Operasional</span><span className="font-semibold text-rose-700">({money(labaRugi.expense)})</span></div>
          <div className="flex justify-between border-t pt-2 font-bold text-base"><span>Laba Bersih (Estimasi)</span><span className={labaRugi.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{money(labaRugi.netProfit)}</span></div>
        </div>
        <p className="text-[11px] text-slate-500 mt-3">Ringkasan dihitung dari jurnal umum yang tersedia (filter periode detail bisa dikembangkan).</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold text-[#0A3665] mb-3">Neraca Saldo (Ringkas)</h3>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 sticky top-0"><tr><th className="p-2 text-left">Akun</th><th className="p-2 text-right">Debit</th><th className="p-2 text-right">Kredit</th><th className="p-2 text-right">Saldo</th></tr></thead>
            <tbody className="divide-y">
              {trialBalance.map((r: any, idx: number) => {
                const saldo = r.debit - r.credit;
                return (
                  <tr key={idx}>
                    <td className="p-2"><span className="font-mono font-semibold mr-1">{r.account.accountCode}</span><span className="text-slate-600">{r.account.accountName}</span></td>
                    <td className="p-2 text-right">{money(r.debit)}</td>
                    <td className="p-2 text-right">{money(r.credit)}</td>
                    <td className={`p-2 text-right font-semibold ${saldo >= 0 ? 'text-slate-800' : 'text-rose-700'}`}>{money(Math.abs(saldo))} {saldo < 0 ? '(Cr)' : ''}</td>
                  </tr>
                );
              })}
              {trialBalance.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={4}>Belum ada jurnal.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h3 className="font-bold text-[#0A3665]">Buku Besar / Jurnal Umum</h3>
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600">Filter Akun COA</label>
          <select className="border border-slate-300 rounded-xl px-3 py-2 text-sm min-h-[44px]" value={glFilter} onChange={(e) => setGlFilter(e.target.value)}>
            <option value="">Semua Akun</option>
            {(coa || []).map((a: any) => <option key={a.id} value={a.id}>{a.accountCode} - {a.accountName}</option>)}
          </select>
        </div>
      </div>
      {selectedCoa && <div className="mb-3 text-xs text-slate-600 bg-slate-50 rounded-lg p-2">Menampilkan buku besar untuk: <span className="font-semibold">{selectedCoa.accountCode} - {selectedCoa.accountName}</span></div>}
      <div className="overflow-x-auto">
        <table className="w-full text-xs md:text-sm">
          <thead className="bg-slate-50"><tr><th className="p-2 text-left">No Jurnal</th><th className="p-2 text-left">Tanggal</th><th className="p-2 text-left">Ref</th><th className="p-2 text-left">Modul</th><th className="p-2 text-left">Akun</th><th className="p-2 text-left">Keterangan</th><th className="p-2 text-right">Debit</th><th className="p-2 text-right">Kredit</th></tr></thead>
          <tbody className="divide-y">
            {(filteredJurnal || []).map((j: any) => {
              const acc = (coa || []).find((a: any) => a.id === j.coaId);
              return (
                <tr key={j.id}>
                  <td className="p-2 font-mono text-[11px]">{j.journalNo}</td>
                  <td className="p-2">{j.trxDate}</td>
                  <td className="p-2 font-mono text-[11px]">{j.referenceNo}</td>
                  <td className="p-2">{j.sourceModule}</td>
                  <td className="p-2"><span className="font-mono">{acc?.accountCode || '-'}</span> <span className="text-slate-500">{acc?.accountName || ''}</span></td>
                  <td className="p-2">{j.description}</td>
                  <td className="p-2 text-right text-emerald-700 font-medium">{num(j.debit) > 0 ? money(j.debit) : '-'}</td>
                  <td className="p-2 text-right text-rose-700 font-medium">{num(j.credit) > 0 ? money(j.credit) : '-'}</td>
                </tr>
              );
            })}
            {(filteredJurnal || []).length === 0 && <tr><td className="p-4 text-slate-500" colSpan={8}>Belum ada data jurnal.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>

    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <h3 className="font-bold text-[#0A3665] mb-3">Master COA</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-xs md:text-sm">
          <thead className="bg-slate-50"><tr><th className="p-2 text-left">Kode</th><th className="p-2 text-left">Nama Akun</th><th className="p-2 text-left">Tipe</th><th className="p-2 text-left">Normal</th><th className="p-2 text-left">Status</th></tr></thead>
          <tbody className="divide-y">
            {(coa || []).map((a: any) => (
              <tr key={a.id}><td className="p-2 font-mono font-bold">{a.accountCode}</td><td className="p-2">{a.accountName}</td><td className="p-2">{a.accountType}</td><td className="p-2">{a.normalBalance}</td><td className="p-2">{a.isActive === false ? <span className="text-slate-400">Nonaktif</span> : <span className="text-emerald-700 font-semibold">Aktif</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>

    {showManualJournal && <ManualJournalModal coa={coa} busy={busy} onClose={() => setShowManualJournal(false)} onSubmit={(payload: any) => doAction({ action: 'CREATE_MANUAL_JOURNAL', ...payload }, () => setShowManualJournal(false))} />}
  </div>;
}
