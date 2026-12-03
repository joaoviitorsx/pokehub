// Tracker público do jogo, rotas por jogador, espécie, golpes e guilds (https://pokeidle.io/tracker/api/jogador|partidas|pokemon|
// golpes|guilds|guerra), e as análises em cima delas: avisos do rank, ameaças, quem da coleção responde, cobertura de tipos e guild.
// Puro. Tudo que vem do servidor passa pelos sanitize*.
import { nomeChave } from './ficha-review';
import { int, isRecord, num, txt, TIPO, type MetaRank, type MeuPokemon } from './pvp';
import { efetividade, melhorContra } from './tipos';
import { proximoReset } from './agenda';

/** Nick para a URL (o jogo usa letras, números e poucos sinais); vai codificado com encodeURIComponent. */
export const nickOk = (v: unknown): v is string => typeof v === 'string' && /^[\p{L}\p{N}_.\- ]{2,30}$/u.test(v.trim());
export const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const tipos = (v: unknown) => (Array.isArray(v) ? v.slice(0, 3) : []).filter((t): t is string => typeof t === 'string' && TIPO.test(t));
const lista = <T>(v: unknown, max: number, f: (x: Record<string, unknown>) => T | null): T[] => (Array.isArray(v) ? v.slice(0, max) : []).flatMap(x => { const r = isRecord(x) ? f(x) : null; return r === null ? [] : [r]; });

export interface Especie { id: number; nome: string; tipos: string[]; partidas: number; vitorias: number; winrate: number }
const especie = (l: Record<string, unknown>): Especie | null => {
  const id = int(l.id, 1, 1e7), nome = txt(l.nome, 60), partidas = int(l.partidas, 0, 1e12), winrate = num(l.winrate, 0, 1);
  return id === null || !nome || partidas === null || winrate === null ? null : {id, nome, tipos: tipos(l.tipos), partidas, vitorias: int(l.vitorias, 0, 1e12) ?? 0, winrate};
};
export interface PkLuta { nome: string; nivel: number | null; dano: number; recebido: number; abates: number; caiu: boolean }
export interface Lado { pks: PkLuta[]; maior: {nome: string; tipo: string; pokemon: string; valor: number} | null }
export interface Partida { em: number; venci: boolean; delta: number; antes: number | null; oponente: {nick: string; pontos: number | null}; eu: Lado; ele: Lado }
const lado = (v: unknown): Lado => {
  const r = isRecord(v) ? v : {};
  const m = isRecord(r.maior) ? r.maior : null;
  return {
    pks: lista(r.pks, 6, p => { const nome = txt(p.nome, 60); return nome ? {nome, nivel: int(p.nivel, 1, 1e7), dano: num(p.dano, 0, 1e13) ?? 0, recebido: num(p.recebido, 0, 1e13) ?? 0, abates: int(p.abates, 0, 1e6) ?? 0, caiu: p.caiu === 1 || p.caiu === true} : null; }),
    maior: m && txt(m.nome, 40) ? {nome: txt(m.nome, 40), tipo: TIPO.test(String(m.tipo)) ? String(m.tipo) : '', pokemon: txt(m.pokemon, 60), valor: num(m.valor, 0, 1e13) ?? 0} : null,
  };
};
const partida = (p: Record<string, unknown>): Partida | null => {
  const em = typeof p.em === 'string' ? Date.parse(p.em) : NaN;
  if (!Number.isFinite(em) || typeof p.venci !== 'boolean') return null;
  const op = isRecord(p.oponente) ? p.oponente : {};
  return {em, venci: p.venci, delta: num(p.delta, -1e5, 1e5) ?? 0, antes: num(p.antes, -1e7, 1e8), oponente: {nick: txt(op.nick), pontos: num(op.pontos, -1e7, 1e8)}, eu: lado(p.eu), ele: lado(p.ele)};
};
export interface RankAtual { pontos: number; pico: number; vitorias: number; derrotas: number; partidas: number; sequencia: number; winrate: number; tierId: string; rotulo: string; posicao: number | null }
export interface Temporada { temporada: string; posicao: number | null; pontos: number; tierId: string; premio: string }
export interface Jogador { nick: string; nivel: number | null; guild: string | null; rank: RankAtual | null; pokemons: Especie[]; counters: Especie[]; vitimas: Especie[]; partidas: Partida[]; temporadas: Temporada[] }

