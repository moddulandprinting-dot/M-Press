import * as XLSX from 'xlsx';

export type ImportEntity = 'users'|'bahan'|'produk'|'bom'|'machines'|'customers'|'suppliers'|'coa'|'wms_orders'|'jurnal_saldo_awal'|'internal_spk';

export const IMPORT_ENTITIES: Record<ImportEntity, { label: string; columns: string[]; sample: Record<string, any> }> = {
  users: {
    label: 'Manajemen User',
    columns: ['Nama', 'Email', 'Password', 'Peran', 'Aktif'],
    sample: { 'Nama':'Operator Baru', 'Email':'operator.baru@modulland.id', 'Password':'Operator123!', 'Peran':'OPERATOR', 'Aktif':'TRUE' },
  },
  bahan: {
    label: 'Master Bahan Baku',
    columns: ['Kode Bahan', 'Nama Bahan', 'Satuan', 'Harga Beli', 'Status', 'Keterangan', 'Kategori', 'Lokasi Rak', 'Stok Minimum', 'Stok Saat Ini'],
    sample: { 'Kode Bahan':'BB-1', 'Nama Bahan':'Kertas HVS 80gram (65x90cm)', 'Satuan':'Rim', 'Harga Beli':437000, 'Status':'Aktif', 'Keterangan':'Bahan Baku Utama', 'Kategori':'PAPER', 'Lokasi Rak':'RM-RAK-A1', 'Stok Minimum':10, 'Stok Saat Ini':0 },
  },
  produk: {
    label: 'Master Produk',
    columns: ['Kode Produk', 'Nama Produk', 'Kategori', 'Satuan', 'Harga Jual Standar', 'Stok Minimum', 'Status', 'Keterangan', 'HPP Standar', 'Stok Saat Ini', 'Stok Karantina', 'Stok Alokasi'],
    sample: { 'Kode Produk':'MML-1', 'Nama Produk':'Modul Membaca Level 1', 'Kategori':'Modul', 'Satuan':'Pcs', 'Harga Jual Standar':5300, 'Stok Minimum':0, 'Status':'Aktif', 'Keterangan':'Produk', 'HPP Standar':0, 'Stok Saat Ini':0, 'Stok Karantina':0, 'Stok Alokasi':0 },
  },
  bom: {
    label: 'Resep BOM',
    columns: ['Kode Produk', 'Kode Bahan', 'Qty per Unit', 'Waste Persen'],
    sample: { 'Kode Produk':'PRD-BRO-A4', 'Kode Bahan':'KRT-ART-260', 'Qty per Unit':2, 'Waste Persen':5 },
  },
  machines: {
    label: 'Master Mesin',
    columns: ['Kode Mesin', 'Nama Mesin', 'Kategori', 'Status'],
    sample: { 'Kode Mesin':'MCH-OFF-01', 'Nama Mesin':'Mesin Offset SM74', 'Kategori':'OFFSET', 'Status':'IDLE' },
  },
  customers: {
    label: 'Master Customer',
    columns: ['Kode Customer', 'Nama Customer', 'NPWP', 'Alamat', 'Termin Hari', 'Entitas WMS'],
    sample: { 'Kode Customer':'CUST-WMS', 'Nama Customer':'PT WMS Sejahtera', 'NPWP':'01.234.567.8-901.000', 'Alamat':'Jl. Industri No. 1', 'Termin Hari':30, 'Entitas WMS':'TRUE' },
  },
  suppliers: {
    label: 'Master Supplier',
    columns: ['Kode Supplier', 'Nama Supplier', 'NPWP', 'Telepon', 'Termin Hari'],
    sample: { 'Kode Supplier':'SUP-001', 'Nama Supplier':'PT Kertas Jaya', 'NPWP':'', 'Telepon':'08123456789', 'Termin Hari':30 },
  },
  coa: {
    label: 'Master COA',
    columns: ['Kode Akun','Nama Akun','Kelompok','Sub Kelompok','Saldo Normal','Aktif'],
    sample: { 'Kode Akun':'1-101', 'Nama Akun':'KAS', 'Kelompok':'Aktiva', 'Sub Kelompok':'Aktiva Lancar', 'Saldo Normal':'Debit', 'Aktif':'TRUE' },
  },
  wms_orders: {
    label: 'Order WMS Massal',
    columns: ['No PO WMS', 'Nama Klien', 'Kode Produk', 'Nama Item', 'Qty Order', 'Satuan', 'Harga Satuan', 'Deadline'],
    sample: { 'No PO WMS':'PO-WMS-2026-001', 'Nama Klien':'PT WMS Sejahtera', 'Kode Produk':'PRD-BRO-A4', 'Nama Item':'Brosur A4 260gsm', 'Qty Order':1000, 'Satuan':'pcs', 'Harga Satuan':2500, 'Deadline':'2026-12-31' },
  },
  jurnal_saldo_awal: {
    label: 'Jurnal / Saldo Awal',
    columns: ['No Referensi', 'Tanggal', 'Kode Akun', 'Keterangan', 'Debit', 'Kredit'],
    sample: { 'No Referensi':'SA-2026-001', 'Tanggal':'2026-01-01', 'Kode Akun':'1-101', 'Keterangan':'Saldo awal kas', 'Debit':10000000, 'Kredit':0 },
  },
  internal_spk: {
    label: 'SPK Target Stok Internal',
    columns: ['Kode Produk', 'Target Qty', 'Deadline', 'Catatan'],
    sample: { 'Kode Produk':'MML-1', 'Target Qty':1000, 'Deadline':'2026-12-31', 'Catatan':'Target stok modul untuk minggu ini' },
  },
};

