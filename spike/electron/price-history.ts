/*
 * Histórico local de preços do RMT (ver domain/market-history.ts), guardado em `precos-rmt.json` (7 dias, até 20.000 amostras):
 * gravação atômica no máximo a cada minuto e ao sair. Só preços que o próprio PokéHub leu da vitrine; nada sai da máquina.
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createPriceHistory, histKeyOk, sanitizeAmostras, type Mediana } from '../domain/market-history';
import type { MarketListing } from '../domain/market';

export const PRICE_SAVE_MS = 60_000;
export function createPriceStore(file: string, now: () => number = Date.now) {
  let initial: unknown = [];
  try { initial = JSON.parse(readFileSync(file, 'utf8')); } catch { /* primeira vez ou arquivo corrompido: começa vazio */ }
  const history = createPriceHistory(sanitizeAmostras(initial, now()));
  let dirty = false, timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer); timer = undefined;
    if (!dirty) return;
    dirty = false;
    try { writeFileSync(`${file}.tmp`, JSON.stringify(history.dump(now()))); renameSync(`${file}.tmp`, file); } catch { /* só não lembra entre reinícios */ }
  };
  return {
    add(listings: readonly MarketListing[]) {
      if (!history.add(listings, now())) return;
      dirty = true;
      timer ??= setTimeout(save, PRICE_SAVE_MS);
    },
    enrich: (listings: readonly MarketListing[]) => history.enrich(listings),
    /** Medianas pedidas pela interface (chaves validadas, no máximo 400). */
    medianas(keys: unknown): Record<string, Mediana> {
      const out = Object.create(null) as Record<string, Mediana>;
      if (!Array.isArray(keys)) return out;
      for (const k of keys.slice(0, 400)) if (histKeyOk(k)) { const m = history.mediana(k); if (m) out[k] = m; }
      return out;
    },
    save,
  };
}
