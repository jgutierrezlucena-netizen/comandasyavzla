import { useMemo, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  MapPin,
  PackageCheck,
  Phone,
  Printer,
  Store,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  DeliveryOrder,
  Driver,
  ORDER_STATUS_META,
  OrderStatus,
  formatCurrency,
  formatFolio,
  formatOrderChannel,
} from '../types';
import {
  advanceOrderStatus,
  assignDriverToOrder,
  removeDeliveryOrder,
} from '../services/restaurantService';

interface ComandasBoardViewProps {
  uid: string;
  orders: DeliveryOrder[];
  drivers: Driver[];
  onInspectOrder: (order: DeliveryOrder) => void;
  onGoToPos: () => void;
}

type StatusFilter = 'active' | 'preparing' | 'ready' | 'out_for_delivery' | 'delivered';

function StatusIcon({ status }: { status: OrderStatus }) {
  switch (status) {
    case 'preparing':
      return <ChefHat className="w-3.5 h-3.5 shrink-0" />;
    case 'ready':
      return <PackageCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'out_for_delivery':
      return <Bike className="w-3.5 h-3.5 shrink-0" />;
    case 'delivered':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    case 'cancelled':
      return <XCircle className="w-3.5 h-3.5 shrink-0" />;
  }
}

function formatCardDateTime(order: DeliveryOrder): string {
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
  return `${dateStr} · ${timeStr}`;
}

