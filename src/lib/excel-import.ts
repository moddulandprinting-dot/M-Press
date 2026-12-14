import * as XLSX from 'xlsx';

export type ImportEntity = 'users'|'bahan'|'produk'|'bom'|'machines'|'customers'|'suppliers'|'coa'|'wms_orders';

export const IMPORT_ENTITIES: Record<ImportEntity, { label: string; columns: string[]; sample: Record<string, any> }> = {
  users: {
    label: 'Manajemen User',
    columns: ['name','email','password','role','is_active'],
    sample: { name:'Operator Baru', email:'operator.baru@modulland.id', password:'Operator123!', role:'OPERATOR', is_active:'TRUE' },
  },
  bahan: {
    label: 'Master Bahan Baku',
    columns: ['sku_code','name','category','unit','rack_location','min_stock_threshold','moving_avg_cost','current_stock'],
    sample: { sku_code:'KRT-ART-260', name:'Art Carton 260 gsm', category:'PAPER', unit:'lembar', rack_location:'RM-RAK-A1', min_stock_threshold:500, moving_avg_cost:3200, current_stock:1000 },
  },
  produk: {
    label: 'Master Produk',
    columns: ['product_code','name','unit','base_selling_price','current_stock','material','size','color','finishing'],
    sample: { product_code:'PRD-BRO-A4', name:'Brosur A4 Art Carton', unit:'pcs', base_selling_price:2500, current_stock:0, material:'Art Carton 260', size:'A4', color:'4/0', finishing:'Laminasi Doff' },
  },
  bom: {
    label: 'Resep BOM',
    columns: ['product_code','sku_code','qty_per_unit','waste_allowance_pct'],
    sample: { product_code:'PRD-BRO-A4', sku_code:'KRT-ART-260', qty_per_unit:2, waste_allowance_pct:5 },
  },
  machines: {
    label: 'Master Mesin',
    columns: ['machine_code','name','category','status'],
    sample: { machine_code:'MCH-OFF-01', name:'Mesin Offset SM74', category:'OFFSET', status:'IDLE' },
  },
  customers: {
    label: 'Master Customer',
    columns: ['customer_code','name','npwp','address','payment_terms_days','is_wms_entity'],
    sample: { customer_code:'CUST-WMS', name:'PT WMS Sejahtera', npwp:'01.234.567.8-901.000', address:'Jl. Industri No. 1', payment_terms_days:30, is_wms_entity:'TRUE' },
  },
  suppliers: {
    label: 'Master Supplier',
    columns: ['supplier_code','name','npwp','phone','payment_terms_days'],
    sample: { supplier_code:'SUP-001', name:'PT Kertas Jaya', npwp:'', phone:'08123456789', payment_terms_days:30 },
  },
  coa: {
    label: 'Master COA',
    columns: ['Kode Akun','Nama Akun','Kelompok','Sub Kelompok','Saldo Normal','Aktif'],
    sample: { 'Kode Akun':'1-101', 'Nama Akun':'KAS', 'Kelompok':'Aktiva', 'Sub Kelompok':'Aktiva Lancar', 'Saldo Normal':'Debit', 'Aktif':'TRUE' },
  },
  wms_orders: {
    label: 'Order WMS Massal',
    columns: ['wms_po_number','client_name','product_code','item_name','quantity_ordered','unit','unit_price','deadline'],
    sample: { wms_po_number:'PO-WMS-2026-001', client_name:'PT WMS Sejahtera', product_code:'PRD-BRO-A4', item_name:'Brosur A4 260gsm', quantity_ordered:1000, unit:'pcs', unit_price:2500, deadline:'2026-12-31' },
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
    ['Template Import M-PRESS MODDULAND'],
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
  harga_pokok: 'moving_avg_cost', hpp_rata_rata: 'moving_avg_cost',
  stok_saat_ini: 'current_stock', stok: 'current_stock', stok_awal: 'current_stock',
  kode_produk: 'product_code', nama_produk: 'name',
  harga_jual: 'base_selling_price', harga_jual_dasar: 'base_selling_price',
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
