/*
 * PvP: dados do tracker PÚBLICO do jogo (https://pokeidle.io/tracker/api/meta|ladder|mensal), pedidos pelo processo principal sem
 * cookies, com cache de 15 min e um pedido por vez (ritmo de quem abre o site). Só caminhos montados aqui com valores validados.
 * A coleção da conta vem do barramento da extensão /hunt (último `estado`, leitura barata, nenhum cálculo). Nada é escrito no jogo.
 */
import { fichaMeta, isFaixa, sanitizeLadder, sanitizeMensal, sanitizeMeta, cortes, type Colecao, type FaixaPvp, type Ladder, type Meta, type Mensal, type MeuPokemon, type RankingResumo } from '../domain/pvp';
import type { FichaMeta } from '../domain/ficha-review';
import { DIA_RE, nickOk, sanitizeGolpes, sanitizeGuerra, sanitizeGuilds, sanitizeJogador, sanitizePokemon, type Golpe, type Guerra, type Guilds, type Jogador, type PokemonDetalhe } from '../domain/pvp-tracker';
import { atGame, isRecord, text, timed, whole, type HuntTarget } from './hunt-snapshot';

export const PVP_TTL_MS = 15 * 60_000;
/** Dados do próprio jogador mudam a cada partida: cache curto (o tracker manda max-age=20). */
export const JOGADOR_TTL_MS = 2 * 60_000;
const META_PAGES = 5; // 40 espécies por página: as 200 mais usadas cobrem o que importa
const LADDER_PAGES = [0, 1, 9, 39]; // 50 por página: posições 1–50, 100, 500 e 2.000
const RETRY_MS = 5 * 60_000;
export const PVP_UNAVAILABLE = 'Não foi possível ler o tracker do jogo agora. Tente de novo em alguns minutos.';

export type PvpResult<T> = {ok: true; data: T} | {ok: false; error: string};

