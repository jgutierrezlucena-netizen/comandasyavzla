import {
  CashSession,
  DeliveryOrder,
  PaperWidth,
  PrinterConfig,
  RestaurantConfig,
  formatCurrency,
  formatFolio,
  formatOrderChannel,
} from '../types';
import { ShiftMetrics } from '../services/restaurantService';
import {
  DEFAULT_PRINT_TONE,
  PrintToneSettings,
  getTicketToneClasses,
} from './printToneSettings';

interface SerialPortLike {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

interface SerialNavigator {
  serial?: {
    getPorts: () => Promise<SerialPortLike[]>;
    requestPort: () => Promise<SerialPortLike>;
  };
}

interface UsbEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
}

interface UsbAlternateLike {
  endpoints: UsbEndpointLike[];
}

interface UsbInterfaceLike {
  interfaceNumber: number;
  alternate: UsbAlternateLike;
  alternates?: Array<UsbAlternateLike & { alternateSetting: number; interfaceClass?: number }>;
}

interface UsbConfigurationLike {
  configurationValue: number;
  interfaces: UsbInterfaceLike[];
}

interface UsbDeviceLike {
  opened: boolean;
  productName?: string;
  manufacturerName?: string;
  configuration: UsbConfigurationLike | null;
  configurations: UsbConfigurationLike[];
  open: () => Promise<void>;
  close: () => Promise<void>;
  selectConfiguration: (configurationValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  selectAlternateInterface?: (interfaceNumber: number, alternateSetting: number) => Promise<void>;
  releaseInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<unknown>;
  forget?: () => Promise<void>;
}

type UsbFilter = { classCode?: number; vendorId?: number };

interface UsbNavigator {
  usb?: {
    getDevices: () => Promise<UsbDeviceLike[]>;
    requestDevice: (options: { filters: UsbFilter[] }) => Promise<UsbDeviceLike>;
  };
}

const THERMAL_USB_FILTERS: UsbFilter[] = [
  { classCode: 7 }, // USB Printer Class (estándar)
  { vendorId: 0x04b8 }, // Epson
  { vendorId: 0x0519 }, // Star Micronics
  { vendorId: 0x1504 }, // Bixolon
  { vendorId: 0x1d90 }, // Citizen
  { vendorId: 0x0dd4 }, // Custom Engineering
  { vendorId: 0x0483 }, // STMicro / Xprinter / POS-80
  { vendorId: 0x0416 }, // Winbond / Xprinter
  { vendorId: 0x0fe6 }, // Kontron / POS-58
  { vendorId: 0x1fc9 }, // NXP / POS-80 genérica
  { vendorId: 0x0493 }, // POS-80 / Gprinter
  { vendorId: 0x0525 }, // Netchip / POS térmica
  { vendorId: 0x28e9 }, // GD32 / POS-80
  { vendorId: 0x2730 }, // Citizen / POS
  { vendorId: 0x1cb0 }, // POS térmica
  { vendorId: 0x8866 }, // POS-80
  { vendorId: 0x154f }, // SNBC / POS
  { vendorId: 0x20d1 }, // SimTech
  { vendorId: 0x6868 }, // Rongta / POS
  { vendorId: 0x1a86 }, // QinHeng CH340
  { vendorId: 0x10c4 }, // Silicon Labs CP210x
  { vendorId: 0x067b }, // Prolific
  { vendorId: 0x0403 }, // FTDI
];

const BAUD_STORAGE_KEY = 'comandaya_serial_baud_rate';
const USB_VERIFIED_STORAGE_KEY = 'comandaya_webusb_verified_v1';

export function isWebUsbVerified(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(USB_VERIFIED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWebUsbVerified(verified: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (verified) {
      window.localStorage.setItem(USB_VERIFIED_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(USB_VERIFIED_STORAGE_KEY);
    }
  } catch {
    // ignorar
  }
}

export function getSavedSerialBaudRate(): number {
  if (typeof window === 'undefined') return 9600;
  try {
    const raw = window.localStorage.getItem(BAUD_STORAGE_KEY);
    const parsed = Number(raw);
    if ([9600, 19200, 38400, 57600, 115200].includes(parsed)) {
      return parsed;
    }
  } catch {
    // ignorar si localStorage no está disponible
  }
  return 9600;
}

export function saveSerialBaudRate(baudRate: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BAUD_STORAGE_KEY, String(baudRate));
  } catch {
    // ignorar
  }
}

export async function resetLocalPrinterPreferences(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(BAUD_STORAGE_KEY);
      window.localStorage.removeItem(USB_VERIFIED_STORAGE_KEY);
    } catch {
      // ignorar
    }
  }
  await forgetAuthorizedUsbDevices();
}

export function isEmbeddedInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isWebSerialSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as unknown as SerialNavigator).serial);
}

export function isWebUsbSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as unknown as UsbNavigator).usb);
}

