'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, LogOut, LayoutDashboard, ClipboardList, CalendarClock, PackageCheck, Boxes, Wrench, Activity, Warehouse, History, Receipt, BookOpen, Wallet, Users, Database, Link2, Menu, X, Truck, ShieldCheck } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import HodWorkspace from '@/components/HodWorkspace';
import OperatorWorkspace from '@/components/OperatorWorkspace';
import FatWorkspace from '@/components/FatWorkspace';
import AdminWorkspace from '@/components/AdminWorkspace';
import StaffAdminWorkspace from '@/components/StaffAdminWorkspace';

type Role = 'HOD' | 'OPERATOR' | 'FAT' | 'ADMIN' | 'STAFF_ADMIN';

const MENUS: Record<Role, { key: string; label: string; icon: any }[]> = {
  HOD: [
    { key: 'dashboard', label: 'Dashboard Produksi', icon: LayoutDashboard },
    { key: 'orders', label: 'Order Masuk & BOM', icon: ClipboardList },
    { key: 'spk', label: 'Jadwal & SPK', icon: CalendarClock },
    { key: 'qc', label: 'Approval QC', icon: ShieldCheck },
    { key: 'shipping', label: 'Penyimpanan & Ready to Ship', icon: PackageCheck },
    { key: 'stock', label: 'Stok Gudang & SO', icon: Boxes },
    { key: 'machines', label: 'Monitoring Mesin', icon: Wrench },
  ],
  OPERATOR: [
    { key: 'tasks', label: 'Tugas Saya', icon: ClipboardList },
    { key: 'active', label: 'Sedang Dikerjakan', icon: Activity },
    { key: 'storage', label: 'Penyimpanan & SO', icon: Warehouse },
    { key: 'history', label: 'Riwayat & Mesin', icon: History },
  ],
  STAFF_ADMIN: [
    { key: 'incoming', label: 'Pesanan Masuk', icon: ClipboardList },
    { key: 'stock', label: 'Stok Siap Jual', icon: Boxes },
    { key: 'shipping', label: 'Siap Kirim & SJ', icon: Truck },
    { key: 'history', label: 'Riwayat Pesanan', icon: History },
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

const ROLE_LABELS: Record<Role, string> = {
  HOD: 'HOD Produksi',
  OPERATOR: 'Staff Operator',
  STAFF_ADMIN: 'Staff Admin CS/Sales',
  FAT: 'Staff FAT',
  ADMIN: 'Admin Sistem',
};

export default function MPressApp() {
  const [viewRole, setViewRole] = useState<Role>('HOD');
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
        // Akun non-ADMIN terkunci pada role-nya sendiri. Akun ADMIN (HOD/Super Admin)
        // mempertahankan mode kerja yang dipilih (default: Mode Produksi/HOD).
        if (r !== 'ADMIN') setViewRole(r);
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchState(); }, []);

  useEffect(() => {
    // ensure menu exists for viewRole
    const keys = (MENUS[viewRole] || MENUS.HOD).map((m) => m.key);
    if (!keys.includes(menu)) setMenu(keys[0]);
  }, [viewRole, menu]);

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

  const menus = MENUS[viewRole] || MENUS.HOD;
  const canSwitchRole = session?.role === 'ADMIN';

  if (loading || !data) {
    return <div className="min-h-screen flex items-center justify-center bg-[#0A3665] text-white"><div className="flex items-center gap-3"><RefreshCw className="w-5 h-5 animate-spin text-[#F5A623]" />Memuat Sistem M-PRESS...</div></div>;
  }

  const NavItems = ({ mobile = false }: { mobile?: boolean }) => (
    <>
      {menus.map((m) => {
        const Icon = m.icon;
        const active = menu === m.key;
        return (
          <button key={m.key} onClick={() => { setMenu(m.key); setMobileOpen(false); }} className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${active ? 'bg-[#0068B7] text-white shadow-sm' : 'text-slate-200 hover:bg-white/10 hover:text-white'} ${mobile ? 'flex-1 justify-center flex-col gap-1 py-2 text-[10px]' : 'w-full'}`}>
            <Icon className="w-4 h-4" />
            <span className={mobile ? 'leading-tight text-center' : ''}>{m.label}</span>
          </button>
        );
      })}
    </>
  );

  const ModeSwitcher = ({ compact = false }: { compact?: boolean }) => (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div>
        <div className="text-[11px] uppercase tracking-wide text-slate-300 mb-1.5">Mode Kerja (HOD / Super Admin)</div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setViewRole('HOD')} className={`rounded-xl px-3 py-2.5 text-xs font-bold leading-tight ${viewRole === 'HOD' ? 'bg-[#0068B7] text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}>Mode Produksi<span className="block text-[10px] font-medium opacity-80">(HOD)</span></button>
          <button onClick={() => setViewRole('ADMIN')} className={`rounded-xl px-3 py-2.5 text-xs font-bold leading-tight ${viewRole === 'ADMIN' ? 'bg-[#0068B7] text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}>Mode Sistem<span className="block text-[10px] font-medium opacity-80">(Super Admin)</span></button>
        </div>
      </div>
      <div>
        <div className="text-[11px] uppercase tracking-wide text-slate-300 mb-1.5">Preview Role</div>
        <div className="flex gap-1.5 flex-wrap">
          {(['STAFF_ADMIN', 'OPERATOR', 'FAT'] as Role[]).map((r) => (
            <button key={r} onClick={() => setViewRole(r)} className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${viewRole === r ? 'bg-[#009944] text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}>{r}</button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A3665]">
      <div className="md:hidden sticky top-0 z-40 bg-[#0A3665] text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2"><BrandLogo className="w-8 h-8" iconClassName="w-4 h-4" /><div><div className="font-bold text-sm">M-PRESS</div><div className="text-[10px] text-slate-300">{session?.name} ({session?.role}) — {ROLE_LABELS[viewRole]}</div></div></div>
        <div className="flex items-center gap-2">
          <button onClick={fetchState} className="p-2 bg-white/10 rounded-lg"><RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} /></button>
          <button onClick={() => setMobileOpen(v => !v)} className="p-2 bg-white/10 rounded-lg">{mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}</button>
        </div>
      </div>
      {mobileOpen && (
        <div className="md:hidden bg-[#0A3665] text-white px-4 pb-4 space-y-3 border-b border-white/10">
          {canSwitchRole && <ModeSwitcher compact />}
          <div className="space-y-1">{MENUS[viewRole].map(m => { const Icon = m.icon; return <button key={m.key} onClick={() => { setMenu(m.key); setMobileOpen(false); }} className={`w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm ${menu === m.key ? 'bg-[#0068B7] text-white' : 'bg-white/5 text-slate-100'}`}><Icon className="w-4 h-4" />{m.label}</button>; })}</div>
          <button onClick={logout} className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm bg-[#E4007F] text-white"><LogOut className="w-4 h-4" />Logout</button>
        </div>
      )}

      <div className="flex">
        <aside className="hidden md:flex md:w-72 md:flex-col md:fixed md:inset-y-0 bg-[#0A3665] text-white border-r border-white/10 shadow-xl">
          <div className="px-5 py-4 border-b border-white/10">
            <div className="flex items-center gap-3"><BrandLogo className="w-10 h-10" iconClassName="w-5 h-5" /><div><h1 className="font-bold text-lg leading-none">M-PRESS</h1><p className="text-[11px] text-[#7FB3E0]">MODDULAND ERP/MES</p></div></div>
            <div className="mt-3 text-xs text-slate-300">Login: <b className="text-white">{session?.name}</b></div>
            <div className="text-[11px] text-slate-300">Role: {session?.role} · Tampilan: {ROLE_LABELS[viewRole]}</div>
          </div>
          {canSwitchRole && (
            <div className="px-4 py-3 border-b border-white/10">
              <ModeSwitcher />
            </div>
          )}
          <nav className="flex-1 p-3 space-y-1 overflow-y-auto"><NavItems /></nav>
          <div className="p-3 border-t border-white/10 space-y-2">
            <button onClick={fetchState} className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-slate-200 hover:bg-white/10"><RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />Refresh Data</button>
            <button onClick={logout} className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-rose-200 hover:bg-[#E4007F]/20"><LogOut className="w-4 h-4" />Logout</button>
          </div>
        </aside>

        <main className="flex-1 md:ml-72 min-w-0">
          <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl md:text-2xl font-bold text-[#0A3665]">{menus.find(m => m.key === menu)?.label}</h2>
                <p className="text-sm text-slate-500">M-PRESS MODDULAND • {ROLE_LABELS[viewRole]}{canSwitchRole ? ` (Login: ${session?.role})` : ''}</p>
              </div>
              {busy && <span className="text-xs font-semibold text-[#E85212] bg-orange-50 border border-orange-200 px-3 py-1 rounded-full">Memproses...</span>}
            </div>

            {viewRole === 'HOD' && <HodWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
            {viewRole === 'OPERATOR' && <OperatorWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
            {viewRole === 'STAFF_ADMIN' && <StaffAdminWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
            {viewRole === 'FAT' && <FatWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
            {viewRole === 'ADMIN' && <AdminWorkspace menu={menu} data={data} session={session} runAction={runAction} busy={busy} />}
          </div>
        </main>
      </div>

      {/* Mobile bottom nav for operator / all roles */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0A3665] border-t border-white/10 px-2 py-1 flex gap-1">
        {menus.slice(0, 4).map((m) => { const Icon = m.icon; const active = menu === m.key; return <button key={m.key} onClick={() => setMenu(m.key)} className={`flex-1 flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[10px] ${active ? 'text-white bg-[#0068B7]' : 'text-slate-300'}`}><Icon className="w-4 h-4" /><span className="leading-tight text-center">{m.label.split(' ')[0]}</span></button>; })}
        {menus.length > 4 && <button onClick={() => setMobileOpen(v => !v)} className="flex-1 flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[10px] text-slate-300"><Menu className="w-4 h-4" /><span>Menu</span></button>}
      </nav>
      <div className="md:hidden h-20" />
    </div>
  );
};
