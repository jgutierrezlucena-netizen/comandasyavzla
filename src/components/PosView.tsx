import React, { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  Check,
  Minus,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Split,
  Store,
  Trash2,
  UserPlus,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  CartItem,
  CartModifier,
  CashSession,
  Customer,
  DeliveryChannel,
  DeliveryOrder,
  MenuCategory,
  MenuItem,
  ORDER_QUICK_NOTES,
  PaymentMethod,
  RestaurantConfig,
  formatCurrency,
  formatFolio,
  getRestaurantCategories,
} from '../types';
import {
  createDeliveryOrder,
  upsertCustomerRecord,
} from '../services/restaurantService';
import { ItemCustomizeModal } from './ItemCustomizeModal';

function getEntryUnitPrice(entry: CartItem): number {
  const extras = entry.modifiers
    .filter((m) => m.action === 'add')
    .reduce((sum, m) => sum + m.extraPrice, 0);
  return entry.menuItem.price + extras;
}

function formatEntryNotes(entry: CartItem): string {
  const removals = entry.modifiers
    .filter((m) => m.action === 'remove')
    .map((m) => `Sin ${m.label}`);
  const additions = entry.modifiers
    .filter((m) => m.action === 'add')
    .map((m) =>
      m.extraPrice > 0
        ? `+ ${m.label} (+${formatCurrency(m.extraPrice)})`
        : `+ ${m.label}`
    );
  return [...removals, ...additions, entry.notes.trim()]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 160);
}

interface PosViewProps {
  uid: string;
  restaurant: RestaurantConfig;
  menuItems: MenuItem[];
  customers?: Customer[];
  pastOrders?: DeliveryOrder[];
  openCashSession?: CashSession | null;
  initialSharedNote?: string;
  onConsumeSharedNote?: () => void;
  onOrderCreated: (order: DeliveryOrder) => void;
  onGoToMenu: () => void;
  onGoToCaja?: () => void;
}

function DishImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full h-32 bg-slate-100 flex flex-col items-center justify-center text-slate-400 border-b border-slate-200">
        <UtensilsCrossed className="w-6 h-6 mb-1" />
        <span className="text-[11px] font-medium text-slate-500">Platillo a domicilio</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-32 object-cover border-b border-slate-200"
    />
  );
}