export async function getAuthorizedSerialCount(): Promise<number> {
  if (!isWebSerialSupported()) return 0;
  try {
    const ports = await (navigator as unknown as SerialNavigator).serial!.getPorts();
    return ports.length;
  } catch {
    return 0;
  }
}

export async function getAuthorizedUsbCount(): Promise<number> {
  if (!isWebUsbSupported()) return 0;
  try {
    const devices = await (navigator as unknown as UsbNavigator).usb!.getDevices();
    return devices.length;
  } catch {
    return 0;
  }
}

export async function forgetAuthorizedUsbDevices(): Promise<void> {
  setWebUsbVerified(false);
  if (!isWebUsbSupported()) return;
  try {
    const devices = await (navigator as unknown as UsbNavigator).usb!.getDevices();
    await Promise.all(
      devices.map(async (dev) => {
        try {
          if (typeof dev.forget === 'function') {
            await dev.forget();
          }
        } catch {
          // ignorar si el navegador no admite forget()
        }
      })
    );
  } catch {
    // ignorar
  }
}

function translateHardwarePrintError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('permissions policy') || lower.includes('disallowed by')) {
    return 'La vista previa incrustada bloquea el acceso directo a USB/Serie. Abre la app desde tu acceso directo de escritorio o usa el botón naranja "Imprimir y cortar".';
  }
  if (lower.includes('no port selected') || lower.includes('no device selected')) {
    return 'Windows no muestra la impresora aquí porque ya está instalada con su driver normal (ej. POS-80). Usa el botón naranja "Imprimir comanda" y activa --kiosk-printing en Chrome para imprimir directo en 1 clic sin ventanas.';
  }
  if (
    lower.includes('claiminterface') ||
    lower.includes('unable to claim') ||
    lower.includes('access denied') ||
    lower.includes('protected class')
  ) {
    return 'Windows ya está usando esta impresora con su driver normal (bloquea WebUSB). Desactivamos la conexión WebUSB para que imprimas con el botón naranja "Imprimir y cortar" usando tu driver de Windows.';
  }
  return msg || 'No se pudo conectar con la impresora USB/Serie.';
}

export async function requestSerialPrinterPort(): Promise<SerialPortLike> {
  const nav = navigator as unknown as SerialNavigator;
  if (!nav.serial) {
    throw new Error(
      'Tu navegador no admite conexión por puerto Serie/COM. Usa Google Chrome o Microsoft Edge en PC, o imprime con "Imprimir comanda".'
    );
  }
  try {
    return await nav.serial.requestPort();
  } catch (err) {
    throw new Error(translateHardwarePrintError(err));
  }
}

export async function requestUsbPrinterDevice(): Promise<UsbDeviceLike> {
  const nav = navigator as unknown as UsbNavigator;
  if (!nav.usb) {
    throw new Error('Tu navegador no admite conexión WebUSB directa.');
  }
  try {
    return await nav.usb.requestDevice({ filters: THERMAL_USB_FILTERS });
  } catch (err) {
    throw new Error(translateHardwarePrintError(err));
  }
}

export async function sendEscPosViaSerial(
  bytes: Uint8Array,
  options?: { baudRate?: number; promptIfNeeded?: boolean }
): Promise<void> {
  const nav = navigator as unknown as SerialNavigator;
  if (!nav.serial) {
    throw new Error(
      'Tu navegador no permite impresión directa USB/Serie. Usa Chrome o Edge en PC, o imprime con el driver de Windows/Mac.'
    );
  }

  let port: SerialPortLike | undefined;
  try {
    const ports = await nav.serial.getPorts();
    port = ports[0];
    if (!port) {
      if (options?.promptIfNeeded === false) {
        throw new Error('NO_PAIRED_PORT');
      }
      port = await nav.serial.requestPort();
    }
  } catch (err) {
    throw new Error(translateHardwarePrintError(err));
  }

  const baudRate = options?.baudRate || getSavedSerialBaudRate();
  let openedHere = false;

  try {
    if (!port.writable) {
      await port.open({ baudRate });
      openedHere = true;
    }
    if (!port.writable) {
      throw new Error('No se pudo abrir el canal de escritura hacia la impresora.');
    }

    const writer = port.writable.getWriter();
    try {
      const chunkSize = 512;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        await writer.write(bytes.slice(i, i + chunkSize));
      }
    } finally {
      writer.releaseLock();
    }
  } catch (err) {
    throw new Error(translateHardwarePrintError(err));
  } finally {
    if (openedHere) {
      try {
        await port.close();
      } catch {
        // ignorar errores menores al cerrar puerto
      }
    }
  }
}

