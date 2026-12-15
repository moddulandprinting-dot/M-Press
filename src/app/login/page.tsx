'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn, Mail, Lock, AlertCircle, ArrowRight, Factory, ShieldCheck, FileText } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';

const MP_BLUE = '#0068B7';
const MP_BLUE_HOVER = '#005291';
const MP_NAVY = '#0A3665';
const MP_ORANGE = '#E85212';
const MP_GREEN = '#009944';
const MP_AMBER = '#F5A623';

const DEMO_USERS = [
  {
    label: 'HOD / Super Admin',
    email: 'admin@modulland.id',
    password: 'admin123',
    role: 'ADMIN',
    color: MP_NAVY,
  },
  {
    label: 'Staff Admin CS',
    email: 'staffadmin@modulland.id',
    password: 'staff123',
    role: 'STAFF_ADMIN',
    color: MP_BLUE,
  },
  {
    label: 'Operator Mesin',
    email: 'operator@modulland.id',
    password: 'op123',
    role: 'OPERATOR',
    color: MP_AMBER,
  },
  {
    label: 'Staff FAT',
    email: 'fat@modulland.id',
    password: 'fat123',
    role: 'FAT',
    color: MP_GREEN,
  },
];

const PILLARS = [
  {
    title: 'Production Execution (MES)',
    desc: 'Kontrol SPK target stok internal, pelacakan mesin cetak & finishing, serta pencatatan hasil cetak dan waste secara real-time.',
    icon: 'Factory',
  },
  {
    title: '3-Bucket Inventory & QC',
    desc: 'Pemisahan ketat stok Karantina QC, Stok Aktif Siap Jual, dan Stok Teralokasi Pesanan untuk mencegah salah kirim.',
    icon: 'ShieldCheck',
  },
  {
    title: 'Financial & Tax Automation',
    desc: 'Otomatisasi jurnal akuntansi ganda, HPP rata-rata tertimbang, penagihan Invoice, PPN 11%, dan PPh 23.',
    icon: 'FileText',
  },
];

const WORKFLOW = [
  { label: 'Target Stok', sub: 'HOD menetukan target produksi' },
  { label: 'Cetak', sub: 'Operator jalankan mesin cetak' },
  { label: 'Lolos QC', sub: 'Hasil cetak diverifikasi quality control' },
  { label: 'Alokasi & Kirim', sub: 'Staff Admin alokasi stok dan kirim ke pelanggan' },
  { label: 'Invoice FAT', sub: 'Staf FAT membuat invoice & pencatatan keuangan' },
];

