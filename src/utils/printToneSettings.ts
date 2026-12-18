export type PrintToneLevel = 'normal' | 'oscuro' | 'ultra' | 'maximo';
export type PrintFontStyle = 'sans' | 'black' | 'mono';
export type PrintBaseSize = 13 | 14 | 15 | 16 | 17;
export type PrintLetterSpacing = 'normal' | 'amplio';
export type PrintLineStrength = 'normal' | 'fuerte';
export type PaperContentWidth =
  | 'auto'
  | '46mm'
  | '48mm'
  | '52mm'
  | '64mm'
  | '68mm'
  | '70mm'
  | '72mm'
  | '76mm'
  | '80mm';
export type PaperMarginMm = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type TicketScalePercent = 75 | 80 | 85 | 90 | 95 | 100 | 105;
export type TicketVerticalDensity = 'compacta' | 'normal' | 'amplia';

export interface PrintToneSettings {
  toneLevel: PrintToneLevel;
  fontStyle: PrintFontStyle;
  baseSize: PrintBaseSize;
  letterSpacing: PrintLetterSpacing;
  lineStrength: PrintLineStrength;
  paperContentWidth: PaperContentWidth;
  marginLeftMm: PaperMarginMm;
  marginRightMm: PaperMarginMm;
  scalePercent: TicketScalePercent;
  verticalDensity: TicketVerticalDensity;
}

export const DEFAULT_PRINT_TONE: PrintToneSettings = {
  toneLevel: 'oscuro',
  fontStyle: 'sans',
  baseSize: 15,
  letterSpacing: 'normal',
  lineStrength: 'fuerte',
  paperContentWidth: 'auto',
  marginLeftMm: 2,
  marginRightMm: 2,
  scalePercent: 100,
  verticalDensity: 'compacta',
};

const BASE_STORAGE_KEY = 'comandaya_print_tone_v1';
const AUTO_PRINT_STORAGE_KEY = 'comandaya_auto_print_on_order_v1';
const EVENT_NAME = 'comandaya:print-tone-updated';
const AUTO_PRINT_EVENT_NAME = 'comandaya:auto-print-updated';
let activeUserScope: string | null = null;

function getScopedStorageKey(): string {
  return activeUserScope ? `${BASE_STORAGE_KEY}_${activeUserScope}` : BASE_STORAGE_KEY;
}

function getScopedAutoPrintKey(): string {
  return activeUserScope ? `${AUTO_PRINT_STORAGE_KEY}_${activeUserScope}` : AUTO_PRINT_STORAGE_KEY;
}

export function setPrintToneUserScope(uid: string | null): void {
  activeUserScope = uid ? uid.trim() : null;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<PrintToneSettings>(EVENT_NAME, { detail: loadPrintToneSettings() })
    );
    window.dispatchEvent(
      new CustomEvent<boolean>(AUTO_PRINT_EVENT_NAME, { detail: loadAutoPrintOnOrder() })
    );
  }
}

export const PRINT_TONE_OPTIONS: Array<{
  id: PrintToneLevel;
  label: string;
  hint: string;
}> = [
  { id: 'normal', label: 'Normal (700)', hint: 'Negrita estándar' },
  { id: 'oscuro', label: 'Oscuro (800)', hint: 'Trazo reforzado' },
  { id: 'ultra', label: 'Ultra oscuro', hint: 'Muy grueso' },
  { id: 'maximo', label: 'Máximo térmico', hint: 'Extra negro' },
];

export const PRINT_FONT_OPTIONS: Array<{
  id: PrintFontStyle;
  label: string;
}> = [
  { id: 'sans', label: 'Nítida (Arial / Tahoma)' },
  { id: 'black', label: 'Extra gruesa (Arial Black)' },
  { id: 'mono', label: 'Ticket clásico (Consolas)' },
];

export const PRINT_SIZE_OPTIONS: PrintBaseSize[] = [13, 14, 15, 16, 17];

export const PAPER_WIDTH_FIT_OPTIONS: Array<{
  id: PaperContentWidth;
  label: string;
}> = [
  { id: 'auto', label: 'Automático (72 mm en 80mm / 48 mm en 58mm)' },
  { id: '46mm', label: '46 mm (rollo 58 mm estrecho)' },
  { id: '48mm', label: '48 mm (rollo 58 mm estándar)' },
  { id: '52mm', label: '52 mm (rollo 58 mm ancho)' },
  { id: '64mm', label: '64 mm (si corta bordes en 80 mm)' },
  { id: '68mm', label: '68 mm (POS-80 margen amplio)' },
  { id: '70mm', label: '70 mm (POS-80 ajustado)' },
  { id: '72mm', label: '72 mm (POS-80 estándar)' },
  { id: '76mm', label: '76 mm (80 mm amplio)' },
  { id: '80mm', label: '80 mm (borde completo)' },
];

export const PAPER_MARGIN_OPTIONS: PaperMarginMm[] = [0, 1, 2, 3, 4, 5, 6];

export const TICKET_SCALE_OPTIONS: TicketScalePercent[] = [75, 80, 85, 90, 95, 100, 105];

export const TICKET_DENSITY_OPTIONS: Array<{
  id: TicketVerticalDensity;
  label: string;
}> = [
  { id: 'compacta', label: 'Compacto (1 hoja)' },
  { id: 'normal', label: 'Normal' },
  { id: 'amplia', label: 'Amplio' },
];

const VALID_WIDTHS: PaperContentWidth[] = [
  'auto',
  '46mm',
  '48mm',
  '52mm',
  '64mm',
  '68mm',
  '70mm',
  '72mm',
  '76mm',
  '80mm',
];

