import React, { useEffect, useState } from 'react';
import {
  CheckCircle,
  CreditCard,
  ExternalLink,
  Lock,
  LogOut,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  GlobalMembershipConfig,
  SUBSCRIPTION_PLAN,
  SubscriptionConfig,
  computeCalendarDaysRemaining,
  computeTrialHoursRemaining,
  formatMembershipPrice,
} from '../types';
import { isPrimaryAdmin } from '../services/restaurantService';

interface SubscriptionPaywallModalProps {
  subscription: SubscriptionConfig;
  globalMembership?: GlobalMembershipConfig;
  userEmail: string;
  restaurantName: string;
  onSubscribe: () => void;
  onActivateByAdmin?: () => void;
  onLogout: () => void;
}

export function SubscriptionPaywallModal({
  subscription,
  globalMembership,
  userEmail,
  restaurantName,
  onSubscribe,
  onActivateByAdmin,
  onLogout,
}: SubscriptionPaywallModalProps) {
  const [activationCode, setActivationCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [showCodeInput, setShowCodeInput] = useState(false);
  const isAdmin = isPrimaryAdmin(userEmail);
  const effectivePrice =
    globalMembership?.membershipPrice ?? subscription.priceUsd ?? SUBSCRIPTION_PLAN.priceUsd;
  const effectiveCurrency =
    globalMembership?.membershipCurrency || subscription.currencyCode || SUBSCRIPTION_PLAN.currency;
  const effectivePlanName =
    globalMembership?.membershipPlanName || subscription.planName || SUBSCRIPTION_PLAN.name;
  const formattedPrice = formatMembershipPrice(effectivePrice, effectiveCurrency);

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    const trimmed = activationCode.trim().toUpperCase();
    if (!trimmed) {
      setCodeError('Ingresa un código de activación.');
      return;
    }
    // Verificación de código de cortesía / admin
    if (trimmed === 'COMANDA2026' || trimmed === 'PRO8USD' || trimmed === 'ACTIVO8') {
      if (onActivateByAdmin) {
        onActivateByAdmin();
      }
    } else {
      setCodeError('Código de activación inválido o expirado.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
        {/* Banner Superior */}
        <div className="bg-gradient-to-br from-orange-600 via-orange-500 to-amber-600 px-6 py-8 text-white text-center relative">
          <div className="inline-flex items-center justify-center w-12 h-12 bg-white/20 rounded-2xl backdrop-blur-md mb-3">
            <Lock className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight">
            Activa tu plan en ComandaYa
          </h2>
          <p className="text-orange-100 text-xs mt-1.5 max-w-xs mx-auto">
            {subscription.status === 'expired'
              ? 'Tu cuenta se encuentra inactiva o tu período de acceso ha finalizado.'
              : 'Suscripción requerida para gestionar comandas y pedidos.'}
          </p>
        </div>

        {/* Contenido del Plan */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="border-2 border-orange-500 bg-orange-50/40 rounded-xl p-5 relative">
            <div className="absolute -top-3 right-4 bg-orange-600 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
              Popular
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {effectivePlanName}
                </h3>
                <p className="text-xs text-slate-500">
                  Acceso completo sin límites
                </p>
              </div>
              <div className="text-right">
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                  {formattedPrice}
                </span>
                <span className="text-xs text-slate-500 font-medium ml-1">
                  / mes
                </span>
              </div>
            </div>

            <ul className="mt-4 space-y-2.5 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Pedidos ilimitados (Delivery y Retiro en Local)</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Impresión térmica de comandas para cocina y despacho</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Control de arqueos de caja y cuadre de turnos</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Gestión de repartidores y clientes guardados</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Sincronización en tiempo real en PC, tablet y celular</span>
              </li>
            </ul>
          </div>

          {/* Botón Principal de Pago Stripe */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={onSubscribe}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-bold text-white bg-orange-600 hover:bg-orange-700 active:scale-[0.98] rounded-xl shadow-lg shadow-orange-500/25 transition-all whitespace-nowrap"
            >
              <CreditCard className="w-4 h-4" />
              Suscribirme por {formattedPrice} / mes
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </button>

            <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Pago seguro procesado mediante Stripe · Cancela cuando quieras</span>
            </div>
          </div>

          {/* Código de activación alternativo */}
          <div className="border-t border-slate-100 pt-4">
            {!showCodeInput ? (
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setShowCodeInput(true)}
                  className="text-slate-500 hover:text-slate-800 font-medium underline"
                >
                  ¿Tienes un código de activación o comprobante?
                </button>
                {isAdmin && onActivateByAdmin && (
                  <button
                    type="button"
                    onClick={onActivateByAdmin}
                    className="text-orange-600 font-bold hover:underline"
                  >
                    Activar como Admin
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleCodeSubmit} className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Ingresa tu código de activación o licencia
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={activationCode}
                    onChange={(e) => setActivationCode(e.target.value)}
                    placeholder="Ej. COMANDA2026"
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg uppercase tracking-wider font-mono focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    Activar
                  </button>
                </div>
                {codeError && (
                  <p className="text-[11px] text-red-600 font-medium">{codeError}</p>
                )}
              </form>
            )}
          </div>

          {/* Pie de modal con usuario actual */}
          <div className="border-t border-slate-100 pt-3 flex items-center justify-between text-xs text-slate-500">
            <span className="truncate max-w-[220px]">
              {restaurantName || userEmail}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1 text-slate-600 hover:text-red-600 font-medium transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SubscriptionTrialBannerProps {
  subscription: SubscriptionConfig;
  globalMembership?: GlobalMembershipConfig;
  onSubscribe: () => void;
}

export function SubscriptionTrialBanner({
  subscription,
  globalMembership,
  onSubscribe,
}: SubscriptionTrialBannerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  if (subscription.status !== 'trial') return null;

  const effectivePrice =
    globalMembership?.membershipPrice ?? subscription.priceUsd ?? SUBSCRIPTION_PLAN.priceUsd;
  const effectiveCurrency =
    globalMembership?.membershipCurrency || subscription.currencyCode || SUBSCRIPTION_PLAN.currency;
  const formattedPrice = formatMembershipPrice(effectivePrice, effectiveCurrency);

  const daysRemaining = computeCalendarDaysRemaining(subscription.trialEndsAtMs, nowMs);
  const hoursRemaining = computeTrialHoursRemaining(subscription.trialEndsAtMs, nowMs);

  return (
    <div className="no-print bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 text-white px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs shadow-inner">
      <div className="flex items-center gap-2">
        <Zap className="w-4 h-4 text-amber-200 shrink-0 animate-pulse" />
        <span>
          <strong className="font-semibold">Prueba gratis activa:</strong> Te quedan{' '}
          <strong className="underline underline-offset-2">
            {daysRemaining > 0
              ? `${daysRemaining} ${daysRemaining === 1 ? 'día' : 'días'} (${hoursRemaining}h)`
              : `${hoursRemaining} ${hoursRemaining === 1 ? 'hora' : 'horas'}`}
          </strong>{' '}
          de acceso libre antes de activar tu plan de {formattedPrice}/mes.
        </span>
      </div>
      <button
        type="button"
        onClick={onSubscribe}
        className="inline-flex items-center justify-center gap-1 px-3 py-1 bg-white text-orange-700 hover:bg-orange-50 font-bold rounded-md shadow-sm transition-colors whitespace-nowrap self-start sm:self-auto text-[11px]"
      >
        <Sparkles className="w-3 h-3" />
        Suscribirme ahora ({formattedPrice})
      </button>
    </div>
  );
}