export async function sendEscPosViaWebUsb(
  bytes: Uint8Array,
  options?: { promptIfNeeded?: boolean }
): Promise<void> {
  const nav = navigator as unknown as UsbNavigator;
  if (!nav.usb) {
    throw new Error('Tu navegador no admite conexión WebUSB.');
  }

  let device: UsbDeviceLike;
  try {
    const existing = await nav.usb.getDevices();
    if (existing[0]) {
      device = existing[0];
    } else if (options?.promptIfNeeded === false) {
      throw new Error('NO_PAIRED_USB');
    } else {
      device = await nav.usb.requestDevice({ filters: THERMAL_USB_FILTERS });
    }
  } catch (err) {
    throw new Error(translateHardwarePrintError(err));
  }

  let claimedInterface: number | null = null;
  try {
    await device.open();
    if (!device.configuration && device.configurations.length > 0) {
      await device.selectConfiguration(device.configurations[0].configurationValue);
    }
    const interfaces = device.configuration?.interfaces || [];
    // Priorizar interfaces clase 7 (Impresora USB) antes que otras
    const sortedInterfaces = [...interfaces].sort((a, b) => {
      const aPrinter = a.alternates?.some((alt) => alt.interfaceClass === 7) ? 0 : 1;
      const bPrinter = b.alternates?.some((alt) => alt.interfaceClass === 7) ? 0 : 1;
      return aPrinter - bPrinter;
    });

    for (const iface of sortedInterfaces) {
      const candidates =
        iface.alternates && iface.alternates.length > 0
          ? iface.alternates
          : [{ ...iface.alternate, alternateSetting: 0 }];

      for (const alt of candidates) {
        const outEp = alt.endpoints.find((ep) => ep.direction === 'out');
        if (!outEp) continue;
        await device.claimInterface(iface.interfaceNumber);
        claimedInterface = iface.interfaceNumber;
        if (device.selectAlternateInterface && alt.alternateSetting !== undefined) {
          try {
            await device.selectAlternateInterface(iface.interfaceNumber, alt.alternateSetting);
          } catch {
            // Algunas impresoras solo usan la configuración por defecto
          }
        }
        const chunkSize = 512;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          await device.transferOut(outEp.endpointNumber, bytes.slice(i, i + chunkSize));
        }
        setWebUsbVerified(true);
        return;
      }
    }
    throw new Error('No se encontró un canal de salida USB compatible con impresora.');
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
    if (
      rawMsg.includes('claiminterface') ||
      rawMsg.includes('unable to claim') ||
      rawMsg.includes('access denied') ||
      rawMsg.includes('protected class')
    ) {
      setWebUsbVerified(false);
      try {
        await device.close();
      } catch {
        // ignorar
      }
      try {
        if (typeof device.forget === 'function') {
          await device.forget();
        }
      } catch {
        // ignorar
      }
    }
    throw new Error(translateHardwarePrintError(err));
  } finally {
    if (claimedInterface !== null) {
      try {
        await device.releaseInterface(claimedInterface);
      } catch {
        // ignorar
      }
    }
    try {
      await device.close();
    } catch {
      // ignorar
    }
  }
}

export async function sendEscPosDirect(
  bytes: Uint8Array,
  options?: { baudRate?: number; preferredMode?: 'auto' | 'usb' | 'serial' }
): Promise<'serial' | 'usb'> {
  const mode = options?.preferredMode || 'auto';

  if (mode === 'serial') {
    await sendEscPosViaSerial(bytes, { baudRate: options?.baudRate, promptIfNeeded: true });
    return 'serial';
  }
  if (mode === 'usb') {
    await sendEscPosViaWebUsb(bytes, { promptIfNeeded: true });
    return 'usb';
  }

  // En modo auto: usar primero cualquier dispositivo ya autorizado
  const serialCount = await getAuthorizedSerialCount();
  if (serialCount > 0) {
    await sendEscPosViaSerial(bytes, { baudRate: options?.baudRate, promptIfNeeded: false });
    return 'serial';
  }
  const usbCount = await getAuthorizedUsbCount();
  if (usbCount > 0) {
    await sendEscPosViaWebUsb(bytes, { promptIfNeeded: false });
    return 'usb';
  }

  // Si no hay ninguno autorizado aún: priorizar WebUSB para impresoras USB estándar y caer a Serial
  if (isWebUsbSupported()) {
    await sendEscPosViaWebUsb(bytes, { promptIfNeeded: true });
    return 'usb';
  }
  if (isWebSerialSupported()) {
    await sendEscPosViaSerial(bytes, { baudRate: options?.baudRate, promptIfNeeded: true });
    return 'serial';
  }
  throw new Error(
    'Tu navegador no permite impresión directa USB/Serie. Usa Google Chrome o Microsoft Edge en PC, o imprime con "Imprimir comanda".'
  );
}

// Mapa CP850 para tildes y caracteres en español en impresoras térmicas ESC/POS
const CP850_MAP: Record<string, number> = {
  'á': 0xa0,
  'é': 0x82,
  'í': 0xa1,
  'ó': 0xa2,
  'ú': 0xa3,
  'ü': 0x81,
  'ñ': 0xa4,
  'Á': 0xb5,
  'É': 0x90,
  'Í': 0xd6,
  'Ó': 0xe0,
  'Ú': 0xe9,
  'Ü': 0x9a,
  'Ñ': 0xa5,
  '¿': 0xa8,
  '¡': 0xad,
  '°': 0xf8,
  '·': 0xfa,
  '•': 0x07,
};

