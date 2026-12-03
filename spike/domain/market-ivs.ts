// IVs dos anúncios do RMT, lidos PASSIVAMENTE: só das fichas que o próprio usuário abriu (ver fichaScript). Puro, sem I/O.
import { avaliarFicha, type FichaDados, type StatKey, type Stats } from './ficha-review';
import type { FichaResumo, MarketListing } from './market';

const KEYS: StatKey[] = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'spd'];
const MAX_BOOK = 1000;
export const BOOK_TTL_MS = 24 * 60 * 60_000; // anúncio some ou muda de preço; IV nunca muda, mas o anúncio pode ser outro Pokémon depois

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
function stats(raw: unknown, min: number, max: number): Stats {
  const r = isRecord(raw) ? raw : {};
  return Object.fromEntries(KEYS.map(k => [k, num(r[k], min, max)])) as Stats;
}

/** Valida uma leitura vinda da página (não confiável) e RECALCULA as notas aqui; null se não servir. */
export function sanitizeCapture(raw: unknown): {id: string; resumo: FichaResumo} | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !/^[\w.:-]{1,40}$/.test(raw.id) || !isRecord(raw.dados)) return null;
  const d = raw.dados;
  const ivs = stats(d.ivs, 1, 32);
  if (KEYS.every(k => ivs[k] === null)) return null;
  const dados: FichaDados = {nota: num(d.nota, 0, 10), quality: num(d.quality, 0.5, 3), potencia: num(d.potencia, 1, 5), ivs, base: stats(d.base, 1, 999)};
  const a = avaliarFicha(dados);
  return {id: raw.id, resumo: {caca: a.score, pvp: a.pvp.score, ivTotal: a.ivTotal, ivs}};
}

/** Caderno de fichas por id de anúncio, com validade e teto de tamanho (o mais antigo sai primeiro). */
export function createIvBook(now: () => number = Date.now) {
  const book = new Map<string, {resumo: FichaResumo; em: number}>();
  const get = (id: string | null) => {
    if (!id) return null;
    const hit = book.get(id);
    if (!hit) return null;
    if (now() - hit.em > BOOK_TTL_MS) { book.delete(id); return null; }
    return hit.resumo;
  };
  return {
    /** Guarda as leituras válidas; devolve quantas entraram. */
    add(raws: readonly unknown[]): number {
      let n = 0;
      for (const raw of raws.slice(0, 40)) {
        const cap = sanitizeCapture(raw);
        if (!cap) continue;
        book.delete(cap.id); book.set(cap.id, {resumo: cap.resumo, em: now()}); n++;
      }
      while (book.size > MAX_BOOK) book.delete(book.keys().next().value!);
      return n;
    },
    get,
    /** Os mesmos anúncios, com `ficha` preenchida nos que o usuário já abriu. */
    enrich(listings: readonly MarketListing[]): MarketListing[] { return book.size ? listings.map(l => { const f = get(l.id); return f ? {...l, ficha: f} : l; }) : [...listings]; },
    /** Tudo o que ainda vale, para a interface (id → resumo). */
    all(): Record<string, FichaResumo> { const out: Record<string, FichaResumo> = Object.create(null) as Record<string, FichaResumo>; for (const id of [...book.keys()]) { const f = get(id); if (f) out[id] = f; } return out; },
    get size() { return book.size; },
  };
}
export type IvBook = ReturnType<typeof createIvBook>;
