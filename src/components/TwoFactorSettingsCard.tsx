import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  SecurityEvent,
  SecurityEventType,
  TwoFactorConfig,
  TwoFactorMethod,
} from '../types';
import {
  logSecurityEvent,
  saveTwoFactorConfig,
} from '../services/restaurantService';
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateBase32Secret,
  hashBackupCodes,
  hashSecretPbkdf2,
  verifyAndConsumeBackupCode,
  verifySecretPbkdf2,
  verifyTotpCode,
} from '../utils/securityCrypto';

interface TwoFactorSettingsCardProps {
  uid: string;
  userEmail: string;
  restaurantName: string;
  twoFactor: TwoFactorConfig | null;
  securityEvents: SecurityEvent[];
  onLockSession: () => void;
  onTwoFactorActivated: () => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

const EVENT_LABELS: Record<SecurityEventType, string> = {
  '2fa_enabled': 'Verificación en 2 pasos activada',
  '2fa_disabled': 'Verificación en 2 pasos desactivada',
  '2fa_verified': 'Acceso verificado en 2 pasos',
  '2fa_failed': 'Intento fallido en paso 2',
  '2fa_locked': 'Bloqueo temporal activado',
  password_changed: 'Contraseña actualizada',
  session_locked: 'Sesión bloqueada',
};

const METHOD_LABELS: Record<TwoFactorMethod, string> = {
  totp: 'Código temporal (App 6 dígitos)',
  password: 'Contraseña / PIN secundario',
  both: 'Ambos (Código o Contraseña)',
};

export function TwoFactorSettingsCard({
  uid,
  userEmail,
  restaurantName,
  twoFactor,
  securityEvents,
  onLockSession,
  onTwoFactorActivated,
  onFeedback,
  onError,
}: TwoFactorSettingsCardProps) {
  const isEnabled = Boolean(twoFactor?.enabled);

  const [editingSetup, setEditingSetup] = useState(!isEnabled);
  const [selectedMethod, setSelectedMethod] = useState<TwoFactorMethod>(
    twoFactor?.method || 'both'
  );
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(
    twoFactor?.autoLockMinutes ?? 15
  );

  // TOTP setup state
  const [draftSecret, setDraftSecret] = useState(() =>
    twoFactor?.totpSecret || generateBase32Secret(20)
  );
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [confirmTotpInput, setConfirmTotpInput] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Secondary password setup state
  const [secondaryPass, setSecondaryPass] = useState('');
  const [confirmSecondaryPass, setConfirmSecondaryPass] = useState('');
  const [showSecondaryPass, setShowSecondaryPass] = useState(false);

  // Backup codes revealed once after saving
  const [revealedBackupCodes, setRevealedBackupCodes] = useState<string[]>([]);
  const [copiedBackups, setCopiedBackups] = useState(false);

  // Disable confirmation state
  const [showDisableBox, setShowDisableBox] = useState(false);
  const [disableVerifyInput, setDisableVerifyInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (twoFactor) {
      setSelectedMethod(twoFactor.method);
      setAutoLockMinutes(twoFactor.autoLockMinutes);
      if (twoFactor.totpSecret) {
        setDraftSecret(twoFactor.totpSecret);
      }
    }
  }, [twoFactor]);

