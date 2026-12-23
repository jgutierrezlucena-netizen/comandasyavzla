import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { Bike, CheckCircle2, ChefHat, Eye, EyeOff, LockKeyhole, LogOut, MailCheck, ReceiptText } from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  loginWithEmail,
  logoutUser,
  OperationType,
  registerWithEmail,
  resendVerificationEmail,
  resetPassword,
  signInWithGoogle,
  translateAuthError,
} from './firebase';
import {
  CashSession,
  CLEAN_INITIAL_DELIVERY_ZONES,
  Customer,
  DeliveryOrder,
  Driver,
  GlobalMembershipConfig,
  MenuItem,
  PrinterConfig,
  RestaurantConfig,
  SecurityEvent,
  SubscriptionConfig,
  SUBSCRIPTION_PLAN,
  TwoFactorConfig,
  getCurrencyOption,
  setActiveCurrencyCode,
} from './types';
import {
  ShiftMetrics,
  getGlobalPlatformConfig,
  getOrInitSubscription,
  initializeRestaurantWorkspace,
  isPrimaryAdmin,
  logSecurityEvent,
  saveGlobalPlatformConfig,
  syncMissingRestaurantEmail,
  updateSubscriptionStatus,
} from './services/restaurantService';
import { evaluatePasswordStrength } from './utils/securityCrypto';
import {
  loadAutoPrintOnOrder,
  setPrintToneUserScope,
} from './utils/printToneSettings';
import { setQzTrayUserScope } from './utils/qzTrayPrinter';
import { getStorePromptFromUrl } from './utils/storeLink';
import {
  showOrderSystemNotification,
  triggerOrderBackgroundSync,
} from './utils/pwaSync';
import { PosView } from './components/PosView';
import { ComandasBoardView } from './components/ComandasBoardView';
import { ManageTab, MenuDriversView } from './components/MenuDriversView';
import { SalesSummaryView } from './components/SalesSummaryView';
import { ComandaModal } from './components/ComandaModal';
import { ArqueoPrintModal } from './components/ArqueoPrintModal';
import { TwoFactorGate } from './components/TwoFactorGate';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  SubscriptionPaywallModal,
  SubscriptionTrialBanner,
} from './components/SubscriptionPaywallModal';
import {
  checkForAppUpdate,
  CURRENT_APP_VERSION,
  UpdateInfo,
} from './services/updateChecker';
import { UpdateBanner } from './components/UpdateBanner';

