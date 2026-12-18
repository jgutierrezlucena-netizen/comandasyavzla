import {
  DocumentReference,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CashMovement,
  CashMovementType,
  CashSession,
  ChannelSummaryEntry,
  Customer,
  DeliveryChannel,
  DeliveryOrder,
  DeliveryZone,
  Driver,
  INITIAL_DRIVERS_SEED,
  INITIAL_MENU_SEED,
  MenuCategory,
  MenuItem,
  OrderItem,
  OrderStatus,
  PaperWidth,
  PaymentMethod,
  PrinterBrand,
  PrinterConfig,
  PrinterConnection,
  PrinterFontSize,
  PrinterRole,
  SecurityEventType,
  SUBSCRIPTION_PLAN,
  SubscriptionConfig,
  SubscriptionTierStatus,
  TwoFactorMethod,
  VehicleType,
  computeCalendarDaysRemaining,
  computeTrialHoursRemaining,
  formatOrderChannel,
  getCurrencyOption,
} from '../types';
import { sanitizeSafeImageUrl } from '../utils/securityCrypto';

function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function initializeRestaurantWorkspace(
  uid: string,
  params: {
    ownerEmail?: string;
    name: string;
    phone: string;
    address: string;
    deliveryZones: DeliveryZone[];
    includeSeedCatalog: boolean;
  }
): Promise<void> {
  const restaurantPath = `restaurants/${uid}`;
  try {
    const existingSnap = await getDoc(doc(db, 'restaurants', uid));
    if (existingSnap.exists()) {
      return;
    }
    const basePayload: Record<string, unknown> = {
      ownerId: uid,
      name: clampString(params.name, 80) || 'Mi Restaurante Delivery',
      phone: clampString(params.phone, 30),
      address: clampString(params.address, 160),
      nextFolio: 1,
      deliveryZones: params.deliveryZones.slice(0, 15).map((z, idx) => ({
        id: clampString(z.id || `zona-${idx + 1}`, 40),
        name: clampString(z.name, 60) || `Zona ${idx + 1}`,
        fee: Math.max(0, Math.min(100000, Math.round(Number(z.fee) || 0))),
        etaMinutes: Math.max(5, Math.min(180, Math.round(Number(z.etaMinutes) || 30))),
      })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const cleanedEmail = clampString(params.ownerEmail || '', 120);
    if (cleanedEmail) {
      basePayload.ownerEmail = cleanedEmail;
    }
    await setDoc(doc(db, 'restaurants', uid), basePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, restaurantPath);
  }

  if (params.includeSeedCatalog) {
    const batch = writeBatch(db);
    INITIAL_MENU_SEED.forEach((item, index) => {
      const id = `seed_item_${index + 1}`;
      batch.set(doc(db, 'restaurants', uid, 'menuItems', id), {
        ownerId: uid,
        name: clampString(item.name, 80),
        description: clampString(item.description, 220),
        category: item.category,
        price: item.price,
        imageUrl: clampString(item.imageUrl, 80000),
        prepMinutes: item.prepMinutes,
        available: item.available,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    INITIAL_DRIVERS_SEED.forEach((driver, index) => {
      const id = `seed_driver_${index + 1}`;
      batch.set(doc(db, 'restaurants', uid, 'drivers', id), {
        ownerId: uid,
        name: clampString(driver.name, 80),
        phone: clampString(driver.phone, 30),
        vehicle: driver.vehicle,
        active: driver.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `restaurants/${uid}/menuItems`);
    }
  }
}

export async function resetRestaurantWorkspace(uid: string): Promise<void> {
  const subcollections = [
    'menuItems',
    'drivers',
    'customers',
    'printers',
    'orders',
    'cashSessions',
  ] as const;

  const refsToDelete: DocumentReference[] = [];

  for (const sub of subcollections) {
    const colPath = `restaurants/${uid}/${sub}`;
    try {
      const snap = await getDocs(collection(db, 'restaurants', uid, sub));
      snap.docs.forEach((d) => refsToDelete.push(d.ref));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  }

  const logoPath = `restaurants/${uid}/branding/logo`;
  try {
    const logoSnap = await getDoc(doc(db, 'restaurants', uid, 'branding', 'logo'));
    if (logoSnap.exists()) {
      refsToDelete.push(logoSnap.ref);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, logoPath);
  }

  const CHUNK_SIZE = 400;
  for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
    const chunk = refsToDelete.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((ref) => batch.delete(ref));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `restaurants/${uid}`);
    }
  }

  const restaurantPath = `restaurants/${uid}`;
  try {
    await deleteDoc(doc(db, 'restaurants', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, restaurantPath);
  }
}

export async function updateRestaurantSettings(
  uid: string,
  params: {
    name: string;
    phone?: string;
    allowPhoneUpdate?: boolean;
    address: string;
    deliveryZones: DeliveryZone[];
    currencyCode?: string;
  }
): Promise<void> {
  const path = `restaurants/${uid}`;
  const payload: Record<string, unknown> = {
    name: clampString(params.name, 80) || 'Mi Restaurante Delivery',
    address: clampString(params.address, 160),
    deliveryZones: params.deliveryZones.slice(0, 15).map((z, idx) => ({
      id: clampString(z.id || `zona-${idx + 1}`, 40),
      name: clampString(z.name, 60) || `Zona ${idx + 1}`,
      fee: Math.max(0, Math.min(100000, Math.round((Number(z.fee) || 0) * 100) / 100)),
      etaMinutes: Math.max(5, Math.min(180, Math.round(Number(z.etaMinutes) || 30))),
    })),
    updatedAt: serverTimestamp(),
  };
  if (params.allowPhoneUpdate && params.phone !== undefined) {
    payload.phone = clampString(params.phone, 30);
  }
  if (params.currencyCode) {
    payload.currencyCode = getCurrencyOption(params.currencyCode).code;
  }
  try {
    await updateDoc(doc(db, 'restaurants', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncMissingRestaurantEmail(uid: string, email: string): Promise<void> {
  const cleaned = clampString(email, 120);
  if (!uid || !cleaned) return;
  try {
    await updateDoc(doc(db, 'restaurants', uid), {
      ownerEmail: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Silencioso si ya existe o sin permisos
  }
}

export async function adminUpdateRestaurantRegistration(
  targetUid: string,
  params: { ownerEmail: string; phone: string }
): Promise<void> {
  if (!targetUid) {
    throw new Error('Identificador de usuario inválido.');
  }
  const path = `restaurants/${targetUid}`;
  try {
    await updateDoc(doc(db, 'restaurants', targetUid), {
      ownerEmail: clampString(params.ownerEmail, 120),
      phone: clampString(params.phone, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRestaurantCurrency(
  uid: string,
  currencyCode: string
): Promise<void> {
  const path = `restaurants/${uid}`;
  const validCode = getCurrencyOption(currencyCode).code;
  try {
    await updateDoc(doc(db, 'restaurants', uid), {
      currencyCode: validCode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRestaurantCategories(
  uid: string,
  categories: string[]
): Promise<void> {
  const path = `restaurants/${uid}`;
  const cleaned = categories
    .slice(0, 30)
    .map((c) => clampString(c, 50))
    .filter(Boolean);
  if (cleaned.length === 0) return;
  try {
    await updateDoc(doc(db, 'restaurants', uid), {
      customCategories: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renameMenuCategoryItems(
  uid: string,
  oldCategory: string,
  newCategory: string
): Promise<void> {
  const nextName = clampString(newCategory, 50);
  if (!oldCategory || !nextName || oldCategory === nextName) return;
  const colPath = `restaurants/${uid}/menuItems`;
  try {
    const snap = await getDocs(collection(db, 'restaurants', uid, 'menuItems'));
    const matching = snap.docs.filter((d) => d.data().category === oldCategory);
    const CHUNK_SIZE = 400;
    for (let i = 0; i < matching.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      matching.slice(i, i + CHUNK_SIZE).forEach((d) => {
        batch.update(d.ref, {
          category: nextName,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, colPath);
  }
}


export async function saveRestaurantLogo(uid: string, logoUrl: string): Promise<void> {
  const path = `restaurants/${uid}/branding/logo`;
  const safeUrl = sanitizeSafeImageUrl(logoUrl, { allowDataImage: true });
  if (safeUrl.length > 80000) {
    throw new Error('La imagen del logo es demasiado pesada. Elige una imagen más ligera.');
  }
  try {
    await setDoc(doc(db, 'restaurants', uid, 'branding', 'logo'), {
      ownerId: uid,
      logoUrl: safeUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeRestaurantLogo(uid: string): Promise<void> {
  const path = `restaurants/${uid}/branding/logo`;
  try {
    await deleteDoc(doc(db, 'restaurants', uid, 'branding', 'logo'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMenuItem(
  uid: string,
  item: {
    id?: string;
    name: string;
    description: string;
    category: string;
    price: number;
    imageUrl: string;
    prepMinutes: number;
    available: boolean;
  }
): Promise<void> {
  const itemId = item.id || generateDocId('item');
  const path = `restaurants/${uid}/menuItems/${itemId}`;
  const safeImageUrl = sanitizeSafeImageUrl(item.imageUrl, {
    allowLocalAsset: true,
    allowDataImage: true,
  });
  const payload = {
    name: clampString(item.name, 80),
    description: clampString(item.description, 220),
    category: item.category,
    price: Math.max(0, Math.min(5000000, Math.round((Number(item.price) || 0) * 100) / 100)),
    imageUrl: clampString(safeImageUrl, 80000),
    prepMinutes: Math.max(1, Math.min(180, Math.round(Number(item.prepMinutes) || 10))),
    available: Boolean(item.available),
    updatedAt: serverTimestamp(),
  };

  try {
    if (item.id) {
      await updateDoc(doc(db, 'restaurants', uid, 'menuItems', itemId), payload);
    } else {
      await setDoc(doc(db, 'restaurants', uid, 'menuItems', itemId), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, item.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleMenuItemAvailability(
  uid: string,
  item: MenuItem
): Promise<void> {
  const path = `restaurants/${uid}/menuItems/${item.id}`;
  try {
    await updateDoc(doc(db, 'restaurants', uid, 'menuItems', item.id), {
      available: !item.available,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMenuItem(uid: string, itemId: string): Promise<void> {
  const path = `restaurants/${uid}/menuItems/${itemId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', uid, 'menuItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function applyStandardMenuCatalog(
  uid: string,
  replaceAllExisting: boolean
): Promise<void> {
  const colPath = `restaurants/${uid}/menuItems`;
  let existingItems: Array<{ id: string; name: string; category: string }> = [];

  try {
    const snap = await getDocs(collection(db, 'restaurants', uid, 'menuItems'));
    existingItems = snap.docs.map((d) => ({
      id: d.id,
      name: (d.data().name || '').toLowerCase(),
      category: d.data().category,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }

  // No borramos ningún producto existente del usuario. Solo agregamos los ítems del seed que no existan aún.
  const createBatch = writeBatch(db);
  let addedCount = 0;

  INITIAL_MENU_SEED.forEach((item, index) => {
    const id = `seed_item_${index + 1}`;
    const existsByName = existingItems.some((e) => e.name === item.name.toLowerCase());
    if (!existsByName) {
      createBatch.set(doc(db, 'restaurants', uid, 'menuItems', id), {
        ownerId: uid,
        name: clampString(item.name, 80),
        description: clampString(item.description, 220),
        category: item.category,
        price: item.price,
        imageUrl: clampString(item.imageUrl, 80000),
        prepMinutes: item.prepMinutes,
        available: item.available,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addedCount++;
    }
  });

  if (addedCount > 0) {
    try {
      await createBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, colPath);
    }
  }
}

export async function saveDriver(
  uid: string,
  driver: {
    id?: string;
    name: string;
    phone: string;
    vehicle: VehicleType;
    active: boolean;
  }
): Promise<void> {
  const driverId = driver.id || generateDocId('drv');
  const path = `restaurants/${uid}/drivers/${driverId}`;
  const payload = {
    name: clampString(driver.name, 80),
    phone: clampString(driver.phone, 30),
    vehicle: driver.vehicle,
    active: Boolean(driver.active),
    updatedAt: serverTimestamp(),
  };

  try {
    if (driver.id) {
      await updateDoc(doc(db, 'restaurants', uid, 'drivers', driverId), payload);
    } else {
      await setDoc(doc(db, 'restaurants', uid, 'drivers', driverId), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, driver.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleDriverActive(uid: string, driver: Driver): Promise<void> {
  const path = `restaurants/${uid}/drivers/${driver.id}`;
  try {
    await updateDoc(doc(db, 'restaurants', uid, 'drivers', driver.id), {
      active: !driver.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeDriver(uid: string, driverId: string): Promise<void> {
  const path = `restaurants/${uid}/drivers/${driverId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', uid, 'drivers', driverId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function normalizePhoneKey(phone: string): string {
  return phone.replace(/\D/g, '');
}

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function saveCustomer(
  uid: string,
  customer: {
    id?: string;
    name: string;
    phone: string;
    address: string;
  }
): Promise<string> {
  const customerId = customer.id || generateDocId('cli');
  const path = `restaurants/${uid}/customers/${customerId}`;
  const payload = {
    name: clampString(customer.name, 80),
    phone: clampString(customer.phone, 30),
    address: clampString(customer.address, 220),
    updatedAt: serverTimestamp(),
  };

  try {
    if (customer.id) {
      await updateDoc(doc(db, 'restaurants', uid, 'customers', customerId), payload);
    } else {
      await setDoc(doc(db, 'restaurants', uid, 'customers', customerId), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, customer.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
  return customerId;
}

export async function removeCustomer(uid: string, customerId: string): Promise<void> {
  const path = `restaurants/${uid}/customers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', uid, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertCustomerRecord(
  uid: string,
  existingCustomers: Customer[],
  input: { name: string; phone: string; address: string }
): Promise<{ id: string; created: boolean; updated: boolean }> {
  const name = clampString(input.name, 80);
  const phone = clampString(input.phone, 30);
  const address = clampString(input.address, 220);

  if (!name) {
    throw new Error('Ingresa el nombre del cliente.');
  }

  const phoneKey = normalizePhoneKey(phone);
  const nameKey = normalizeNameKey(name);

  const match = existingCustomers.find((c) => {
    const cPhone = normalizePhoneKey(c.phone);
    if (phoneKey.length >= 6 && cPhone && cPhone === phoneKey) return true;
    return normalizeNameKey(c.name) === nameKey;
  });

  if (match) {
    const nextPhone = phone || match.phone;
    const nextAddress = address || match.address;
    if (
      match.name === name &&
      match.phone === nextPhone &&
      match.address === nextAddress
    ) {
      return { id: match.id, created: false, updated: false };
    }
    await saveCustomer(uid, {
      id: match.id,
      name,
      phone: nextPhone,
      address: nextAddress,
    });
    return { id: match.id, created: false, updated: true };
  }

  const createdId = await saveCustomer(uid, { name, phone, address });
  return { id: createdId, created: true, updated: false };
}

export async function importCustomersFromOrders(
  uid: string,
  existingCustomers: Customer[],
  orders: DeliveryOrder[]
): Promise<number> {
  const seenPhones = new Set(
    existingCustomers.map((c) => normalizePhoneKey(c.phone)).filter((p) => p.length >= 6)
  );
  const seenNames = new Set(existingCustomers.map((c) => normalizeNameKey(c.name)));

  const toImport: Array<{ name: string; phone: string; address: string }> = [];
  for (const order of orders) {
    const name = clampString(order.customerName, 80);
    const phone = clampString(order.customerPhone, 30);
    const address = clampString(order.deliveryAddress, 220);
    if (!name || (!phone && !address)) continue;

    const phoneKey = normalizePhoneKey(phone);
    const nameKey = normalizeNameKey(name);
    if ((phoneKey.length >= 6 && seenPhones.has(phoneKey)) || seenNames.has(nameKey)) {
      continue;
    }

    if (phoneKey.length >= 6) seenPhones.add(phoneKey);
    seenNames.add(nameKey);
    toImport.push({ name, phone, address });
    if (toImport.length >= 100) break;
  }

  if (toImport.length === 0) return 0;

  const batch = writeBatch(db);
  toImport.forEach((c, idx) => {
    const customerId = `imp_${Date.now()}_${idx}`;
    batch.set(doc(db, 'restaurants', uid, 'customers', customerId), {
      ownerId: uid,
      name: c.name,
      phone: c.phone,
      address: c.address,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `restaurants/${uid}/customers`);
  }
  return toImport.length;
}

export async function savePrinter(
  uid: string,
  printer: {
    id?: string;
    name: string;
    brand: PrinterBrand;
    model: string;
    role: PrinterRole;
    paperWidth: PaperWidth;
    connectionType: PrinterConnection;
    ipAddress: string;
    port: number;
    copies: number;
    fontSize: PrinterFontSize;
    showLogo: boolean;
    autoCut: boolean;
    active: boolean;
  }
): Promise<void> {
  const printerId = printer.id || generateDocId('prt');
  const path = `restaurants/${uid}/printers/${printerId}`;
  const payload = {
    name: clampString(printer.name, 80),
    brand: printer.brand,
    model: clampString(printer.model, 60),
    role: printer.role,
    paperWidth: printer.paperWidth,
    connectionType: printer.connectionType,
    ipAddress: clampString(printer.ipAddress, 60),
    port: Math.max(1, Math.min(65535, Math.round(Number(printer.port) || 9100))),
    copies: Math.max(1, Math.min(5, Math.round(Number(printer.copies) || 1))),
    fontSize: printer.fontSize,
    showLogo: Boolean(printer.showLogo),
    autoCut: Boolean(printer.autoCut),
    active: Boolean(printer.active),
    updatedAt: serverTimestamp(),
  };

  try {
    if (printer.id) {
      await updateDoc(doc(db, 'restaurants', uid, 'printers', printerId), payload);
    } else {
      await setDoc(doc(db, 'restaurants', uid, 'printers', printerId), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, printer.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function togglePrinterActive(uid: string, printer: PrinterConfig): Promise<void> {
  const path = `restaurants/${uid}/printers/${printer.id}`;
  try {
    await updateDoc(doc(db, 'restaurants', uid, 'printers', printer.id), {
      active: !printer.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removePrinter(uid: string, printerId: string): Promise<void> {
  const path = `restaurants/${uid}/printers/${printerId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', uid, 'printers', printerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createDeliveryOrder(
  uid: string,
  currentNextFolio: number,
  input: {
    channel: DeliveryChannel;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    deliveryReference: string;
    zoneName: string;
    deliveryFee: number;
    items: OrderItem[];
    subtotal: number;
    total: number;
    paymentMethod: PaymentMethod;
    cashTendered: number;
    changeDue: number;
    driverId: string;
    driverName: string;
    kitchenNotes: string;
  }
): Promise<DeliveryOrder> {
  const orderId = generateDocId('ord');
  const orderPath = `restaurants/${uid}/orders/${orderId}`;

  const safeItems = input.items.slice(0, 40).map((it) => ({
    itemId: clampString(it.itemId, 128),
    name: clampString(it.name, 80),
    quantity: Math.max(1, Math.min(999, Math.round(it.quantity))),
    unitPrice: Math.max(0, Number(it.unitPrice) || 0),
    notes: clampString(it.notes, 160),
    subtotal: Math.max(0, Number(it.subtotal) || 0),
  }));

  const orderDocData = {
    ownerId: uid,
    folio: currentNextFolio,
    channel: input.channel,
    status: 'preparing' as OrderStatus,
    customerName: clampString(input.customerName, 80),
    customerPhone: clampString(input.customerPhone, 30),
    deliveryAddress: clampString(input.deliveryAddress, 220),
    deliveryReference: clampString(input.deliveryReference, 180),
    zoneName: clampString(input.zoneName, 60),
    deliveryFee: Math.max(0, Math.min(100000, Math.round(Number(input.deliveryFee) || 0))),
    items: safeItems,
    subtotal: Math.max(0, Math.min(50000000, Math.round(Number(input.subtotal) || 0))),
    total: Math.max(0, Math.min(50000000, Math.round(Number(input.total) || 0))),
    paymentMethod: input.paymentMethod,
    cashTendered: Math.max(0, Math.min(50000000, Math.round(Number(input.cashTendered) || 0))),
    changeDue: Math.max(0, Math.min(50000000, Math.round(Number(input.changeDue) || 0))),
    driverId: clampString(input.driverId, 128),
    driverName: clampString(input.driverName, 80),
    kitchenNotes: clampString(input.kitchenNotes, 240),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'restaurants', uid), {
    nextFolio: increment(1),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'restaurants', uid, 'orders', orderId), orderDocData);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, orderPath);
  }

  return {
    id: orderId,
    ...orderDocData,
    createdAt: undefined,
    updatedAt: undefined,
  };
}

export async function advanceOrderStatus(
  uid: string,
  orderId: string,
  nextStatus: OrderStatus
): Promise<void> {
  const path = `restaurants/${uid}/orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'restaurants', uid, 'orders', orderId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function assignDriverToOrder(
  uid: string,
  orderId: string,
  driver: { id: string; name: string },
  nextStatus: OrderStatus
): Promise<void> {
  const path = `restaurants/${uid}/orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'restaurants', uid, 'orders', orderId), {
      driverId: clampString(driver.id, 128),
      driverName: clampString(driver.name, 80),
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeDeliveryOrder(uid: string, orderId: string): Promise<void> {
  const path = `restaurants/${uid}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'restaurants', uid, 'orders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function openCashSession(
  uid: string,
  params: {
    sessionNumber: number;
    cashierName: string;
    openingAmount: number;
    openingNotes: string;
  }
): Promise<void> {
  const sessionId = generateDocId('caja');
  const path = `restaurants/${uid}/cashSessions/${sessionId}`;
  const openingAmount = Math.max(
    0,
    Math.min(50000000, Math.round(Number(params.openingAmount) || 0))
  );
  const sessionNumber = Math.max(
    1,
    Math.min(999999, Math.round(Number(params.sessionNumber) || 1))
  );

  try {
    await setDoc(doc(db, 'restaurants', uid, 'cashSessions', sessionId), {
      ownerId: uid,
      sessionNumber,
      status: 'open',
      cashierName: clampString(params.cashierName, 80) || 'Caja Principal',
      openingAmount,
      openingNotes: clampString(params.openingNotes, 200),
      closingNotes: '',
      movements: [],
      extraCashIn: 0,
      extraCashOut: 0,
      expectedCash: openingAmount,
      countedCash: 0,
      difference: 0,
      totalSales: 0,
      ordersCount: 0,
      cancelledCount: 0,
      cancelledTotal: 0,
      deliveryFeesTotal: 0,
      cashSales: 0,
      cardSales: 0,
      transferSales: 0,
      appSales: 0,
      channelBreakdown: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addCashMovement(
  uid: string,
  session: CashSession,
  input: {
    type: CashMovementType;
    amount: number;
    reason: string;
  }
): Promise<void> {
  if (session.movements.length >= 30) {
    throw new Error('Alcanzaste el máximo de 30 movimientos manuales para este turno.');
  }

  const amount = Math.max(1, Math.min(50000000, Math.round(Number(input.amount) || 0)));
  const timeLabel = new Date().toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const nextMovement: CashMovement = {
    id: generateDocId('mov'),
    type: input.type,
    amount,
    reason: clampString(input.reason, 120) || (input.type === 'in' ? 'Ingreso a caja' : 'Retiro de caja'),
    timeLabel,
  };

  const nextMovements = [...session.movements, nextMovement].slice(0, 30);
  const extraCashIn = nextMovements
    .filter((m) => m.type === 'in')
    .reduce((sum, m) => sum + m.amount, 0);
  const extraCashOut = nextMovements
    .filter((m) => m.type === 'out')
    .reduce((sum, m) => sum + m.amount, 0);

  const path = `restaurants/${uid}/cashSessions/${session.id}`;
  try {
    await updateDoc(doc(db, 'restaurants', uid, 'cashSessions', session.id), {
      movements: nextMovements,
      extraCashIn,
      extraCashOut,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function closeCashSession(
  uid: string,
  sessionId: string,
  summary: {
    countedCash: number;
    expectedCash: number;
    difference: number;
    totalSales: number;
    ordersCount: number;
    cancelledCount: number;
    cancelledTotal: number;
    deliveryFeesTotal: number;
    cashSales: number;
    cardSales: number;
    transferSales: number;
    appSales: number;
    channelBreakdown: ChannelSummaryEntry[];
    closingNotes: string;
  }
): Promise<void> {
  const path = `restaurants/${uid}/cashSessions/${sessionId}`;
  const clampMoney = (val: number) =>
    Math.max(0, Math.min(500000000, Math.round(Number(val) || 0)));
  const clampSignedMoney = (val: number) =>
    Math.max(-500000000, Math.min(500000000, Math.round(Number(val) || 0)));

  try {
    await updateDoc(doc(db, 'restaurants', uid, 'cashSessions', sessionId), {
      status: 'closed',
      countedCash: clampMoney(summary.countedCash),
      expectedCash: clampSignedMoney(summary.expectedCash),
      difference: clampSignedMoney(summary.difference),
      totalSales: clampMoney(summary.totalSales),
      ordersCount: Math.max(0, Math.min(100000, Math.round(summary.ordersCount))),
      cancelledCount: Math.max(0, Math.min(100000, Math.round(summary.cancelledCount))),
      cancelledTotal: clampMoney(summary.cancelledTotal),
      deliveryFeesTotal: clampMoney(summary.deliveryFeesTotal),
      cashSales: clampMoney(summary.cashSales),
      cardSales: clampMoney(summary.cardSales),
      transferSales: clampMoney(summary.transferSales),
      appSales: clampMoney(summary.appSales),
      channelBreakdown: summary.channelBreakdown.slice(0, 10).map((entry) => ({
        channel: clampString(entry.channel, 40),
        count: Math.max(0, Math.round(entry.count)),
        amount: clampMoney(entry.amount),
      })),
      closingNotes: clampString(summary.closingNotes, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface DeliveryShiftOrderItem {
  id: string;
  folio: number;
  customerName: string;
  total: number;
  deliveryFee: number;
  paymentMethod: PaymentMethod;
  driverName?: string;
  status: OrderStatus;
  address?: string;
}

export interface ShiftMetrics {
  expectedCash: number;
  totalSales: number;
  foodSales: number;
  ordersCount: number;
  activeOrdersCount: number;
  cancelledCount: number;
  cancelledTotal: number;
  deliveryFeesTotal: number;
  deliveryOrdersCount: number;
  deliveryOrdersTotal: number;
  deliveryOrders: DeliveryShiftOrderItem[];
  cashSales: number;
  cardSales: number;
  transferSales: number;
  appSales: number;
  channelBreakdown: ChannelSummaryEntry[];
}

export function computeShiftMetrics(
  session: CashSession,
  orders: DeliveryOrder[]
): ShiftMetrics {
  const openMs = session.createdAt ? session.createdAt.toMillis() : Date.now() - 5000;
  const isClosed = session.status === 'closed';
  const closeMs = session.updatedAt ? session.updatedAt.toMillis() : 0;

  if (isClosed) {
    const closedShiftOrders = orders.filter((o) => {
      if (!o.createdAt || openMs === 0) return false;
      const ms = o.createdAt.toMillis();
      return ms >= openMs && (closeMs > 0 ? ms <= closeMs + 2000 : true);
    });
    const closedDeliveryOrders = closedShiftOrders.filter(
      (o) => o.status !== 'cancelled' && formatOrderChannel(o.channel) === 'Delivery'
    );
    const fallbackDeliveryEntry = (session.channelBreakdown || []).find(
      (c) => formatOrderChannel(c.channel) === 'Delivery'
    );

    return {
      expectedCash: session.expectedCash,
      totalSales: session.totalSales,
      foodSales: Math.max(0, session.totalSales - session.deliveryFeesTotal),
      ordersCount: session.ordersCount,
      activeOrdersCount: 0,
      cancelledCount: session.cancelledCount,
      cancelledTotal: session.cancelledTotal,
      deliveryFeesTotal: session.deliveryFeesTotal,
      deliveryOrdersCount:
        closedDeliveryOrders.length > 0
          ? closedDeliveryOrders.length
          : fallbackDeliveryEntry?.count || 0,
      deliveryOrdersTotal:
        closedDeliveryOrders.length > 0
          ? closedDeliveryOrders.reduce((s, o) => s + o.deliveryFee, 0)
          : fallbackDeliveryEntry?.amount || 0,
      deliveryOrders: closedDeliveryOrders.map((o) => ({
        id: o.id,
        folio: o.folio,
        customerName: o.customerName || 'Cliente',
        total: o.total,
        deliveryFee: o.deliveryFee,
        paymentMethod: o.paymentMethod,
        driverName: o.driverName || '',
        status: o.status,
        address: o.deliveryAddress || '',
      })),
      cashSales: session.cashSales,
      cardSales: session.cardSales,
      transferSales: session.transferSales,
      appSales: session.appSales,
      channelBreakdown: session.channelBreakdown || [],
    };
  }

  const shiftOrders = orders.filter((order) =>
    order.createdAt ? order.createdAt.toMillis() >= openMs : true
  );

  const validOrders = shiftOrders.filter((o) => o.status !== 'cancelled');
  const cancelledOrders = shiftOrders.filter((o) => o.status === 'cancelled');
  const activeOrdersCount = validOrders.filter((o) => o.status !== 'delivered').length;

  const totalSales = validOrders.reduce((s, o) => s + o.total, 0);
  const foodSales = validOrders.reduce((s, o) => s + Math.max(0, o.total - o.deliveryFee), 0);
  const cancelledTotal = cancelledOrders.reduce((s, o) => s + o.total, 0);
  const deliveryFeesTotal = validOrders.reduce((s, o) => s + o.deliveryFee, 0);

  const deliveryValidOrders = validOrders.filter(
    (o) => formatOrderChannel(o.channel) === 'Delivery'
  );
  const deliveryOrdersCount = deliveryValidOrders.length;
  const deliveryOrdersTotal = deliveryValidOrders.reduce((s, o) => s + o.deliveryFee, 0);
  const deliveryOrders: DeliveryShiftOrderItem[] = deliveryValidOrders.map((o) => ({
    id: o.id,
    folio: o.folio,
    customerName: o.customerName || 'Cliente',
    total: o.total,
    deliveryFee: o.deliveryFee,
    paymentMethod: o.paymentMethod,
    driverName: o.driverName || '',
    status: o.status,
    address: o.deliveryAddress || '',
  }));

  const cashSales = validOrders
    .filter((o) => o.paymentMethod === 'Efectivo')
    .reduce((s, o) => s + o.total, 0);
  const cardSales = validOrders
    .filter((o) => o.paymentMethod === 'Tarjeta al recibir')
    .reduce((s, o) => s + o.total, 0);
  const transferSales = validOrders
    .filter((o) => o.paymentMethod === 'Transferencia')
    .reduce((s, o) => s + o.total, 0);
  const appSales = validOrders
    .filter((o) => o.paymentMethod === 'Pagado en App')
    .reduce((s, o) => s + o.total, 0);

  const channelMap = new Map<string, { count: number; amount: number }>();
  validOrders.forEach((o) => {
    const channelKey = formatOrderChannel(o.channel);
    const prev = channelMap.get(channelKey) || { count: 0, amount: 0 };
    channelMap.set(channelKey, {
      count: prev.count + 1,
      amount: prev.amount + o.total,
    });
  });

  const channelBreakdown: ChannelSummaryEntry[] = Array.from(channelMap.entries()).map(
    ([channel, stats]) => ({
      channel,
      count: stats.count,
      amount: stats.amount,
    })
  );

  const expectedCash =
    session.openingAmount + cashSales + session.extraCashIn - session.extraCashOut;

  return {
    expectedCash,
    totalSales,
    foodSales,
    ordersCount: validOrders.length,
    activeOrdersCount,
    cancelledCount: cancelledOrders.length,
    cancelledTotal,
    deliveryFeesTotal,
    deliveryOrdersCount,
    deliveryOrdersTotal,
    deliveryOrders,
    cashSales,
    cardSales,
    transferSales,
    appSales,
    channelBreakdown,
  };
}

export async function logSecurityEvent(
  uid: string,
  type: SecurityEventType,
  detail: string
): Promise<void> {
  const eventId = generateDocId('sec');
  const path = `restaurants/${uid}/securityEvents/${eventId}`;
  try {
    await setDoc(doc(db, 'restaurants', uid, 'securityEvents', eventId), {
      ownerId: uid,
      type,
      detail: clampString(detail, 200) || type,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveTwoFactorConfig(
  uid: string,
  hasExistingDoc: boolean,
  params: {
    enabled: boolean;
    method: TwoFactorMethod;
    totpSecret: string;
    secondarySalt: string;
    secondaryHash: string;
    backupCodeHashes: string[];
    autoLockMinutes: number;
  }
): Promise<void> {
  const path = `restaurants/${uid}/security/twoFactor`;
  const payload = {
    enabled: Boolean(params.enabled),
    method: params.method,
    totpSecret: clampString(params.totpSecret, 128),
    secondarySalt: clampString(params.secondarySalt, 64),
    secondaryHash: clampString(params.secondaryHash, 128),
    backupCodeHashes: params.backupCodeHashes.slice(0, 8),
    autoLockMinutes: Math.max(0, Math.min(120, Math.round(params.autoLockMinutes || 0))),
    failedAttempts: 0,
    lockUntilMs: 0,
    updatedAt: serverTimestamp(),
  };

  try {
    if (hasExistingDoc) {
      await updateDoc(doc(db, 'restaurants', uid, 'security', 'twoFactor'), payload);
    } else {
      await setDoc(doc(db, 'restaurants', uid, 'security', 'twoFactor'), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      hasExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function recordTwoFactorFailure(
  uid: string,
  currentAttempts: number
): Promise<{ nextAttempts: number; lockUntilMs: number }> {
  const path = `restaurants/${uid}/security/twoFactor`;
  const lockUntilMs = currentAttempts + 1 >= 5 ? Date.now() + 5 * 60 * 1000 : 0;
  if (currentAttempts >= 20) {
    return { nextAttempts: 20, lockUntilMs };
  }
  const nextAttempts = Math.min(20, Math.max(1, currentAttempts + 1));
  try {
    await updateDoc(doc(db, 'restaurants', uid, 'security', 'twoFactor'), {
      failedAttempts: nextAttempts,
      lockUntilMs,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return { nextAttempts, lockUntilMs };
}

export async function recordTwoFactorSuccess(
  uid: string,
  remainingBackupHashes: string[]
): Promise<void> {
  const path = `restaurants/${uid}/security/twoFactor`;
  try {
    await updateDoc(doc(db, 'restaurants', uid, 'security', 'twoFactor'), {
      failedAttempts: 0,
      lockUntilMs: 0,
      backupCodeHashes: remainingBackupHashes.slice(0, 8),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export const PRIMARY_ADMIN_EMAIL = 'jgutierrezlucena@gmail.com';

export function isPrimaryAdmin(email?: string | null): boolean {
  if (!email) return false;
  return email.toLowerCase().trim() === PRIMARY_ADMIN_EMAIL;
}

export function isPlatformAdmin(email?: string | null): boolean {
  return isPrimaryAdmin(email);
}

export interface GlobalPlatformConfig {
  stripePaymentLink?: string;
  membershipPrice?: number;
  membershipCurrency?: string;
  membershipPlanName?: string;
  adminContactPhone?: string;
  adminEmail?: string;
  updatedAt?: unknown;
}

export async function getGlobalPlatformConfig(): Promise<GlobalPlatformConfig> {
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'global'));
    if (snap.exists()) {
      return snap.data() as GlobalPlatformConfig;
    }
  } catch (err) {
    console.warn('No se pudo leer platformConfig/global:', err);
  }
  return {};
}

export async function saveGlobalPlatformConfig(
  config: Partial<GlobalPlatformConfig>
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (config.stripePaymentLink !== undefined) {
    payload.stripePaymentLink = clampString(config.stripePaymentLink, 300);
  }
  if (config.membershipPrice !== undefined && Number.isFinite(Number(config.membershipPrice))) {
    const raw = Math.max(0, Math.min(50000000, Number(config.membershipPrice)));
    payload.membershipPrice = Math.round(raw * 100) / 100;
  }
  if (config.membershipCurrency !== undefined) {
    payload.membershipCurrency = getCurrencyOption(config.membershipCurrency).code;
  }
  if (config.membershipPlanName !== undefined) {
    payload.membershipPlanName = clampString(config.membershipPlanName, 80) || SUBSCRIPTION_PLAN.name;
  }
  if (config.adminContactPhone !== undefined) {
    payload.adminContactPhone = clampString(config.adminContactPhone, 30);
  }
  if (config.adminEmail !== undefined) {
    payload.adminEmail = clampString(config.adminEmail, 120);
  }

  try {
    await setDoc(doc(db, 'platformConfig', 'global'), payload, { merge: true });
  } catch (err) {
    console.error('Error guardando platformConfig/global:', err);
    throw err;
  }
}

export interface AdminRestaurantRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  phone: string;
  address: string;
  nextFolio: number;
  deliveryZonesCount: number;
  createdAtMs: number;
  createdAtFormatted: string;
  subscriptionStatus: SubscriptionTierStatus;
  isLifetimeAdmin: boolean;
  activeUntilMs: number;
  trialEndsAtMs: number;
  hoursRemainingInTrial: number;
  daysRemaining: number;
}

export async function fetchAllRestaurantsForAdmin(
  currentAdminUid?: string
): Promise<AdminRestaurantRecord[]> {
  try {
    const snap = await getDocs(collection(db, 'restaurants'));
    const records: AdminRestaurantRecord[] = [];

    for (const d of snap.docs) {
      const data = d.data();
      let createdAtMs = Date.now();
      if (data.createdAt && typeof data.createdAt.toMillis === 'function') {
        createdAtMs = data.createdAt.toMillis();
      } else if (data.createdAt && typeof data.createdAt.seconds === 'number') {
        createdAtMs = data.createdAt.seconds * 1000;
      }

      let subStatus: SubscriptionTierStatus = 'trial';
      let activeUntilMs = 0;
      let trialEndsAtMs = createdAtMs + SUBSCRIPTION_PLAN.trialDays * 24 * 3600 * 1000;
      let hasAdminGrant = false;

      const [subResult, adminResult] = await Promise.allSettled([
        getDoc(doc(db, 'restaurants', d.id, 'subscription', 'status')),
        getDoc(doc(db, 'admins', d.id)),
      ]);

      if (subResult.status === 'fulfilled' && subResult.value.exists()) {
        const subData = subResult.value.data();
        subStatus = (subData.status as SubscriptionTierStatus) || 'trial';
        activeUntilMs = Number(subData.activeUntilMs) || 0;
        if (typeof subData.trialEndsAtMs === 'number' && Number.isFinite(subData.trialEndsAtMs)) {
          trialEndsAtMs = subData.trialEndsAtMs;
        } else if (
          typeof subData.trialStartsAtMs === 'number' &&
          Number.isFinite(subData.trialStartsAtMs) &&
          subData.trialStartsAtMs > 0
        ) {
          trialEndsAtMs = subData.trialStartsAtMs + SUBSCRIPTION_PLAN.trialDays * 24 * 3600 * 1000;
        }
      }

      if (adminResult.status === 'fulfilled' && adminResult.value.exists()) {
        const adminData = adminResult.value.data();
        if (adminData.active !== false) {
          hasAdminGrant = true;
          subStatus = 'lifetime';
        }
      }

      if (currentAdminUid && d.id === currentAdminUid) {
        subStatus = 'lifetime';
      }

      const now = Date.now();
      let daysRemaining = 0;
      let hoursRemainingInTrial = 0;

      if (subStatus === 'lifetime') {
        daysRemaining = 9999;
      } else if (subStatus === 'active') {
        if (activeUntilMs > now) {
          daysRemaining = computeCalendarDaysRemaining(activeUntilMs, now);
          hoursRemainingInTrial = computeTrialHoursRemaining(activeUntilMs, now);
        } else {
          subStatus = 'expired';
          daysRemaining = 0;
        }
      } else if (subStatus === 'trial') {
        if (trialEndsAtMs > now) {
          hoursRemainingInTrial = computeTrialHoursRemaining(trialEndsAtMs, now);
          daysRemaining = computeCalendarDaysRemaining(trialEndsAtMs, now);
        } else {
          subStatus = 'expired';
          daysRemaining = 0;
        }
      }

      records.push({
        id: d.id,
        ownerId: data.ownerId || d.id,
        ownerEmail: typeof data.ownerEmail === 'string' ? data.ownerEmail : '',
        name: data.name || 'Sin nombre',
        phone: data.phone || '',
        address: data.address || '',
        nextFolio: Number(data.nextFolio) || 1,
        deliveryZonesCount: Array.isArray(data.deliveryZones) ? data.deliveryZones.length : 0,
        createdAtMs,
        createdAtFormatted: new Date(createdAtMs).toLocaleDateString('es-CL', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        subscriptionStatus: subStatus,
        isLifetimeAdmin: Boolean(
          (currentAdminUid && d.id === currentAdminUid) ||
          hasAdminGrant ||
          subStatus === 'lifetime'
        ),
        activeUntilMs,
        trialEndsAtMs,
        hoursRemainingInTrial,
        daysRemaining,
      });
    }

    records.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return records;
  } catch (error) {
    console.error('Error obteniendo restaurantes para admin:', error);
    throw error;
  }
}

export async function adminActivateRestaurant(targetUid: string, days: number): Promise<void> {
  const activeUntilMs = Date.now() + days * 24 * 60 * 60 * 1000;
  await setDoc(
    doc(db, 'restaurants', targetUid, 'subscription', 'status'),
    {
      ownerId: targetUid,
      status: 'active',
      activeUntilMs,
      lastPaymentDate: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function adminDeactivateRestaurant(targetUid: string): Promise<void> {
  await setDoc(
    doc(db, 'restaurants', targetUid, 'subscription', 'status'),
    {
      ownerId: targetUid,
      status: 'expired',
      activeUntilMs: 0,
      trialEndsAtMs: 0,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function adminSetDaysRemaining(targetUid: string, days: number): Promise<void> {
  const activeUntilMs = Date.now() + Math.max(0, days) * 24 * 60 * 60 * 1000;
  await setDoc(
    doc(db, 'restaurants', targetUid, 'subscription', 'status'),
    {
      ownerId: targetUid,
      status: days > 0 ? 'active' : 'expired',
      activeUntilMs: days > 0 ? activeUntilMs : 0,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function adminResetRestaurantTrial(targetUid: string, hours = 48): Promise<void> {
  const trialEndsAtMs = Date.now() + hours * 3600 * 1000;
  await setDoc(
    doc(db, 'restaurants', targetUid, 'subscription', 'status'),
    {
      ownerId: targetUid,
      status: 'trial',
      trialEndsAtMs,
      activeUntilMs: 0,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function adminGrantLifetimeAdmin(
  targetUid: string,
  grantedByUid: string,
  restaurantName: string
): Promise<void> {
  if (!targetUid || !grantedByUid) {
    throw new Error('Identificadores de usuario inválidos.');
  }
  const safeName = clampString(restaurantName || 'Restaurante', 80) || 'Restaurante';
  const adminRef = doc(db, 'admins', targetUid);
  const existingAdminSnap = await getDoc(adminRef);

  if (existingAdminSnap.exists()) {
    await updateDoc(adminRef, {
      grantedByUid,
      restaurantName: safeName,
      active: true,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(adminRef, {
      targetUid,
      grantedByUid,
      restaurantName: safeName,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await setDoc(
    doc(db, 'restaurants', targetUid, 'subscription', 'status'),
    {
      ownerId: targetUid,
      status: 'lifetime',
      planName: 'Plan Pro Vitalicio (Administrador)',
      priceUsd: 0,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function adminRevokeLifetimeAdmin(
  targetUid: string,
  currentAdminUid?: string
): Promise<void> {
  if (!targetUid) {
    throw new Error('Identificador de usuario inválido.');
  }
  if (currentAdminUid && targetUid === currentAdminUid) {
    throw new Error('No puedes quitar el rol de Administrador Vitalicio a tu propia cuenta principal.');
  }

  try {
    const adminRef = doc(db, 'admins', targetUid);
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      await deleteDoc(adminRef);
    }
  } catch (err) {
    console.warn('No se pudo eliminar registro en /admins:', err);
  }

  const now = Date.now();
  const trialEndsAtMs = now + SUBSCRIPTION_PLAN.trialDays * 24 * 60 * 60 * 1000;
  await setDoc(
    doc(db, 'restaurants', targetUid, 'subscription', 'status'),
    {
      ownerId: targetUid,
      status: 'trial',
      planName: SUBSCRIPTION_PLAN.name,
      priceUsd: SUBSCRIPTION_PLAN.priceUsd,
      trialStartsAtMs: now,
      trialEndsAtMs,
      activeUntilMs: 0,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function adminDeleteRestaurant(targetUid: string): Promise<void> {
  const extraRefs: DocumentReference[] = [];

  try {
    const adminSnap = await getDoc(doc(db, 'admins', targetUid));
    if (adminSnap.exists()) {
      extraRefs.push(adminSnap.ref);
    }
  } catch (err) {
    console.warn('No se pudo leer el documento de administrador:', err);
  }

  try {
    const subSnap = await getDoc(doc(db, 'restaurants', targetUid, 'subscription', 'status'));
    if (subSnap.exists()) {
      extraRefs.push(subSnap.ref);
    }
  } catch (err) {
    console.warn('No se pudo leer el documento de suscripción:', err);
  }

  try {
    const twoFactorSnap = await getDoc(doc(db, 'restaurants', targetUid, 'security', 'twoFactor'));
    if (twoFactorSnap.exists()) {
      extraRefs.push(twoFactorSnap.ref);
    }
  } catch (err) {
    console.warn('No se pudo leer el documento de seguridad 2FA:', err);
  }

  try {
    const secEventsSnap = await getDocs(collection(db, 'restaurants', targetUid, 'securityEvents'));
    secEventsSnap.docs.forEach((d) => extraRefs.push(d.ref));
  } catch (err) {
    console.warn('No se pudieron listar eventos de seguridad:', err);
  }

  const CHUNK_SIZE = 400;
  for (let i = 0; i < extraRefs.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    extraRefs.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }

  await resetRestaurantWorkspace(targetUid);
}


export async function getOrInitSubscription(
  uid: string,
  userEmail: string,
  restaurantCreatedAtMs?: number,
  isDynamicAdmin = false
): Promise<SubscriptionConfig> {
  let hasLifetimeAdmin = isPrimaryAdmin(userEmail) || isDynamicAdmin;

  if (!hasLifetimeAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      if (adminSnap.exists() && adminSnap.data()?.active !== false) {
        hasLifetimeAdmin = true;
      }
    } catch {
      // Ignorar si no existe o no está autorizado
    }
  }

  if (hasLifetimeAdmin) {
    const adminSub: SubscriptionConfig = {
      ownerId: uid,
      status: 'lifetime',
      planName: 'Plan Pro Vitalicio (Administrador)',
      priceUsd: 0,
      trialStartsAtMs: Date.now() - 365 * 24 * 60 * 60 * 1000,
      trialEndsAtMs: Date.now() + 365 * 24 * 60 * 60 * 1000,
      activeUntilMs: Date.now() + 365 * 10 * 24 * 60 * 60 * 1000,
      stripePaymentLink: '',
    };
    void setDoc(
      doc(db, 'restaurants', uid, 'subscription', 'status'),
      {
        ...adminSub,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ).catch(() => {
      // Ignorar si aún no existe documento o no hay conexión
    });
    return adminSub;
  }

  // Obtener configuración global (enlace de pago, monto y moneda de membresía) si está disponible
  let globalStripeLink = '';
  let globalMembershipPrice = SUBSCRIPTION_PLAN.priceUsd;
  let globalMembershipCurrency = SUBSCRIPTION_PLAN.currency;
  let globalPlanName = SUBSCRIPTION_PLAN.name;
  try {
    const globalConfig = await getGlobalPlatformConfig();
    globalStripeLink = globalConfig.stripePaymentLink || '';
    if (
      typeof globalConfig.membershipPrice === 'number' &&
      Number.isFinite(globalConfig.membershipPrice) &&
      globalConfig.membershipPrice >= 0
    ) {
      globalMembershipPrice = globalConfig.membershipPrice;
    }
    if (globalConfig.membershipCurrency) {
      globalMembershipCurrency = getCurrencyOption(globalConfig.membershipCurrency).code;
    }
    if (globalConfig.membershipPlanName) {
      globalPlanName = globalConfig.membershipPlanName;
    }
  } catch {
    // Si no está disponible, continuar
  }

  let effectiveCreatedAtMs = restaurantCreatedAtMs;
  if (!effectiveCreatedAtMs) {
    try {
      const restSnap = await getDoc(doc(db, 'restaurants', uid));
      if (restSnap.exists()) {
        const rData = restSnap.data();
        if (rData.createdAt && typeof rData.createdAt.toMillis === 'function') {
          effectiveCreatedAtMs = rData.createdAt.toMillis();
        } else if (rData.createdAt && typeof rData.createdAt.seconds === 'number') {
          effectiveCreatedAtMs = rData.createdAt.seconds * 1000;
        }
      }
    } catch {
      // Ignorar si aún no existe documento de restaurante
    }
  }

  try {
    const subDocRef = doc(db, 'restaurants', uid, 'subscription', 'status');
    const snap = await getDoc(subDocRef);
    if (snap.exists()) {
      const data = snap.data();
      const now = Date.now();
      const trialStartsAtMs =
        typeof data.trialStartsAtMs === 'number' && Number.isFinite(data.trialStartsAtMs) && data.trialStartsAtMs > 0
          ? data.trialStartsAtMs
          : effectiveCreatedAtMs || now;
      const trialEndsAtMs =
        typeof data.trialEndsAtMs === 'number' && Number.isFinite(data.trialEndsAtMs)
          ? data.trialEndsAtMs
          : trialStartsAtMs + SUBSCRIPTION_PLAN.trialDays * 24 * 60 * 60 * 1000;
      const activeUntilMs = Number(data.activeUntilMs) || 0;
      let status: SubscriptionTierStatus = data.status || 'trial';
      const originalStatus = status;

      if (status === 'active') {
        if (activeUntilMs > 0 && now > activeUntilMs) {
          status = 'expired';
        }
      } else if (status === 'trial') {
        if (now > trialEndsAtMs) {
          status = 'expired';
        }
      }

      if (status === 'expired' && originalStatus !== 'expired') {
        void setDoc(
          subDocRef,
          {
            ownerId: uid,
            status: 'expired',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(() => {});
      }

      return {
        ownerId: uid,
        status,
        planName: globalPlanName || data.planName || SUBSCRIPTION_PLAN.name,
        priceUsd: globalMembershipPrice,
        currencyCode: globalMembershipCurrency,
        trialStartsAtMs,
        trialEndsAtMs,
        activeUntilMs,
        stripePaymentLink: data.stripePaymentLink || globalStripeLink || '',
        lastPaymentDate: data.lastPaymentDate || '',
      };
    }

    const now = Date.now();
    const trialStartsAtMs = effectiveCreatedAtMs || now;
    const trialEndsAtMs = trialStartsAtMs + SUBSCRIPTION_PLAN.trialDays * 24 * 60 * 60 * 1000;
    const status: SubscriptionTierStatus = now <= trialEndsAtMs ? 'trial' : 'expired';

    const newSub: SubscriptionConfig = {
      ownerId: uid,
      status,
      planName: globalPlanName,
      priceUsd: globalMembershipPrice,
      currencyCode: globalMembershipCurrency,
      trialStartsAtMs,
      trialEndsAtMs,
      activeUntilMs: 0,
      stripePaymentLink: globalStripeLink || '',
    };

    await setDoc(doc(db, 'restaurants', uid, 'subscription', 'status'), {
      ...newSub,
      updatedAt: serverTimestamp(),
    });

    return newSub;
  } catch (error) {
    console.warn('No se pudo sincronizar suscripción en Firestore, usando modo local:', error);
    return {
      ownerId: uid,
      status: hasLifetimeAdmin ? 'lifetime' : 'trial',
      planName: globalPlanName,
      priceUsd: globalMembershipPrice,
      currencyCode: globalMembershipCurrency,
      trialStartsAtMs: Date.now(),
      trialEndsAtMs: Date.now() + 48 * 3600 * 1000,
      activeUntilMs: 0,
      stripePaymentLink: globalStripeLink || '',
    };
  }
}

export async function updateSubscriptionStatus(
  uid: string,
  status: SubscriptionTierStatus,
  days = 30,
  stripePaymentLink?: string
): Promise<void> {
  const activeUntilMs = status === 'active' ? Date.now() + days * 24 * 60 * 60 * 1000 : 0;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    status,
    activeUntilMs,
    updatedAt: serverTimestamp(),
  };
  if (stripePaymentLink !== undefined) {
    const cleaned = clampString(stripePaymentLink, 300);
    payload.stripePaymentLink = cleaned;
    // Guardar también en la configuración global para que todos los restaurantes la reciban
    void saveGlobalPlatformConfig({ stripePaymentLink: cleaned }).catch((e) =>
      console.warn('No se pudo sincronizar enlace global en platformConfig:', e)
    );
  }
  if (status === 'active') {
    payload.lastPaymentDate = new Date().toISOString();
  }

  try {
    await setDoc(doc(db, 'restaurants', uid, 'subscription', 'status'), payload, { merge: true });
  } catch (error) {
    console.error('Error guardando estado de suscripción:', error);
  }
}