export function createPvp(fetchJson: (path: string) => Promise<unknown>, now: () => number = Date.now) {
  const cache = new Map<string, {at: number; data: unknown}>();
  const pending = new Map<string, Promise<unknown>>();
  let failedAt = -Infinity;
  let queue: Promise<unknown> = Promise.resolve();
  /** Um pedido por vez ao servidor do jogo; cache por caminho. */
  const get = <T>(key: string, load: () => Promise<T>, ttl = PVP_TTL_MS): Promise<T> => {
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttl) return Promise.resolve(hit.data as T);
    const running = pending.get(key);
    if (running) return running as Promise<T>;
    const work = queue.then(load, load).then(data => { if (cache.size >= 300) cache.clear(); /* nicks e espécies variados: não cresce sem limite */ cache.set(key, {at: now(), data}); return data; }).finally(() => pending.delete(key));
    queue = work.catch(() => undefined);
    pending.set(key, work);
    return work;
  };
  const meta = (faixa: FaixaPvp) => get(`meta:${faixa}`, async (): Promise<Meta> => {
    const pages: Meta[] = [];
    for (let p = 0; p < META_PAGES; p++) {
      const page = sanitizeMeta(await fetchJson(`meta?faixa=${faixa}&pagina=${p}`), faixa);
      if (!page) throw new Error('meta');
      pages.push(page);
      if (page.linhas.length < 40) break;
    }
    const vistos = new Set<number>(); // a ordem por uso muda entre páginas: a mesma espécie pode vir duas vezes
    return {...pages[0]!, linhas: pages.flatMap(p => p.linhas).filter(l => !vistos.has(l.id) && Boolean(vistos.add(l.id)))};
  });
  const mensal = () => get('mensal', async (): Promise<Mensal> => { const m = sanitizeMensal(await fetchJson('mensal')); if (!m) throw new Error('mensal'); return m; });
  const ladder = () => get('ladder', async (): Promise<Ladder> => {
    const pages: Ladder[] = [];
    for (const p of LADDER_PAGES) { // página que falha (temporada com menos de 2.000 jogadores) só deixa aquele corte vazio
      const page = sanitizeLadder(await fetchJson(`ladder?pagina=${p}`).catch(() => null));
      if (page) pages.push(page); else if (p === 0) throw new Error('ladder');
      if (page && page.linhas.length < 50) break;
    }
    return {...pages[0]!, linhas: pages.flatMap(p => p.linhas)};
  });
  const naoAchou = (e: unknown) => e instanceof Error && e.message === '404';
  const jogador = (nick: string) => get(`jogador:${nick.toLowerCase()}`, async (): Promise<Jogador | null> => {
    try { const j = sanitizeJogador(await fetchJson(`jogador?nick=${encodeURIComponent(nick)}`)); if (!j) throw new Error('jogador'); return j; }
    catch (e) { if (naoAchou(e)) return null; throw e; }
  }, JOGADOR_TTL_MS);
  const ok = async <T>(work: () => Promise<T>): Promise<PvpResult<T>> => { try { return {ok: true, data: await work()}; } catch { return {ok: false, error: PVP_UNAVAILABLE}; } };
  return {
    /** Rank, temporadas, últimas partidas e counters do nick (null = nick sem partidas no tracker). */
    jogador(nick: unknown): Promise<PvpResult<Jogador | null>> {
      if (!nickOk(nick)) return Promise.resolve({ok: false, error: 'Nick inválido.'});
      return ok(() => jogador(nick.trim()));
    },
    /** Quem vence e quem perde para uma espécie (todas as faixas). */
    pokemon(id: unknown): Promise<PvpResult<PokemonDetalhe>> {
      if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 1e7) return Promise.resolve({ok: false, error: 'Espécie inválida.'});
      return ok(() => get(`pokemon:${id}`, async () => { const d = sanitizePokemon(await fetchJson(`pokemon?id=${id}`)); if (!d) throw new Error('pokemon'); return d; }));
    },
    /** Golpes mais usados no ranqueado da faixa. */
    golpes(faixa: unknown): Promise<PvpResult<Golpe[]>> {
      if (!isFaixa(faixa)) return Promise.resolve({ok: false, error: 'Faixa inválida.'});
      return ok(() => get(`golpes:${faixa}`, async () => { const g = sanitizeGolpes(await fetchJson(`golpes?faixa=${faixa}`)); if (!g) throw new Error('golpes'); return g; }));
    },
    /** Ranking de guilds, últimas guerras e o detalhe da guerra mais recente. */
    guild(): Promise<PvpResult<{guilds: Guilds; guerra: Guerra | null}>> {
      return ok(() => get('guild', async () => {
        const guilds = sanitizeGuilds(await fetchJson('guilds'));
        if (!guilds) throw new Error('guilds');
        const dia = guilds.guerras[0]?.dia;
        const guerra = dia && DIA_RE.test(dia) ? sanitizeGuerra(await fetchJson(`guerra?dia=${dia}`).catch(() => null)) : null;
        return {guilds, guerra};
      }));
    },
    async meta(faixa: unknown): Promise<PvpResult<Meta>> {
      if (!isFaixa(faixa)) return {ok: false, error: 'Faixa inválida.'};
      try { return {ok: true, data: await meta(faixa)}; } catch { return {ok: false, error: PVP_UNAVAILABLE}; }
    },
    async ranking(nick: unknown): Promise<PvpResult<RankingResumo>> {
      const quem = typeof nick === 'string' ? nick.trim().slice(0, 40).toLowerCase() : '';
      const [m, l] = await Promise.all([mensal().catch(() => null), ladder().catch(() => null)]);
      if (!m && !l) return {ok: false, error: PVP_UNAVAILABLE};
      return {ok: true, data: {
        mensal: m ? {mes: m.mes, situacao: m.situacao, premiados: m.premiados, gemas: m.gemas, usdtPorGema: m.usdtPorGema, faixas: m.faixas, cortes: cortes(m.linhas, m.faixas.map(f => f.ate), m.faixas)} : null,
        ladder: l ? {temporada: l.temporada, total: l.total, cortes: cortes(l.linhas, [1, 100, 500, 2000]), top: l.linhas.filter(x => x.posicao <= 10)} : null,
        eu: quem && m ? m.linhas.find(x => x.nick.toLowerCase() === quem) ?? null : null,
      }};
    },
    /** Meta resumido para o cartão da ficha; pede em segundo plano quando falta ou venceu (sem insistir após erro por 5 min). */
    fichaMeta(): FichaMeta | null {
      const hit = cache.get('meta:todas');
      if ((!hit || now() - hit.at >= PVP_TTL_MS) && !pending.has('meta:todas') && now() - failedAt > RETRY_MS) meta('todas').catch(() => { failedAt = now(); });
      return hit ? fichaMeta(hit.data as Meta) : null;
    },
  };
}