export function downloadImportTemplate(entity: ImportEntity) {
  const cfg = IMPORT_ENTITIES[entity];
  const ws = XLSX.utils.json_to_sheet([cfg.sample], { header: cfg.columns });
  // ensure header order even if sample missing keys
  XLSX.utils.sheet_add_aoa(ws, [cfg.columns], { origin: 'A1' });
  XLSX.utils.sheet_add_json(ws, [cfg.sample], { origin: 'A2', skipHeader: true, header: cfg.columns });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template');
  // add note sheet
  const note = XLSX.utils.aoa_to_sheet([
    ['Template Import M-PRESS MODULLAND'],
    ['Entity', cfg.label],
    ['Catatan'],
    ['1. Jangan ubah nama header di baris 1.'],
    ['2. Hapus baris contoh lalu isi data asli.'],
    ['3. Kolom key unik dipakai untuk upsert (insert baru / update data lama).'],
    ['4. Simpan sebagai .xlsx atau .csv lalu upload di menu Super Admin.'],
  ]);
  XLSX.utils.book_append_sheet(wb, note, 'Petunjuk');
  XLSX.writeFile(wb, `template-import-${entity}.xlsx`);
}

export function exportToExcel(filename: string, sheetName: string, rows: any[]) {
  const safeRows = Array.isArray(rows) && rows.length > 0 ? rows : [{ Info: 'Tidak ada data' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  const wb = XLSX.utils.book_new();
  const safeSheetName = String(sheetName || 'Sheet1').slice(0, 31).replace(/[^a-zA-Z0-9 _-]/g, ' ');
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName || 'Sheet1');
  const safeFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, safeFilename);
}

function normalizeHeader(h: any) {
  return String(h ?? '').trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
}

