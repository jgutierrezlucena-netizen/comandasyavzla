import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  DollarSign,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderPlus,
  Globe,
  ImagePlus,
  KeyRound,
  Link2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Power,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Shield,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  Trash2,
  Usb,
  UserPlus,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import {
  Customer,
  DeliveryOrder,
  DeliveryZone,
  Driver,
  GlobalMembershipConfig,
  LATAM_CURRENCIES,
  MENU_CATEGORIES,
  MenuCategory,
  MenuItem,
  PRINTER_BRANDS,
  PRINTER_CONNECTIONS,
  PRINTER_MODEL_SUGGESTIONS,
  PRINTER_ROLES,
  PaperWidth,
  PrinterBrand,
  PrinterConfig,
  PrinterConnection,
  PrinterFontSize,
  PrinterRole,
  RestaurantConfig,
  SecurityEvent,
  SubscriptionConfig,
  SUBSCRIPTION_PLAN,
  TwoFactorConfig,
  VEHICLE_TYPES,
  VehicleType,
  computeCalendarDaysRemaining,
  computeTrialHoursRemaining,
  formatCurrency,
  formatMembershipPrice,
  getCurrencyOption,
  getRestaurantCategories,
} from '../types';
import {
  AdminRestaurantRecord,
  PRIMARY_ADMIN_EMAIL,
  adminActivateRestaurant,
  adminDeactivateRestaurant,
  adminDeleteRestaurant,
  adminGrantLifetimeAdmin,
  adminResetRestaurantTrial,
  adminRevokeLifetimeAdmin,
  adminSetDaysRemaining,
  adminUpdateRestaurantRegistration,
  fetchAllRestaurantsForAdmin,
  importCustomersFromOrders,
  isPrimaryAdmin,
  logSecurityEvent,
  removeCustomer,
  removeDriver,
  removeMenuItem,
  removePrinter,
  removeRestaurantLogo,
  renameMenuCategoryItems,
  resetRestaurantWorkspace,
  saveCustomer,
  saveDriver,
  saveMenuItem,
  savePrinter,
  saveRestaurantLogo,
  toggleDriverActive,
  toggleMenuItemAvailability,
  togglePrinterActive,
  updateRestaurantCategories,
  updateRestaurantCurrency,
  updateRestaurantSettings,
} from '../services/restaurantService';
import {
  changeUserPassword,
  resetPassword,
  translateAuthError,
} from '../firebase';
import { evaluatePasswordStrength } from '../utils/securityCrypto';
import {
  buildStoreAccessUrl,
  buildStoreInviteMessage,
} from '../utils/storeLink';
import { optimizeDishImage, optimizeLogoImage } from '../utils/logoImage';
import {
  buildTestCutEscPosBytes,
  forgetAuthorizedUsbDevices,
  getAuthorizedSerialCount,
  getAuthorizedUsbCount,
  getSavedSerialBaudRate,
  isEmbeddedInIframe,
  isWebSerialSupported,
  isWebUsbSupported,
  isWebUsbVerified,
  requestSerialPrinterPort,
  requestUsbPrinterDevice,
  resetLocalPrinterPreferences,
  saveSerialBaudRate,
  sendEscPosDirect,
} from '../utils/escposPrinter';
import { TwoFactorSettingsCard } from './TwoFactorSettingsCard';
import { PWAInstallAndApkCard } from './PWAInstallButton';
import {
  PrintToneSettings,
  loadAutoPrintOnOrder,
  loadPrintToneSettings,
  resetPrintToneSettings,
  saveAutoPrintOnOrder,
  subscribeAutoPrintOnOrder,
  subscribePrintToneSettings,
} from '../utils/printToneSettings';
import { PrintToneConfigurator } from './PrintToneConfigurator';
import { CURRENT_APP_VERSION } from '../services/updateChecker';
import {
  QZ_DEFAULT_PRINTER_NAME,
  QzTraySettings,
  buildTestQzTicketText,
  loadQzTraySettings,
  printRawTicketWithQzTray,
  printVisualTicketWithQzTray,
  renderTestQzVisualHex,
  saveQzTraySettings,
  subscribeQzTraySettings,
} from '../utils/qzTrayPrinter';

export type ManageTab = 'menu' | 'customers' | 'drivers' | 'zones' | 'printers' | 'account';

interface MenuDriversViewProps {
  uid: string;
  userEmail: string;
  hasPasswordProvider: boolean;
  restaurant: RestaurantConfig;
  logoUrl: string;
  menuItems: MenuItem[];
  drivers: Driver[];
  customers: Customer[];
  orders: DeliveryOrder[];
  printers: PrinterConfig[];
  twoFactor: TwoFactorConfig | null;
  securityEvents: SecurityEvent[];
  subscription?: SubscriptionConfig | null;
  globalMembership?: GlobalMembershipConfig;
  initialSubTab?: ManageTab;
  initialSubTabTick?: number;
  onLockSession: () => void;
  onTwoFactorActivated: () => void;
  onWorkspaceReset: () => void;
  onTestPrinter: (printer: PrinterConfig) => void;
  onUpdateStripeLink?: (link: string) => Promise<void>;
  onSaveGlobalMembership?: (config: Partial<GlobalMembershipConfig>) => Promise<void>;
  onActivateSubscription?: (days: number) => Promise<void>;
}

