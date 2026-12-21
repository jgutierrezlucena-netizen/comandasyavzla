import {
  CashSession,
  DeliveryOrder,
  RestaurantConfig,
  formatCurrency,
  formatFolio,
  formatOrderChannel,
} from '../types';
import { ShiftMetrics } from '../services/restaurantService';

export const QZ_TRAY_SCRIPT_URL = 'https://cdn.jsdelivr.net/npm/qz-tray@2.2.4/qz-tray.js';
export const QZ_DEFAULT_PRINTER_NAME = 'POS-80(copy of 1)';
export const QZ_COLUMNS_80MM = 48;

export interface QzTraySettings {
  enabled: boolean;
  printerName: string;
}

export const DEFAULT_QZ_TRAY_SETTINGS: QzTraySettings = {
  enabled: false,
  printerName: QZ_DEFAULT_PRINTER_NAME,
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
