// Histórico local de preços do RMT (7 dias): as leituras passivas da vitrine viram amostras por espécie, potência, shiny e moeda.
// Cada anúncio conta uma vez por preço (o mesmo card lido a cada 5 s não infla a amostra). Mediana só com 3+ anúncios. Puro.
import type { MarketListing } from './market';
import { listingKey } from './market-session';
import { normName } from './market-alerts';

export const HIST_TTL_MS = 7 * 86_400_000, HIST_MAX = 20_000, HIST_MIN = 3;
export interface Amostra { k: string; a: string; p: number; t: number }
export interface Mediana { mediana: number; n: number }
/** Chave do grupo de preço: espécie, potência, shiny e moeda (Gemas e Coins não se misturam). */
export const histKey = (l: Pick<MarketListing, 'name' | 'potencia' | 'shiny' | 'currency'>) => `${normName(l.name).slice(0, 40)}|${l.potencia ?? 0}|${l.shiny ? 1 : 0}|${l.currency ?? '?'}`;
const KEY_RE = /^[^|]{1,40}\|[0-5]\|[01]\|(orb|gold|\?)$/u;
export const histKeyOk = (v: unknown): v is string => typeof v === 'string' && KEY_RE.test(v);
/** Valida o arquivo salvo (pode ter sido editado à mão ou corrompido). */
export function sanitizeAmostras(raw: unknown, now: number): Amostra[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-HIST_MAX).flatMap(x => {
    if (!x || typeof x !== 'object') return [];
    const r = x as Record<string, unknown>;
    return histKeyOk(r.k) && typeof r.a === 'string' && r.a.length <= 200 && typeof r.p === 'number' && Number.isFinite(r.p) && r.p > 0 && r.p < 1e15
      && typeof r.t === 'number' && r.t > now - HIST_TTL_MS && r.t <= now + 60_000 ? [{k: r.k, a: r.a, p: r.p, t: r.t}] : [];
  });
}
export function createPriceHistory(initial: readonly Amostra[] = []) {
  let amostras = [...initial];
  const visto = new Map(amostras.map(a => [a.a, a.p])); // anúncio → último preço registrado
  const cache = new Map<string, Mediana | null>();
  const podar = (now: number) => {
    const antes = amostras.length;
    amostras = amostras.filter(a => a.t > now - HIST_TTL_MS).slice(-HIST_MAX);
    if (amostras.length !== antes) { visto.clear(); for (const a of amostras) visto.set(a.a, a.p); cache.clear(); }
  };
  const mediana = (k: string): Mediana | null => {
    if (cache.has(k)) return cache.get(k)!;
    const ps = amostras.filter(a => a.k === k).map(a => a.p).sort((x, y) => x - y);
    const m = ps.length >= HIST_MIN ? {mediana: ps.length % 2 ? ps[(ps.length - 1) / 2]! : (ps[ps.length / 2 - 1]! + ps[ps.length / 2]!) / 2, n: ps.length} : null;
    cache.set(k, m);
    return m;
  };
  return {
    /** Registra os anúncios lidos; devolve true se algo novo entrou. */
    add(listings: readonly MarketListing[], now: number): boolean {
      let novo = false;
      for (const l of listings) {
        if (!(l.price > 0) || !l.currency) continue;
        const a = listingKey(l).slice(0, 200);
        if (visto.get(a) === l.price) continue;
        visto.set(a, l.price);
        const k = histKey(l);
        if (!histKeyOk(k)) continue;
        amostras.push({k, a, p: l.price, t: now});
        cache.delete(k);
        novo = true;
      }
      podar(now);
      return novo;
    },
    mediana,
    enrich: (listings: readonly MarketListing[]): MarketListing[] => listings.map(l => { const m = mediana(histKey(l)); return m ? {...l, hist: m} : l; }),
    dump: (now: number) => { podar(now); return amostras.slice(); },
    get size() { return amostras.length; },
  };
}
