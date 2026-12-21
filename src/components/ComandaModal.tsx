import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  ImagePlus,
  MessageCircle,
  Printer,
  Scissors,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DeliveryOrder,
  ORDER_STATUS_META,
  PrinterConfig,
  RestaurantConfig,
  formatCurrency,
  formatFolio,
  formatOrderChannel,
} from '../types';
import { saveRestaurantLogo } from '../services/restaurantService';
import { getRestaurantInitials, optimizeLogoImage } from '../utils/logoImage';
import {
  buildOrderEscPosBytes,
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
  loadAutoPrintOnOrder,
  loadPrintToneSettings,
  saveAutoPrintOnOrder,
  subscribeAutoPrintOnOrder,
  subscribePrintToneSettings,
} from '../utils/printToneSettings';
import { PrintToneConfigurator } from './PrintToneConfigurator';
import {
  QzTraySettings,
  buildOrderQzTicketText,
  loadQzTraySettings,
  printRawTicketWithQzTray,
  printVisualTicketWithQzTray,
  renderTicketElementToEscPosHex,
  subscribeQzTraySettings,
} from '../utils/qzTrayPrinter';

interface ComandaModalProps {
  uid?: string;
  order: DeliveryOrder;
  restaurant: RestaurantConfig;
  logoUrl?: string;
  printers?: PrinterConfig[];
  initialPrinterId?: string;
  autoPrintOnMount?: boolean;
  onOpenPrinterSettings?: () => void;
  onClose: () => void;
}

type TicketTab = 'completa' | 'cocina' | 'reparto';

function formatOrderDateTime(order: DeliveryOrder): {
  dateStr: string;
  timeStr: string;
} {
  const date = order.createdAt ? order.createdAt.toDate() : new Date();
  const dateStr = date.toLocaleDateString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeStr = date.toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return { dateStr, timeStr };
}

