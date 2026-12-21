import {
  CashSession,
  DeliveryOrder,
  PaperWidth,
  RestaurantConfig,
  formatCurrency,
  formatFolio,
  formatOrderChannel,
} from '../types';
import { ShiftMetrics } from '../services/restaurantService';
import {
  DEFAULT_PRINT_TONE,
  PRINT_FONT_OPTIONS,
  PRINT_TONE_OPTIONS,
  PrintToneLevel,
  PrintToneSettings,
  getTicketToneClasses,
} from './printToneSettings';
import { getRestaurantInitials } from './logoImage';

export const QZ_TRAY_SCRIPT_URL = 'https://cdn.jsdelivr.net/npm/qz-tray@2.2.4/qz-tray.js';
export const QZ_DEFAULT_PRINTER_NAME = 'POS-80(copy of 1)';
export const QZ_COLUMNS_80MM = 48;

export interface QzTraySettings {
  enabled: boolean;
  printerName: string;
  visualMode: boolean;
}

export const DEFAULT_QZ_TRAY_SETTINGS: QzTraySettings = {
  enabled: false,
  printerName: QZ_DEFAULT_PRINTER_NAME,
  visualMode: true,
};

const QZ_STORAGE_KEY = 'comandaya_qz_tray_settings_v1';
const QZ_EVENT_NAME = 'comandaya:qz-tray-updated';
let activeQzUserScope: string | null = null;

function getScopedQzStorageKey(): string {
  return activeQzUserScope ? `${QZ_STORAGE_KEY}_${activeQzUserScope}` : QZ_STORAGE_KEY;
}

export function setQzTrayUserScope(uid: string | null): void {
  activeQzUserScope = uid ? uid.trim() : null;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<QzTraySettings>(QZ_EVENT_NAME, { detail: loadQzTraySettings() })
    );
  }
}

export function loadQzTraySettings(): QzTraySettings {
  if (typeof window === 'undefined') return DEFAULT_QZ_TRAY_SETTINGS;
  try {
    const raw = window.localStorage.getItem(getScopedQzStorageKey());
    if (!raw) return DEFAULT_QZ_TRAY_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<QzTraySettings>;
    return {
      enabled: Boolean(parsed.enabled),
      printerName:
        typeof parsed.printerName === 'string' && parsed.printerName.trim().length > 0
          ? parsed.printerName.trim()
          : QZ_DEFAULT_PRINTER_NAME,
      visualMode:
        parsed.visualMode === undefined ? DEFAULT_QZ_TRAY_SETTINGS.visualMode : Boolean(parsed.visualMode),
    };
  } catch {
    return DEFAULT_QZ_TRAY_SETTINGS;
  }
}

export function saveQzTraySettings(next: QzTraySettings): void {
  if (typeof window === 'undefined') return;
  const normalized: QzTraySettings = {
    enabled: Boolean(next.enabled),
    printerName: next.printerName.trim() || QZ_DEFAULT_PRINTER_NAME,
    visualMode: Boolean(next.visualMode),
  };
  try {
    window.localStorage.setItem(getScopedQzStorageKey(), JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent<QzTraySettings>(QZ_EVENT_NAME, { detail: normalized }));
  } catch {
    // ignorar si el almacenamiento está restringido
  }
}

export function subscribeQzTraySettings(cb: (settings: QzTraySettings) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (ev: Event) => {
    const custom = ev as CustomEvent<QzTraySettings>;
    if (custom.detail) cb(custom.detail);
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === getScopedQzStorageKey()) {
      cb(loadQzTraySettings());
    }
  };
  window.addEventListener(QZ_EVENT_NAME, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(QZ_EVENT_NAME, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

interface QzApi {
  websocket: {
    isActive: () => boolean;
    connect: (options?: { retries?: number; delay?: number }) => Promise<void>;
    disconnect?: () => Promise<void>;
  };
  printers: {
    find: (query?: string) => Promise<string | string[]>;
    getDefault: () => Promise<string>;
  };
  configs: {
    create: (
      printer: string,
      options?: {
        encoding?: string;
        copies?: number;
        jobName?: string;
      }
    ) => unknown;
  };
  print: (config: unknown, data: unknown[]) => Promise<void>;
}

declare global {
  interface Window {
    qz?: QzApi;
  }
}

async function ensureQzTrayLoaded(): Promise<QzApi> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('QZ Tray solo funciona en el navegador o aplicación de escritorio.');
  }
  if (window.qz) return window.qz;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-qz-tray="true"], script[src*="qz-tray"]'
    );

    if (existing) {
      let elapsed = 0;
      const timer = window.setInterval(() => {
        if (window.qz) {
          window.clearInterval(timer);
          resolve();
          return;
        }
        elapsed += 100;
        if (elapsed >= 5000) {
          window.clearInterval(timer);
          reject(new Error('No se pudo inicializar la librería QZ Tray.'));
        }
      }, 100);
      return;
    }

    const script = document.createElement('script');
    script.src = QZ_TRAY_SCRIPT_URL;
    script.async = true;
    script.dataset.qzTray = 'true';
    const timeout = window.setTimeout(() => {
      reject(new Error('Tiempo agotado cargando el script de QZ Tray.'));
    }, 6000);
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.qz) {
        resolve();
      } else {
        reject(new Error('QZ Tray se cargó pero no está disponible en la ventana.'));
      }
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error('No se pudo cargar qz-tray.js desde el CDN.'));
    };
    document.head.appendChild(script);
  });

  if (!window.qz) {
    throw new Error('QZ Tray no está disponible.');
  }
  return window.qz;
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, ms);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

