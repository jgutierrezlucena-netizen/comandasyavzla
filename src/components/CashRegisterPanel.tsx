import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Bike,
  Calculator,
  CheckCircle2,
  Lock,
  LockOpen,
  Plus,
  Printer,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  CLP_DENOMINATIONS,
  CashMovementType,
  CashSession,
  DeliveryOrder,
  formatCurrency,
  formatFolio,
  formatOrderChannel,
} from '../types';
import {
  ShiftMetrics,
  addCashMovement,
  closeCashSession,
  computeShiftMetrics,
  openCashSession,
  removeDeliveryOrder,
} from '../services/restaurantService';

interface CashRegisterPanelProps {
  uid: string;
  userEmail: string;
  sessions: CashSession[];
  orders: DeliveryOrder[];
  onPrintSession: (session: CashSession, metrics: ShiftMetrics) => void;
}

const PRESET_OPENING_AMOUNTS = [0, 20000, 30000, 50000];

function formatDateTime(ts?: { toDate: () => Date }): string {
  if (!ts) return 'Ahora';
  return ts.toDate().toLocaleString('es-CL', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function CashRegisterPanel({
  uid,
  userEmail,
  sessions,
  orders,
  onPrintSession,
}: CashRegisterPanelProps) {
  const openSession = useMemo(
    () => sessions.find((s) => s.status === 'open') || null,
    [sessions]
  );

  const closedSessions = useMemo(
    () => sessions.filter((s) => s.status === 'closed'),
    [sessions]
  );

  const nextSessionNumber = useMemo(() => {
    const maxNum = sessions.reduce(
      (max, s) => (s.sessionNumber > max ? s.sessionNumber : max),
      0
    );
    return maxNum + 1;
  }, [sessions]);

  const liveMetrics = useMemo(() => {
    if (!openSession) return null;
    return computeShiftMetrics(openSession, orders);
  }, [openSession, orders]);

  const shiftOrders = useMemo(() => {
    if (!openSession) return [];
    const openMs = openSession.createdAt ? openSession.createdAt.toMillis() : Date.now() - 5000;
    return orders.filter((order) =>
      order.createdAt ? order.createdAt.toMillis() >= openMs : true
    );
  }, [openSession, orders]);

  // Estado para abrir caja
  const defaultCashier = userEmail ? userEmail.split('@')[0] : 'Caja Principal';
  const [cashierName, setCashierName] = useState(defaultCashier);
  const [openingAmountInput, setOpeningAmountInput] = useState('30000');
  const [openingNotes, setOpeningNotes] = useState('');
  const [openingBusy, setOpeningBusy] = useState(false);
  const [openError, setOpenError] = useState('');

  // Estado para movimientos de efectivo
  const [movType, setMovType] = useState<CashMovementType>('out');
  const [movAmountInput, setMovAmountInput] = useState('');
  const [movReason, setMovReason] = useState('');
  const [movBusy, setMovBusy] = useState(false);
  const [movError, setMovError] = useState('');

  // Estado para cierre y conteo de billetes CLP
  const [useBillCounter, setUseBillCounter] = useState(false);
  const [billCounts, setBillCounts] = useState<Record<number, number>>({});
  const [directCountedInput, setDirectCountedInput] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [closingBusy, setClosingBusy] = useState(false);
  const [closeError, setCloseError] = useState('');

  // Estado para eliminar ventas del turno actual
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [deleteOrderError, setDeleteOrderError] = useState('');

  const billTotal = useMemo(
    () =>
      CLP_DENOMINATIONS.reduce(
        (sum, denom) => sum + denom * Math.max(0, Math.round(billCounts[denom] || 0)),
        0
      ),
    [billCounts]
  );

  const countedCash = useMemo(() => {
    if (useBillCounter) return billTotal;
    return Math.max(0, Math.round(Number(directCountedInput) || 0));
  }, [useBillCounter, billTotal, directCountedInput]);

  const hasEnteredCount = useBillCounter
    ? Object.values(billCounts).some((q) => q > 0)
    : directCountedInput.trim() !== '';

  const difference = liveMetrics ? countedCash - liveMetrics.expectedCash : 0;

  const handleOpenRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpenError('');
    if (!cashierName.trim()) {
      setOpenError('Ingresa el nombre del cajero o turno.');
      return;
    }
    const openingAmount = Math.max(0, Math.round(Number(openingAmountInput) || 0));
    setOpeningBusy(true);
    try {
      await openCashSession(uid, {
        sessionNumber: nextSessionNumber,
        cashierName: cashierName.trim(),
        openingAmount,
        openingNotes: openingNotes.trim(),
      });
      setOpeningNotes('');
      setDirectCountedInput('');
      setBillCounts({});
      setClosingNotes('');
      setConfirmingClose(false);
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : 'No se pudo abrir la caja.');
    } finally {
      setOpeningBusy(false);
    }
  };

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openSession) return;
    setMovError('');
    const amount = Math.round(Number(movAmountInput) || 0);
    if (amount <= 0) {
      setMovError('Ingresa un monto mayor a $0.');
      return;
    }
    if (!movReason.trim()) {
      setMovError('Describe el motivo del ingreso o retiro.');
      return;
    }
    setMovBusy(true);
    try {
      await addCashMovement(uid, openSession, {
        type: movType,
        amount,
        reason: movReason.trim(),
      });
      setMovAmountInput('');
      setMovReason('');
    } catch (err) {
      setMovError(err instanceof Error ? err.message : 'No se pudo registrar el movimiento.');
    } finally {
      setMovBusy(false);
    }
  };

  const handleCloseRegister = async () => {
    if (!openSession || !liveMetrics) return;
    setCloseError('');
    if (!hasEnteredCount) {
      setCloseError('Ingresa el efectivo físico contado antes de cerrar la caja.');
      return;
    }

    setClosingBusy(true);
    try {
      const diff = countedCash - liveMetrics.expectedCash;
      await closeCashSession(uid, openSession.id, {
        countedCash,
        expectedCash: liveMetrics.expectedCash,
        difference: diff,
        totalSales: liveMetrics.totalSales,
        ordersCount: liveMetrics.ordersCount,
        cancelledCount: liveMetrics.cancelledCount,
        cancelledTotal: liveMetrics.cancelledTotal,
        deliveryFeesTotal: liveMetrics.deliveryFeesTotal,
        cashSales: liveMetrics.cashSales,
        cardSales: liveMetrics.cardSales,
        transferSales: liveMetrics.transferSales,
        appSales: liveMetrics.appSales,
        channelBreakdown: liveMetrics.channelBreakdown,
        closingNotes: closingNotes.trim(),
      });

      const closedSnapshot: CashSession = {
        ...openSession,
        status: 'closed',
        countedCash,
        expectedCash: liveMetrics.expectedCash,
        difference: diff,
        totalSales: liveMetrics.totalSales,
        ordersCount: liveMetrics.ordersCount,
        cancelledCount: liveMetrics.cancelledCount,
        cancelledTotal: liveMetrics.cancelledTotal,
        deliveryFeesTotal: liveMetrics.deliveryFeesTotal,
        cashSales: liveMetrics.cashSales,
        cardSales: liveMetrics.cardSales,
        transferSales: liveMetrics.transferSales,
        appSales: liveMetrics.appSales,
        channelBreakdown: liveMetrics.channelBreakdown,
        closingNotes: closingNotes.trim(),
      };

      setDirectCountedInput('');
      setBillCounts({});
      setClosingNotes('');
      setConfirmingClose(false);
      onPrintSession(closedSnapshot, liveMetrics);
    } catch (err) {
      setCloseError(err instanceof Error ? err.message : 'No se pudo cerrar la caja.');
    } finally {
      setClosingBusy(false);
    }
  };

  const handleDeleteShiftOrder = async (orderId: string) => {
    setDeleteOrderError('');
    setDeletingOrderId(orderId);
    try {
      await removeDeliveryOrder(uid, orderId);
      setConfirmDeleteOrderId(null);
    } catch (err) {
      setDeleteOrderError(
        err instanceof Error ? err.message : 'No se pudo eliminar la venta de la caja.'
      );
    } finally {
      setDeletingOrderId(null);
    }
  };

  return (
    <div className="space-y-6 min-w-0 w-full max-w-full">
      {!openSession ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 w-full">
          <form
            onSubmit={handleOpenRegister}
            className="lg:col-span-7 min-w-0 w-full bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <Lock className="w-4 h-4 text-slate-600" />
                  Caja cerrada
                </div>
                <h2 className="text-lg font-semibold text-slate-900 mt-1">
                  Abrir Caja — Turno #{String(nextSessionNumber).padStart(3, '0')}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registra el fondo inicial en efectivo para iniciar el control y arqueo de ventas delivery.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cajero / Nombre del turno *
                </label>
                <input
                  type="text"
                  value={cashierName}
                  onChange={(e) => setCashierName(e.target.value)}
                  maxLength={80}
                  placeholder="Ej. Turno Mañana / Juan"
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fondo inicial en caja (CLP) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={openingAmountInput}
                  onChange={(e) => setOpeningAmountInput(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                />
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {PRESET_OPENING_AMOUNTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setOpeningAmountInput(String(preset))}
                      className="px-2.5 py-1 text-[11px] font-mono font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md tabular-nums transition-colors"
                    >
                      {formatCurrency(preset)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Observaciones de apertura (opcional)
              </label>
              <input
                type="text"
                value={openingNotes}
                onChange={(e) => setOpeningNotes(e.target.value)}
                maxLength={200}
                placeholder="Ej. Sencillo entregado en caja chica para vueltos de moto"
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>

            {openError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {openError}
              </div>
            )}

            <button
              type="submit"
              disabled={openingBusy}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <LockOpen className="w-4 h-4" />
              {openingBusy
                ? 'Abriendo caja...'
                : `Abrir Caja (Turno #${String(nextSessionNumber).padStart(3, '0')})`}
            </button>
          </form>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Cómo funciona el arqueo de caja
            </h3>
            <div className="divide-y divide-slate-200 text-xs text-slate-600">
              <div className="py-2.5">
                <span className="font-semibold text-slate-900 block">1. Apertura con fondo</span>
                Define el sencillo inicial con el que arranca el turno para dar vuelto en entregas en efectivo.
              </div>
              <div className="py-2.5">
                <span className="font-semibold text-slate-900 block">2. Ingresos y retiros</span>
                Registra salidas de dinero (compra de insumos, adelantos) o ingresos extra de efectivo durante el día.
              </div>
              <div className="py-2.5">
                <span className="font-semibold text-slate-900 block">3. Cierre y cuadre exacto</span>
                Al cerrar, cuenta tu efectivo por billetes o monto total, revisa el resumen completo de ventas y obtén el ticket imprimible del arqueo.
              </div>
            </div>
          </div>
        </div>
      ) : (
        liveMetrics && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                  <LockOpen className="w-4 h-4" />
                  Caja abierta · Turno #{String(openSession.sessionNumber).padStart(3, '0')}
                </div>
                <div className="text-sm text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-slate-900">{openSession.cashierName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Apertura: {formatDateTime(openSession.createdAt)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Fondo inicial: {formatCurrency(openSession.openingAmount)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onPrintSession(openSession, liveMetrics)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                Imprimir Corte X (Parcial)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Efectivo esperado en caja</div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                  {formatCurrency(liveMetrics.expectedCash)}
                </div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">
                  Fondo + {formatCurrency(liveMetrics.cashSales)} ventas efectivo
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Venta total del turno</div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                  {formatCurrency(liveMetrics.totalSales)}
                </div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">
                  {liveMetrics.ordersCount} comandas válidas
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between text-xs font-medium text-orange-600">
                  <span>Conteo Delivery</span>
                  <Bike className="w-3.5 h-3.5" />
                </div>
                <div className="font-mono text-2xl font-bold text-orange-600 tabular-nums mt-1">
                  {liveMetrics.deliveryOrdersCount}{' '}
                  <span className="text-xs font-medium text-slate-500">pedidos</span>
                </div>
                <div className="text-xs text-slate-600 mt-1 tabular-nums">
                  Total: <strong className="text-slate-900">{formatCurrency(liveMetrics.deliveryOrdersTotal)}</strong>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Tarjeta, transf. y apps</div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                  {formatCurrency(
                    liveMetrics.cardSales + liveMetrics.transferSales + liveMetrics.appSales
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-1">No ingresan a gaveta en efectivo</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Envíos y cancelaciones</div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                  {formatCurrency(liveMetrics.deliveryFeesTotal)}
                </div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">
                  {liveMetrics.cancelledCount} canceladas ({formatCurrency(liveMetrics.cancelledTotal)})
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 w-full">
              <div className="lg:col-span-7 min-w-0 w-full space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Resumen de ventas del turno
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Incluye todas las comandas generadas desde la apertura de este turno.
                    </p>
                  </div>

                  {liveMetrics.activeOrdersCount > 0 && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-2.5 text-xs text-amber-800">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Hay <strong className="tabular-nums">{liveMetrics.activeOrdersCount}</strong>{' '}
                        comandas activas en cocina o en camino. Sus montos ya se consideran en el turno.
                      </span>
                    </div>
                  )}

                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Venta de platillos / productos:</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(liveMetrics.foodSales)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-600">Monto de envíos (Delivery):</span>
                      <span className="font-mono font-semibold text-orange-600 tabular-nums">
                        {formatCurrency(liveMetrics.deliveryFeesTotal)}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex justify-between items-center font-bold text-slate-900">
                      <span>Venta Total del Turno:</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(liveMetrics.totalSales)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div>
                      <div className="text-xs font-semibold text-slate-700 mb-2">
                        Por forma de pago
                      </div>
                      <div className="divide-y divide-slate-200 text-xs">
                        <div className="py-2 flex justify-between">
                          <span className="text-slate-600">Efectivo</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(liveMetrics.cashSales)}
                          </span>
                        </div>
                        <div className="py-2 flex justify-between">
                          <span className="text-slate-600">Tarjeta al recibir</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(liveMetrics.cardSales)}
                          </span>
                        </div>
                        <div className="py-2 flex justify-between">
                          <span className="text-slate-600">Transferencia</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(liveMetrics.transferSales)}
                          </span>
                        </div>
                        <div className="py-2 flex justify-between">
                          <span className="text-slate-600">Pagado en App</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(liveMetrics.appSales)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-700 mb-2">
                        Por canal de entrega
                      </div>
                      {liveMetrics.channelBreakdown.length === 0 ? (
                        <p className="text-xs text-slate-500 py-2">
                          Aún no hay ventas en este turno.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200 text-xs">
                          {liveMetrics.channelBreakdown.map((row) => (
                            <div key={row.channel} className="py-2 flex justify-between gap-2">
                              <span className="text-slate-600 truncate">
                                {formatOrderChannel(row.channel)}{' '}
                                <span className="text-slate-400 tabular-nums">({row.count})</span>
                              </span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                                {formatCurrency(row.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Bike className="w-4 h-4 text-orange-600" />
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            Conteo de Pedidos Delivery ({liveMetrics.deliveryOrdersCount})
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Número de comanda y monto de envío por cada pedido con entrega
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-slate-500 font-medium">Total Envíos</div>
                        <div className="font-mono text-sm font-bold text-orange-600 tabular-nums">
                          {formatCurrency(liveMetrics.deliveryOrdersTotal)}
                        </div>
                      </div>
                    </div>

                    {liveMetrics.deliveryOrders.length === 0 ? (
                      <p className="text-xs text-slate-500 py-1">
                        No hay pedidos delivery registrados en este turno.
                      </p>
                    ) : (
                      <div className="border border-slate-200 rounded-lg overflow-hidden">
                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
                          {liveMetrics.deliveryOrders.map((dOrder) => {
                            const isCancelled = dOrder.status === 'cancelled';
                            return (
                              <div
                                key={dOrder.id}
                                className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  <span className="font-mono font-bold text-slate-900 tabular-nums bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                                    {formatFolio(dOrder.folio)}
                                  </span>
                                  <span className="font-medium text-slate-800 truncate">
                                    {dOrder.customerName}
                                  </span>
                                  {dOrder.address && (
                                    <span className="text-[11px] text-slate-400 truncate max-w-[140px] hidden sm:inline">
                                      · {dOrder.address}
                                    </span>
                                  )}
                                  {isCancelled && (
                                    <span className="text-[10px] font-semibold text-red-600 bg-red-50 px-1 py-0.5 rounded">
                                      Cancelada
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2.5 shrink-0">
                                  <span className="text-[11px] text-slate-500">
                                    {dOrder.paymentMethod}
                                  </span>
                                  <span
                                    className={`font-mono font-bold tabular-nums ${
                                      isCancelled ? 'line-through text-slate-400' : 'text-slate-900'
                                    }`}
                                  >
                                    {formatCurrency(dOrder.deliveryFee)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
                          <span>Total de envíos</span>
                          <span className="font-mono text-orange-600 tabular-nums">
                            {formatCurrency(liveMetrics.deliveryOrdersTotal)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-800">
                          Ventas registradas en este turno ({shiftOrders.length})
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Si eliminas una venta aquí, desaparecerá de inmediato de la caja y del cierre.
                        </p>
                      </div>
                    </div>

                    {deleteOrderError && (
                      <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                        {deleteOrderError}
                      </div>
                    )}

                    {shiftOrders.length === 0 ? (
                      <p className="text-xs text-slate-500 py-1">
                        No hay comandas registradas en este turno todavía.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg max-h-64 overflow-y-auto text-xs">
                        {shiftOrders.map((order) => {
                          const isDeleting = deletingOrderId === order.id;
                          const isConfirming = confirmDeleteOrderId === order.id;
                          const isCancelled = order.status === 'cancelled';

                          return (
                            <div
                              key={order.id}
                              className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                                    {formatFolio(order.folio)}
                                  </span>
                                  <span className="font-semibold text-slate-800 truncate">
                                    {order.customerName}
                                  </span>
                                  {isCancelled && (
                                    <span className="text-[11px] font-medium text-red-600">
                                      (Cancelada)
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {order.paymentMethod} · {formatOrderChannel(order.channel)}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`font-mono font-semibold tabular-nums ${
                                    isCancelled ? 'line-through text-slate-400' : 'text-slate-900'
                                  }`}
                                >
                                  {formatCurrency(order.total)}
                                </span>

                                {isConfirming ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => handleDeleteShiftOrder(order.id)}
                                      className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded whitespace-nowrap"
                                    >
                                      {isDeleting ? 'Quitando...' : 'Sí, eliminar'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => setConfirmDeleteOrderId(null)}
                                      className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded whitespace-nowrap"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => {
                                      setDeleteOrderError('');
                                      setConfirmDeleteOrderId(order.id);
                                    }}
                                    title="Eliminar venta de la caja"
                                    aria-label={`Eliminar venta ${formatFolio(order.folio)}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors whitespace-nowrap"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Eliminar
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Movimientos manuales de efectivo
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Registra retiros para compras/gastos o ingresos extra de sencillo.
                      </p>
                    </div>
                    <div className="text-right text-xs tabular-nums">
                      <span className="text-emerald-700 font-semibold">
                        +{formatCurrency(openSession.extraCashIn)}
                      </span>
                      <span className="mx-1.5 text-slate-300">/</span>
                      <span className="text-red-700 font-semibold">
                        -{formatCurrency(openSession.extraCashOut)}
                      </span>
                    </div>
                  </div>

                  <form
                    onSubmit={handleAddMovement}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                  >
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Tipo
                      </label>
                      <select
                        value={movType}
                        onChange={(e) => setMovType(e.target.value as CashMovementType)}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                      >
                        <option value="out">Retiro / Gasto (-)</option>
                        <option value="in">Ingreso a caja (+)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Monto (CLP)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={movAmountInput}
                        onChange={(e) => setMovAmountInput(e.target.value)}
                        placeholder="5000"
                        className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Motivo
                      </label>
                      <input
                        type="text"
                        value={movReason}
                        onChange={(e) => setMovReason(e.target.value)}
                        maxLength={120}
                        placeholder="Ej. Compra bebidas / Sencillo"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={movBusy}
                        className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Agregar
                      </button>
                    </div>
                  </form>

                  {movError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                      {movError}
                    </div>
                  )}

                  {openSession.movements.length > 0 && (
                    <div className="divide-y divide-slate-200 border-t border-slate-200 text-xs">
                      {openSession.movements.map((mov) => (
                        <div
                          key={mov.id}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {mov.type === 'in' ? (
                              <ArrowUpCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <ArrowDownCircle className="w-4 h-4 text-red-600 shrink-0" />
                            )}
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                              {mov.timeLabel}
                            </span>
                            <span className="text-slate-800 truncate">{mov.reason}</span>
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums shrink-0 ${
                              mov.type === 'in' ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {mov.type === 'in' ? '+' : '-'}
                            {formatCurrency(mov.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-orange-600" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Cierre y Arqueo de Caja
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUseBillCounter((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700 whitespace-nowrap"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    {useBillCounter ? 'Ingresar total directo' : 'Contar billetes CLP'}
                  </button>
                </div>

                <div className="space-y-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Fondo inicial</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(openSession.openingAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>+ Ventas en efectivo</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(liveMetrics.cashSales)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>+ Ingresos manuales</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(openSession.extraCashIn)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>- Retiros / gastos</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(openSession.extraCashOut)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-200">
                    <span>Efectivo esperado</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(liveMetrics.expectedCash)}
                    </span>
                  </div>
                </div>

                {useBillCounter ? (
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-slate-700">
                      Cantidad de billetes y monedas en gaveta
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {CLP_DENOMINATIONS.map((denom) => (
                        <label
                          key={denom}
                          className="flex flex-col gap-1 p-2 bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                            {formatCurrency(denom)}
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={billCounts[denom] || ''}
                            onChange={(e) =>
                              setBillCounts((prev) => ({
                                ...prev,
                                [denom]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                              }))
                            }
                            placeholder="0"
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-orange-500"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="font-semibold text-slate-700">Total contado:</span>
                      <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {formatCurrency(countedCash)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Efectivo físico contado en caja (CLP) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={directCountedInput}
                      onChange={(e) => setDirectCountedInput(e.target.value)}
                      placeholder={String(liveMetrics.expectedCash)}
                      className="w-full px-3 py-2.5 text-base font-mono font-bold tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                    />
                  </div>
                )}

                {hasEnteredCount && (
                  <div
                    className={`p-3 rounded-lg border flex items-center justify-between text-xs font-semibold ${
                      difference === 0
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : difference > 0
                        ? 'bg-blue-50 border-blue-200 text-blue-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {difference === 0 ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      {difference === 0
                        ? 'Caja cuadrada'
                        : difference > 0
                        ? 'Sobrante en caja'
                        : 'Faltante en caja'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {difference > 0 ? '+' : ''}
                      {formatCurrency(difference)}
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Observaciones de cierre (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    maxLength={240}
                    placeholder="Ej. Diferencia por vuelto pendiente de repartidor..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>

                {closeError && (
                  <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    {closeError}
                  </div>
                )}

                {!confirmingClose ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCloseError('');
                      if (!hasEnteredCount) {
                        setCloseError(
                          'Ingresa el efectivo físico contado antes de cerrar la caja.'
                        );
                        return;
                      }
                      setConfirmingClose(true);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4" />
                    Cerrar Caja y Guardar Arqueo
                  </button>
                ) : (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                    <div className="text-xs text-slate-700 leading-relaxed">
                      Confirmar cierre de <strong>Turno #{String(openSession.sessionNumber).padStart(3, '0')}</strong> con efectivo contado de{' '}
                      <strong className="font-mono tabular-nums">
                        {formatCurrency(countedCash)}
                      </strong>
                      . Un cierre guardado no se puede editar.
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCloseRegister}
                        disabled={closingBusy}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
                      >
                        {closingBusy ? 'Cerrando...' : 'Confirmar cierre'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingClose(false)}
                        disabled={closingBusy}
                        className="px-3 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0 w-full max-w-full">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Historial de Arqueos y Cierres de Caja
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Registro inmutable de turnos cerrados con totales por pago y cuadre de efectivo.
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
            {closedSessions.length} {closedSessions.length === 1 ? 'cierre' : 'cierres'}
          </span>
        </div>

        {closedSessions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Aún no hay cierres de caja registrados. Al cerrar un turno aparecerá aquí su resumen completo.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Turno</th>
                  <th className="py-2.5 px-3">Responsable</th>
                  <th className="py-2.5 px-3">Apertura / Cierre</th>
                  <th className="py-2.5 px-3 text-right">Pedidos</th>
                  <th className="py-2.5 px-3 text-right">Venta total</th>
                  <th className="py-2.5 px-3 text-right">Efec. esperado</th>
                  <th className="py-2.5 px-3 text-right">Contado</th>
                  <th className="py-2.5 px-3 text-right">Diferencia</th>
                  <th className="py-2.5 px-4 text-right">Comprobante</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {closedSessions.map((session) => {
                  const sessionMetrics = computeShiftMetrics(session, orders);
                  return (
                    <tr key={session.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        #{String(session.sessionNumber).padStart(3, '0')}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800 whitespace-nowrap">
                        {session.cashierName}
                      </td>
                      <td className="py-3 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                        <div>{formatDateTime(session.createdAt)}</div>
                        <div className="text-[11px] text-slate-400">
                          {formatDateTime(session.updatedAt)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {session.ordersCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(session.totalSales)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatCurrency(session.expectedCash)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(session.countedCash)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          session.difference === 0
                            ? 'text-emerald-700'
                            : session.difference > 0
                            ? 'text-blue-700'
                            : 'text-red-700'
                        }`}
                      >
                        {session.difference > 0 ? '+' : ''}
                        {formatCurrency(session.difference)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPrintSession(session, sessionMetrics)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Ver / Imprimir
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
