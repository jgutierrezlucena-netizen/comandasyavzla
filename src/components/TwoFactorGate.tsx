import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { TwoFactorConfig } from '../types';
import {
  logSecurityEvent,
  recordTwoFactorFailure,
  recordTwoFactorSuccess,
} from '../services/restaurantService';
import {
  verifyAndConsumeBackupCode,
  verifySecretPbkdf2,
  verifyTotpCode,
} from '../utils/securityCrypto';

type ChallengeMode = 'totp' | 'password' | 'backup';

interface TwoFactorGateProps {
  uid: string;
  userEmail: string;
  restaurantName: string;
  twoFactor: TwoFactorConfig;
  onVerified: () => void;
  onLogout: () => void;
}

export function TwoFactorGate({
  uid,
  userEmail,
  restaurantName,
  twoFactor,
  onVerified,
  onLogout,
}: TwoFactorGateProps) {
  const supportsTotp =
    (twoFactor.method === 'totp' || twoFactor.method === 'both') &&
    Boolean(twoFactor.totpSecret);
  const supportsPassword =
    (twoFactor.method === 'password' || twoFactor.method === 'both') &&
    Boolean(twoFactor.secondaryHash && twoFactor.secondarySalt);
  const supportsBackup = twoFactor.backupCodeHashes.length > 0;

  const defaultMode: ChallengeMode = supportsTotp
    ? 'totp'
    : supportsPassword
    ? 'password'
    : 'backup';

  const [mode, setMode] = useState<ChallengeMode>(defaultMode);
  const [totpCode, setTotpCode] = useState('');
  const [secondaryPass, setSecondaryPass] = useState('');
  const [showSecondary, setShowSecondary] = useState(false);
  const [backupCode, setBackupCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setMode((prev) => {
      if (prev === 'totp' && supportsTotp) return prev;
      if (prev === 'password' && supportsPassword) return prev;
      if (prev === 'backup' && supportsBackup) return prev;
      return defaultMode;
    });
  }, [defaultMode, supportsBackup, supportsPassword, supportsTotp]);

  const isLocked = twoFactor.lockUntilMs > nowMs;
  const remainingSec = isLocked
    ? Math.max(0, Math.ceil((twoFactor.lockUntilMs - nowMs) / 1000))
    : 0;

  useEffect(() => {
    if (twoFactor.lockUntilMs <= Date.now()) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (twoFactor.lockUntilMs <= current) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [twoFactor.lockUntilMs]);

  const formatCountdown = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (twoFactor.lockUntilMs > Date.now()) {
      setErrorMsg('Acceso temporalmente bloqueado por intentos fallidos. Espera a que termine el contador.');
      return;
    }

    setVerifying(true);
    try {
      let ok = false;
      let remainingBackups = twoFactor.backupCodeHashes;
      let detail = 'Verificación en 2 pasos completada';

      if (mode === 'totp') {
        if (!/^\d{6}$/.test(totpCode.replace(/\s+/g, ''))) {
          setErrorMsg('Ingresa los 6 dígitos de tu aplicación autenticadora.');
          setVerifying(false);
          return;
        }
        ok = await verifyTotpCode(twoFactor.totpSecret, totpCode);
        detail = 'Verificación exitosa con código de 6 dígitos';
      } else if (mode === 'password') {
        if (!secondaryPass) {
          setErrorMsg('Ingresa tu contraseña o PIN secundario.');
          setVerifying(false);
          return;
        }
        ok = await verifySecretPbkdf2(
          secondaryPass,
          twoFactor.secondarySalt,
          twoFactor.secondaryHash
        );
        detail = 'Verificación exitosa con contraseña secundaria';
      } else {
        if (!backupCode.trim()) {
          setErrorMsg('Ingresa uno de tus códigos de respaldo de un solo uso.');
          setVerifying(false);
          return;
        }
        const check = await verifyAndConsumeBackupCode(
          backupCode,
          twoFactor.backupCodeHashes
        );
        ok = check.matched;
        remainingBackups = check.remainingHashes;
        detail = 'Acceso verificado con código de respaldo (1 código consumido)';
      }

      if (ok) {
        await recordTwoFactorSuccess(uid, remainingBackups);
        await logSecurityEvent(uid, '2fa_verified', detail);
        setTotpCode('');
        setSecondaryPass('');
        setBackupCode('');
        onVerified();
      } else {
        const { nextAttempts } = await recordTwoFactorFailure(
          uid,
          twoFactor.failedAttempts
        );
        const lockedNow = nextAttempts >= 5;
        await logSecurityEvent(
          uid,
          lockedNow ? '2fa_locked' : '2fa_failed',
          lockedNow
            ? `Bloqueo temporal de 5 minutos tras ${nextAttempts} intentos fallidos`
            : `Intento fallido en paso 2 (${nextAttempts} de 5)`
        );
        if (lockedNow) {
          setNowMs(Date.now());
          setErrorMsg(
            'Demasiados intentos incorrectos. Por seguridad, el acceso quedó bloqueado durante 5 minutos.'
          );
        } else {
          const left = Math.max(1, 5 - nextAttempts);
          setErrorMsg(
            `Verificación incorrecta. Te quedan ${left} ${
              left === 1 ? 'intento' : 'intentos'
            } antes del bloqueo temporal.`
          );
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la verificación de seguridad.'
      );
    } finally {
      setVerifying(false);
    }
  };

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
          <span className="whitespace-nowrap shrink-0">Verificación en 2 pasos</span>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          Cerrar sesión
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-orange-600 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              Protección de acceso en 2 pasos
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Confirma tu identidad
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Cuenta: <span className="font-semibold text-slate-800">{userEmail}</span>
              {restaurantName ? ` · ${restaurantName}` : ''}
            </p>
          </div>

          {isLocked && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold">
                  Protección activa por intentos fallidos
                </div>
                <p>
                  Podrás volver a intentarlo en{' '}
                  <span className="font-mono font-bold tabular-nums">
                    {formatCountdown(remainingSec)}
                  </span>
                  .
                </p>
              </div>
            </div>
          )}

          {(supportsTotp || supportsPassword || supportsBackup) && (
            <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg">
              {supportsTotp && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('totp');
                    setErrorMsg('');
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'totp'
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Código 6 dígitos
                </button>
              )}
              {supportsPassword && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('password');
                    setErrorMsg('');
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'password'
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Contraseña / PIN
                </button>
              )}
              {supportsBackup && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('backup');
                    setErrorMsg('');
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'backup'
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LockKeyhole className="w-3.5 h-3.5" />
                  Respaldo
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'totp' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Código temporal de tu app autenticadora
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  disabled={isLocked || verifying}
                  value={totpCode}
                  onChange={(e) =>
                    setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="000000"
                  className="w-full px-4 py-3 text-center text-xl font-mono font-bold tracking-[0.35em] tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 disabled:bg-slate-100"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Abre Google Authenticator, Authy o Microsoft Authenticator e ingresa los 6 dígitos vigentes.
                </p>
              </div>
            )}

            {mode === 'password' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Contraseña o PIN secundario de acceso
                </label>
                <div className="relative">
                  <input
                    type={showSecondary ? 'text' : 'password'}
                    autoComplete="off"
                    autoFocus
                    disabled={isLocked || verifying}
                    value={secondaryPass}
                    onChange={(e) => setSecondaryPass(e.target.value)}
                    placeholder="Ingresa tu clave secundaria"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 disabled:bg-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecondary((v) => !v)}
                    aria-label={showSecondary ? 'Ocultar clave' : 'Mostrar clave'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showSecondary ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {mode === 'backup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Código de respaldo de un solo uso ({twoFactor.backupCodeHashes.length} disponibles)
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  autoFocus
                  disabled={isLocked || verifying}
                  value={backupCode}
                  onChange={(e) => setBackupCode(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX"
                  maxLength={12}
                  className="w-full px-3.5 py-2.5 text-center font-mono text-sm font-semibold tracking-widest uppercase border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500 disabled:bg-slate-100"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Cada código de respaldo solo funciona una vez.
                </p>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={isLocked || verifying}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              {verifying ? 'Verificando...' : 'Desbloquear Punto de Venta'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