function formatQzError(err: unknown, configuredName?: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (
    lower.includes('websocket') ||
    lower.includes('unable to connect') ||
    lower.includes('connection') ||
    lower.includes('tiempo agotado conectando') ||
    lower.includes('failed to connect')
  ) {
    return 'No se pudo conectar con QZ Tray. Verifica que el programa QZ Tray esté abierto en Windows.';
  }
  if (lower.includes('rejected') || lower.includes('denied') || lower.includes('certificate')) {
    return 'QZ Tray rechazó el permiso de impresión. Acepta la solicitud en la ventana de QZ Tray.';
  }
  if (lower.includes('could not find') || lower.includes('not found') || lower.includes('no se encontró')) {
    return configuredName
      ? `No se encontró la impresora "${configuredName}" ni una impresora predeterminada en QZ Tray.`
      : 'No se encontró ninguna impresora disponible en QZ Tray.';
  }
  return raw || 'No se pudo imprimir con QZ Tray.';
}

async function connectAndResolvePrinter(
  printerName: string
): Promise<{ qz: QzApi; resolvedPrinter: string }> {
  const qz = await ensureQzTrayLoaded();

  if (!qz.websocket.isActive()) {
    await withTimeout(
      qz.websocket.connect({ retries: 1, delay: 1 }),
      5000,
      'Tiempo agotado conectando con QZ Tray.'
    );
  }

  const target = printerName.trim();
  let resolvedPrinter = '';

  if (target) {
    try {
      const found = await withTimeout(
        qz.printers.find(target),
        3500,
        'Tiempo agotado buscando la impresora en QZ Tray.'
      );
      if (Array.isArray(found)) {
        resolvedPrinter = found[0] || '';
      } else if (typeof found === 'string') {
        resolvedPrinter = found;
      }
    } catch {
      resolvedPrinter = '';
    }
  }

  if (!resolvedPrinter) {
    try {
      const fallbackDefault = await withTimeout(
        qz.printers.getDefault(),
        3500,
        'Tiempo agotado consultando la impresora predeterminada en QZ Tray.'
      );
      if (typeof fallbackDefault === 'string') {
        resolvedPrinter = fallbackDefault.trim();
      }
    } catch {
      resolvedPrinter = '';
    }
  }

  if (!resolvedPrinter) {
    throw new Error(
      target
        ? `No se encontró la impresora "${target}" ni una predeterminada en QZ Tray.`
        : 'No se encontró ninguna impresora predeterminada en QZ Tray.'
    );
  }

  return { qz, resolvedPrinter };
}

/**
 * Normaliza texto a caracteres seguros para codificación ISO-8859-1 en impresoras térmicas.
 */
function toIso88591Safe(text: string): string {
  return text
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '*')
    .replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, (ch) => {
      const stripped = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return /^[\x20-\x7E\xA0-\xFF]+$/.test(stripped) ? stripped : ' ';
    });
}

class PlainText48Builder {
  private lines: string[] = [];
  private readonly cols = QZ_COLUMNS_80MM;

  line(text = ''): this {
    this.lines.push(toIso88591Safe(text));
    return this;
  }

  center(text: string): this {
    const clean = toIso88591Safe(text).trim();
    if (!clean) return this.line('');
    if (clean.length >= this.cols) {
      return this.wrapped(clean);
    }
    const leftPad = Math.floor((this.cols - clean.length) / 2);
    return this.line(`${' '.repeat(leftPad)}${clean}`);
  }

  hr(char = '-'): this {
    return this.line(char.repeat(this.cols));
  }

  twoCol(left: string, right: string): this {
    const cleanLeft = toIso88591Safe(left).trim();
    const cleanRight = toIso88591Safe(right).trim();
    if (cleanLeft.length + cleanRight.length + 1 <= this.cols) {
      const spaces = this.cols - cleanLeft.length - cleanRight.length;
      return this.line(`${cleanLeft}${' '.repeat(spaces)}${cleanRight}`);
    }
    const maxLeft = Math.max(8, this.cols - cleanRight.length - 1);
    const truncatedLeft = cleanLeft.slice(0, maxLeft);
    const spaces = Math.max(1, this.cols - truncatedLeft.length - cleanRight.length);
    return this.line(`${truncatedLeft}${' '.repeat(spaces)}${cleanRight}`);
  }

  wrapped(text: string, indent = ''): this {
    const words = toIso88591Safe(text).trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return this;
    let current = indent;
    for (const word of words) {
      if (current === indent) {
        current += word;
      } else if (current.length + 1 + word.length <= this.cols) {
        current += ` ${word}`;
      } else {
        this.line(current);
        current = indent + word;
      }
    }
    if (current.length > 0) this.line(current);
    return this;
  }

