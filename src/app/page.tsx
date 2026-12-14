'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, LogOut, LayoutDashboard, ClipboardList, CalendarClock, PackageCheck, Boxes, Wrench, Activity, Warehouse, History, Receipt, BookOpen, Wallet, Users, Database, Link2, Menu, X } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import HodWorkspace from '@/components/HodWorkspace';
import OperatorWorkspace from '@/components/OperatorWorkspace';
import FatWorkspace from '@/components/FatWorkspace';
import AdminWorkspace from '@/components/AdminWorkspace';

type Role = 'HOD' | 'OPERATOR' | 'FAT' | 'ADMIN';

const MENUS: Record<Role, { key: string; label: string; icon: any }[]> = {
  HOD: [
    { key: 'dashboard', label: 'Dashboard Produksi', icon: LayoutDashboard },
    { key: 'orders', label: 'Order Masuk & BOM', icon: ClipboardList },
    { key: 'spk', label: 'Jadwal & SPK', icon: CalendarClock },
    { key: 'shipping', label: 'Penyimpanan & Ready to Ship', icon: PackageCheck },
    { key: 'stock', label: 'Kartu Stok & SO', icon: Boxes },
    { key: 'machines', label: 'Monitoring Mesin', icon: Wrench },
  ],
  OPERATOR: [
    { key: 'tasks', label: 'Tugas Saya', icon: ClipboardList },
    { key: 'active', label: 'Sedang Dikerjakan', icon: Activity },
    { key: 'storage', label: 'Penyimpanan & SO', icon: Warehouse },
    { key: 'history', label: 'Riwayat & Mesin', icon: History },
  ],
  FAT: [
    { key: 'dashboard', label: 'Dashboard FAT', icon: LayoutDashboard },
    { key: 'billing', label: 'Antrean Siap Tagih', icon: Receipt },
    { key: 'invoices', label: 'Invoice & e-Faktur', icon: BookOpen },
    { key: 'purchase', label: 'Pembelian & Kas/Bank', icon: Wallet },
    { key: 'journal', label: 'Jurnal Umum & COA', icon: BookOpen },
  ],
  ADMIN: [
    { key: 'users', label: 'Manajemen User', icon: Users },
    { key: 'master', label: 'Master Data', icon: Database },
    { key: 'coa', label: 'Master COA', icon: BookOpen },
    { key: 'webhook', label: 'Log Webhook WMS', icon: Link2 },
  ],
};

