'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn, Mail, Lock, AlertCircle } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';

const MP_BLUE = '#0068B7';

const DEMO_USERS = [
  {
    label: 'HOD / Super Admin',
    email: 'admin@modulland.id',
    password: 'admin123',
    role: 'ADMIN',
    color: '#0A3665',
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
    color: '#F5A623',
  },
  {
    label: 'Staff FAT',
    email: 'fat@modulland.id',
    password: 'fat123',
    role: 'FAT',
    color: '#009944',
  },
];

type LoginModalProps = {
  isOpen: boolean;
  onClose: () => void;
  email: string;
  password: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  loading: boolean;
  error: string;
  onSubmit: (e: React.FormEvent) => void;
};

function LoginModal({
  isOpen,
  onClose,
  email,
  password,
  onEmailChange,
  onPasswordChange,
  loading,
  error,
  onSubmit,
}: LoginModalProps) {
  if (!isOpen) return null;

  const pickDemo = (u: (typeof DEMO_USERS)[number]) => {
    onEmailChange(u.email);
    onPasswordChange(u.password);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative w-full max-w-md bg-white rounded-2xl border border-[#E2E8F0] shadow-xl p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="absolute top-4 right-4 text-slate-400 hover:text-[#0A3665] text-xl leading-none transition"
        >
          ×
        </button>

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

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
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
                onChange={(e) => onPasswordChange(e.target.value)}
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
                className="text-left rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 hover:bg-[#F8FAFC] hover:border-[#0068B7] transition active:bg-[#F1F5F9]"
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
    </div>
  );
}

function LoginInner() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get('next') || '/';
  const [email, setEmail] = useState(DEMO_USERS[0].email);
  const [password, setPassword] = useState(DEMO_USERS[0].password);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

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

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#F8FAFC] text-[#0A3665]">
      {/* Header Atas Minimalis */}
      <header className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-3">
          <BrandLogo className="w-9 h-9" iconClassName="w-5 h-5" />
          <span className="font-bold text-[#0A3665]">MODULLAND</span>
        </div>
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-semibold text-[#0A3665] hover:border-[#0068B7] transition active:bg-[#F1F5F9]"
        >
          Masuk
        </button>
      </header>

      {/* Konten Tengah — Hero Tunggal */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center">
        <BrandLogo className="w-24 h-24" iconClassName="w-12 h-12" />
        <span className="mt-6 inline-flex items-center rounded-full bg-[#0068B7]/10 px-3 py-1 text-[10px] font-bold text-[#0068B7] uppercase tracking-wider">
          MODULLAND INTERNAL SYSTEM
        </span>
        <h1 className="mt-4 text-4xl sm:text-5xl font-extrabold text-[#0A3665]">
          M-PRESS
        </h1>
        <p className="mt-2 text-lg text-[#0A3665]/80">
          Modulland Production, Inventory &amp; Financial Execution System
        </p>
        <p className="mt-3 max-w-xl text-sm text-slate-600">
          Sistem terpadu kontrol produksi, inventori stok siap jual, dan akuntansi percetakan MODULLAND.
        </p>
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className={`mt-8 bg-[#0068B7] hover:bg-[#005291] text-white font-bold rounded-xl px-6 py-3.5 text-sm shadow-sm transition active:bg-[#005291]`}
        >
          Masuk ke Sistem →
        </button>
      </main>

      {/* Footer Minimalis */}
      <footer className="px-6 py-4 text-center text-xs text-slate-400">
        © 2026 MODULLAND Printing • M-PRESS System
      </footer>

      {/* Modal Login Melayang */}
      <LoginModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        email={email}
        password={password}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        loading={loading}
        error={error}
        onSubmit={submit}
      />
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