export function ComandasBoardView({
  uid,
  orders,
  drivers,
  onInspectOrder,
  onGoToPos,
}: ComandasBoardViewProps) {
  const [modeFilter, setModeFilter] = useState<'all' | 'retiro' | 'delivery'>('all');
  const [filter, setFilter] = useState<StatusFilter>('active');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const activeDrivers = useMemo(() => drivers.filter((d) => d.active), [drivers]);

  const modeCounts = useMemo(() => {
    const activeOrders = orders.filter(
      (o) =>
        o.status === 'preparing' ||
        o.status === 'ready' ||
        o.status === 'out_for_delivery'
    );
    const retiro = activeOrders.filter((o) => o.channel === 'Retiro en Local').length;
    const delivery = activeOrders.length - retiro;
    return { all: activeOrders.length, retiro, delivery };
  }, [orders]);

  const modeScopedOrders = useMemo(() => {
    if (modeFilter === 'retiro') {
      return orders.filter((o) => o.channel === 'Retiro en Local');
    }
    if (modeFilter === 'delivery') {
      return orders.filter((o) => o.channel !== 'Retiro en Local');
    }
    return orders;
  }, [orders, modeFilter]);

  const counts = useMemo(() => {
    const preparing = modeScopedOrders.filter((o) => o.status === 'preparing').length;
    const ready = modeScopedOrders.filter((o) => o.status === 'ready').length;
    const out = modeScopedOrders.filter((o) => o.status === 'out_for_delivery').length;
    const delivered = modeScopedOrders.filter((o) => o.status === 'delivered').length;
    return {
      active: preparing + ready + out,
      preparing,
      ready,
      out,
      delivered,
    };
  }, [modeScopedOrders]);

  const filteredOrders = useMemo(() => {
    return modeScopedOrders.filter((order) => {
      if (filter === 'active') {
        return (
          order.status === 'preparing' ||
          order.status === 'ready' ||
          order.status === 'out_for_delivery'
        );
      }
      return order.status === filter;
    });
  }, [modeScopedOrders, filter]);

  const handleAdvanceStatus = async (order: DeliveryOrder, nextStatus: OrderStatus) => {
    setBusyOrderId(order.id);
    setActionError('');
    try {
      await advanceOrderStatus(uid, order.id, nextStatus);
      setConfirmCancelId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo actualizar la comanda.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleDriverSelect = async (order: DeliveryOrder, driverId: string) => {
    const chosen = activeDrivers.find((d) => d.id === driverId);
    setBusyOrderId(order.id);
    setActionError('');
    try {
      const nextStatus: OrderStatus =
        order.status === 'ready' && chosen ? 'out_for_delivery' : order.status;
      await assignDriverToOrder(
        uid,
        order.id,
        chosen ? { id: chosen.id, name: chosen.name } : { id: '', name: '' },
        nextStatus
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo asignar el repartidor.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    setBusyOrderId(orderId);
    setActionError('');
    try {
      await removeDeliveryOrder(uid, orderId);
      setConfirmDeleteId(null);
      setConfirmCancelId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo eliminar la venta.'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-5 min-w-0 w-full max-w-full">
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col gap-3 min-w-0 w-full max-w-full">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-slate-900">
              Tablero de Comandas: Retiro y Delivery
            </h1>
            <p className="text-xs text-slate-500">
              Controla preparación en cocina, retiro en local y entregas a domicilio por separado
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start md:self-auto max-w-full">
            <button
              type="button"
              onClick={() => setModeFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                modeFilter === 'all'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas ({modeCounts.all})
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('retiro')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                modeFilter === 'retiro'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Store className="w-3.5 h-3.5 text-orange-600" />
              Retiro ({modeCounts.retiro})
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('delivery')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                modeFilter === 'delivery'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bike className="w-3.5 h-3.5 text-orange-600" />
              Delivery ({modeCounts.delivery})
            </button>
          </div>
        </div>

        <div className="w-full max-w-full min-w-0 flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto overscroll-x-contain">
          <button
            type="button"
            onClick={() => setFilter('active')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === 'active'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Activas ({counts.active})
          </button>
          <button
            type="button"
            onClick={() => setFilter('preparing')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === 'preparing'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            En Cocina ({counts.preparing})
          </button>
          <button
            type="button"
            onClick={() => setFilter('ready')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === 'ready'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Listas ({counts.ready})
          </button>
          <button
            type="button"
            onClick={() => setFilter('out_for_delivery')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === 'out_for_delivery'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            En Camino ({counts.out})
          </button>
          <button
            type="button"
            onClick={() => setFilter('delivered')}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === 'delivered'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Entregadas ({counts.delivered})
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700">
          {actionError}
        </div>
      )}

      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <ChefHat className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900">
            No hay comandas en esta vista
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Crea un nuevo pedido en el Punto de Venta para generar automáticamente la comanda de cocina y el ticket de reparto.
          </p>
          <button
            type="button"
            onClick={onGoToPos}
            className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
          >
            Tomar pedido a domicilio
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredOrders.map((order) => {
            const meta = ORDER_STATUS_META[order.status];
            const isPickup = order.channel === 'Retiro en Local';
            const isTerminal =
              order.status === 'delivered' || order.status === 'cancelled';
            const isBusy = busyOrderId === order.id;

            const nextStatusForOrder: OrderStatus | undefined =
              isPickup && order.status === 'ready' ? 'delivered' : meta.nextStatus;
            const nextLabelForOrder: string | undefined =
              isPickup && order.status === 'ready'
                ? 'Entregado (Retiro)'
                : meta.nextActionLabel;

            return (
              <article
                key={order.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                          {formatFolio(order.folio)}
                        </span>
                        <span className="text-xs text-slate-500 flex items-center gap-1 tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          {formatCardDateTime(order)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                        {isPickup ? (
                          <Store className="w-3 h-3 text-orange-600 shrink-0" />
                        ) : (
                          <Bike className="w-3 h-3 text-orange-600 shrink-0" />
                        )}
                        <span className="font-medium text-slate-700">
                          {formatOrderChannel(order.channel)}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0 ${meta.badgeClass}`}
                    >
                      <StatusIcon status={order.status} />
                      {meta.label}
                    </span>
                  </div>

                  <div className="border-t border-slate-200 pt-3 space-y-1.5">
                    {order.items.map((item, idx) => (
                      <div key={`${item.itemId}_${idx}`} className="text-sm">
                        <div className="flex justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            <span className="font-mono tabular-nums text-orange-700 mr-1.5">
                              {item.quantity}x
                            </span>
                            {item.name}
                          </span>
                          <span className="font-mono text-xs text-slate-600 tabular-nums shrink-0">
                            {formatCurrency(item.subtotal)}
                          </span>
                        </div>
                        {item.notes && (
                          <div className="text-xs text-amber-800 bg-amber-50 px-2 py-1 rounded mt-1">
                            Nota: {item.notes}
                          </div>
                        )}
                      </div>
                    ))}
                    {order.kitchenNotes && (
                      <div className="text-xs text-slate-700 bg-slate-100 px-2.5 py-1.5 rounded-md mt-2">
                        <span className="font-semibold">Cocina:</span> {order.kitchenNotes}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-slate-200 pt-3 space-y-1.5 text-xs text-slate-700">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{order.customerName}</span>
                      {order.customerPhone && (
                        <span className="inline-flex items-center gap-1 font-mono text-slate-600 tabular-nums">
                          <Phone className="w-3 h-3" />
                          {order.customerPhone}
                        </span>
                      )}
                    </div>
                    {isPickup ? (
                      <div className="flex items-center gap-1.5 text-slate-600">
                        <Store className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                        <span>Retira directamente en el local</span>
                      </div>
                    ) : (
                      <div className="flex items-start gap-1.5 text-slate-600">
                        <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                        <span>
                          {order.deliveryAddress}
                          {order.deliveryReference ? ` (${order.deliveryReference})` : ''}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1 font-medium">
                      <span className="text-slate-600">
                        Pago: {order.paymentMethod}
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatCurrency(order.total)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-3 space-y-2.5">
                  {!isTerminal && !isPickup && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Repartidor asignado
                      </label>
                      <select
                        value={order.driverId}
                        disabled={isBusy}
                        onChange={(e) => handleDriverSelect(order, e.target.value)}
                        className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                      >
                        <option value="">Sin repartidor asignado</option>
                        {activeDrivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.vehicle})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {isTerminal && !isPickup && order.driverName && (
                    <div className="text-xs text-slate-500">
                      Repartidor: <span className="font-semibold text-slate-700">{order.driverName}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectOrder(order)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Comanda
                    </button>

                    {!isTerminal && nextStatusForOrder && nextLabelForOrder && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAdvanceStatus(order, nextStatusForOrder)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {isBusy ? 'Actualizando...' : nextLabelForOrder}
                      </button>
                    )}

                    {!isTerminal && confirmCancelId !== order.id && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setConfirmCancelId(order.id);
                        }}
                        title="Cancelar comanda"
                        aria-label={`Cancelar comanda ${formatFolio(order.folio)}`}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors shrink-0"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}

                    {confirmDeleteId !== order.id && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setConfirmCancelId(null);
                          setConfirmDeleteId(order.id);
                        }}
                        title="Eliminar venta de caja"
                        aria-label={`Eliminar venta ${formatFolio(order.folio)}`}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {confirmCancelId === order.id && (
                    <div className="flex items-center justify-between gap-2 p-2 bg-amber-50 border border-amber-200 rounded-lg">
                      <span className="text-[11px] font-semibold text-amber-900">
                        ¿Cancelar esta comanda?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded"
                        >
                          No
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAdvanceStatus(order, 'cancelled')}
                          className="px-2 py-1 text-[11px] font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded"
                        >
                          Sí, cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmDeleteId === order.id && (
                    <div className="flex items-center justify-between gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg">
                      <span className="text-[11px] font-semibold text-red-800">
                        ¿Eliminar venta? No se reflejará en caja.
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded"
                        >
                          No
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteOrder(order.id)}
                          className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded whitespace-nowrap"
                        >
                          Sí, eliminar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
