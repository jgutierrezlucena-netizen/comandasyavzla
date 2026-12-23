import { useMemo, useState } from 'react';
import { Lock, LockOpen, Printer, Search, Trash2 } from 'lucide-react';
import {
  ALL_ORDER_CHANNELS,
  CashSession,
  DeliveryOrder,
  ORDER_STATUS_META,
  PAYMENT_METHODS,
  formatCurrency,
  formatFolio,
  formatOrderChannel,
} from '../types';
import { ShiftMetrics, removeDeliveryOrder } from '../services/restaurantService';
import { CashRegisterPanel } from './CashRegisterPanel';

interface SalesSummaryViewProps {
  uid: string;
  userEmail: string;
  orders: DeliveryOrder[];
  cashSessions: CashSession[];
  onInspectOrder: (order: DeliveryOrder) => void;
  onPrintSession: (session: CashSession, metrics: ShiftMetrics) => void;
}

export function SalesSummaryView({
  uid,
  userEmail,
  orders,
  cashSessions,
  onInspectOrder,
  onPrintSession,
}: SalesSummaryViewProps) {
  const [sectionTab, setSectionTab] = useState<'arqueo' | 'ventas'>('arqueo');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateScope, setDateScope] = useState<'today' | 'all'>('today');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const handleDeleteOrder = async (orderId: string) => {
    setDeleteError('');
    setDeletingOrderId(orderId);
    try {
      await removeDeliveryOrder(uid, orderId);
      setConfirmDeleteId(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'No se pudo eliminar la venta.'
      );
    } finally {
      setDeletingOrderId(null);
    }
  };

  const openSession = useMemo(
    () => cashSessions.find((s) => s.status === 'open') || null,
    [cashSessions]
  );

  const scopedOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();

    return orders.filter((order) => {
      if (dateScope === 'today' && order.createdAt) {
        if (order.createdAt.toDate().getTime() < startOfToday) return false;
      }
      const q = searchTerm.trim().toLowerCase();
      if (!q) return true;
      return (
        formatFolio(order.folio).toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.deliveryAddress.toLowerCase().includes(q) ||
        order.driverName.toLowerCase().includes(q)
      );
    });
  }, [orders, dateScope, searchTerm]);

  const metrics = useMemo(() => {
    const nonCancelled = scopedOrders.filter((o) => o.status !== 'cancelled');
    const delivered = nonCancelled.filter((o) => o.status === 'delivered');
    const inProgress = nonCancelled.filter(
      (o) =>
        o.status === 'preparing' ||
        o.status === 'ready' ||
        o.status === 'out_for_delivery'
    );
    const totalSales = nonCancelled.reduce((sum, o) => sum + o.total, 0);
    const avgTicket = nonCancelled.length > 0 ? totalSales / nonCancelled.length : 0;
    const totalDeliveryFees = nonCancelled.reduce((sum, o) => sum + o.deliveryFee, 0);

    const byChannel = ALL_ORDER_CHANNELS.map((channel) => {
      const list = nonCancelled.filter((o) => formatOrderChannel(o.channel) === channel);
      return {
        channel,
        count: list.length,
        amount: list.reduce((s, o) => s + o.total, 0),
      };
    }).filter((entry) => entry.count > 0);

    const byPayment = PAYMENT_METHODS.map((method) => {
      const list = nonCancelled.filter((o) => o.paymentMethod === method);
      return {
        method,
        count: list.length,
        amount: list.reduce((s, o) => s + o.total, 0),
      };
    }).filter((entry) => entry.count > 0);

    return {
      totalSales,
      totalCount: nonCancelled.length,
      deliveredCount: delivered.length,
      inProgressCount: inProgress.length,
      avgTicket,
      totalDeliveryFees,
      byChannel,
      byPayment,
    };
  }, [scopedOrders]);

  return (
    <div className="space-y-6 min-w-0 w-full max-w-full">
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0 w-full max-w-full">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-lg font-semibold text-slate-900">
              Caja, Arqueo y Resumen de Ventas
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                openSession ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              {openSession ? (
                <>
                  <LockOpen className="w-3.5 h-3.5" />
                  Caja abierta · Turno #{String(openSession.sessionNumber).padStart(3, '0')}
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  Caja cerrada
                </>
              )}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Abre o cierra turnos de caja con cuadre de efectivo y revisa el desglose completo de ventas delivery
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSectionTab('arqueo')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                sectionTab === 'arqueo'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Arqueo de Caja
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('ventas')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                sectionTab === 'ventas'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Resumen de Ventas
            </button>
          </div>

          {sectionTab === 'ventas' && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setDateScope('today')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  dateScope === 'today'
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => setDateScope('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  dateScope === 'all'
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Historial reciente
              </button>
            </div>
          )}
        </div>
      </div>

      {sectionTab === 'arqueo' ? (
        <CashRegisterPanel
          uid={uid}
          userEmail={userEmail}
          sessions={cashSessions}
          orders={orders}
          onPrintSession={onPrintSession}
        />
      ) : (
        <>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Venta total a domicilio</div>
          <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {formatCurrency(metrics.totalSales)}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.totalCount} comandas activas o entregadas
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Comandas entregadas</div>
          <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {metrics.deliveredCount}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.inProgressCount} en cocina o ruta ahora
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Ticket promedio</div>
          <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {formatCurrency(metrics.avgTicket)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Incluye platillos y envío</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Tarifas de envío cobradas</div>
          <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {formatCurrency(metrics.totalDeliveryFees)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Envíos en pedidos delivery</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Desglose por canal de entrega</h2>
          {metrics.byChannel.length === 0 ? (
            <p className="text-xs text-slate-500">Sin ventas registradas en este periodo.</p>
          ) : (
            <div className="divide-y divide-slate-200 text-xs">
              {metrics.byChannel.map((row) => (
                <div key={row.channel} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-slate-800">{row.channel}</span>
                    <span className="text-slate-500 ml-2 tabular-nums">
                      ({row.count} pedidos)
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(row.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Corte por forma de pago</h2>
          {metrics.byPayment.length === 0 ? (
            <p className="text-xs text-slate-500">Sin cobros registrados en este periodo.</p>
          ) : (
            <div className="divide-y divide-slate-200 text-xs">
              {metrics.byPayment.map((row) => (
                <div key={row.method} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-slate-800">{row.method}</span>
                    <span className="text-slate-500 ml-2 tabular-nums">
                      ({row.count} pedidos)
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(row.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0 w-full max-w-full">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Historial de comandas</h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar folio, cliente, dirección..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
            />
          </div>
        </div>

        {deleteError && (
          <div className="mx-5 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {deleteError}
          </div>
        )}

        {scopedOrders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No se encontraron comandas para el filtro seleccionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Folio</th>
                  <th className="py-2.5 px-3">Fecha y hora</th>
                  <th className="py-2.5 px-3">Cliente y Dirección</th>
                  <th className="py-2.5 px-3">Canal</th>
                  <th className="py-2.5 px-3">Repartidor</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {scopedOrders.map((order) => {
                  const meta = ORDER_STATUS_META[order.status];
                  const dateLabel = order.createdAt
                    ? order.createdAt.toDate().toLocaleDateString('es-CL', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })
                    : '--/--/----';
                  const timeLabel = order.createdAt
                    ? order.createdAt.toDate().toLocaleTimeString('es-CL', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      })
                    : '--:--';

                  return (
                    <tr key={order.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatFolio(order.folio)}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        <div>{dateLabel}</div>
                        <div className="text-[11px] text-slate-400">{timeLabel}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">
                          {order.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">
                          {order.channel === 'Retiro en Local'
                            ? 'Retiro en local'
                            : order.deliveryAddress}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {formatOrderChannel(order.channel)}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {order.driverName || '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(order.total)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmDeleteId === order.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[11px] font-medium text-red-700">
                              ¿Quitar de caja?
                            </span>
                            <button
                              type="button"
                              disabled={deletingOrderId === order.id}
                              onClick={() => handleDeleteOrder(order.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded"
                            >
                              {deletingOrderId === order.id ? '...' : 'Sí'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingOrderId === order.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onInspectOrder(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Ver
                            </button>
                            <button
                              type="button"
                              disabled={deletingOrderId === order.id}
                              onClick={() => {
                                setDeleteError('');
                                setConfirmDeleteId(order.id);
                              }}
                              title="Eliminar venta y quitar de caja"
                              aria-label={`Eliminar venta ${formatFolio(order.folio)}`}
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-slate-500 bg-white border border-slate-200 hover:text-red-700 hover:border-red-200 hover:bg-red-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
