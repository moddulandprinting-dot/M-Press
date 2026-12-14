'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Printer, LogIn } from 'lucide-react';

const DEMO_USERS = [
  { label: 'Admin', email: 'admin@modulland.id', password: 'admin123', role: 'ADMIN' },
  { label: 'HOD Produksi', email: 'hod@modulland.id', password: 'hod123', role: 'HOD' },
  { label: 'Operator', email: 'operator@modulland.id', password: 'op123', role: 'OPERATOR' },
  { label: 'Staff FAT', email: 'fat@modulland.id', password: 'fat123', role: 'FAT' },
];

function LoginInner() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get('next') || '/';
  const [email, setEmail] = useState(DEMO_USERS[1].email);
  const [password, setPassword] = useState(DEMO_USERS[1].password);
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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="bg-emerald-500 p-2.5 rounded-xl text-slate-950">
            <Printer className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold leading-none">M-PRESS <span className="text-emerald-400 text-sm font-medium">MODULLAND</span></h1>
            <p className="text-xs text-slate-400 mt-1">Login Sistem Produksi, Inventori & Keuangan</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              placeholder="nama@modulland.id"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              placeholder="Password"
              required
            />
          </div>
          {error && <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900 rounded-lg px-3 py-2">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg px-4 py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" /> {loading ? 'Memproses...' : 'Masuk'}
          </button>
        </form>

        <div className="border-t border-slate-800 pt-4">
          <p className="text-[11px] text-slate-400 mb-2">Akun demo (klik untuk isi):</p>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_USERS.map((u) => (
              <button
                key={u.email}
                type="button"
                onClick={() => { setEmail(u.email); setPassword(u.password); }}
                className="text-left bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg px-3 py-2"
              >
                <div className="text-xs font-semibold text-slate-100">{u.label}</div>
                <div className="text-[10px] text-slate-400">{u.email}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950" />}>
      <LoginInner />
    </Suspense>
  );
}