// ---- coleção da conta (via /hunt) ----
export const COLECAO_SCRIPT = `(() => {
  const P = globalThis.__pokeidleHunt;
  if (!P || typeof P.on !== 'function') return {estado:'sem-extensao'};
  let eu = null; const sair = P.on('estado', (d) => { eu = d; }); if (typeof sair === 'function') sair();
  if (!eu) return {estado:'sem-jogo'};
  const naEquipe = (p) => p.slot !== null && p.slot !== undefined;
  // equipe primeiro, depois os de maior nível: o corte em 400 nunca tira quem importa
  const todos = (Array.isArray(eu.pokemons) ? eu.pokemons.filter((p) => p && p.id != null) : []).sort((a, b) => Number(naEquipe(b)) - Number(naEquipe(a)) || (Number(b.level) || 0) - (Number(a.level) || 0));
  const iv = (o, k) => o && typeof o[k] === 'number' ? o[k] : null;
  return {estado:'ok', pokemons: todos.slice(0, 400).map((p) => ({chave: String(p.id), nome: p.nome, nivel: p.level, tipos: p.tipos, potencia: p.potencia ?? null, equipe: naEquipe(p),
    ivs: {hp: iv(p.ivs, 'hp'), atk: iv(p.ivs, 'atk'), def: iv(p.ivs, 'def'), spAtk: iv(p.ivs, 'spAtk'), spDef: iv(p.ivs, 'spDef'), spd: iv(p.ivs, 'speed') ?? iv(p.ivs, 'spd')}}))};
})()`;
export function sanitizeColecao(raw: unknown): Colecao | null {
  if (!isRecord(raw)) return null;
  if (raw.estado === 'sem-extensao' || raw.estado === 'sem-jogo') return {estado: raw.estado};
  if (raw.estado !== 'ok' || !Array.isArray(raw.pokemons)) return null;
  const seen = new Set<string>();
  const ivOk = (v: unknown) => whole(v, 1, 32);
  const pokemons = raw.pokemons.slice(0, 400).flatMap((p): MeuPokemon[] => {
    if (!isRecord(p)) return [];
    const chave = text(p.chave, 40), nivel = whole(p.nivel, 1, 1e7);
    if (chave === null || nivel === null || seen.has(chave)) return [];
    seen.add(chave);
    const ivs = isRecord(p.ivs) ? p.ivs : {};
    return [{chave, nome: text(p.nome, 60) ?? 'Pokémon', nivel, potencia: whole(p.potencia, 1, 5), equipe: p.equipe === true,
      tipos: (Array.isArray(p.tipos) ? p.tipos.slice(0, 3) : []).filter((t): t is string => typeof t === 'string' && /^[A-Z]{3,12}$/.test(t)),
      ivs: {hp: ivOk(ivs.hp), atk: ivOk(ivs.atk), def: ivOk(ivs.def), spAtk: ivOk(ivs.spAtk), spDef: ivOk(ivs.spDef), spd: ivOk(ivs.spd)}}];
  });
  return {estado: 'ok', pokemons};
}
/** Coleção da conta: perfil existente, sessão legível, com a /hunt, na página do jogo. Nunca lança. */
export async function colecao(id: unknown, knownIds: readonly string[], target: (id: string) => HuntTarget | null): Promise<PvpResult<Colecao>> {
  const fail = {ok: false as const, error: 'Não foi possível ler a coleção desta conta. Ela precisa estar aberta no jogo, com a extensão /hunt.'};
  if (typeof id !== 'string' || !knownIds.includes(id)) return fail;
  try {
    const t = target(id);
    if (!t) return fail;
    if (!t.hasExtension) return {ok: true, data: {estado: 'sem-extensao'}};
    if (!atGame(t.url)) return {ok: true, data: {estado: 'sem-jogo'}};
    const data = sanitizeColecao(await timed(t.run(COLECAO_SCRIPT), 8000));
    return data ? {ok: true, data} : fail;
  } catch { return fail; }
}
