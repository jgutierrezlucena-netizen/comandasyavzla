import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Printer, Scissors, Settings2, SlidersHorizontal, X } from 'lucide-react';
import {
  CashSession,
  PrinterConfig,
  RestaurantConfig,
  formatCurrency,
  formatFolio,
  formatOrderChannel,
} from '../types';
import { ShiftMetrics } from '../services/restaurantService';
import { getRestaurantInitials } from '../utils/logoImage';
import {
  buildArqueoEscPosBytes,
  getAuthorizedSerialCount,
  getAuthorizedUsbCount,
  injectThermalPageSize,
  isEmbeddedInIframe,
  isWebSerialSupported,
  isWebUsbSupported,
  isWebUsbVerified,
  sendEscPosDirect,
} from '../utils/escposPrinter';
import {
  PrintToneSettings,
  getTicketToneClasses,
  loadPrintToneSettings,
  subscribePrintToneSettings,
} from '../utils/printToneSettings';
import { PrintToneConfigurator } from './PrintToneConfigurator';
import {
  QzTraySettings,
  buildArqueoQzTicketText,
  loadQzTraySettings,
  printRawTicketWithQzTray,
  printVisualTicketWithQzTray,
  renderTicketElementToEscPosHex,
  subscribeQzTraySettings,
} from '../utils/qzTrayPrinter';

interface ArqueoPrintModalProps {
  session: CashSession;
  metrics: ShiftMetrics;
  restaurant: RestaurantConfig;
  logoUrl?: string;
  printers?: PrinterConfig[];
  onOpenPrinterSettings?: () => void;
  onClose: () => void;
}