  useEffect(() => {
    const needsTotp = selectedMethod === 'totp' || selectedMethod === 'both';
    if (!editingSetup || !needsTotp || !draftSecret) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    const uri = buildOtpAuthUri({
      secret: draftSecret,
      email: userEmail || uid,
      issuer: restaurantName ? `ComandaYa (${restaurantName})` : 'ComandaYa',
    });
    QRCode.toDataURL(uri, { width: 176, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [draftSecret, editingSetup, restaurantName, selectedMethod, uid, userEmail]);

  const handleRegenerateSecret = () => {
    setDraftSecret(generateBase32Secret(20));
    setConfirmTotpInput('');
  };

  const handleCopySecret = async () => {
    try {
      await navigator.clipboard.writeText(draftSecret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      onError('No se pudo copiar automáticamente; copia la clave manualmente.');
    }
  };

  const handleCopyBackups = async () => {
    if (revealedBackupCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(revealedBackupCodes.join('\n'));
      setCopiedBackups(true);
      window.setTimeout(() => setCopiedBackups(false), 2000);
    } catch {
      onError('No se pudo copiar la lista automáticamente.');
    }
  };

  const handleActivateOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    onFeedback('');

    const needsTotp = selectedMethod === 'totp' || selectedMethod === 'both';
    const needsPassword = selectedMethod === 'password' || selectedMethod === 'both';

    if (needsTotp) {
      if (!/^\d{6}$/.test(confirmTotpInput.trim())) {
        onError(
          'Escanea el QR con tu app autenticadora e ingresa el código actual de 6 dígitos para confirmar antes de activar.'
        );
        return;
      }
      const validTotp = await verifyTotpCode(draftSecret, confirmTotpInput);
      if (!validTotp) {
        onError(
          'El código de 6 dígitos no coincide con la clave QR. Verifica la hora de tu dispositivo o el código ingresado.'
        );
        return;
      }
    }

    let secondarySalt = '';
    let secondaryHash = '';
    if (needsPassword) {
      if (secondaryPass.length < 6) {
        onError('La contraseña o PIN secundario debe tener al menos 6 caracteres.');
        return;
      }
      if (secondaryPass !== confirmSecondaryPass) {
        onError('La confirmación de la contraseña secundaria no coincide.');
        return;
      }
      const hashed = await hashSecretPbkdf2(secondaryPass);
      secondarySalt = hashed.salt;
      secondaryHash = hashed.hash;
    }

    setSaving(true);
    try {
      const plainBackups = generateBackupCodes(8);
      const hashedBackups = await hashBackupCodes(plainBackups);

      onTwoFactorActivated();

      await saveTwoFactorConfig(uid, Boolean(twoFactor), {
        enabled: true,
        method: selectedMethod,
        totpSecret: needsTotp ? draftSecret : '',
        secondarySalt,
        secondaryHash,
        backupCodeHashes: hashedBackups,
        autoLockMinutes,
      });

      await logSecurityEvent(
        uid,
        '2fa_enabled',
        `Activado método: ${METHOD_LABELS[selectedMethod]} · Auto-bloqueo: ${
          autoLockMinutes > 0 ? `${autoLockMinutes} min` : 'desactivado'
        }`
      );

      setRevealedBackupCodes(plainBackups);
      setSecondaryPass('');
      setConfirmSecondaryPass('');
      setConfirmTotpInput('');
      setEditingSetup(false);
      onFeedback(
        'Verificación en 2 pasos activada. Guarda tus códigos de respaldo en un lugar seguro.'
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la configuración en 2 pasos.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAutoLockOnly = async (nextMinutes: number) => {
    setAutoLockMinutes(nextMinutes);
    if (!twoFactor || !twoFactor.enabled) return;
    setSaving(true);
    onError('');
    try {
      await saveTwoFactorConfig(uid, true, {
        enabled: true,
        method: twoFactor.method,
        totpSecret: twoFactor.totpSecret,
        secondarySalt: twoFactor.secondarySalt,
        secondaryHash: twoFactor.secondaryHash,
        backupCodeHashes: twoFactor.backupCodeHashes,
        autoLockMinutes: nextMinutes,
      });
      onFeedback(
        nextMinutes > 0
          ? `Bloqueo automático por inactividad ajustado a ${nextMinutes} minutos.`
          : 'Bloqueo automático por inactividad desactivado.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo actualizar el auto-bloqueo.');
    } finally {
      setSaving(false);
    }
  };

  const handleDisableTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactor) return;
    onError('');
    onFeedback('');

    const input = disableVerifyInput.trim();
    if (!input) {
      onError('Ingresa tu código de 6 dígitos, contraseña secundaria o código de respaldo para desactivar.');
      return;
    }

    setSaving(true);
    try {
      let authorized = false;

      if (twoFactor.totpSecret && /^\d{6}$/.test(input)) {
        authorized = await verifyTotpCode(twoFactor.totpSecret, input);
      }
      if (!authorized && twoFactor.secondaryHash && twoFactor.secondarySalt) {
        authorized = await verifySecretPbkdf2(
          input,
          twoFactor.secondarySalt,
          twoFactor.secondaryHash
        );
      }
      if (!authorized && twoFactor.backupCodeHashes.length > 0) {
        const res = await verifyAndConsumeBackupCode(input, twoFactor.backupCodeHashes);
        authorized = res.matched;
      }

      if (!authorized) {
        onError('El código o clave secundaria no es válido. No se desactivó el 2FA.');
        setSaving(false);
        return;
      }

      await saveTwoFactorConfig(uid, true, {
        enabled: false,
        method: twoFactor.method,
        totpSecret: '',
        secondarySalt: '',
        secondaryHash: '',
        backupCodeHashes: [],
        autoLockMinutes: 0,
      });

      await logSecurityEvent(
        uid,
        '2fa_disabled',
        'Verificación en 2 pasos desactivada por el propietario'
      );

      setShowDisableBox(false);
      setDisableVerifyInput('');
      setRevealedBackupCodes([]);
      setEditingSetup(true);
      onFeedback('Verificación en 2 pasos desactivada.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo desactivar el 2FA.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0 w-full">
      <div className="lg:col-span-7 min-w-0 w-full bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-orange-600" />
              Verificación en dos pasos (Código o Contraseña)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Protege tu caja, pedidos y comandas exigiendo un código temporal de 6 dígitos o una contraseña secundaria al iniciar sesión o tras inactividad.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border shrink-0 whitespace-nowrap ${
              isEnabled
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {isEnabled ? 'Protección Activa' : 'Desactivada'}
          </span>
        </div>

        {isEnabled && twoFactor && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Método configurado</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {METHOD_LABELS[twoFactor.method]}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Códigos de respaldo</div>
                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {twoFactor.backupCodeHashes.length} de 8 disponibles
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-0.5">
                  Auto-bloqueo por inactividad
                </label>
                <select
                  value={autoLockMinutes}
                  disabled={saving}
                  onChange={(e) => handleSaveAutoLockOnly(Number(e.target.value))}
                  className="w-full px-2 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-orange-500"
                >
                  <option value={5}>5 minutos</option>
                  <option value={15}>15 minutos</option>
                  <option value={30}>30 minutos</option>
                  <option value={0}>Desactivado</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200">
              <button
                type="button"
                onClick={onLockSession}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
              >
                <LockKeyhole className="w-3.5 h-3.5" />
                Bloquear sesión ahora
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingSetup((v) => !v);
                  setShowDisableBox(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-700 bg-orange-50 border border-orange-200 hover:bg-orange-100 rounded-md whitespace-nowrap"
              >
                {editingSetup ? 'Cerrar edición' : 'Cambiar método o regenerar códigos'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDisableBox((v) => !v);
                  setEditingSetup(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Desactivar 2FA
              </button>
            </div>
          </div>
        )}

        {revealedBackupCodes.length > 0 && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-900">
                Guarda tus 8 códigos de respaldo de un solo uso
              </div>
              <button
                type="button"
                onClick={handleCopyBackups}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-md whitespace-nowrap"
              >
                {copiedBackups ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiados
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar códigos
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-amber-800">
              Por seguridad no volverán a mostrarse completos. Úsalos si alguna vez pierdes acceso a tu app o clave secundaria.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {revealedBackupCodes.map((code) => (
                <div
                  key={code}
                  className="px-2 py-1.5 bg-white border border-amber-200 rounded text-center font-mono text-xs font-bold text-slate-900 tabular-nums"
                >
                  {code}
                </div>
              ))}
            </div>
          </div>
        )}

        {showDisableBox && isEnabled && (
          <form
            onSubmit={handleDisableTwoFactor}
            className="p-4 bg-red-50 border border-red-200 rounded-lg space-y-3"
          >
            <div className="text-xs font-semibold text-red-900">
              Confirmar desactivación de verificación en 2 pasos
            </div>
            <p className="text-[11px] text-red-800">
              Ingresa tu código de 6 dígitos vigente, contraseña secundaria o código de respaldo para confirmar que eres el propietario.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                autoComplete="off"
                value={disableVerifyInput}
                onChange={(e) => setDisableVerifyInput(e.target.value)}
                placeholder="Código 6 dígitos o clave secundaria"
                className="flex-1 px-3 py-2 text-xs bg-white border border-red-200 rounded-lg focus:outline-none focus:border-red-500"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg whitespace-nowrap"
              >
                {saving ? 'Verificando...' : 'Confirmar desactivación'}
              </button>
            </div>
          </form>
        )}

        {editingSetup && (
          <form onSubmit={handleActivateOrUpdate} className="space-y-4 border-t border-slate-200 pt-4">
            <div>
              <div className="text-xs font-semibold text-slate-800 mb-2">
                1. Elige cómo quieres verificar el segundo paso
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'both' as TwoFactorMethod,
                      label: 'Ambos métodos',
                      desc: 'Código de 6 dígitos o contraseña secundaria',
                      icon: ShieldCheck,
                    },
                    {
                      id: 'totp' as TwoFactorMethod,
                      label: 'Solo código QR',
                      desc: 'App Google / Microsoft Authenticator',
                      icon: Smartphone,
                    },
                    {
                      id: 'password' as TwoFactorMethod,
                      label: 'Solo contraseña',
                      desc: 'PIN o segunda contraseña secreta',
                      icon: KeyRound,
                    },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = selectedMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedMethod(opt.id)}
                      className={`p-3 text-left rounded-lg border transition-colors ${
                        active
                          ? 'bg-orange-50 border-orange-500 text-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Icon
                          className={`w-3.5 h-3.5 ${
                            active ? 'text-orange-600' : 'text-slate-500'
                          }`}
                        />
                        {opt.label}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {(selectedMethod === 'totp' || selectedMethod === 'both') && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800">
                    2. Vincula tu app autenticadora (código cada 30s)
                  </div>
                  <button
                    type="button"
                    onClick={handleRegenerateSecret}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Nueva clave
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-[152px] h-[152px] bg-white border border-slate-200 rounded-lg flex items-center justify-center p-2 shrink-0">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="Código QR de verificación en dos pasos"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400">Generando QR...</span>
                    )}
                  </div>

                  <div className="flex-1 w-full space-y-2.5">
                    <div>
                      <div className="text-[11px] font-medium text-slate-600 mb-1">
                        Clave manual (si no puedes escanear el QR):
                      </div>
                      <div className="flex items-center gap-1.5">
                        <code className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded text-[11px] font-mono text-slate-800 break-all">
                          {draftSecret}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopySecret}
                          aria-label="Copiar clave secreta"
                          className="p-1.5 bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-600 shrink-0"
                        >
                          {copiedSecret ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Ingresa el código de 6 dígitos que muestra tu app *
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={confirmTotpInput}
                        onChange={(e) =>
                          setConfirmTotpInput(
                            e.target.value.replace(/\D/g, '').slice(0, 6)
                          )
                        }
                        placeholder="000000"
                        className="w-full px-3 py-2 text-sm font-mono font-bold tracking-[0.25em] tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {(selectedMethod === 'password' || selectedMethod === 'both') && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="text-xs font-semibold text-slate-800">
                  {selectedMethod === 'both'
                    ? '3. Define tu contraseña o PIN secundario'
                    : '2. Define tu contraseña o PIN secundario'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Contraseña / PIN secundario (mín. 6 caracteres)
                    </label>
                    <div className="relative">
                      <input
                        type={showSecondaryPass ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={secondaryPass}
                        onChange={(e) => setSecondaryPass(e.target.value)}
                        placeholder="Ej. ClaveCaja2026"
                        className="w-full pl-3 pr-9 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecondaryPass((v) => !v)}
                        aria-label="Mostrar u ocultar clave secundaria"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      >
                        {showSecondaryPass ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Confirmar contraseña / PIN
                    </label>
                    <input
                      type={showSecondaryPass ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmSecondaryPass}
                      onChange={(e) => setConfirmSecondaryPass(e.target.value)}
                      placeholder="Repite la clave"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="sm:w-64">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bloqueo automático tras inactividad
                </label>
                <select
                  value={autoLockMinutes}
                  onChange={(e) => setAutoLockMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                >
                  <option value={5}>Después de 5 minutos sin uso</option>
                  <option value={15}>Después de 15 minutos sin uso</option>
                  <option value={30}>Después de 30 minutos sin uso</option>
                  <option value={0}>Solo al iniciar sesión / bloquear manual</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" />
                {saving
                  ? 'Guardando...'
                  : isEnabled
                  ? 'Actualizar seguridad 2FA'
                  : 'Activar verificación en 2 pasos'}
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-orange-600" />
            Historial de seguridad
          </h2>
          <span className="text-[11px] text-slate-500 tabular-nums">
            Últimos {securityEvents.length}
          </span>
        </div>

        <p className="text-xs text-slate-500">
          Registro de verificaciones, cambios de contraseña y bloqueos automáticos en esta cuenta.
        </p>

        {securityEvents.length === 0 ? (
          <div className="p-6 bg-slate-50 border border-slate-200 rounded-lg text-center text-xs text-slate-500">
            Aún no hay eventos de seguridad registrados. Al activar la protección en 2 pasos verás aquí cada acceso.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 max-h-80 overflow-y-auto border border-slate-200 rounded-lg">
            {securityEvents.map((ev) => {
              const isAlert = ev.type === '2fa_failed' || ev.type === '2fa_locked';
              const dateLabel = ev.createdAt
                ? ev.createdAt.toDate().toLocaleString('es-CL', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Reciente';
              return (
                <div key={ev.id} className="px-3.5 py-2.5 space-y-0.5 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        isAlert ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {EVENT_LABELS[ev.type] || ev.type}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                      {dateLabel}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">{ev.detail}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
