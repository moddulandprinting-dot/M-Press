import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  integer,
  numeric,
  jsonb,
  date,
  pgEnum,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ================= ENUMS =================
export const userRoleEnum = pgEnum('user_role', ['ADMIN', 'HOD', 'OPERATOR', 'FAT', 'STAFF_ADMIN']);
export const machineCategoryEnum = pgEnum('machine_category', ['OFFSET', 'DIGITAL', 'FINISHING']);
export const machineStatusEnum = pgEnum('machine_status', ['IDLE', 'RUNNING', 'MAINTENANCE']);
export const coaTypeEnum = pgEnum('coa_type', ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COGS', 'EXPENSE']);
export const normalBalanceEnum = pgEnum('normal_balance', ['DEBIT', 'CREDIT']);
export const bahanCategoryEnum = pgEnum('bahan_category', ['PAPER', 'INK', 'PLATE', 'LAMINATION', 'CONSUMABLE']);
export const itemTypeEnum = pgEnum('item_type', ['RAW_MATERIAL', 'FINISHED_GOOD']);
export const movementTypeEnum = pgEnum('movement_type', [
  'SALDO_AWAL',
  'IN_PURCHASE',
  'OUT_PRODUCTION',
  'IN_FINISHED_GOOD',
  'OUT_DELIVERY',
  'ADJUSTMENT_SO',
  'IN_QUARANTINE',
  'QC_APPROVED_TO_ACTIVE',
  'OUT_QUARANTINE_REJECT',
  'TO_ALLOCATED',
  'OUT_OF_ALLOCATION',
]);
export const paymentMethodEnum = pgEnum('payment_method', ['CASH', 'CREDIT']);
export const purchaseStatusEnum = pgEnum('purchase_status', ['POSTED', 'PAID']);
export const soScopeEnum = pgEnum('so_scope', ['RAW_MATERIAL', 'FINISHED_GOOD', 'ALL']);
export const soStatusEnum = pgEnum('so_status', ['DRAFT', 'IN_COUNTING', 'PENDING_APPROVAL', 'APPROVED']);
export const productionStatusEnum = pgEnum('production_status', [
  'NEW_FROM_WMS',
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_HOLD',
  'FINISHING_QC',
  'READY_TO_SHIP',
  'DELIVERED',
  'CONFIRMED_ALLOCATED',
  'AWAITING_QC',
  'STOCKED',
]);
export const billingStatusEnum = pgEnum('billing_status', [
  'UNBILLED',
  'READY_TO_BILL',
  'INVOICED',
  'PARTIAL_PAID',
  'PAID',
]);
export const taskStageEnum = pgEnum('task_stage', ['PRINTING', 'FINISHING', 'QC']);
export const wipStatusEnum = pgEnum('wip_status', ['WIP_ACTIVE', 'TRANSFERRED_TO_FG']);
export const cashTrxTypeEnum = pgEnum('cash_trx_type', ['IN_RECEIPT', 'OUT_PAYMENT']);
export const journalSourceEnum = pgEnum('journal_source', [
  'PURCHASE',
  'PRODUCTION',
  'WIP',
  'SALES',
  'CASH',
  'STOCK_OPNAME',
]);
export const webhookDirectionEnum = pgEnum('webhook_direction', ['INBOUND', 'OUTBOUND']);
export const webhookStatusEnum = pgEnum('webhook_status', ['SUCCESS', 'FAILED']);
export const orderTypeEnum = pgEnum('order_type', ['CUSTOMER_ORDER', 'INTERNAL_STOCK']);
export const stockBucketEnum = pgEnum('stock_bucket', ['ACTIVE', 'QUARANTINE', 'ALLOCATED']);

// ================= KELOMPOK 1: MASTER DATA =================
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 150 }).notNull(),
  email: varchar('email', { length: 150 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: userRoleEnum('role').notNull().default('OPERATOR'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const machines = pgTable('machines', {
  id: uuid('id').defaultRandom().primaryKey(),
  machineCode: varchar('machine_code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull(),
  category: machineCategoryEnum('category').notNull(),
  status: machineStatusEnum('status').notNull().default('IDLE'),
});

export const coa = pgTable('coa', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountCode: varchar('account_code', { length: 20 }).notNull().unique(),
  accountName: varchar('account_name', { length: 150 }).notNull(),
  accountType: coaTypeEnum('account_type').notNull(),
  subCategory: varchar('sub_category', { length: 100 }),
  normalBalance: normalBalanceEnum('normal_balance').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

export const masterBahan = pgTable('master_bahan', {
  id: uuid('id').defaultRandom().primaryKey(),
  skuCode: varchar('sku_code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull(),
  category: bahanCategoryEnum('category').notNull(),
  unit: varchar('unit', { length: 30 }).notNull(),
  rackLocation: varchar('rack_location', { length: 50 }),
  minStockThreshold: numeric('min_stock_threshold', { precision: 14, scale: 2 }).notNull().default('0'),
  movingAvgCost: numeric('moving_avg_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  currentStock: numeric('current_stock', { precision: 14, scale: 2 }).notNull().default('0'),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
});

export const masterProduk = pgTable('master_produk', {
  id: uuid('id').defaultRandom().primaryKey(),
  productCode: varchar('product_code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull(),
  category: varchar('category', { length: 100 }),
  defaultSpecs: jsonb('default_specs').default({}),
  unit: varchar('unit', { length: 30 }).notNull(),
  baseSellingPrice: numeric('base_selling_price', { precision: 14, scale: 2 }).notNull().default('0'),
  minStockThreshold: numeric('min_stock_threshold', { precision: 14, scale: 2 }).notNull().default('0'),
  standardCost: numeric('standard_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  currentStock: numeric('current_stock', { precision: 14, scale: 2 }).notNull().default('0'),
  quarantineStock: numeric('quarantine_stock', { precision: 14, scale: 2 }).notNull().default('0'),
  allocatedStock: numeric('allocated_stock', { precision: 14, scale: 2 }).notNull().default('0'),
  avgCost: numeric('avg_cost', { precision: 14, scale: 2 }).notNull().default('0'),
});

export const masterStandarProduk = pgTable('master_standar_produk', {
  id: uuid('id').defaultRandom().primaryKey(),
  productId: uuid('product_id').notNull().references(() => masterProduk.id, { onDelete: 'cascade' }),
  bahanId: uuid('bahan_id').notNull().references(() => masterBahan.id, { onDelete: 'restrict' }),
  qtyPerUnit: numeric('qty_per_unit', { precision: 14, scale: 4 }).notNull(),
  wasteAllowancePct: numeric('waste_allowance_pct', { precision: 5, scale: 2 }).notNull().default('0'),
}, (t) => [
  uniqueIndex('master_standar_produk_product_bahan_uidx').on(t.productId, t.bahanId),
]);

export const masterCustomer = pgTable('master_customer', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerCode: varchar('customer_code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull(),
  npwp: varchar('npwp', { length: 30 }),
  address: text('address'),
  paymentTermsDays: integer('payment_terms_days').notNull().default(30),
  isWmsEntity: boolean('is_wms_entity').notNull().default(false),
});

export const masterSupplier = pgTable('master_supplier', {
  id: uuid('id').defaultRandom().primaryKey(),
  supplierCode: varchar('supplier_code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull(),
  npwp: varchar('npwp', { length: 30 }),
  phone: varchar('phone', { length: 30 }),
  paymentTermsDays: integer('payment_terms_days').notNull().default(30),
});

// ================= KELOMPOK 2: INVENTARIS, PEMBELIAN & SO =================
export const pembelian = pgTable('pembelian', {
  id: uuid('id').defaultRandom().primaryKey(),
  purchaseNo: varchar('purchase_no', { length: 50 }).notNull().unique(),
  supplierId: uuid('supplier_id').notNull().references(() => masterSupplier.id),
  purchaseDate: date('purchase_date').notNull(),
  paymentMethod: paymentMethodEnum('payment_method').notNull().default('CREDIT'),
  subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull().default('0'),
  ppnAmount: numeric('ppn_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  status: purchaseStatusEnum('status').notNull().default('POSTED'),
  createdBy: uuid('created_by').references(() => users.id),
});

export const stockOpnames = pgTable('stock_opnames', {
  id: uuid('id').defaultRandom().primaryKey(),
  soNumber: varchar('so_number', { length: 50 }).notNull().unique(),
  soDate: date('so_date').notNull(),
  scope: soScopeEnum('scope').notNull().default('ALL'),
  status: soStatusEnum('status').notNull().default('DRAFT'),
  createdBy: uuid('created_by').references(() => users.id),
  approvedBy: uuid('approved_by').references(() => users.id),
  notes: text('notes'),
});

export const stockOpnameItems = pgTable('stock_opname_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  soId: uuid('so_id').notNull().references(() => stockOpnames.id, { onDelete: 'cascade' }),
  itemType: itemTypeEnum('item_type').notNull(),
  bahanId: uuid('bahan_id').references(() => masterBahan.id),
  produkId: uuid('produk_id').references(() => masterProduk.id),
  rackLocation: varchar('rack_location', { length: 50 }),
  systemQty: numeric('system_qty', { precision: 14, scale: 2 }).notNull().default('0'),
  physicalQty: numeric('physical_qty', { precision: 14, scale: 2 }).notNull().default('0'),
  varianceQty: numeric('variance_qty', { precision: 14, scale: 2 }).notNull().default('0'),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  varianceValue: numeric('variance_value', { precision: 14, scale: 2 }).notNull().default('0'),
  reason: text('reason'),
  stockBucket: stockBucketEnum('stock_bucket').notNull().default('ACTIVE'),
});

// ================= KELOMPOK 3: PRODUKSI, WIP & PENYIMPANAN =================
export const wmsOrders = pgTable('wms_orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  wmsPoNumber: varchar('wms_po_number', { length: 80 }).notNull().unique(),
  wmsApprovedAt: timestamp('wms_approved_at'),
  customerId: uuid('customer_id').references(() => masterCustomer.id),
  clientName: varchar('client_name', { length: 150 }).notNull(),
  produkId: uuid('produk_id').references(() => masterProduk.id),
  itemName: varchar('item_name', { length: 200 }).notNull(),
  quantityOrdered: integer('quantity_ordered').notNull(),
  unit: varchar('unit', { length: 30 }).notNull(),
  unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull().default('0'),
  specifications: jsonb('specifications').default({}),
  deadline: timestamp('deadline'),
  storageRackCode: varchar('storage_rack_code', { length: 50 }),
  productionStatus: productionStatusEnum('production_status').notNull().default('NEW_FROM_WMS'),
  billingStatus: billingStatusEnum('billing_status').notNull().default('UNBILLED'),
  orderType: orderTypeEnum('order_type').notNull().default('CUSTOMER_ORDER'),
  allocatedQty: integer('allocated_qty').notNull().default(0),
  allocatedUnitCost: numeric('allocated_unit_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  allocatedAt: timestamp('allocated_at'),
  allocatedBy: uuid('allocated_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('wms_orders_production_status_idx').on(t.productionStatus),
]);

export const inventoryLedger = pgTable('inventory_ledger', {
  id: uuid('id').defaultRandom().primaryKey(),
  itemType: itemTypeEnum('item_type').notNull(),
  bahanId: uuid('bahan_id').references(() => masterBahan.id),
  produkId: uuid('produk_id').references(() => masterProduk.id),
  orderId: uuid('order_id').references(() => wmsOrders.id),
  movementType: movementTypeEnum('movement_type').notNull(),
  referenceNo: varchar('reference_no', { length: 80 }).notNull(),
  qtyIn: numeric('qty_in', { precision: 14, scale: 2 }).notNull().default('0'),
  qtyOut: numeric('qty_out', { precision: 14, scale: 2 }).notNull().default('0'),
  balanceQty: numeric('balance_qty', { precision: 14, scale: 2 }).notNull().default('0'),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  totalValue: numeric('total_value', { precision: 14, scale: 2 }).notNull().default('0'),
  stockBucket: stockBucketEnum('stock_bucket').notNull().default('ACTIVE'),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('inventory_ledger_bahan_idx').on(t.bahanId),
  index('inventory_ledger_produk_idx').on(t.produkId),
  index('inventory_ledger_order_idx').on(t.orderId),
  index('inventory_ledger_created_at_idx').on(t.createdAt),
]);

export const productionTasks = pgTable('production_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  spkNumber: varchar('spk_number', { length: 50 }).notNull().unique(),
  orderId: uuid('order_id').notNull().references(() => wmsOrders.id, { onDelete: 'cascade' }),
  taskStage: taskStageEnum('task_stage').notNull().default('PRINTING'),
  assignedBy: uuid('assigned_by').references(() => users.id),
  operatorId: uuid('operator_id').references(() => users.id),
  machineId: uuid('machine_id').references(() => machines.id),
  startedAt: timestamp('started_at'),
  completedAt: timestamp('completed_at'),
  actualQty: integer('actual_qty').notNull().default(0),
  wasteQty: integer('waste_qty').notNull().default(0),
  materialsConsumed: jsonb('materials_consumed').default([]),
  issueCategory: varchar('issue_category', { length: 100 }),
  notes: text('notes'),
}, (t) => [
  index('production_tasks_order_idx').on(t.orderId),
]);

export const wipValuations = pgTable('wip_valuations', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => wmsOrders.id, { onDelete: 'cascade' }),
  batchNumber: varchar('batch_number', { length: 50 }).notNull().unique(),
  rawMaterialCost: numeric('raw_material_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  overheadCost: numeric('overhead_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  totalWipCost: numeric('total_wip_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  unitCogs: numeric('unit_cogs', { precision: 14, scale: 2 }).notNull().default('0'),
  status: wipStatusEnum('status').notNull().default('WIP_ACTIVE'),
  closedAt: timestamp('closed_at'),
});

// ================= KELOMPOK 4: KEUANGAN, FAT, JURNAL & WEBHOOK =================
export const invoices = pgTable('invoices', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull().references(() => wmsOrders.id),
  invoiceNumber: varchar('invoice_number', { length: 50 }).notNull().unique(),
  taxInvoiceNumber: varchar('tax_invoice_number', { length: 50 }),
  dppAmount: numeric('dpp_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  ppnAmount: numeric('ppn_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  pph23Amount: numeric('pph23_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).notNull().default('0'),
  dueDate: date('due_date'),
  issuedBy: uuid('issued_by').references(() => users.id),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
  paidAt: timestamp('paid_at'),
  invoiceDocUrl: text('invoice_doc_url'),
  taxDocUrl: text('tax_doc_url'),
});

export const cashTransactions = pgTable('cash_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  trxNumber: varchar('trx_number', { length: 50 }).notNull().unique(),
  trxType: cashTrxTypeEnum('trx_type').notNull(),
  trxDate: date('trx_date').notNull(),
  coaCashId: uuid('coa_cash_id').notNull().references(() => coa.id),
  coaContraId: uuid('coa_contra_id').notNull().references(() => coa.id),
  invoiceId: uuid('invoice_id').references(() => invoices.id),
  pembelianId: uuid('pembelian_id').references(() => pembelian.id),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull().default('0'),
  pph23Withheld: numeric('pph23_withheld', { precision: 14, scale: 2 }).notNull().default('0'),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => users.id),
});

export const jurnalUmum = pgTable('jurnal_umum', {
  id: uuid('id').defaultRandom().primaryKey(),
  journalNo: varchar('journal_no', { length: 50 }).notNull(),
  trxDate: date('trx_date').notNull(),
  referenceNo: varchar('reference_no', { length: 80 }).notNull(),
  sourceModule: journalSourceEnum('source_module').notNull(),
  coaId: uuid('coa_id').notNull().references(() => coa.id),
  description: text('description').notNull(),
  debit: numeric('debit', { precision: 14, scale: 2 }).notNull().default('0'),
  credit: numeric('credit', { precision: 14, scale: 2 }).notNull().default('0'),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('jurnal_umum_reference_no_idx').on(t.referenceNo),
  index('jurnal_umum_created_at_idx').on(t.createdAt),
]);

export const webhookLogs = pgTable('webhook_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  direction: webhookDirectionEnum('direction').notNull(),
  wmsPoNumber: varchar('wms_po_number', { length: 80 }),
  eventType: varchar('event_type', { length: 50 }).notNull(),
  payload: jsonb('payload').notNull(),
  status: webhookStatusEnum('status').notNull(),
  httpCode: integer('http_code'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});




