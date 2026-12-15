'use client';
import React, { useMemo, useState } from 'react';
import { downloadImportTemplate, exportToExcel, parseImportFile, type ImportEntity } from '@/lib/excel-import';

function fmt(n: any) { return Number(n || 0).toLocaleString('id-ID'); }
function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
function toCsv(rows: any[]) {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]);
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [keys.join(','), ...rows.map(r => keys.map(k => esc(r[k])).join(','))].join('\n');
}

function Modal({ title, children, onClose, open }: any) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4"><h3 className="font-bold text-lg">{title}</h3><button onClick={onClose} className="px-2 py-1 text-slate-500">✕</button></div>
        {children}
      </div>
    </div>
  );
}
function Input({label, className, ...props}: any) {
  return (<label className="block text-sm"><span className="text-slate-600 text-xs font-medium">{label}</span><input {...props} className={`mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm ${className||''}`} /></label>);
}
function SelectField({label, children, className, ...props}: any) {
  return (<label className="block text-sm"><span className="text-slate-600 text-xs font-medium">{label}</span><select {...props} className={`mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white ${className||''}`}>{children}</select></label>);
}

function ImportModal({ open, onClose, entity, title, busy, onPreview, onCommit, preview, summary, onFile }: any) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-5xl max-h-[92vh] overflow-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4 gap-3">
          <div><h3 className="font-bold text-lg">{title}</h3><p className="text-xs text-slate-500">Upload .xlsx/.csv, preview validasi, lalu commit baris valid.</p></div>
          <button onClick={onClose} className="px-2 py-1 text-slate-500">✕</button>
        </div>
        <div className="flex flex-wrap gap-2 items-center mb-4">
          <button onClick={() => downloadImportTemplate(entity)} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Download Template (.xlsx)</button>
          <label className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
            Pilih File Excel/CSV
            <input type="file" accept=".xlsx,.csv" className="hidden" onChange={onFile} />
          </label>
          {preview?.length > 0 && <button disabled={busy || !summary || summary.valid===0} onClick={onCommit} className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-semibold disabled:opacity-50">Simpan & Jalankan Import ({summary?.valid||0} baris valid)</button>}
        </div>
        {summary && <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4 text-xs">
          <div className="bg-slate-50 border rounded-lg p-2"><div className="text-slate-500">Total Baris</div><div className="font-bold text-lg">{summary.total}</div></div>
          <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-2"><div className="text-emerald-700">Insert Baru</div><div className="font-bold text-lg text-emerald-700">{summary.insert}</div></div>
          <div className="bg-blue-50 border border-blue-100 rounded-lg p-2"><div className="text-blue-700">Update</div><div className="font-bold text-lg text-blue-700">{summary.update}</div></div>
          <div className="bg-rose-50 border border-rose-100 rounded-lg p-2"><div className="text-rose-700">Error</div><div className="font-bold text-lg text-rose-700">{summary.error}</div></div>
          <div className="bg-amber-50 border border-amber-100 rounded-lg p-2"><div className="text-amber-700">Valid</div><div className="font-bold text-lg text-amber-700">{summary.valid}</div></div>
        </div>}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-slate-50"><tr><th className="p-2 text-left">Row</th><th className="p-2 text-left">Key</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">Pesan</th></tr></thead>
            <tbody className="divide-y">
              {(preview||[]).map((r:any, idx:number) => (
                <tr key={idx} className={r.status==='ERROR'?'bg-rose-50/40':r.status==='UPDATE'?'bg-blue-50/30':'bg-emerald-50/20'}>
                  <td className="p-2 font-mono">{r.rowNum}</td>
                  <td className="p-2 font-mono">{r.key || '-'}</td>
                  <td className="p-2"><span className={`px-2 py-0.5 rounded-full font-semibold ${r.status==='ERROR'?'bg-rose-100 text-rose-700':r.status==='UPDATE'?'bg-blue-100 text-blue-700':'bg-emerald-100 text-emerald-700'}`}>{r.status}</span></td>
                  <td className="p-2">{r.message}</td>
                </tr>
              ))}
              {(!preview || preview.length===0) && <tr><td className="p-4 text-slate-500" colSpan={4}>Belum ada file dipreview. Download template lalu upload file isi.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function AdminWorkspace({ menu, data, session, runAction, busy }: any) {
  const users = data.users || []; const bahan = data.bahan || []; const produk = data.produk || []; const bom = data.bom || []; const machines = data.machines || [];
  const coa = data.coa || []; const logs = data.webhookLogs || []; const customers = data.customers || []; const suppliers = data.suppliers || [];
  const orders = data.orders || []; const sos = data.stockOpnames || []; const jurnal = data.jurnal || []; const invoices = data.invoices || []; const purchases = data.purchases || [];

  const [masterTab, setMasterTab] = useState<'bahan'|'produk'|'mesin'|'cs'>('bahan');
  const [modal, setModal] = useState<any>(null); // {type, mode, row}
  const [form, setForm] = useState<any>({});

  // Import state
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
      const res = await fetch('/api/mpress', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'ADMIN_IMPORT_DATA', entity, mode:'PREVIEW', rows }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Preview gagal');
      setImportPreview(json.rows || []); setImportSummary(json.summary || null);
    } catch (e:any) { alert(e.message || 'Preview import gagal'); }
    finally { setImportBusy(false); }
  };
  const handleImportFile = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file || !importEntity) return;
    try {
      const rows = await parseImportFile(file);
      setImportRows(rows);
      await runImportPreview(importEntity, rows);
    } catch (err:any) { alert(err.message || 'Gagal membaca file'); }
    finally { e.target.value = ''; }
  };
  const commitImport = async () => {
    if (!importEntity || importRows.length===0) return;
    if (!confirm('Jalankan import untuk baris valid? Proses ini memakai transaksi database.')) return;
    setImportBusy(true);
    try {
      const res = await fetch('/api/mpress', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'ADMIN_IMPORT_DATA', entity: importEntity, mode:'COMMIT', rows: importRows }) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Import gagal');
      setImportPreview(json.rows || []); setImportSummary(json.summary || null);
      alert('Import selesai. Insert: ' + (json.committed?.inserted||0) + ', Update: ' + (json.committed?.updated||0));
      window.location.reload();
    } catch (err:any) { alert(err.message || 'Import gagal'); }
    finally { setImportBusy(false); }
  };

  const open = (type: string, mode: 'create'|'edit', row?: any) => { setModal({ type, mode, row }); setForm(row ? { ...row } : {}); };
  const close = () => { setModal(null); setForm({}); };
  const submit = async (action: string, payload: any) => { await runAction({ action, ...payload }); close(); };
  const confirmDo = async (msg: string, action: string, payload: any) => { if (confirm(msg)) await runAction({ action, ...payload }); };

  const exportAllJson = () => download(`mpress-backup-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify(data, null, 2), 'application/json');
  const exportCsv = (name: string, rows: any[]) => download(name, toCsv(rows), 'text/csv');
  if (menu === 'users') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-bold">Manajemen User (Super Admin)</h3><p className="text-sm text-slate-500">Tambah, edit, reset password, aktif/nonaktifkan, hapus user (dengan proteksi FK & akun sendiri).</p></div>
        <div className="flex gap-2 flex-wrap"><button onClick={()=>downloadImportTemplate('users')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Download Template</button><button onClick={()=>openImport('users')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Import Excel/CSV</button><button onClick={() => exportToExcel('master-users.xlsx', 'Users', users.map((u:any)=>({Nama:u.name, Email:u.email, Peran:u.role, Aktif:u.isActive?'TRUE':'FALSE'})))} className="px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">Export Data (.xlsx)</button><button onClick={() => exportCsv('users.csv', users)} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Export CSV</button><button onClick={exportAllJson} className="px-3 py-2 rounded-lg bg-slate-200 text-xs font-semibold">Backup JSON</button><button onClick={() => { open('user','create'); setForm({ role:'OPERATOR', isActive:true }); }} className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-semibold">+ Tambah User</button></div>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Nama</th><th className="p-2 text-left">Email</th><th className="p-2 text-left">Role</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">Aksi</th></tr></thead><tbody className="divide-y">{users.map((u:any)=>(<tr key={u.id}><td className="p-2 font-medium">{u.name}{u.id===session?.id && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Akun Anda</span>}</td><td className="p-2 font-mono">{u.email}</td><td className="p-2">{u.role}</td><td className="p-2">{u.isActive?'AKTIF':'NONAKTIF'}</td><td className="p-2"><div className="flex flex-wrap gap-1"><button onClick={()=>open('user','edit',u)} className="px-2 py-1 rounded bg-blue-50 text-blue-700">Edit</button><button onClick={()=>{ const np = prompt('Password baru untuk '+u.email+':'); if(np) submit('ADMIN_RESET_PASSWORD',{userId:u.id,newPassword:np}); }} className="px-2 py-1 rounded bg-amber-50 text-amber-700">Reset PW</button><button onClick={()=>submit('ADMIN_UPDATE_USER',{userId:u.id, isActive: !u.isActive, name:u.name, email:u.email, role:u.role})} className="px-2 py-1 rounded bg-slate-100">{u.isActive?'Nonaktifkan':'Aktifkan'}</button><button disabled={u.id===session?.id} onClick={()=>confirmDo('Hapus user '+u.email+'? (gagal jika ada histori transaksi)', 'ADMIN_DELETE_USER', {userId:u.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700 disabled:opacity-40">Hapus</button></div></td></tr>))}</tbody></table></div>

      <ImportModal open={!!importEntity} onClose={closeImport} entity={importEntity} title={'Import ' + (importEntity ? (String(importEntity).toUpperCase()) : '')} busy={importBusy} preview={importPreview} summary={importSummary} onFile={handleImportFile} onCommit={commitImport} onPreview={()=>{}} />
      <Modal open={!!modal} onClose={close} title={modal?.mode==='create'?'Tambah User':'Edit User'}>
        {modal?.type==='user' && <div className="grid md:grid-cols-2 gap-3">
          <Input label="Nama" value={form.name||''} onChange={(e:any)=>setForm({...form,name:e.target.value})} />
          <Input label="Email" value={form.email||''} onChange={(e:any)=>setForm({...form,email:e.target.value})} />
          {modal.mode==='create' && <Input label="Password" type="password" value={form.password||''} onChange={(e:any)=>setForm({...form,password:e.target.value})} />}
          <SelectField label="Role" value={form.role||'OPERATOR'} onChange={(e:any)=>setForm({...form,role:e.target.value})}><option value="ADMIN">ADMIN</option><option value="HOD">HOD</option><option value="OPERATOR">OPERATOR</option><option value="FAT">FAT</option><option value="STAFF_ADMIN">STAFF_ADMIN</option></SelectField>
          <SelectField label="Status" value={String(form.isActive ?? true)} onChange={(e:any)=>setForm({...form,isActive:e.target.value==='true'})}><option value="true">AKTIF</option><option value="false">NONAKTIF</option></SelectField>
          <div className="md:col-span-2 flex justify-end gap-2 mt-2"><button onClick={close} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={()=> modal.mode==='create' ? submit('ADMIN_CREATE_USER', form) : submit('ADMIN_UPDATE_USER', {userId: modal.row.id, ...form})} className="px-4 py-2 rounded-lg bg-[#0068B7] text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>}
      </Modal>
    </div>;
  }
  if (menu === 'master') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-bold">Master Data (Super Admin)</h3><p className="text-sm text-slate-500">CRUD penuh bahan, produk & BOM, mesin, customer, supplier + import Excel/CSV.</p></div>
        <div className="flex gap-2 flex-wrap">
          {masterTab==='bahan' && <><button onClick={()=>downloadImportTemplate('bahan')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Template Bahan</button><button onClick={()=>openImport('bahan')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Import Bahan</button></>}
          {masterTab==='produk' && <><button onClick={()=>downloadImportTemplate('produk')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Template Produk</button><button onClick={()=>openImport('produk')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Import Produk</button><button onClick={()=>downloadImportTemplate('bom')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Template BOM</button><button onClick={()=>openImport('bom')} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold">Import BOM</button></>}
          {masterTab==='mesin' && <><button onClick={()=>downloadImportTemplate('machines')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Template Mesin</button><button onClick={()=>openImport('machines')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Import Mesin</button></>}
          {masterTab==='cs' && <><button onClick={()=>downloadImportTemplate('customers')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Template Customer</button><button onClick={()=>openImport('customers')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Import Customer</button><button onClick={()=>downloadImportTemplate('suppliers')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Template Supplier</button><button onClick={()=>openImport('suppliers')} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold">Import Supplier</button></>}
          <button onClick={() => {
            if (masterTab === 'bahan') exportToExcel('master-bahan.xlsx', 'Bahan Baku', bahan.map((b:any)=>({'Kode Bahan':b.skuCode,'Nama Bahan':b.name,'Kategori':b.category,'Satuan':b.unit,'Lokasi Rak':b.rackLocation||'','Stok Minimum':Number(b.minStockThreshold||0),'Harga Beli':Number(b.movingAvgCost||0),'Stok Saat Ini':Number(b.currentStock||0),'Status':b.isActive===false?'Nonaktif':'Aktif','Keterangan':b.notes||''})));
            else if (masterTab === 'produk') { exportToExcel('master-produk.xlsx', 'Produk', produk.map((p:any)=>({'Kode Produk':p.productCode,'Nama Produk':p.name,'Kategori':p.category||'','Satuan':p.unit,'Harga Jual Standar':Number(p.baseSellingPrice||0),'HPP Standar':Number(p.standardCost||0),'Avg Cost':Number(p.avgCost||0),'Stok Minimum':Number(p.minStockThreshold||0),'Stok Aktif':Number(p.currentStock||0),'Stok Karantina':Number(p.quarantineStock||0),'Stok Alokasi':Number(p.allocatedStock||0),'Status':p.isActive===false?'Nonaktif':'Aktif','Keterangan':p.notes||''}))); exportToExcel('master-bom.xlsx', 'BOM', bom.map((l:any)=>{ const p=produk.find((x:any)=>x.id===l.productId); const b=bahan.find((x:any)=>x.id===l.bahanId); return {'Kode Produk':p?.productCode||l.productId,'Nama Produk':p?.name||'','Kode Bahan':b?.skuCode||l.bahanId,'Nama Bahan':b?.name||'','Qty per Unit':Number(l.qtyPerUnit||0),'Waste %':Number(l.wasteAllowancePct||0)}; })); }
            else if (masterTab === 'mesin') exportToExcel('master-mesin.xlsx', 'Mesin', machines.map((m:any)=>({'Kode Mesin':m.machineCode,'Nama Mesin':m.name,'Kategori':m.category,'Status':m.status})));
            else exportToExcel('master-customer-supplier.xlsx', 'Customer Supplier', [...customers.map((c:any)=>({Tipe:'CUSTOMER', Kode:c.customerCode, Nama:c.name, NPWP:c.npwp||'', Alamat_Telepon:c.address||'', 'Termin Hari':Number(c.paymentTermsDays||0), 'Entitas WMS':c.isWmsEntity?'TRUE':'FALSE'})), ...suppliers.map((s:any)=>({Tipe:'SUPPLIER', Kode:s.supplierCode, Nama:s.name, NPWP:s.npwp||'', Alamat_Telepon:s.phone||'', 'Termin Hari':Number(s.paymentTermsDays||0), 'Entitas WMS':''}))]);
          }} className="px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">Export Data (.xlsx)</button>
          <button onClick={()=>exportCsv(`master-${masterTab}.csv`, masterTab==='bahan'?bahan:masterTab==='produk'?produk:masterTab==='mesin'?machines:[...customers.map((c:any)=>({...c,_type:'CUSTOMER'})),...suppliers.map((s:any)=>({...s,_type:'SUPPLIER'}))])} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Export CSV</button>
          <button onClick={exportAllJson} className="px-3 py-2 rounded-lg bg-slate-200 text-xs font-semibold">Backup JSON</button>
        </div>
      </div>
      <div className="flex gap-2 flex-wrap">{[['bahan','Bahan Baku'],['produk','Produk & BOM'],['mesin','Mesin'],['cs','Customer & Supplier']].map(([k,l]:any)=>(<button key={k} onClick={()=>setMasterTab(k)} className={`px-3 py-2 rounded-lg text-sm font-semibold ${masterTab===k?'bg-[#0068B7] text-white':'bg-white border border-slate-200 text-slate-700'}`}>{l}</button>))}</div>

      {masterTab==='bahan' && <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex justify-between items-center mb-3"><h4 className="font-bold">Master Bahan Baku</h4><button onClick={()=>{open('bahan','create'); setForm({category:'PAPER',unit:'Rim',minStockThreshold:0,movingAvgCost:0,initialStock:0,isActive:true,notes:''});}} className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-semibold">+ Tambah Bahan</button></div>
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Kode Bahan</th><th className="p-2 text-left">Nama Bahan</th><th className="p-2">Satuan</th><th className="p-2 text-right">Harga Beli</th><th className="p-2">Status</th><th className="p-2 text-left">Keterangan</th><th className="p-2">Kat</th><th className="p-2">Rak</th><th className="p-2 text-right">Stok</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{bahan.map((b:any)=>(<tr key={b.id}><td className="p-2 font-mono">{b.skuCode}</td><td className="p-2">{b.name}</td><td className="p-2">{b.unit}</td><td className="p-2 text-right">Rp {fmt(b.movingAvgCost)}</td><td className="p-2"><span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${b.isActive===false?'bg-slate-100 text-slate-600':'bg-emerald-50 text-emerald-700'}`}>{b.isActive===false?'Nonaktif':'Aktif'}</span></td><td className="p-2">{b.notes||'-'}</td><td className="p-2">{b.category}</td><td className="p-2">{b.rackLocation||'-'}</td><td className="p-2 text-right font-semibold">{fmt(b.currentStock)}</td><td className="p-2"><div className="flex flex-wrap gap-1"><button onClick={()=>open('bahan','edit',b)} className="px-2 py-1 rounded bg-blue-50 text-blue-700">Edit</button><button onClick={()=>{const ns=prompt('Stok baru untuk '+b.name, String(b.currentStock)); if(ns===null) return; const nc=prompt('HPP rata-rata baru', String(b.movingAvgCost)); if(nc===null) return; const reason=prompt('Alasan override stok/HPP:','Koreksi admin')||'Koreksi admin'; submit('ADMIN_OVERRIDE_BAHAN_STOCK',{bahanId:b.id,newStock:Number(ns),newAvgCost:Number(nc),reason});}} className="px-2 py-1 rounded bg-amber-50 text-amber-700">Override Stok/HPP</button><button onClick={()=>confirmDo('Hapus bahan '+b.name+'?', 'ADMIN_DELETE_BAHAN',{bahanId:b.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus</button></div></td></tr>))}</tbody></table></div>
      </div>}

      {masterTab==='produk' && <div className="space-y-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex justify-between items-center mb-3"><h4 className="font-bold">Master Produk</h4><button onClick={()=>{open('produk','create'); setForm({unit:'Pcs',baseSellingPrice:0,minStockThreshold:0,standardCost:0,currentStock:0,isActive:true,category:'',notes:'',defaultSpecs:'{}'});}} className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-semibold">+ Tambah Produk</button></div>
          {produk.map((p:any)=>{ const lines=bom.filter((x:any)=>x.productId===p.id); return <div key={p.id} className="border border-slate-200 rounded-lg p-3 mb-3">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="font-semibold">{p.productCode} - {p.name}</div><div className="text-xs text-slate-500">Kategori: {p.category||'-'} | Harga jual: Rp {fmt(p.baseSellingPrice)} / {p.unit} | HPP Std: Rp {fmt(p.standardCost||0)} | Stok Min: {fmt(p.minStockThreshold||0)} | Stok Aktif: {fmt(p.currentStock)} | Karantina QC: {fmt(p.quarantineStock||0)} | Terkunci Order: {fmt(p.allocatedStock||0)} | Avg Cost: Rp {fmt(p.avgCost||p.standardCost||0)}</div><div className="text-xs mt-1"><span className={`px-2 py-0.5 rounded-full font-semibold ${p.isActive===false?'bg-slate-100 text-slate-600':'bg-emerald-50 text-emerald-700'}`}>{p.isActive===false?'Nonaktif':'Aktif'}</span>{p.notes ? <span className="ml-2 text-slate-500">Ket: {p.notes}</span> : null}</div></div><div className="flex gap-1 flex-wrap"><button onClick={()=>open('produk','edit',{...p, defaultSpecs: JSON.stringify(p.defaultSpecs||{}, null, 2)})} className="px-2 py-1 rounded bg-blue-50 text-blue-700 text-xs">Edit</button><button onClick={()=>confirmDo('Hapus produk '+p.name+'?', 'ADMIN_DELETE_PRODUK',{produkId:p.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700 text-xs">Hapus</button><button onClick={()=>{open('bom','create'); setForm({productId:p.id,bahanId:bahan[0]?.id||'',qtyPerUnit:1,wasteAllowancePct:0});}} className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 text-xs">+ BOM</button></div></div>
            <div className="mt-2 text-xs font-semibold">BOM:</div>
            {lines.length===0 ? <div className="text-xs text-slate-500">Belum ada BOM.</div> : <div className="mt-1 space-y-1">{lines.map((l:any)=>{ const mat=bahan.find((b:any)=>b.id===l.bahanId); return <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1 text-xs"><span>{mat?.name||l.bahanId} - Qty/Unit: {l.qtyPerUnit} | Waste: {l.wasteAllowancePct}%</span><span className="flex gap-1"><button onClick={()=>open('bom','edit',{...l})} className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">Edit</button><button onClick={()=>confirmDo('Hapus baris BOM ini?','ADMIN_DELETE_BOM',{bomId:l.id})} className="px-2 py-0.5 rounded bg-rose-50 text-rose-700">Hapus</button></span></div>; })}</div>}
          </div>; })}
        </div>
      </div>}

      {masterTab==='mesin' && <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex justify-between items-center mb-3"><h4 className="font-bold">Master Mesin</h4><button onClick={()=>{open('machine','create'); setForm({category:'OFFSET',status:'IDLE'});}} className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-semibold">+ Tambah Mesin</button></div>
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Kode</th><th className="p-2 text-left">Nama</th><th className="p-2">Kategori</th><th className="p-2">Status</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{machines.map((m:any)=>(<tr key={m.id}><td className="p-2 font-mono">{m.machineCode}</td><td className="p-2">{m.name}</td><td className="p-2">{m.category}</td><td className="p-2">{m.status}</td><td className="p-2"><div className="flex gap-1"><button onClick={()=>open('machine','edit',m)} className="px-2 py-1 rounded bg-blue-50 text-blue-700">Edit</button><button onClick={()=>confirmDo('Hapus mesin '+m.name+'?','ADMIN_DELETE_MACHINE',{machineId:m.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus</button></div></td></tr>))}</tbody></table></div>
      </div>}

      {masterTab==='cs' && <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex justify-between items-center mb-3"><h4 className="font-bold">Customer</h4><button onClick={()=>{open('customer','create'); setForm({paymentTermsDays:30,isWmsEntity:false});}} className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-semibold">+ Tambah</button></div>
          <div className="space-y-2">{customers.map((c:any)=>(<div key={c.id} className="border border-slate-100 rounded-lg p-2 text-sm flex items-start justify-between gap-2"><div><div className="font-medium">{c.customerCode} — {c.name}</div><div className="text-xs text-slate-500">{c.address||'-'} • {c.paymentTermsDays} hari</div></div><div className="flex gap-1 text-xs"><button onClick={()=>open('customer','edit',c)} className="px-2 py-1 rounded bg-blue-50 text-blue-700">Edit</button><button onClick={()=>confirmDo('Hapus customer '+c.name+'?','ADMIN_DELETE_CUSTOMER',{customerId:c.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus</button></div></div>))}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex justify-between items-center mb-3"><h4 className="font-bold">Supplier</h4><button onClick={()=>{open('supplier','create'); setForm({paymentTermsDays:30});}} className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-semibold">+ Tambah</button></div>
          <div className="space-y-2">{suppliers.map((s:any)=>(<div key={s.id} className="border border-slate-100 rounded-lg p-2 text-sm flex items-start justify-between gap-2"><div><div className="font-medium">{s.supplierCode} — {s.name}</div><div className="text-xs text-slate-500">{s.phone||'-'} • {s.paymentTermsDays} hari</div></div><div className="flex gap-1 text-xs"><button onClick={()=>open('supplier','edit',s)} className="px-2 py-1 rounded bg-blue-50 text-blue-700">Edit</button><button onClick={()=>confirmDo('Hapus supplier '+s.name+'?','ADMIN_DELETE_SUPPLIER',{supplierId:s.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus</button></div></div>))}</div>
        </div>
      </div>}

      <ImportModal open={!!importEntity} onClose={closeImport} entity={importEntity} title={'Import ' + (importEntity ? String(importEntity).toUpperCase() : '')} busy={importBusy} preview={importPreview} summary={importSummary} onFile={handleImportFile} onCommit={commitImport} onPreview={()=>{}} />
      <Modal open={!!modal} onClose={close} title={`${modal?.mode==='create'?'Tambah':'Edit'} ${modal?.type||''}`}>
        {modal?.type==='bahan' && <div className="grid md:grid-cols-2 gap-3">
          <Input label="Kode Bahan" value={form.skuCode||''} onChange={(e:any)=>setForm({...form,skuCode:e.target.value})} />
          <Input label="Nama Bahan" value={form.name||''} onChange={(e:any)=>setForm({...form,name:e.target.value})} />
          <Input label="Satuan" value={form.unit||''} onChange={(e:any)=>setForm({...form,unit:e.target.value})} placeholder="Rim / Pcs / Kg" />
          <Input label="Harga Beli (HPP)" type="number" value={form.movingAvgCost ?? 0} onChange={(e:any)=>setForm({...form,movingAvgCost:e.target.value})} />
          <SelectField label="Status" value={String(form.isActive ?? true)} onChange={(e:any)=>setForm({...form,isActive:e.target.value==='true'})}><option value="true">Aktif</option><option value="false">Nonaktif</option></SelectField>
          <Input label="Keterangan" value={form.notes||''} onChange={(e:any)=>setForm({...form,notes:e.target.value})} placeholder="Bahan Baku Utama / Produksi" />
          <SelectField label="Kategori" value={form.category||'PAPER'} onChange={(e:any)=>setForm({...form,category:e.target.value})}><option value="PAPER">PAPER (Kertas)</option><option value="INK">INK (Tinta)</option><option value="PLATE">PLATE (Plat)</option><option value="LAMINATION">LAMINATION (Laminasi)</option><option value="CONSUMABLE">CONSUMABLE (Lainnya)</option></SelectField>
          <Input label="Lokasi Rak" value={form.rackLocation||''} onChange={(e:any)=>setForm({...form,rackLocation:e.target.value})} />
          <Input label="Stok Minimum" type="number" value={form.minStockThreshold ?? 0} onChange={(e:any)=>setForm({...form,minStockThreshold:e.target.value})} />
          {modal.mode==='create' && <Input label="Stok Saat Ini / Stok Awal" type="number" value={form.initialStock ?? 0} onChange={(e:any)=>setForm({...form,initialStock:e.target.value})} />}
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={close} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={()=> submit(modal.mode==='create'?'ADMIN_CREATE_BAHAN':'ADMIN_UPDATE_BAHAN', modal.mode==='create'?form:{bahanId:modal.row.id,...form})} className="px-4 py-2 rounded-lg bg-[#0068B7] text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>}
        {modal?.type==='produk' && <div className="grid md:grid-cols-2 gap-3">
          <Input label="Kode Produk" value={form.productCode||''} onChange={(e:any)=>setForm({...form,productCode:e.target.value})} />
          <Input label="Nama Produk" value={form.name||''} onChange={(e:any)=>setForm({...form,name:e.target.value})} />
          <Input label="Kategori" value={form.category||''} onChange={(e:any)=>setForm({...form,category:e.target.value})} placeholder="Modul / Kwitansi / Form Pendaftaran" />
          <Input label="Satuan" value={form.unit||''} onChange={(e:any)=>setForm({...form,unit:e.target.value})} placeholder="Pcs / Buku" />
          <Input label="Harga Jual Standar" type="number" value={form.baseSellingPrice ?? 0} onChange={(e:any)=>setForm({...form,baseSellingPrice:e.target.value})} />
          <Input label="Stok Minimum" type="number" value={form.minStockThreshold ?? 0} onChange={(e:any)=>setForm({...form,minStockThreshold:e.target.value})} />
          <Input label="HPP Standar" type="number" value={form.standardCost ?? 0} onChange={(e:any)=>setForm({...form,standardCost:e.target.value})} />
          <SelectField label="Status" value={String(form.isActive ?? true)} onChange={(e:any)=>setForm({...form,isActive:e.target.value==='true'})}><option value="true">Aktif</option><option value="false">Nonaktif</option></SelectField>
          <Input label="Keterangan" value={form.notes||''} onChange={(e:any)=>setForm({...form,notes:e.target.value})} placeholder="Produk / Keterangan" />
          <Input label="Stok Aktif Saat Ini (opsional)" type="number" value={form.currentStock ?? 0} onChange={(e:any)=>setForm({...form,currentStock:e.target.value})} />
          <Input label="Karantina QC (tampil saja)" type="number" disabled value={form.quarantineStock ?? 0} />
          <Input label="Terkunci Order (tampil saja)" type="number" disabled value={form.allocatedStock ?? 0} />
          <Input label="Avg Cost (tampil saja)" type="number" disabled value={form.avgCost ?? 0} />
          <label className="block text-sm md:col-span-2"><span className="text-slate-600 text-xs font-medium">Default Specs (JSON, opsional)</span><textarea value={form.defaultSpecs||'{}'} onChange={(e:any)=>setForm({...form,defaultSpecs:e.target.value})} className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm min-h-[90px] font-mono" /></label>
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={close} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={()=>{ let specs={}; try{specs=JSON.parse(form.defaultSpecs||'{}');}catch{alert('JSON specs tidak valid'); return;} submit(modal.mode==='create'?'ADMIN_CREATE_PRODUK':'ADMIN_UPDATE_PRODUK', modal.mode==='create'?{...form,defaultSpecs:specs}:{produkId:modal.row.id,...form,defaultSpecs:specs}); }} className="px-4 py-2 rounded-lg bg-[#0068B7] text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>}
        {modal?.type==='bom' && <div className="grid md:grid-cols-2 gap-3">
          <SelectField label="Produk" value={form.productId||''} onChange={(e:any)=>setForm({...form,productId:e.target.value})}>{produk.map((p:any)=>(<option key={p.id} value={p.id}>{p.productCode} — {p.name}</option>))}</SelectField>
          <SelectField label="Bahan" value={form.bahanId||''} onChange={(e:any)=>setForm({...form,bahanId:e.target.value})}>{bahan.map((b:any)=>(<option key={b.id} value={b.id}>{b.skuCode} — {b.name}</option>))}</SelectField>
          <Input label="Qty per Unit" type="number" step="0.0001" value={form.qtyPerUnit ?? 0} onChange={(e:any)=>setForm({...form,qtyPerUnit:e.target.value})} />
          <Input label="Waste Allowance %" type="number" step="0.01" value={form.wasteAllowancePct ?? 0} onChange={(e:any)=>setForm({...form,wasteAllowancePct:e.target.value})} />
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={close} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={()=>submit('ADMIN_UPSERT_BOM',{...form,bomId: modal.mode==='edit'?modal.row.id:undefined})} className="px-4 py-2 rounded-lg bg-[#0068B7] text-white text-sm font-semibold disabled:opacity-50">Simpan BOM</button></div>
        </div>}
        {modal?.type==='machine' && <div className="grid md:grid-cols-2 gap-3">
          <Input label="Kode Mesin" value={form.machineCode||''} onChange={(e:any)=>setForm({...form,machineCode:e.target.value})} />
          <Input label="Nama Mesin" value={form.name||''} onChange={(e:any)=>setForm({...form,name:e.target.value})} />
          <SelectField label="Kategori" value={form.category||'OFFSET'} onChange={(e:any)=>setForm({...form,category:e.target.value})}><option value="OFFSET">OFFSET</option><option value="DIGITAL">DIGITAL</option><option value="FINISHING">FINISHING</option></SelectField>
          <SelectField label="Status" value={form.status||'IDLE'} onChange={(e:any)=>setForm({...form,status:e.target.value})}><option value="IDLE">IDLE</option><option value="RUNNING">RUNNING</option><option value="MAINTENANCE">MAINTENANCE</option></SelectField>
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={close} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={()=>submit(modal.mode==='create'?'ADMIN_CREATE_MACHINE':'ADMIN_UPDATE_MACHINE', modal.mode==='create'?form:{machineId:modal.row.id,...form})} className="px-4 py-2 rounded-lg bg-[#0068B7] text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>}
        {modal?.type==='customer' && <div className="grid md:grid-cols-2 gap-3">
          <Input label="Kode Customer" value={form.customerCode||''} onChange={(e:any)=>setForm({...form,customerCode:e.target.value})} />
          <Input label="Nama" value={form.name||''} onChange={(e:any)=>setForm({...form,name:e.target.value})} />
          <Input label="NPWP" value={form.npwp||''} onChange={(e:any)=>setForm({...form,npwp:e.target.value})} />
          <Input label="Alamat" value={form.address||''} onChange={(e:any)=>setForm({...form,address:e.target.value})} />
          <Input label="Termin (hari)" type="number" value={form.paymentTermsDays ?? 30} onChange={(e:any)=>setForm({...form,paymentTermsDays:e.target.value})} />
          <SelectField label="Entitas WMS" value={String(!!form.isWmsEntity)} onChange={(e:any)=>setForm({...form,isWmsEntity:e.target.value==='true'})}><option value="false">Tidak</option><option value="true">Ya</option></SelectField>
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={close} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={()=>submit(modal.mode==='create'?'ADMIN_CREATE_CUSTOMER':'ADMIN_UPDATE_CUSTOMER', modal.mode==='create'?form:{customerId:modal.row.id,...form})} className="px-4 py-2 rounded-lg bg-[#0068B7] text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>}
        {modal?.type==='supplier' && <div className="grid md:grid-cols-2 gap-3">
          <Input label="Kode Supplier" value={form.supplierCode||''} onChange={(e:any)=>setForm({...form,supplierCode:e.target.value})} />
          <Input label="Nama" value={form.name||''} onChange={(e:any)=>setForm({...form,name:e.target.value})} />
          <Input label="NPWP" value={form.npwp||''} onChange={(e:any)=>setForm({...form,npwp:e.target.value})} />
          <Input label="Telepon" value={form.phone||''} onChange={(e:any)=>setForm({...form,phone:e.target.value})} />
          <Input label="Termin (hari)" type="number" value={form.paymentTermsDays ?? 30} onChange={(e:any)=>setForm({...form,paymentTermsDays:e.target.value})} />
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={close} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={()=>submit(modal.mode==='create'?'ADMIN_CREATE_SUPPLIER':'ADMIN_UPDATE_SUPPLIER', modal.mode==='create'?form:{supplierId:modal.row.id,...form})} className="px-4 py-2 rounded-lg bg-[#0068B7] text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>}
      </Modal>
    </div>;
  }
  if (menu === 'coa') {
    return <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-bold">Master COA & Koreksi Keuangan</h3><p className="text-sm text-slate-500">Kelola chart of accounts dan void/hapus transaksi salah input (Super Admin).</p></div>
        <div className="flex gap-2 flex-wrap"><button onClick={()=>downloadImportTemplate('coa')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Download Template COA</button><button onClick={()=>openImport('coa')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Import COA</button><button onClick={()=>exportToExcel('master-coa.xlsx','COA', coa.map((c:any)=>({'Kode Akun':c.accountCode,'Nama Akun':c.accountName,'Kelompok':c.accountType,'Sub Kelompok':c.subCategory||'','Saldo Normal':c.normalBalance,'Aktif':c.isActive?'TRUE':'FALSE'})))} className="px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">Export COA (.xlsx)</button><button onClick={()=>exportToExcel('jurnal-umum.xlsx','Jurnal Umum', jurnal.map((j:any)=>({'No Jurnal':j.journalNo,Tanggal:j.trxDate,Referensi:j.referenceNo,Modul:j.sourceModule,'Kode Akun':(coa.find((c:any)=>c.id===j.coaId)?.accountCode||j.coaId),Keterangan:j.description,Debit:Number(j.debit||0),Kredit:Number(j.credit||0)})))} className="px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">Export Jurnal (.xlsx)</button><button onClick={()=>exportCsv('coa.csv', coa)} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Export COA CSV</button><button onClick={()=>exportCsv('jurnal.csv', jurnal)} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Export Jurnal CSV</button><button onClick={()=>{open('coa','create'); setForm({accountType:'ASSET',normalBalance:'DEBIT',isActive:true, subCategory:''});}} className="px-3 py-2 rounded-lg bg-[#0068B7] text-white text-xs font-semibold">+ Tambah COA</button></div>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Kode</th><th className="p-2 text-left">Nama Akun</th><th className="p-2">Kelompok</th><th className="p-2">Sub Kelompok</th><th className="p-2">Saldo Normal</th><th className="p-2">Aktif</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{coa.map((c:any)=>(<tr key={c.id}><td className="p-2 font-mono font-bold">{c.accountCode}</td><td className="p-2">{c.accountName}</td><td className="p-2">{c.accountType}</td><td className="p-2">{c.subCategory||'-'}</td><td className="p-2">{c.normalBalance}</td><td className="p-2">{c.isActive?'Ya':'Tidak'}</td><td className="p-2"><div className="flex gap-1 flex-wrap"><button onClick={()=>open('coa','edit',c)} className="px-2 py-1 rounded bg-blue-50 text-blue-700">Edit</button><button onClick={()=>submit('ADMIN_UPDATE_COA',{coaId:c.id,isActive:!c.isActive})} className="px-2 py-1 rounded bg-slate-100">{c.isActive?'Nonaktifkan':'Aktifkan'}</button><button onClick={()=>confirmDo('Hapus COA '+c.accountCode+'? (ditolak jika sudah dipakai jurnal/kas)', 'ADMIN_DELETE_COA',{coaId:c.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus</button></div></td></tr>))}</tbody></table></div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h4 className="font-bold">Audit & Void Transaksi Keuangan</h4>
          <div className="flex gap-2 flex-wrap"><button onClick={()=>downloadImportTemplate('jurnal_saldo_awal')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Template Saldo Awal / Jurnal</button><button onClick={()=>openImport('jurnal_saldo_awal')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Import Jurnal Excel/CSV</button></div>
        </div>
        <div className="space-y-4">
          <div><div className="font-semibold text-sm mb-2">Invoice</div><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Invoice</th><th className="p-2 text-left">Order</th><th className="p-2 text-right">Total</th><th className="p-2 text-right">Dibayar</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{invoices.map((inv:any)=>{ const o=orders.find((x:any)=>x.id===inv.orderId); return <tr key={inv.id}><td className="p-2 font-mono">{inv.invoiceNumber}</td><td className="p-2">{o?.wmsPoNumber||'-'}</td><td className="p-2 text-right">Rp {fmt(inv.totalAmount)}</td><td className="p-2 text-right">Rp {fmt(inv.paidAmount)}</td><td className="p-2"><button onClick={()=>confirmDo('Hapus/void invoice '+inv.invoiceNumber+'? Jurnal/ledger terkait invoice akan dihapus dan status order dikembalikan READY_TO_BILL.','ADMIN_DELETE_INVOICE',{invoiceId:inv.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus/Void</button></td></tr>;})}{invoices.length===0 && <tr><td className="p-3 text-slate-500" colSpan={5}>Belum ada invoice.</td></tr>}</tbody></table></div></div>
          <div><div className="font-semibold text-sm mb-2">Pembelian</div><div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">No</th><th className="p-2 text-left">Tanggal</th><th className="p-2 text-right">Total</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{purchases.map((p:any)=>(<tr key={p.id}><td className="p-2 font-mono">{p.purchaseNo}</td><td className="p-2">{p.purchaseDate}</td><td className="p-2 text-right">Rp {fmt(p.totalAmount)}</td><td className="p-2"><button onClick={()=>confirmDo('Hapus pembelian '+p.purchaseNo+'? Stok/jurnal terkait akan di-rollback best-effort.','ADMIN_DELETE_PURCHASE',{pembelianId:p.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus/Void</button></td></tr>))}{purchases.length===0 && <tr><td className="p-3 text-slate-500" colSpan={4}>Belum ada pembelian.</td></tr>}</tbody></table></div></div>
          <div><div className="font-semibold text-sm mb-2">Jurnal Umum (hapus per baris / koreksi)</div><div className="overflow-x-auto max-h-96"><table className="w-full text-xs"><thead className="bg-slate-50 sticky top-0"><tr><th className="p-2 text-left">Jurnal</th><th className="p-2 text-left">Ref</th><th className="p-2 text-left">Ket</th><th className="p-2 text-right">Dr</th><th className="p-2 text-right">Cr</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{jurnal.map((j:any)=>(<tr key={j.id}><td className="p-2 font-mono">{j.journalNo}</td><td className="p-2 font-mono">{j.referenceNo}</td><td className="p-2">{j.description}</td><td className="p-2 text-right">{Number(j.debit)>0?fmt(j.debit):'-'}</td><td className="p-2 text-right">{Number(j.credit)>0?fmt(j.credit):'-'}</td><td className="p-2"><button onClick={()=>confirmDo('Hapus baris jurnal ini?','ADMIN_DELETE_JOURNAL',{journalId:j.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus</button></td></tr>))}</tbody></table></div></div>
        </div>
      </div>

      <ImportModal open={!!importEntity} onClose={closeImport} entity={importEntity} title={'Import ' + (importEntity ? String(importEntity).toUpperCase() : '')} busy={importBusy} preview={importPreview} summary={importSummary} onFile={handleImportFile} onCommit={commitImport} onPreview={()=>{}} />
      <Modal open={!!modal} onClose={close} title={`${modal?.mode==='create'?'Tambah':'Edit'} COA`}>
        {modal?.type==='coa' && <div className="grid md:grid-cols-2 gap-3">
          <Input label="Kode Akun" value={form.accountCode||''} onChange={(e:any)=>setForm({...form,accountCode:e.target.value})} />
          <Input label="Nama Akun" value={form.accountName||''} onChange={(e:any)=>setForm({...form,accountName:e.target.value})} />
          <SelectField label="Kelompok (Tipe)" value={form.accountType||'ASSET'} onChange={(e:any)=>setForm({...form,accountType:e.target.value})}><option value="ASSET">ASSET / AKTIVA</option><option value="LIABILITY">LIABILITY / KEWAJIBAN</option><option value="EQUITY">EQUITY / MODAL</option><option value="REVENUE">REVENUE / PENDAPATAN</option><option value="COGS">COGS / HPP</option><option value="EXPENSE">EXPENSE / BEBAN-BIAYA</option></SelectField>
          <Input label="Sub Kelompok" value={form.subCategory||''} onChange={(e:any)=>setForm({...form,subCategory:e.target.value})} placeholder="Contoh: Aktiva Lancar" />
          <SelectField label="Saldo Normal" value={form.normalBalance||'DEBIT'} onChange={(e:any)=>setForm({...form,normalBalance:e.target.value})}><option value="DEBIT">DEBIT</option><option value="CREDIT">CREDIT / KREDIT</option></SelectField>
          <SelectField label="Aktif" value={String(form.isActive ?? true)} onChange={(e:any)=>setForm({...form,isActive:e.target.value==='true'})}><option value="true">Aktif</option><option value="false">Nonaktif</option></SelectField>
          <div className="md:col-span-2 flex justify-end gap-2"><button onClick={close} className="px-4 py-2 rounded-lg bg-slate-100 text-sm">Batal</button><button disabled={busy} onClick={()=>submit(modal.mode==='create'?'ADMIN_CREATE_COA':'ADMIN_UPDATE_COA', modal.mode==='create'?form:{coaId:modal.row.id,...form})} className="px-4 py-2 rounded-lg bg-[#0068B7] text-white text-sm font-semibold disabled:opacity-50">Simpan</button></div>
        </div>}
      </Modal>
    </div>;
  }
  // webhook / control tab
  return <div className="space-y-4">
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-bold">Kontrol Order, SO & Log Sistem (Super Admin)</h3><p className="text-sm text-slate-500">Reset data uji, hapus order/SO, bersihkan webhook log, dan download backup.</p></div>
      <div className="flex gap-2 flex-wrap"><button onClick={()=>downloadImportTemplate('wms_orders')} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Template Order WMS</button><button onClick={()=>openImport('wms_orders')} className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Import Order WMS</button><button onClick={exportAllJson} className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">Download Backup (JSON)</button><button onClick={()=>exportCsv('orders.csv', orders)} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Export Orders CSV</button><button onClick={()=>exportCsv('webhook-logs.csv', logs)} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-semibold">Export Logs CSV</button></div>
    </div>

    <ImportModal open={!!importEntity} onClose={closeImport} entity={importEntity} title={'Import ' + (importEntity ? String(importEntity).toUpperCase() : '')} busy={importBusy} preview={importPreview} summary={importSummary} onFile={handleImportFile} onCommit={commitImport} onPreview={()=>{}} />
    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <h4 className="font-bold mb-3">Order WMS / Produksi (Reset Data Uji)</h4>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">PO</th><th className="p-2 text-left">Item</th><th className="p-2">Status</th><th className="p-2">Billing</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{orders.map((o:any)=>(<tr key={o.id}><td className="p-2 font-mono">{o.wmsPoNumber}</td><td className="p-2">{o.itemName}</td><td className="p-2">{o.productionStatus}</td><td className="p-2">{o.billingStatus}</td><td className="p-2"><button onClick={()=>confirmDo('Hapus order '+o.wmsPoNumber+' beserta task/WIP/invoice/ledger/jurnal terkait?','ADMIN_DELETE_ORDER',{orderId:o.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus / Reset</button></td></tr>))}{orders.length===0 && <tr><td className="p-3 text-slate-500" colSpan={5}>Tidak ada order.</td></tr>}</tbody></table></div>
    </div>

    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <h4 className="font-bold mb-3">Stock Opname (Reset Data Uji)</h4>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">SO No</th><th className="p-2">Tanggal</th><th className="p-2">Scope</th><th className="p-2">Status</th><th className="p-2">Aksi</th></tr></thead><tbody className="divide-y">{sos.map((s:any)=>(<tr key={s.id}><td className="p-2 font-mono">{s.soNumber}</td><td className="p-2">{s.soDate}</td><td className="p-2">{s.scope}</td><td className="p-2">{s.status}</td><td className="p-2"><button onClick={()=>confirmDo('Hapus sesi SO '+s.soNumber+' beserta item/ledger/jurnal terkait?','ADMIN_DELETE_SO',{soId:s.id})} className="px-2 py-1 rounded bg-rose-50 text-rose-700">Hapus / Reset</button></td></tr>))}{sos.length===0 && <tr><td className="p-3 text-slate-500" colSpan={5}>Tidak ada SO.</td></tr>}</tbody></table></div>
    </div>

    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3"><h4 className="font-bold">Log Integrasi Webhook WMS</h4><div className="flex gap-2"><button onClick={()=>confirmDo('Hapus semua webhook logs?','ADMIN_DELETE_WEBHOOK_LOGS',{})} className="px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold">Bersihkan Semua Log</button></div></div>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Waktu</th><th className="p-2 text-left">Arah</th><th className="p-2 text-left">PO</th><th className="p-2 text-left">Event</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">HTTP</th><th className="p-2 text-left">Error</th></tr></thead><tbody className="divide-y">{logs.map((l:any)=>(<tr key={l.id}><td className="p-2 whitespace-nowrap">{new Date(l.createdAt).toLocaleString('id-ID')}</td><td className="p-2"><span className={`px-2 py-0.5 rounded font-semibold ${l.direction==='INBOUND'?'bg-blue-50 text-blue-700':'bg-purple-50 text-purple-700'}`}>{l.direction}</span></td><td className="p-2 font-mono">{l.wmsPoNumber||'-'}</td><td className="p-2">{l.eventType}</td><td className="p-2">{l.status}</td><td className="p-2">{l.httpCode||'-'}</td><td className="p-2 text-rose-600">{l.errorMessage||'-'}</td></tr>))}{logs.length===0 && <tr><td className="p-3 text-slate-500" colSpan={7}>Belum ada log webhook.</td></tr>}</tbody></table></div>
    </div>
  </div>;
}

