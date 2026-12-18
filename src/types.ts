import { Timestamp } from 'firebase/firestore';

export type MenuCategory =
  | 'Empanadas'
  | 'Hamburguesas'
  | 'Tequeños'
  | 'Patacón'
  | 'Arepas'
  | 'Club House'
  | 'Papas Fritas'
  | 'Perro Caliente'
  | 'Pepitos'
  | 'Enrollado'
  | 'Pasapalos'
  | 'Jugos'
  | 'Bebidas';

export type DeliveryChannel =
  | 'Retiro en Local'
  | 'Delivery'
  | 'Domicilio Propio'
  | 'WhatsApp / Teléfono'
  | 'Uber Eats'
  | 'Rappi'
  | 'DiDi Food';

export function formatOrderChannel(channel?: string | null): 'Retiro en Local' | 'Delivery' {
  return channel === 'Retiro en Local' ? 'Retiro en Local' : 'Delivery';
}

export type OrderStatus =
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod =
  | 'Efectivo'
  | 'Tarjeta al recibir'
  | 'Transferencia'
  | 'Pagado en App';

export type VehicleType = 'Moto' | 'Bicicleta' | 'Auto';

export interface DeliveryZone {
  id: string;
  name: string;
  fee: number;
  etaMinutes: number;
}