  buildTicketString(autoCut = true): string {
    const initCmd = '\x1B\x40';
    const body = `${this.lines.join('\n')}\n\n\n\n`;
    const cutCmd = autoCut ? '\x1D\x56\x00' : '';
    return `${initCmd}${body}${cutCmd}`;
  }
}

export async function printRawTicketWithQzTray(params: {
  printerName: string;
  rawPayload: string;
  copies?: number;
  jobName?: string;
}): Promise<{ printerUsed: string }> {
  const { printerName, rawPayload, copies = 1, jobName = 'ComandaYa POS' } = params;
  try {
    const { qz, resolvedPrinter } = await connectAndResolvePrinter(printerName);
    const config = qz.configs.create(resolvedPrinter, {
      encoding: 'ISO-8859-1',
      copies: Math.max(1, Math.min(5, copies)),
      jobName,
    });
    await withTimeout(
      qz.print(config, [rawPayload]),
      6000,
      'Tiempo agotado enviando el ticket a QZ Tray.'
    );
    return { printerUsed: resolvedPrinter };
  } catch (err) {
    throw new Error(formatQzError(err, printerName));
  }
}

export function buildOrderQzTicketText(params: {
  order: DeliveryOrder;
  restaurant: RestaurantConfig;
  mode: 'completa' | 'cocina' | 'reparto';
  autoCut?: boolean;
}): string {
  const { order, restaurant, mode, autoCut = true } = params;
  const created = order.createdAt ? order.createdAt.toDate() : new Date();
  const dateStr = created.toLocaleDateString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeStr = created.toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const isPickup = order.channel === 'Retiro en Local';
  const folioStr = formatFolio(order.folio);
  const includeDeliveryAndPrices = mode === 'reparto' || mode === 'completa';

  const t = new PlainText48Builder();
  t.center(restaurant.name);
  if (restaurant.phone) {
    t.center(`Tel: ${restaurant.phone}`);
  }
  t.center(
    mode === 'cocina'
      ? `COMANDA DE COCINA ${folioStr}`
      : `${isPickup ? 'RETIRO' : 'DELIVERY'} ${folioStr}`
  );
  t.twoCol(`Fecha: ${dateStr}`, `Hora: ${timeStr}`);
  t.hr('=');
  t.twoCol('Modalidad:', formatOrderChannel(order.channel));
  t.twoCol('Cliente:', order.customerName);
  t.twoCol('Pago:', order.paymentMethod);

  if (includeDeliveryAndPrices) {
    if (order.customerPhone) {
      t.twoCol('Teléfono:', order.customerPhone);
    }
    if (!isPickup) {
      if (order.deliveryAddress) {
        t.line('Dirección:').wrapped(order.deliveryAddress);
      }
      if (order.deliveryReference) {
        t.wrapped(`Ref: ${order.deliveryReference}`);
      }
      if (order.zoneName && order.zoneName !== 'Domicilio') {
        t.twoCol('Zona:', order.zoneName);
      }
      t.twoCol('Repartidor:', order.driverName || 'Por asignar');
    }
  }

  t.hr('=');
  t.line(
    includeDeliveryAndPrices
      ? 'CANTIDAD                                 IMPORTE'
      : 'CANTIDAD'
  );
  t.hr('-');

  for (const item of order.items) {
    const title = `${item.quantity}x ${item.name}`;
    if (includeDeliveryAndPrices) {
      t.twoCol(title, formatCurrency(item.subtotal));
    } else {
      t.wrapped(title);
    }
    if (item.notes) {
      t.wrapped(`* ${item.notes}`, '  ');
    }
  }

  if (order.kitchenNotes) {
    t.hr('-');
    t.line('INDICACIONES DE COCINA:');
    t.wrapped(order.kitchenNotes);
  }

  t.hr('=');
  if (includeDeliveryAndPrices) {
    if (order.deliveryFee > 0) {
      t.twoCol('Subtotal:', formatCurrency(order.subtotal));
      t.twoCol('Costo de envío:', formatCurrency(order.deliveryFee));
    }
    t.twoCol('TOTAL:', formatCurrency(order.total));
  } else {
    t.center(isPickup ? 'RETIRO EN LOCAL' : 'DELIVERY');
  }

  return t.buildTicketString(autoCut);
}

