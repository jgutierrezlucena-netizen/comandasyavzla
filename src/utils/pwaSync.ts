interface SyncCapableRegistration extends ServiceWorkerRegistration {
  sync?: {
    register: (tag: string) => Promise<void>;
  };
  periodicSync?: {
    register: (tag: string, options?: { minInterval?: number }) => Promise<void>;
  };
}

export async function triggerOrderBackgroundSync(
  tag = 'comandaya-sync-orders'
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registration = (await navigator.serviceWorker.ready) as SyncCapableRegistration;
    if (registration.sync?.register) {
      await registration.sync.register(tag);
      return true;
    }
  } catch {
    // Background Sync no disponible o permiso restringido
  }
  return false;
}

export async function registerPeriodicMenuSync(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registration = (await navigator.serviceWorker.ready) as SyncCapableRegistration;
    if (registration.periodicSync?.register) {
      await registration.periodicSync.register('comandaya-refresh-data', {
        minInterval: 12 * 60 * 60 * 1000,
      });
      return true;
    }
  } catch {
    // Periodic Background Sync no soportado o sin permiso
  }
  return false;
}

export async function requestOrderNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      await registerPeriodicMenuSync();
    }
    return permission;
  } catch {
    return Notification.permission;
  }
}

export async function showOrderSystemNotification(
  title: string,
  body: string,
  url = '/?tab=comandas'
): Promise<void> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    Notification.permission !== 'granted'
  ) {
    return;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: 'comandaya-new-order',
        data: { url },
      });
      return;
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: 'comandaya-new-order',
    });
  } catch {
    // Ignorar si el contexto restringe notificaciones
  }
}
