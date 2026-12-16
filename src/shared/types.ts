export type Language = 'fr' | 'ar';
export type SellingUnit = 'piece' | 'carton';
export type StockMovementType = 'initial' | 'restock' | 'sale' | 'correction';
export type PaymentType = 'checkout' | 'account_payment';

export interface Shop {
  id: string;
  owner_user_id: string;
  shop_name: string;
  owner_name: string;
  phone: string;
  default_language: Language;
  whatsapp_number: string | null;
  whatsapp_ticket_template: string | null;
  reminder_template: string | null;
  slug: string | null;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  tenant_id: string;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Debtor {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  last_reminder_at: string | null;
}

export interface PublicCatalogProduct {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  piece_price: number;
  pieces_per_carton: number | null;
  carton_price: number | null;
  stock_pieces: number;
  category_id: string | null;
  category_name: string | null;
}

export interface PublicCatalog {
  shop_name: string;
  owner_name: string;
  phone: string;
  whatsapp_number: string | null;
  categories: Array<{ id: string; name: string }>;
  products: PublicCatalogProduct[];
}

export interface AuthSession {
  user: {
    id: string;
    email: string;
    full_name: string;
  };
  shop: Shop | null;
}

export interface Product {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  piece_price: number;
  pieces_per_carton: number | null;
  carton_price: number | null;
  stock_pieces: number;
  low_stock_threshold: number;
  category_id: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  tenant_id: string;
  name: string;
  phone: string | null;
  balance?: number;
  created_at: string;
  updated_at: string;
}

export interface Sale {
  id: string;
  tenant_id: string;
  sale_number: string;
  customer_id: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  total_amount: number;
  amount_received: number;
  status: 'completed';
  created_by: string;
  created_at: string;
}

export interface SaleItem {
  id: string;
  tenant_id: string;
  sale_id: string;
  product_id: string;
  product_name: string;
  selling_unit: SellingUnit;
  quantity: number;
  pieces_per_unit: number;
  unit_price: number;
  line_total: number;
  pieces_deducted: number;
  created_at: string;
}

export interface Payment {
  id: string;
  tenant_id: string;
  customer_id: string | null;
  customer_name?: string | null;
  sale_id: string | null;
  amount: number;
  type: PaymentType;
  method: 'cash';
  note: string;
  created_at: string;
}

export interface StockMovement {
  id: string;
  tenant_id: string;
  product_id: string;
  product_name?: string;
  movement_type: StockMovementType;
  quantity_delta: number;
  stock_after: number;
  sale_id: string | null;
  note: string;
  created_at: string;
}

export interface DashboardData {
  hasProducts: boolean;
  todaySalesTotal: number;
  todayCollected: number;
  salesCountToday: number;
  outstandingCredit: number;
  lowStockProducts: Product[];
  recentSales: Sale[];
}

export interface AdminSession {
  admin: {
    id: string;
    email: string;
    full_name: string;
  };
}

export interface AdminTenant {
  id: string;
  shop_name: string;
  owner_name: string;
  email: string;
  phone: string;
  slug: string | null;
  created_at: string;
  products: number;
  customers: number;
  sales_count: number;
  gmv: number;
  last_sale_at: string | null;
}

export interface AdminTenantDetail extends AdminTenant {
  outstanding_credit: number;
  sales_30d: number;
}

export interface PlatformStats {
  shops: number;
  accounts: number;
  products: number;
  customers: number;
  salesCount: number;
  gmv: number;
  collected: number;
  outstandingCredit: number;
  shops7d: number;
  shops30d: number;
  shopsThisMonth: number;
  activeShops30d: number;
  shopsWithoutSales: number;
  recentTenants: AdminTenant[];
}