function encodeCp850(text: string): number[] {
  const normalized = text
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
  const out: number[] = [];
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) {
      out.push(code);
    } else if (ch === '\n') {
      out.push(0x0a);
    } else if (CP850_MAP[ch] !== undefined) {
      out.push(CP850_MAP[ch]);
    } else {
      const stripped = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (stripped && stripped.charCodeAt(0) >= 0x20 && stripped.charCodeAt(0) <= 0x7e) {
        out.push(stripped.charCodeAt(0));
      } else {
        out.push(0x20);
      }
    }
  }
  return out;
}

class EscPosBuilder {
  private bytes: number[] = [];

  raw(arr: number[]): this {
    this.bytes.push(...arr);
    return this;
  }

  init(doubleStrike = true): this {
    // ESC @ + ESC t 2 (CP850) + ESC 3 32 + ESC E 1 (negrita) + opcional ESC G 1 (doble pasada)
    return this.raw([
      0x1b,
      0x40,
      0x1b,
      0x74,
      0x02,
      0x1b,
      0x33,
      32,
      0x1b,
      0x45,
      1,
      0x1b,
      0x47,
      doubleStrike ? 1 : 0,
    ]);
  }

  align(mode: 'left' | 'center' | 'right'): this {
    const code = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.raw([0x1b, 0x61, code]);
  }

  bold(on: boolean): this {
    return this.raw([0x1b, 0x45, on ? 1 : 0]);
  }

  font(mode: 'normal' | 'compact'): this {
    // ESC M 0 = Fuente A (nítida), ESC M 1 = Fuente B (compacta)
    return this.raw([0x1b, 0x4d, mode === 'compact' ? 1 : 0]);
  }

  size(widthMult: 1 | 2, heightMult: 1 | 2): this {
    const n = ((widthMult - 1) << 4) | (heightMult - 1);
    return this.raw([0x1d, 0x21, n]);
  }

  line(text = ''): this {
    if (text) this.bytes.push(...encodeCp850(text));
    this.bytes.push(0x0a);
    return this;
  }

  hr(cols: number, char = '-'): this {
    return this.line(char.repeat(cols));
  }

  twoCol(left: string, right: string, cols: number): this {
    const cleanLeft = left.trim();
    const cleanRight = right.trim();
    if (cleanLeft.length + cleanRight.length + 1 <= cols) {
      const spaces = cols - cleanLeft.length - cleanRight.length;
      return this.line(`${cleanLeft}${' '.repeat(spaces)}${cleanRight}`);
    }
    const maxLeft = Math.max(8, cols - cleanRight.length - 1);
    const truncatedLeft = cleanLeft.slice(0, maxLeft);
    const spaces = Math.max(1, cols - truncatedLeft.length - cleanRight.length);
    return this.line(`${truncatedLeft}${' '.repeat(spaces)}${cleanRight}`);
  }

  wrappedLines(text: string, cols: number, indent = ''): this {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return this;
    let current = indent;
    for (const word of words) {
      if (current === indent) {
        current += word;
      } else if (current.length + 1 + word.length <= cols) {
        current += ` ${word}`;
      } else {
        this.line(current);
        current = indent + word;
      }
    }
    if (current.length > 0) this.line(current);
    return this;
  }

  feed(lines = 4): this {
    return this.raw([0x1b, 0x64, Math.max(0, Math.min(12, lines))]);
  }

  cut(autoCut: boolean): this {
    this.feed(4);
    if (autoCut) {
      // GS V 66 0: avance y corte parcial estándar ESC/POS
      this.raw([0x1d, 0x56, 0x42, 0x00]);
    }
    return this;
  }

  rasterImage(bytes: Uint8Array): this {
    this.bytes.push(...bytes);
    return this;
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

async function imageUrlToEscPosRaster(
  imageUrl: string,
  paperWidth: PaperWidth,
  luminanceThreshold = 195
): Promise<Uint8Array | null> {
  if (!imageUrl || typeof document === 'undefined') return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error('Tiempo agotado cargando logo')), 2500);
      el.crossOrigin = 'anonymous';
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('No se pudo cargar logo'));
      };
      el.src = imageUrl;
    });

    const maxPxWidth = paperWidth === '58mm' ? 220 : 320;
    const maxPxHeight = paperWidth === '58mm' ? 96 : 128;
    const scale = Math.min(1, maxPxWidth / img.width, maxPxHeight / img.height);
    const width = Math.max(8, Math.floor((img.width * scale) / 8) * 8);
    const height = Math.max(8, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const imgData = ctx.getImageData(0, 0, width, height).data;
    const widthBytes = width / 8;
    const header = [
      0x1d,
      0x76,
      0x30,
      0x00,
      widthBytes & 0xff,
      (widthBytes >> 8) & 0xff,
      height & 0xff,
      (height >> 8) & 0xff,
    ];
    const raster = new Uint8Array(header.length + widthBytes * height);
    raster.set(header, 0);

    for (let y = 0; y < height; y++) {
      for (let xb = 0; xb < widthBytes; xb++) {
        let byteVal = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = xb * 8 + bit;
          const idx = (y * width + x) * 4;
          const r = imgData[idx];
          const g = imgData[idx + 1];
          const b = imgData[idx + 2];
          const a = imgData[idx + 3];
          const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
          const isBlack = a > 110 && luminance < luminanceThreshold;
          if (isBlack) {
            byteVal |= 1 << (7 - bit);
          }
        }
        raster[header.length + y * widthBytes + xb] = byteVal;
      }
    }
    return raster;
  } catch {
    return null;
  }
}

