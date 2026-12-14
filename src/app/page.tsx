'use client';

import React, { useEffect, useState } from 'react';
import {
  Printer,
  ClipboardList,
  PackageCheck,
  Receipt,
  PlusCircle,
  Play,
  CheckCircle2,
  Warehouse,
  RefreshCw,
  BookOpen,
  ArrowRightLeft,
  LogOut,
} from 'lucide-react';

type Role = 'HOD' | 'OPERATOR' | 'FAT' | 'ADMIN';

export default function MPressApp() {
  const [role, setRole] = useState<Role>('HOD');
  const [session, setSession] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Form states
  const [selectedMachine, setSelectedMachine] = useState<Record<string, string>>({});
  const [selectedOperator, setSelectedOperator] = useState<Record<string, string>>({});
  const [actualQtyMap, setActualQtyMap] = useState<Record<string, string>>({});
  const [wasteQtyMap, setWasteQtyMap] = useState<Record<string, string>>({});
  const [rackMap, setRackMap] = useState<Record<string, string>>({});
  const [soBahanId, setSoBahanId] = useState('');
  const [soPhysicalQty, setSoPhysicalQty] = useState('');
  const [soReason, setSoReason] = useState('');
  const [applyPph23, setApplyPph23] = useState(false);

  const fetchState = async () => {
    try {
      const res = await fetch('/api/mpress', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.href = '/login';
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat data');
      setData(json);
      if (json.session) {
        setSession(json.session);
        setRole(json.session.role);
      }
      if (json.bahan?.length && !soBahanId) {
        setSoBahanId(json.bahan[0].id);
      }
    } catch (err) {
      console.error('Fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runAction = async (payload: any) => {
    setBusy(true);
    try {
      const res = await fetch('/api/mpress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.status === 401) {
        window.location.href = '/login';
        return;
      }
      if (!res.ok) throw new Error(json.error || 'Terjadi kesalahan');
      await fetchState();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  };

  if (loading || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200">
        <div className="flex items-center gap-3 text-lg font-medium">
          <RefreshCw className="w-5 h-5 animate-spin text-emerald-400" />
          Memuat Sistem M-PRESS dari Neon Database...
        </div>
      </div>
    );
  }

  const operators = data.users?.filter((u: any) => u.role === 'OPERATOR') || [];
  const canSwitchRole = session?.role === 'ADMIN'; // admin boleh preview; role lain terkunci

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-20">
      {/* TOP BAR */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="bg-emerald-500 p-2 rounded-lg text-slate-950">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-base md:text-lg tracking-tight leading-none">
                M-PRESS <span className="text-xs font-normal text-emerald-400">MODULLAND</span>
              </h1>
              <p className="text-[11px] text-slate-400">Neon Serverless PostgreSQL | WMS Bridge</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(session?.role === 'ADMIN' || session?.role === 'HOD') && (
              <button
                disabled={busy}
                onClick={() => runAction({ action: 'SIMULATE_WMS_PO' })}
                className="flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs px-3 py-2 rounded-lg transition disabled:opacity-50"
              >
                <PlusCircle className="w-4 h-4" />
                Simulasi Order WMS (APV)
              </button>
            )}
            <button
              onClick={fetchState}
              className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300"
              title="Refresh Data Neon"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={logout}
              className="flex items-center gap-1.5 p-2 md:px-3 bg-slate-800 hover:bg-rose-700 rounded-lg text-slate-200 text-xs font-semibold"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* ROLE / SESSION BAR */}
        <div className="bg-slate-800 border-t border-slate-700">
          <div className="max-w-6xl mx-auto px-4 py-2 flex items-center gap-2 overflow-x-auto">
            <span className="text-xs text-slate-300 whitespace-nowrap">
              Login: <b className="text-emerald-400">{session?.name}</b> ({session?.role})
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-xs text-slate-400 mr-1 whitespace-nowrap">Tampilan:</span>
            {(['HOD', 'OPERATOR', 'FAT', 'ADMIN'] as Role[]).map((r) => {
              const allowed = canSwitchRole || session?.role === r;
              if (!allowed) return null;
              return (
                <button
                  key={r}
                  onClick={() => setRole(r)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition ${
                    role === r
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-700/70 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {r === 'HOD' && 'HOD Produksi'}
                  {r === 'OPERATOR' && 'Staff Operator'}
                  {r === 'FAT' && 'Staff FAT (Finance/Tax)'}
                  {r === 'ADMIN' && 'Admin & Webhook'}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-6xl mx-auto px-4 pt-5 space-y-6">
        {/* ================= ROLE: HOD PRODUKSI ================= */}
        {role === 'HOD' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs text-slate-500">Order Baru WMS</p>
                <p className="text-2xl font-bold text-amber-600">
                  {data.orders.filter((o: any) => o.productionStatus === 'NEW_FROM_WMS').length}
                </p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs text-slate-500">Sedang Cetak (WIP)</p>
                <p className="text-2xl font-bold text-blue-600">
                  {data.orders.filter((o: any) => ['ASSIGNED', 'IN_PROGRESS'].includes(o.productionStatus)).length}
                </p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs text-slate-500">Ready to Ship (Rak)</p>
                <p className="text-2xl font-bold text-emerald-600">
                  {data.orders.filter((o: any) => o.productionStatus === 'READY_TO_SHIP').length}
                </p>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs text-slate-500">Mesin Aktif</p>
                <p className="text-2xl font-bold text-slate-800">
                  {data.machines.filter((m: any) => m.status === 'RUNNING').length} / {data.machines.length}
                </p>
              </div>
            </div>

            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="font-bold text-sm md:text-base flex items-center gap-2">
                  <ClipboardList className="w-5 h-5 text-emerald-600" />
                  Antrean Order Masuk WMS & Distribusi SPK
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {data.orders.map((order: any) => (
                  <div key={order.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold bg-slate-100 px-2 py-0.5 rounded">
                          {order.wmsPoNumber}
                        </span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                          {order.productionStatus}
                        </span>
                        {order.storageRackCode && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                            Rak: {order.storageRackCode}
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-slate-900">{order.itemName}</h3>
                      <p className="text-xs text-slate-500">
                        Klien: <b>{order.clientName}</b> | Qty: <b>{order.quantityOrdered} {order.unit}</b>
                      </p>
                    </div>

                    {order.productionStatus === 'NEW_FROM_WMS' && (session?.role === 'HOD' || session?.role === 'ADMIN') && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <select
                          className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                          value={selectedMachine[order.id] || data.machines[0]?.id || ''}
                          onChange={(e) => setSelectedMachine({ ...selectedMachine, [order.id]: e.target.value })}
                        >
                          {data.machines.map((m: any) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.status})
                            </option>
                          ))}
                        </select>
                        <select
                          className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                          value={selectedOperator[order.id] || operators[0]?.id || ''}
                          onChange={(e) => setSelectedOperator({ ...selectedOperator, [order.id]: e.target.value })}
                        >
                          {operators.map((op: any) => (
                            <option key={op.id} value={op.id}>
                              {op.name}
                            </option>
                          ))}
                        </select>
                        <button
                          disabled={busy}
                          onClick={() =>
                            runAction({
                              action: 'ASSIGN_SPK',
                              orderId: order.id,
                              machineId: selectedMachine[order.id] || data.machines[0]?.id,
                              operatorId: selectedOperator[order.id] || operators[0]?.id,
                            })
                          }
                          className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2 rounded-lg"
                        >
                          Terbitkan SPK
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
        {/* ================= ROLE: STAFF OPERATOR ================= */}
        {role === 'OPERATOR' && (
          <div className="space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <Printer className="w-5 h-5 text-blue-600" />
                  Tugas SPK Lantai Produksi (Mobile View)
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {data.tasks.length === 0 && (
                  <p className="p-6 text-sm text-slate-500 text-center">
                    Belum ada SPK aktif. Terbitkan SPK terlebih dahulu di tab HOD Produksi.
                  </p>
                )}
                {data.tasks.map((task: any) => {
                  const order = data.orders.find((o: any) => o.id === task.orderId);
                  if (!order) return null;
                  return (
                    <div key={task.id} className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2 py-1 rounded">
                          {task.spkNumber} | {order.wmsPoNumber}
                        </span>
                        <span className="text-xs font-bold text-slate-600">{order.productionStatus}</span>
                      </div>
                      <div>
                        <h3 className="font-bold text-base">{order.itemName}</h3>
                        <p className="text-xs text-slate-500">
                          Target Cetak: <b>{order.quantityOrdered} {order.unit}</b>
                        </p>
                      </div>

                      {order.productionStatus === 'ASSIGNED' && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            runAction({
                              action: 'START_PRODUCTION',
                              taskId: task.id,
                              orderId: order.id,
                              machineId: task.machineId,
                            })
                          }
                          className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm"
                        >
                          <Play className="w-4 h-4" /> MULAI CETAK (POTONG BAHAN & BUKA WIP)
                        </button>
                      )}

                      {order.productionStatus === 'IN_PROGRESS' && (
                        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-3">
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[11px] font-semibold text-slate-600">Hasil Baik</label>
                              <input
                                type="number"
                                placeholder={String(order.quantityOrdered)}
                                value={actualQtyMap[task.id] ?? order.quantityOrdered}
                                onChange={(e) => setActualQtyMap({ ...actualQtyMap, [task.id]: e.target.value })}
                                className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2 text-sm bg-white"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-600">Waste / Gagal</label>
                              <input
                                type="number"
                                placeholder="0"
                                value={wasteQtyMap[task.id] ?? '0'}
                                onChange={(e) => setWasteQtyMap({ ...wasteQtyMap, [task.id]: e.target.value })}
                                className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2 text-sm bg-white"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-600">Kode Rak Simpan</label>
                              <input
                                type="text"
                                placeholder="FG-RAK-01"
                                value={rackMap[task.id] ?? 'FG-RAK-01'}
                                onChange={(e) => setRackMap({ ...rackMap, [task.id]: e.target.value })}
                                className="w-full mt-1 border border-slate-300 rounded-lg px-2.5 py-2 text-sm bg-white"
                              />
                            </div>
                          </div>
                          <button
                            disabled={busy}
                            onClick={() =>
                              runAction({
                                action: 'FINISH_TO_RACK',
                                taskId: task.id,
                                orderId: order.id,
                                machineId: task.machineId,
                                actualQty: Number(actualQtyMap[task.id] ?? order.quantityOrdered),
                                wasteQty: Number(wasteQtyMap[task.id] ?? 0),
                                rackCode: rackMap[task.id] ?? 'FG-RAK-01',
                              })
                            }
                            className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm"
                          >
                            <CheckCircle2 className="w-4 h-4" /> SELESAI & SIMPAN KE RAK (READY TO SHIP)
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* STOCK OPNAME MOBILE */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
              <h2 className="font-bold text-base flex items-center gap-2">
                <Warehouse className="w-5 h-5 text-amber-600" />
                Hitung Fisik Stock Opname (SO) Bahan Baku
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <select
                  value={soBahanId}
                  onChange={(e) => setSoBahanId(e.target.value)}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                >
                  {data.bahan.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (Sistem: {b.currentStock} {b.unit})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="Qty Fisik di Rak"
                  value={soPhysicalQty}
                  onChange={(e) => setSoPhysicalQty(e.target.value)}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Catatan / Alasan Selisih"
                  value={soReason}
                  onChange={(e) => setSoReason(e.target.value)}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
                <button
                  disabled={busy || !soPhysicalQty}
                  onClick={() => {
                    runAction({
                      action: 'SUBMIT_STOCK_OPNAME',
                      bahanId: soBahanId,
                      physicalQty: Number(soPhysicalQty),
                      reason: soReason,
                    });
                    setSoPhysicalQty('');
                    setSoReason('');
                  }}
                  className="bg-amber-600 hover:bg-amber-500 text-white font-semibold text-sm px-4 py-2 rounded-lg disabled:opacity-50"
                >
                  Posting Hasil SO
                </button>
              </div>
            </section>
          </div>
        )}
        {/* ================= ROLE: STAFF FAT ================= */}
        {role === 'FAT' && (
          <div className="space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-emerald-600" />
                  Antrean Siap Tagih & Penerbitan e-Faktur Pajak (FAT)
                </h2>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={applyPph23}
                    onChange={(e) => setApplyPph23(e.target.checked)}
                    className="rounded"
                  />
                  Potong PPh Pasal 23 (2%)
                </label>
              </div>
              <div className="divide-y divide-slate-100">
                {data.orders
                  .filter((o: any) => ['READY_TO_BILL', 'INVOICED'].includes(o.billingStatus))
                  .map((order: any) => (
                    <div key={order.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold bg-slate-100 px-2 py-0.5 rounded">
                            {order.wmsPoNumber}
                          </span>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                            {order.billingStatus}
                          </span>
                        </div>
                        <h3 className="font-bold text-slate-900 mt-1">{order.itemName}</h3>
                        <p className="text-xs text-slate-500">
                          {order.clientName} | Harga Satuan: Rp {Number(order.unitPrice).toLocaleString('id-ID')}
                        </p>
                      </div>
                      {order.billingStatus === 'READY_TO_BILL' && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            runAction({
                              action: 'CREATE_INVOICE',
                              orderId: order.id,
                              applyPph23,
                            })
                          }
                          className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-lg"
                        >
                          Terbitkan Invoice + e-Faktur & Jurnal
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            </section>

            {/* JURNAL UMUM OTOMATIS */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-indigo-600" />
                  Buku Besar Jurnal Umum Otomatis (Neon DB)
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b">
                    <tr>
                      <th className="p-3">No. Jurnal</th>
                      <th className="p-3">Modul</th>
                      <th className="p-3">Keterangan</th>
                      <th className="p-3 text-right">Debit (Rp)</th>
                      <th className="p-3 text-right">Kredit (Rp)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.jurnal.map((j: any) => (
                      <tr key={j.id}>
                        <td className="p-3 font-mono">{j.journalNo}</td>
                        <td className="p-3 font-semibold">{j.sourceModule}</td>
                        <td className="p-3">{j.description}</td>
                        <td className="p-3 text-right font-mono text-emerald-700">
                          {Number(j.debit) > 0 ? Number(j.debit).toLocaleString('id-ID') : '-'}
                        </td>
                        <td className="p-3 text-right font-mono text-rose-700">
                          {Number(j.credit) > 0 ? Number(j.credit).toLocaleString('id-ID') : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ================= ROLE: ADMIN & WEBHOOK ================= */}
        {role === 'ADMIN' && (
          <div className="space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <PackageCheck className="w-5 h-5 text-slate-700" />
                  Kartu Stok Bahan Baku Real-Time
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b">
                    <tr>
                      <th className="p-3">SKU</th>
                      <th className="p-3">Nama Bahan</th>
                      <th className="p-3">Rak</th>
                      <th className="p-3 text-right">Stok Saat Ini</th>
                      <th className="p-3 text-right">HPP Rata-rata</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.bahan.map((b: any) => (
                      <tr key={b.id}>
                        <td className="p-3 font-mono font-bold">{b.skuCode}</td>
                        <td className="p-3">{b.name}</td>
                        <td className="p-3">{b.rackLocation}</td>
                        <td className="p-3 text-right font-bold">
                          {Number(b.currentStock).toLocaleString('id-ID')} {b.unit}
                        </td>
                        <td className="p-3 text-right font-mono">
                          Rp {Number(b.movingAvgCost).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <ArrowRightLeft className="w-5 h-5 text-emerald-600" />
                  Log Integrasi Webhook (Google Sheets WMS  Neon DB)
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {data.webhookLogs.map((log: any) => (
                  <div key={log.id} className="p-3 text-xs flex items-center justify-between">
                    <div>
                      <span
                        className={`font-bold px-2 py-0.5 rounded mr-2 ${
                          log.direction === 'INBOUND'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-purple-50 text-purple-700'
                        }`}
                      >
                        {log.direction}
                      </span>
                      <span className="font-mono font-bold">{log.wmsPoNumber}</span> - {log.eventType}
                    </div>
                    <span className="font-mono text-emerald-600 font-bold">HTTP {log.httpCode}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