export function loadPrintToneSettings(): PrintToneSettings {
  if (typeof window === 'undefined') return DEFAULT_PRINT_TONE;
  try {
    const raw = window.localStorage.getItem(getScopedStorageKey());
    if (!raw) return DEFAULT_PRINT_TONE;
    const parsed = JSON.parse(raw) as Partial<PrintToneSettings>;
    return {
      toneLevel:
        parsed.toneLevel === 'normal' ||
        parsed.toneLevel === 'oscuro' ||
        parsed.toneLevel === 'ultra' ||
        parsed.toneLevel === 'maximo'
          ? parsed.toneLevel
          : DEFAULT_PRINT_TONE.toneLevel,
      fontStyle:
        parsed.fontStyle === 'sans' ||
        parsed.fontStyle === 'black' ||
        parsed.fontStyle === 'mono'
          ? parsed.fontStyle
          : DEFAULT_PRINT_TONE.fontStyle,
      baseSize:
        parsed.baseSize === 13 ||
        parsed.baseSize === 14 ||
        parsed.baseSize === 15 ||
        parsed.baseSize === 16 ||
        parsed.baseSize === 17
          ? parsed.baseSize
          : DEFAULT_PRINT_TONE.baseSize,
      letterSpacing:
        parsed.letterSpacing === 'normal' || parsed.letterSpacing === 'amplio'
          ? parsed.letterSpacing
          : DEFAULT_PRINT_TONE.letterSpacing,
      lineStrength:
        parsed.lineStrength === 'normal' || parsed.lineStrength === 'fuerte'
          ? parsed.lineStrength
          : DEFAULT_PRINT_TONE.lineStrength,
      paperContentWidth:
        parsed.paperContentWidth && VALID_WIDTHS.includes(parsed.paperContentWidth)
          ? parsed.paperContentWidth
          : DEFAULT_PRINT_TONE.paperContentWidth,
      marginLeftMm: PAPER_MARGIN_OPTIONS.includes(parsed.marginLeftMm as PaperMarginMm)
        ? (parsed.marginLeftMm as PaperMarginMm)
        : DEFAULT_PRINT_TONE.marginLeftMm,
      marginRightMm: PAPER_MARGIN_OPTIONS.includes(parsed.marginRightMm as PaperMarginMm)
        ? (parsed.marginRightMm as PaperMarginMm)
        : DEFAULT_PRINT_TONE.marginRightMm,
      scalePercent: TICKET_SCALE_OPTIONS.includes(parsed.scalePercent as TicketScalePercent)
        ? (parsed.scalePercent as TicketScalePercent)
        : DEFAULT_PRINT_TONE.scalePercent,
      verticalDensity:
        parsed.verticalDensity === 'compacta' ||
        parsed.verticalDensity === 'normal' ||
        parsed.verticalDensity === 'amplia'
          ? parsed.verticalDensity
          : DEFAULT_PRINT_TONE.verticalDensity,
    };
  } catch {
    return DEFAULT_PRINT_TONE;
  }
}

export function savePrintToneSettings(next: PrintToneSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getScopedStorageKey(), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent<PrintToneSettings>(EVENT_NAME, { detail: next }));
  } catch {
    // ignorar si el almacenamiento está restringido
  }
}

export function resetPrintToneSettings(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getScopedStorageKey());
    window.dispatchEvent(
      new CustomEvent<PrintToneSettings>(EVENT_NAME, { detail: DEFAULT_PRINT_TONE })
    );
  } catch {
    // ignorar si el almacenamiento está restringido
  }
}

export function subscribePrintToneSettings(
  cb: (settings: PrintToneSettings) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (ev: Event) => {
    const custom = ev as CustomEvent<PrintToneSettings>;
    if (custom.detail) cb(custom.detail);
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === getScopedStorageKey()) {
      cb(loadPrintToneSettings());
    }
  };
  window.addEventListener(EVENT_NAME, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT_NAME, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function loadAutoPrintOnOrder(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(getScopedAutoPrintKey()) === '1';
  } catch {
    return false;
  }
}

export function saveAutoPrintOnOrder(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.localStorage.setItem(getScopedAutoPrintKey(), '1');
    } else {
      window.localStorage.removeItem(getScopedAutoPrintKey());
    }
    window.dispatchEvent(new CustomEvent<boolean>(AUTO_PRINT_EVENT_NAME, { detail: enabled }));
  } catch {
    // ignorar si el almacenamiento está restringido
  }
}

export function subscribeAutoPrintOnOrder(cb: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (ev: Event) => {
    const custom = ev as CustomEvent<boolean>;
    if (typeof custom.detail === 'boolean') cb(custom.detail);
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === getScopedAutoPrintKey()) {
      cb(loadAutoPrintOnOrder());
    }
  };
  window.addEventListener(AUTO_PRINT_EVENT_NAME, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(AUTO_PRINT_EVENT_NAME, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function getTicketToneClasses(settings: PrintToneSettings): string {
  return [
    'ticket-styled',
    `ticket-tone-${settings.toneLevel}`,
    `ticket-font-${settings.fontStyle}`,
    `ticket-size-${settings.baseSize}`,
    `ticket-space-${settings.letterSpacing}`,
    `ticket-line-${settings.lineStrength}`,
    `ticket-w-${settings.paperContentWidth}`,
    `ticket-ml-${settings.marginLeftMm}`,
    `ticket-mr-${settings.marginRightMm}`,
    `ticket-scale-${settings.scalePercent}`,
    `ticket-density-${settings.verticalDensity}`,
  ].join(' ');
}