function getColumnsForPrinter(
  paperWidth: PaperWidth,
  fontSize: string,
  tone: PrintToneSettings = DEFAULT_PRINT_TONE
): number {
  let base = paperWidth === '58mm'
    ? fontSize === 'compact' ? 36 : 32
    : fontSize === 'compact' ? 52 : 42;
  if (tone.paperContentWidth === '46mm') base = Math.min(base, 30);
  else if (tone.paperContentWidth === '48mm') base = Math.min(base, 32);
  else if (tone.paperContentWidth === '64mm') base = Math.min(base, 36);
  else if (tone.paperContentWidth === '68mm') base = Math.min(base, 38);
  else if (tone.paperContentWidth === '70mm') base = Math.min(base, 40);
  const marginCols = Math.max(0, Math.floor((tone.marginLeftMm + tone.marginRightMm - 4) / 2));
  return Math.max(24, base - marginCols);
}

export async function buildOrderEscPosBytes(params: {
  order: DeliveryOrder;
  restaurant: RestaurantConfig;
  mode: 'completa' | 'cocina' | 'reparto';
  logoUrl?: string;
  printer: PrinterConfig | null;
  tone?: PrintToneSettings;
}): Promise<Uint8Array> {
  const { order, restaurant, mode, logoUrl, printer, tone = DEFAULT_PRINT_TONE } = params;
  const paperWidth: PaperWidth = printer?.paperWidth || '80mm';
  const fontSize = printer?.fontSize || 'normal';
  const copies = Math.max(1, Math.min(5, printer?.copies || 1));
  const autoCut = printer ? printer.autoCut : true;
  const showLogo = printer ? printer.showLogo : true;
  const cols = getColumnsForPrinter(paperWidth, fontSize, tone);
  const doubleStrike = tone.toneLevel !== 'normal';
  const logoThreshold = tone.lineStrength === 'fuerte' ? 210 : 185;

  const logoBytes =
    showLogo && logoUrl
      ? await imageUrlToEscPosRaster(logoUrl, paperWidth, logoThreshold)
      : null;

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

  const allChunks: number[] = [];

  for (let copyIdx = 0; copyIdx < copies; copyIdx++) {
    const b = new EscPosBuilder();
    b.init(doubleStrike);
    b.font(fontSize === 'compact' ? 'compact' : 'normal');
    b.align('center');

    if (logoBytes) {
      b.rasterImage(logoBytes).line();
    }

    b.bold(true).size(1, 1).line(restaurant.name);
    if (restaurant.phone) {
      b.line(`Tel: ${restaurant.phone}`);
    }
    b.size(2, 1).line(
      mode === 'cocina'
        ? 'COMANDA DE COCINA'
        : isPickup
        ? 'RETIRO'
        : 'DELIVERY'
    ).size(1, 1);
    if (copies > 1) {
      b.line(`Copia ${copyIdx + 1} de ${copies}`);
    }
    b.align('left');
    b.twoCol(`Fecha: ${dateStr}`, `Hora: ${timeStr}`, cols);
    b.hr(cols, '=');

    const includeDeliveryAndPrices = mode === 'reparto' || mode === 'completa';

    b.twoCol('Modalidad:', formatOrderChannel(order.channel), cols);
    b.twoCol('Cliente:', order.customerName, cols);
    b.twoCol('Pago:', order.paymentMethod, cols);

    if (includeDeliveryAndPrices) {
      if (order.customerPhone) {
        b.twoCol('Teléfono:', order.customerPhone, cols);
      }
      if (!isPickup) {
        if (order.deliveryAddress) {
          b.line('Dirección:').wrappedLines(order.deliveryAddress, cols);
        }
        if (order.deliveryReference) {
          b.wrappedLines(`Ref: ${order.deliveryReference}`, cols);
        }
        if (order.zoneName && order.zoneName !== 'Domicilio') {
          b.twoCol('Zona:', order.zoneName, cols);
        }
        b.twoCol('Repartidor:', order.driverName || 'Por asignar', cols);
      }
    }

    b.hr(cols, '=');
    b.line(
      includeDeliveryAndPrices
        ? 'CANTIDAD                       IMPORTE'.slice(0, cols)
        : 'CANTIDAD'
    );

    for (const item of order.items) {
      const title = `${item.quantity}x ${item.name}`;
      if (fontSize === 'large') {
        b.size(1, 2);
      }
      if (includeDeliveryAndPrices) {
        b.twoCol(title, formatCurrency(item.subtotal), cols);
      } else {
        b.wrappedLines(title, cols);
      }
      b.size(1, 1);
      if (item.notes) {
        b.wrappedLines(`* ${item.notes}`, cols, '  ');
      }
    }

    if (order.kitchenNotes) {
      b.hr(cols);
      b.line('INDICACIONES DE COCINA:');
      b.wrappedLines(order.kitchenNotes, cols);
    }

    b.hr(cols, '=');
    if (includeDeliveryAndPrices) {
      if (order.deliveryFee > 0) {
        b.twoCol('Subtotal:', formatCurrency(order.subtotal), cols);
        b.twoCol('Envío:', formatCurrency(order.deliveryFee), cols);
      }
      b.size(1, 2).twoCol('TOTAL:', formatCurrency(order.total), cols).size(1, 1);
    } else {
      b.align('center').line(isPickup ? 'RETIRO' : 'DELIVERY').align('left');
    }

    b.cut(autoCut);
    allChunks.push(...b.toUint8Array());
  }

  return new Uint8Array(allChunks);
}