type AppTab = 'pos' | 'comandas' | 'menu' | 'resumen';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [verifyTick, setVerifyTick] = useState(0);

  const [restaurantLoaded, setRestaurantLoaded] = useState(false);
  const [restaurant, setRestaurant] = useState<RestaurantConfig | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState('');
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [printers, setPrinters] = useState<PrinterConfig[]>([]);
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [cashSessions, setCashSessions] = useState<CashSession[]>([]);
  const [cashSessionsLoaded, setCashSessionsLoaded] = useState(false);

  const [twoFactorLoaded, setTwoFactorLoaded] = useState(false);
  const [twoFactor, setTwoFactor] = useState<TwoFactorConfig | null>(null);
  const [twoFactorVerified, setTwoFactorVerified] = useState(false);
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);

  // Setup inicial de restaurante (siempre empieza en cero para cada usuario nuevo)
  const [setupName, setSetupName] = useState('');
  const [setupPhone, setSetupPhone] = useState('');
  const [setupAddress, setSetupAddress] = useState('');
  const [settingUp, setSettingUp] = useState(false);
  const [setupError, setSetupError] = useState('');

  const getInitialTabFromUrl = (): AppTab => {
    try {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'pos' || tabParam === 'comandas' || tabParam === 'menu' || tabParam === 'resumen') {
        return tabParam;
      }
    } catch {
      // Ignorar
    }
    return 'pos';
  };
  const initialShortcutTabRef = React.useRef<AppTab>(getInitialTabFromUrl());

  const [activeTab, setActiveTab] = useState<AppTab>(initialShortcutTabRef.current);
  const [manageSubTab, setManageSubTab] = useState<ManageTab>('menu');
  const [manageSubTabTick, setManageSubTabTick] = useState(0);
  const [inspectingOrder, setInspectingOrder] = useState<DeliveryOrder | null>(null);
  const [autoPrintOrderId, setAutoPrintOrderId] = useState<string | null>(null);
  const [testPrinterId, setTestPrinterId] = useState<string | undefined>(undefined);
  const [inspectingArqueo, setInspectingArqueo] = useState<{
    session: CashSession;
    metrics: ShiftMetrics;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [sharedTargetNote, setSharedTargetNote] = useState('');
  const [subscription, setSubscription] = useState<SubscriptionConfig | null>(null);
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const [isDynamicAdmin, setIsDynamicAdmin] = useState(false);
  const [globalMembership, setGlobalMembership] = useState<GlobalMembershipConfig>({
    membershipPrice: SUBSCRIPTION_PLAN.priceUsd,
    membershipCurrency: SUBSCRIPTION_PLAN.currency,
    membershipPlanName: SUBSCRIPTION_PLAN.name,
    stripePaymentLink: '',
  });
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null);
  const prevOrdersLenRef = React.useRef<number | null>(null);
  const prevUidRef = React.useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void checkForAppUpdate().then((info) => {
      if (cancelled || !info) return;
      try {
        if (window.sessionStorage.getItem(`comandaya_update_dismissed_${info.version}`) === '1') {
          return;
        }
      } catch {
        // ignorar si sessionStorage no está disponible
      }
      setAvailableUpdate(info);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleDismissUpdate = () => {
    if (availableUpdate) {
      try {
        window.sessionStorage.setItem(
          `comandaya_update_dismissed_${availableUpdate.version}`,
          '1'
        );
      } catch {
        // ignorar si sessionStorage no está disponible
      }
    }
    setAvailableUpdate(null);
  };

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const sharedTitle = params.get('title')?.trim() || '';
      const sharedText = params.get('text')?.trim() || '';
      const sharedUrl = params.get('url')?.trim() || '';
      const rawProtocol = params.get('protocol')?.trim() || '';
      const cleanProtocol = rawProtocol
        .replace(/^web\+comandaya:\/?\/?/i, '')
        .replace(/^mailto:/i, '')
        .trim();
      const tabParam = params.get('tab');
      const combined = [sharedTitle, sharedText, sharedUrl, cleanProtocol]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 240);
      let urlChanged = false;
      if (combined) {
        setSharedTargetNote(combined);
        setToastMessage(
          rawProtocol
            ? 'Enlace de protocolo recibido en ComandaYa.'
            : 'Contenido compartido recibido en el punto de venta.'
        );
        params.delete('title');
        params.delete('text');
        params.delete('url');
        params.delete('protocol');
        urlChanged = true;
      }
      if (tabParam) {
        if (tabParam === 'pos' || tabParam === 'comandas' || tabParam === 'menu' || tabParam === 'resumen') {
          setActiveTab(tabParam);
        }
        params.delete('tab');
        urlChanged = true;
      }
      if (urlChanged) {
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignorar si no se pueden leer parámetros de URL
    }

    const win = window as unknown as {
      launchQueue?: {
        setConsumer: (
          cb: (launchParams: {
            targetURL?: string;
            files?: Array<{ getFile: () => Promise<File> }>;
          }) => void
        ) => void;
      };
    };

    if (win.launchQueue?.setConsumer) {
      win.launchQueue.setConsumer((launchParams) => {
        if (launchParams.targetURL) {
          try {
            const targetParams = new URL(launchParams.targetURL).searchParams;
            const tabParam = targetParams.get('tab');
            if (tabParam === 'pos' || tabParam === 'comandas' || tabParam === 'menu' || tabParam === 'resumen') {
              setActiveTab(tabParam);
            }
            const sharedTitle = targetParams.get('title')?.trim() || '';
            const sharedText = targetParams.get('text')?.trim() || '';
            const sharedUrl = targetParams.get('url')?.trim() || '';
            const rawProtocol = targetParams.get('protocol')?.trim() || '';
            const cleanProtocol = rawProtocol
              .replace(/^web\+comandaya:\/?\/?/i, '')
              .replace(/^mailto:/i, '')
              .trim();
            const combined = [sharedTitle, sharedText, sharedUrl, cleanProtocol]
              .filter(Boolean)
              .join(' · ')
              .slice(0, 240);
            if (combined) {
              setSharedTargetNote(combined);
              setToastMessage(
                rawProtocol
                  ? 'Enlace de protocolo recibido en ComandaYa.'
                  : 'Contenido compartido recibido en el punto de venta.'
              );
            }
          } catch {
            // Ignorar URL inválida
          }
        }

        const firstHandle = launchParams.files?.[0];
        if (!firstHandle) return;
        void firstHandle
          .getFile()
          .then(async (file) => {
            const snippet = (await file.text()).trim().slice(0, 180);
            if (snippet) {
              setSharedTargetNote(`${file.name}: ${snippet}`.slice(0, 240));
            }
            setToastMessage(`Archivo abierto en ComandaYa: ${file.name}`);
          })
          .catch(() => {});
      });
    }
  }, []);

  const playNotificationChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.5);
    } catch {
      // Ignorar si autoplay está bloqueado por el navegador
    }
  };

  useEffect(() => {
    if (prevOrdersLenRef.current === null) {
      prevOrdersLenRef.current = orders.length;
      return;
    }
    if (orders.length > prevOrdersLenRef.current) {
      playNotificationChime();
      void showOrderSystemNotification(
        restaurant?.name ? `${restaurant.name} · Nuevo pedido` : 'ComandaYa · Nuevo pedido',
        'Tienes un nuevo pedido listo para cocina o reparto.',
        '/?tab=comandas'
      );
      setToastMessage('¡Nuevo pedido recibido en cocina y reparto!');
      const t = setTimeout(() => setToastMessage(null), 5000);
      prevOrdersLenRef.current = orders.length;
      return () => clearTimeout(t);
    }
    prevOrdersLenRef.current = orders.length;
  }, [orders.length, restaurant?.name]);

  useEffect(() => {
    const handleOnline = () => {
      void triggerOrderBackgroundSync('comandaya-sync-orders');
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const openManageSubTab = (subTab: ManageTab) => {
    setInspectingOrder(null);
    setTestPrinterId(undefined);
    setInspectingArqueo(null);
    setManageSubTab(subTab);
    setManageSubTabTick((t) => t + 1);
    setActiveTab('menu');
  };

  const handleWorkspaceResetComplete = () => {
    setInspectingOrder(null);
    setTestPrinterId(undefined);
    setInspectingArqueo(null);
    setActiveTab('pos');
    setManageSubTab('menu');
    setMenuItems([]);
    setDrivers([]);
    setCustomers([]);
    setPrinters([]);
    setOrders([]);
    setCashSessions([]);
    setLogoUrl('');
    setSetupName('');
    setSetupPhone('');
    setSetupAddress('');
    setSetupError('');
  };

  const [storePrompt, setStorePrompt] = useState(() => getStorePromptFromUrl());

  useEffect(() => {
    const syncPrompt = () => setStorePrompt(getStorePromptFromUrl());
    window.addEventListener('hashchange', syncPrompt);
    return () => window.removeEventListener('hashchange', syncPrompt);
  }, []);

  useEffect(() => {
    if (restaurant?.name) {
      document.title = `${restaurant.name} · ComandaYa`;
    } else if (storePrompt.localName) {
      document.title = `${storePrompt.localName} · Favor de ingresar`;
    } else {
      document.title = 'ComandaYa · Ventas a Domicilio, Retiro y Comandas';
    }
  }, [restaurant?.name, storePrompt.localName]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      const nextUid = nextUser?.uid || null;
      const prevUid = prevUidRef.current;

      if (nextUid !== prevUid) {
        prevUidRef.current = nextUid;
        setPrintToneUserScope(nextUid);
        setQzTrayUserScope(nextUid);
        setRestaurant(null);
        setLogoUrl('');
        setRestaurantLoaded(false);
        setMenuItems([]);
        setDrivers([]);
        setCustomers([]);
        setPrinters([]);
        setOrders([]);
        setCashSessions([]);
        setCashSessionsLoaded(false);
        setTwoFactor(null);
        setTwoFactorLoaded(false);
        setTwoFactorVerified(false);
        setSecurityEvents([]);
        setSubscription(null);
        setSubscriptionModalOpen(false);
        setIsDynamicAdmin(false);
        setActiveCurrencyCode('CLP');
        setInspectingOrder(null);
        setTestPrinterId(undefined);
        setInspectingArqueo(null);
        setToastMessage(null);
        setActiveTab(prevUid ? 'pos' : initialShortcutTabRef.current);
        setManageSubTab('menu');
        setSetupName('');
        setSetupPhone('');
        setSetupAddress('');
        setSetupError('');
        prevOrdersLenRef.current = null;

        if (!nextUser || (prevUid && nextUid && prevUid !== nextUid)) {
          setEmailInput('');
          setPasswordInput('');
          setShowPassword(false);
          setAuthError('');
          setAuthNotice('');
        }
      }

      setUser(nextUser);
      setAuthReady(true);
      setLoadError(null);
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid || null;
  const isPrimaryAdminUser = isPrimaryAdmin(user?.email);
  const isEmailVerified = Boolean(user?.emailVerified) || isPrimaryAdminUser;
  const hasRestaurant = Boolean(restaurant);
  const hasLifetimeAdminAccess =
    isPrimaryAdminUser || isDynamicAdmin || subscription?.status === 'lifetime';

  // Escucha del documento raíz del restaurante
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified) return;
    setLoadError(null);
    let cancelled = false;
    const restPath = `restaurants/${uid}`;
    const restDocRef = doc(db, 'restaurants', uid);

    const applyRestaurantSnapshot = (
      id: string,
      data: Record<string, unknown>
    ) => {
      const resolvedCurrency =
        typeof data.currencyCode === 'string' && data.currencyCode
          ? getCurrencyOption(data.currencyCode).code
          : 'CLP';
      setActiveCurrencyCode(resolvedCurrency);
      setRestaurant({
        id,
        ownerId: String(data.ownerId || id),
        ownerEmail: typeof data.ownerEmail === 'string' ? data.ownerEmail : '',
        name: String(data.name || 'Mi Restaurante'),
        phone: String(data.phone || ''),
        address: String(data.address || ''),
        nextFolio: Number(data.nextFolio) || 1,
        deliveryZones:
          Array.isArray(data.deliveryZones) && data.deliveryZones.length > 0
            ? (data.deliveryZones as RestaurantConfig['deliveryZones'])
            : CLEAN_INITIAL_DELIVERY_ZONES,
        customCategories:
          Array.isArray(data.customCategories) && data.customCategories.length > 0
            ? (data.customCategories as string[])
            : undefined,
        currencyCode: resolvedCurrency,
        createdAt: data.createdAt as RestaurantConfig['createdAt'],
        updatedAt: data.updatedAt as RestaurantConfig['updatedAt'],
      });
    };

    const unsubscribe = onSnapshot(
      restDocRef,
      { includeMetadataChanges: true },
      async (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          applyRestaurantSnapshot(snap.id, snap.data() as Record<string, unknown>);
          setLoadError(null);
          setRestaurantLoaded(true);
          return;
        }

        if (snap.metadata.fromCache) {
          try {
            const serverSnap = await getDocFromServer(restDocRef);
            if (cancelled) return;
            if (serverSnap.exists()) {
              applyRestaurantSnapshot(
                serverSnap.id,
                serverSnap.data() as Record<string, unknown>
              );
            } else {
              setRestaurant(null);
            }
            setLoadError(null);
            setRestaurantLoaded(true);
          } catch (error) {
            if (cancelled) return;
            setLoadError(
              error instanceof Error
                ? 'No se pudo sincronizar tu cuenta con el servidor. Verifica tu conexión e intenta de nuevo.'
                : 'No se pudo conectar con la base de datos de tu restaurante.'
            );
            setRestaurantLoaded(true);
          }
          return;
        }

        setRestaurant(null);
        setLoadError(null);
        setRestaurantLoaded(true);
      },
      (error) => {
        if (cancelled) return;
        try {
          handleFirestoreError(error, OperationType.GET, restPath);
        } catch {
          // Capturado para mostrar recuperación en interfaz en lugar de congelar la pantalla
        }
        setLoadError(
          error instanceof Error
            ? error.message
            : 'No se pudo conectar con la base de datos de tu restaurante.'
        );
        setRestaurantLoaded(true);
      }
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authReady, uid, isEmailVerified, verifyTick]);

  // Sincronizar moneda activa cuando cambie en el restaurante
  useEffect(() => {
    setActiveCurrencyCode(restaurant?.currencyCode || 'CLP');
  }, [restaurant?.currencyCode]);

  // Sincronizar correo de registro si el restaurante antiguo no lo tenía guardado
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !restaurant || !user?.email) return;
    if (!restaurant.ownerEmail) {
      void syncMissingRestaurantEmail(uid, user.email);
    }
  }, [authReady, uid, isEmailVerified, restaurant?.id, restaurant?.ownerEmail, user?.email]);

  // Escucha de configuración global de membresía (monto, moneda, enlace de pago)
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified) return;
    const globalRef = doc(db, 'platformConfig', 'global');
    const unsubscribe = onSnapshot(
      globalRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setGlobalMembership({
            membershipPrice:
              typeof data.membershipPrice === 'number' && Number.isFinite(data.membershipPrice)
                ? data.membershipPrice
                : SUBSCRIPTION_PLAN.priceUsd,
            membershipCurrency:
              typeof data.membershipCurrency === 'string' && data.membershipCurrency
                ? getCurrencyOption(data.membershipCurrency).code
                : SUBSCRIPTION_PLAN.currency,
            membershipPlanName:
              typeof data.membershipPlanName === 'string' && data.membershipPlanName.trim()
                ? data.membershipPlanName.trim()
                : SUBSCRIPTION_PLAN.name,
            stripePaymentLink:
              typeof data.stripePaymentLink === 'string' ? data.stripePaymentLink : '',
          });
        }
      },
      () => {
        // Ignorar si aún no existe configuración global
      }
    );
    return unsubscribe;
  }, [authReady, uid, isEmailVerified]);

  // Escucha de asignación dinámica como Administrador Vitalicio (/admins/{uid})
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified) {
      setIsDynamicAdmin(false);
      return;
    }
    const adminDocRef = doc(db, 'admins', uid);
    const unsubscribe = onSnapshot(
      adminDocRef,
      (snap) => {
        setIsDynamicAdmin(snap.exists() && snap.data()?.active !== false);
      },
      () => {
        setIsDynamicAdmin(false);
      }
    );
    return unsubscribe;
  }, [authReady, uid, isEmailVerified]);

  // Escucha del estado de suscripción y prueba de 2 días
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !restaurantLoaded) return;
    const subDocRef = doc(db, 'restaurants', uid, 'subscription', 'status');
    const unsubscribe = onSnapshot(
      subDocRef,
      (snap) => {
        const hasLifetimeGrant = isPrimaryAdmin(user?.email) || isDynamicAdmin;
        if (snap.exists()) {
          const data = snap.data();
          const now = Date.now();
          const restaurantCreatedMs = restaurant?.createdAt?.toMillis?.();
          const trialStartsAtMs =
            typeof data.trialStartsAtMs === 'number' &&
            Number.isFinite(data.trialStartsAtMs) &&
            data.trialStartsAtMs > 0
              ? data.trialStartsAtMs
              : restaurantCreatedMs || now;
          const trialEndsAtMs =
            typeof data.trialEndsAtMs === 'number' && Number.isFinite(data.trialEndsAtMs)
              ? data.trialEndsAtMs
              : trialStartsAtMs + SUBSCRIPTION_PLAN.trialDays * 24 * 60 * 60 * 1000;
          const activeUntilMs = Number(data.activeUntilMs) || 0;
          let status: SubscriptionConfig['status'] = data.status || 'trial';
          const originalStatus = status;

          if (hasLifetimeGrant) {
            status = 'lifetime';
            if (data.status !== 'lifetime') {
              void setDoc(
                subDocRef,
                {
                  ownerId: uid,
                  status: 'lifetime',
                  planName: 'Plan Pro Vitalicio (Administrador)',
                  priceUsd: 0,
                  updatedAt: serverTimestamp(),
                },
                { merge: true }
              ).catch(() => {});
            }
          } else if (status === 'active') {
            if (activeUntilMs > 0 && now > activeUntilMs) {
              status = 'expired';
            }
          } else if (status === 'trial') {
            if (now > trialEndsAtMs) {
              status = 'expired';
            }
          }

          if (!hasLifetimeGrant && status === 'expired' && originalStatus !== 'expired') {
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

          setSubscription({
            ownerId: uid,
            status,
            planName: data.planName || SUBSCRIPTION_PLAN.name,
            priceUsd: SUBSCRIPTION_PLAN.priceUsd,
            trialStartsAtMs,
            trialEndsAtMs,
            activeUntilMs,
            stripePaymentLink: data.stripePaymentLink || '',
            lastPaymentDate: data.lastPaymentDate || '',
          });
        } else {
          void getOrInitSubscription(
            uid,
            user?.email || '',
            restaurant?.createdAt?.toMillis?.(),
            isDynamicAdmin
          ).then((s) => setSubscription(s)).catch(() => {});
        }
      },
      () => {
        void getOrInitSubscription(
          uid,
          user?.email || '',
          restaurant?.createdAt?.toMillis?.(),
          isDynamicAdmin
        ).then((s) => setSubscription(s)).catch(() => {});
      }
    );
    return unsubscribe;
  }, [authReady, uid, isEmailVerified, restaurantLoaded, user?.email, isDynamicAdmin, restaurant?.createdAt]);

  // Verificación periódica cada minuto para expirar prueba/suscripción si la pestaña queda abierta
  useEffect(() => {
    if (!uid || !subscription || hasLifetimeAdminAccess) return;
    if (subscription.status !== 'trial' && subscription.status !== 'active') return;
    const deadlineMs =
      subscription.status === 'trial' ? subscription.trialEndsAtMs : subscription.activeUntilMs;
    if (!deadlineMs || deadlineMs <= 0) return;

    const checkExpiration = () => {
      if (Date.now() > deadlineMs) {
        setSubscription((prev) =>
          prev && prev.status !== 'expired' ? { ...prev, status: 'expired' } : prev
        );
        void setDoc(
          doc(db, 'restaurants', uid, 'subscription', 'status'),
          {
            ownerId: uid,
            status: 'expired',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(() => {});
      }
    };

    checkExpiration();
    const timer = window.setInterval(checkExpiration, 60_000);
    return () => window.clearInterval(timer);
  }, [uid, subscription?.status, subscription?.trialEndsAtMs, subscription?.activeUntilMs, hasLifetimeAdminAccess]);

  // Escucha de configuración 2FA solo cuando el documento del restaurante existe
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !restaurantLoaded) return;
    if (!hasRestaurant) {
      setTwoFactor(null);
      setTwoFactorVerified(false);
      setTwoFactorLoaded(true);
      return;
    }

    const secPath = `restaurants/${uid}/security/twoFactor`;
    const unsubscribe = onSnapshot(
      doc(db, 'restaurants', uid, 'security', 'twoFactor'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Omit<TwoFactorConfig, 'id'>;
          setTwoFactor({ id: snap.id, ...data });
          if (!data.enabled) {
            setTwoFactorVerified(false);
          }
        } else {
          setTwoFactor(null);
          setTwoFactorVerified(false);
        }
        setTwoFactorLoaded(true);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, secPath);
        } catch {
          // Capturado para no bloquear el inicio del restaurante
        }
        setTwoFactor(null);
        setTwoFactorVerified(false);
        setTwoFactorLoaded(true);
      }
    );
    return unsubscribe;
  }, [authReady, uid, isEmailVerified, restaurantLoaded, hasRestaurant, verifyTick]);

  const isTwoFactorCleared = twoFactorLoaded && (!twoFactor?.enabled || twoFactorVerified);

  // Bloqueo automático por inactividad cuando 2FA está activo
  useEffect(() => {
    if (!uid || !twoFactor?.enabled || !twoFactorVerified || twoFactor.autoLockMinutes <= 0) {
      return;
    }
    const timeoutMs = twoFactor.autoLockMinutes * 60 * 1000;
    let timerId = 0;

    const resetTimer = () => {
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        setTwoFactorVerified(false);
        setInspectingOrder(null);
        setInspectingArqueo(null);
        void logSecurityEvent(
          uid,
          'session_locked',
          `Bloqueo automático tras ${twoFactor.autoLockMinutes} min sin actividad`
        ).catch(() => {});
      }, timeoutMs);
    };

    resetTimer();
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (timerId) window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [uid, twoFactor?.enabled, twoFactor?.autoLockMinutes, twoFactorVerified]);

  // Escucha de menú, repartidores, comandas e historial solo tras aprobar el segundo paso
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !hasRestaurant || !isTwoFactorCleared) {
      return;
    }

    const menuPath = `restaurants/${uid}/menuItems`;
    const unsubMenu = onSnapshot(
      query(collection(db, 'restaurants', uid, 'menuItems'), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MenuItem, 'id'>),
        }));
        list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setMenuItems(list);
      },
      (error) => {
        console.error('Error escuchando menú:', error);
      }
    );

    const driversPath = `restaurants/${uid}/drivers`;
    const unsubDrivers = onSnapshot(
      query(collection(db, 'restaurants', uid, 'drivers'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Driver, 'id'>),
        }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
        setDrivers(list);
      },
      (error) => {
        console.error('Error escuchando repartidores:', error);
      }
    );

    const customersPath = `restaurants/${uid}/customers`;
    const unsubCustomers = onSnapshot(
      query(collection(db, 'restaurants', uid, 'customers'), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Customer, 'id'>),
        }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
        setCustomers(list);
      },
      (error) => {
        console.error('Error escuchando clientes:', error);
      }
    );

    const ordersPath = `restaurants/${uid}/orders`;
    const unsubOrders = onSnapshot(
      query(
        collection(db, 'restaurants', uid, 'orders'),
        orderBy('createdAt', 'desc'),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DeliveryOrder, 'id'>),
        }));
        setOrders(list);
      },
      (error) => {
        console.error('Error escuchando pedidos:', error);
      }
    );

    const brandingPath = `restaurants/${uid}/branding/logo`;
    const unsubBranding = onSnapshot(
      doc(db, 'restaurants', uid, 'branding', 'logo'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { logoUrl?: string };
          setLogoUrl(data.logoUrl || '');
        } else {
          setLogoUrl('');
        }
      },
      (error) => {
        console.error('Error escuchando logo:', error);
      }
    );

    const printersPath = `restaurants/${uid}/printers`;
    const unsubPrinters = onSnapshot(
      query(collection(db, 'restaurants', uid, 'printers'), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PrinterConfig, 'id'>),
        }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
        setPrinters(list);
      },
      (error) => {
        console.error('Error escuchando impresoras:', error);
      }
    );

    const cashSessionsPath = `restaurants/${uid}/cashSessions`;
    const unsubCashSessions = onSnapshot(
      query(
        collection(db, 'restaurants', uid, 'cashSessions'),
        orderBy('createdAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CashSession, 'id'>),
        }));
        setCashSessions(list);
        setCashSessionsLoaded(true);
      },
      (error) => {
        console.error('Error escuchando caja:', error);
        setCashSessionsLoaded(true);
      }
    );

    const secEventsPath = `restaurants/${uid}/securityEvents`;
    const unsubSecEvents = onSnapshot(
      query(
        collection(db, 'restaurants', uid, 'securityEvents'),
        orderBy('createdAt', 'desc'),
        limit(20)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SecurityEvent, 'id'>),
        }));
        setSecurityEvents(list);
      },
      (error) => {
        console.error('Error escuchando eventos de seguridad:', error);
      }
    );

    void menuPath;
    void driversPath;
    void customersPath;
    void ordersPath;
    void brandingPath;
    void printersPath;
    void cashSessionsPath;
    void secEventsPath;

    return () => {
      unsubMenu();
      unsubDrivers();
      unsubCustomers();
      unsubOrders();
      unsubBranding();
      unsubPrinters();
      unsubCashSessions();
      unsubSecEvents();
    };
  }, [authReady, uid, isEmailVerified, hasRestaurant, isTwoFactorCleared]);

  const openCashSession = useMemo(() => {
    if (!cashSessionsLoaded) return undefined;
    return cashSessions.find((s) => s.status === 'open') || null;
  }, [cashSessions, cashSessionsLoaded]);

  const activeComandasCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'preparing' ||
          o.status === 'ready' ||
          o.status === 'out_for_delivery'
      ).length,
    [orders]
  );

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError('');
    setAuthNotice('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(translateAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');

    if (!emailInput.trim() || !passwordInput) {
      setAuthError('Ingresa tu correo electrónico y contraseña.');
      return;
    }
    if (authMode === 'register' && !evaluatePasswordStrength(passwordInput).meetsPolicy) {
      setAuthError(
        'Por seguridad, tu contraseña debe tener al menos 8 caracteres e incluir letras y números.'
      );
      return;
    }

    setAuthLoading(true);
    try {
      if (authMode === 'login') {
        await loginWithEmail(emailInput, passwordInput);
      } else {
        await registerWithEmail(emailInput, passwordInput);
        setAuthNotice('Cuenta creada. Te enviamos un enlace de verificación a tu correo.');
      }
    } catch (err) {
      setAuthError(translateAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setAuthError('');
    setAuthNotice('');
    if (!emailInput.trim()) {
      setAuthError('Escribe primero tu correo en el campo de usuario para enviarte el enlace de recuperación.');
      return;
    }
    setAuthLoading(true);
    try {
      await resetPassword(emailInput);
      setAuthNotice('Enviamos un correo para restablecer tu contraseña.');
    } catch (err) {
      setAuthError(translateAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    setAuthLoading(true);
    setAuthError('');
    setAuthNotice('');
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setUser(auth.currentUser);
      setVerifyTick((v) => v + 1);
      if (!auth.currentUser.emailVerified) {
        setAuthError('Tu correo aún no aparece como verificado. Abre el enlace que enviamos a tu bandeja.');
      }
    } catch (err) {
      setAuthError(translateAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setAuthLoading(true);
    setAuthError('');
    setAuthNotice('');
    try {
      await resendVerificationEmail();
      setAuthNotice('Reenviamos el correo de verificación. Revisa también tu carpeta de spam.');
    } catch (err) {
      setAuthError(translateAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    setSetupError('');
    if (!setupName.trim()) {
      setSetupError('Ingresa el nombre de tu restaurante.');
      return;
    }
    setSettingUp(true);
    try {
      await initializeRestaurantWorkspace(uid, {
        ownerEmail: user?.email || '',
        name: setupName,
        phone: setupPhone,
        address: setupAddress,
        deliveryZones: CLEAN_INITIAL_DELIVERY_ZONES,
        includeSeedCatalog: false,
      });
    } catch (err) {
      setSetupError(
        err instanceof Error ? err.message : 'No se pudo crear el restaurante.'
      );
    } finally {
      setSettingUp(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6 pt-[env(safe-area-inset-top,0px)] pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        <div className="text-sm font-medium text-slate-600">
          Cargando punto de venta...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 flex flex-col pt-[env(safe-area-inset-top,0px)] pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        <div
          aria-hidden="true"
          className="no-print fixed top-0 left-0 right-0 h-[env(safe-area-inset-top,0px)] bg-white z-40 pointer-events-none"
        />
        <header className="relative md:sticky md:top-0 z-30 w-full max-w-full bg-white border-b border-slate-200 px-3 sm:px-6 py-3 sm:py-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-6">
          <div className="min-w-0 inline-flex items-center gap-1.5 sm:gap-2">
            <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              {authMode === 'login' && storePrompt.localName ? storePrompt.localName : 'ComandaYa'}
            </span>
            <span className="font-mono text-[10px] sm:text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded tabular-nums shrink-0">
              v{CURRENT_APP_VERSION}
            </span>
          </div>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0">Solo Domicilio</span>
            <span className="whitespace-nowrap shrink-0">Comandas Cocina</span>
            <span className="whitespace-nowrap shrink-0">Repartidores</span>
            <span className="whitespace-nowrap shrink-0">Corte Diario</span>
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={authLoading}
              className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {authLoading ? 'Conectando...' : 'Entrar con Google'}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full min-w-0 mx-auto px-3 sm:px-6 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-10 items-center">
          <div className="lg:col-span-6 min-w-0 space-y-6">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
              Ventas a domicilio y comandas rápidas para tu restaurante
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Diseñado exclusivamente para entregas a domicilio y plataformas delivery. Toma pedidos en segundos, calcula cambio exacto, imprime comandas para cocina y asigna repartidores sin complicaciones.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ReceiptText className="w-4 h-4 text-orange-600" />
                  Comandas en 1 clic
                </div>
                <p className="text-xs text-slate-600">
                  Folio automático, ticket de cocina sin precios y ticket de reparto con dirección y cambio.
                </p>
              </div>
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Bike className="w-4 h-4 text-orange-600" />
                  Solo entregas y delivery
                </div>
                <p className="text-xs text-slate-600">
                  Tarifas por zona, retiro en local y delivery en un mismo lugar.
                </p>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <img
                src="/src/assets/images/dish_tacos_pastor_1796807905227.jpg"
                alt="Platillos listos para pedido a domicilio"
                referrerPolicy="no-referrer"
                className="w-full h-44 object-cover"
              />
              <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-600">
                  En Cocina · Listo para Envío · En Camino · Entregado
                </span>
                <span className="font-mono text-xs font-bold text-orange-600 tabular-nums shrink-0">
                  #0001
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0">
            <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 max-w-md mx-auto space-y-5">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                    setAuthNotice('');
                  }}
                  className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    authMode === 'login'
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError('');
                    setAuthNotice('');
                  }}
                  className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    authMode === 'register'
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              <div>
                {authMode === 'login' && storePrompt.localName && (
                  <div className="text-xs font-semibold text-orange-600 mb-1">
                    {storePrompt.localName}
                  </div>
                )}
                <h2 className="text-lg font-bold text-slate-900">
                  {authMode === 'login'
                    ? storePrompt.hasAccessPrompt
                      ? storePrompt.localName
                        ? `${storePrompt.localName} — Favor de ingresar`
                        : 'Favor de ingresar al sistema'
                      : 'Ingresa con tu usuario y contraseña'
                    : 'Registra tu cuenta de restaurante'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {authMode === 'register'
                    ? 'Cada registro es independiente y comienza completamente desde cero, sin compartir datos con otros usuarios.'
                    : 'Usa tu correo electrónico como usuario para acceder desde cualquier dispositivo.'}
                </p>
              </div>

              <form onSubmit={handleEmailAuthSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Usuario (Correo electrónico)
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="caja@mirestaurante.com"
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Contraseña
                    </label>
                    {authMode === 'login' && (
                      <button
                        type="button"
                        onClick={handleResetPassword}
                        className="text-[11px] font-medium text-orange-600 hover:text-orange-700"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={
                        authMode === 'login' ? 'current-password' : 'new-password'
                      }
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder={
                        authMode === 'login'
                          ? 'Ingresa tu contraseña'
                          : 'Mín. 8 caracteres, letras y números'
                      }
                      className="w-full pl-3 pr-10 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {authMode === 'register' && passwordInput.length > 0 && (() => {
                    const strength = evaluatePasswordStrength(passwordInput);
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

                {authError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    {authError}
                  </div>
                )}

                {authNotice && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                    {authNotice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  {authLoading
                    ? 'Procesando...'
                    : authMode === 'login'
                    ? 'Iniciar sesión'
                    : 'Crear cuenta'}
                </button>
              </form>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-slate-500">o entra rápido con</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={authLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                Continuar con Google
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!user.emailVerified) {
    return (
      <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 flex flex-col pt-[env(safe-area-inset-top,0px)] pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        <div
          aria-hidden="true"
          className="no-print fixed top-0 left-0 right-0 h-[env(safe-area-inset-top,0px)] bg-white z-40 pointer-events-none"
        />
        <header className="relative md:sticky md:top-0 z-30 w-full max-w-full bg-white border-b border-slate-200 px-3 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2 sm:gap-8">
          <span className="min-w-0 truncate text-base sm:text-lg font-bold tracking-tight text-slate-900">
            ComandaYa
          </span>
          <div className="hidden md:flex items-center gap-6 text-sm text-slate-500">
            <span className="whitespace-nowrap shrink-0">Verificación de correo</span>
          </div>
          <button
            type="button"
            onClick={() => logoutUser()}
            className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Cerrar sesión
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3 text-orange-600">
              <MailCheck className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-bold text-slate-900">
                Verifica tu correo electrónico
              </h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Enviamos un enlace de confirmación a{' '}
              <span className="font-semibold text-slate-900">{user.email}</span>. Haz clic en ese enlace para activar tu cuenta y proteger los pedidos y comandas de tu restaurante.
            </p>

            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {authError}
              </div>
            )}

            {authNotice && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                {authNotice}
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleCheckVerification}
                disabled={authLoading}
                className="w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                {authLoading ? 'Comprobando...' : 'Ya verifiqué mi correo, entrar'}
              </button>
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={authLoading}
                className="w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                Reenviar correo de verificación
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6 pt-[env(safe-area-inset-top,0px)] pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h1 className="text-lg font-bold text-slate-900">
            No se pudo abrir tu restaurante
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed break-words">
            {loadError}
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                setRestaurantLoaded(false);
                setTwoFactorLoaded(false);
                setVerifyTick((v) => v + 1);
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => logoutUser()}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!restaurantLoaded || !twoFactorLoaded) {
    return (
      <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-6 pt-[env(safe-area-inset-top,0px)] pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        <div className="text-sm font-medium text-slate-600">
          Cargando datos de tu restaurante...
        </div>
      </div>
    );
  }

  if (twoFactor?.enabled && !twoFactorVerified) {
    return (
      <TwoFactorGate
        key={user.uid}
        uid={user.uid}
        userEmail={user.email || ''}
        restaurantName={restaurant?.name || ''}
        twoFactor={twoFactor}
        onVerified={() => setTwoFactorVerified(true)}
        onLogout={() => logoutUser()}
      />
    );
  }

  if (!restaurant) {
    return (
      <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 flex flex-col pt-[env(safe-area-inset-top,0px)] pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        <div
          aria-hidden="true"
          className="no-print fixed top-0 left-0 right-0 h-[env(safe-area-inset-top,0px)] bg-white z-40 pointer-events-none"
        />
        <header className="relative md:sticky md:top-0 z-30 w-full max-w-full bg-white border-b border-slate-200 px-3 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2 sm:gap-8">
          <span className="min-w-0 truncate text-base sm:text-lg font-bold tracking-tight text-slate-900">
            ComandaYa
          </span>
          <div className="hidden md:flex items-center gap-6 text-sm text-slate-500">
            <span className="whitespace-nowrap shrink-0">Configuración inicial</span>
          </div>
          <button
            type="button"
            onClick={() => logoutUser()}
            className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Cerrar sesión
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-3 sm:p-6">
          <form
            onSubmit={handleSetupSubmit}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-orange-600 text-xs font-semibold">
                <ChefHat className="w-4 h-4" />
                Paso único
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                Configura tu restaurante delivery
              </h1>
              <p className="text-xs text-slate-500">
                Estos datos aparecerán en la cabecera de tus comandas de cocina y tickets de reparto.
              </p>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre del restaurante *
                </label>
                <input
                  type="text"
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  placeholder="Ej. Taquería El Sol"
                  maxLength={80}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Teléfono / WhatsApp de pedidos
                </label>
                <input
                  type="text"
                  value={setupPhone}
                  onChange={(e) => setSetupPhone(e.target.value)}
                  placeholder="Ej. +56 9 1234 5678"
                  maxLength={30}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Dirección de la cocina
                </label>
                <input
                  type="text"
                  value={setupAddress}
                  onChange={(e) => setSetupAddress(e.target.value)}
                  placeholder="Ej. Av. Principal 120, Centro"
                  maxLength={160}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                Tu espacio de trabajo es 100% independiente y empezará completamente desde cero (sin productos, clientes, repartidores ni ventas de ejemplo, con folio inicial <span className="font-mono font-semibold">#0001</span>).
              </div>
            </div>

            {setupError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {setupError}
              </div>
            )}

            <button
              type="submit"
              disabled={settingUp}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              {settingUp ? 'Preparando cocina...' : 'Abrir Punto de Venta'}
            </button>
          </form>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 flex flex-col pt-[env(safe-area-inset-top,0px)] pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
      <div
        aria-hidden="true"
        className="no-print fixed top-0 left-0 right-0 h-[env(safe-area-inset-top,0px)] bg-white z-40 pointer-events-none"
      />
      {availableUpdate && (
        <UpdateBanner update={availableUpdate} onDismiss={handleDismissUpdate} />
      )}
      {subscription && subscription.status === 'trial' && !hasLifetimeAdminAccess && (
        <SubscriptionTrialBanner
          subscription={subscription}
          globalMembership={globalMembership}
          onSubscribe={() => setSubscriptionModalOpen(true)}
        />
      )}
      <header className="no-print relative md:sticky md:top-0 z-30 w-full max-w-full bg-white border-b border-slate-200 px-3 sm:px-6 min-h-14 sm:h-16 py-2 sm:py-0 flex items-center justify-between gap-2 sm:gap-5">
        <button
          type="button"
          onClick={() => setActiveTab('pos')}
          className="min-w-0 flex-1 md:flex-initial inline-flex items-center gap-1.5 sm:gap-2.5 text-base sm:text-lg font-bold tracking-tight text-slate-900 text-left"
        >
          {logoUrl && (
            <img
              src={logoUrl}
              alt={`Logo de ${restaurant.name}`}
              referrerPolicy="no-referrer"
              className="h-7 sm:h-8 w-auto max-w-[68px] sm:max-w-[96px] object-contain rounded shrink-0"
            />
          )}
          <span className="truncate">{restaurant.name}</span>
          <span
            title={`Versión de la aplicación: v${CURRENT_APP_VERSION}`}
            className="font-mono text-[10px] sm:text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded tabular-nums shrink-0"
          >
            v{CURRENT_APP_VERSION}
          </span>
        </button>

        <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('pos')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'pos'
                ? 'border-orange-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Nueva Venta
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('comandas')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'comandas'
                ? 'border-orange-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Comandas ({activeComandasCount})
          </button>
          <button
            type="button"
            onClick={() => openManageSubTab('menu')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'menu' && manageSubTab !== 'printers' && manageSubTab !== 'account'
                ? 'border-orange-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Menú y Zonas
          </button>
          <button
            type="button"
            onClick={() => openManageSubTab('printers')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'menu' && manageSubTab === 'printers'
                ? 'border-orange-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Impresoras
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('resumen')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'resumen'
                ? 'border-orange-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Caja y Ventas
          </button>
          <button
            type="button"
            onClick={() => openManageSubTab('account')}
            className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'menu' && manageSubTab === 'account'
                ? 'border-orange-600 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Cuenta y Reinicio
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton compact />
          {twoFactor?.enabled && (
            <button
              type="button"
              onClick={() => {
                setTwoFactorVerified(false);
                setInspectingOrder(null);
                setInspectingArqueo(null);
                void logSecurityEvent(
                  user.uid,
                  'session_locked',
                  'Sesión bloqueada manualmente por el usuario'
                ).catch(() => {});
              }}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-orange-700 bg-orange-50 border border-orange-200 hover:bg-orange-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LockKeyhole className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bloquear</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => logoutUser()}
            className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Salir
          </button>
        </div>
      </header>

      <nav className="no-print md:hidden relative z-20 w-full max-w-full min-w-0 bg-white border-b border-slate-200 px-3 py-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain">
        <button
          type="button"
          onClick={() => setActiveTab('pos')}
          className={`px-3 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
            activeTab === 'pos'
              ? 'bg-orange-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Nueva Venta
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('comandas')}
          className={`px-3 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
            activeTab === 'comandas'
              ? 'bg-orange-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Comandas ({activeComandasCount})
        </button>
        <button
          type="button"
          onClick={() => openManageSubTab('menu')}
          className={`px-3 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
            activeTab === 'menu' && manageSubTab !== 'printers' && manageSubTab !== 'account'
              ? 'bg-orange-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Menú y Zonas
        </button>
        <button
          type="button"
          onClick={() => openManageSubTab('printers')}
          className={`px-3 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
            activeTab === 'menu' && manageSubTab === 'printers'
              ? 'bg-orange-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Impresoras
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('resumen')}
          className={`px-3 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
            activeTab === 'resumen'
              ? 'bg-orange-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Caja y Ventas
        </button>
        <button
          type="button"
          onClick={() => openManageSubTab('account')}
          className={`px-3 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
            activeTab === 'menu' && manageSubTab === 'account'
              ? 'bg-orange-600 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Cuenta y Reinicio
        </button>
        {isPrimaryAdminUser && (
          <button
            type="button"
            onClick={() => openManageSubTab('account')}
            className={`px-3.5 py-2 text-xs font-bold rounded-md whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all shadow-sm ${
              activeTab === 'menu' && manageSubTab === 'account'
                ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300'
                : 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 hover:brightness-105'
            }`}
            title="Panel de Super Administrador: ver y revisar usuarios y restaurantes registrados"
          >
            <span>👑 Ver Usuarios Registrados</span>
          </button>
        )}
      </nav>

      <main key={user.uid} className="no-print relative z-10 flex-1 max-w-[1440px] w-full min-w-0 mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-[calc(24px+env(safe-area-inset-bottom,0px))] overflow-x-clip">
        {activeTab === 'pos' && (
          <PosView
            key={user.uid}
            uid={user.uid}
            restaurant={restaurant}
            menuItems={menuItems}
            customers={customers}
            pastOrders={orders}
            openCashSession={openCashSession}
            initialSharedNote={sharedTargetNote}
            onConsumeSharedNote={() => setSharedTargetNote('')}
            onOrderCreated={(createdOrder) => {
              setAutoPrintOrderId(loadAutoPrintOnOrder() ? createdOrder.id : null);
              setInspectingOrder(createdOrder);
            }}
            onGoToMenu={() => openManageSubTab('menu')}
            onGoToCaja={() => setActiveTab('resumen')}
          />
        )}

        {activeTab === 'comandas' && (
          <ComandasBoardView
            key={user.uid}
            uid={user.uid}
            orders={orders}
            drivers={drivers}
            onInspectOrder={(order) => setInspectingOrder(order)}
            onGoToPos={() => setActiveTab('pos')}
          />
        )}

        {activeTab === 'menu' && (
          <MenuDriversView
            key={user.uid}
            uid={user.uid}
            userEmail={user.email || ''}
            hasPasswordProvider={user.providerData.some((p) => p.providerId === 'password')}
            restaurant={restaurant}
            logoUrl={logoUrl}
            menuItems={menuItems}
            drivers={drivers}
            customers={customers}
            orders={orders}
            printers={printers}
            twoFactor={twoFactor}
            securityEvents={securityEvents}
            subscription={subscription}
            globalMembership={globalMembership}
            initialSubTab={manageSubTab}
            initialSubTabTick={manageSubTabTick}
            onUpdateStripeLink={async (link: string) => {
              await updateSubscriptionStatus(user.uid, subscription?.status || 'active', 30, link);
              setToastMessage('Enlace de Stripe guardado exitosamente.');
            }}
            onSaveGlobalMembership={async (cfg) => {
              await saveGlobalPlatformConfig(cfg);
              if (cfg.stripePaymentLink !== undefined) {
                await updateSubscriptionStatus(
                  user.uid,
                  subscription?.status || 'active',
                  30,
                  cfg.stripePaymentLink
                );
              }
              setToastMessage('Configuración de membresía y moneda actualizada globalmente.');
            }}
            onActivateSubscription={async (days: number) => {
              await updateSubscriptionStatus(user.uid, 'active', days);
              setToastMessage(`Suscripción activada por ${days} días.`);
            }}
            onLockSession={() => {
              setTwoFactorVerified(false);
              setInspectingOrder(null);
              setInspectingArqueo(null);
              void logSecurityEvent(
                user.uid,
                'session_locked',
                'Sesión bloqueada desde panel de seguridad'
              ).catch(() => {});
            }}
            onTwoFactorActivated={() => setTwoFactorVerified(true)}
            onWorkspaceReset={handleWorkspaceResetComplete}
            onTestPrinter={(printer) => {
              setTestPrinterId(printer.id);
              setInspectingOrder({
                id: 'prueba',
                ownerId: user.uid,
                folio: restaurant.nextFolio,
                channel: 'Delivery',
                status: 'preparing',
                customerName: 'Ticket de Prueba',
                customerPhone: '+56 9 0000 0000',
                deliveryAddress: 'Av. Providencia 1234, Depto 12',
                deliveryReference: `Impresora ${printer.brand} ${printer.model || ''}`.trim(),
                zoneName: restaurant.deliveryZones[0]?.name || 'Envío general',
                deliveryFee: restaurant.deliveryZones[0]?.fee ?? 0,
                items: [
                  {
                    itemId: 'test-1',
                    name: 'Platillo de Prueba Delivery',
                    quantity: 2,
                    unitPrice: 7900,
                    notes: 'Sin cebolla, salsa aparte',
                    subtotal: 15800,
                  },
                ],
                subtotal: 15800,
                total: 15800 + (restaurant.deliveryZones[0]?.fee ?? 0),
                paymentMethod: 'Efectivo',
                cashTendered: 0,
                changeDue: 0,
                driverId: '',
                driverName: drivers[0]?.name || 'Repartidor de Prueba',
                kitchenNotes: `Prueba ${printer.paperWidth} · ${printer.name}`,
              });
            }}
          />
        )}

        {activeTab === 'resumen' && (
          <SalesSummaryView
            key={user.uid}
            uid={user.uid}
            userEmail={user.email || ''}
            orders={orders}
            cashSessions={cashSessions}
            onInspectOrder={(order) => setInspectingOrder(order)}
            onPrintSession={(session, metrics) =>
              setInspectingArqueo({ session, metrics })
            }
          />
        )}
      </main>

      {inspectingOrder && (
        <ComandaModal
          key={`${user.uid}_${inspectingOrder.id}`}
          uid={user.uid}
          order={inspectingOrder}
          restaurant={restaurant}
          logoUrl={logoUrl}
          printers={printers}
          initialPrinterId={testPrinterId}
          autoPrintOnMount={autoPrintOrderId === inspectingOrder.id}
          onOpenPrinterSettings={() => openManageSubTab('printers')}
          onClose={() => {
            setInspectingOrder(null);
            setAutoPrintOrderId(null);
            setTestPrinterId(undefined);
          }}
        />
      )}

      {inspectingArqueo && (
        <ArqueoPrintModal
          key={`${user.uid}_${inspectingArqueo.session.id}`}
          session={inspectingArqueo.session}
          metrics={inspectingArqueo.metrics}
          restaurant={restaurant}
          logoUrl={logoUrl}
          printers={printers}
          onOpenPrinterSettings={() => openManageSubTab('printers')}
          onClose={() => setInspectingArqueo(null)}
        />
      )}

      {/* Modal de Pago / Paywall si la suscripción expiró o el usuario abrió el modal */}
      {subscription &&
        ((subscription.status === 'expired' && !hasLifetimeAdminAccess) ||
          subscriptionModalOpen) && (
        <SubscriptionPaywallModal
          key={user.uid}
          subscription={subscription}
          globalMembership={globalMembership}
          userEmail={user.email || ''}
          restaurantName={restaurant.name}
          onSubscribe={async () => {
            let link = globalMembership.stripePaymentLink || subscription.stripePaymentLink;
            if (!link) {
              try {
                const globalConfig = await getGlobalPlatformConfig();
                link = globalConfig.stripePaymentLink || '';
              } catch {
                // continuar
              }
            }
            if (link) {
              window.location.assign(link);
            } else if (isPrimaryAdminUser) {
              openManageSubTab('account');
              setSubscriptionModalOpen(false);
              setToastMessage('Pega tu enlace de Stripe en Cuenta y Reinicio.');
            } else {
              setToastMessage('Enlace de suscripción en preparación. Puedes ingresar tu código o contactar al administrador.');
            }
          }}
          onActivateByAdmin={async () => {
            await updateSubscriptionStatus(user.uid, 'active', 30);
            setSubscriptionModalOpen(false);
            setToastMessage('¡Suscripción activada con éxito por 30 días!');
          }}
          onLogout={() => logoutUser()}
        />
      )}

      {toastMessage && (
        <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] right-3 sm:right-6 left-3 sm:left-auto max-w-md z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-3 animate-bounce">
          <ReceiptText className="w-5 h-5 text-orange-400 shrink-0" />
          <span className="text-xs font-semibold min-w-0 flex-1">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white p-1 text-sm font-bold shrink-0"
          >
            ×
          </button>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