const HEADER_ALIASES: Record<string, string> = {
  kode_akun: 'account_code', kode: 'account_code',
  nama_akun: 'account_name',
  kelompok_akun: 'account_type', kelompok: 'account_type', tipe_akun: 'account_type',
  sub_kelompok: 'sub_category', sub_kategori: 'sub_category', subkelompok: 'sub_category',
  saldo_normal: 'normal_balance',
  aktif: 'is_active', status_aktif: 'is_active',
  nama: 'name', surel: 'email',
  kata_sandi: 'password', sandi: 'password',
  peran: 'role', jabatan: 'role',
  kode_bahan: 'sku_code', sku: 'sku_code', nama_bahan: 'name',
  kategori: 'category', satuan: 'unit',
  lokasi_rak: 'rack_location', rak: 'rack_location',
  stok_minimum: 'min_stock_threshold', min_stok: 'min_stock_threshold',
  harga_pokok: 'moving_avg_cost', hpp_rata_rata: 'moving_avg_cost', harga_beli: 'moving_avg_cost',
  stok_saat_ini: 'current_stock', stok: 'current_stock', stok_awal: 'current_stock',
  stok_karantina: 'quarantine_stock', stok_alokasi: 'allocated_stock', stok_teralokasi: 'allocated_stock',
  keterangan: 'description', catatan: 'notes',
  status: 'status',
  kode_produk: 'product_code', nama_produk: 'name',
  harga_jual: 'base_selling_price', harga_jual_dasar: 'base_selling_price', harga_jual_standar: 'base_selling_price',
  hpp_standar: 'standard_cost', hpp: 'standard_cost',
  bahan: 'material', ukuran: 'size', warna: 'color',
  qty_per_unit_bom: 'qty_per_unit', allowance_waste_persen: 'waste_allowance_pct', waste_persen: 'waste_allowance_pct',
  kode_mesin: 'machine_code', nama_mesin: 'name', status_mesin: 'status',
  kode_customer: 'customer_code', kode_pelanggan: 'customer_code', nama_customer: 'name', nama_pelanggan: 'name',
  alamat: 'address', termin_hari: 'payment_terms_days', termin_pembayaran_hari: 'payment_terms_days',
  entitas_wms: 'is_wms_entity', wms: 'is_wms_entity',
  kode_supplier: 'supplier_code', nama_supplier: 'name',
  telepon: 'phone', no_telp: 'phone', no_hp: 'phone',
  no_po_wms: 'wms_po_number', nomor_po_wms: 'wms_po_number',
  nama_klien: 'client_name', klien: 'client_name',
  nama_item: 'item_name', item: 'item_name',
  qty_order: 'quantity_ordered', jumlah_order: 'quantity_ordered', qty: 'quantity_ordered',
  harga_satuan: 'unit_price', tenggat: 'deadline', tanggal_deadline: 'deadline',
  no_referensi: 'reference_no', nomor_referensi: 'reference_no', referensi: 'reference_no',
  tanggal: 'tanggal', tgl: 'tanggal', date: 'tanggal',
  deskripsi: 'description',
  debit: 'debit',
  kredit: 'credit', credit: 'credit',
};

function normalizeImportRow(rawRow: Record<string, any>) {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(rawRow || {})) {
    if (k === '__rowNum') { out.__rowNum = v; continue; }
    const nk = normalizeHeader(k);
    const alias = HEADER_ALIASES[nk] || nk;
    if (out[alias] === undefined || String(out[alias]).trim() === '') out[alias] = v;
  }
  return out;
}

export async function parseImportFile(file: File): Promise<Record<string, any>[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  const raw = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '', raw: false });
  if (raw.length === 0) return [];
  const headers = (raw[0] as any[]).map(normalizeHeader);
  const rows: Record<string, any>[] = [];
  for (let i = 1; i < raw.length; i++) {
    const arr = raw[i] as any[];
    if (!arr || arr.every((v) => String(v ?? '').trim() === '')) continue;
    const obj: Record<string, any> = { __rowNum: i + 1 }; // excel row number
    headers.forEach((h, idx) => { if (h) obj[h] = arr[idx] ?? ''; });
    rows.push(normalizeImportRow(obj));
  }
  return rows;
}
