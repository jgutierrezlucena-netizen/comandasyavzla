import React, { useMemo, useState } from 'react';
import { MinusCircle, PlusCircle, X } from 'lucide-react';
import {
  COMMON_ADD_EXTRAS,
  COMMON_REMOVE_INGREDIENTS,
  CartItem,
  CartModifier,
  formatCurrency,
} from '../types';

interface ItemCustomizeModalProps {
  item: CartItem;
  onSave: (lineId: string, modifiers: CartModifier[], notes: string) => void;
  onClose: () => void;
}

export function ItemCustomizeModal({
  item,
  onSave,
  onClose,
}: ItemCustomizeModalProps) {
  const [modifiers, setModifiers] = useState<CartModifier[]>(item.modifiers);
  const [notes, setNotes] = useState(item.notes);

  const [customRemoveInput, setCustomRemoveInput] = useState('');
  const [customAddLabel, setCustomAddLabel] = useState('');
  const [customAddPrice, setCustomAddPrice] = useState('0');

  const removeList = useMemo(
    () => modifiers.filter((m) => m.action === 'remove'),
    [modifiers]
  );
  const addList = useMemo(
    () => modifiers.filter((m) => m.action === 'add'),
    [modifiers]
  );

  const extrasUnitTotal = useMemo(
    () => addList.reduce((sum, m) => sum + m.extraPrice, 0),
    [addList]
  );
  const unitTotal = item.menuItem.price + extrasUnitTotal;

  const togglePresetRemove = (ingredient: string) => {
    const normalized = ingredient.trim();
    const exists = modifiers.find(
      (m) => m.action === 'remove' && m.label.toLowerCase() === normalized.toLowerCase()
    );
    if (exists) {
      setModifiers((prev) => prev.filter((m) => m.id !== exists.id));
    } else {
      setModifiers((prev) => [
        ...prev,
        {
          id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: 'remove',
          label: normalized,
          extraPrice: 0,
        },
      ]);
    }
  };

  const togglePresetAdd = (preset: { label: string; defaultPrice: number }) => {
    const exists = modifiers.find(
      (m) => m.action === 'add' && m.label.toLowerCase() === preset.label.toLowerCase()
    );
    if (exists) {
      setModifiers((prev) => prev.filter((m) => m.id !== exists.id));
    } else {
      setModifiers((prev) => [
        ...prev,
        {
          id: `add_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: 'add',
          label: preset.label,
          extraPrice: preset.defaultPrice,
        },
      ]);
    }
  };

  const handleAddCustomRemove = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customRemoveInput.trim().replace(/^sin\s+/i, '');
    if (!clean) return;
    const already = modifiers.some(
      (m) => m.action === 'remove' && m.label.toLowerCase() === clean.toLowerCase()
    );
    if (!already) {
      setModifiers((prev) => [
        ...prev,
        {
          id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: 'remove',
          label: clean,
          extraPrice: 0,
        },
      ]);
    }
    setCustomRemoveInput('');
  };

  const handleAddCustomExtra = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customAddLabel.trim().replace(/^(con|extra)\s+/i, '');
    if (!clean) return;
    const price = Math.max(0, Math.min(500000, Math.round(Number(customAddPrice) || 0)));
    setModifiers((prev) => [
      ...prev,
      {
        id: `add_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        action: 'add',
        label: clean,
        extraPrice: price,
      },
    ]);
    setCustomAddLabel('');
    setCustomAddPrice('0');
  };

  const updateModifierPrice = (id: string, nextPrice: number) => {
    const clamped = Math.max(0, Math.min(500000, Math.round(nextPrice || 0)));
    setModifiers((prev) =>
      prev.map((m) => (m.id === id ? { ...m, extraPrice: clamped } : m))
    );
  };

  const removeModifier = (id: string) => {
    setModifiers((prev) => prev.filter((m) => m.id !== id));
  };

  const handleConfirm = () => {
    onSave(item.lineId, modifiers, notes.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-item-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 id="customize-item-title" className="text-base font-semibold text-slate-900">
              Quitar o agregar ingredientes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {item.quantity}x {item.menuItem.name} · Base {formatCurrency(item.menuItem.price)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar personalización"
            className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 max-h-[72vh] overflow-y-auto">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <MinusCircle className="w-4 h-4 text-red-600" />
              Quitar ingredientes (Sin...)
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COMMON_REMOVE_INGREDIENTS.map((ing) => {
                const selected = removeList.some(
                  (m) => m.label.toLowerCase() === ing.toLowerCase()
                );
                return (
                  <button
                    key={ing}
                    type="button"
                    onClick={() => togglePresetRemove(ing)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-red-50 text-red-800 border-red-300 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Sin {ing.toLowerCase()}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleAddCustomRemove} className="flex gap-2">
              <input
                type="text"
                value={customRemoveInput}
                onChange={(e) => setCustomRemoveInput(e.target.value)}
                maxLength={50}
                placeholder="Quitar otro ingrediente (ej. chucrut, aceitunas, sal)..."
                className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap"
              >
                Quitar
              </button>
            </form>
          </div>

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <PlusCircle className="w-4 h-4 text-emerald-600" />
              Agregar ingredientes o extras (Con...)
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COMMON_ADD_EXTRAS.map((extra) => {
                const selected = addList.some(
                  (m) => m.label.toLowerCase() === extra.label.toLowerCase()
                );
                return (
                  <button
                    key={extra.label}
                    type="button"
                    onClick={() => togglePresetAdd(extra)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap tabular-nums ${
                      selected
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    + {extra.label}
                    {extra.defaultPrice > 0 ? ` (${formatCurrency(extra.defaultPrice)})` : ''}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleAddCustomExtra} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={customAddLabel}
                onChange={(e) => setCustomAddLabel(e.target.value)}
                maxLength={50}
                placeholder="Agregar otro (ej. champiñones, doble palta)..."
                className="sm:col-span-7 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
              />
              <input
                type="number"
                min="0"
                step="1"
                value={customAddPrice}
                onChange={(e) => setCustomAddPrice(e.target.value)}
                placeholder="Extra $"
                className="sm:col-span-3 px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                className="sm:col-span-2 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
              >
                Agregar
              </button>
            </form>
          </div>

          {modifiers.length > 0 && (
            <div className="border-t border-slate-200 pt-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Cambios aplicados a este platillo
                </span>
                <button
                  type="button"
                  onClick={() => setModifiers([])}
                  className="text-xs font-medium text-slate-500 hover:text-red-600"
                >
                  Limpiar cambios
                </button>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-slate-50">
                {modifiers.map((mod) => (
                  <div
                    key={mod.id}
                    className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <span
                      className={`font-semibold ${
                        mod.action === 'remove' ? 'text-red-700' : 'text-emerald-800'
                      }`}
                    >
                      {mod.action === 'remove' ? `Sin ${mod.label}` : `+ ${mod.label}`}
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      {mod.action === 'add' && (
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] text-slate-500">+$</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={mod.extraPrice}
                            onChange={(e) =>
                              updateModifierPrice(mod.id, Number(e.target.value))
                            }
                            aria-label={`Precio extra de ${mod.label}`}
                            className="w-20 px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-orange-500"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => removeModifier(mod.id)}
                        aria-label={`Quitar modificación ${mod.label}`}
                        className="w-7 h-7 inline-flex items-center justify-center rounded text-slate-400 hover:text-red-600 hover:bg-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-slate-200 pt-5 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Nota adicional de preparación (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 120))}
              maxLength={120}
              placeholder="Ej. Carne bien cocida, pan tostado, todo aparte..."
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-orange-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-slate-50 border-t border-slate-200">
          <div className="text-xs text-slate-600">
            Precio por unidad:{' '}
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {formatCurrency(unitTotal)}
            </span>
            {extrasUnitTotal > 0 && (
              <span className="text-emerald-700 ml-1.5 tabular-nums">
                (+{formatCurrency(extrasUnitTotal)} extras)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Guardar cambios en platillo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