export async function buildArqueoEscPosBytes(params: {
  session: CashSession;
  metrics: ShiftMetrics;
  restaurant: RestaurantConfig;
  logoUrl?: string;
  printer: PrinterConfig | null;
  tone?: PrintToneSettings;
}): Promise<Uint8Array> {
  const { session, metrics, restaurant, logoUrl, printer, tone = DEFAULT_PRINT_TONE } = params;
  const paperWidth: PaperWidth = printer?.paperWidth || '80mm';
  const fontSize = printer?.fontSize || 'normal';
  const autoCut = printer ? printer.autoCut : true;
  const showLogo = printer ? printer.showLogo : true;
  const cols = getColumnsForPrinter(paperWidth, fontSize, tone);
  const isClosed = session.status === 'closed';
  const turnoStr = `#${String(session.sessionNumber).padStart(3, '0')}`;
  const doubleStrike = tone.toneLevel !== 'normal';
  const logoThreshold = tone.lineStrength === 'fuerte' ? 210 : 185;

  const logoBytes =
    showLogo && logoUrl
      ? await imageUrlToEscPosRaster(logoUrl, paperWidth, logoThreshold)
      : null;

  const b = new EscPosBuilder();
  b.init(doubleStrike);
  b.font(fontSize === 'compact' ? 'compact' : 'normal');
  b.align('center');
  if (logoBytes) {
    b.rasterImage(logoBytes).line();
  }
  b.bold(true).line(restaurant.name);
  b.line(isClosed ? 'CIERRE DE CAJA (CORTE Z)' : 'ARQUEO PARCIAL (CORTE X)');
  b.size(2, 1).line(`Turno ${turnoStr}`).size(1, 1);
  b.align('left').hr(cols, '=');

  b.twoCol('Cajero:', session.cashierName, cols);
  b.twoCol('Comandas válidas:', String(metrics.ordersCount), cols);
  b.twoCol('Venta platillos:', formatCurrency(metrics.foodSales), cols);
  b.twoCol('Monto de envíos:', formatCurrency(metrics.deliveryFeesTotal), cols);
  b.twoCol('Canceladas:', `${metrics.cancelledCount} (${formatCurrency(metrics.cancelledTotal)})`, cols);
  b.twoCol('VENTA TOTAL:', formatCurrency(metrics.totalSales), cols);
  b.hr(cols);

  b.line('RESUMEN POR PAGO');
  b.twoCol('Efectivo:', formatCurrency(metrics.cashSales), cols);
  b.twoCol('Tarjeta:', formatCurrency(metrics.cardSales), cols);
  b.twoCol('Transferencia:', formatCurrency(metrics.transferSales), cols);
  b.twoCol('Pagado en App:', formatCurrency(metrics.appSales), cols);
  b.hr(cols);

  b.line(`CONTEO DELIVERY (${metrics.deliveryOrdersCount})`);
  if (metrics.deliveryOrders && metrics.deliveryOrders.length > 0) {
    for (const d of metrics.deliveryOrders) {
      const folioStr = formatFolio(d.folio);
      const nameStr = d.status === 'cancelled' ? `${d.customerName} (Canc)` : d.customerName;
      b.twoCol(`${folioStr} ${nameStr}`, formatCurrency(d.deliveryFee), cols);
    }
  } else {
    b.line('Sin pedidos delivery');
  }
  b.twoCol('TOTAL ENVIOS:', formatCurrency(metrics.deliveryOrdersTotal), cols);
  b.hr(cols, '=');

  b.line('CUADRE DE CAJA');
  b.twoCol('Fondo inicial:', formatCurrency(session.openingAmount), cols);
  b.twoCol('+ Ventas efectivo:', formatCurrency(metrics.cashSales), cols);
  b.twoCol('+ Ingresos caja:', formatCurrency(session.extraCashIn), cols);
  b.twoCol('- Retiros/gastos:', formatCurrency(session.extraCashOut), cols);
  b.twoCol('EFECTIVO ESPERADO:', formatCurrency(metrics.expectedCash), cols);

  if (isClosed) {
    b.twoCol('EFECTIVO CONTADO:', formatCurrency(session.countedCash), cols);
    b.twoCol('DIFERENCIA:', formatCurrency(session.difference), cols);
  }

  b.cut(autoCut);
  return b.toUint8Array();
}