export function buildArqueoQzTicketText(params: {
  session: CashSession;
  metrics: ShiftMetrics;
  restaurant: RestaurantConfig;
  autoCut?: boolean;
}): string {
  const { session, metrics, restaurant, autoCut = true } = params;
  const isClosed = session.status === 'closed';
  const turnoStr = `#${String(session.sessionNumber).padStart(3, '0')}`;

  const t = new PlainText48Builder();
  t.center(restaurant.name);
  t.center(isClosed ? 'CIERRE DE CAJA (CORTE Z)' : 'ARQUEO PARCIAL (CORTE X)');
  t.center(`Turno ${turnoStr}`);
  t.hr('=');

  t.twoCol('Cajero:', session.cashierName);
  t.twoCol('Comandas válidas:', String(metrics.ordersCount));
  t.twoCol('Venta platillos:', formatCurrency(metrics.foodSales));
  t.twoCol('Monto de envíos:', formatCurrency(metrics.deliveryFeesTotal));
  t.twoCol(
    'Canceladas:',
    `${metrics.cancelledCount} (${formatCurrency(metrics.cancelledTotal)})`
  );
  t.twoCol('VENTA TOTAL:', formatCurrency(metrics.totalSales));
  t.hr('-');

  t.line('RESUMEN POR FORMA DE PAGO');
  t.twoCol('Efectivo:', formatCurrency(metrics.cashSales));
  t.twoCol('Tarjeta al recibir:', formatCurrency(metrics.cardSales));
  t.twoCol('Transferencia:', formatCurrency(metrics.transferSales));
  t.twoCol('Pagado en App:', formatCurrency(metrics.appSales));
  t.hr('-');

  t.line(`CONTEO DELIVERY (${metrics.deliveryOrdersCount})`);
  if (metrics.deliveryOrders && metrics.deliveryOrders.length > 0) {
    for (const d of metrics.deliveryOrders) {
      const folioStr = formatFolio(d.folio);
      const nameStr = d.status === 'cancelled' ? `${d.customerName} (Canc)` : d.customerName;
      t.twoCol(`${folioStr} ${nameStr}`, formatCurrency(d.deliveryFee));
    }
  } else {
    t.line('Sin pedidos delivery');
  }
  t.twoCol('TOTAL ENVÍOS:', formatCurrency(metrics.deliveryOrdersTotal));
  t.hr('=');

  t.line('CUADRE DE CAJA');
  t.twoCol('Fondo inicial:', formatCurrency(session.openingAmount));
  t.twoCol('+ Ventas efectivo:', formatCurrency(metrics.cashSales));
  t.twoCol('+ Ingresos caja:', formatCurrency(session.extraCashIn));
  t.twoCol('- Retiros/gastos:', formatCurrency(session.extraCashOut));
  t.twoCol('EFECTIVO ESPERADO:', formatCurrency(metrics.expectedCash));

  if (isClosed) {
    t.twoCol('EFECTIVO CONTADO:', formatCurrency(session.countedCash));
    t.twoCol('DIFERENCIA:', formatCurrency(session.difference));
  }

  return t.buildTicketString(autoCut);
}

export function buildTestQzTicketText(restaurantName: string, printerName: string): string {
  const t = new PlainText48Builder();
  t.center(restaurantName || 'ComandaYa POS');
  t.center('PRUEBA DIRECTA QZ TRAY');
  t.hr('=');
  t.twoCol('Impresora:', printerName || QZ_DEFAULT_PRINTER_NAME);
  t.twoCol('Formato:', 'ISO-8859-1 · 48 columnas');
  t.twoCol('Corte ESC/POS:', 'Activado (\\x1D\\x56\\x00)');
  t.hr('-');
  t.twoCol('2x Tacos al Pastor', '$150.00');
  t.twoCol('1x Agua Horchata 500ml', '$40.00');
  t.hr('=');
  t.twoCol('TOTAL:', '$190.00');
  t.hr('-');
  t.center('Impresión directa QZ Tray correcta');
  return t.buildTicketString(true);
}

const HEX_TABLE: string[] = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).toUpperCase().padStart(2, '0')
);

function byteToHex(b: number): string {
  return HEX_TABLE[b & 0xff];
}

function getToneLuminanceThreshold(toneLevel: PrintToneLevel): number {
  switch (toneLevel) {
    case 'normal':
      return 168;
    case 'oscuro':
      return 196;
    case 'ultra':
      return 216;
    case 'maximo':
      return 232;
    default:
      return 196;
  }
}

function collectActiveStylesheetCss(): string {
  if (typeof document === 'undefined') return '';
  let rulesCss = '';
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      for (const rule of Array.from(rules)) {
        const text = rule.cssText;
        if (text && !text.startsWith('@media print')) {
          rulesCss += `${text}\n`;
        }
      }
    } catch {
      // ignorar hojas externas restringidas por CORS
    }
  }
  return rulesCss;
}