function buildWhatsappText(
  order: DeliveryOrder,
  restaurant: RestaurantConfig,
  mode: TicketTab
): string {
  const { dateStr, timeStr } = formatOrderDateTime(order);
  const includeDeliveryAndPrices = mode === 'reparto' || mode === 'completa';
  const itemsLines = order.items
    .map(
      (it) =>
        `${it.quantity}x ${it.name}${includeDeliveryAndPrices ? ` (${formatCurrency(it.subtotal)})` : ''}${
          it.notes ? `\n   Nota: ${it.notes}` : ''
        }`
    )
    .join('\n');

  const channelLabel = formatOrderChannel(order.channel);
  const isPickup = channelLabel === 'Retiro en Local';
  const deliveryLabel = isPickup ? 'RETIRO' : 'DELIVERY';

  if (mode === 'cocina') {
    return [
      `COMANDA COCINA - ${restaurant.name}`,
      `Fecha: ${dateStr} | Hora: ${timeStr}`,
      `Modalidad: ${channelLabel}`,
      `Cliente: ${order.customerName}`,
      `Pago: ${order.paymentMethod}`,
      '--------------------------------',
      itemsLines,
      order.kitchenNotes ? `--------------------------------\nNOTAS COCINA: ${order.kitchenNotes}` : '',
      '--------------------------------',
      deliveryLabel,
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `${deliveryLabel} - ${restaurant.name}`,
    `Fecha: ${dateStr} | Hora: ${timeStr}`,
    `Modalidad: ${channelLabel}`,
    `Cliente: ${order.customerName}`,
    order.customerPhone ? `Teléfono: ${order.customerPhone}` : '',
    !isPickup && order.deliveryAddress ? `Dirección: ${order.deliveryAddress}` : '',
    !isPickup && order.deliveryReference ? `Referencias: ${order.deliveryReference}` : '',
    !isPickup && order.driverName ? `Repartidor: ${order.driverName}` : '',
    '--------------------------------',
    itemsLines,
    order.kitchenNotes ? `--------------------------------\nNOTAS COCINA: ${order.kitchenNotes}` : '',
    '--------------------------------',
    `TOTAL: ${formatCurrency(order.total)}`,
    `Pago: ${order.paymentMethod}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function ComandaModal({
  uid,
  order,
  restaurant,
  logoUrl,
  printers = [],
  initialPrinterId,
  autoPrintOnMount = false,
  onOpenPrinterSettings,
  onClose,
}: ComandaModalProps) {
  const [ticketTab, setTicketTab] = useState<TicketTab>('completa');
  const [logoFailed, setLogoFailed] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const [printingDirect, setPrintingDirect] = useState(false);
  const [printingQz, setPrintingQz] = useState(false);
  const [printStatus, setPrintStatus] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);
  const [pairedSerialCount, setPairedSerialCount] = useState(0);
  const [pairedUsbCount, setPairedUsbCount] = useState(0);
  const [hardwareReady, setHardwareReady] = useState(() => !(isWebSerialSupported() || isWebUsbSupported()));
  const [tone, setTone] = useState<PrintToneSettings>(() => loadPrintToneSettings());
  const [autoPrintEnabled, setAutoPrintEnabled] = useState<boolean>(() => loadAutoPrintOnOrder());
  const [qzSettings, setQzSettings] = useState<QzTraySettings>(() => loadQzTraySettings());
  const [showToneEditor, setShowToneEditor] = useState(false);
  const [showDirectGuide, setShowDirectGuide] = useState(false);
  const [copiedKioskFlag, setCopiedKioskFlag] = useState(false);
  const autoPrintFiredRef = useRef(false);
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
    if (!directHardwareSupported) {
      setHardwareReady(true);
      return;
    }
    let cancelled = false;
    void Promise.all([getAuthorizedSerialCount(), getAuthorizedUsbCount()]).then(
      ([sCount, uCount]) => {
        if (cancelled) return;
        setPairedSerialCount(sCount);
        setPairedUsbCount(uCount);
        setHardwareReady(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [directHardwareSupported]);

  useEffect(() => {
    const unsubTone = subscribePrintToneSettings(setTone);
    const unsubAuto = subscribeAutoPrintOnOrder(setAutoPrintEnabled);
    const unsubQz = subscribeQzTraySettings(setQzSettings);
    return () => {
      unsubTone();
      unsubAuto();
      unsubQz();
    };
  }, []);

  const activePrinters = useMemo(() => printers.filter((p) => p.active), [printers]);

  const [selectedPrinterId, setSelectedPrinterId] = useState<string>(() => {
    if (initialPrinterId) return initialPrinterId;
    const kitchenMatch = activePrinters.find(
      (p) => p.role === 'Cocina' || p.role === 'Ambas'
    );
    return kitchenMatch?.id || activePrinters[0]?.id || '';
  });

  useEffect(() => {
    if (initialPrinterId) return;
    if (activePrinters.length === 0) {
      setSelectedPrinterId('');
      return;
    }
    const matching =
      ticketTab === 'completa'
        ? activePrinters.find((p) => p.role === 'Ambas') ||
          activePrinters.find((p) => p.role === 'Reparto / Caja') ||
          activePrinters.find((p) => p.role === 'Cocina') ||
          activePrinters[0]
        : activePrinters.find(
            (p) => p.role === (ticketTab === 'cocina' ? 'Cocina' : 'Reparto / Caja')
          ) ||
          activePrinters.find((p) => p.role === 'Ambas') ||
          activePrinters[0];
    if (matching) {
      setSelectedPrinterId(matching.id);
    }
  }, [ticketTab, activePrinters, initialPrinterId]);

  const selectedPrinter = useMemo(
    () => activePrinters.find((p) => p.id === selectedPrinterId) || null,
    [activePrinters, selectedPrinterId]
  );

  const paperWidth = selectedPrinter?.paperWidth || '80mm';
  const fontSizeMode = selectedPrinter?.fontSize || 'normal';
  const copies = Math.max(1, Math.min(5, selectedPrinter?.copies || 1));
  const shouldShowLogo = selectedPrinter ? selectedPrinter.showLogo : true;
  const autoCut = selectedPrinter ? selectedPrinter.autoCut : true;

  const isPickup = order.channel === 'Retiro en Local';
  const { dateStr, timeStr } = formatOrderDateTime(order);
  const folioStr = formatFolio(order.folio);
  const statusMeta = ORDER_STATUS_META[order.status];
  const localInitials = getRestaurantInitials(restaurant.name);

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
              : 'El navegador bloqueó la impresión automática. Presiona el botón "Imprimir y cortar" o Ctrl + P.',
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
          throw new Error('No se encontró la vista previa de la comanda para rasterizar.');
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
          copies,
          jobName: `Comanda ${folioStr}`,
        });
        setPrintStatus({
          type: 'ok',
          message: `Comanda impresa con diseño visual en "${printerUsed}" con QZ Tray (${copies} ${
            copies === 1 ? 'copia' : 'copias'
          }).`,
        });
      } else {
        const rawPayload = buildOrderQzTicketText({
          order,
          restaurant,
          mode: ticketTab,
          autoCut,
        });
        const { printerUsed } = await printRawTicketWithQzTray({
          printerName: qzSettings.printerName,
          rawPayload,
          copies,
          jobName: `Comanda ${folioStr}`,
        });
        setPrintStatus({
          type: 'ok',
          message: `Comanda impresa directo en "${printerUsed}" con QZ Tray (${copies} ${
            copies === 1 ? 'copia' : 'copias'
          }).`,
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
      const bytes = await buildOrderEscPosBytes({
        order,
        restaurant,
        mode: ticketTab,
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
          ? `Comanda impresa y papel cortado (${copies} ${copies === 1 ? 'copia' : 'copias'}).`
          : `Comanda impresa directamente (${copies} ${copies === 1 ? 'copia' : 'copias'}).`,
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

  useEffect(() => {
    if (!autoPrintOnMount || !hardwareReady || autoPrintFiredRef.current) return;
    autoPrintFiredRef.current = true;
    const timer = window.setTimeout(() => {
      if (directHardwareSupported && pairedCount > 0) {
        void handleDirectEscPosPrint('auto');
      } else {
        handlePrint();
      }
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrintOnMount, hardwareReady]);

  const handleQuickLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uid) return;
    setLogoError('');
    setUploadingLogo(true);
    try {
      const optimized = await optimizeLogoImage(file);
      await saveRestaurantLogo(uid, optimized);
      setLogoFailed(false);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'No se pudo subir el logo.');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };



  const handleCopyKioskFlag = async () => {
    try {
      await navigator.clipboard.writeText('--kiosk-printing');
      setCopiedKioskFlag(true);
      setTimeout(() => setCopiedKioskFlag(false), 2000);
    } catch {
      // Fallback silencioso
    }
  };

  const copyIndices = Array.from({ length: copies }, (_, idx) => idx);
  const showDeliveryAndPrices = ticketTab === 'completa' || ticketTab === 'reparto';

  const renderCopiesContent = (isPrintPortal: boolean) =>
    copyIndices.map((copyIdx) => (
      <div
        key={copyIdx}
        className={`print-copy ${paperWidth === '58mm' ? 'p-2.5' : 'p-3'} ${
          autoCut && copies > 1 && copyIdx < copies - 1 ? 'print-cut-feed' : ''
        } ${!isPrintPortal && copyIdx > 0 ? 'hidden' : ''}`}
      >
        <div className="text-center ticket-divider pb-1.5 mb-1.5">
          {shouldShowLogo &&
            (logoUrl && !logoFailed ? (
              <img
                src={logoUrl}
                alt={`Logo de ${restaurant.name}`}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className={`w-auto mx-auto mb-1 object-contain ${
                  paperWidth === '58mm'
                    ? 'max-h-10 max-w-[120px]'
                    : 'max-h-12 max-w-[150px]'
                }`}
              />
            ) : (
              <div className="inline-flex items-center justify-center w-10 h-10 mx-auto mb-1 border-2 border-black rounded-lg ticket-title tracking-wider text-black">
                {localInitials}
              </div>
            ))}
          <div className="ticket-title leading-tight tracking-tight text-black">
            {restaurant.name}
          </div>
          {restaurant.phone && (
            <div className="ticket-detail leading-tight text-black">
              Tel: {restaurant.phone}
            </div>
          )}
          <div className="mt-1 ticket-title leading-tight tracking-wide text-black">
            {ticketTab === 'cocina'
              ? 'COMANDA DE COCINA'
              : isPickup
              ? 'RETIRO'
              : 'DELIVERY'}
          </div>
          {copies > 1 && (
            <div className="ticket-detail text-black mt-0.5">
              Copia {copyIdx + 1} de {copies}
            </div>
          )}
          <div className="mt-1.5 pt-1 ticket-top-divider flex items-center justify-between ticket-detail text-black tabular-nums">
            <span>Fecha: {dateStr}</span>
            <span>Hora: {timeStr}</span>
          </div>
        </div>

        <div className="ticket-divider pb-1.5 mb-1.5 space-y-0.5 ticket-detail leading-snug text-black">
          <div className="flex justify-between gap-2">
            <span>Modalidad:</span>
            <span className="text-right">{formatOrderChannel(order.channel)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Cliente:</span>
            <span className="text-right">{order.customerName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Pago:</span>
            <span className="text-right">{order.paymentMethod}</span>
          </div>
          {showDeliveryAndPrices && (
            <>
              {order.customerPhone && (
                <div className="flex justify-between gap-2">
                  <span>Teléfono:</span>
                  <span className="tabular-nums text-right">
                    {order.customerPhone}
                  </span>
                </div>
              )}
              {!isPickup && (
                <>
                  <div className="pt-0.5">
                    <span>Dirección: </span>
                    <span className="text-black">{order.deliveryAddress}</span>
                    {order.deliveryReference && (
                      <div className="ticket-detail text-black">
                        Ref: {order.deliveryReference}
                      </div>
                    )}
                  </div>
                  {order.zoneName && order.zoneName !== 'Domicilio' && (
                    <div className="flex justify-between gap-2">
                      <span>Zona:</span>
                      <span className="text-right">{order.zoneName}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span>Repartidor:</span>
                    <span className="text-right">
                      {order.driverName || 'Por asignar'}
                    </span>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <div className="ticket-divider pb-1.5 mb-1.5 space-y-1 text-black">
          <div className="flex justify-between ticket-detail">
            <span>CANTIDAD</span>
            {showDeliveryAndPrices && <span>IMPORTE</span>}
          </div>
          {order.items.map((item, idx) => (
            <div key={`${item.itemId}_${idx}`} className="space-y-0.5">
              <div className="flex justify-between gap-2 items-start">
                <span className="leading-tight ticket-item">
                  <span className="tabular-nums">{item.quantity}x</span> {item.name}
                </span>
                {showDeliveryAndPrices && (
                  <span className="tabular-nums shrink-0 ticket-item leading-tight">
                    {formatCurrency(item.subtotal)}
                  </span>
                )}
              </div>
              {item.notes && (
                <div className="pl-3 ticket-detail leading-tight text-black">
                  * {item.notes}
                </div>
              )}
            </div>
          ))}
        </div>

        {order.kitchenNotes && (
          <div className="ticket-divider pb-1.5 mb-1.5 ticket-detail leading-tight text-black">
            <div>INDICACIONES DE COCINA:</div>
            <div className="mt-0.5 ticket-item leading-tight">{order.kitchenNotes}</div>
          </div>
        )}

        {showDeliveryAndPrices ? (
          <div className="space-y-0.5 ticket-detail leading-tight text-black">
            {order.deliveryFee > 0 && (
              <>
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span className="tabular-nums">{formatCurrency(order.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Costo de envío:</span>
                  <span className="tabular-nums">{formatCurrency(order.deliveryFee)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between ticket-title pt-1 ticket-top-divider">
              <span>TOTAL:</span>
              <span className="tabular-nums">{formatCurrency(order.total)}</span>
            </div>
          </div>
        ) : (
          <div className="text-center ticket-detail text-black">
            {isPickup ? 'RETIRO' : 'DELIVERY'}
          </div>
        )}
      </div>
    ));

  const toneClasses = getTicketToneClasses(tone);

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
            {renderCopiesContent(true)}
          </div>,
          document.body
        )}

      <div
        className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="comanda-modal-title"
      >
        <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden my-auto">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h2 id="comanda-modal-title" className="text-base font-semibold text-slate-900">
                Comanda {folioStr}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                {statusMeta.label} · {formatOrderChannel(order.channel)} · {dateStr} {timeStr}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana de comanda"
              className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 pt-4 space-y-2.5">
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTicketTab('completa')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  ticketTab === 'completa'
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Completa (1 hoja)
              </button>
              <button
                type="button"
                onClick={() => setTicketTab('cocina')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  ticketTab === 'cocina'
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Solo Cocina
              </button>
              <button
                type="button"
                onClick={() => setTicketTab('reparto')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  ticketTab === 'reparto'
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isPickup ? 'Solo Retiro' : 'Solo Reparto'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              {activePrinters.length > 0 ? (
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <label
                    htmlFor="modal-printer-select"
                    className="text-[11px] font-semibold text-slate-700 whitespace-nowrap"
                  >
                    Impresora:
                  </label>
                  <select
                    id="modal-printer-select"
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
                  Usando formato estándar 80 mm nítido con corte automático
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

            {uid && (
              <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <span className="text-[11px] text-slate-600">
                  {logoUrl && !logoFailed
                    ? 'Logo del local activo en comanda'
                    : 'Mostrando sello del local (puedes subir tu imagen)'}
                </span>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 hover:bg-orange-100 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0">
                  <ImagePlus className="w-3.5 h-3.5" />
                  {uploadingLogo ? 'Subiendo...' : logoUrl ? 'Cambiar logo' : 'Subir logo'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleQuickLogoUpload}
                    disabled={uploadingLogo}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            {logoError && (
              <div className="p-2 bg-red-50 border border-red-200 rounded-lg text-[11px] text-red-700">
                {logoError}
              </div>
            )}
          </div>

          <div className="p-5 bg-slate-50 max-h-[50vh] overflow-y-auto">
            <div
              ref={ticketPreviewRef}
              className={`mx-auto bg-white border border-black/40 rounded-lg overflow-hidden ${toneClasses} ${
                paperWidth === '58mm'
                  ? 'w-[58mm] max-w-full print-58mm'
                  : 'w-[80mm] max-w-full'
              }`}
            >
              {renderCopiesContent(false)}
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
                  ? `${selectedPrinter.brand}${selectedPrinter.model ? ` ${selectedPrinter.model}` : ''} · ${paperWidth} · ${copies} ${copies === 1 ? 'copia' : 'copias'} · ${autoCut ? 'Corte activado' : 'Sin corte'}`
                  : `Estándar ${paperWidth} nítido · ${autoCut ? 'Corte al finalizar' : 'Sin corte'}`}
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
              ) : selectedPrinter?.connectionType === 'Red LAN / IP' ? (
                <span className="font-medium text-slate-700">
                  Red LAN ({selectedPrinter.ipAddress}): imprime con driver Windows/Mac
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
                    : '¿Cómo imprimir directo sin ventana ni pestañas?'}
                </button>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoPrintEnabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAutoPrintEnabled(next);
                  saveAutoPrintOnOrder(next);
                }}
                className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              Imprimir automáticamente en esta ventana al crear cada pedido
            </label>

            {showDirectGuide && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-950 space-y-2 leading-relaxed">
                <div className="font-semibold">
                  ¿Por qué aparece &quot;No se encontraron dispositivos compatibles&quot; y cómo imprimir directo?
                </div>
                <div>
                  En Windows, cuando tu impresora (como <strong>POS-80</strong>) ya está instalada en el sistema, Windows bloquea el puerto USB para que no salga en esa lista del navegador.
                </div>
                <div>
                  <strong>Solución en 20 segundos para imprimir directo en 1 clic a POS-80 (sin ventana de Chrome):</strong>
                  <ol className="list-decimal pl-4 mt-1 space-y-0.5">
                    <li>En Windows pon <strong>POS-80</strong> como impresora predeterminada (y activa el corte automático en sus Preferencias).</li>
                    <li>Cierra Chrome, haz clic derecho en el ícono de <strong>Google Chrome</strong> → <strong>Propiedades</strong>.</li>
                    <li>Al final del cuadro <strong>Destino</strong> deja un espacio y pega <code className="px-1 py-0.5 bg-white border border-amber-300 rounded font-mono font-semibold">--kiosk-printing</code> y guarda.</li>
                  </ol>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleCopyKioskFlag}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 rounded-md"
                  >
                    {copiedKioskFlag ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKioskFlag ? 'Copiado: --kiosk-printing' : 'Copiar --kiosk-printing'}
                  </button>
                  {directHardwareSupported && pairedCount === 0 && (
                    <>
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
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <a
                href={`https://wa.me/${order.customerPhone ? order.customerPhone.replace(/\D/g, '') : ''}?text=${encodeURIComponent(buildWhatsappText(order, restaurant, ticketTab))}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                {order.customerPhone ? `Enviar por WhatsApp (${order.customerPhone})` : 'Enviar por WhatsApp'}
              </a>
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
                    {printingDirect
                      ? 'Imprimiendo...'
                      : copies > 1
                      ? `Imprimir directo (${copies} copias)`
                      : 'Imprimir directo'}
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
                    : copies > 1
                    ? `Imprimir (${copies} copias)`
                    : autoCut
                    ? 'Imprimir y cortar'
                    : 'Imprimir comanda'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