export function MenuDriversView({
  uid,
  userEmail,
  hasPasswordProvider,
  restaurant,
  logoUrl,
  menuItems,
  drivers,
  customers,
  orders,
  printers,
  twoFactor,
  securityEvents,
  subscription,
  globalMembership,
  initialSubTab,
  initialSubTabTick,
  onLockSession,
  onTwoFactorActivated,
  onWorkspaceReset,
  onTestPrinter,
  onUpdateStripeLink,
  onSaveGlobalMembership,
  onActivateSubscription,
}: MenuDriversViewProps) {
  const [tab, setTab] = useState<ManageTab>(initialSubTab || 'menu');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (initialSubTab) {
      setTab(initialSubTab);
      setFeedback('');
      setErrorMsg('');
    }
  }, [initialSubTab, initialSubTabTick]);

  // Formulario de platillo
  const [editingItemId, setEditingItemId] = useState<string | undefined>(undefined);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemCategory, setItemCategory] = useState<string>('Empanadas');
  const [itemPrice, setItemPrice] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [optimizingDishPhoto, setOptimizingDishPhoto] = useState(false);
  const [itemAvailable, setItemAvailable] = useState(true);
  const [savingItem, setSavingItem] = useState(false);

  // Categorías del menú
  const [categoriesList, setCategoriesList] = useState<string[]>(() => getRestaurantCategories(restaurant));
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryIndex, setEditingCategoryIndex] = useState<number | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [confirmDeleteCategoryIdx, setConfirmDeleteCategoryIdx] = useState<number | null>(null);
  const [savingCategories, setSavingCategories] = useState(false);

  useEffect(() => {
    const nextCats = getRestaurantCategories(restaurant);
    setCategoriesList(nextCats);
    setItemCategory((prev) => (nextCats.includes(prev) ? prev : nextCats[0] || 'Empanadas'));
  }, [restaurant]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    const name = newCategoryName.trim();
    if (!name) return;
    if (categoriesList.map(c => c.toLowerCase()).includes(name.toLowerCase())) {
      setErrorMsg('Esa categoría ya existe.');
      return;
    }
    const next = [...categoriesList, name];
    setSavingCategories(true);
    try {
      await updateRestaurantCategories(uid, next);
      setCategoriesList(next);
      setNewCategoryName('');
      setFeedback(`Categoría "${name}" agregada con éxito.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar categoría.');
    } finally {
      setSavingCategories(false);
    }
  };

  const handleSaveCategoryEdit = async (idx: number) => {
    setErrorMsg('');
    setFeedback('');
    const oldName = categoriesList[idx];
    const name = editingCategoryName.trim();
    if (!name) return;
    if (oldName === name) {
      setEditingCategoryIndex(null);
      setEditingCategoryName('');
      return;
    }
    const isDuplicate = categoriesList.some(
      (c, i) => i !== idx && c.toLowerCase() === name.toLowerCase()
    );
    if (isDuplicate) {
      setErrorMsg('Ya existe otra categoría con ese nombre.');
      return;
    }
    const next = categoriesList.map((c, i) => (i === idx ? name : c));
    setSavingCategories(true);
    try {
      await updateRestaurantCategories(uid, next);
      if (oldName && oldName !== name) {
        await renameMenuCategoryItems(uid, oldName, name);
        if (itemCategory === oldName) {
          setItemCategory(name);
        }
      }
      setCategoriesList(next);
      setEditingCategoryIndex(null);
      setEditingCategoryName('');
      setFeedback(`Categoría "${name}" guardada correctamente.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al actualizar categoría.');
    } finally {
      setSavingCategories(false);
    }
  };

  const handleDeleteCategory = async (idx: number) => {
    const catToDelete = categoriesList[idx];
    if (categoriesList.length <= 1) {
      setErrorMsg('Debes mantener al menos una categoría en el menú.');
      return;
    }
    const next = categoriesList.filter((_, i) => i !== idx);
    setSavingCategories(true);
    setConfirmDeleteCategoryIdx(null);
    try {
      await updateRestaurantCategories(uid, next);
      setCategoriesList(next);
      if (itemCategory === catToDelete) {
        setItemCategory(next[0] || 'Platillos');
      }
      setFeedback(`Categoría "${catToDelete}" eliminada.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al eliminar categoría.');
    } finally {
      setSavingCategories(false);
    }
  };

  // Formulario de repartidor
  const [editingDriverId, setEditingDriverId] = useState<string | undefined>(undefined);
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverVehicle, setDriverVehicle] = useState<VehicleType>('Moto');
  const [driverActive, setDriverActive] = useState(true);
  const [savingDriver, setSavingDriver] = useState(false);

  // Formulario de clientes guardados
  const [editingCustomerId, setEditingCustomerId] = useState<string | undefined>(undefined);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custSearch, setCustSearch] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [importingCustomers, setImportingCustomers] = useState(false);

  // Formulario de restaurante y zonas
  const [restName, setRestName] = useState(restaurant.name);
  const [restPhone, setRestPhone] = useState(restaurant.phone);
  const [restAddress, setRestAddress] = useState(restaurant.address);
  const [restCurrency, setRestCurrency] = useState(restaurant.currencyCode || 'CLP');
  const [zones, setZones] = useState<DeliveryZone[]>(restaurant.deliveryZones);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [copiedLink, setCopiedLink] = useState<'url' | 'invite' | null>(null);

  useEffect(() => {
    setRestName(restaurant.name);
    setRestPhone(restaurant.phone);
    setRestAddress(restaurant.address);
    setRestCurrency(restaurant.currencyCode || 'CLP');
    setZones(restaurant.deliveryZones);
  }, [
    restaurant.id,
    restaurant.name,
    restaurant.phone,
    restaurant.address,
    restaurant.currencyCode,
    restaurant.deliveryZones,
  ]);

  const activeCurrencyOpt = getCurrencyOption(restCurrency);

  // Logo del restaurante
  const [draftLogoUrl, setDraftLogoUrl] = useState(logoUrl);
  const [savingLogo, setSavingLogo] = useState(false);

  useEffect(() => {
    setDraftLogoUrl(logoUrl);
  }, [logoUrl]);

  // Seguridad y contraseña
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassFields, setShowPassFields] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  // Suscripción, monto de membresía y moneda
  const [stripeLinkInput, setStripeLinkInput] = useState(
    globalMembership?.stripePaymentLink || subscription?.stripePaymentLink || ''
  );
  const [membershipPriceInput, setMembershipPriceInput] = useState<string>(
    String(globalMembership?.membershipPrice ?? subscription?.priceUsd ?? SUBSCRIPTION_PLAN.priceUsd)
  );
  const [membershipCurrencyInput, setMembershipCurrencyInput] = useState<string>(
    globalMembership?.membershipCurrency || subscription?.currencyCode || SUBSCRIPTION_PLAN.currency
  );
  const [membershipPlanNameInput, setMembershipPlanNameInput] = useState<string>(
    globalMembership?.membershipPlanName || subscription?.planName || SUBSCRIPTION_PLAN.name
  );
  const [savingStripeLink, setSavingStripeLink] = useState(false);

  useEffect(() => {
    const nextLink = globalMembership?.stripePaymentLink ?? subscription?.stripePaymentLink;
    if (nextLink !== undefined) {
      setStripeLinkInput(nextLink);
    }
    if (globalMembership) {
      setMembershipPriceInput(String(globalMembership.membershipPrice));
      setMembershipCurrencyInput(globalMembership.membershipCurrency || SUBSCRIPTION_PLAN.currency);
      setMembershipPlanNameInput(globalMembership.membershipPlanName || SUBSCRIPTION_PLAN.name);
    }
  }, [globalMembership, subscription?.stripePaymentLink]);

  const effectiveMembershipPrice =
    globalMembership?.membershipPrice ?? subscription?.priceUsd ?? SUBSCRIPTION_PLAN.priceUsd;
  const effectiveMembershipCurrency =
    globalMembership?.membershipCurrency || subscription?.currencyCode || SUBSCRIPTION_PLAN.currency;
  const effectiveMembershipPlanName =
    globalMembership?.membershipPlanName || subscription?.planName || SUBSCRIPTION_PLAN.name;
  const formattedEffectiveMembership = formatMembershipPrice(
    effectiveMembershipPrice,
    effectiveMembershipCurrency
  );

  // Impresoras térmicas
  const [editingPrinterId, setEditingPrinterId] = useState<string | undefined>(undefined);
  const [printerName, setPrinterName] = useState('');
  const [printerBrand, setPrinterBrand] = useState<PrinterBrand>('Epson');
  const [printerModel, setPrinterModel] = useState('TM-T20III');
  const [printerRole, setPrinterRole] = useState<PrinterRole>('Cocina');
  const [printerWidth, setPrinterWidth] = useState<PaperWidth>('80mm');
  const [printerConn, setPrinterConn] = useState<PrinterConnection>('USB / Driver del sistema');
  const [printerIp, setPrinterIp] = useState('192.168.1.200');
  const [printerPort, setPrinterPort] = useState('9100');
  const [printerCopies, setPrinterCopies] = useState('1');
  const [printerFontSize, setPrinterFontSize] = useState<PrinterFontSize>('normal');
  const [printerShowLogo, setPrinterShowLogo] = useState(true);
  const [printerAutoCut, setPrinterAutoCut] = useState(true);
  const [printerActive, setPrinterActive] = useState(true);
  const [savingPrinter, setSavingPrinter] = useState(false);
  const [serialBaud, setSerialBaud] = useState<number>(() => getSavedSerialBaudRate());
  const [serialPortsCount, setSerialPortsCount] = useState(0);
  const [usbDevicesCount, setUsbDevicesCount] = useState(0);
  const [testingDirectCut, setTestingDirectCut] = useState<string | null>(null);
  const serialSupported = isWebSerialSupported();
  const usbSupported = isWebUsbSupported();
  const directHardwareSupported = serialSupported || usbSupported;
  const inIframe = isEmbeddedInIframe();
  const hasVerifiedHardware =
    serialPortsCount + (isWebUsbVerified() ? usbDevicesCount : 0) > 0;
  const [showRawUsbTools, setShowRawUsbTools] = useState(false);
  const [copiedKioskCmd, setCopiedKioskCmd] = useState<'setup' | 'kiosk' | null>(null);
  const [printTone, setPrintTone] = useState<PrintToneSettings>(() =>
    loadPrintToneSettings()
  );
  const [autoPrintOnOrder, setAutoPrintOnOrder] = useState<boolean>(() =>
    loadAutoPrintOnOrder()
  );
  const [qzSettings, setQzSettings] = useState<QzTraySettings>(() =>
    loadQzTraySettings()
  );
  const [testingQzTray, setTestingQzTray] = useState(false);
  const [qzStatusMsg, setQzStatusMsg] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);

  // Restablecer aplicación de cero
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetLocalPrefs, setResetLocalPrefs] = useState(true);
  const [resettingWorkspace, setResettingWorkspace] = useState(false);
  const [resetError, setResetError] = useState('');

  // Super Admin: Directorio de Restaurantes y Control de Usuarios
  const [adminRestaurants, setAdminRestaurants] = useState<AdminRestaurantRecord[]>([]);
  const [loadingAdminRestaurants, setLoadingAdminRestaurants] = useState(false);
  const [adminRestaurantsError, setAdminRestaurantsError] = useState('');
  const [adminSearchQuery, setAdminSearchQuery] = useState('');
  const [adminActionUid, setAdminActionUid] = useState<string | null>(null);
  const [confirmDeleteUserUid, setConfirmDeleteUserUid] = useState<string | null>(null);
  const [inspectingRestaurant, setInspectingRestaurant] = useState<AdminRestaurantRecord | null>(null);
  const [adminEditEmail, setAdminEditEmail] = useState('');
  const [adminEditPhone, setAdminEditPhone] = useState('');
  const [savingAdminReg, setSavingAdminReg] = useState(false);

  useEffect(() => {
    if (inspectingRestaurant) {
      setAdminEditEmail(inspectingRestaurant.ownerEmail || '');
      setAdminEditPhone(inspectingRestaurant.phone || '');
    }
  }, [inspectingRestaurant?.id]);

  const loadAdminRestaurants = async () => {
    if (!isPrimaryAdmin(userEmail)) return;
    setLoadingAdminRestaurants(true);
    setAdminRestaurantsError('');
    try {
      const records = await fetchAllRestaurantsForAdmin(uid);
      setAdminRestaurants(records);
    } catch (err) {
      setAdminRestaurantsError(
        err instanceof Error ? err.message : 'Error al cargar directorio de restaurantes.'
      );
    } finally {
      setLoadingAdminRestaurants(false);
    }
  };

  useEffect(() => {
    if (tab === 'account' && isPrimaryAdmin(userEmail)) {
      void loadAdminRestaurants();
    }
  }, [tab, userEmail]);

  const [customDaysInput, setCustomDaysInput] = useState<number>(30);

  const handleAdminSaveRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingRestaurant || !isPrimaryAdmin(userEmail)) return;
    setErrorMsg('');
    setFeedback('');
    setSavingAdminReg(true);
    try {
      const cleanEmail = adminEditEmail.trim().slice(0, 120);
      const cleanPhone = adminEditPhone.trim().slice(0, 30);
      await adminUpdateRestaurantRegistration(inspectingRestaurant.id, {
        ownerEmail: cleanEmail,
        phone: cleanPhone,
      });
      setInspectingRestaurant((prev) =>
        prev
          ? {
              ...prev,
              ownerEmail: cleanEmail,
              phone: cleanPhone,
            }
          : null
      );
      await loadAdminRestaurants();
      setFeedback('Datos de registro (correo y teléfono) actualizados correctamente.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudieron actualizar los datos de registro.'
      );
    } finally {
      setSavingAdminReg(false);
    }
  };

  const handleAdminActivate = async (targetUid: string, days: number) => {
    setAdminActionUid(targetUid);
    try {
      await adminActivateRestaurant(targetUid, days);
      setFeedback(`¡Suscripción de restaurante activada por ${days} días!`);
      await loadAdminRestaurants();
      if (inspectingRestaurant && inspectingRestaurant.id === targetUid) {
        setInspectingRestaurant((prev) =>
          prev
            ? {
                ...prev,
                subscriptionStatus: 'active',
                activeUntilMs: Date.now() + days * 86400000,
                daysRemaining: days,
              }
            : null
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al activar suscripción.');
    } finally {
      setAdminActionUid(null);
    }
  };

  const handleAdminDeactivate = async (targetUid: string) => {
    if (targetUid === uid && isPrimaryAdmin(userEmail)) {
      setErrorMsg('La cuenta principal administradora siempre tiene acceso ilimitado.');
      return;
    }
    setAdminActionUid(targetUid);
    try {
      await adminDeactivateRestaurant(targetUid);
      setFeedback('Cuenta de usuario desactivada / suspendida.');
      await loadAdminRestaurants();
      if (inspectingRestaurant && inspectingRestaurant.id === targetUid) {
        setInspectingRestaurant((prev) =>
          prev
            ? {
                ...prev,
                subscriptionStatus: 'expired',
                activeUntilMs: 0,
                daysRemaining: 0,
              }
            : null
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al desactivar cuenta.');
    } finally {
      setAdminActionUid(null);
    }
  };

  const handleAdminSetDays = async (targetUid: string, days: number) => {
    if (targetUid === uid && isPrimaryAdmin(userEmail)) {
      setErrorMsg('La cuenta principal administradora siempre tiene acceso ilimitado.');
      return;
    }
    setAdminActionUid(targetUid);
    try {
      await adminSetDaysRemaining(targetUid, days);
      setFeedback(`Tiempo de servicio establecido a ${days} días.`);
      await loadAdminRestaurants();
      if (inspectingRestaurant && inspectingRestaurant.id === targetUid) {
        setInspectingRestaurant((prev) =>
          prev
            ? {
                ...prev,
                subscriptionStatus: days > 0 ? 'active' : 'expired',
                activeUntilMs: days > 0 ? Date.now() + days * 86400000 : 0,
                daysRemaining: days,
              }
            : null
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al actualizar días.');
    } finally {
      setAdminActionUid(null);
    }
  };

  const handleAdminResetTrial = async (targetUid: string) => {
    if (targetUid === uid && isPrimaryAdmin(userEmail)) {
      setErrorMsg('La cuenta principal administradora siempre tiene acceso ilimitado.');
      return;
    }
    setAdminActionUid(targetUid);
    try {
      await adminResetRestaurantTrial(targetUid, 48);
      setFeedback('Período de prueba restablecido a 48 horas.');
      await loadAdminRestaurants();
      if (inspectingRestaurant && inspectingRestaurant.id === targetUid) {
        setInspectingRestaurant((prev) =>
          prev
            ? {
                ...prev,
                subscriptionStatus: 'trial',
                trialEndsAtMs: Date.now() + 48 * 3600 * 1000,
                hoursRemainingInTrial: 48,
                daysRemaining: 2,
              }
            : null
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al reiniciar prueba.');
    } finally {
      setAdminActionUid(null);
    }
  };

  const handleAdminGrantLifetime = async (targetUid: string, restaurantName: string) => {
    setErrorMsg('');
    setFeedback('');
    setAdminActionUid(targetUid);
    try {
      await adminGrantLifetimeAdmin(targetUid, uid, restaurantName);
      setFeedback(`"${restaurantName}" ahora es Administrador Vitalicio con acceso ilimitado.`);
      await loadAdminRestaurants();
      if (inspectingRestaurant && inspectingRestaurant.id === targetUid) {
        setInspectingRestaurant((prev) =>
          prev
            ? {
                ...prev,
                subscriptionStatus: 'lifetime',
                isLifetimeAdmin: true,
                daysRemaining: 9999,
              }
            : null
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al otorgar Administrador Vitalicio.');
    } finally {
      setAdminActionUid(null);
    }
  };

  const handleAdminRevokeLifetime = async (targetUid: string, restaurantName: string) => {
    if (targetUid === uid) {
      setErrorMsg('No puedes quitar el acceso vitalicio a la cuenta principal administradora.');
      return;
    }
    setErrorMsg('');
    setFeedback('');
    setAdminActionUid(targetUid);
    try {
      await adminRevokeLifetimeAdmin(targetUid, uid);
      setFeedback(
        `Se quitó el rol de Administrador Vitalicio a "${restaurantName}". La cuenta pasó a prueba de 48h (puedes ajustarle días o desactivarla).`
      );
      await loadAdminRestaurants();
      if (inspectingRestaurant && inspectingRestaurant.id === targetUid) {
        const trialEndsAtMs = Date.now() + 48 * 3600 * 1000;
        setInspectingRestaurant((prev) =>
          prev
            ? {
                ...prev,
                subscriptionStatus: 'trial',
                isLifetimeAdmin: false,
                activeUntilMs: 0,
                trialEndsAtMs,
                hoursRemainingInTrial: 48,
                daysRemaining: 2,
              }
            : null
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al quitar Administrador Vitalicio.');
    } finally {
      setAdminActionUid(null);
    }
  };

  const handleAdminDelete = async (targetUid: string, restaurantName: string) => {
    if (targetUid === uid) {
      setErrorMsg('No puedes eliminar la cuenta actualmente iniciada.');
      setConfirmDeleteUserUid(null);
      return;
    }
    setErrorMsg('');
    setFeedback('');
    setAdminActionUid(targetUid);
    try {
      await adminDeleteRestaurant(targetUid);
      setConfirmDeleteUserUid(null);
      setFeedback(`Cuenta "${restaurantName}" eliminada permanentemente.`);
      if (inspectingRestaurant && inspectingRestaurant.id === targetUid) {
        setInspectingRestaurant(null);
      }
      await loadAdminRestaurants();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al eliminar cuenta.');
    } finally {
      setAdminActionUid(null);
    }
  };


  useEffect(() => {
    const unsubTone = subscribePrintToneSettings(setPrintTone);
    const unsubAuto = subscribeAutoPrintOnOrder(setAutoPrintOnOrder);
    const unsubQz = subscribeQzTraySettings(setQzSettings);
    return () => {
      unsubTone();
      unsubAuto();
      unsubQz();
    };
  }, []);

  useEffect(() => {
    if (!directHardwareSupported) return;
    void Promise.all([getAuthorizedSerialCount(), getAuthorizedUsbCount()]).then(
      ([sCount, uCount]) => {
        setSerialPortsCount(sCount);
        setUsbDevicesCount(uCount);
      }
    );
  }, [directHardwareSupported, tab]);

  const resetItemForm = () => {
    setEditingItemId(undefined);
    setItemName('');
    setItemDesc('');
    setItemPrice('');
    setItemImageUrl('');
    setItemAvailable(true);
  };

  const handleDishPhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setFeedback('');
    setOptimizingDishPhoto(true);
    try {
      const optimized = await optimizeDishImage(file);
      setItemImageUrl(optimized);
      setFeedback('Foto cargada para el platillo.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo procesar la foto.');
    } finally {
      setOptimizingDishPhoto(false);
      e.target.value = '';
    }
  };

  const handleEditItem = (item: MenuItem) => {
    setEditingItemId(item.id);
    setItemName(item.name);
    setItemDesc(item.description);
    setItemCategory(
      categoriesList.includes(item.category) ? item.category : (categoriesList[0] || 'Empanadas')
    );
    setItemPrice(String(item.price));
    setItemImageUrl(item.imageUrl);
    setItemAvailable(item.available);
    setTab('menu');
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    if (!itemName.trim() || Number(itemPrice) < 0 || itemPrice === '') {
      setErrorMsg('Ingresa el nombre del platillo y un precio válido.');
      return;
    }
    const existingItem = editingItemId
      ? menuItems.find((m) => m.id === editingItemId)
      : undefined;
    setSavingItem(true);
    try {
      await saveMenuItem(uid, {
        id: editingItemId,
        name: itemName,
        description: itemDesc,
        category: itemCategory,
        price: Number(itemPrice),
        imageUrl: itemImageUrl,
        prepMinutes: existingItem?.prepMinutes || 15,
        available: itemAvailable,
      });
      setFeedback(editingItemId ? 'Platillo actualizado.' : 'Platillo agregado al menú.');
      resetItemForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el platillo.');
    } finally {
      setSavingItem(false);
    }
  };

  const resetDriverForm = () => {
    setEditingDriverId(undefined);
    setDriverName('');
    setDriverPhone('');
    setDriverVehicle('Moto');
    setDriverActive(true);
  };

  const handleEditDriver = (driver: Driver) => {
    setEditingDriverId(driver.id);
    setDriverName(driver.name);
    setDriverPhone(driver.phone);
    setDriverVehicle(driver.vehicle);
    setDriverActive(driver.active);
    setTab('drivers');
  };

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    if (!driverName.trim() || !driverPhone.trim()) {
      setErrorMsg('Ingresa nombre y teléfono del repartidor.');
      return;
    }
    setSavingDriver(true);
    try {
      await saveDriver(uid, {
        id: editingDriverId,
        name: driverName,
        phone: driverPhone,
        vehicle: driverVehicle,
        active: driverActive,
      });
      setFeedback(editingDriverId ? 'Repartidor actualizado.' : 'Repartidor registrado.');
      resetDriverForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el repartidor.');
    } finally {
      setSavingDriver(false);
    }
  };

  const resetCustomerForm = () => {
    setEditingCustomerId(undefined);
    setCustName('');
    setCustPhone('');
    setCustAddress('');
  };

  const handleEditCustomer = (c: Customer) => {
    setEditingCustomerId(c.id);
    setCustName(c.name);
    setCustPhone(c.phone);
    setCustAddress(c.address);
    setTab('customers');
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    if (!custName.trim()) {
      setErrorMsg('Ingresa el nombre del cliente.');
      return;
    }
    setSavingCustomer(true);
    try {
      await saveCustomer(uid, {
        id: editingCustomerId,
        name: custName,
        phone: custPhone,
        address: custAddress,
      });
      setFeedback(editingCustomerId ? 'Cliente actualizado.' : 'Cliente guardado.');
      resetCustomerForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el cliente.');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleImportPastCustomers = async () => {
    setErrorMsg('');
    setFeedback('');
    setImportingCustomers(true);
    try {
      const count = await importCustomersFromOrders(uid, customers, orders);
      setFeedback(
        count > 0
          ? `Se guardaron ${count} clientes desde tus pedidos anteriores.`
          : 'Todos los clientes de tus pedidos ya estaban guardados.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudieron importar los clientes.'
      );
    } finally {
      setImportingCustomers(false);
    }
  };

  const handleAddZone = () => {
    if (zones.length >= 15) return;
    setZones((prev) => [
      ...prev,
      {
        id: `zona-${Date.now()}`,
        name: `Nueva Zona ${prev.length + 1}`,
        fee: 30,
        etaMinutes: 30,
      },
    ]);
  };

  const handleZoneChange = (
    idx: number,
    field: keyof DeliveryZone,
    value: string | number
  ) => {
    setZones((prev) =>
      prev.map((z, i) => (i === idx ? { ...z, [field]: value } : z))
    );
  };

  const handleRemoveZone = (idx: number) => {
    if (zones.length <= 1) return;
    setZones((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    if (!restName.trim()) {
      setErrorMsg('El nombre del restaurante es obligatorio.');
      return;
    }
    setSavingSettings(true);
    try {
      const canEditPhone = isPrimaryAdmin(userEmail);
      await updateRestaurantSettings(uid, {
        name: restName,
        phone: canEditPhone ? restPhone : undefined,
        allowPhoneUpdate: canEditPhone,
        address: restAddress,
        deliveryZones: zones,
        currencyCode: restCurrency,
      });
      setFeedback('Configuración, moneda y tarifas de entrega guardadas.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar configuración.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveCurrencyOnly = async (nextCode: string) => {
    setErrorMsg('');
    setFeedback('');
    setSavingCurrency(true);
    try {
      await updateRestaurantCurrency(uid, nextCode);
      const opt = getCurrencyOption(nextCode);
      setRestCurrency(opt.code);
      setFeedback(`Moneda cambiada a ${opt.name} (${opt.code} · ${opt.country}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al cambiar la moneda.');
    } finally {
      setSavingCurrency(false);
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setFeedback('');
    try {
      const optimized = await optimizeLogoImage(file);
      setDraftLogoUrl(optimized);
      setSavingLogo(true);
      await saveRestaurantLogo(uid, optimized);
      setFeedback('Logo guardado. Ya aparecerá en la impresión de tus comandas y tickets.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar el logo.');
    } finally {
      setSavingLogo(false);
      e.target.value = '';
    }
  };

  const handleSaveLogoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    setSavingLogo(true);
    try {
      if (!draftLogoUrl.trim()) {
        await removeRestaurantLogo(uid);
        setFeedback('Se quitó el logo de las comandas.');
      } else {
        await saveRestaurantLogo(uid, draftLogoUrl);
        setFeedback('Logo guardado. Ya aparecerá en tus comandas impresas.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el logo.');
    } finally {
      setSavingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    setErrorMsg('');
    setFeedback('');
    setSavingLogo(true);
    try {
      await removeRestaurantLogo(uid);
      setDraftLogoUrl('');
      setFeedback('Logo eliminado de los tickets.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo quitar el logo.');
    } finally {
      setSavingLogo(false);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    if (!currentPassword || !newPassword || !confirmPassword) {
      setErrorMsg('Completa todos los campos de contraseña.');
      return;
    }
    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.meetsPolicy) {
      setErrorMsg(
        'Por seguridad, la nueva contraseña debe tener al menos 8 caracteres e incluir letras y números.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('La nueva contraseña y su confirmación no coinciden.');
      return;
    }
    setSavingPassword(true);
    try {
      await changeUserPassword(currentPassword, newPassword);
      await logSecurityEvent(
        uid,
        'password_changed',
        'Contraseña principal de acceso actualizada'
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback('Contraseña actualizada correctamente.');
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!userEmail) return;
    setErrorMsg('');
    setFeedback('');
    setSendingReset(true);
    try {
      await resetPassword(userEmail);
      setFeedback(`Enviamos un enlace de recuperación a ${userEmail}. Revisa tu bandeja o spam.`);
    } catch (err) {
      setErrorMsg(translateAuthError(err));
    } finally {
      setSendingReset(false);
    }
  };

  const resetPrinterForm = () => {
    setEditingPrinterId(undefined);
    setPrinterName('');
    setPrinterBrand('Epson');
    setPrinterModel('TM-T20III');
    setPrinterRole('Cocina');
    setPrinterWidth('80mm');
    setPrinterConn('USB / Driver del sistema');
    setPrinterIp('192.168.1.200');
    setPrinterPort('9100');
    setPrinterCopies('1');
    setPrinterFontSize('normal');
    setPrinterShowLogo(true);
    setPrinterAutoCut(true);
    setPrinterActive(true);
  };

  const handlePrinterBrandChange = (nextBrand: PrinterBrand) => {
    setPrinterBrand(nextBrand);
    const suggested = PRINTER_MODEL_SUGGESTIONS[nextBrand]?.[0] || '';
    if (!editingPrinterId) {
      setPrinterModel(suggested);
    }
  };

  const handleEditPrinter = (p: PrinterConfig) => {
    setEditingPrinterId(p.id);
    setPrinterName(p.name);
    setPrinterBrand(p.brand);
    setPrinterModel(p.model);
    setPrinterRole(p.role);
    setPrinterWidth(p.paperWidth);
    setPrinterConn(p.connectionType);
    setPrinterIp(p.ipAddress || '192.168.1.200');
    setPrinterPort(String(p.port || 9100));
    setPrinterCopies(String(p.copies || 1));
    setPrinterFontSize(p.fontSize || 'normal');
    setPrinterShowLogo(p.showLogo);
    setPrinterAutoCut(p.autoCut);
    setPrinterActive(p.active);
    setTab('printers');
  };

  const handleSavePrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    if (!printerName.trim()) {
      setErrorMsg('Ingresa un nombre para identificar la impresora (ej. Cocina Principal).');
      return;
    }
    if (printerConn === 'Red LAN / IP' && !printerIp.trim()) {
      setErrorMsg('Ingresa la dirección IP de la impresora en red.');
      return;
    }
    setSavingPrinter(true);
    try {
      await savePrinter(uid, {
        id: editingPrinterId,
        name: printerName,
        brand: printerBrand,
        model: printerModel,
        role: printerRole,
        paperWidth: printerWidth,
        connectionType: printerConn,
        ipAddress: printerConn === 'Red LAN / IP' ? printerIp : '',
        port: Number(printerPort) || 9100,
        copies: Number(printerCopies) || 1,
        fontSize: printerFontSize,
        showLogo: printerShowLogo,
        autoCut: printerAutoCut,
        active: printerActive,
      });
      setFeedback(
        editingPrinterId
          ? 'Configuración de impresora actualizada.'
          : 'Impresora agregada y lista para imprimir comandas.'
      );
      resetPrinterForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la impresora.');
    } finally {
      setSavingPrinter(false);
    }
  };

  const handleConnectSerialPrinter = async () => {
    setErrorMsg('');
    setFeedback('');
    try {
      await requestSerialPrinterPort();
      const count = await getAuthorizedSerialCount();
      setSerialPortsCount(count);
      setFeedback('Impresora USB/Serie conectada. Ya puedes imprimir y cortar papel en 1 clic.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo conectar la impresora.';
      setErrorMsg(msg);
    }
  };

  const handleConnectUsbPrinter = async () => {
    setErrorMsg('');
    setFeedback('');
    try {
      await requestUsbPrinterDevice();
      const count = await getAuthorizedUsbCount();
      setUsbDevicesCount(count);
      setFeedback('Impresora USB seleccionada. Haz clic en "Probar corte USB" para confirmar si Windows permite acceso WebUSB.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo conectar la impresora USB.';
      setErrorMsg(msg);
    }
  };

  const handleDisconnectUsb = async () => {
    await forgetAuthorizedUsbDevices();
    const count = await getAuthorizedUsbCount();
    setUsbDevicesCount(count);
    setFeedback('Conexión WebUSB desvinculada. Ahora se imprimirá usando el driver normal de Windows (POS-80).');
  };

  const handleDirectTestCut = async (printer: PrinterConfig) => {
    setErrorMsg('');
    setFeedback('');
    setTestingDirectCut(printer.id);
    try {
      const bytes = buildTestCutEscPosBytes(restaurant.name, printer);
      await sendEscPosDirect(bytes, { baudRate: serialBaud });
      const [sCount, uCount] = await Promise.all([
        getAuthorizedSerialCount(),
        getAuthorizedUsbCount(),
      ]);
      setSerialPortsCount(sCount);
      setUsbDevicesCount(uCount);
      setFeedback(
        printer.autoCut
          ? `Ticket de prueba impreso y cortado en "${printer.name}".`
          : `Ticket de prueba impreso en "${printer.name}".`
      );
    } catch (err) {
      const [sCount, uCount] = await Promise.all([
        getAuthorizedSerialCount(),
        getAuthorizedUsbCount(),
      ]);
      setSerialPortsCount(sCount);
      setUsbDevicesCount(uCount);
      const msg = err instanceof Error ? err.message : 'No se pudo enviar la prueba por USB/Serie.';
      setErrorMsg(msg);
    } finally {
      setTestingDirectCut(null);
    }
  };

  const handleTestQzTrayPrint = async () => {
    setQzStatusMsg(null);
    setErrorMsg('');
    setFeedback('');
    setTestingQzTray(true);
    try {
      const targetName = qzSettings.printerName.trim() || QZ_DEFAULT_PRINTER_NAME;
      if (qzSettings.visualMode) {
        const hexPayload = await renderTestQzVisualHex({
          restaurantName: restaurant.name,
          logoUrl: printerShowLogo ? logoUrl : '',
          printerName: targetName,
          paperWidth: printerWidth,
          tone: printTone,
          autoCut: printerAutoCut,
        });
        const { printerUsed } = await printVisualTicketWithQzTray({
          printerName: targetName,
          hexPayload,
          copies: 1,
          jobName: 'Prueba Visual ComandaYa POS',
        });
        const widthDots = printerWidth === '58mm' ? 384 : 576;
        setQzStatusMsg({
          type: 'ok',
          message: `Prueba visual enviada a "${printerUsed}" (${widthDots}px alto contraste con tus ajustes de tono y corte ESC/POS).`,
        });
      } else {
        const rawPayload = buildTestQzTicketText(restaurant.name, targetName);
        const { printerUsed } = await printRawTicketWithQzTray({
          printerName: targetName,
          rawPayload,
          copies: 1,
          jobName: 'Prueba ComandaYa POS',
        });
        setQzStatusMsg({
          type: 'ok',
          message: `Impresión rápida enviada a "${printerUsed}" (ISO-8859-1, 48 columnas con corte ESC/POS).`,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con QZ Tray.';
      setQzStatusMsg({ type: 'err', message: msg });
    } finally {
      setTestingQzTray(false);
    }
  };

  const handleResetWorkspaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setErrorMsg('');
    setFeedback('');

    if (resetConfirmText.trim().toUpperCase() !== 'RESTABLECER') {
      setResetError('Escribe RESTABLECER exactamente para confirmar el borrado.');
      return;
    }

    setResettingWorkspace(true);
    try {
      await resetRestaurantWorkspace(uid);
      if (resetLocalPrefs) {
        resetPrintToneSettings();
        await resetLocalPrinterPreferences();
      }
      setShowResetConfirm(false);
      setResetConfirmText('');
      onWorkspaceReset();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo restablecer la aplicación. Intenta de nuevo.';
      setResetError(msg);
      setErrorMsg(msg);
    } finally {
      setResettingWorkspace(false);
    }
  };

  return (
    <div className="space-y-5 min-w-0 w-full max-w-full">
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 min-w-0 w-full max-w-full">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-slate-900">
            Menú, Repartidores y Zonas de Envío
          </h1>
          <p className="text-xs text-slate-500">
            Administra los productos disponibles para entrega a domicilio, tu equipo de reparto y tarifas por zona
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full lg:w-auto max-w-full min-w-0">
          <button
            type="button"
            onClick={() => {
              setTab('menu');
              setFeedback('');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'menu'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Platillos ({menuItems.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('customers');
              setFeedback('');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'customers'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Clientes ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('drivers');
              setFeedback('');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'drivers'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Repartidores ({drivers.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('zones');
              setFeedback('');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'zones'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Zonas y Negocio
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('printers');
              setFeedback('');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'printers'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Impresoras ({printers.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('account');
              setDraftLogoUrl(logoUrl);
              setFeedback('');
              setErrorMsg('');
            }}
            className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'account'
                ? 'bg-white text-slate-900 border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cuenta y Reinicio
          </button>
          {isPrimaryAdmin(userEmail) && (
            <button
              type="button"
              onClick={() => {
                setTab('account');
                setDraftLogoUrl(logoUrl);
                setFeedback('');
                setErrorMsg('');
              }}
              className={`px-3 py-2 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                tab === 'account'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300'
              }`}
            >
              <span>👑 Usuarios Registrados ({adminRestaurants.length})</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      {tab === 'menu' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 w-full">
          <div className="lg:col-span-4 space-y-6 min-w-0 w-full">
            <form
              onSubmit={handleSaveItem}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <UtensilsCrossed className="w-4 h-4 text-orange-600" />
                  {editingItemId ? 'Editar platillo' : 'Nuevo platillo'}
                </h2>
                {editingItemId && (
                  <button
                    type="button"
                    onClick={resetItemForm}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Cancelar edición
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre del platillo *
                </label>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  maxLength={80}
                  placeholder="Ej. Empanada de Carne Mechada"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Categoría
                  </label>
                  <select
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value as MenuCategory)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                  >
                    {categoriesList.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Precio ({activeCurrencyOpt.code}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step={activeCurrencyOpt.decimals > 0 ? '0.01' : '1'}
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    placeholder={activeCurrencyOpt.decimals > 0 ? '12.50' : '3500'}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemAvailable}
                    onChange={(e) => setItemAvailable(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                  />
                  Disponible hoy
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descripción corta
                </label>
                <textarea
                  rows={2}
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  maxLength={220}
                  placeholder="Ingredientes principales o presentación..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              {/* Foto del platillo */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <label className="block text-xs font-semibold text-slate-800">
                  Foto del platillo
                </label>
                {itemImageUrl ? (
                  <div className="flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <img
                      src={itemImageUrl}
                      alt="Vista previa de platillo"
                      className="w-14 h-14 object-cover rounded-md border border-slate-200 bg-white shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Foto cargada
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-semibold text-orange-600 hover:text-orange-700 cursor-pointer">
                          Cambiar foto
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleDishPhotoFileChange}
                            disabled={optimizingDishPhoto || savingItem}
                            className="hidden"
                          />
                        </label>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => setItemImageUrl('')}
                          disabled={savingItem}
                          className="text-[11px] font-medium text-red-600 hover:text-red-700"
                        >
                          Quitar
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="flex items-center justify-center gap-2 w-full py-2.5 px-3 border-2 border-dashed border-slate-300 hover:border-orange-400 bg-slate-50 hover:bg-orange-50/40 rounded-xl cursor-pointer transition-colors text-xs font-semibold text-slate-700 hover:text-orange-700">
                      <ImagePlus className="w-4 h-4 text-orange-600" />
                      <span>{optimizingDishPhoto ? 'Procesando foto...' : 'Subir foto del platillo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleDishPhotoFileChange}
                        disabled={optimizingDishPhoto || savingItem}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="url"
                      value={itemImageUrl.startsWith('data:') ? '' : itemImageUrl}
                      onChange={(e) => setItemImageUrl(e.target.value)}
                      placeholder="O pega una URL de imagen (https://...)"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 bg-white"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={savingItem}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {savingItem
                  ? 'Guardando...'
                  : editingItemId
                  ? 'Guardar cambios'
                  : 'Agregar al menú'}
              </button>
            </form>

            {/* Tarjeta de Gestión de Categorías */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-orange-600" />
                Administrar Categorías ({categoriesList.length})
              </h2>
              <p className="text-xs text-slate-500">
                Agrega nuevas categorías, renombra las existentes o bórralas.
              </p>

              <form onSubmit={handleAddCategory} className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  maxLength={50}
                  placeholder="Nueva categoría (ej. Postres)"
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={savingCategories || !newCategoryName.trim()}
                  className="px-3 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  Agregar
                </button>
              </form>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {categoriesList.map((cat, idx) => (
                  <div key={cat} className="flex items-center justify-between p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    {editingCategoryIndex === idx ? (
                      <div className="flex items-center gap-1.5 flex-1 mr-2">
                        <input
                          type="text"
                          autoFocus
                          value={editingCategoryName}
                          onChange={(e) => setEditingCategoryName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveCategoryEdit(idx);
                            } else if (e.key === 'Escape') {
                              setEditingCategoryIndex(null);
                            }
                          }}
                          maxLength={50}
                          className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCategoryEdit(idx)}
                          disabled={savingCategories}
                          className="px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded"
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCategoryIndex(null)}
                          className="px-2 py-1 text-[11px] text-slate-600 bg-slate-200 rounded"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-medium text-slate-900">{cat}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCategoryIndex(idx);
                              setEditingCategoryName(cat);
                            }}
                            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded"
                            title="Editar nombre"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteCategoryIdx === idx ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteCategory(idx)}
                                disabled={savingCategories}
                                className="px-2 py-0.5 text-[11px] font-semibold bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCategoryIdx(null)}
                                className="px-2 py-0.5 text-[11px] text-slate-600 bg-slate-200 rounded hover:bg-slate-300"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCategoryIdx(idx)}
                              disabled={categoriesList.length <= 1 || savingCategories}
                              className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded disabled:opacity-30"
                              title="Eliminar categoría"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 min-w-0 w-full bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Catálogo actual</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {menuItems.filter((m) => m.available && categoriesList.includes(m.category)).length} disponibles en categorías actuales
                </span>
              </div>
            </div>

            {menuItems.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Agrega tu primer platillo usando el formulario de la izquierda.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-4">Platillo</th>
                      <th className="py-2.5 px-3">Categoría</th>
                      <th className="py-2.5 px-3 text-right">Precio</th>
                      <th className="py-2.5 px-3 text-center">Estado</th>
                      <th className="py-2.5 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {menuItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
                                onError={(e) => {
                                  (e.currentTarget as HTMLElement).style.display = 'none';
                                }}
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
                                <UtensilsCrossed className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900">{item.name}</div>
                              {item.description && (
                                <div className="text-[11px] text-slate-500 line-clamp-1">
                                  {item.description}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                          {item.category}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatCurrency(item.price)}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleMenuItemAvailability(uid, item)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                              item.available
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {item.available ? 'Disponible' : 'Agotado'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditItem(item)}
                              aria-label={`Editar ${item.name}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeMenuItem(uid, item.id)}
                              aria-label={`Eliminar ${item.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'drivers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 w-full">
          <form
            onSubmit={handleSaveDriver}
            className="lg:col-span-4 min-w-0 w-full bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Bike className="w-4 h-4 text-orange-600" />
                {editingDriverId ? 'Editar repartidor' : 'Registrar repartidor'}
              </h2>
              {editingDriverId && (
                <button
                  type="button"
                  onClick={resetDriverForm}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                maxLength={80}
                placeholder="Ej. Miguel Ángel Torres"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Teléfono de contacto *
              </label>
              <input
                type="tel"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                maxLength={30}
                placeholder="+56 9 9876 5432"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Vehículo
                </label>
                <select
                  value={driverVehicle}
                  onChange={(e) => setDriverVehicle(e.target.value as VehicleType)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                >
                  {VEHICLE_TYPES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={driverActive}
                    onChange={(e) => setDriverActive(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                  />
                  En turno activo
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingDriver}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {savingDriver
                ? 'Guardando...'
                : editingDriverId
                ? 'Guardar repartidor'
                : 'Agregar repartidor'}
            </button>
          </form>

          <div className="lg:col-span-8 min-w-0 w-full bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Equipo de reparto</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {drivers.filter((d) => d.active).length} activos
              </span>
            </div>

            {drivers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Registra a tus repartidores para asignarlos a las comandas a domicilio.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-4">Repartidor</th>
                      <th className="py-2.5 px-3">Teléfono</th>
                      <th className="py-2.5 px-3">Vehículo</th>
                      <th className="py-2.5 px-3 text-center">Estado</th>
                      <th className="py-2.5 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {drivers.map((driver) => (
                      <tr key={driver.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {driver.name}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-600 tabular-nums">
                          {driver.phone}
                        </td>
                        <td className="py-3 px-3 text-slate-600">{driver.vehicle}</td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => toggleDriverActive(uid, driver)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                              driver.active
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {driver.active ? 'En turno' : 'Descanso'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditDriver(driver)}
                              aria-label={`Editar ${driver.name}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeDriver(uid, driver.id)}
                              aria-label={`Eliminar ${driver.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'customers' && (() => {
        const q = custSearch.trim().toLowerCase();
        const filteredCustomers = q
          ? customers.filter(
              (c) =>
                c.name.toLowerCase().includes(q) ||
                c.phone.toLowerCase().includes(q) ||
                c.address.toLowerCase().includes(q)
            )
          : customers;

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 w-full">
            <form
              onSubmit={handleSaveCustomer}
              className="lg:col-span-4 min-w-0 w-full bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-orange-600" />
                  {editingCustomerId ? 'Editar cliente' : 'Guardar cliente'}
                </h2>
                {editingCustomerId && (
                  <button
                    type="button"
                    onClick={resetCustomerForm}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Cancelar
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre *
                </label>
                <input
                  type="text"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  maxLength={80}
                  placeholder="Ej. Laura Gómez"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Número de teléfono
                </label>
                <input
                  type="tel"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  maxLength={30}
                  placeholder="Ej. +56 9 4321 8765"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Dirección
                </label>
                <input
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  maxLength={220}
                  placeholder="Ej. Av. Providencia 245, Depto 4B"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <button
                type="submit"
                disabled={savingCustomer}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {savingCustomer
                  ? 'Guardando...'
                  : editingCustomerId
                  ? 'Actualizar cliente'
                  : 'Guardar cliente'}
              </button>
            </form>

            <div className="lg:col-span-8 min-w-0 w-full bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Clientes guardados ({customers.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sus teléfonos y direcciones quedan disponibles al instante al crear un pedido.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {orders.length > 0 && (
                    <button
                      type="button"
                      disabled={importingCustomers}
                      onClick={handleImportPastCustomers}
                      className="px-3 py-1.5 text-xs font-semibold text-orange-700 bg-orange-50 border border-orange-200 hover:bg-orange-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {importingCustomers ? 'Importando...' : 'Importar de pedidos'}
                    </button>
                  )}
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={custSearch}
                      onChange={(e) => setCustSearch(e.target.value)}
                      placeholder="Buscar cliente..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
              </div>

              {filteredCustomers.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <Users className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="text-sm text-slate-500">
                    {customers.length === 0
                      ? 'Aún no tienes clientes guardados. Agrégalos aquí o al crear una venta.'
                      : 'No hay clientes que coincidan con tu búsqueda.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                        <th className="py-2.5 px-4">Cliente</th>
                        <th className="py-2.5 px-3">Teléfono</th>
                        <th className="py-2.5 px-3">Dirección</th>
                        <th className="py-2.5 px-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {filteredCustomers.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            {c.name}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                            {c.phone || '—'}
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {c.address || '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditCustomer(c)}
                                aria-label={`Editar ${c.name}`}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeCustomer(uid, c.id)}
                                aria-label={`Eliminar ${c.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {tab === 'zones' && (
        <div className="space-y-6 max-w-4xl">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-orange-600" />
                  Link directo y fácil para ingresar al sistema
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enlace corto con el nombre de tu restaurante para entrar al sistema desde cualquier celular o computador.
                </p>
              </div>
            </div>

            {(() => {
              const displayLocalName = (restName || restaurant.name).trim() || 'Mi Local';
              const accessUrl = buildStoreAccessUrl(displayLocalName);
              const inviteMsg = buildStoreInviteMessage(displayLocalName);

              const handleCopyAccess = async (kind: 'url' | 'invite') => {
                try {
                  await navigator.clipboard.writeText(
                    kind === 'url' ? accessUrl : inviteMsg
                  );
                  setCopiedLink(kind);
                  window.setTimeout(() => setCopiedLink(null), 2000);
                } catch {
                  setErrorMsg('No se pudo copiar al portapapeles automáticamente.');
                }
              };

              return (
                <div className="space-y-3">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                    <div className="text-xs font-semibold text-slate-900">
                      {displayLocalName} — Favor de ingresar
                    </div>
                    <div className="font-mono text-xs text-orange-700 break-all select-all">
                      {accessUrl}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyAccess('url')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {copiedLink === 'url' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Link copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar link
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyAccess('invite')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {copiedLink === 'invite' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Mensaje copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar «{displayLocalName} — Favor de ingresar» + link
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
          >
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-orange-600" />
              Datos del restaurante (se imprimen en comandas)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre comercial *
                </label>
                <input
                  type="text"
                  value={restName}
                  onChange={(e) => setRestName(e.target.value)}
                  maxLength={80}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
                  <span>Teléfono de pedidos</span>
                  {!isPrimaryAdmin(userEmail) && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                      <Lock className="w-3 h-3" />
                      Solo administrador
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={restPhone}
                  onChange={(e) => {
                    if (isPrimaryAdmin(userEmail)) setRestPhone(e.target.value);
                  }}
                  readOnly={!isPrimaryAdmin(userEmail)}
                  disabled={!isPrimaryAdmin(userEmail)}
                  maxLength={30}
                  className={`w-full px-3 py-2 text-sm border rounded-lg ${
                    isPrimaryAdmin(userEmail)
                      ? 'border-slate-200 focus:outline-none focus:border-orange-500 bg-white'
                      : 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                  }`}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Dirección de la cocina
                </label>
                <input
                  type="text"
                  value={restAddress}
                  onChange={(e) => setRestAddress(e.target.value)}
                  maxLength={160}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Moneda de Latinoamérica (POS y Menú)
                </label>
                <select
                  value={restCurrency}
                  onChange={(e) => setRestCurrency(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                >
                  {LATAM_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.country} — {c.name} ({c.code} {c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Zonas y tarifas de entrega a domicilio
                </h3>
                <p className="text-xs text-slate-500">
                  Define el costo de envío y tiempo estimado por zona de cobertura
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddZone}
                disabled={zones.length >= 15}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar zona
              </button>
            </div>

            <div className="space-y-2.5">
              {zones.map((zone, idx) => (
                <div
                  key={zone.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Nombre de la zona
                    </label>
                    <input
                      type="text"
                      value={zone.name}
                      onChange={(e) => handleZoneChange(idx, 'name', e.target.value)}
                      maxLength={60}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Tarifa envío ({activeCurrencyOpt.code})
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100000"
                      step={activeCurrencyOpt.decimals > 0 ? '0.01' : '1'}
                      value={zone.fee}
                      onChange={(e) => handleZoneChange(idx, 'fee', Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Tiempo (min)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="180"
                      value={zone.etaMinutes}
                      onChange={(e) =>
                        handleZoneChange(idx, 'etaMinutes', Number(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                    <button
                      type="button"
                      disabled={zones.length <= 1}
                      onClick={() => handleRemoveZone(idx)}
                      aria-label="Eliminar zona"
                      className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 rounded-md"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {savingSettings ? 'Guardando...' : 'Guardar configuración'}
            </button>
          </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                ¿Quieres empezar de cero con este negocio?
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Puedes borrar menú, comandas, caja y configuración para volver al asistente inicial.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTab('account');
                setDraftLogoUrl(logoUrl);
                setShowResetConfirm(true);
                setResetConfirmText('');
                setResetError('');
                setFeedback('');
                setErrorMsg('');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restablecer aplicación
            </button>
          </div>
        </div>
      )}

      {tab === 'printers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 w-full">
          <form
            onSubmit={handleSavePrinter}
            className="lg:col-span-5 min-w-0 w-full bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Printer className="w-4 h-4 text-orange-600" />
                {editingPrinterId ? 'Editar impresora térmica' : 'Agregar impresora térmica'}
              </h2>
              {editingPrinterId && (
                <button
                  type="button"
                  onClick={resetPrinterForm}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nombre o estación *
              </label>
              <input
                type="text"
                value={printerName}
                onChange={(e) => setPrinterName(e.target.value)}
                maxLength={80}
                placeholder="Ej. Cocina Principal o Caja Delivery"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Marca
                </label>
                <select
                  value={printerBrand}
                  onChange={(e) => handlePrinterBrandChange(e.target.value as PrinterBrand)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                >
                  {PRINTER_BRANDS.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Modelo
                </label>
                <input
                  type="text"
                  list="printer-model-suggestions"
                  value={printerModel}
                  onChange={(e) => setPrinterModel(e.target.value)}
                  maxLength={60}
                  placeholder="Ej. TM-T20III"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
                <datalist id="printer-model-suggestions">
                  {PRINTER_MODEL_SUGGESTIONS[printerBrand].map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Área asignada
                </label>
                <select
                  value={printerRole}
                  onChange={(e) => setPrinterRole(e.target.value as PrinterRole)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                >
                  {PRINTER_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ancho de papel
                </label>
                <select
                  value={printerWidth}
                  onChange={(e) => setPrinterWidth(e.target.value as PaperWidth)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                >
                  <option value="80mm">80 mm (estándar)</option>
                  <option value="58mm">58 mm (compacta)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tipo de conexión
                </label>
                <select
                  value={printerConn}
                  onChange={(e) => setPrinterConn(e.target.value as PrinterConnection)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                >
                  {PRINTER_CONNECTIONS.map((conn) => (
                    <option key={conn} value={conn}>
                      {conn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tamaño y nitidez de letra
                </label>
                <select
                  value={printerFontSize}
                  onChange={(e) => setPrinterFontSize(e.target.value as PrinterFontSize)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                >
                  <option value="normal">Normal (nítida estándar)</option>
                  <option value="large">Grande / Negrita (Cocina)</option>
                  <option value="compact">Compacta (ahorro de papel)</option>
                </select>
              </div>
            </div>

            {printerConn === 'Red LAN / IP' && (
              <div className="grid grid-cols-3 gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Dirección IP local
                  </label>
                  <input
                    type="text"
                    value={printerIp}
                    onChange={(e) => setPrinterIp(e.target.value)}
                    maxLength={60}
                    placeholder="192.168.1.200"
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Puerto
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="65535"
                    value={printerPort}
                    onChange={(e) => setPrinterPort(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 items-center">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Copias por impresión
                </label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  value={printerCopies}
                  onChange={(e) => setPrinterCopies(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-1.5 pt-4">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printerShowLogo}
                    onChange={(e) => setPrinterShowLogo(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                  />
                  Incluir logo
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printerAutoCut}
                    onChange={(e) => setPrinterAutoCut(e.target.checked)}
                    className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                  />
                  Cortar papel al terminar
                </label>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={printerActive}
                onChange={(e) => setPrinterActive(e.target.checked)}
                className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              Impresora activa y disponible para imprimir
            </label>

            <button
              type="submit"
              disabled={savingPrinter}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {savingPrinter
                ? 'Guardando...'
                : editingPrinterId
                ? 'Guardar impresora'
                : 'Agregar impresora'}
            </button>
          </form>

          <div className="lg:col-span-7 min-w-0 w-full space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Printer className="w-4 h-4 text-orange-600" />
                    Impresión directa silenciosa con QZ Tray (sin cuadro de Windows)
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {qzSettings.visualMode
                      ? 'Envía el diseño visual exacto (576px alto contraste) aplicando tus ajustes de papel, márgenes, fuente y tono con corte automático ESC/POS.'
                      : 'Envía las comandas y arqueos en texto plano rápido ESC/POS (48 columnas, ISO-8859-1) con inicio y corte automático.'}
                  </p>
                </div>

                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={qzSettings.enabled}
                    aria-label="Imprimir directo con QZ Tray"
                    onClick={() => {
                      const next = { ...qzSettings, enabled: !qzSettings.enabled };
                      setQzSettings(next);
                      saveQzTraySettings(next);
                    }}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      qzSettings.enabled ? 'bg-orange-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        qzSettings.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                  <span className="text-xs font-semibold text-slate-900">
                    Imprimir directo con QZ Tray
                  </span>
                </label>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Usar diseño visual (más oscuro y fiel)
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Aplica tono/grosor de tinta, tipo y tamaño de letra, logo, márgenes y espaciado del módulo inferior. Si lo desactivas, usa texto rápido ESC/POS.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={qzSettings.visualMode}
                  aria-label="Usar diseño visual (más oscuro y fiel)"
                  onClick={() => {
                    const next = { ...qzSettings, visualMode: !qzSettings.visualMode };
                    setQzSettings(next);
                    saveQzTraySettings(next);
                  }}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ${
                    qzSettings.visualMode ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      qzSettings.visualMode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="qz-printer-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Nombre de impresora (80 mm)
                  </label>
                  <input
                    id="qz-printer-name"
                    type="text"
                    value={qzSettings.printerName}
                    onChange={(e) => {
                      const next = { ...qzSettings, printerName: e.target.value };
                      setQzSettings(next);
                      saveQzTraySettings(next);
                    }}
                    onBlur={() => {
                      if (!qzSettings.printerName.trim()) {
                        const next = { ...qzSettings, printerName: QZ_DEFAULT_PRINTER_NAME };
                        setQzSettings(next);
                        saveQzTraySettings(next);
                      }
                    }}
                    placeholder={QZ_DEFAULT_PRINTER_NAME}
                    maxLength={80}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="sm:col-span-5">
                  <button
                    type="button"
                    onClick={handleTestQzTrayPrint}
                    disabled={testingQzTray}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Scissors className="w-3.5 h-3.5 text-orange-400" />
                    {testingQzTray ? 'Probando QZ Tray...' : 'Probar impresión QZ Tray'}
                  </button>
                </div>
              </div>

              {qzStatusMsg && (
                <div
                  className={`p-2.5 rounded-lg text-xs border ${
                    qzStatusMsg.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {qzStatusMsg.message}
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Si dejas el nombre vacío o no coincide, se usará la impresora predeterminada de Windows automáticamente. Si QZ Tray no responde, se usará el cuadro de impresión estándar como respaldo.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <PrintToneConfigurator
                value={printTone}
                onChange={setPrintTone}
                paperWidth={printerWidth}
                showLiveSample
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Scissors className="w-4 h-4 text-orange-600" />
                    Impresión directa y corte automático en Windows (POS-80)
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Si tu impresora ya está instalada en Windows (por ejemplo <strong>POS-80</strong>), no necesitas conectar cables desde botones USB/Serie aquí: usa directamente <strong>Vista previa → Imprimir y cortar</strong>.
                  </p>
                </div>
                {directHardwareSupported && (
                  <button
                    type="button"
                    onClick={() => setShowRawUsbTools((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Usb className="w-3.5 h-3.5 text-slate-500" />
                    {showRawUsbTools ? 'Ocultar USB sin driver' : 'Avanzado: USB/COM sin driver'}
                  </button>
                )}
              </div>

              {inIframe && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-[11px] text-amber-950 leading-relaxed">
                    Estás viendo ComandaYa dentro de una vista previa incrustada. Para imprimir sin bloqueos, ábrela en su propia pestaña.
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir en pestaña propia
                  </a>
                </div>
              )}

              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start justify-between gap-3">
                <label className="flex items-start gap-2.5 text-xs text-emerald-950 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoPrintOnOrder}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoPrintOnOrder(next);
                      saveAutoPrintOnOrder(next);
                    }}
                    className="mt-0.5 rounded border-emerald-400 text-orange-600 focus:ring-orange-500"
                  />
                  <span>
                    <strong className="block text-emerald-950">
                      Imprimir automáticamente al crear cada pedido (sin abrir pestañas nuevas)
                    </strong>
                    <span className="text-[11px] text-emerald-900">
                      Al guardar una comanda en POS se imprimirá al instante en esta misma ventana usando tu puerto USB/COM o tu impresora predeterminada.
                    </span>
                  </span>
                </label>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="text-xs font-semibold text-slate-900">
                  Cómo imprimir directo sin ventana de Chrome ni pestañas extras:
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Por seguridad del navegador, una pestaña normal de Chrome siempre muestra la ventana de vista previa al imprimir con driver de Windows (<strong>POS-80</strong>). Para saltarte esa ventana tienes 2 vías: usar <strong>USB/COM sin driver</strong> abajo (en la misma pestaña) o abrir ComandaYa en ventana única con <code className="px-1 py-0.5 bg-white border border-slate-300 rounded font-mono">--kiosk-printing --app=...</code> (sin barra ni pestañas).
                </p>
                <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-700 leading-relaxed">
                  <li>
                    En Windows entra a <strong>Impresoras y escáneres</strong>, desmarca <em>Permitir que Windows administre mi impresora predeterminada</em> y pon <strong>POS-80</strong> como predeterminada (activa el corte en sus Preferencias).
                  </li>
                  <li>
                    Cierra esa ventana de ComandaYa, presiona <strong>Windows + R</strong> y ejecuta el paso 1 (sin kiosk) solo para imprimir 1 ticket eligiendo <strong>POS-80</strong> en Destino:
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const appUrl =
                            typeof window !== 'undefined' ? window.location.origin : '';
                          try {
                            await navigator.clipboard.writeText(
                              `chrome --user-data-dir="C:\\ComandaYaPOS" ${appUrl}`
                            );
                            setCopiedKioskCmd('setup');
                            setTimeout(() => setCopiedKioskCmd(null), 2000);
                          } catch {
                            // ignorar
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 hover:bg-slate-100 rounded text-slate-800"
                      >
                        {copiedKioskCmd === 'setup' ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedKioskCmd === 'setup' ? 'Copiado paso 1' : 'Copiar comando paso 1'}
                      </button>
                    </div>
                  </li>
                  <li>
                    Luego cierra y abre siempre con este comando directo (puedes guardarlo en tu acceso directo del Escritorio):
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const appUrl =
                            typeof window !== 'undefined' ? window.location.origin : '';
                          try {
                            await navigator.clipboard.writeText(
                              `chrome --user-data-dir="C:\\ComandaYaPOS" --kiosk-printing --app=${appUrl}`
                            );
                            setCopiedKioskCmd('kiosk');
                            setTimeout(() => setCopiedKioskCmd(null), 2000);
                          } catch {
                            // ignorar
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-orange-600 hover:bg-orange-700 text-white rounded"
                      >
                        {copiedKioskCmd === 'kiosk' ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedKioskCmd === 'kiosk'
                          ? 'Copiado modo directo'
                          : 'Copiar comando modo directo'}
                      </button>
                    </div>
                  </li>
                </ol>
              </div>

              {showRawUsbTools && directHardwareSupported && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2.5">
                  <div className="text-xs font-semibold text-amber-950">
                    Conexión avanzada ESC/POS sin driver de Windows (Puerto COM / WebUSB)
                  </div>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    Úsalo únicamente si tu impresora aparece como <strong>Puerto COM virtual</strong> o usa driver WinUSB sin cola de impresión de Windows. Si ya usas <strong>POS-80</strong> de Windows, no conectes nada aquí.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {serialSupported && (
                      <button
                        type="button"
                        onClick={handleConnectSerialPrinter}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Usb className="w-3.5 h-3.5" />
                        {serialPortsCount > 0 ? 'Cambiar puerto Serie' : 'Conectar Puerto COM / Serie'}
                      </button>
                    )}
                    {usbSupported && (
                      <>
                        <button
                          type="button"
                          onClick={handleConnectUsbPrinter}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Usb className="w-3.5 h-3.5 text-orange-600" />
                          {usbDevicesCount > 0 ? 'Cambiar WebUSB' : 'Conectar USB (WebUSB)'}
                        </button>
                        {usbDevicesCount > 0 && (
                          <button
                            type="button"
                            onClick={handleDisconnectUsb}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                          >
                            Desvincular USB
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {serialSupported && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor="serial-baud" className="text-[11px] font-medium text-amber-950">
                        Velocidad Serie:
                      </label>
                      <select
                        id="serial-baud"
                        value={serialBaud}
                        onChange={(e) => {
                          const next = Number(e.target.value) || 9600;
                          setSerialBaud(next);
                          saveSerialBaudRate(next);
                        }}
                        className="px-2 py-1 text-[11px] font-mono bg-white border border-amber-300 rounded"
                      >
                        <option value={9600}>9600 bps (Estándar)</option>
                        <option value={19200}>19200 bps</option>
                        <option value={38400}>38400 bps</option>
                        <option value={115200}>115200 bps</option>
                      </select>
                      {hasVerifiedHardware && (
                        <span className="text-[11px] font-semibold text-emerald-800">
                          Conectada ({serialPortsCount + (isWebUsbVerified() ? usbDevicesCount : 0)})
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Impresoras registradas</h2>
                  <p className="text-[11px] text-slate-500">
                    Compatible con Epson, Star Micronics, Bixolon, 3nStar, Xprinter, Bematech, Citizen y genéricas
                  </p>
                </div>
                <span className="text-xs text-slate-500 tabular-nums shrink-0">
                  {printers.filter((p) => p.active).length} activas
                </span>
              </div>

              {printers.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <Printer className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900">
                    Aún no has agregado impresoras
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Registra tu impresora térmica a la izquierda indicando ancho de papel (80 mm o 58 mm), tamaño de letra y corte automático.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {printers.map((printer) => (
                    <div
                      key={printer.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {printer.name}
                          </span>
                          <span className="text-xs text-slate-500">
                            {printer.brand} {printer.model}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>Área: {printer.role}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{printer.paperWidth}</span>
                          <span aria-hidden="true">·</span>
                          <span>{printer.autoCut ? 'Con corte' : 'Sin corte'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{printer.connectionType}</span>
                          {printer.connectionType === 'Red LAN / IP' && printer.ipAddress && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {printer.ipAddress}:{printer.port}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {printer.copies} {printer.copies === 1 ? 'copia' : 'copias'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {directHardwareSupported && hasVerifiedHardware && (
                          <button
                            type="button"
                            onClick={() => handleDirectTestCut(printer)}
                            disabled={testingDirectCut === printer.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 hover:bg-orange-100 rounded-md whitespace-nowrap"
                          >
                            <Scissors className="w-3.5 h-3.5" />
                            {testingDirectCut === printer.id ? 'Cortando...' : 'Probar corte USB'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onTestPrinter(printer)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Vista previa
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePrinterActive(uid, printer)}
                          className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                            printer.active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {printer.active ? 'Activa' : 'Inactiva'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditPrinter(printer)}
                          aria-label={`Editar impresora ${printer.name}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePrinter(uid, printer.id)}
                          aria-label={`Eliminar impresora ${printer.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'account' && (
        <div className="space-y-6">
          <PWAInstallAndApkCard />

          {/* Datos de Registro de la Cuenta (solo lectura para usuarios; editable solo por administrador) */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-orange-600" />
                  Datos de registro de la cuenta
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Información vinculada a tu registro. Estos datos son fijos y solo pueden ser editados por la cuenta administradora.
                </p>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-1 rounded-md tabular-nums">
                  Versión v{CURRENT_APP_VERSION}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded-md">
                  <Lock className="w-3 h-3 text-slate-500" />
                  Solo lectura
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Correo electrónico de registro
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={restaurant.ownerEmail || userEmail || 'No registrado'}
                    className="w-full pl-9 pr-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg cursor-not-allowed select-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Teléfono de registro
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={restaurant.phone || 'No registrado'}
                    className="w-full pl-9 pr-3 py-2 text-sm font-medium font-mono text-slate-700 bg-slate-100 border border-slate-200 rounded-lg cursor-not-allowed select-all"
                  />
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              {isPrimaryAdmin(userEmail)
                ? 'Como administrador principal, puedes editar el correo y teléfono de cualquier usuario desde el Directorio de Restaurantes abajo.'
                : `Si necesitas cambiar tu correo o teléfono de registro, solicita el cambio al administrador (${PRIMARY_ADMIN_EMAIL}).`}
            </p>
          </div>

          <div className="bg-white border border-red-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1.5">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-red-600" />
                  Restablecer aplicación y configurar de cero
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                  Esta opción borra todos los datos de tu restaurante actual para dejarte en la pantalla inicial de configuración: platillos del menú, repartidores, clientes guardados, impresoras registradas, comandas, historial de ventas, turnos de caja, logo y datos del local (reinicia el folio a <span className="font-mono font-semibold">#0001</span>).
                </p>
                <p className="text-[11px] text-slate-500">
                  Tu cuenta de inicio de sesión (<span className="font-medium text-slate-700">{userEmail}</span>) y tu contraseña o verificación en dos pasos se mantienen intactas.
                </p>
              </div>

              {!showResetConfirm && (
                <button
                  type="button"
                  onClick={() => {
                    setShowResetConfirm(true);
                    setResetConfirmText('');
                    setResetError('');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                  Restablecer de cero
                </button>
              )}
            </div>

            {showResetConfirm && (
              <form
                onSubmit={handleResetWorkspaceSubmit}
                className="p-4 bg-red-50 border border-red-200 rounded-xl space-y-3.5"
              >
                <div className="flex items-start gap-2.5 text-xs text-red-900">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold">
                      Acción irreversible: se eliminará toda la información operativa de &ldquo;{restaurant.name}&rdquo;.
                    </div>
                    <p className="text-red-800">
                      Se borrarán {menuItems.length} platillos, {orders.length} comandas registradas, {customers.length} clientes, {drivers.length} repartidores, {printers.length} impresoras y todos los turnos de caja.
                    </p>
                  </div>
                </div>

                <label className="flex items-start gap-2 text-xs text-red-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resetLocalPrefs}
                    onChange={(e) => setResetLocalPrefs(e.target.checked)}
                    disabled={resettingWorkspace}
                    className="mt-0.5 rounded border-red-300 text-red-600 focus:ring-red-500"
                  />
                  <span>
                    Restablecer también los ajustes locales de impresión en este navegador (tono de letra, velocidad serie y permisos USB).
                  </span>
                </label>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-confirm-input"
                    className="block text-xs font-semibold text-red-900"
                  >
                    Escribe <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-red-200">RESTABLECER</span> para confirmar:
                  </label>
                  <input
                    id="reset-confirm-input"
                    type="text"
                    value={resetConfirmText}
                    onChange={(e) => {
                      setResetConfirmText(e.target.value);
                      if (resetError) setResetError('');
                    }}
                    disabled={resettingWorkspace}
                    placeholder="RESTABLECER"
                    autoComplete="off"
                    className="w-full sm:max-w-xs px-3 py-2 text-sm font-mono bg-white border border-red-300 rounded-lg focus:outline-none focus:border-red-500"
                  />
                </div>

                {resetError && (
                  <div className="p-2.5 bg-white border border-red-300 rounded-lg text-xs text-red-700">
                    {resetError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={
                      resettingWorkspace ||
                      resetConfirmText.trim().toUpperCase() !== 'RESTABLECER'
                    }
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {resettingWorkspace
                      ? 'Borrando datos y reiniciando...'
                      : 'Sí, borrar todo y configurar de cero'}
                  </button>
                  <button
                    type="button"
                    disabled={resettingWorkspace}
                    onClick={() => {
                      setShowResetConfirm(false);
                      setResetConfirmText('');
                      setResetError('');
                    }}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-orange-600" />
                Moneda del negocio (Cualquier moneda de Latinoamérica)
              </h2>
              <p className="text-xs text-slate-500 max-w-xl">
                Cambia la moneda utilizada en tu menú, punto de venta, comandas impresas, entregas y arqueo de caja. Actualmente: <strong className="text-slate-800">{activeCurrencyOpt.name} ({activeCurrencyOpt.code})</strong>.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <select
                value={restCurrency}
                onChange={(e) => setRestCurrency(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
              >
                {LATAM_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.country} — {c.name} ({c.code} {c.symbol})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={savingCurrency || restCurrency === (restaurant.currencyCode || 'CLP')}
                onClick={() => handleSaveCurrencyOnly(restCurrency)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCurrency ? 'Guardando...' : 'Aplicar moneda'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 w-full">
          <div className="lg:col-span-6 min-w-0 w-full bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <ImagePlus className="w-4 h-4 text-orange-600" />
                Logo del restaurante para impresión
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Sube el logo desde tu computadora o celular (PNG, JPG o WebP). Aparecerá automáticamente arriba del nombre en todas tus comandas y tickets de reparto.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer transition-colors whitespace-nowrap">
                <ImagePlus className="w-4 h-4" />
                {savingLogo ? 'Subiendo logo...' : 'Subir imagen de logo'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoFileChange}
                  disabled={savingLogo}
                  className="hidden"
                />
              </label>

              {(draftLogoUrl || logoUrl) && (
                <button
                  type="button"
                  onClick={handleRemoveLogo}
                  disabled={savingLogo}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Quitar logo
                </button>
              )}
            </div>

            <form onSubmit={handleSaveLogoUrl} className="space-y-2.5">
              <label className="block text-xs font-medium text-slate-700">
                O pega una URL de imagen (opcional)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={draftLogoUrl.startsWith('data:') ? '' : draftLogoUrl}
                  onChange={(e) => setDraftLogoUrl(e.target.value)}
                  placeholder="https://mirestaurante.cl/logo.png"
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={savingLogo}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  Guardar URL
                </button>
              </div>
            </form>

            <div className="border-t border-slate-200 pt-4 space-y-2">
              <div className="text-[11px] font-semibold text-slate-500">
                Vista previa en cabecera de comanda impresa
              </div>
              <div className="mx-auto max-w-[260px] bg-slate-50 border border-dashed border-slate-300 rounded-lg p-4 text-center font-mono text-xs text-slate-900">
                {draftLogoUrl || logoUrl ? (
                  <img
                    src={draftLogoUrl || logoUrl}
                    alt={`Logo de ${restaurant.name}`}
                    referrerPolicy="no-referrer"
                    className="max-h-16 max-w-[160px] w-auto mx-auto mb-2 object-contain"
                  />
                ) : (
                  <div className="py-3 px-2 mb-2 border border-dashed border-slate-300 rounded text-[11px] text-slate-400">
                    Sin logo cargado
                  </div>
                )}
                <div className="font-bold text-sm">{restaurant.name}</div>
                {restaurant.phone && (
                  <div className="text-[11px] text-slate-600">Tel: {restaurant.phone}</div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-orange-600" />
                Cambiar o recuperar contraseña
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Cuenta conectada: <span className="font-semibold text-slate-800">{userEmail}</span>
              </p>
            </div>

            {hasPasswordProvider ? (
              <form onSubmit={handleChangePasswordSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Contraseña actual
                  </label>
                  <div className="relative">
                    <input
                      type={showPassFields ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Ingresa tu contraseña actual"
                      className="w-full pl-3 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassFields((v) => !v)}
                      aria-label={showPassFields ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showPassFields ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nueva contraseña
                  </label>
                  <input
                    type={showPassFields ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres, letras y números"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                  {newPassword.length > 0 && (() => {
                    const strength = evaluatePasswordStrength(newPassword);
                    const pct = Math.min(100, Math.max(20, (strength.score / 4) * 100));
                    const barColor =
                      strength.score >= 3
                        ? 'bg-emerald-500'
                        : strength.meetsPolicy
                        ? 'bg-amber-500'
                        : 'bg-red-500';
                    return (
                      <div className="mt-1.5 space-y-1">
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Seguridad: {strength.label}</span>
                          {!strength.meetsPolicy && (
                            <span className="text-red-600">Mín. 8 caracteres, letra y número</span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Confirmar nueva contraseña
                  </label>
                  <input
                    type={showPassFields ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repite la nueva contraseña"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingPassword}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  {savingPassword ? 'Actualizando...' : 'Actualizar contraseña'}
                </button>
              </form>
            ) : (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 leading-relaxed">
                Iniciaste sesión con Google. Si quieres crear también una contraseña para entrar con tu correo, usa el botón de abajo para recibir el enlace de configuración.
              </div>
            )}

            <div className="border-t border-slate-200 pt-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-800">
                Recuperar o restablecer por correo
              </div>
              <p className="text-xs text-slate-500">
                Te enviaremos un enlace seguro a <span className="font-medium text-slate-700">{userEmail}</span> para cambiar tu contraseña sin recordar la anterior.
              </p>
              <button
                type="button"
                onClick={handleSendPasswordReset}
                disabled={sendingReset || !userEmail}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <Mail className="w-4 h-4" />
                {sendingReset
                  ? 'Enviando correo...'
                  : 'Enviar enlace de recuperación a mi correo'}
              </button>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-800">
                Sincronización de versión (Teléfono / PC)
              </div>
              <p className="text-xs text-slate-500">
                Si notas que tu teléfono muestra categorías antiguas o no coincide con la PC, haz clic aquí para actualizar la aplicación y limpiar la caché guardada.
              </p>
              <button
                type="button"
                onClick={async () => {
                  try {
                    if ('serviceWorker' in navigator) {
                      const regs = await navigator.serviceWorker.getRegistrations();
                      for (const reg of regs) {
                        await reg.unregister();
                      }
                    }
                    if ('caches' in window) {
                      const keys = await caches.keys();
                      for (const key of keys) {
                        await caches.delete(key);
                      }
                    }
                  } catch {}
                  window.location.reload();
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Actualizar app y forzar sincronización
              </button>
            </div>

            {/* Suscripción y Configuración de Cobros */}
            <div className="border-t border-slate-200 pt-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-orange-600" />
                  <h3 className="text-xs font-semibold text-slate-800">
                    Suscripción de la Plataforma ({formattedEffectiveMembership} / mes)
                  </h3>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  subscription?.status === 'lifetime'
                    ? 'bg-purple-100 text-purple-700'
                    : subscription?.status === 'active'
                    ? 'bg-emerald-100 text-emerald-700'
                    : subscription?.status === 'trial'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-red-100 text-red-700'
                }`}>
                  {subscription?.status === 'lifetime'
                    ? 'Admin (Vitalicio)'
                    : subscription?.status === 'active'
                    ? 'Plan Pro Activo'
                    : subscription?.status === 'trial'
                    ? 'Prueba 48h Activa'
                    : 'Prueba Expirada'}
                </span>
              </div>

              {isPrimaryAdmin(userEmail) ? (
                <div className="space-y-4">
                  {/* Tarjeta de Monto de Membresía, Moneda y Enlace Stripe */}
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      Monto de Membresía, Moneda y Cobros (Super Administrador)
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Personaliza el monto mensual de la membresía, elige cualquier moneda de Latinoamérica o USD y configura tu enlace de pago. Los cambios se reflejan al instante para todos los usuarios registrados.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Monto de membresía
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="50000000"
                          step="any"
                          value={membershipPriceInput}
                          onChange={(e) => setMembershipPriceInput(e.target.value)}
                          placeholder="8"
                          className="w-full px-3 py-2 text-xs font-bold text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Moneda de membresía
                        </label>
                        <select
                          value={membershipCurrencyInput}
                          onChange={(e) => setMembershipCurrencyInput(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-orange-500"
                        >
                          {LATAM_CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.code} ({c.symbol}) — {c.country}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Nombre del plan
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={membershipPlanNameInput}
                          onChange={(e) => setMembershipPlanNameInput(e.target.value)}
                          placeholder="Plan Pro Mensual"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 bg-white"
                        />
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-md px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600">Vista previa para tus usuarios:</span>
                      <span className="font-bold text-orange-700">
                        {membershipPlanNameInput.trim() || SUBSCRIPTION_PLAN.name} ·{' '}
                        {formatMembershipPrice(
                          Math.max(0, Number(membershipPriceInput) || 0),
                          membershipCurrencyInput
                        )}{' '}
                        / mes
                      </span>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Enlace de Pago (Stripe, MercadoPago o pasarela)
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="url"
                          value={stripeLinkInput}
                          onChange={(e) => setStripeLinkInput(e.target.value)}
                          placeholder="https://buy.stripe.com/..."
                          className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 bg-white"
                        />
                        <button
                          type="button"
                          disabled={savingStripeLink}
                          onClick={async () => {
                            const parsedPrice = Math.max(
                              0,
                              Math.min(50000000, Number(membershipPriceInput) || 0)
                            );
                            const safePlanName =
                              membershipPlanNameInput.trim() || SUBSCRIPTION_PLAN.name;
                            setSavingStripeLink(true);
                            try {
                              if (onSaveGlobalMembership) {
                                await onSaveGlobalMembership({
                                  membershipPrice: parsedPrice,
                                  membershipCurrency: membershipCurrencyInput,
                                  membershipPlanName: safePlanName,
                                  stripePaymentLink: stripeLinkInput.trim(),
                                });
                              } else if (onUpdateStripeLink) {
                                await onUpdateStripeLink(stripeLinkInput.trim());
                              }
                              setFeedback(
                                `Membresía actualizada a ${formatMembershipPrice(
                                  parsedPrice,
                                  membershipCurrencyInput
                                )}/mes y sincronizada globalmente.`
                              );
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error
                                  ? err.message
                                  : 'Error al guardar configuración de membresía.'
                              );
                            } finally {
                              setSavingStripeLink(false);
                            }
                          }}
                          className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
                        >
                          {savingStripeLink ? 'Guardando...' : 'Guardar monto, moneda y enlace'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <span className="text-[11px] text-slate-500">
                        Prueba gratis para nuevos registros: <strong>2 días (48 horas)</strong>
                      </span>
                      {onActivateSubscription && (
                        <button
                          type="button"
                          onClick={() => onActivateSubscription(30)}
                          className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 underline"
                        >
                          + Activar 30 días a esta cuenta
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Guía Explicativa: Cómo funciona el registro y la forma de pago */}
                  <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3.5 space-y-2.5 text-xs text-amber-900">
                    <div className="flex items-center gap-1.5 font-bold text-amber-950">
                      <DollarSign className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>¿Cómo sabes cuándo se registran nuevos usuarios y cómo funciona el pago?</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] leading-relaxed text-slate-700">
                      <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200/60 space-y-1">
                        <strong className="text-slate-900 block font-semibold">1. Detección de nuevos usuarios:</strong>
                        <p>
                          Cada vez que una persona crea su restaurante, aparece de inmediato en el directorio de abajo en tiempo real con su nombre, fecha de registro y teléfono. También puedes ver todos los correos en la consola de Firebase Authentication.
                        </p>
                      </div>
                      <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200/60 space-y-1">
                        <strong className="text-slate-900 block font-semibold">2. Cómo funciona el cobro ({formattedEffectiveMembership}/mes):</strong>
                        <p>
                          Tienen 48 horas (2 días) gratis. Al finalizar, la app les bloquea el acceso con tu enlace de Stripe o pasarela. Al pagar, el dinero entra directo a tu cuenta.
                        </p>
                      </div>
                      <div className="bg-white/80 p-2.5 rounded-lg border border-amber-200/60 space-y-1 md:col-span-2">
                        <strong className="text-slate-900 block font-semibold">3. ¿Y si te pagan por transferencia o en efectivo?:</strong>
                        <p>
                          Si un cliente te paga directamente (transferencia bancaria, PagoMóvil, efectivo), simplemente búscalo en la lista de abajo y presiona <strong>"+ Activar 30 Días"</strong>, o dale el código de activación rápida <code>COMANDA2026</code>.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Directorio en Vivo de Restaurantes Registrados */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3.5 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-200 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-orange-600" />
                          <h4 className="text-xs font-bold text-slate-900">
                            Directorio de Restaurantes Registrados ({adminRestaurants.length})
                          </h4>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Monitorea en tiempo real quién se ha registrado, cuántas comandas llevan y el estado de su suscripción.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={loadAdminRestaurants}
                        disabled={loadingAdminRestaurants}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors self-start sm:self-auto shrink-0"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingAdminRestaurants ? 'animate-spin text-orange-600' : ''}`} />
                        <span>{loadingAdminRestaurants ? 'Actualizando...' : 'Actualizar'}</span>
                      </button>
                    </div>

                    {/* Contadores KPI */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                      <div className="bg-slate-50 border border-slate-200 p-2 rounded-lg">
                        <div className="text-[10px] text-slate-500 font-medium">Total Registrados</div>
                        <div className="text-base font-bold text-slate-900">{adminRestaurants.length}</div>
                      </div>
                      <div className="bg-amber-50 border border-amber-200 p-2 rounded-lg">
                        <div className="text-[10px] text-amber-700 font-medium">Prueba Activa (48h)</div>
                        <div className="text-base font-bold text-amber-800">
                          {adminRestaurants.filter((r) => r.subscriptionStatus === 'trial').length}
                        </div>
                      </div>
                      <div className="bg-emerald-50 border border-emerald-200 p-2 rounded-lg">
                        <div className="text-[10px] text-emerald-700 font-medium">Plan Pro / Vitalicios</div>
                        <div className="text-base font-bold text-emerald-800">
                          {adminRestaurants.filter((r) => r.subscriptionStatus === 'active' || r.subscriptionStatus === 'lifetime').length}
                        </div>
                        <div className="text-[10px] text-purple-700 font-semibold">
                          {adminRestaurants.filter((r) => r.subscriptionStatus === 'lifetime').length} vitalicio(s)
                        </div>
                      </div>
                      <div className="bg-red-50 border border-red-200 p-2 rounded-lg">
                        <div className="text-[10px] text-red-700 font-medium">Prueba Expirada</div>
                        <div className="text-base font-bold text-red-800">
                          {adminRestaurants.filter((r) => r.subscriptionStatus === 'expired').length}
                        </div>
                      </div>
                    </div>

                    {/* Filtro de Búsqueda */}
                    {adminRestaurants.length > 0 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={adminSearchQuery}
                          onChange={(e) => setAdminSearchQuery(e.target.value)}
                          placeholder="Buscar por nombre, correo, teléfono o dirección..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 bg-white"
                        />
                      </div>
                    )}

                    {adminRestaurantsError && (
                      <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                        {adminRestaurantsError}
                      </div>
                    )}

                    {/* Listado de Restaurantes */}
                    {loadingAdminRestaurants && adminRestaurants.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        Cargando directorio de restaurantes registrados...
                      </div>
                    ) : adminRestaurants.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                        No hay otros restaurantes registrados aún. Cuando un usuario nuevo se registre y configure su restaurante, aparecerá aquí automáticamente.
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                        {adminRestaurants
                          .filter((r) => {
                            if (!adminSearchQuery.trim()) return true;
                            const q = adminSearchQuery.toLowerCase().trim();
                            return (
                              r.name.toLowerCase().includes(q) ||
                              r.ownerEmail.toLowerCase().includes(q) ||
                              r.phone.toLowerCase().includes(q) ||
                              r.address.toLowerCase().includes(q) ||
                              r.id.toLowerCase().includes(q)
                            );
                          })
                          .map((r) => {
                            const isCurrentAccount = r.id === uid;
                            const cleanPhone = r.phone.replace(/\D/g, '');
                            const isActionRunning = adminActionUid === r.id;

                            return (
                              <div
                                key={r.id}
                                className={`p-3 rounded-lg border transition-colors ${
                                  isCurrentAccount
                                    ? 'bg-orange-50/40 border-orange-200'
                                    : 'bg-slate-50/60 border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <h5 className="text-xs font-bold text-slate-900">
                                        {r.name}
                                      </h5>
                                      {isCurrentAccount && (
                                        <span className="text-[10px] font-semibold bg-orange-100 text-orange-800 px-1.5 py-0.2 rounded">
                                          Tu Restaurante
                                        </span>
                                      )}
                                      <span
                                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                          r.subscriptionStatus === 'lifetime'
                                            ? 'bg-purple-100 text-purple-700'
                                            : r.subscriptionStatus === 'active'
                                            ? 'bg-emerald-100 text-emerald-700'
                                            : r.subscriptionStatus === 'trial'
                                            ? 'bg-amber-100 text-amber-700'
                                            : 'bg-red-100 text-red-700'
                                        }`}
                                      >
                                        {r.subscriptionStatus === 'lifetime'
                                          ? 'Admin (Vitalicio)'
                                          : r.subscriptionStatus === 'active'
                                          ? 'Plan Pro Activo'
                                          : r.subscriptionStatus === 'trial'
                                          ? 'Prueba 48h'
                                          : '⛔ Inactiva / Suspendida'}
                                      </span>

                                      {/* Indicador de Días Restantes */}
                                      <span
                                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                          r.subscriptionStatus === 'lifetime'
                                            ? 'bg-purple-50 text-purple-800 border border-purple-200'
                                            : r.subscriptionStatus === 'active'
                                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                                            : r.subscriptionStatus === 'trial'
                                            ? 'bg-amber-50 text-amber-900 border border-amber-300'
                                            : 'bg-red-50 text-red-800 border border-red-200'
                                        }`}
                                        title="Días de acceso que le van quedando a este usuario"
                                      >
                                        <Clock className="w-3 h-3 shrink-0" />
                                        {r.subscriptionStatus === 'lifetime'
                                          ? 'Acceso Ilimitado'
                                          : r.subscriptionStatus === 'active'
                                          ? r.daysRemaining > 0
                                            ? `Quedan ${r.daysRemaining} día(s)`
                                            : `Vence hoy (${r.hoursRemainingInTrial}h)`
                                          : r.subscriptionStatus === 'trial'
                                          ? r.daysRemaining > 0
                                            ? `Quedan ${r.daysRemaining} día(s) (${r.hoursRemainingInTrial}h)`
                                            : `Último día (${r.hoursRemainingInTrial}h)`
                                          : '0 días restantes'}
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                                      {r.ownerEmail && (
                                        <>
                                          <span className="flex items-center gap-1 text-slate-700 font-medium">
                                            <Mail className="w-3 h-3 text-slate-400" />
                                            {r.ownerEmail}
                                          </span>
                                          <span>·</span>
                                        </>
                                      )}
                                      <span className="flex items-center gap-1">
                                        <Calendar className="w-3 h-3 text-slate-400" />
                                        Registrado: {r.createdAtFormatted}
                                      </span>
                                      <span>·</span>
                                      <span>Folio actual: #{String(r.nextFolio).padStart(4, '0')}</span>
                                      {r.address && (
                                        <>
                                          <span>·</span>
                                          <span className="truncate max-w-[200px]" title={r.address}>
                                            {r.address}
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    {r.subscriptionStatus === 'active' && r.activeUntilMs > 0 && (
                                      <div className="text-[11px] text-emerald-700 font-medium">
                                        Vence el:{' '}
                                        {new Date(r.activeUntilMs).toLocaleDateString('es-CL', {
                                          year: 'numeric',
                                          month: 'long',
                                          day: 'numeric',
                                        })}
                                      </div>
                                    )}
                                  </div>

                                  {/* Acciones para el Restaurante */}
                                  <div className="flex flex-wrap sm:flex-col items-end gap-1.5 shrink-0 self-start">
                                    {cleanPhone && (
                                      <a
                                        href={`https://wa.me/${cleanPhone}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-200 transition-colors"
                                      >
                                        <MessageCircle className="w-3 h-3 text-emerald-600" />
                                        WhatsApp ({r.phone})
                                      </a>
                                    )}

                                    <div className="flex items-center gap-1 flex-wrap justify-end">
                                      {/* Botón Revisar Ficha */}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setConfirmDeleteUserUid(null);
                                          setInspectingRestaurant(r);
                                        }}
                                        className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded transition-colors whitespace-nowrap flex items-center gap-1"
                                        title="Revisar datos completos, ajustar días y gestionar estado"
                                      >
                                        <Eye className="w-3 h-3 text-slate-500" />
                                        Revisar
                                      </button>

                                      {isCurrentAccount ? (
                                        <span className="px-2.5 py-1 text-[11px] font-bold text-purple-800 bg-purple-50 border border-purple-200 rounded whitespace-nowrap inline-flex items-center gap-1">
                                          <Crown className="w-3 h-3 text-purple-600" />
                                          Cuenta Principal (Vitalicia)
                                        </span>
                                      ) : r.subscriptionStatus === 'lifetime' ? (
                                        <>
                                          <span className="px-2 py-1 text-[11px] font-bold text-purple-800 bg-purple-50 border border-purple-200 rounded whitespace-nowrap inline-flex items-center gap-1">
                                            <Crown className="w-3 h-3 text-purple-600" />
                                            Admin Vitalicio
                                          </span>
                                          <button
                                            type="button"
                                            disabled={isActionRunning}
                                            onClick={() => handleAdminRevokeLifetime(r.id, r.name)}
                                            className="px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-300 border border-slate-300 rounded transition-colors whitespace-nowrap inline-flex items-center gap-1 disabled:opacity-50"
                                            title="Quitar rol de Administrador Vitalicio y pasar a cuenta normal"
                                          >
                                            <ShieldOff className="w-3 h-3 text-red-500" />
                                            {isActionRunning ? '...' : 'Quitar Vitalicio'}
                                          </button>
                                        </>
                                      ) : (
                                        <>
                                          {/* BOTÓN ACTIVAR / DESACTIVAR CUENTA */}
                                          {r.subscriptionStatus === 'active' || r.subscriptionStatus === 'trial' ? (
                                            <button
                                              type="button"
                                              disabled={isActionRunning}
                                              onClick={() => handleAdminDeactivate(r.id)}
                                              className="px-2.5 py-1 text-[11px] font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-300 rounded transition-colors whitespace-nowrap flex items-center gap-1 disabled:opacity-50"
                                              title="Desactivar / suspender cuenta inmediatamente"
                                            >
                                              <Power className="w-3 h-3 text-red-600" />
                                              {isActionRunning ? '...' : 'Desactivar'}
                                            </button>
                                          ) : (
                                            <button
                                              type="button"
                                              disabled={isActionRunning}
                                              onClick={() => handleAdminActivate(r.id, 30)}
                                              className="px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded transition-colors whitespace-nowrap flex items-center gap-1 disabled:opacity-50"
                                              title="Activar cuenta por 30 días"
                                            >
                                              <Power className="w-3 h-3 text-white" />
                                              {isActionRunning ? '...' : 'Activar Cuenta'}
                                            </button>
                                          )}

                                          {/* Botón rápido +30 días */}
                                          <button
                                            type="button"
                                            disabled={isActionRunning}
                                            onClick={() => handleAdminActivate(r.id, 30)}
                                            className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
                                            title="Sumar 30 días de suscripción"
                                          >
                                            +30 d
                                          </button>

                                          {/* Botón rápido +1 año */}
                                          <button
                                            type="button"
                                            disabled={isActionRunning}
                                            onClick={() => handleAdminActivate(r.id, 365)}
                                            className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
                                            title="Activar 1 año completo"
                                          >
                                            +1 año
                                          </button>

                                          {/* Botón Elegir como Administrador Vitalicio */}
                                          <button
                                            type="button"
                                            disabled={isActionRunning}
                                            onClick={() => handleAdminGrantLifetime(r.id, r.name)}
                                            className="px-2.5 py-1 text-[11px] font-bold text-purple-800 bg-purple-50 hover:bg-purple-100 border border-purple-300 rounded transition-colors whitespace-nowrap inline-flex items-center gap-1 disabled:opacity-50"
                                            title="Elegir este usuario como Administrador Vitalicio (acceso gratuito ilimitado)"
                                          >
                                            <Crown className="w-3 h-3 text-purple-600" />
                                            {isActionRunning ? '...' : 'Hacer Vitalicio'}
                                          </button>

                                          {/* Botón reiniciar prueba 48h */}
                                          <button
                                            type="button"
                                            disabled={isActionRunning}
                                            onClick={() => handleAdminResetTrial(r.id)}
                                            className="px-1.5 py-1 text-[11px] text-amber-700 hover:text-amber-900 underline disabled:opacity-50 whitespace-nowrap"
                                            title="Reiniciar a 48 horas de prueba gratis"
                                          >
                                            48h
                                          </button>
                                        </>
                                      )}

                                      {/* Botón Eliminar Usuario */}
                                      {!isCurrentAccount && (
                                        confirmDeleteUserUid === r.id ? (
                                          <div className="inline-flex items-center gap-1 bg-red-50 border border-red-300 rounded px-1.5 py-0.5">
                                            <button
                                              type="button"
                                              disabled={isActionRunning}
                                              onClick={() => handleAdminDelete(r.id, r.name)}
                                              className="px-2 py-0.5 text-[11px] font-bold text-white bg-red-600 hover:bg-red-700 rounded disabled:opacity-50 whitespace-nowrap"
                                            >
                                              {isActionRunning ? 'Eliminando...' : 'Confirmar'}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={isActionRunning}
                                              onClick={() => setConfirmDeleteUserUid(null)}
                                              className="px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200 rounded whitespace-nowrap"
                                            >
                                              Cancelar
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={isActionRunning}
                                            onClick={() => setConfirmDeleteUserUid(r.id)}
                                            className="px-2 py-1 text-[11px] font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded transition-colors whitespace-nowrap flex items-center gap-1 disabled:opacity-50"
                                            title="Eliminar esta cuenta permanentemente"
                                          >
                                            <Trash2 className="w-3 h-3 text-red-600" />
                                            Eliminar
                                          </button>
                                        )
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
                  <div className="text-slate-700">
                    Plan: <span className="font-semibold text-slate-900">{effectiveMembershipPlanName} ({formattedEffectiveMembership} / mes)</span>
                  </div>
                  {subscription?.status === 'trial' && (() => {
                    const trialEnd = subscription.trialEndsAtMs || 0;
                    const remDays = computeCalendarDaysRemaining(trialEnd);
                    const remHours = computeTrialHoursRemaining(trialEnd);
                    return (
                      <div className="text-amber-700 font-medium text-[11px]">
                        Prueba gratis de 2 días activa. Te quedan{' '}
                        <strong>
                          {remDays > 0
                            ? `${remDays} ${remDays === 1 ? 'día' : 'días'} (${remHours}h)`
                            : `${remHours} ${remHours === 1 ? 'hora' : 'horas'}`}
                        </strong>{' '}
                        de acceso.
                      </div>
                    );
                  })()}
                  {subscription?.status === 'active' && subscription.activeUntilMs > 0 && (
                    <div className="text-emerald-700 font-medium text-[11px]">
                      Vigente hasta:{' '}
                      {new Date(subscription.activeUntilMs).toLocaleDateString('es-CL', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          </div>

          <TwoFactorSettingsCard
            uid={uid}
            userEmail={userEmail}
            restaurantName={restaurant.name}
            twoFactor={twoFactor}
            securityEvents={securityEvents}
            onLockSession={onLockSession}
            onTwoFactorActivated={onTwoFactorActivated}
            onFeedback={(msg) => {
              setErrorMsg('');
              setFeedback(msg);
            }}
            onError={(msg) => {
              setFeedback('');
              setErrorMsg(msg);
            }}
          />
        </div>
      )}

      {/* Modal para Revisar Ficha y Detalles de Usuario Registrado */}
      {inspectingRestaurant && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            {/* Header del modal */}
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold">{inspectingRestaurant.name}</h3>
                  <p className="text-[10px] text-slate-400">Ficha y control de usuario registrado</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingRestaurant(null)}
                className="text-slate-400 hover:text-white text-lg font-bold p-1 rounded transition-colors"
              >
                ×
              </button>
            </div>

            {/* Contenido de la Ficha */}
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                  <span className="text-[10px] text-slate-500 font-medium block">Estado de Suscripción</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        inspectingRestaurant.subscriptionStatus === 'lifetime'
                          ? 'bg-purple-100 text-purple-700'
                          : inspectingRestaurant.subscriptionStatus === 'active'
                          ? 'bg-emerald-100 text-emerald-700'
                          : inspectingRestaurant.subscriptionStatus === 'trial'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {inspectingRestaurant.subscriptionStatus === 'lifetime'
                        ? 'Admin (Vitalicio)'
                        : inspectingRestaurant.subscriptionStatus === 'active'
                        ? 'Plan Pro Activo'
                        : inspectingRestaurant.subscriptionStatus === 'trial'
                        ? 'Prueba 48h'
                        : '⛔ Inactiva / Suspendida'}
                    </span>
                  </div>
                  {inspectingRestaurant.subscriptionStatus === 'active' && inspectingRestaurant.activeUntilMs > 0 && (
                    <span className="text-[10px] text-emerald-700 block">
                      Vence: {new Date(inspectingRestaurant.activeUntilMs).toLocaleDateString('es-CL')}
                    </span>
                  )}
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                  <span className="text-[10px] text-slate-500 font-medium block">Días Restantes de Servicio</span>
                  <div className="flex items-baseline gap-1 text-slate-900">
                    <Clock className="w-4 h-4 text-orange-600 self-center shrink-0" />
                    <span className="text-xl font-black">
                      {inspectingRestaurant.subscriptionStatus === 'lifetime'
                        ? '∞'
                        : inspectingRestaurant.daysRemaining}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {inspectingRestaurant.subscriptionStatus === 'lifetime' ? 'Ilimitado' : 'días'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 block truncate">
                    {inspectingRestaurant.subscriptionStatus === 'trial'
                      ? inspectingRestaurant.daysRemaining === 0
                        ? `Último día (${inspectingRestaurant.hoursRemainingInTrial}h de prueba restantes)`
                        : `(${inspectingRestaurant.hoursRemainingInTrial}h de prueba restantes)`
                      : inspectingRestaurant.subscriptionStatus === 'active' &&
                        inspectingRestaurant.daysRemaining === 0
                      ? `Vence hoy (${inspectingRestaurant.hoursRemainingInTrial}h restantes)`
                      : inspectingRestaurant.subscriptionStatus === 'expired'
                      ? 'Sin acceso activo (bloqueado)'
                      : 'Acceso habilitado'}
                  </span>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex justify-between items-center py-1 border-b border-slate-50">
                  <span className="text-slate-500 text-[11px]">Correo de registro:</span>
                  <span className="font-semibold text-slate-900 truncate max-w-[240px]">
                    {inspectingRestaurant.ownerEmail || 'Sin correo guardado'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-50">
                  <span className="text-slate-500 text-[11px]">Teléfono de contacto:</span>
                  <span className="font-semibold text-slate-900 font-mono">
                    {inspectingRestaurant.phone || 'No registrado'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-50">
                  <span className="text-slate-500 text-[11px]">Dirección del local:</span>
                  <span className="font-semibold text-slate-900 text-right max-w-[220px] truncate">
                    {inspectingRestaurant.address || 'No registrada'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-50">
                  <span className="text-slate-500 text-[11px]">Fecha y hora de registro:</span>
                  <span className="font-semibold text-slate-900">
                    {inspectingRestaurant.createdAtFormatted}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-50">
                  <span className="text-slate-500 text-[11px]">Folio actual de pedidos:</span>
                  <span className="font-bold text-slate-900 font-mono">
                    #{String(inspectingRestaurant.nextFolio).padStart(4, '0')} ({inspectingRestaurant.deliveryZonesCount} zona(s))
                  </span>
                </div>

                <div className="flex justify-between items-center py-1 border-b border-slate-50">
                  <span className="text-slate-500 text-[11px]">Identificador (UID):</span>
                  <span className="font-mono text-[10px] text-slate-600 truncate max-w-[180px]">
                    {inspectingRestaurant.id}
                  </span>
                </div>
              </div>

              {/* Editor Administrador de Datos de Registro (Correo y Teléfono) */}
              <form
                onSubmit={handleAdminSaveRegistration}
                className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Edit3 className="w-3.5 h-3.5 text-orange-600" />
                    Editar Datos de Registro
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    Solo administrador
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Correo electrónico
                    </label>
                    <input
                      type="email"
                      value={adminEditEmail}
                      onChange={(e) => setAdminEditEmail(e.target.value)}
                      maxLength={120}
                      placeholder="correo@usuario.com"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Teléfono de registro
                    </label>
                    <input
                      type="text"
                      value={adminEditPhone}
                      onChange={(e) => setAdminEditPhone(e.target.value)}
                      maxLength={30}
                      placeholder="+56 9 ..."
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingAdminReg}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingAdminReg ? 'Guardando datos...' : 'Guardar correo y teléfono'}
                </button>
              </form>

              {/* Botón directo a WhatsApp si tiene teléfono */}
              {inspectingRestaurant.phone && (
                <a
                  href={`https://wa.me/${inspectingRestaurant.phone.replace(/\D/g, '')}?text=Hola%20${encodeURIComponent(inspectingRestaurant.name)},%20te%20contacto%20desde%20ComandaYa.`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  Escribir a este usuario por WhatsApp ({inspectingRestaurant.phone})
                </a>
              )}

              {/* Control de Estado y Días de Acceso */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider block">
                    Control de Estado y Días de Acceso
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      inspectingRestaurant.subscriptionStatus === 'active' ||
                      inspectingRestaurant.subscriptionStatus === 'trial' ||
                      inspectingRestaurant.subscriptionStatus === 'lifetime'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {inspectingRestaurant.subscriptionStatus === 'active' ||
                    inspectingRestaurant.subscriptionStatus === 'trial' ||
                    inspectingRestaurant.subscriptionStatus === 'lifetime'
                      ? '● Cuenta Habilitada'
                      : '○ Cuenta Desactivada'}
                  </span>
                </div>

                {inspectingRestaurant.id === uid ? (
                  <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-xs text-purple-900 font-medium flex items-start gap-2">
                    <Crown className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                    <span>
                      Esta es la cuenta administradora principal ({PRIMARY_ADMIN_EMAIL}). Tiene acceso completo ilimitado (vitalicio) permanente.
                    </span>
                  </div>
                ) : (
                  <>
                    {/* Selector de Rol: Administrador Vitalicio */}
                    <div
                      className={`p-3 rounded-lg border space-y-2 ${
                        inspectingRestaurant.subscriptionStatus === 'lifetime'
                          ? 'bg-purple-50 border-purple-200'
                          : 'bg-white border-purple-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Crown className="w-4 h-4 text-purple-600 shrink-0" />
                          <span className="text-xs font-bold text-purple-950">
                            Administrador Vitalicio
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            inspectingRestaurant.subscriptionStatus === 'lifetime'
                              ? 'bg-purple-200 text-purple-900'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {inspectingRestaurant.subscriptionStatus === 'lifetime'
                            ? 'Activo (Ilimitado)'
                            : 'No asignado'}
                        </span>
                      </div>

                      {inspectingRestaurant.subscriptionStatus === 'lifetime' ? (
                        <>
                          <p className="text-[11px] text-purple-900 leading-relaxed">
                            Este usuario tiene rol de Administrador Vitalicio con acceso ilimitado sin cobro ni vencimiento.
                          </p>
                          <button
                            type="button"
                            disabled={adminActionUid === inspectingRestaurant.id}
                            onClick={() =>
                              handleAdminRevokeLifetime(
                                inspectingRestaurant.id,
                                inspectingRestaurant.name
                              )
                            }
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold text-red-700 bg-white hover:bg-red-50 border border-red-300 rounded-lg transition-colors disabled:opacity-50"
                          >
                            <ShieldOff className="w-4 h-4 text-red-600" />
                            {adminActionUid === inspectingRestaurant.id
                              ? 'Actualizando...'
                              : 'Quitar Administrador Vitalicio'}
                          </button>
                        </>
                      ) : (
                        <>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            Elige este usuario como Administrador Vitalicio para darle acceso gratuito ilimitado sin suscripción mensual.
                          </p>
                          <button
                            type="button"
                            disabled={adminActionUid === inspectingRestaurant.id}
                            onClick={() =>
                              handleAdminGrantLifetime(
                                inspectingRestaurant.id,
                                inspectingRestaurant.name
                              )
                            }
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 active:scale-[0.99] rounded-lg transition-all shadow-sm disabled:opacity-50"
                          >
                            <Crown className="w-4 h-4" />
                            {adminActionUid === inspectingRestaurant.id
                              ? 'Otorgando...'
                              : 'Elegir como Administrador Vitalicio'}
                          </button>
                        </>
                      )}
                    </div>

                    {inspectingRestaurant.subscriptionStatus !== 'lifetime' && (
                      <>
                        {/* BOTÓN PRINCIPAL ACTIVAR / DESACTIVAR */}
                        {inspectingRestaurant.subscriptionStatus === 'active' ||
                        inspectingRestaurant.subscriptionStatus === 'trial' ? (
                          <button
                            type="button"
                            disabled={adminActionUid === inspectingRestaurant.id}
                            onClick={() => handleAdminDeactivate(inspectingRestaurant.id)}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 active:scale-[0.99] rounded-xl transition-all shadow-sm disabled:opacity-50"
                          >
                            <Power className="w-4 h-4" />
                            {adminActionUid === inspectingRestaurant.id
                              ? 'Desactivando...'
                              : 'Desactivar Cuenta (Bloquear Acceso)'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={adminActionUid === inspectingRestaurant.id}
                            onClick={() => handleAdminActivate(inspectingRestaurant.id, 30)}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] rounded-xl transition-all shadow-sm disabled:opacity-50"
                          >
                            <Power className="w-4 h-4" />
                            {adminActionUid === inspectingRestaurant.id
                              ? 'Activando...'
                              : 'Activar Cuenta (+30 Días de Servicio)'}
                          </button>
                        )}

                        {/* Opción para Establecer Días que le van quedando */}
                        <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Establecer días que le van a quedar a este usuario:
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="number"
                              min="0"
                              max="3650"
                              value={customDaysInput}
                              onChange={(e) =>
                                setCustomDaysInput(Math.max(0, parseInt(e.target.value) || 0))
                              }
                              className="w-24 px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-bold text-slate-900 focus:outline-none focus:border-orange-500"
                            />
                            <button
                              type="button"
                              disabled={adminActionUid === inspectingRestaurant.id}
                              onClick={() =>
                                handleAdminSetDays(inspectingRestaurant.id, customDaysInput)
                              }
                              className="flex-1 px-3 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                            >
                              {adminActionUid === inspectingRestaurant.id
                                ? 'Guardando...'
                                : `Guardar ${customDaysInput} Días`}
                            </button>
                          </div>

                          {/* Botones de Días Rápidos */}
                          <div className="grid grid-cols-4 gap-1.5 pt-1">
                            <button
                              type="button"
                              disabled={adminActionUid === inspectingRestaurant.id}
                              onClick={() => handleAdminSetDays(inspectingRestaurant.id, 7)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 transition-colors"
                            >
                              7 días
                            </button>
                            <button
                              type="button"
                              disabled={adminActionUid === inspectingRestaurant.id}
                              onClick={() => handleAdminSetDays(inspectingRestaurant.id, 15)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 transition-colors"
                            >
                              15 días
                            </button>
                            <button
                              type="button"
                              disabled={adminActionUid === inspectingRestaurant.id}
                              onClick={() => handleAdminSetDays(inspectingRestaurant.id, 30)}
                              className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition-colors"
                            >
                              30 días
                            </button>
                            <button
                              type="button"
                              disabled={adminActionUid === inspectingRestaurant.id}
                              onClick={() => handleAdminSetDays(inspectingRestaurant.id, 365)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 transition-colors"
                            >
                              1 año
                            </button>
                          </div>
                        </div>

                        <div className="flex justify-between items-center pt-1 text-[11px]">
                          <span className="text-slate-500">¿Deseas reiniciar el período de prueba?</span>
                          <button
                            type="button"
                            disabled={adminActionUid === inspectingRestaurant.id}
                            onClick={() => handleAdminResetTrial(inspectingRestaurant.id)}
                            className="font-semibold text-amber-700 hover:underline"
                          >
                            Reiniciar a 48 horas de prueba
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}

                <div className="border-t border-slate-200 pt-3 flex flex-wrap justify-between items-center gap-2 text-[11px]">
                  <span className="text-red-700 font-medium">Zona de peligro:</span>
                  {inspectingRestaurant.id === uid ? (
                    <span className="text-slate-500 italic">No puedes eliminar tu propia cuenta activa</span>
                  ) : confirmDeleteUserUid === inspectingRestaurant.id ? (
                    <div className="flex items-center gap-2">
                      <span className="text-red-700 font-semibold">¿Borrar todo permanentemente?</span>
                      <button
                        type="button"
                        disabled={adminActionUid === inspectingRestaurant.id}
                        onClick={() => handleAdminDelete(inspectingRestaurant.id, inspectingRestaurant.name)}
                        className="px-3 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50"
                      >
                        {adminActionUid === inspectingRestaurant.id ? 'Eliminando...' : 'Sí, eliminar'}
                      </button>
                      <button
                        type="button"
                        disabled={adminActionUid === inspectingRestaurant.id}
                        onClick={() => setConfirmDeleteUserUid(null)}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 rounded-lg transition-colors"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={adminActionUid === inspectingRestaurant.id}
                      onClick={() => setConfirmDeleteUserUid(inspectingRestaurant.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-300 rounded-lg transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                      Eliminar cuenta permanentemente
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteUserUid(null);
                  setInspectingRestaurant(null);
                }}
                className="px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Cerrar Ficha
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