export function buildTestCutEscPosBytes(
  restaurantName: string,
  printer: PrinterConfig
): Uint8Array {
  const cols = getColumnsForPrinter(printer.paperWidth, printer.fontSize);
  const b = new EscPosBuilder();
  b.init();
  b.font(printer.fontSize === 'compact' ? 'compact' : 'normal');
  b.align('center');
  b.bold(true).size(2, 1).line(restaurantName || 'ComandaYa').size(1, 1);
  b.line('PRUEBA DE IMPRESION Y CORTE').bold(false);
  b.hr(cols);
  b.align('left');
  b.twoCol('Impresora:', printer.name, cols);
  b.twoCol('Marca:', `${printer.brand} ${printer.model}`.trim(), cols);
  b.twoCol('Papel:', printer.paperWidth, cols);
  b.twoCol('Corte auto:', printer.autoCut ? 'Activado' : 'Desactivado', cols);
  b.hr(cols);
  b.bold(true);
  if (printer.fontSize === 'large') b.size(1, 2);
  b.line('2x Tacos al Pastor');
  b.line('1x Agua Horchata 500ml');
  b.size(1, 1).bold(false);
  b.hr(cols);
  b.align('center').line('Texto nitido y corte listo').align('left');
  b.cut(printer.autoCut);
  return b.toUint8Array();
}

export function injectThermalPageSize(paperWidth: PaperWidth): () => void {
  if (typeof document === 'undefined') return () => {};
  const styleId = 'comandaya-dynamic-page-style';
  const existing = document.getElementById(styleId);
  if (existing) existing.remove();

  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `@page { size: ${paperWidth} auto; margin: 0mm; }`;
  document.head.appendChild(style);

  return () => {
    const el = document.getElementById(styleId);
    if (el) el.remove();
  };
}