export function sanitizeJogador(raw: unknown): Jogador | null {
  if (!isRecord(raw) || !isRecord(raw.jogador)) return null;
  const j = raw.jogador, r = isRecord(raw.rank) ? raw.rank : null;
  const nick = txt(j.nick);
  if (!nick) return null;
  const pontos = r ? num(r.pontos, -1e7, 1e8) : null;
  return {
    nick, nivel: int(j.nivel, 0, 1e7), guild: isRecord(j.guild) ? txt(j.guild.nome, 40) || null : null,
    rank: r && pontos !== null ? {pontos, pico: num(r.pico, -1e7, 1e8) ?? pontos, vitorias: int(r.vitorias, 0, 1e9) ?? 0, derrotas: int(r.derrotas, 0, 1e9) ?? 0, partidas: int(r.partidas, 0, 1e9) ?? 0,
      sequencia: int(r.sequencia, -1e6, 1e6) ?? 0, winrate: num(r.winrate, 0, 1) ?? 0, tierId: /^[a-z]{2,20}$/.test(String(r.tierId)) ? String(r.tierId) : '', rotulo: txt(r.rotulo, 30), posicao: int(r.posicao, 1, 1e7)} : null,
    pokemons: lista(raw.pokemons, 30, especie), counters: lista(raw.counters, 20, especie), vitimas: lista(raw.vitimas, 20, especie),
    partidas: lista(raw.partidas, 50, partida),
    temporadas: lista(raw.temporadas, 20, t => { const p = num(t.pontos, -1e7, 1e8), temporada = txt(t.temporada, 10); return p === null || !DIA_RE.test(temporada) ? null : {temporada, posicao: int(t.posicao, 1, 1e7), pontos: p, tierId: txt(t.tierId, 20), premio: txt(t.premio, 20)}; }),
  };
}
export interface PokemonDetalhe { especie: Especie; counters: Especie[]; vitimas: Especie[] }
export function sanitizePokemon(raw: unknown): PokemonDetalhe | null {
  const e = isRecord(raw) && isRecord(raw.pokemon) ? especie(raw.pokemon) : null;
  return e && isRecord(raw) ? {especie: e, counters: lista(raw.counters, 20, especie), vitimas: lista(raw.vitimas, 20, especie)} : null;
}
export interface Golpe { nome: string; /** "" quando o tracker não informa */ tipo: string; usos: number; dano: number }
const golpe = (g: Record<string, unknown>): Golpe | null => { const nome = txt(g.nome, 40), usos = num(g.usos, 0, 1e13); return nome && usos !== null ? {nome, tipo: TIPO.test(String(g.tipo)) ? String(g.tipo) : '', usos, dano: num(g.dano, 0, 1e16) ?? 0} : null; };
export function sanitizeGolpes(raw: unknown): Golpe[] | null { return isRecord(raw) && Array.isArray(raw.linhas) ? lista(raw.linhas, 40, golpe) : null; }

export interface GuildPodio { nome: string; pos: number; gp: number }
export interface Guilds { guerras: {dia: string; vencedor: string; podio: GuildPodio[]; guilds: number}[]; ranking: {posicao: number; nome: string; gp: number; gpGlobal: number}[] }
export function sanitizeGuilds(raw: unknown): Guilds | null {
  if (!isRecord(raw) || !Array.isArray(raw.guerras)) return null;
  return {
    guerras: lista(raw.guerras, 31, g => { const dia = txt(g.dia, 10); return DIA_RE.test(dia) ? {dia, vencedor: txt(g.vencedor), guilds: int(g.guilds, 0, 1e5) ?? 0, podio: lista(g.podio, 3, p => { const pos = int(p.pos, 1, 1e5); return pos === null ? null : {nome: txt(p.nome), pos, gp: num(p.gp, 0, 1e6) ?? 0}; })} : null; }),
    ranking: lista(raw.ranking, 100, r => { const posicao = int(r.posicao, 1, 1e5), nome = txt(r.nome); return posicao === null || !nome ? null : {posicao, nome, gp: num(r.gp, 0, 1e7) ?? 0, gpGlobal: num(r.gpGlobal, 0, 1e7) ?? 0}; }), // `membros` do tracker não é contagem de membros (valores na casa dos milhares): fica de fora
  };
}
export interface GuerraGuild { nome: string; pos: number; gp: number; dano: number; abates: number; mortes: number; lutadores: number; vivos: number; mvp: string }
export interface Guerra { dia: string; guildsTotal: number; lutadores: number; guilds: GuerraGuild[]; especies: {nome: string; usos: number; abates: number}[]; golpes: Golpe[] }
export function sanitizeGuerra(raw: unknown): Guerra | null {
  if (!isRecord(raw) || !Array.isArray(raw.guilds) || !DIA_RE.test(txt(raw.dia, 10))) return null;
  const t = isRecord(raw.totais) ? raw.totais : {};
  return {
    dia: txt(raw.dia, 10), guildsTotal: int(t.guilds, 0, 1e5) ?? 0, lutadores: int(t.lutadores, 0, 1e7) ?? 0,
    guilds: lista(raw.guilds, 400, g => { const pos = int(g.pos, 1, 1e5), nome = txt(g.nome); return pos === null || !nome ? null : {nome, pos, gp: num(g.gp, 0, 1e6) ?? 0, dano: num(g.dano, 0, 1e13) ?? 0, abates: int(g.abates, 0, 1e7) ?? 0, mortes: int(g.mortes, 0, 1e7) ?? 0, lutadores: int(g.lutadores, 0, 1e4) ?? 0, vivos: int(g.vivos, 0, 1e4) ?? 0, mvp: txt(g.mvp)}; }),
    especies: lista(raw.especies, 20, e => { const nome = txt(e.nome, 60), usos = int(e.usos, 0, 1e9); return !nome || usos === null ? null : {nome, usos, abates: int(e.abates, 0, 1e9) ?? 0}; }),
    golpes: lista(raw.golpes, 20, golpe),
  };
}

