import React, { useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  Package,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { requestOrderNotificationPermission } from '../utils/pwaSync';

function ApkAndInstallGuideModal({
  isIOS,
  isInstallable,
  onTriggerNativeInstall,
  onClose,
}: {
  isIOS: boolean;
  isInstallable: boolean;
  onTriggerNativeInstall: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const rawOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const inIframe =
    typeof window !== 'undefined' && window.self !== window.top;
  const appUrl = rawOrigin.includes('ais-dev-')
    ? rawOrigin.replace('ais-dev-', 'ais-pre-')
    : rawOrigin;

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-orange-600" />
            <h2
              id="pwa-install-guide-title"
              className="text-base font-bold text-slate-900"
            >
              Instalar en Android, PC y crear APK
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía de instalación"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-700 leading-relaxed max-h-[75vh] overflow-y-auto">
          {isInstallable ? (
            <div className="p-3.5 bg-orange-50 border border-orange-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-orange-950">
                  Listo para instalar en este dispositivo
                </div>
                <div className="text-[11px] text-orange-800 mt-0.5">
                  Se abrirá como aplicación independiente sin barra de navegador.
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await onTriggerNativeInstall();
                  if (ok) onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Instalar ahora
              </button>
            </div>
          ) : inIframe && appUrl ? (
            <div className="p-3.5 bg-orange-50 border border-orange-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-orange-950">
                  Abre la app directa para instalar en Android o PC
                </div>
                <div className="text-[11px] text-orange-800 mt-0.5">
                  Desde la vista previa incrustada el navegador bloquea la instalación; ábrela en su propia pestaña.
                </div>
              </div>
              <a
                href={appUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir app directa
              </a>
            </div>
          ) : null}

          {isIOS && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="font-semibold text-slate-900">
                Instalar en iPhone / iPad (Safari)
              </div>
              <p>
                1. Toca el botón <strong>Compartir</strong> en la barra de Safari.
                <br />
                2. Selecciona <strong>Agregar a inicio</strong> y confirma.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Smartphone className="w-4 h-4 text-orange-600" />
                En Android (Chrome · sin APK)
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600">
                <li>Abre tu enlace público publicado en Chrome.</li>
                <li>Toca el botón <strong>Instalar App</strong> o el menú <strong>⋮</strong>.</li>
                <li>Elige <strong>Instalar aplicación</strong> (Android crea la app nativa al instante).</li>
              </ol>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Laptop className="w-4 h-4 text-orange-600" />
                En PC Windows / Mac
              </div>
              <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600">
                <li>Abre la app en Chrome o Microsoft Edge (fuera de AI Studio).</li>
                <li>Haz clic en el icono <strong>Instalar ComandaYa</strong> en la barra de dirección.</li>
                <li>Se crea acceso directo en el Escritorio y funciona con tu impresora POS-80.</li>
              </ol>
            </div>
          </div>

          <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-slate-900 text-xs">
              <Package className="w-4 h-4 text-orange-600 shrink-0" />
              Cómo generar el archivo .APK para Android (gratis)
            </div>
            <p className="text-[11px] text-slate-600">
              Usa siempre tu <strong>enlace público publicado</strong> (nunca el enlace interno de vista previa ni el de <span className="font-mono">ai.studio/apps</span>):
            </p>
            <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-700">
              <li>
                Publica la app en AI Studio y copia el enlace público de abajo.
              </li>
              <li>
                Ingresa a{' '}
                <a
                  href={`https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(appUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-orange-600 hover:underline inline-flex items-center gap-0.5"
                >
                  pwabuilder.com
                  <ExternalLink className="w-3 h-3" />
                </a>{' '}
                y pega esa URL exacta.
              </li>
              <li>
                Haz clic en <strong>Package for stores</strong> → <strong>Android</strong> → <strong>Generate Package</strong> para descargar el ZIP con tu archivo <strong>.apk</strong>.
              </li>
            </ol>

            {appUrl && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  readOnly
                  value={appUrl}
                  aria-label="Enlace de la aplicación"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-700"
                />
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md whitespace-nowrap shrink-0"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar URL
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {notifPermission !== 'unsupported' && notifPermission !== 'denied' && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-[11px] text-slate-700">
                <div className="font-semibold text-slate-900">
                  Alertas push de nuevos pedidos
                </div>
                <div className="text-slate-600">
                  {notifPermission === 'granted'
                    ? 'Activadas en este dispositivo aunque la app esté en segundo plano.'
                    : 'Recibe notificaciones del sistema cuando entre un pedido nuevo.'}
                </div>
              </div>
              {notifPermission !== 'granted' && (
                <button
                  type="button"
                  onClick={async () => {
                    const next = await requestOrderNotificationPermission();
                    setNotifPermission(next);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Bell className="w-3.5 h-3.5 text-orange-600" />
                  Activar alertas
                </button>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs' : 'px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs'
        } ${
          isInstallable
            ? 'text-white bg-orange-600 hover:bg-orange-700'
            : 'text-orange-700 bg-orange-50 border border-orange-200 hover:bg-orange-100'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        {compact
          ? isInstallable
            ? 'Instalar'
            : 'App'
          : isInstallable
          ? 'Instalar App'
          : isIOS
          ? 'Instalar en iPhone'
          : 'App Android / PC'}
      </button>

      {showGuide && (
        <ApkAndInstallGuideModal
          isIOS={isIOS}
          isInstallable={isInstallable}
          onTriggerNativeInstall={install}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
};

export const PWAInstallAndApkCard: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  return (
    <>
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-orange-600" />
              App instalada en Android, PC y archivo APK
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {isInstalled
                ? 'Estás ejecutando ComandaYa como aplicación instalada. También puedes generar un archivo .APK de Android desde tu enlace publicado.'
                : 'Instala ComandaYa como aplicación directa en tu celular Android o en tu computadora Windows/Mac, o genera el archivo .APK para instalar sin navegador.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Instalar ahora
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <Package className="w-3.5 h-3.5 text-orange-600" />
              Cómo crear APK / Instalar en PC
            </button>
          </div>
        </div>
      </div>

      {showGuide && (
        <ApkAndInstallGuideModal
          isIOS={isIOS}
          isInstallable={isInstallable}
          onTriggerNativeInstall={install}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-3 right-3 sm:right-auto z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Sin conexión — Mostrando datos guardados en caché</span>
    </div>
  );
};
