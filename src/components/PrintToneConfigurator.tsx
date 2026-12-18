import { RotateCcw } from 'lucide-react';
import { PaperWidth } from '../types';
import {
  DEFAULT_PRINT_TONE,
  PAPER_MARGIN_OPTIONS,
  PAPER_WIDTH_FIT_OPTIONS,
  PRINT_FONT_OPTIONS,
  PRINT_SIZE_OPTIONS,
  PRINT_TONE_OPTIONS,
  PaperMarginMm,
  PrintToneSettings,
  TICKET_DENSITY_OPTIONS,
  TICKET_SCALE_OPTIONS,
  TicketScalePercent,
  getTicketToneClasses,
  savePrintToneSettings,
} from '../utils/printToneSettings';

interface PrintToneConfiguratorProps {
  value: PrintToneSettings;
  onChange: (next: PrintToneSettings) => void;
  paperWidth?: PaperWidth;
  compact?: boolean;
  showLiveSample?: boolean;
}

export function PrintToneConfigurator({
  value,
  onChange,
  paperWidth = '80mm',
  compact = false,
  showLiveSample = false,
}: PrintToneConfiguratorProps) {
  const update = (patch: Partial<PrintToneSettings>) => {
    const next = { ...value, ...patch };
    onChange(next);
    savePrintToneSettings(next);
  };

  const reset = () => {
    onChange(DEFAULT_PRINT_TONE);
    savePrintToneSettings(DEFAULT_PRINT_TONE);
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className={compact ? 'text-xs font-semibold text-slate-900' : 'text-sm font-semibold text-slate-900'}>
            Ajustes de papel, márgenes y tono de letras
          </h3>
          <p className="text-[11px] text-slate-600">
            Ajusta el ancho útil, márgenes y escala para que toda la comanda quepa dentro del papel sin cortarse.
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          Restablecer
        </button>
      </div>

      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
        <div className="text-[11px] font-semibold text-slate-800">
          Ajustes de papel (encaje del texto dentro del rollo)
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">
              Ancho útil del texto (mm)
            </label>
            <select
              value={value.paperContentWidth}
              onChange={(e) =>
                update({
                  paperContentWidth: e.target.value as PrintToneSettings['paperContentWidth'],
                })
              }
              className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
            >
              {PAPER_WIDTH_FIT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="text-[11px] font-medium text-slate-700 mb-1">
              Espaciado vertical
            </div>
            <div className="grid grid-cols-3 gap-1">
              {TICKET_DENSITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ verticalDensity: opt.id })}
                  className={`py-1.5 px-1.5 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                    value.verticalDensity === opt.id
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">
              Margen izquierdo
            </label>
            <select
              value={value.marginLeftMm}
              onChange={(e) =>
                update({ marginLeftMm: Number(e.target.value) as PaperMarginMm })
              }
              className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 tabular-nums"
            >
              {PAPER_MARGIN_OPTIONS.map((mm) => (
                <option key={mm} value={mm}>
                  {mm} mm
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">
              Margen derecho
            </label>
            <select
              value={value.marginRightMm}
              onChange={(e) =>
                update({ marginRightMm: Number(e.target.value) as PaperMarginMm })
              }
              className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 tabular-nums"
            >
              {PAPER_MARGIN_OPTIONS.map((mm) => (
                <option key={mm} value={mm}>
                  {mm} mm
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">
              Escala / reducción del ticket
            </label>
            <select
              value={value.scalePercent}
              onChange={(e) =>
                update({ scalePercent: Number(e.target.value) as TicketScalePercent })
              }
              className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 tabular-nums"
            >
              {TICKET_SCALE_OPTIONS.map((pct) => (
                <option key={pct} value={pct}>
                  {pct === 100 ? '100% (Normal)' : `${pct}%${pct < 100 ? ' (Más compacto)' : ' (Más grande)'}`}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div>
        <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
          1. Tono / grosor de tinta
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {PRINT_TONE_OPTIONS.map((opt) => {
            const active = value.toneLevel === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => update({ toneLevel: opt.id })}
                className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                  active
                    ? 'bg-orange-600 border-orange-600 text-white'
                    : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    active ? 'text-orange-100' : 'text-slate-500'
                  }`}
                >
                  {opt.hint}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            2. Tipo de letra
          </label>
          <select
            value={value.fontStyle}
            onChange={(e) =>
              update({ fontStyle: e.target.value as PrintToneSettings['fontStyle'] })
            }
            className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
          >
            {PRINT_FONT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-700 mb-1">
            3. Tamaño de textos pequeños
          </div>
          <div className="grid grid-cols-5 gap-1">
            {PRINT_SIZE_OPTIONS.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => update({ baseSize: sz })}
                className={`py-1.5 text-xs font-semibold rounded-md border tabular-nums transition-colors ${
                  value.baseSize === sz
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <div className="text-[11px] font-semibold text-slate-700 mb-1">
              4. Separación
            </div>
            <button
              type="button"
              onClick={() =>
                update({
                  letterSpacing: value.letterSpacing === 'normal' ? 'amplio' : 'normal',
                })
              }
              className={`w-full py-1.5 px-2 text-xs font-semibold rounded-md border transition-colors ${
                value.letterSpacing === 'amplio'
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {value.letterSpacing === 'amplio' ? 'Amplia' : 'Normal'}
            </button>
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-700 mb-1">
              5. Líneas / Logo
            </div>
            <button
              type="button"
              onClick={() =>
                update({
                  lineStrength: value.lineStrength === 'normal' ? 'fuerte' : 'normal',
                })
              }
              className={`w-full py-1.5 px-2 text-xs font-semibold rounded-md border transition-colors ${
                value.lineStrength === 'fuerte'
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {value.lineStrength === 'fuerte' ? 'Máximo' : 'Estándar'}
            </button>
          </div>
        </div>
      </div>

      {showLiveSample && (
        <div className="pt-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 mb-1.5">
            <span>Vista previa real en papel ({paperWidth}):</span>
            <span className="font-normal text-slate-500">
              El borde exterior representa el rollo físico
            </span>
          </div>
          <div className="p-3 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto">
            <div
              className={`mx-auto bg-white border border-black/40 text-black ${
                paperWidth === '58mm' ? 'w-[58mm] print-58mm' : 'w-[80mm]'
              } ${getTicketToneClasses(value)}`}
            >
              <div className="print-copy border-r border-dashed border-orange-300">
                <div className="text-center ticket-divider pb-1.5 mb-1.5">
                  <div className="ticket-title">DELIVERY</div>
                  <div className="flex justify-between ticket-detail pt-1 ticket-top-divider mt-1">
                    <span>Fecha: 12-12-2026</span>
                    <span>Hora: 12:30</span>
                  </div>
                </div>
                <div className="ticket-divider pb-1.5 mb-1.5 space-y-0.5 ticket-detail">
                  <div className="flex justify-between gap-2">
                    <span>Modalidad:</span>
                    <span>Delivery</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Cliente:</span>
                    <span>Ticket de Prueba</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Pago:</span>
                    <span>Efectivo</span>
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between ticket-detail">
                    <span>CANT / PLATILLO</span>
                    <span>IMPORTE</span>
                  </div>
                  <div className="flex justify-between gap-2 ticket-item">
                    <span>2x Platillo de Prueba</span>
                    <span className="shrink-0">$15.800</span>
                  </div>
                  <div className="ticket-detail pl-3">* Sin cebolla, salsa aparte</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