const THERMAL_TICKET_FALLBACK_CSS = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #000000; }
  .ticket-styled, .ticket-styled * {
    color: #000000 !important;
    border-color: #000000 !important;
    font-variant-numeric: tabular-nums;
    -webkit-font-smoothing: none;
    text-rendering: geometricPrecision;
    paint-order: stroke fill;
  }
  .ticket-font-sans, .ticket-font-sans * { font-family: Arial, Tahoma, Verdana, sans-serif; }
  .ticket-font-black, .ticket-font-black * { font-family: "Arial Black", "Segoe UI Black", Impact, Arial, sans-serif; }
  .ticket-font-mono, .ticket-font-mono * { font-family: Consolas, "Lucida Console", "Courier New", monospace; }
  .ticket-tone-normal, .ticket-tone-normal * { font-weight: 700; -webkit-text-stroke: 0px transparent; }
  .ticket-tone-oscuro, .ticket-tone-oscuro * { font-weight: 800; -webkit-text-stroke: 0.38px #000000; }
  .ticket-tone-ultra, .ticket-tone-ultra * { font-weight: 900; -webkit-text-stroke: 0.68px #000000; }
  .ticket-tone-maximo, .ticket-tone-maximo * { font-weight: 900; -webkit-text-stroke: 0.98px #000000; }
  .ticket-space-normal { letter-spacing: 0.015em; }
  .ticket-space-amplio { letter-spacing: 0.045em; }
  .ticket-size-13 { font-size: 13px; line-height: 1.32; }
  .ticket-size-14 { font-size: 14px; line-height: 1.34; }
  .ticket-size-15 { font-size: 15px; line-height: 1.35; }
  .ticket-size-16 { font-size: 16px; line-height: 1.35; }
  .ticket-size-17 { font-size: 17px; line-height: 1.36; }
  .ticket-size-13 .ticket-detail { font-size: 13px; }
  .ticket-size-14 .ticket-detail { font-size: 14px; }
  .ticket-size-15 .ticket-detail { font-size: 15px; }
  .ticket-size-16 .ticket-detail { font-size: 16px; }
  .ticket-size-17 .ticket-detail { font-size: 17px; }
  .ticket-size-13 .ticket-title { font-size: 15px; }
  .ticket-size-14 .ticket-title { font-size: 16px; }
  .ticket-size-15 .ticket-title { font-size: 17px; }
  .ticket-size-16 .ticket-title { font-size: 18px; }
  .ticket-size-17 .ticket-title { font-size: 19px; }
  .ticket-size-13 .ticket-item { font-size: 15px; }
  .ticket-size-14 .ticket-item { font-size: 16px; }
  .ticket-size-15 .ticket-item { font-size: 17px; }
  .ticket-size-16 .ticket-item { font-size: 18px; }
  .ticket-size-17 .ticket-item { font-size: 19px; }
  .ticket-size-13 .ticket-folio { font-size: 26px; line-height: 1.1; }
  .ticket-size-14 .ticket-folio { font-size: 28px; line-height: 1.1; }
  .ticket-size-15 .ticket-folio { font-size: 30px; line-height: 1.1; }
  .ticket-size-16 .ticket-folio { font-size: 32px; line-height: 1.1; }
  .ticket-size-17 .ticket-folio { font-size: 34px; line-height: 1.1; }
  .ticket-line-normal .ticket-divider { border-bottom: 2px solid #000000; }
  .ticket-line-normal .ticket-top-divider { border-top: 2px solid #000000; }
  .ticket-line-fuerte .ticket-divider { border-bottom: 3px solid #000000; }
  .ticket-line-fuerte .ticket-top-divider { border-top: 3px solid #000000; }
  .ticket-styled .print-copy { box-sizing: border-box; margin-left: 0; margin-right: auto; }
  .ticket-w-auto .print-copy { width: 72mm; max-width: 100%; }
  .print-58mm.ticket-w-auto .print-copy { width: 48mm; max-width: 100%; }
  .ticket-w-46mm .print-copy { width: 46mm; max-width: 100%; }
  .ticket-w-48mm .print-copy { width: 48mm; max-width: 100%; }
  .ticket-w-52mm .print-copy { width: 52mm; max-width: 100%; }
  .ticket-w-64mm .print-copy { width: 64mm; max-width: 100%; }
  .ticket-w-68mm .print-copy { width: 68mm; max-width: 100%; }
  .ticket-w-70mm .print-copy { width: 70mm; max-width: 100%; }
  .ticket-w-72mm .print-copy { width: 72mm; max-width: 100%; }
  .ticket-w-76mm .print-copy { width: 76mm; max-width: 100%; }
  .ticket-w-80mm .print-copy { width: 80mm; max-width: 100%; }
  .ticket-ml-0 .print-copy { padding-left: 0mm !important; }
  .ticket-ml-1 .print-copy { padding-left: 1mm !important; }
  .ticket-ml-2 .print-copy { padding-left: 2mm !important; }
  .ticket-ml-3 .print-copy { padding-left: 3mm !important; }
  .ticket-ml-4 .print-copy { padding-left: 4mm !important; }
  .ticket-ml-5 .print-copy { padding-left: 5mm !important; }
  .ticket-ml-6 .print-copy { padding-left: 6mm !important; }
  .ticket-mr-0 .print-copy { padding-right: 0mm !important; }
  .ticket-mr-1 .print-copy { padding-right: 1mm !important; }
  .ticket-mr-2 .print-copy { padding-right: 2mm !important; }
  .ticket-mr-3 .print-copy { padding-right: 3mm !important; }
  .ticket-mr-4 .print-copy { padding-right: 4mm !important; }
  .ticket-mr-5 .print-copy { padding-right: 5mm !important; }
  .ticket-mr-6 .print-copy { padding-right: 6mm !important; }
  .ticket-scale-75 .print-copy { zoom: 0.75; }
  .ticket-scale-80 .print-copy { zoom: 0.8; }
  .ticket-scale-85 .print-copy { zoom: 0.85; }
  .ticket-scale-90 .print-copy { zoom: 0.9; }
  .ticket-scale-95 .print-copy { zoom: 0.95; }
  .ticket-scale-100 .print-copy { zoom: 1; }
  .ticket-scale-105 .print-copy { zoom: 1.05; }
  .ticket-density-compacta .print-copy { padding-top: 1.5mm !important; padding-bottom: 2.5mm !important; }
  .ticket-density-compacta .ticket-divider { padding-bottom: 4px !important; margin-bottom: 4px !important; }
  .ticket-density-compacta .ticket-detail { line-height: 1.18 !important; }
  .ticket-density-normal .print-copy { padding-top: 2.5mm !important; padding-bottom: 3.5mm !important; }
  .ticket-density-amplia .print-copy { padding-top: 3.5mm !important; padding-bottom: 5mm !important; }
  .ticket-density-amplia .ticket-divider { padding-bottom: 8px !important; margin-bottom: 8px !important; }
`;

function imageElementToMonochromeDataUrl(
  img: HTMLImageElement,
  strongContrast: boolean
): string | null {
  try {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const pixels = imgData.data;
    const contrastFactor = strongContrast ? 3.2 : 2.2;
    const brightnessOffset = strongContrast ? -24 : -10;
    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3] / 255;
      const r = 255 * (1 - a) + pixels[i] * a;
      const g = 255 * (1 - a) + pixels[i + 1] * a;
      const b = 255 * (1 - a) + pixels[i + 2] * a;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      const adj = Math.max(
        0,
        Math.min(255, (gray + brightnessOffset - 128) * contrastFactor + 128)
      );
      const bw = adj < 175 ? 0 : 255;
      pixels[i] = bw;
      pixels[i + 1] = bw;
      pixels[i + 2] = bw;
      pixels[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function loadImageAsMonochromeDataUrl(
  src: string,
  strongContrast: boolean
): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('data:')) {
    return new Promise<string | null>((resolve) => {
      const im = new Image();
      im.onload = () => resolve(imageElementToMonochromeDataUrl(im, strongContrast) || src);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  try {
    const resp = await fetch(src, { mode: 'cors' });
    if (resp.ok) {
      const blob = await resp.blob();
      const readerUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (readerUrl) {
        return await loadImageAsMonochromeDataUrl(readerUrl, strongContrast);
      }
    }
  } catch {
    // intentar con Image crossOrigin como respaldo
  }

  return new Promise<string | null>((resolve) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 1500);
    im.onload = () => {
      window.clearTimeout(timer);
      resolve(imageElementToMonochromeDataUrl(im, strongContrast));
    };
    im.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    im.src = src;
  });
}

async function inlineCloneImages(root: HTMLElement, strongContrast: boolean): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src') || img.src || '';
      if (!src) {
        img.remove();
        return;
      }

      if (img.complete && img.naturalWidth > 0) {
        const direct = imageElementToMonochromeDataUrl(img, strongContrast);
        if (direct) {
          img.setAttribute('src', direct);
          img.removeAttribute('referrerpolicy');
          img.style.filter = 'none';
          return;
        }
      }

      const fetched = await loadImageAsMonochromeDataUrl(src, strongContrast);
      if (fetched) {
        img.setAttribute('src', fetched);
        img.removeAttribute('referrerpolicy');
        img.style.filter = 'none';
      } else {
        img.remove();
      }
    })
  );
}

function encodeCanvasToEscPosHex(params: {
  canvas: HTMLCanvasElement;
  toneLevel: PrintToneLevel;
  autoCut: boolean;
}): string {
  const { canvas, toneLevel, autoCut } = params;
  const width = canvas.width;
  const height = canvas.height;
  const widthBytes = Math.ceil(width / 8);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo obtener el contexto 2D para generar la imagen del ticket.');
  }

  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, 0, width, height);
  } catch {
    throw new Error('El navegador bloqueó la lectura de píxeles al generar el ticket visual.');
  }

  const data = imageData.data;
  const threshold = getToneLuminanceThreshold(toneLevel);

  // Detectar la última fila que realmente contiene tinta negra para evitar papel en blanco extra
  let lastInkRow = -1;
  const rasterRows = new Uint8Array(widthBytes * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * widthBytes;
    const pixelRowBase = y * width * 4;
    let rowHasInk = false;

    for (let xByte = 0; xByte < widthBytes; xByte++) {
      let byteVal = 0;
      const baseX = xByte * 8;
      for (let bit = 0; bit < 8; bit++) {
        const x = baseX + bit;
        if (x < width) {
          const pIdx = pixelRowBase + x * 4;
          const alpha = data[pIdx + 3] / 255;
          const r = 255 * (1 - alpha) + data[pIdx] * alpha;
          const g = 255 * (1 - alpha) + data[pIdx + 1] * alpha;
          const b = 255 * (1 - alpha) + data[pIdx + 2] * alpha;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum < threshold) {
            byteVal |= 1 << (7 - bit);
            rowHasInk = true;
          }
        }
      }
      rasterRows[rowOffset + xByte] = byteVal;
    }

    if (rowHasInk) {
      lastInkRow = y;
    }
  }

  if (lastInkRow < 0) {
    throw new Error('El ticket visual generado resultó vacío.');
  }

  const effectiveHeight = Math.min(height, lastInkRow + 12);
  const parts: string[] = ['1B40']; // ESC @ (Inicializar impresora)

  const stripRows = 128;
  const xL = byteToHex(widthBytes & 0xff);
  const xH = byteToHex((widthBytes >> 8) & 0xff);

  for (let startY = 0; startY < effectiveHeight; startY += stripRows) {
    const chunkHeight = Math.min(stripRows, effectiveHeight - startY);
    const yL = byteToHex(chunkHeight & 0xff);
    const yH = byteToHex((chunkHeight >> 8) & 0xff);
    parts.push(`1D763000${xL}${xH}${yL}${yH}`);

    const startByte = startY * widthBytes;
    const endByte = (startY + chunkHeight) * widthBytes;
    let chunkHex = '';
    for (let i = startByte; i < endByte; i++) {
      chunkHex += HEX_TABLE[rasterRows[i]];
    }
    parts.push(chunkHex);
  }

  parts.push('1B6404'); // ESC d 4 (Avance de papel antes del corte)
  if (autoCut) {
    parts.push('1D5600'); // GS V 0 (Corte total automático)
  }

  return parts.join('');
}

/**
 * Convierte el nodo HTML/CSS de la vista previa del ticket a una imagen en blanco y negro
 * de alto contraste (576px para 80 mm / 384px para 58 mm) codificada en ESC/POS GS v 0 hex.
 */
export async function renderTicketElementToEscPosHex(params: {
  element: HTMLElement;
  paperWidth: PaperWidth;
  tone: PrintToneSettings;
  autoCut?: boolean;
}): Promise<string> {
  const { element, paperWidth, tone, autoCut = true } = params;
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error('La renderización visual requiere un entorno de navegador.');
  }

  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.hidden').forEach((el) => el.remove());

  clone.classList.remove('border', 'border-black/40', 'rounded-lg', 'overflow-hidden', 'mx-auto', 'max-w-full');
  clone.style.margin = '0';
  clone.style.background = '#ffffff';
  clone.style.color = '#000000';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.boxShadow = 'none';
  clone.style.overflow = 'visible';
  clone.style.width = paperWidth;
  clone.style.maxWidth = paperWidth;

  clone.querySelectorAll('.print-copy').forEach((copyEl) => {
    copyEl.classList.remove('border-r', 'border-dashed', 'border-orange-300', 'print-cut-feed');
  });

  await inlineCloneImages(clone, tone.lineStrength === 'fuerte');

  const offscreenHost = document.createElement('div');
  offscreenHost.style.position = 'fixed';
  offscreenHost.style.left = '-12000px';
  offscreenHost.style.top = '0';
  offscreenHost.style.width = paperWidth;
  offscreenHost.style.background = '#ffffff';
  offscreenHost.style.pointerEvents = 'none';
  offscreenHost.style.opacity = '1';
  offscreenHost.style.zIndex = '-1';
  offscreenHost.appendChild(clone);
  document.body.appendChild(offscreenHost);

  let baseWidthPx = paperWidth === '58mm' ? 220 : 303;
  let baseHeightPx = 300;
  try {
    const rect = clone.getBoundingClientRect();
    baseWidthPx = Math.max(180, Math.ceil(rect.width || offscreenHost.getBoundingClientRect().width));
    baseHeightPx = Math.max(60, Math.ceil(rect.height + 6));
  } finally {
    offscreenHost.remove();
  }

  const targetWidthDots = paperWidth === '58mm' ? 384 : 576;
  const scaleRatio = targetWidthDots / baseWidthPx;
  const targetHeightDots = Math.max(32, Math.ceil(baseHeightPx * scaleRatio));

  const wrapperDiv = document.createElement('div');
  wrapperDiv.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  wrapperDiv.style.margin = '0';
  wrapperDiv.style.padding = '0';
  wrapperDiv.style.width = `${baseWidthPx}px`;
  wrapperDiv.style.background = '#ffffff';
  wrapperDiv.style.color = '#000000';

  const styleEl = document.createElement('style');
  styleEl.textContent = `${collectActiveStylesheetCss()}\n${THERMAL_TICKET_FALLBACK_CSS}`;
  wrapperDiv.appendChild(styleEl);
  wrapperDiv.appendChild(clone);

  const serializer = new XMLSerializer();
  const serializedBody = serializer.serializeToString(wrapperDiv);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${targetWidthDots}" height="${targetHeightDots}" viewBox="0 0 ${baseWidthPx} ${baseHeightPx}"><rect x="0" y="0" width="${baseWidthPx}" height="${baseHeightPx}" fill="#ffffff"/><foreignObject x="0" y="0" width="${baseWidthPx}" height="${baseHeightPx}">${serializedBody}</foreignObject></svg>`;
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidthDots;
  canvas.height = targetHeightDots;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de impresión.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidthDots, targetHeightDots);
  ctx.imageSmoothingEnabled = false;

  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    const timer = window.setTimeout(() => {
      reject(new Error('Tiempo agotado al rasterizar el ticket visual.'));
    }, 5000);
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
        ctx.drawImage(img, 0, 0, targetWidthDots, targetHeightDots);
        window.clearTimeout(timer);
        resolve();
      } catch (err) {
        window.clearTimeout(timer);
        reject(err);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('No se pudo convertir la vista previa HTML del ticket a imagen.'));
    };
    img.src = svgDataUrl;
  });

  return encodeCanvasToEscPosHex({
    canvas,
    toneLevel: tone.toneLevel,
    autoCut,
  });
}

export async function printVisualTicketWithQzTray(params: {
  printerName: string;
  hexPayload: string;
  copies?: number;
  jobName?: string;
}): Promise<{ printerUsed: string }> {
  const { printerName, hexPayload, copies = 1, jobName = 'ComandaYa POS' } = params;
  try {
    const { qz, resolvedPrinter } = await connectAndResolvePrinter(printerName);
    const config = qz.configs.create(resolvedPrinter, {
      copies: Math.max(1, Math.min(5, copies)),
      jobName,
    });
    await withTimeout(
      qz.print(config, [
        {
          type: 'raw',
          format: 'command',
          flavor: 'hex',
          data: hexPayload,
        },
      ]),
      12000,
      'Tiempo agotado enviando el ticket visual a QZ Tray.'
    );
    return { printerUsed: resolvedPrinter };
  } catch (err) {
    throw new Error(formatQzError(err, printerName));
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function renderTestQzVisualHex(params: {
  restaurantName: string;
  logoUrl?: string;
  printerName: string;
  paperWidth?: PaperWidth;
  tone?: PrintToneSettings;
  autoCut?: boolean;
}): Promise<string> {
  const {
    restaurantName,
    logoUrl,
    printerName,
    paperWidth = '80mm',
    tone = DEFAULT_PRINT_TONE,
    autoCut = true,
  } = params;

  const toneLabel =
    PRINT_TONE_OPTIONS.find((opt) => opt.id === tone.toneLevel)?.label || tone.toneLevel;
  const fontLabel =
    PRINT_FONT_OPTIONS.find((opt) => opt.id === tone.fontStyle)?.label || tone.fontStyle;
  const widthDots = paperWidth === '58mm' ? 384 : 576;

  const container = document.createElement('div');
  container.className = `${getTicketToneClasses(tone)} ${
    paperWidth === '58mm' ? 'print-58mm' : ''
  }`;
  container.style.width = paperWidth;
  container.style.background = '#ffffff';
  container.style.color = '#000000';

  const initials = escapeHtml(getRestaurantInitials(restaurantName || 'ComandaYa POS'));
  const logoMarkup = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" style="max-height:48px;max-width:140px;margin:0 auto 4px;display:block;object-fit:contain;" />`
    : `<div class="inline-flex items-center justify-center w-10 h-10 mx-auto mb-1 border-2 border-black rounded-lg ticket-title tracking-wider text-black">${initials}</div>`;

  container.innerHTML = `
    <div class="print-copy ${paperWidth === '58mm' ? 'p-2.5' : 'p-3'}">
      <div class="text-center ticket-divider pb-1.5 mb-1.5">
        ${logoMarkup}
        <div class="ticket-title leading-tight tracking-tight text-black">${escapeHtml(
          restaurantName || 'ComandaYa POS'
        )}</div>
        <div class="mt-1 ticket-title leading-tight tracking-wide text-black">PRUEBA VISUAL QZ TRAY</div>
        <div class="mt-1.5 pt-1 ticket-top-divider flex items-center justify-between ticket-detail text-black tabular-nums">
          <span>Ancho: ${paperWidth} (${widthDots}px)</span>
          <span>Escala: ${tone.scalePercent}%</span>
        </div>
      </div>
      <div class="ticket-divider pb-1.5 mb-1.5 space-y-0.5 ticket-detail leading-snug text-black">
        <div class="flex justify-between gap-2">
          <span>Impresora:</span>
          <span class="text-right">${escapeHtml(printerName || QZ_DEFAULT_PRINTER_NAME)}</span>
        </div>
        <div class="flex justify-between gap-2">
          <span>Tono tinta:</span>
          <span class="text-right">${escapeHtml(toneLabel)}</span>
        </div>
        <div class="flex justify-between gap-2">
          <span>Letra / Tamaño:</span>
          <span class="text-right">${escapeHtml(fontLabel)} · ${tone.baseSize}px</span>
        </div>
        <div class="flex justify-between gap-2">
          <span>Márgenes / Ancho:</span>
          <span class="text-right">${tone.marginLeftMm}/${tone.marginRightMm}mm · ${escapeHtml(
            tone.paperContentWidth
          )}</span>
        </div>
      </div>
      <div class="ticket-divider pb-1.5 mb-1.5 space-y-1 text-black">
        <div class="flex justify-between ticket-detail">
          <span>CANTIDAD</span>
          <span>IMPORTE</span>
        </div>
        <div class="flex justify-between gap-2 items-start">
          <span class="leading-tight ticket-item">2x Tacos al Pastor</span>
          <span class="tabular-nums shrink-0 ticket-item leading-tight">$150.00</span>
        </div>
        <div class="pl-3 ticket-detail leading-tight text-black">* Con piña y salsa verde</div>
        <div class="flex justify-between gap-2 items-start">
          <span class="leading-tight ticket-item">1x Agua Horchata 500ml</span>
          <span class="tabular-nums shrink-0 ticket-item leading-tight">$40.00</span>
        </div>
      </div>
      <div class="flex justify-between ticket-title pt-1 text-black">
        <span>TOTAL:</span>
        <span class="tabular-nums">$190.00</span>
      </div>
    </div>
  `;

  document.body.appendChild(container);
  try {
    return await renderTicketElementToEscPosHex({
      element: container,
      paperWidth,
      tone,
      autoCut,
    });
  } finally {
    container.remove();
  }
}