export interface RestaurantConfig {
  id: string;
  ownerId: string;
  ownerEmail?: string;
  name: string;
  phone: string;
  address: string;
  nextFolio: number;
  deliveryZones: DeliveryZone[];
  customCategories?: string[];
  currencyCode?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export function getRestaurantCategories(restaurant?: RestaurantConfig | null): string[] {
  if (restaurant?.customCategories && Array.isArray(restaurant.customCategories) && restaurant.customCategories.length > 0) {
    return restaurant.customCategories;
  }
  return MENU_CATEGORIES as unknown as string[];
}


export interface MenuItem {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  imageUrl: string;
  prepMinutes: number;
  available: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Driver {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  vehicle: VehicleType;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  address: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PrinterBrand =
  | 'Epson'
  | 'Star Micronics'
  | 'Bixolon'
  | '3nStar'
  | 'Xprinter'
  | 'Bematech'
  | 'Citizen'
  | 'Genérica ESC/POS';

export type PrinterRole = 'Cocina' | 'Reparto / Caja' | 'Ambas';

export type PaperWidth = '58mm' | '80mm';

export type PrinterConnection =
  | 'USB / Driver del sistema'
  | 'Red LAN / IP'
  | 'Bluetooth';

export type PrinterFontSize = 'compact' | 'normal' | 'large';

export interface PrinterConfig {
  id: string;
  ownerId: string;
  name: string;
  brand: PrinterBrand;
  model: string;
  role: PrinterRole;
  paperWidth: PaperWidth;
  connectionType: PrinterConnection;
  ipAddress: string;
  port: number;
  copies: number;
  fontSize: PrinterFontSize;
  showLogo: boolean;
  autoCut: boolean;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderItem {
  itemId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  notes: string;
  subtotal: number;
}

export interface DeliveryOrder {
  id: string;
  ownerId: string;
  folio: number;
  channel: DeliveryChannel;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryReference: string;
  zoneName: string;
  deliveryFee: number;
  items: OrderItem[];
  subtotal: number;
  total: number;
  paymentMethod: PaymentMethod;
  cashTendered: number;
  changeDue: number;
  driverId: string;
  driverName: string;
  kitchenNotes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CartModifier {
  id: string;
  action: 'remove' | 'add';
  label: string;
  extraPrice: number;
}

export interface CartItem {
  lineId: string;
  menuItem: MenuItem;
  quantity: number;
  modifiers: CartModifier[];
  notes: string;
}

export const COMMON_REMOVE_INGREDIENTS: string[] = [
  'Tomate',
  'Cebolla',
  'Lechuga',
  'Palta',
  'Queso',
  'Mayonesa',
  'Pepinillos',
  'Cilantro',
  'Piña',
  'Ají / Picante',
];

export const COMMON_ADD_EXTRAS: Array<{ label: string; defaultPrice: number }> = [
  { label: 'Extra queso', defaultPrice: 1000 },
  { label: 'Extra palta', defaultPrice: 1500 },
  { label: 'Extra tocino', defaultPrice: 1500 },
  { label: 'Huevo frito', defaultPrice: 1000 },
  { label: 'Doble carne', defaultPrice: 2500 },
  { label: 'Salsa aparte', defaultPrice: 0 },
  { label: 'Aderezo aparte', defaultPrice: 0 },
  { label: 'Porción papas', defaultPrice: 2000 },
];

export const ORDER_QUICK_NOTES: string[] = [
  'Con cubiertos',
  'Sin cubiertos',
  'Servilletas extra',
  'Salsas aparte',
  'Sin picante',
];

export type CashMovementType = 'in' | 'out';

export interface CashMovement {
  id: string;
  type: CashMovementType;
  amount: number;
  reason: string;
  timeLabel: string;
}

export interface ChannelSummaryEntry {
  channel: string;
  count: number;
  amount: number;
}

export interface CashSession {
  id: string;
  ownerId: string;
  sessionNumber: number;
  status: 'open' | 'closed';
  cashierName: string;
  openingAmount: number;
  openingNotes: string;
  closingNotes: string;
  movements: CashMovement[];
  extraCashIn: number;
  extraCashOut: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  totalSales: number;
  ordersCount: number;
  cancelledCount: number;
  cancelledTotal: number;
  deliveryFeesTotal: number;
  cashSales: number;
  cardSales: number;
  transferSales: number;
  appSales: number;
  channelBreakdown: ChannelSummaryEntry[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const CLP_DENOMINATIONS: number[] = [
  20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10,
];

export type TwoFactorMethod = 'totp' | 'password' | 'both';

export interface TwoFactorConfig {
  id: string;
  ownerId: string;
  enabled: boolean;
  method: TwoFactorMethod;
  totpSecret: string;
  secondarySalt: string;
  secondaryHash: string;
  backupCodeHashes: string[];
  autoLockMinutes: number;
  failedAttempts: number;
  lockUntilMs: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type SecurityEventType =
  | '2fa_enabled'
  | '2fa_disabled'
  | '2fa_verified'
  | '2fa_failed'
  | '2fa_locked'
  | 'password_changed'
  | 'session_locked';

export interface SecurityEvent {
  id: string;
  ownerId: string;
  type: SecurityEventType;
  detail: string;
  createdAt?: Timestamp;
}

export const MENU_CATEGORIES: MenuCategory[] = [
  'Empanadas',
  'Hamburguesas',
  'Tequeños',
  'Patacón',
  'Arepas',
  'Club House',
  'Papas Fritas',
  'Perro Caliente',
  'Pepitos',
  'Enrollado',
  'Pasapalos',
  'Jugos',
  'Bebidas',
];

export const DELIVERY_CHANNELS: DeliveryChannel[] = [
  'Delivery',
];

export const ALL_ORDER_CHANNELS: DeliveryChannel[] = [
  'Retiro en Local',
  'Delivery',
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Efectivo',
  'Tarjeta al recibir',
  'Transferencia',
  'Pagado en App',
];

export const VEHICLE_TYPES: VehicleType[] = ['Moto', 'Bicicleta', 'Auto'];

export const PRINTER_BRANDS: PrinterBrand[] = [
  'Epson',
  'Star Micronics',
  'Bixolon',
  '3nStar',
  'Xprinter',
  'Bematech',
  'Citizen',
  'Genérica ESC/POS',
];

export const PRINTER_MODEL_SUGGESTIONS: Record<PrinterBrand, string[]> = {
  Epson: ['TM-T20III', 'TM-T88VI', 'TM-M30II', 'TM-U220'],
  'Star Micronics': ['TSP100III', 'TSP143IV', 'mC-Print3', 'SP700'],
  Bixolon: ['SRP-350III', 'SRP-E300', 'SRP-330II', 'SPP-R200III'],
  '3nStar': ['RPT006', 'RPT008', 'RPT010', 'PPT300BT'],
  Xprinter: ['XP-N160II', 'XP-80T', 'XP-58IIH', 'XP-Q200'],
  Bematech: ['MP-4200 TH', 'MP-2800 TH', 'LR2000'],
  Citizen: ['CT-S310II', 'CT-S651', 'CT-E351'],
  'Genérica ESC/POS': ['Térmica 80mm ESC/POS', 'Térmica 58mm ESC/POS'],
};

export const PRINTER_ROLES: PrinterRole[] = ['Cocina', 'Reparto / Caja', 'Ambas'];

export const PRINTER_CONNECTIONS: PrinterConnection[] = [
  'USB / Driver del sistema',
  'Red LAN / IP',
  'Bluetooth',
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; nextActionLabel?: string; nextStatus?: OrderStatus; badgeClass: string }
> = {
  preparing: {
    label: 'En Cocina',
    nextActionLabel: 'Marcar Listo',
    nextStatus: 'ready',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  ready: {
    label: 'Listo para Envío',
    nextActionLabel: 'Enviar a Ruta',
    nextStatus: 'out_for_delivery',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  out_for_delivery: {
    label: 'En Camino',
    nextActionLabel: 'Confirmar Entrega',
    nextStatus: 'delivered',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  delivered: {
    label: 'Entregado',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  cancelled: {
    label: 'Cancelado',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
  },
};

export const CLEAN_INITIAL_DELIVERY_ZONES: DeliveryZone[] = [
  { id: 'envio-general', name: 'Envío general', fee: 0, etaMinutes: 30 },
];

export const DEFAULT_DELIVERY_ZONES: DeliveryZone[] = [
  { id: 'zona-centro', name: 'Zona Centro (0 - 3 km)', fee: 1500, etaMinutes: 25 },
  { id: 'zona-norte', name: 'Zona Norte / Sur (3 - 6 km)', fee: 2500, etaMinutes: 35 },
  { id: 'zona-extendida', name: 'Zona Extendida (6 - 9 km)', fee: 3500, etaMinutes: 45 },
];

export const INITIAL_MENU_SEED: Array<Omit<MenuItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>> = [
  {
    name: 'Empanada de Carne Mechada',
    description: 'Masa dorada y crujiente rellena de carne mechada sazonada al estilo casero.',
    category: 'Empanadas',
    price: 3500,
    imageUrl: '',
    prepMinutes: 10,
    available: true,
  },
  {
    name: 'Hamburguesa Especial con Queso',
    description: 'Carne a la plancha, queso cheddar fundido, tomate, lechuga y salsas de la casa.',
    category: 'Hamburguesas',
    price: 7900,
    imageUrl: '/src/assets/images/dish_burger_artesanal_1796807904836.jpg',
    prepMinutes: 15,
    available: true,
  },
  {
    name: 'Ración de Tequeños (6 pzas)',
    description: 'Crujientes deditos de queso blanco envueltos en masa artesanal con salsa tártara.',
    category: 'Tequeños',
    price: 5500,
    imageUrl: '',
    prepMinutes: 10,
    available: true,
  },
  {
    name: 'Patacón Mixto Completo',
    description: 'Plátano verde crujiente relleno de carne, pollo, queso blanco y salsas.',
    category: 'Patacón',
    price: 8900,
    imageUrl: '',
    prepMinutes: 16,
    available: true,
  },
  {
    name: 'Arepa Reina Pepiada',
    description: 'Arepa asada rellena de pollo desmechado con crema de palta y cilantro.',
    category: 'Arepas',
    price: 5900,
    imageUrl: '',
    prepMinutes: 12,
    available: true,
  },
  {
    name: 'Sándwich Club House',
    description: 'Tres pisos de pan tostado con pollo, jamón, queso, tocino, tomate, lechuga y papas fritas.',
    category: 'Club House',
    price: 9800,
    imageUrl: '',
    prepMinutes: 15,
    available: true,
  },
  {
    name: 'Porción de Papas Fritas',
    description: 'Papas doradas crujientes con sal y salsa de la casa.',
    category: 'Papas Fritas',
    price: 4200,
    imageUrl: '',
    prepMinutes: 8,
    available: true,
  },
  {
    name: 'Perro Caliente Completo',
    description: 'Salchicha jumbo, papas ripio, queso rallado, tocino, salsas y mostaza.',
    category: 'Perro Caliente',
    price: 4500,
    imageUrl: '',
    prepMinutes: 10,
    available: true,
  },
  {
    name: 'Pepito Mixto de Carne y Pollo',
    description: 'Pan baguette largo relleno de carne, pollo, gratinado con queso y papas.',
    category: 'Pepitos',
    price: 11500,
    imageUrl: '',
    prepMinutes: 18,
    available: true,
  },
  {
    name: 'Enrollado / Shawarma',
    description: 'Pan árabe enrollado con pollo o carne, vegetales frescos y salsa de ajo.',
    category: 'Enrollado',
    price: 6900,
    imageUrl: '',
    prepMinutes: 12,
    available: true,
  },
  {
    name: 'Mix de Pasapalos (12 pzas)',
    description: 'Surtido para compartir con tequeños, empanaditas y pastelitos con salsa.',
    category: 'Pasapalos',
    price: 9500,
    imageUrl: '',
    prepMinutes: 14,
    available: true,
  },
  {
    name: 'Jugo Natural (500 ml)',
    description: 'Jugo natural recién preparado con fruta fresca y hielo.',
    category: 'Jugos',
    price: 3200,
    imageUrl: '/src/assets/images/dish_agua_horchata_1796807907940.jpg',
    prepMinutes: 4,
    available: true,
  },
  {
    name: 'Bebida Lata / Refresco (350 ml)',
    description: 'Bebida gaseosa o agua mineral bien fría para acompañar tu pedido.',
    category: 'Bebidas',
    price: 2200,
    imageUrl: '',
    prepMinutes: 2,
    available: true,
  },
];

export const INITIAL_DRIVERS_SEED: Array<Omit<Driver, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>> = [
  {
    name: 'Carlos Mendoza',
    phone: '+56 9 1234 5678',
    vehicle: 'Moto',
    active: true,
  },
  {
    name: 'Lucía Paredes',
    phone: '+56 9 8765 4321',
    vehicle: 'Bicicleta',
    active: true,
  },
];

export interface LatamCurrencyOption {
  code: string;
  country: string;
  name: string;
  symbol: string;
  locale: string;
  decimals: number;
}

export const LATAM_CURRENCIES: LatamCurrencyOption[] = [
  { code: 'USD', country: 'Ecuador / El Salvador / Panamá / EE.UU.', name: 'Dólar Estadounidense', symbol: '$', locale: 'en-US', decimals: 2 },
  { code: 'ARS', country: 'Argentina', name: 'Peso Argentino', symbol: '$', locale: 'es-AR', decimals: 2 },
  { code: 'BOB', country: 'Bolivia', name: 'Boliviano', symbol: 'Bs', locale: 'es-BO', decimals: 2 },
  { code: 'BRL', country: 'Brasil', name: 'Real Brasileño', symbol: 'R$', locale: 'pt-BR', decimals: 2 },
  { code: 'CLP', country: 'Chile', name: 'Peso Chileno', symbol: '$', locale: 'es-CL', decimals: 0 },
  { code: 'COP', country: 'Colombia', name: 'Peso Colombiano', symbol: '$', locale: 'es-CO', decimals: 0 },
  { code: 'CRC', country: 'Costa Rica', name: 'Colón Costarricense', symbol: '₡', locale: 'es-CR', decimals: 0 },
  { code: 'CUP', country: 'Cuba', name: 'Peso Cubano', symbol: '$', locale: 'es-CU', decimals: 2 },
  { code: 'DOP', country: 'República Dominicana', name: 'Peso Dominicano', symbol: 'RD$', locale: 'es-DO', decimals: 2 },
  { code: 'GTQ', country: 'Guatemala', name: 'Quetzal Guatemalteco', symbol: 'Q', locale: 'es-GT', decimals: 2 },
  { code: 'HNL', country: 'Honduras', name: 'Lempira Hondureño', symbol: 'L', locale: 'es-HN', decimals: 2 },
  { code: 'MXN', country: 'México', name: 'Peso Mexicano', symbol: '$', locale: 'es-MX', decimals: 2 },
  { code: 'NIO', country: 'Nicaragua', name: 'Córdoba Nicaragüense', symbol: 'C$', locale: 'es-NI', decimals: 2 },
  { code: 'PAB', country: 'Panamá', name: 'Balboa Panameño', symbol: 'B/.', locale: 'es-PA', decimals: 2 },
  { code: 'PYG', country: 'Paraguay', name: 'Guaraní Paraguayo', symbol: '₲', locale: 'es-PY', decimals: 0 },
  { code: 'PEN', country: 'Perú', name: 'Sol Peruano', symbol: 'S/', locale: 'es-PE', decimals: 2 },
  { code: 'UYU', country: 'Uruguay', name: 'Peso Uruguayo', symbol: '$U', locale: 'es-UY', decimals: 2 },
  { code: 'VES', country: 'Venezuela', name: 'Bolívar Digital', symbol: 'Bs.', locale: 'es-VE', decimals: 2 },
];

let activeCurrencyCode = 'CLP';

export function getCurrencyOption(code?: string): LatamCurrencyOption {
  const normalized = (code || '').toUpperCase().trim();
  return (
    LATAM_CURRENCIES.find((c) => c.code === normalized) ||
    LATAM_CURRENCIES.find((c) => c.code === 'CLP')!
  );
}

export function setActiveCurrencyCode(code?: string): void {
  activeCurrencyCode = getCurrencyOption(code || 'CLP').code;
}

export function getActiveCurrencyCode(): string {
  return activeCurrencyCode;
}

export function formatCurrency(amount: number, currencyCodeOverride?: string): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const opt = getCurrencyOption(currencyCodeOverride || activeCurrencyCode);
  const maxFrac = opt.decimals;
  const rounded = maxFrac === 0 ? Math.round(safeAmount) : Math.round(safeAmount * 100) / 100;
  const minFrac = maxFrac === 0 || Number.isInteger(rounded) ? 0 : 2;
  try {
    return new Intl.NumberFormat(opt.locale, {
      style: 'currency',
      currency: opt.code,
      minimumFractionDigits: minFrac,
      maximumFractionDigits: maxFrac,
    }).format(rounded);
  } catch {
    const formattedNum = new Intl.NumberFormat('es-ES', {
      minimumFractionDigits: minFrac,
      maximumFractionDigits: maxFrac,
    }).format(rounded);
    return `${opt.symbol} ${formattedNum}`;
  }
}

export function formatMembershipPrice(amount: number, currencyCode = 'USD'): string {
  const opt = getCurrencyOption(currencyCode);
  const formatted = formatCurrency(amount, opt.code);
  return `${formatted} ${opt.code}`;
}

export function formatFolio(folio: number): string {
  return `#${String(folio).padStart(4, '0')}`;
}

export type SubscriptionTierStatus = 'trial' | 'active' | 'expired' | 'lifetime';

export interface SubscriptionConfig {
  id?: string;
  ownerId: string;
  status: SubscriptionTierStatus;
  planName: string;
  priceUsd: number;
  currencyCode?: string;
  trialStartsAtMs: number;
  trialEndsAtMs: number;
  activeUntilMs: number;
  stripePaymentLink?: string;
  lastPaymentDate?: string;
  updatedAt?: Timestamp;
}

export interface GlobalMembershipConfig {
  membershipPrice: number;
  membershipCurrency: string;
  membershipPlanName: string;
  stripePaymentLink: string;
}

export const SUBSCRIPTION_PLAN = {
  priceUsd: 8,
  trialDays: 2,
  trialHours: 48,
  currency: 'USD',
  name: 'Plan Pro Mensual',
};

export function computeCalendarDaysRemaining(endsAtMs: number, nowMs = Date.now()): number {
  if (!Number.isFinite(endsAtMs) || endsAtMs <= nowMs) return 0;
  const nowDate = new Date(nowMs);
  const endDate = new Date(endsAtMs);
  const startOfToday = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  const startOfEndDay = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate()
  ).getTime();
  return Math.max(0, Math.round((startOfEndDay - startOfToday) / (1000 * 3600 * 24)));
}

export function computeTrialHoursRemaining(endsAtMs: number, nowMs = Date.now()): number {
  const remainingMs = Math.max(0, (Number(endsAtMs) || 0) - nowMs);
  if (remainingMs <= 0) return 0;
  return Math.max(1, Math.floor(remainingMs / (1000 * 3600)));
}