export function buildPrintableHtmlBlobUrl(params: {
  title: string;
  bodyHtml: string;
  paperWidth: PaperWidth;
  autoCut: boolean;
  tone?: PrintToneSettings;
}): string {
  const { title, bodyHtml, paperWidth, tone = DEFAULT_PRINT_TONE } = params;
  const safeTitle = title.replace(/[<>&"]/g, '');
  const toneClasses = getTicketToneClasses(tone);
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  @page { size: ${paperWidth} auto; margin: 0mm; }
  * { box-sizing: border-box; color: #000 !important; border-color: #000 !important; font-variant-numeric: tabular-nums !important; -webkit-font-smoothing: none; text-rendering: geometricPrecision; paint-order: stroke fill; }
  html, body { margin: 0; padding: 0; background: #f8fafc; height: auto !important; }
  .toolbar { padding: 12px 16px; background: #fff; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: center; gap: 10px; }
  .btn { padding: 10px 18px; background: #ea580c; color: #fff !important; border: none; border-radius: 8px; font-weight: 700; font-size: 14px; cursor: pointer; font-family: system-ui, sans-serif; }
  .sheet { width: ${paperWidth}; max-width: ${paperWidth}; margin: 16px auto; background: #fff; border: 1px solid #94a3b8; }
  .print-copy { box-sizing: border-box; margin-left: 0; margin-right: auto; break-inside: avoid; page-break-inside: avoid; }
  .print-copy.print-cut-feed { padding-bottom: 10mm !important; break-after: page; page-break-after: always; }
  .print-copy:last-child { break-after: auto; page-break-after: auto; }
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
  .hidden { display: block !important; }
  img { max-width: 140px; max-height: 48px; display: block; margin: 0 auto 4px; image-rendering: crisp-edges; }
  .text-center { text-align: center; }
  .text-right { text-align: right; }
  .flex { display: flex; justify-content: space-between; gap: 6px; align-items: flex-start; }
  .ticket-font-sans, .ticket-font-sans * { font-family: Arial, Tahoma, Verdana, sans-serif; }
  .ticket-font-black, .ticket-font-black * { font-family: "Arial Black", "Segoe UI Black", Impact, Arial, sans-serif; }
  .ticket-font-mono, .ticket-font-mono * { font-family: Consolas, "Lucida Console", "Courier New", monospace; }
  .ticket-tone-normal, .ticket-tone-normal * { font-weight: 700; -webkit-text-stroke: 0px transparent; }
  .ticket-tone-oscuro, .ticket-tone-oscuro * { font-weight: 800; -webkit-text-stroke: 0.38px #000; }
  .ticket-tone-ultra, .ticket-tone-ultra * { font-weight: 900; -webkit-text-stroke: 0.68px #000; }
  .ticket-tone-maximo, .ticket-tone-maximo * { font-weight: 900; -webkit-text-stroke: 0.98px #000; }
  .ticket-space-normal { letter-spacing: 0.015em; }
  .ticket-space-amplio { letter-spacing: 0.045em; }
  .ticket-size-13, .ticket-size-13 .ticket-detail { font-size: 13px; line-height: 1.24; }
  .ticket-size-14, .ticket-size-14 .ticket-detail { font-size: 14px; line-height: 1.25; }
  .ticket-size-15, .ticket-size-15 .ticket-detail { font-size: 15px; line-height: 1.26; }
  .ticket-size-16, .ticket-size-16 .ticket-detail { font-size: 16px; line-height: 1.28; }
  .ticket-size-17, .ticket-size-17 .ticket-detail { font-size: 17px; line-height: 1.3; }
  .ticket-size-13 .ticket-title { font-size: 15px; }
  .ticket-size-14 .ticket-title { font-size: 16px; }
  .ticket-size-15 .ticket-title { font-size: 17px; }
  .ticket-size-16 .ticket-title { font-size: 18px; }
  .ticket-size-17 .ticket-title { font-size: 19px; }
  .ticket-size-13 .ticket-item { font-size: 14px; }
  .ticket-size-14 .ticket-item { font-size: 15px; }
  .ticket-size-15 .ticket-item { font-size: 16px; }
  .ticket-size-16 .ticket-item { font-size: 17px; }
  .ticket-size-17 .ticket-item { font-size: 18px; }
  .ticket-size-13 .ticket-folio { font-size: 24px; line-height: 1.05; }
  .ticket-size-14 .ticket-folio { font-size: 26px; line-height: 1.05; }
  .ticket-size-15 .ticket-folio { font-size: 28px; line-height: 1.05; }
  .ticket-size-16 .ticket-folio { font-size: 30px; line-height: 1.05; }
  .ticket-size-17 .ticket-folio { font-size: 32px; line-height: 1.05; }
  .ticket-line-normal .ticket-divider { border-bottom: 2px solid #000; }
  .ticket-line-normal .ticket-top-divider { border-top: 2px solid #000; }
  .ticket-line-normal img { filter: grayscale(100%) contrast(240%) brightness(92%); }
  .ticket-line-fuerte .ticket-divider { border-bottom: 3px solid #000; }
  .ticket-line-fuerte .ticket-top-divider { border-top: 3px solid #000; }
  .ticket-line-fuerte img { filter: grayscale(100%) contrast(380%) brightness(84%); }
  .space-y-0\.5 > * + * { margin-top: 2px; }
  .space-y-1 > * + * { margin-top: 3px; }
  .space-y-1\.5 > * + * { margin-top: 5px; }
  .space-y-2 > * + * { margin-top: 6px; }
  .leading-tight { line-height: 1.2; }
  .leading-snug { line-height: 1.25; }
  .pl-3 { padding-left: 10px; }
  .pt-1 { padding-top: 3px; }
  .pt-1\.5 { padding-top: 5px; }
  .mt-0\.5 { margin-top: 2px; }
  .mt-1 { margin-top: 4px; }
  .mt-1\.5 { margin-top: 5px; }
  .mt-2 { margin-top: 6px; }
  .mb-1 { margin-bottom: 4px; }
  .mb-1\.5 { margin-bottom: 6px; }
  .mb-2 { margin-bottom: 6px; }
  .pb-1\.5 { padding-bottom: 6px; }
  .pb-2 { padding-bottom: 6px; }
  .pb-2\.5 { padding-bottom: 8px; }
  .pb-3 { padding-bottom: 9px; }
  .mb-2\.5 { margin-bottom: 8px; }
  .mb-3 { margin-bottom: 9px; }
  .shrink-0 { flex-shrink: 0; }
  .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .border-t-2 { border-top: 2px solid #000; padding-top: 4px; margin-top: 4px; }
  @media print {
    html, body { background: #fff !important; height: auto !important; }
    .toolbar { display: none !important; }
    .sheet { width: ${paperWidth} !important; max-width: ${paperWidth} !important; margin: 0 !important; border: none !important; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Imprimir ahora (${paperWidth})</button>
  </div>
  <div class="sheet ${toneClasses} ${paperWidth === '58mm' ? 'print-58mm' : ''}">${bodyHtml}</div>
  <script>
    (function () {
      function triggerPrint() {
        setTimeout(function () { window.print(); }, 250);
      }
      if (document.readyState === 'complete') {
        triggerPrint();
      } else {
        window.addEventListener('load', triggerPrint);
      }
    })();
  </script>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  return URL.createObjectURL(blob);
}