function formatDateTime(ts?: { toDate: () => Date }): string {
  const date = ts ? ts.toDate() : new Date();
  return date.toLocaleString('es-CL', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildArqueoWhatsappText(
  session: CashSession,
  metrics: ShiftMetrics,
  restaurant: RestaurantConfig
): string {
  const isClosed = session.status === 'closed';
  const openedAt = formatDateTime(session.createdAt);
  const closedAt = isClosed ? formatDateTime(session.updatedAt) : 'En curso (Corte parcial)';

  const channelLines =
    metrics.channelBreakdown.length > 0
      ? metrics.channelBreakdown
          .map((c) => `  - ${formatOrderChannel(c.channel)} (${c.count}): ${formatCurrency(c.amount)}`)
          .join('\n')
      : '  Sin ventas registradas';

  const deliveryLines =
    metrics.deliveryOrders && metrics.deliveryOrders.length > 0
      ? [
          `CONTEO DELIVERY (${metrics.deliveryOrdersCount} pedidos - Total Envíos: ${formatCurrency(metrics.deliveryOrdersTotal)}):`,
          ...metrics.deliveryOrders.map(
            (d) =>
              `  - Comanda ${formatFolio(d.folio)}: ${formatCurrency(d.deliveryFee)} (${d.customerName}${
                d.status === 'cancelled' ? ' - CANCELADA' : ''
              })`
          ),
        ].join('\n')
      : `CONTEO DELIVERY: 0 pedidos (${formatCurrency(0)})`;

  const movementLines =
    session.movements.length > 0
      ? session.movements
          .map(
            (m) =>
              `  - [${m.timeLabel}] ${m.type === 'in' ? '+' : '-'}${formatCurrency(m.amount)} (${m.reason})`
          )
          .join('\n')
      : '  Sin movimientos manuales';

  const diffLabel =
    session.difference === 0
      ? 'Cuadrado ($0)'
      : session.difference > 0
      ? `Sobrante (+${formatCurrency(session.difference)})`
      : `Faltante (${formatCurrency(session.difference)})`;

  return [
    `${isClosed ? 'CIERRE DE CAJA' : 'ARQUEO PARCIAL'} #${String(session.sessionNumber).padStart(3, '0')} - ${restaurant.name}`,
    `Responsable: ${session.cashierName}`,
    `Apertura: ${openedAt}`,
    `Cierre: ${closedAt}`,
    '--------------------------------',
    `VENTAS DEL TURNO (${metrics.ordersCount} comandas): ${formatCurrency(metrics.totalSales)}`,
    `  - Venta platillos: ${formatCurrency(metrics.foodSales)}`,
    `  - Monto de envíos (Delivery): ${formatCurrency(metrics.deliveryFeesTotal)}`,
    `Canceladas (${metrics.cancelledCount}): ${formatCurrency(metrics.cancelledTotal)}`,
    '--------------------------------',
    'POR FORMA DE PAGO:',
    `  Efectivo: ${formatCurrency(metrics.cashSales)}`,
    `  Tarjeta al recibir: ${formatCurrency(metrics.cardSales)}`,
    `  Transferencia: ${formatCurrency(metrics.transferSales)}`,
    `  Pagado en App: ${formatCurrency(metrics.appSales)}`,
    '--------------------------------',
    'POR CANAL:',
    channelLines,
    '--------------------------------',
    deliveryLines,
    '--------------------------------',
    'MOVIMIENTOS DE CAJA:',
    movementLines,
    '--------------------------------',
    `Fondo inicial: ${formatCurrency(session.openingAmount)}`,
    `+ Ventas efectivo: ${formatCurrency(metrics.cashSales)}`,
    `+ Ingresos manuales: ${formatCurrency(session.extraCashIn)}`,
    `- Retiros / Gastos: ${formatCurrency(session.extraCashOut)}`,
    `EFECTIVO ESPERADO: ${formatCurrency(metrics.expectedCash)}`,
    isClosed ? `EFECTIVO CONTADO: ${formatCurrency(session.countedCash)}` : '',
    isClosed ? `DIFERENCIA: ${diffLabel}` : '',
    session.closingNotes ? `Notas cierre: ${session.closingNotes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function ArqueoPrintModal({
  session,
  metrics,
  restaurant,
  logoUrl,
  printers = [],
  onOpenPrinterSettings,
  onClose,
}: ArqueoPrintModalProps) {
  const [copied, setCopied] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [printingDirect, setPrintingDirect] = useState(false);
  const [printingQz, setPrintingQz] = useState(false);
  const [printStatus, setPrintStatus] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);
  const [pairedSerialCount, setPairedSerialCount] = useState(0);
  const [pairedUsbCount, setPairedUsbCount] = useState(0);
  const [tone, setTone] = useState<PrintToneSettings>(() => loadPrintToneSettings());
  const [qzSettings, setQzSettings] = useState<QzTraySettings>(() => loadQzTraySettings());
  const [showToneEditor, setShowToneEditor] = useState(false);
  const [showDirectGuide, setShowDirectGuide] = useState(false);
  const ticketPreviewRef = useRef<HTMLDivElement | null>(null);

  const inIframe = isEmbeddedInIframe();
  const serialSupported = isWebSerialSupported();
  const usbSupported = isWebUsbSupported();
  const directHardwareSupported = serialSupported || usbSupported;
  const verifiedUsb = pairedUsbCount > 0 && isWebUsbVerified();
  const pairedCount = pairedSerialCount + (verifiedUsb ? pairedUsbCount : 0);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoUrl]);

  useEffect(() => {
    if (!directHardwareSupported) return;
    void Promise.all([getAuthorizedSerialCount(), getAuthorizedUsbCount()]).then(
      ([sCount, uCount]) => {
        setPairedSerialCount(sCount);
        setPairedUsbCount(uCount);
      }
    );
  }, [directHardwareSupported]);

  useEffect(() => {
    const unsubTone = subscribePrintToneSettings(setTone);
    const unsubQz = subscribeQzTraySettings(setQzSettings);
    return () => {
      unsubTone();
      unsubQz();
    };
  }, []);

  const activePrinters = useMemo(() => printers.filter((p) => p.active), [printers]);

  const [selectedPrinterId, setSelectedPrinterId] = useState<string>(() => {
    const match =
      activePrinters.find((p) => p.role === 'Reparto / Caja') ||
      activePrinters.find((p) => p.role === 'Ambas') ||
      activePrinters[0];
    return match?.id || '';
  });

  useEffect(() => {
    if (activePrinters.length === 0) {
      setSelectedPrinterId('');
      return;
    }
    if (!activePrinters.some((p) => p.id === selectedPrinterId)) {
      const match =
        activePrinters.find((p) => p.role === 'Reparto / Caja') ||
        activePrinters.find((p) => p.role === 'Ambas') ||
        activePrinters[0];
      if (match) setSelectedPrinterId(match.id);
    }
  }, [activePrinters, selectedPrinterId]);

  const selectedPrinter = useMemo(
    () => activePrinters.find((p) => p.id === selectedPrinterId) || null,
    [activePrinters, selectedPrinterId]
  );

  const paperWidth = selectedPrinter?.paperWidth || '80mm';
  const fontSizeMode = selectedPrinter?.fontSize || 'normal';
  const shouldShowLogo = selectedPrinter ? selectedPrinter.showLogo : true;
  const autoCut = selectedPrinter ? selectedPrinter.autoCut : true;
  const isClosed = session.status === 'closed';
  const turnoStr = `#${String(session.sessionNumber).padStart(3, '0')}`;

  const triggerWindowPrint = (preserveErrorStatus = false) => {
    if (!preserveErrorStatus) {
      setPrintStatus(null);
    }
    const cleanup = injectThermalPageSize(paperWidth);
    let printTriggered = false;
    let cleanedUp = false;

    const runCleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      cleanup();
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };

    const onBeforePrint = () => {
      printTriggered = true;
    };
    const onAfterPrint = () => {
      runCleanup();
    };

    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);

    try {
      window.print();
    } catch {
      printTriggered = false;
    }

    window.setTimeout(() => {
      if (!printTriggered) {
        if (!preserveErrorStatus) {
          setPrintStatus({
            type: 'err',
            message: inIframe
              ? 'Esta vista previa incrustada bloqueó la impresión directa. Abre la app desde tu acceso directo de escritorio o con Ctrl + P.'
              : 'El navegador no abrió el cuadro de impresión. Presiona "Imprimir y cortar" o Ctrl + P.',
          });
        }
        runCleanup();
      }
    }, 250);

    window.setTimeout(runCleanup, 60000);
  };

  const handlePrint = async () => {
    if (!qzSettings.enabled) {
      triggerWindowPrint(false);
      return;
    }

    setPrintStatus(null);
    setPrintingQz(true);
    try {
      if (qzSettings.visualMode) {
        if (!ticketPreviewRef.current) {
          throw new Error('No se encontró la vista previa del arqueo para rasterizar.');
        }
        const hexPayload = await renderTicketElementToEscPosHex({
          element: ticketPreviewRef.current,
          paperWidth,
          tone,
          autoCut,
        });
        const { printerUsed } = await printVisualTicketWithQzTray({
          printerName: qzSettings.printerName,
          hexPayload,
          copies: 1,
          jobName: `Arqueo ${turnoStr}`,
        });
        setPrintStatus({
          type: 'ok',
          message: `Arqueo impreso con diseño visual en "${printerUsed}" con QZ Tray.`,
        });
      } else {
        const rawPayload = buildArqueoQzTicketText({
          session,
          metrics,
          restaurant,
          autoCut,
        });
        const { printerUsed } = await printRawTicketWithQzTray({
          printerName: qzSettings.printerName,
          rawPayload,
          copies: 1,
          jobName: `Arqueo ${turnoStr}`,
        });
        setPrintStatus({
          type: 'ok',
          message: `Arqueo impreso directo en "${printerUsed}" con QZ Tray.`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo conectar con QZ Tray.';
      setPrintStatus({
        type: 'err',
        message: `${msg} Se usó el cuadro de impresión estándar como respaldo.`,
      });
      triggerWindowPrint(true);
    } finally {
      setPrintingQz(false);
    }
  };

  const handleDirectEscPosPrint = async (
    preferredMode: 'auto' | 'usb' | 'serial' = 'auto'
  ) => {
    setPrintStatus(null);
    setPrintingDirect(true);
    try {
      const bytes = await buildArqueoEscPosBytes({
        session,
        metrics,
        restaurant,
        logoUrl: logoFailed ? '' : logoUrl,
        printer: selectedPrinter,
        tone,
      });
      await sendEscPosDirect(bytes, { preferredMode });
      const [sCount, uCount] = await Promise.all([
        getAuthorizedSerialCount(),
        getAuthorizedUsbCount(),
      ]);
      setPairedSerialCount(sCount);
      setPairedUsbCount(uCount);
      setPrintStatus({
        type: 'ok',
        message: autoCut
          ? 'Arqueo impreso y papel cortado.'
          : 'Arqueo impreso directamente por USB/Serie.',
      });
    } catch (err) {
      const [sCount, uCount] = await Promise.all([
        getAuthorizedSerialCount(),
        getAuthorizedUsbCount(),
      ]);
      setPairedSerialCount(sCount);
      setPairedUsbCount(uCount);
      const msg = err instanceof Error ? err.message : 'No se pudo imprimir por USB/Serie.';
      setPrintStatus({ type: 'err', message: msg });
    } finally {
      setPrintingDirect(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        buildArqueoWhatsappText(session, metrics, restaurant)
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Silencioso si el navegador bloquea el portapapeles
    }
  };

  const toneClasses = getTicketToneClasses(tone);

  const renderArqueoContent = () => (
    <div
      className={`print-copy ${paperWidth === '58mm' ? 'p-3.5' : 'p-4'} ${
        autoCut ? 'print-cut-feed' : ''
      }`}
    >
      <div className="text-center ticket-divider pb-3 mb-3">
        {shouldShowLogo &&
          (logoUrl && !logoFailed ? (
            <img
              src={logoUrl}
              alt={`Logo de ${restaurant.name}`}
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className={`w-auto mx-auto mb-2 object-contain ${
                paperWidth === '58mm'
                  ? 'max-h-12 max-w-[120px]'
                  : 'max-h-16 max-w-[160px]'
              }`}
            />
          ) : (
            <div className="inline-flex items-center justify-center w-11 h-11 mx-auto mb-2 border-2 border-black rounded-lg ticket-title tracking-wider text-black">
              {getRestaurantInitials(restaurant.name)}
            </div>
          ))}
        <div className="ticket-title tracking-tight text-black">
          {restaurant.name}
        </div>
        {restaurant.phone && (
          <div className="ticket-detail text-black">
            Tel: {restaurant.phone}
          </div>
        )}
        <div className="mt-2 ticket-title tracking-wide text-black">
          {isClosed ? 'CIERRE DE CAJA (CORTE Z)' : 'ARQUEO PARCIAL (CORTE X)'}
        </div>
        <div className="ticket-folio tabular-nums mt-0.5 text-black">
          Turno {turnoStr}
        </div>
      </div>

      <div className="ticket-divider pb-3 mb-3 space-y-1 ticket-detail text-black">
        <div className="flex justify-between gap-2">
          <span>Cajero/Turno:</span>
          <span className="text-right">{session.cashierName}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Apertura:</span>
          <span className="tabular-nums text-right">
            {formatDateTime(session.createdAt)}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span>{isClosed ? 'Cierre:' : 'Emitido:'}</span>
          <span className="tabular-nums text-right">
            {isClosed ? formatDateTime(session.updatedAt) : formatDateTime()}
          </span>
        </div>
      </div>

      <div className="ticket-divider pb-3 mb-3 space-y-1 ticket-detail text-black">
        <div className="mb-1">RESUMEN DE VENTAS</div>
        <div className="flex justify-between">
          <span>Comandas válidas:</span>
          <span className="tabular-nums">{metrics.ordersCount}</span>
        </div>
        <div className="flex justify-between">
          <span>Venta platillos:</span>
          <span className="tabular-nums">{formatCurrency(metrics.foodSales)}</span>
        </div>
        <div className="flex justify-between">
          <span>Monto de envíos:</span>
          <span className="tabular-nums">{formatCurrency(metrics.deliveryFeesTotal)}</span>
        </div>
        <div className="flex justify-between">
          <span>Comandas canceladas:</span>
          <span className="tabular-nums">
            {metrics.cancelledCount} ({formatCurrency(metrics.cancelledTotal)})
          </span>
        </div>
        <div className="flex justify-between ticket-title pt-1 ticket-top-divider">
          <span>VENTA TOTAL:</span>
          <span className="tabular-nums">{formatCurrency(metrics.totalSales)}</span>
        </div>
      </div>

      <div className="ticket-divider pb-3 mb-3 space-y-1 ticket-detail text-black">
        <div className="mb-1">POR FORMA DE PAGO</div>
        <div className="flex justify-between">
          <span>Efectivo:</span>
          <span className="tabular-nums">
            {formatCurrency(metrics.cashSales)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Tarjeta al recibir:</span>
          <span className="tabular-nums">
            {formatCurrency(metrics.cardSales)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Transferencia:</span>
          <span className="tabular-nums">
            {formatCurrency(metrics.transferSales)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Pagado en App:</span>
          <span className="tabular-nums">
            {formatCurrency(metrics.appSales)}
          </span>
        </div>
      </div>

      {metrics.channelBreakdown.length > 0 && (
        <div className="ticket-divider pb-3 mb-3 space-y-1 ticket-detail text-black">
          <div className="mb-1">POR CANAL DELIVERY</div>
          {metrics.channelBreakdown.map((ch) => (
            <div key={ch.channel} className="flex justify-between gap-2">
              <span className="truncate">
                {formatOrderChannel(ch.channel)} ({ch.count})
              </span>
              <span className="tabular-nums shrink-0">
                {formatCurrency(ch.amount)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="ticket-divider pb-3 mb-3 space-y-1 ticket-detail text-black">
        <div className="flex justify-between items-center mb-1 font-bold">
          <span>CONTEO DELIVERY ({metrics.deliveryOrdersCount})</span>
          <span className="tabular-nums">{formatCurrency(metrics.deliveryOrdersTotal)}</span>
        </div>
        {metrics.deliveryOrders && metrics.deliveryOrders.length > 0 ? (
          metrics.deliveryOrders.map((d) => (
            <div key={d.id} className="flex justify-between gap-1 text-[11px]">
              <span className="truncate">
                {formatFolio(d.folio)} {d.customerName}
                {d.status === 'cancelled' ? ' (Canc)' : ''}
              </span>
              <span className="tabular-nums shrink-0 font-medium">
                {formatCurrency(d.deliveryFee)}
              </span>
            </div>
          ))
        ) : (
          <div className="text-[11px] text-gray-500">Sin pedidos delivery</div>
        )}
      </div>

      {session.movements.length > 0 && (
        <div className="ticket-divider pb-3 mb-3 space-y-1 ticket-detail text-black">
          <div className="mb-1">MOVIMIENTOS DE EFECTIVO</div>
          {session.movements.map((m) => (
            <div key={m.id} className="flex justify-between gap-2 ticket-detail">
              <span className="truncate">
                {m.timeLabel} · {m.reason}
              </span>
              <span className="tabular-nums shrink-0">
                {m.type === 'in' ? '+' : '-'}
                {formatCurrency(m.amount)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1 ticket-detail text-black">
        <div className="mb-1">CUADRE DE EFECTIVO EN CAJA</div>
        <div className="flex justify-between">
          <span>Fondo inicial:</span>
          <span className="tabular-nums">
            {formatCurrency(session.openingAmount)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>+ Ventas efectivo:</span>
          <span className="tabular-nums">
            {formatCurrency(metrics.cashSales)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>+ Ingresos caja:</span>
          <span className="tabular-nums">
            {formatCurrency(session.extraCashIn)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>- Retiros / gastos:</span>
          <span className="tabular-nums">
            {formatCurrency(session.extraCashOut)}
          </span>
        </div>
        <div className="flex justify-between pt-1 ticket-top-divider">
          <span>EFECTIVO ESPERADO:</span>
          <span className="tabular-nums">{formatCurrency(metrics.expectedCash)}</span>
        </div>

        {isClosed && (
          <>
            <div className="flex justify-between">
              <span>EFECTIVO CONTADO:</span>
              <span className="tabular-nums">{formatCurrency(session.countedCash)}</span>
            </div>
            <div className="flex justify-between ticket-title pt-1 ticket-top-divider">
              <span>DIFERENCIA:</span>
              <span className="tabular-nums">
                {session.difference > 0 ? '+' : ''}
                {formatCurrency(session.difference)}
              </span>
            </div>
            <div className="text-center ticket-detail pt-1">
              {session.difference === 0
                ? 'CAJA CUADRADA'
                : session.difference > 0
                ? 'SOBRANTE EN CAJA'
                : 'FALTANTE EN CAJA'}
            </div>
          </>
        )}

        {(session.openingNotes || session.closingNotes) && (
          <div className="pt-2 mt-2 ticket-top-divider ticket-detail space-y-1">
            {session.openingNotes && (
              <div>Obs. apertura: {session.openingNotes}</div>
            )}
            {session.closingNotes && (
              <div>Obs. cierre: {session.closingNotes}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            id="print-sheet-root"
            className={`${toneClasses} ${
              paperWidth === '58mm' ? 'print-58mm' : ''
            }`}
          >
            {renderArqueoContent()}
          </div>,
          document.body
        )}

      <div
        className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="arqueo-modal-title"
      >
        <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden my-auto">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h2 id="arqueo-modal-title" className="text-base font-semibold text-slate-900">
                {isClosed ? `Cierre de Caja ${turnoStr}` : `Arqueo Parcial ${turnoStr}`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {session.cashierName} · {metrics.ordersCount} pedidos válidos
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ticket de arqueo"
              className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 pt-4 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              {activePrinters.length > 0 ? (
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <label
                    htmlFor="arqueo-printer-select"
                    className="text-[11px] font-semibold text-slate-700 whitespace-nowrap"
                  >
                    Impresora:
                  </label>
                  <select
                    id="arqueo-printer-select"
                    value={selectedPrinterId}
                    onChange={(e) => setSelectedPrinterId(e.target.value)}
                    className="flex-1 min-w-0 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-orange-500"
                  >
                    {activePrinters.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.paperWidth} · {p.autoCut ? 'Con corte' : 'Sin corte'})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <span className="text-[11px] text-slate-600">
                  Estándar 80 mm nítido
                </span>
              )}
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowToneEditor((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                    showToneEditor
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Papel y letras
                </button>
                {onOpenPrinterSettings && (
                  <button
                    type="button"
                    onClick={onOpenPrinterSettings}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-orange-600" />
                    Configurar impresora
                  </button>
                )}
              </div>
            </div>

            {showToneEditor && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <PrintToneConfigurator
                  value={tone}
                  onChange={setTone}
                  paperWidth={paperWidth}
                  compact
                />
              </div>
            )}
          </div>

          <div className="p-5 bg-slate-50 max-h-[55vh] overflow-y-auto">
            <div
              ref={ticketPreviewRef}
              className={`mx-auto bg-white border border-black/40 rounded-lg overflow-hidden ${toneClasses} ${
                paperWidth === '58mm'
                  ? 'w-[58mm] max-w-full print-58mm'
                  : 'w-[80mm] max-w-full'
              }`}
            >
              {renderArqueoContent()}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 px-5 py-4 bg-white border-t border-slate-200">
            {printStatus && (
              <div
                className={`p-2.5 rounded-lg text-xs border space-y-2 ${
                  printStatus.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <div>{printStatus.message}</div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span>
                {selectedPrinter
                  ? `${selectedPrinter.brand}${selectedPrinter.model ? ` ${selectedPrinter.model}` : ''} · ${paperWidth} · ${autoCut ? 'Corte activado' : 'Sin corte'}`
                  : 'Estándar 80 mm nítido'}
              </span>
              {qzSettings.enabled ? (
                <span className="font-semibold text-emerald-700">
                  QZ Tray activo: {qzSettings.printerName || 'Predeterminada'} (
                  {qzSettings.visualMode
                    ? paperWidth === '58mm'
                      ? 'Diseño visual 384px'
                      : 'Diseño visual 576px'
                    : 'Texto 48 col'}
                  )
                </span>
              ) : directHardwareSupported && pairedCount > 0 ? (
                <span className="font-semibold text-emerald-700">
                  {pairedSerialCount > 0
                    ? 'Puerto COM/Serie listo (imprime directo sin ventana)'
                    : 'Impresora WebUSB lista (imprime directo sin ventana)'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowDirectGuide((prev) => !prev)}
                  className="text-[11px] font-semibold text-orange-700 hover:underline text-left"
                >
                  {showDirectGuide
                    ? 'Ocultar ayuda de impresión directa'
                    : '¿Por qué abre la ventana de Chrome? Imprimir sin ventana'}
                </button>
              )}
            </div>

            {showDirectGuide && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-950 space-y-2 leading-relaxed">
                <div className="font-semibold">
                  Cómo imprimir directo desde ComandaYa sin ventana previa de Chrome:
                </div>
                <div>
                  En Windows con driver <strong>POS-80</strong>: pon POS-80 como predeterminada y abre Chrome con <code className="px-1 py-0.5 bg-white border border-amber-300 rounded font-mono font-semibold">--kiosk-printing</code> en el acceso directo (Propiedades → Destino), luego toca el botón naranja <strong>Imprimir y cortar</strong>.
                </div>
                {directHardwareSupported && pairedCount === 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDirectEscPosPrint('auto')}
                      disabled={printingDirect}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 disabled:opacity-60 rounded-md"
                    >
                      Probar USB sin driver
                    </button>
                    {serialSupported && (
                      <button
                        type="button"
                        onClick={() => handleDirectEscPosPrint('serial')}
                        disabled={printingDirect}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 disabled:opacity-60 rounded-md"
                      >
                        Probar COM / Serie
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copiado' : 'Copiar resumen'}
              </button>
              {directHardwareSupported && pairedCount > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Driver PC
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDirectEscPosPrint('auto')}
                    disabled={printingDirect}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Scissors className="w-4 h-4" />
                    {printingDirect ? 'Imprimiendo...' : 'Imprimir directo'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={printingQz}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  {printingQz
                    ? 'Enviando a QZ Tray...'
                    : autoCut
                    ? 'Imprimir y cortar'
                    : 'Imprimir arqueo'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