export function PosView({
  uid,
  restaurant,
  menuItems,
  customers = [],
  pastOrders = [],
  openCashSession,
  initialSharedNote,
  onConsumeSharedNote,
  onOrderCreated,
  onGoToMenu,
  onGoToCaja,
}: PosViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<'Todos' | string>('Todos');
  const [cart, setCart] = useState<CartItem[]>([]);

  const [orderMode, setOrderMode] = useState<'retiro' | 'delivery'>('delivery');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customerLookupOpen, setCustomerLookupOpen] = useState(false);
  const [customerLookupQuery, setCustomerLookupQuery] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerSavedNotice, setCustomerSavedNotice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Efectivo');
  const [kitchenNotes, setKitchenNotes] = useState(initialSharedNote || '');
  const [customizingLineId, setCustomizingLineId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialSharedNote) {
      setKitchenNotes((prev) => (prev ? `${prev} · ${initialSharedNote}` : initialSharedNote).slice(0, 240));
      onConsumeSharedNote?.();
    }
  }, [initialSharedNote, onConsumeSharedNote]);
  const currentCategories = useMemo(() => getRestaurantCategories(restaurant), [restaurant]);
  const catalogItems = useMemo(
    () => menuItems.filter((item) => currentCategories.includes(item.category)),
    [menuItems, currentCategories]
  );

  const availableItems = useMemo(
    () =>
      catalogItems.filter((item) => {
        if (!item.available) return false;
        const matchesCat = activeCategory === 'Todos' || item.category === activeCategory;
        const q = searchTerm.trim().toLowerCase();
        const matchesQuery =
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q);
        return matchesCat && matchesQuery;
      }),
    [catalogItems, activeCategory, searchTerm]
  );

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (acc, entry) => acc + getEntryUnitPrice(entry) * entry.quantity,
        0
      ),
    [cart]
  );

  const [deliveryFeeInput, setDeliveryFeeInput] = useState('0');
  const deliveryFee = orderMode === 'retiro' ? 0 : Math.max(0, Math.round(Number(deliveryFeeInput) || 0));

  const total = subtotal + deliveryFee;

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((entry) => {
      map.set(entry.menuItem.id, (map.get(entry.menuItem.id) || 0) + entry.quantity);
    });
    return map;
  }, [cart]);

  const customizingEntry = useMemo(
    () => cart.find((entry) => entry.lineId === customizingLineId) || null,
    [cart, customizingLineId]
  );

  const savedContacts = useMemo(() => {
    const merged: Array<{ key: string; name: string; phone: string; address: string }> = [];
    const seenPhones = new Set<string>();
    const seenNames = new Set<string>();

    const normalizePhone = (v: string) => v.replace(/\D/g, '');
    const normalizeName = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');

    customers.forEach((c) => {
      const pKey = normalizePhone(c.phone);
      const nKey = normalizeName(c.name);
      if (pKey.length >= 6) seenPhones.add(pKey);
      if (nKey) seenNames.add(nKey);
      merged.push({
        key: c.id,
        name: c.name,
        phone: c.phone,
        address: c.address,
      });
    });

    pastOrders.forEach((o) => {
      const name = (o.customerName || '').trim();
      const phone = (o.customerPhone || '').trim();
      const address = (o.deliveryAddress || '').trim();
      if (!name || (!phone && !address)) return;
      const pKey = normalizePhone(phone);
      const nKey = normalizeName(name);
      if ((pKey.length >= 6 && seenPhones.has(pKey)) || seenNames.has(nKey)) return;
      if (pKey.length >= 6) seenPhones.add(pKey);
      seenNames.add(nKey);
      merged.push({
        key: `ord_${o.id}`,
        name,
        phone,
        address,
      });
    });

    return merged.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [customers, pastOrders]);

  const filteredSavedContacts = useMemo(() => {
    const q = (customerLookupQuery || customerName || customerPhone).trim().toLowerCase();
    if (!q) return savedContacts.slice(0, 12);
    return savedContacts
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [savedContacts, customerLookupQuery, customerName, customerPhone]);

  const addToCart = (item: MenuItem) => {
    setCart((prev) => {
      const idx = prev.findIndex(
        (entry) =>
          entry.menuItem.id === item.id &&
          entry.modifiers.length === 0 &&
          entry.notes.trim() === ''
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      const lineId = `${item.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      return [
        ...prev,
        { lineId, menuItem: item, quantity: 1, modifiers: [], notes: '' },
      ];
    });
    setFormError('');
  };

  const updateQuantity = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((entry) =>
          entry.lineId === lineId
            ? { ...entry, quantity: entry.quantity + delta }
            : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  };

  const splitOneUnit = (lineId: string) => {
    const newLineId = `split_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setCart((prev) => {
      const idx = prev.findIndex((e) => e.lineId === lineId);
      if (idx < 0 || prev[idx].quantity <= 1) return prev;
      const source = prev[idx];
      const next = [...prev];
      next[idx] = { ...source, quantity: source.quantity - 1 };
      next.splice(idx + 1, 0, {
        lineId: newLineId,
        menuItem: source.menuItem,
        quantity: 1,
        modifiers: [...source.modifiers],
        notes: source.notes,
      });
      return next;
    });
    setCustomizingLineId(newLineId);
  };

  const saveCustomization = (
    lineId: string,
    modifiers: CartModifier[],
    notes: string
  ) => {
    setCart((prev) =>
      prev.map((entry) =>
        entry.lineId === lineId
          ? { ...entry, modifiers, notes: notes.slice(0, 120) }
          : entry
      )
    );
    setCustomizingLineId(null);
  };

  const removeModifierFromLine = (lineId: string, modId: string) => {
    setCart((prev) =>
      prev.map((entry) =>
        entry.lineId === lineId
          ? {
              ...entry,
              modifiers: entry.modifiers.filter((m) => m.id !== modId),
            }
          : entry
      )
    );
  };

  const updateItemNote = (lineId: string, notes: string) => {
    setCart((prev) =>
      prev.map((entry) =>
        entry.lineId === lineId ? { ...entry, notes: notes.slice(0, 120) } : entry
      )
    );
  };

  const toggleQuickOrderNote = (tag: string) => {
    setKitchenNotes((prev) => {
      const parts = prev
        .split('·')
        .map((p) => p.trim())
        .filter(Boolean);
      const exists = parts.some((p) => p.toLowerCase() === tag.toLowerCase());
      const nextParts = exists
        ? parts.filter((p) => p.toLowerCase() !== tag.toLowerCase())
        : [...parts, tag];
      return nextParts.join(' · ').slice(0, 240);
    });
  };

  const clearCart = () => {
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setDeliveryAddress('');
    setCustomerLookupOpen(false);
    setCustomerLookupQuery('');
    setCustomerSavedNotice('');
    setKitchenNotes('');
    setFormError('');
  };

  const handleSelectSavedContact = (contact: {
    name: string;
    phone: string;
    address: string;
  }) => {
    setCustomerName(contact.name);
    setCustomerPhone(contact.phone);
    if (contact.address) {
      setDeliveryAddress(contact.address);
    }
    setCustomerLookupOpen(false);
    setCustomerLookupQuery('');
    setCustomerSavedNotice('');
    setFormError('');
  };

  const handleQuickSaveCustomer = async () => {
    setFormError('');
    setCustomerSavedNotice('');
    if (!customerName.trim()) {
      setFormError('Ingresa al menos el nombre del cliente para guardarlo.');
      return;
    }
    setSavingCustomer(true);
    try {
      const res = await upsertCustomerRecord(uid, customers, {
        name: customerName,
        phone: customerPhone,
        address: orderMode === 'retiro' ? '' : deliveryAddress,
      });
      setCustomerSavedNotice(
        res.created
          ? 'Cliente guardado en el sistema.'
          : res.updated
          ? 'Datos del cliente actualizados.'
          : 'Este cliente ya estaba guardado.'
      );
      window.setTimeout(() => setCustomerSavedNotice(''), 2500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar el cliente.');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleOrderModeChange = (nextMode: 'retiro' | 'delivery') => {
    setOrderMode(nextMode);
    setFormError('');
    if (nextMode === 'retiro' && paymentMethod === 'Pagado en App') {
      setPaymentMethod('Efectivo');
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (cart.length === 0) {
      setFormError('Agrega al menos un platillo para generar la comanda.');
      return;
    }
    if (!customerName.trim()) {
      setFormError('Ingresa el nombre del cliente.');
      return;
    }
    if (orderMode === 'delivery') {
      if (!customerPhone.trim()) {
        setFormError('Ingresa un teléfono de contacto para la entrega.');
        return;
      }
      if (!deliveryAddress.trim()) {
        setFormError('Ingresa la dirección completa de entrega.');
        return;
      }
    }

    const activeChannel: DeliveryChannel =
      orderMode === 'retiro' ? 'Retiro en Local' : 'Delivery';

    setSubmitting(true);
    try {
      const created = await createDeliveryOrder(uid, restaurant.nextFolio, {
        channel: activeChannel,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: orderMode === 'retiro' ? '' : deliveryAddress.trim(),
        deliveryReference: '',
        zoneName: orderMode === 'retiro' ? 'Retiro en local' : 'Envío a domicilio',
        deliveryFee,
        items: cart.map((entry) => {
          const unitPrice = getEntryUnitPrice(entry);
          return {
            itemId: entry.menuItem.id,
            name: entry.menuItem.name,
            quantity: entry.quantity,
            unitPrice,
            notes: formatEntryNotes(entry),
            subtotal: unitPrice * entry.quantity,
          };
        }),
        subtotal,
        total,
        paymentMethod,
        cashTendered: 0,
        changeDue: 0,
        driverId: '',
        driverName: '',
        kitchenNotes: kitchenNotes.trim(),
      });

      if (customerPhone.trim() || deliveryAddress.trim()) {
        void upsertCustomerRecord(uid, customers, {
          name: customerName.trim(),
          phone: customerPhone.trim(),
          address: orderMode === 'retiro' ? '' : deliveryAddress.trim(),
        }).catch(() => {});
      }

      clearCart();
      onOrderCreated(created);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudo guardar la comanda. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 min-w-0 w-full max-w-full">
      {openCashSession === null && onGoToCaja && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-900">
            <span className="font-semibold">Caja cerrada:</span> aún no has abierto un turno para el arqueo de efectivo de hoy. Puedes seguir tomando pedidos o abrir la caja ahora.
          </div>
          <button
            type="button"
            onClick={onGoToCaja}
            className="px-3.5 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Ir a Abrir Caja
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start min-w-0 w-full">
      <section className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0 w-full">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-4 min-w-0 w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-slate-900">
                Catálogo para entrega a domicilio
              </h1>
              <p className="text-xs text-slate-500">
                Selecciona platillos con un clic para armar la comanda de cocina y reparto
              </p>
            </div>
            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar platillo o bebida..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 w-full max-w-full">
            <button
              type="button"
              onClick={() => setActiveCategory('Todos')}
              className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeCategory === 'Todos'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Todos
            </button>
            {currentCategories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setActiveCategory(category)}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeCategory === category
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        {catalogItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <UtensilsCrossed className="w-8 h-8 text-slate-400 mx-auto" />
            <h2 className="text-base font-semibold text-slate-900">
              Aún no tienes productos registrados en tu menú
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Agrega tus platillos y bebidas manualmente en la sección de Menú y Zonas para empezar a tomar pedidos.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onGoToMenu}
                className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
              >
                Ir a configurar Menú
              </button>
            </div>
          </div>
        ) : availableItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <p className="text-sm text-slate-600">
              No hay productos disponibles que coincidan con tu búsqueda o categoría.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {availableItems.map((item) => {
              const qtyInCart = cartQtyMap.get(item.id) || 0;
              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-colors hover:border-slate-300"
                >
                  <div>
                    <DishImage src={item.imageUrl} alt={item.name} />
                    <div className="p-4 space-y-1.5">
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {item.name}
                      </h3>
                      <div className="text-xs text-slate-500">
                        {item.category}
                      </div>
                      {item.description && (
                        <p className="text-xs text-slate-600 line-clamp-2 pt-0.5">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-3">
                    <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                      {formatCurrency(item.price)}
                    </span>
                    <button
                      type="button"
                      onClick={() => addToCart(item)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {qtyInCart > 0 ? `Agregar (${qtyInCart})` : 'Agregar'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <aside className="lg:col-span-5 xl:col-span-4 min-w-0 w-full bg-white border border-slate-200 rounded-xl overflow-hidden lg:sticky lg:top-6 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {orderMode === 'retiro' ? (
              <Store className="w-4 h-4 text-orange-600 shrink-0" />
            ) : (
              <Bike className="w-4 h-4 text-orange-600 shrink-0" />
            )}
            <h2 className="text-base font-semibold text-slate-900 truncate">
              {orderMode === 'retiro' ? 'Apartado Retiro' : 'Apartado Delivery'}
            </h2>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums shrink-0">
            Folio {formatFolio(restaurant.nextFolio)}
          </span>
        </div>

        <form onSubmit={handleSubmitOrder} className="p-3.5 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleOrderModeChange('retiro')}
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                orderMode === 'retiro'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Store className="w-3.5 h-3.5 text-orange-600" />
              Retiro en Local
            </button>
            <button
              type="button"
              onClick={() => handleOrderModeChange('delivery')}
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                orderMode === 'delivery'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bike className="w-3.5 h-3.5 text-orange-600" />
              Delivery
            </button>
          </div>

          {orderMode === 'retiro' && (
            <div className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Retiro en local:</span> pedido para entregar directo en caja o mostrador, sin dirección ni reparto.
            </div>
          )}

          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Platillos ({cart.reduce((s, c) => s + c.quantity, 0)})
              </span>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-medium text-slate-500 hover:text-red-600 transition-colors"
                >
                  Vaciar pedido
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-5 px-3 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-center space-y-1">
                <ShoppingBag className="w-5 h-5 text-slate-400 mx-auto mb-1" />
                <p className="text-xs text-slate-500">
                  Haz clic en “Agregar” sobre cualquier platillo del menú.
                </p>
                <p className="text-[11px] text-slate-400">
                  Luego podrás quitar ingredientes (ej. sin tomate) o agregar extras.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {cart.map((entry) => {
                  const unitPrice = getEntryUnitPrice(entry);
                  return (
                    <div
                      key={entry.lineId}
                      className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {entry.menuItem.name}
                          </div>
                          <div className="font-mono text-xs text-slate-500 tabular-nums">
                            {formatCurrency(unitPrice)} c/u
                            {unitPrice > entry.menuItem.price && (
                              <span className="text-emerald-700 ml-1">
                                (+extras)
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateQuantity(entry.lineId, -1)}
                            aria-label={`Quitar uno de ${entry.menuItem.name}`}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            {entry.quantity === 1 ? (
                              <Trash2 className="w-3.5 h-3.5 text-red-600" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span className="w-6 text-center font-mono text-xs font-bold tabular-nums">
                            {entry.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(entry.lineId, 1)}
                            aria-label={`Agregar uno más de ${entry.menuItem.name}`}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {entry.modifiers.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {entry.modifiers.map((mod) => (
                            <button
                              key={mod.id}
                              type="button"
                              onClick={() => removeModifierFromLine(entry.lineId, mod.id)}
                              title="Clic para quitar este cambio"
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap ${
                                mod.action === 'remove'
                                  ? 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              <span>
                                {mod.action === 'remove'
                                  ? `Sin ${mod.label}`
                                  : `+ ${mod.label}${
                                      mod.extraPrice > 0
                                        ? ` (${formatCurrency(mod.extraPrice)})`
                                        : ''
                                    }`}
                              </span>
                              <X className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCustomizingLineId(entry.lineId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 hover:bg-orange-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Quitar / Agregar
                        </button>
                        {entry.quantity > 1 && (
                          <button
                            type="button"
                            onClick={() => splitOneUnit(entry.lineId)}
                            title="Separar 1 unidad para personalizarla aparte"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            <Split className="w-3 h-3" />
                            Separar 1
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        value={entry.notes}
                        onChange={(e) => updateItemNote(entry.lineId, e.target.value)}
                        placeholder="Nota rápida (ej. bien cocido, sin tomate)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-700">
                {orderMode === 'retiro' ? 'Datos para retiro' : 'Datos de delivery'}
              </div>
              <div className="flex items-center gap-1.5">
                {savedContacts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerLookupQuery('');
                      setCustomerLookupOpen((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Users className="w-3 h-3 text-orange-600" />
                    Clientes ({savedContacts.length})
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingCustomer}
                  onClick={handleQuickSaveCustomer}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 hover:bg-orange-100 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
                >
                  <UserPlus className="w-3 h-3" />
                  {savingCustomer ? 'Guardando...' : 'Guardar cliente'}
                </button>
              </div>
            </div>

            {customerSavedNotice && (
              <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] font-medium text-emerald-800 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0" />
                {customerSavedNotice}
              </div>
            )}

            {customerLookupOpen && savedContacts.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="search"
                    value={customerLookupQuery}
                    onChange={(e) => setCustomerLookupQuery(e.target.value)}
                    placeholder="Buscar por nombre, teléfono o dirección..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={() => setCustomerLookupOpen(false)}
                    aria-label="Cerrar lista de clientes"
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {filteredSavedContacts.length === 0 ? (
                  <p className="text-[11px] text-slate-500 py-1 text-center">
                    Sin coincidencias.
                  </p>
                ) : (
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded-md">
                    {filteredSavedContacts.map((contact) => (
                      <button
                        key={contact.key}
                        type="button"
                        onClick={() => handleSelectSavedContact(contact)}
                        className="w-full px-2.5 py-2 text-left hover:bg-orange-50 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 truncate">
                            {contact.name}
                          </span>
                          {contact.phone && (
                            <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                              {contact.phone}
                            </span>
                          )}
                        </div>
                        {contact.address && (
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {contact.address}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Nombre *
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  maxLength={80}
                  placeholder="Ej. Laura Gómez"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  {orderMode === 'retiro' ? 'Teléfono (opcional)' : 'Número de teléfono *'}
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  maxLength={30}
                  placeholder="Ej. +56 9 4321 8765"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>

            {orderMode === 'delivery' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Dirección *
                  </label>
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    maxLength={220}
                    placeholder="Ej. Av. Providencia 245, Depto 4B"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Costo de envío *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={deliveryFeeInput}
                    onChange={(e) => setDeliveryFeeInput(e.target.value)}
                    placeholder="Ej. 1500"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500 font-mono tabular-nums"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1.5">
                  Forma de pago *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'Efectivo' as PaymentMethod, label: 'Efectivo' },
                      { id: 'Transferencia' as PaymentMethod, label: 'Transferencia' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                        paymentMethod === opt.id
                          ? 'bg-orange-600 text-white border-orange-600'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                  {(
                    [
                      { id: 'Tarjeta al recibir' as PaymentMethod, label: 'Tarjeta al recibir' },
                      { id: 'Pagado en App' as PaymentMethod, label: 'Pagado en App' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`py-1.5 px-2 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                        paymentMethod === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-600">
                Agregar o quitar del pedido general
              </label>
              <div className="flex flex-wrap gap-1">
                {ORDER_QUICK_NOTES.map((tag) => {
                  const active = kitchenNotes.toLowerCase().includes(tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleQuickOrderNote(tag)}
                      className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={kitchenNotes}
                onChange={(e) => setKitchenNotes(e.target.value)}
                maxLength={240}
                placeholder="Otras indicaciones para cocina o empaque..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-xs text-slate-600">
              <span>Subtotal platillos</span>
              <span className="font-mono tabular-nums">{formatCurrency(subtotal)}</span>
            </div>
            {orderMode === 'delivery' && (
              <div className="flex justify-between text-xs text-slate-600">
                <span>Costo de envío</span>
                <span className="font-mono tabular-nums">{formatCurrency(deliveryFee)}</span>
              </div>
            )}
            <div className="flex justify-between text-xs text-slate-600">
              <span>Forma de pago</span>
              <span className="font-semibold text-slate-900">{paymentMethod}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-100">
              <span>Total a cobrar</span>
              <span className="font-mono tabular-nums">{formatCurrency(total)}</span>
            </div>
          </div>

          {formError && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <ReceiptText className="w-4 h-4" />
            {submitting
              ? 'Generando comanda...'
              : orderMode === 'retiro'
              ? `Generar Comanda Retiro ${formatFolio(restaurant.nextFolio)}`
              : `Generar Comanda Delivery ${formatFolio(restaurant.nextFolio)}`}
          </button>
        </form>
      </aside>
    </div>

    {customizingEntry && (
      <ItemCustomizeModal
        item={customizingEntry}
        onSave={saveCustomization}
        onClose={() => setCustomizingLineId(null)}
      />
    )}
    </div>
  );
}