export default function MPressApp() {
  const [role, setRole] = useState<Role>('HOD');
  const [menu, setMenu] = useState('dashboard');
  const [session, setSession] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const fetchState = async () => {
    try {
      const res = await fetch('/api/mpress', { cache: 'no-store' });
      if (res.status === 401) { window.location.href = '/login'; return; }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat data');
      setData(json);
      if (json.session) {
        setSession(json.session);
        const r = json.session.role as Role;
        setRole((prev) => (prev && (json.session.role === 'ADMIN' || prev === r)) ? prev : r);
        // lock non-admin to own role on first load
        setRole((prevRole) => {
          if (json.session.role !== 'ADMIN') return r;
          return prevRole || r;
        });
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchState(); }, []);

  useEffect(() => {
    // ensure menu exists for role
    const keys = MENUS[role].map((m) => m.key);
    if (!keys.includes(menu)) setMenu(keys[0]);
  }, [role, menu]);

  const runAction = async (payload: any) => {
    setBusy(true);
    try {
      const res = await fetch('/api/mpress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const json = await res.json();
      if (res.status === 401) { window.location.href = '/login'; return; }
      if (!res.ok) throw new Error(json.error || 'Terjadi kesalahan');
      await fetchState();
      return json;
    } catch (err: any) { alert(err.message); }
    finally { setBusy(false); }
  };

  const logout = async () => { await fetch('/api/auth/logout', { method: 'POST' }); window.location.href = '/login'; };

  const menus = MENUS[role];
  const canSwitchRole = session?.role === 'ADMIN';

  if (loading || !data) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200"><div className="flex items-center gap-3"><RefreshCw className="w-5 h-5 animate-spin text-emerald-400" />Memuat Sistem M-PRESS...</div></div>;
  }

  const NavItems = ({ mobile = false }: { mobile?: boolean }) => (
    <>
      {menus.map((m) => {
        const Icon = m.icon;
        const active = menu === m.key;
        return (
          <button key={m.key} onClick={() => { setMenu(m.key); setMobileOpen(false); }} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${active ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800 hover:text-white'} ${mobile ? 'flex-1 justify-center flex-col gap-1 py-2 text-[10px]' : 'w-full'}`}>
            <Icon className="w-4 h-4" />
            <span className={mobile ? 'leading-tight text-center' : ''}>{m.label}</span>
          </button>
        );
      })}
    </>
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="md:hidden sticky top-0 z-40 bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2"><BrandLogo className="w-8 h-8" iconClassName="w-4 h-4" /><div><div className="font-bold text-sm">M-PRESS</div><div className="text-[10px] text-slate-400">{session?.name} ({session?.role})</div></div></div>
        <div className="flex items-center gap-2">
          <button onClick={fetchState} className="p-2 bg-slate-800 rounded-lg"><RefreshCw className={`w-4 h-4 ${busy?'animate-spin':''}`} /></button>
          <button onClick={() => setMobileOpen(v=>!v)} className="p-2 bg-slate-800 rounded-lg">{mobileOpen ? <X className="w-4 h-4"/> : <Menu className="w-4 h-4"/>}</button>
        </div>
      </div>
      {mobileOpen && (
        <div className="md:hidden bg-slate-900 text-white px-4 pb-4 space-y-2 border-b border-slate-800">
          {canSwitchRole && <div className="flex gap-2 flex-wrap">{(['HOD','OPERATOR','FAT','ADMIN'] as Role[]).map(r=>(<button key={r} onClick={()=>{setRole(r); setMobileOpen(false);}} className={`px-2 py-1 rounded text-xs font-semibold ${role===r?'bg-emerald-500 text-slate-950':'bg-slate-800 text-slate-300'}`}>{r}</button>))}</div>}
          <div className="space-y-1">{MENUS[role].map(m=>{const Icon=m.icon; return <button key={m.key} onClick={()=>{setMenu(m.key); setMobileOpen(false);}} className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${menu===m.key?'bg-emerald-500 text-slate-950':'bg-slate-800 text-slate-200'}`}><Icon className="w-4 h-4"/>{m.label}</button>;})}</div>
          <button onClick={logout} className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm bg-rose-700 text-white"><LogOut className="w-4 h-4"/>Logout</button>
        </div>
      )}

      <div className="flex">
        <aside className="hidden md:flex md:w-72 md:flex-col md:fixed md:inset-y-0 bg-slate-900 text-white border-r border-slate-800">
          <div className="px-5 py-4 border-b border-slate-800">
            <div className="flex items-center gap-3"><BrandLogo className="w-10 h-10" iconClassName="w-5 h-5" /><div><h1 className="font-bold text-lg leading-none">M-PRESS</h1><p className="text-[11px] text-emerald-400">MODDULAND ERP/MES</p></div></div>
            <div className="mt-3 text-xs text-slate-300">Login: <b className="text-white">{session?.name}</b></div>
            <div className="text-[11px] text-slate-400">Role: {session?.role}</div>
          </div>
          {canSwitchRole && (
            <div className="px-4 py-3 border-b border-slate-800">
              <div className="text-[11px] text-slate-400 mb-2">Preview Role (Admin)</div>
              <div className="grid grid-cols-2 gap-2">{(['HOD','OPERATOR','FAT','ADMIN'] as Role[]).map(r=>(<button key={r} onClick={()=>setRole(r)} className={`px-2 py-1.5 rounded text-xs font-semibold ${role===r?'bg-emerald-500 text-slate-950':'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{r}</button>))}</div>
            </div>
          )}
          <nav className="flex-1 p-3 space-y-1 overflow-y-auto"><NavItems /></nav>
          <div className="p-3 border-t border-slate-800 space-y-2">
            <button onClick={fetchState} className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"><RefreshCw className={`w-4 h-4 ${busy?'animate-spin':''}`}/>Refresh Data</button>
            <button onClick={logout} className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-rose-300 hover:bg-rose-950/40"><LogOut className="w-4 h-4"/>Logout</button>
          </div>
        </aside>

        <main className="flex-1 md:ml-72 min-w-0">
          <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl md:text-2xl font-bold text-slate-900">{menus.find(m=>m.key===menu)?.label}</h2>
                <p className="text-sm text-slate-500">M-PRESS MODDULAND • {role === 'HOD' ? 'HOD Produksi' : role === 'OPERATOR' ? 'Staff Operator' : role === 'FAT' ? 'Staff FAT' : 'Admin Sistem'}</p>
              </div>
              {busy && <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">Memproses...</span>}
            </div>

            {role === 'HOD' && <HodWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
            {role === 'OPERATOR' && <OperatorWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
            {role === 'FAT' && <FatWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
            {role === 'ADMIN' && <AdminWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
          </div>
        </main>
      </div>

      {/* Mobile bottom nav for operator / all roles */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-900 border-t border-slate-800 px-2 py-1 flex gap-1">
        {menus.slice(0,4).map((m)=>{ const Icon=m.icon; const active=menu===m.key; return <button key={m.key} onClick={()=>setMenu(m.key)} className={`flex-1 flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[10px] ${active?'text-emerald-400 bg-slate-800':'text-slate-400'}`}><Icon className="w-4 h-4"/><span className="leading-tight text-center">{m.label.split(' ')[0]}</span></button>;})}
        {menus.length>4 && <button onClick={()=>setMobileOpen(v=>!v)} className="flex-1 flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[10px] text-slate-400"><Menu className="w-4 h-4"/><span>Menu</span></button>}
      </nav>
      <div className="md:hidden h-20" />
    </div>
  );
}