function LoginInner() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get('next') || '/';
  const [email, setEmail] = useState(DEMO_USERS[0].email);
  const [password, setPassword] = useState(DEMO_USERS[0].password);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Login gagal');
      router.push(next);
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Login gagal');
    } finally {
      setLoading(false);
    }
  };

  const pickDemo = (u: (typeof DEMO_USERS)[number]) => {
    setEmail(u.email);
    setPassword(u.password);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A3665]">
      {/* Kolom Kiri — Landing Page Sistem M-PRESS MODULLAND */}
      <div className="flex-1 py-12 md:py-24 px-6 md:px-12 order-2 lg:order-1">
        <div className="max-w-6xl mx-auto">
          {/* Brand header */}
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-10">
            <div className="flex items-center gap-3">
              <BrandLogo className="w-10 h-10" iconClassName="w-5 h-5" />
              <div>
                <span className="inline-flex items-center rounded-full bg-[#0068B7]/10 px-3 py-1 text-[10px] font-bold text-[#0068B7] uppercase tracking-wider">
                  MODULLAND ENTERPRISE ERP/MES
                </span>
                <h1 className="mt-2 text-4xl md:text-5xl font-extrabold tracking-tight text-[#0A3665] leading-tight">
                  M-PRESS
                </h1>
                <p className="mt-1 text-lg text-[#0A3665]/80">
                  Modulland Production, Inventory &amp; Financial Execution System
                </p>
              </div>
            </div>
            <div className="hidden md:block text-right">
              <p className="text-sm text-slate-500">Sistem terpadu untuk pencetakan modern</p>
            </div>
          </div>

          {/* 3 Pilar */}
          <h2 className="text-xl font-bold mb-6 text-[#0A3665]">Tiga Pilar Eksekusi M-PRESS</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-12">
            {PILLARS.map((p) => {
              const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
                Factory,
                ShieldCheck,
                FileText,
              };
              const Icon = ICON_MAP[p.icon];
              return (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 hover:border-[#0068B7] hover:shadow-md transition">
                  <div className="w-10 h-10 rounded-xl bg-[#0068B7]/10 flex items-center justify-center mb-3 text-[#0068B7]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-base mb-1">{p.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{p.desc}</p>
                </div>
              );
            })}
          </div>

          {/* Alur kerja */}
          <div className="relative">
            <h2 className="text-xl font-bold mb-6 text-[#0A3665]">Alur Kerja Eksekusi</h2>
            <div className="hidden md:block absolute left-1/2 top-8 bottom-8 w-px bg-[#E2E8F0]" />
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 relative">
              {WORKFLOW.map((step, i) => (
                <div key={step.label} className="relative z-10 flex flex-col items-center gap-2">
                  <div className="w-10 h-10 rounded-full bg-white border-2 border-[#0068B7] flex items-center justify-center text-[#0068B7] font-bold text-sm shadow-sm">
                    {i + 1}
                  </div>
                  {i < WORKFLOW.length - 1 && (
                    <div className="w-6 h-6 bg-[#0068B7] rounded-full text-white text-[10px] flex items-center justify-center font-bold absolute -top-3 right-0">
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  )}
                  <h3 className="text-sm font-semibold text-[#0A3665] text-center leading-none">
                    {step.label}
                  </h3>
                  <p className="text-[11px] text-slate-500 text-center leading-tight">
                    {step.sub}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <p className="mt-12 text-xs text-slate-400 text-center">
            © {new Date().getFullYear()} MODULLAND · M-PRESS Production, Inventory &amp; Financial Execution System
          </p>
        </div>
      </div>

      {/* Kolom Kanan — Kartu Login Bersih */}
      <div className="flex-1 flex items-center justify-center px-6 py-12 md:py-24 order-1 lg:order-2">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xl p-8 md:p-10">
            <div className="flex items-center gap-3 mb-2">
              <BrandLogo className="w-8 h-8" iconClassName="w-4 h-4" />
              <div>
                <h2 className="font-bold text-lg text-[#0A3665] leading-none">M-PRESS</h2>
                <p className="text-[11px] text-slate-500">MODULLAND ERP/MES</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 mb-6">
              Masuk untuk mengakses sistem eksekusi produksi, inventori 3-ember, dan keuangan pabrik Anda.
            </p>

            <form onSubmit={submit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm pl-10 outline-none focus:border-[#0068B7] focus:ring-1 focus:ring-[#0068B7] transition"
                    placeholder="nama@modulland.id"
                    required
                    autoComplete="email"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm pl-10 outline-none focus:border-[#0068B7] focus:ring-1 focus:ring-[#0068B7] transition"
                    placeholder="••••••••"
                    required
                    autoComplete="current-password"
                  />
                </div>
              </div>
              {error && (
                <div className="rounded-lg bg-[#F8FAFC] border border-[#FCA5A5]/40 px-4 py-3">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 text-[#E85212] shrink-0" />
                    <p className="text-xs text-[#E85212] leading-relaxed">
                      {error}
                    </p>
                  </div>
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className={`w-full bg-[#0068B7] hover:bg-[#005291] text-white font-bold rounded-xl px-6 py-3.5 text-sm shadow-sm disabled:opacity-60 disabled:cursor-not-allowed transition active:bg-[#005291]`}
              >
                <LogIn className="w-4 h-4 mr-2" /> {loading ? 'Memproses...' : 'Masuk'}
              </button>
            </form>

            <div className="mt-8 border-t border-[#E2E8F0] pt-6">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-3">
                Akun Demo (klik untuk isi)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_USERS.map((u) => (
                  <button
                    key={u.email}
                    type="button"
                    onClick={() => pickDemo(u)}
                    className={`text-left rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 hover:bg-[#F8FAFC] hover:border-[#0068B7] transition active:bg-[#F1F5F9]`}
                  >
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${u.color}`} />
                      <span className="text-sm font-semibold text-[#0A3665]">{u.label}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{u.email}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p className="mt-6 text-xs text-slate-400 text-center">
            Butuh akses? Hubungi administrator MODULLAND Anda.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F8FAFC]" />}>
      <LoginInner />
    </Suspense>
  );
}