// ---- análises ----
const TIER_NOME: Record<string, string> = {bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro', platina: 'Platina', diamante: 'Diamante', mestre: 'Mestre', graomestre: 'Grão-Mestre', challenger: 'Challenger'};
/** "Diamante III" (rótulo do jogo, com divisão) ou o nome do tier. */
export const tierNome = (id: string, rotulo = '') => rotulo && rotulo !== id ? rotulo.replace(/^\p{L}/u, c => c.toUpperCase()) : TIER_NOME[id] ?? (id || '—');
export type Tom = 'bom' | 'neutro' | 'ruim';
export interface Aviso { tom: Tom; texto: string }
const TIERS_QUE_CAEM = new Set(['mestre', 'graomestre', 'challenger']);
const HORA = 3_600_000;
const horas = (ms: number) => ms >= 2 * HORA ? `${Math.floor(ms / HORA)} h` : `${Math.max(1, Math.round(ms / 60_000))} min`;
/**
 * Regras do guia de PvP: Mestre, Grão-Mestre e Challenger com 24 h sem jogar caem para Diamante; o prêmio da semana (top 50) só vale
 * para quem jogou nas 24 h antes do reset de sábado 23:59.
 */
export function avisosRank(j: Jogador, now: number): Aviso[] {
  const out: Aviso[] = [];
  const ultima = j.partidas.reduce((m, p) => Math.max(m, p.em), -Infinity);
  if (!j.rank) return [{tom: 'neutro', texto: 'Sem partidas ranqueadas nesta temporada.'}];
  if (TIERS_QUE_CAEM.has(j.rank.tierId) && Number.isFinite(ultima)) {
    const cai = ultima + 24 * HORA;
    out.push(cai > now ? {tom: cai - now < 6 * HORA ? 'ruim' : 'neutro', texto: `Sem jogar, o tier cai para Diamante em ${horas(cai - now)}.`} : {tom: 'ruim', texto: 'Mais de 24 h sem jogar: o tier cai para Diamante.'});
  }
  const reset = proximoReset(now);
  if (j.rank.posicao !== null && j.rank.posicao <= 60 && reset - now <= 48 * HORA) {
    out.push(ultima >= reset - 24 * HORA ? {tom: 'bom', texto: 'Você já jogou nas 24 h antes do reset: o prêmio da semana vale.'}
      : {tom: 'ruim', texto: `Jogue pelo menos uma partida nas 24 h antes do reset (sábado 23:59, em ${horas(reset - now)}) para levar o prêmio da semana.`});
  }
  return out;
}
export interface ResumoPartidas { jogadas: number; vitorias: number; saldo: number; viloes: {nome: string; derrotas: number; vistas: number}[]; caem: {nome: string; caiu: number; jogos: number}[]; golpes: {nome: string; tipo: string; vezes: number}[] }
/** Últimas partidas: quem aparece nas derrotas, quais dos seus caem mais e o golpe mais forte do adversário nas derrotas. */
export function resumoPartidas(partidas: readonly Partida[]): ResumoPartidas {
  const viloes = new Map<string, {derrotas: number; vistas: number}>(), caem = new Map<string, {caiu: number; jogos: number}>(), golpes = new Map<string, {tipo: string; vezes: number}>();
  for (const p of partidas) {
    for (const nome of new Set(p.ele.pks.map(k => k.nome))) { const v = viloes.get(nome) ?? {derrotas: 0, vistas: 0}; v.vistas++; if (!p.venci) v.derrotas++; viloes.set(nome, v); }
    for (const k of p.eu.pks) { const c = caem.get(k.nome) ?? {caiu: 0, jogos: 0}; c.jogos++; if (k.caiu) c.caiu++; caem.set(k.nome, c); }
    if (!p.venci && p.ele.maior) { const g = golpes.get(p.ele.maior.nome) ?? {tipo: p.ele.maior.tipo, vezes: 0}; g.vezes++; golpes.set(p.ele.maior.nome, g); }
  }
  return {
    jogadas: partidas.length, vitorias: partidas.filter(p => p.venci).length, saldo: partidas.reduce((s, p) => s + p.delta, 0),
    viloes: [...viloes].map(([nome, v]) => ({nome, ...v})).filter(v => v.derrotas >= 2).sort((a, b) => b.derrotas - a.derrotas || a.vistas - b.vistas).slice(0, 6),
    caem: [...caem].map(([nome, c]) => ({nome, ...c})).filter(c => c.caiu > 0).sort((a, b) => b.caiu / b.jogos - a.caiu / a.jogos || b.caiu - a.caiu).slice(0, 5),
    golpes: [...golpes].map(([nome, g]) => ({nome, ...g})).sort((a, b) => b.vezes - a.vezes).slice(0, 4),
  };
}
export interface Resposta { pokemon: MeuPokemon; motivo: string; forte: boolean }
/**
 * Quem da coleção responde a uma ameaça: primeiro as espécies que o tracker mostra vencendo dela (counters, 20+ lutas), depois quem
 * bate super efetivo com o próprio tipo sem tomar super efetivo dela (estimativa pela tabela padrão).
 */
export function quemResponde(ameaca: {nome: string; tipos: string[]}, counters: readonly Especie[] | null, colecao: readonly MeuPokemon[], max = 3): Resposta[] {
  const vence = new Map((counters ?? []).filter(c => c.partidas >= 20 && c.winrate < 0.5).map(c => [nomeChave(c.nome), c]));
  const out: Resposta[] = [];
  const usados = new Set<string>();
  const porNivel = [...colecao].sort((a, b) => b.nivel - a.nivel);
  for (const p of porNivel) {
    const c = vence.get(nomeChave(p.nome));
    if (!c || usados.has(nomeChave(p.nome))) continue;
    usados.add(nomeChave(p.nome));
    out.push({pokemon: p, forte: true, motivo: `${ameaca.nome} perde ${Math.round((1 - c.winrate) * 100)}% das lutas contra ele`});
  }
  for (const p of porNivel) {
    if (out.length >= max) break;
    if (usados.has(nomeChave(p.nome)) || !ameaca.tipos.length || !p.tipos.length) continue;
    if (melhorContra(p.tipos, ameaca.tipos) > 1 && melhorContra(ameaca.tipos, p.tipos) <= 1) {
      usados.add(nomeChave(p.nome));
      out.push({pokemon: p, forte: false, motivo: 'vantagem de tipo (estimativa)'});
    }
  }
  return out.slice(0, max);
}
export interface Cobertura {
  tipos: {tipo: string; parte: number; fracos: string[]; resistem: string[]; buraco: boolean}[];
  ameacas: {nome: string; tipos: string[]; checks: string[]}[];
}
/**
 * Cobertura do time contra o meta (ideia do Team Builder do PvPoke): para os tipos de golpe mais usados, quem é fraco e quem resiste
 * ("buraco" = 2+ fracos e ninguém resiste); para as 10 espécies mais fortes, quem do time bate super efetivo sem tomar super efetivo.
 */
export function cobertura(time: readonly {nome: string; tipos: string[]}[], golpes: readonly Golpe[], fortes: readonly MetaRank[]): Cobertura {
  const porTipo = new Map<string, number>();
  let total = 0;
  for (const g of golpes) { if (!g.tipo) continue; porTipo.set(g.tipo, (porTipo.get(g.tipo) ?? 0) + g.usos); total += g.usos; }
  const tiposOut = [...porTipo].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tipo, usos]) => {
    const fracos = time.filter(m => m.tipos.length && efetividade(tipo, m.tipos) > 1).map(m => m.nome);
    const resistem = time.filter(m => m.tipos.length && efetividade(tipo, m.tipos) < 1).map(m => m.nome);
    return {tipo, parte: total ? usos / total : 0, fracos, resistem, buraco: fracos.length >= 2 && resistem.length === 0};
  });
  const ameacas = fortes.slice(0, 10).map(s => ({nome: s.nome, tipos: s.tipos, checks: s.tipos.length ? time.filter(m => m.tipos.length && melhorContra(m.tipos, s.tipos) > 1 && melhorContra(s.tipos, m.tipos) <= 1).map(m => m.nome) : []}));
  return {tipos: tiposOut, ameacas};
}
/** A linha da sua guild na guerra (nome exato, sem diferenciar maiúsculas). */
export const minhaGuild = <T extends {nome: string}>(linhas: readonly T[], guild: string | null): T | null => guild ? linhas.find(l => l.nome.toLowerCase() === guild.toLowerCase()) ?? null : null;
