// PvP ranqueado: meta por espécie, cortes do ranking mensal/semanal, plano de PR e sugestão de equipe. Puro, sem I/O.
// Fonte: o tracker público do jogo (https://pokeidle.io/tracker/api/*). Dados da página são não confiáveis: tudo passa pelos sanitize*.
import { nomeChave, type FichaMeta } from './ficha-review';

export const FAIXAS = ['todas', 'bronze', 'prata', 'ouro', 'platina', 'diamante', 'mestre'] as const;
export type FaixaPvp = typeof FAIXAS[number];
export const isFaixa = (v: unknown): v is FaixaPvp => typeof v === 'string' && (FAIXAS as readonly string[]).includes(v);

export interface MetaLinha { id: number; nome: string; looktype: number | null; tipos: string[]; partidas: number; winrate: number; sobrevivencia: number | null; danoPorEntrada: number | null; abatesPorEntrada: number | null }
export interface Meta { temporada: string; faixa: FaixaPvp; total: number; amostra: number; linhas: MetaLinha[] }
export interface LadderLinha { posicao: number; nick: string; pontos: number; winrate: number; partidas: number; rotulo: string }
export interface Ladder { temporada: string; total: number; linhas: LadderLinha[] }
export interface FaixaPremio { de: number; ate: number; gemas: number; vagas: number }
export interface MensalLinha { posicao: number; nick: string; pontos: number; gemas: number }
export interface Mensal { mes: string; situacao: string; premiados: number; gemas: number; usdtPorGema: number | null; faixas: FaixaPremio[]; linhas: MensalLinha[] }

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const num = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
export const int = (v: unknown, min: number, max: number) => { const n = num(v, min, max); return n !== null && Number.isInteger(n) ? n : null; };
export const txt = (v: unknown, max = 40) => typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, max) : '';
export const TIPO = /^[A-Z]{3,12}$/;

export function sanitizeMeta(raw: unknown, faixa: FaixaPvp): Meta | null {
  if (!isRecord(raw) || !Array.isArray(raw.linhas)) return null;
  const linhas = raw.linhas.slice(0, 400).flatMap((l): MetaLinha[] => {
    if (!isRecord(l)) return [];
    const id = int(l.id, 1, 1e7), nome = txt(l.nome, 60), partidas = int(l.partidas, 0, 1e12), winrate = num(l.winrate, 0, 1);
    if (id === null || !nome || partidas === null || winrate === null) return [];
    return [{id, nome, looktype: int(l.looktype, 1, 1e7), tipos: (Array.isArray(l.tipos) ? l.tipos.slice(0, 3) : []).filter((t): t is string => typeof t === 'string' && TIPO.test(t)),
      partidas, winrate, sobrevivencia: num(l.sobrevivencia, 0, 1), danoPorEntrada: num(l.danoPorEntrada, 0, 1e12), abatesPorEntrada: num(l.abatesPorEntrada, 0, 1e6)}];
  });
  return {temporada: txt(raw.temporada, 20), faixa, total: int(raw.total, 0, 1e6) ?? linhas.length, amostra: int(raw.amostra, 0, 1e13) ?? 0, linhas};
}
export function sanitizeLadder(raw: unknown): Ladder | null {
  if (!isRecord(raw) || !Array.isArray(raw.linhas)) return null;
  const linhas = raw.linhas.slice(0, 100).flatMap((l): LadderLinha[] => {
    if (!isRecord(l)) return [];
    const posicao = int(l.posicao, 1, 1e7), pontos = num(l.pontos, -1e7, 1e8);
    return posicao === null || pontos === null ? [] : [{posicao, nick: txt(l.nick), pontos, winrate: num(l.winrate, 0, 1) ?? 0, partidas: int(l.partidas, 0, 1e9) ?? 0, rotulo: txt(l.rotulo, 20)}];
  });
  return {temporada: txt(raw.temporada, 20), total: int(raw.total, 0, 1e8) ?? 0, linhas};
}
export function sanitizeMensal(raw: unknown): Mensal | null {
  if (!isRecord(raw) || !Array.isArray(raw.linhas) || !Array.isArray(raw.faixas)) return null;
  const faixas = raw.faixas.slice(0, 10).flatMap((f): FaixaPremio[] => {
    if (!isRecord(f)) return [];
    const de = int(f.de, 1, 1e6), ate = int(f.ate, 1, 1e6), gemas = num(f.gemas, 0, 1e10), vagas = int(f.vagas, 0, 1e6);
    return de === null || ate === null || gemas === null || ate < de ? [] : [{de, ate, gemas, vagas: vagas ?? ate - de + 1}];
  });
  const linhas = raw.linhas.slice(0, 5000).flatMap((l): MensalLinha[] => {
    if (!isRecord(l)) return [];
    const posicao = int(l.posicao, 1, 1e6), pontos = num(l.pontos, -1e7, 1e9);
    return posicao === null || pontos === null ? [] : [{posicao, nick: txt(l.nick), pontos, gemas: num(l.gemas, 0, 1e10) ?? 0}];
  });
  return {mes: txt(raw.mes, 10), situacao: txt(raw.situacao, 20), premiados: int(raw.premiados, 0, 1e6) ?? 0, gemas: num(raw.gemas, 0, 1e12) ?? 0, usdtPorGema: num(raw.usdtPorGema, 0, 100), faixas, linhas};
}

/** Limite inferior de Wilson (95%) da taxa de vitória: amostra pequena não passa na frente de amostra grande. */
export function wilson(winrate: number, n: number): number {
  if (n <= 0) return 0;
  const z = 1.96, z2 = z * z, p = winrate;
  return (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
}
export interface MetaRank extends MetaLinha { usoPos: number; forca: number }
/** Mais usados (posição por uso) e força = Wilson da taxa de vitória. Ordem: mais fortes primeiro. */
export function rankMeta(meta: Meta, minPartidas = 500): MetaRank[] {
  return meta.linhas.map((l, i) => ({...l, usoPos: i + 1, forca: wilson(l.winrate, l.partidas)}))
    .filter(l => l.partidas >= minPartidas).sort((a, b) => b.forca - a.forca || b.partidas - a.partidas);
}
/** Tipos mais presentes no meta (peso = partidas), em fração do total. */
export function tiposDoMeta(meta: Meta, top = 40): {tipo: string; parte: number}[] {
  const soma = new Map<string, number>();
  let total = 0;
  for (const l of meta.linhas.slice(0, top)) for (const t of l.tipos) { soma.set(t, (soma.get(t) ?? 0) + l.partidas); total += l.partidas; }
  return [...soma].map(([tipo, v]) => ({tipo, parte: total ? v / total : 0})).sort((a, b) => b.parte - a.parte);
}
/** Meta resumido para o cartão da ficha (top 300 por uso). */
export function fichaMeta(meta: Meta): FichaMeta {
  const especies = Object.create(null) as FichaMeta['especies']; // nomes vêm do servidor: sem protótipo ("__proto__" vira chave comum)
  meta.linhas.slice(0, 300).forEach((l, i) => { const k = nomeChave(l.nome); if (!Object.hasOwn(especies, k)) especies[k] = [i + 1, Math.round(l.winrate * 1000) / 1000, l.partidas]; });
  return {total: meta.total, especies};
}

// ---- metas de ranking ----
export interface RankingResumo {
  mensal: {mes: string; situacao: string; premiados: number; gemas: number; usdtPorGema: number | null; faixas: FaixaPremio[]; cortes: Corte[]} | null;
  ladder: {temporada: string; total: number; cortes: Corte[]; top: LadderLinha[]} | null;
  /** posição de um nick no último mês fechado (busca exata, sem diferenciar maiúsculas) */
  eu: MensalLinha | null;
}
export interface Corte { alvo: number; pontos: number | null; gemas: number | null }
/** PR (ou pontos do mês) de quem está em cada posição-alvo; null se a lista não chega lá. */
export function cortes(linhas: readonly {posicao: number; pontos: number}[], alvos: readonly number[], faixas: readonly FaixaPremio[] = []): Corte[] {
  // último colocado até a posição-alvo (empates repetem a posição); null se a lista nem chega perto
  const corte = (alvo: number) => { let m: {posicao: number; pontos: number} | null = null; for (const l of linhas) if (l.posicao <= alvo && (!m || l.posicao >= m.posicao)) m = l; return m && alvo - m.posicao < 50 ? m.pontos : null; };
  return alvos.map(alvo => ({alvo, pontos: corte(alvo), gemas: faixas.find(f => alvo >= f.de && alvo <= f.ate)?.gemas ?? null}));
}
/** A derrota cobra 70% do que a vitória paga: abaixo de 0,7/1,7 ≈ 41,2% de vitórias o PR cai. */
export const PERDA = 0.7;
export const EMPATE = PERDA / (1 + PERDA);
export interface PlanoPr { porPartida: number; partidas: number | null; vitorias: number | null; empate: number }
/** Quantas partidas/vitórias para subir `falta` pontos com `ganho` por vitória e a taxa de vitória `winrate`. */
export function planoPr(falta: number, ganho: number, winrate: number): PlanoPr {
  const porPartida = ganho * (winrate - (1 - winrate) * PERDA);
  if (falta <= 0) return {porPartida, partidas: 0, vitorias: 0, empate: EMPATE};
  if (porPartida <= 0) return {porPartida, partidas: null, vitorias: null, empate: EMPATE};
  const partidas = Math.ceil(falta / porPartida);
  return {porPartida, partidas, vitorias: Math.ceil(partidas * winrate), empate: EMPATE};
}

// ---- equipe ----
export type IVs = Record<'hp' | 'atk' | 'def' | 'spAtk' | 'spDef' | 'spd', number | null>;
export interface MeuPokemon { chave: string; nome: string; nivel: number; tipos: string[]; ivs: IVs; potencia: number | null; equipe: boolean }
export type Colecao = {estado: 'sem-extensao' | 'sem-jogo'} | {estado: 'ok'; pokemons: MeuPokemon[]};
export interface Escolha { pokemon: MeuPokemon; nota: number; motivos: string[]; meta: MetaRank | null }
export interface Sugestao { equipe: Escolha[]; banco: Escolha[]; conseguir: MetaRank[]; upar: Escolha[] }
export const NIVEL_PVP = 150; // acima disso o nível é comprimido no PvP (300 luta como 205)
/** Nível efetivo no PvP: acima de 150 conta ~37% (300 → 205). */
export const nivelEfetivo = (nivel: number) => nivel <= NIVEL_PVP ? nivel : NIVEL_PVP + (nivel - NIVEL_PVP) * (55 / 150);
const n32 = (v: number | null) => v === null ? 0.5 : Math.min(1, Math.max(0, (v - 1) / 31));
/** IVs para o tabuleiro: HP ×1,5, o maior ataque, defesas, SPD e potência. 0–1. */
export function ivPvp(p: MeuPokemon): number {
  const pot = [0, 0, 0.05, 0.10, 0.25, 1][p.potencia ?? 1] ?? 0;
  return 0.27 * n32(p.ivs.hp) + 0.3 * Math.max(n32(p.ivs.atk), n32(p.ivs.spAtk)) + 0.18 * (n32(p.ivs.def) + n32(p.ivs.spDef)) / 2 + 0.1 * n32(p.ivs.spd) + 0.15 * pot;
}
/**
 * Equipe de até 5: nota = força da espécie no meta (45%), IVs para PvP (30%) e nível efetivo (25%); tipos repetidos perdem 15% por
 * tipo em comum com quem já entrou (cobre mais do tabuleiro). `conseguir`: as espécies mais fortes do meta que você não tem.
 */
export function sugerirEquipe(colecao: readonly MeuPokemon[], ranking: readonly MetaRank[], tamanho = 5): Sugestao {
  const porNome = new Map(ranking.map(r => [nomeChave(r.nome), r]));
  const melhorForca = ranking[0]?.forca ?? 0.55;
  const notas = colecao.map((p): Escolha => {
    const meta = porNome.get(nomeChave(p.nome)) ?? null;
    const forca = meta ? Math.min(1, Math.max(0, (meta.forca - 0.42) / Math.max(0.01, melhorForca - 0.42))) : 0.3;
    const nivel = Math.min(1, nivelEfetivo(p.nivel) / 205);
    const iv = ivPvp(p);
    const motivos: string[] = [];
    if (meta) motivos.push(`${(Math.round(meta.winrate * 1000) / 10).toLocaleString('pt-BR')}% de vitórias no ranqueado (${meta.usoPos}º mais usado)`);
    else motivos.push('Pouco usado no ranqueado: sem dados confiáveis');
    if (iv >= 0.7) motivos.push('IVs fortes para o tabuleiro'); else if (iv < 0.4) motivos.push('IVs fracos para o tabuleiro');
    if (p.nivel < NIVEL_PVP) motivos.push(`Nível ${p.nivel}: upar até ${NIVEL_PVP} rende muito`);
    return {pokemon: p, nota: Math.round((0.45 * forca + 0.3 * iv + 0.25 * nivel) * 100), motivos, meta};
  }).sort((a, b) => b.nota - a.nota || b.pokemon.nivel - a.pokemon.nivel);
  const equipe: Escolha[] = [];
  const resto = [...notas];
  while (equipe.length < tamanho && resto.length) {
    let melhor = 0, valor = -1;
    resto.forEach((c, i) => {
      const repetidos = c.pokemon.tipos.filter(t => equipe.some(e => e.pokemon.tipos.includes(t))).length;
      const v = c.nota * Math.pow(0.85, repetidos);
      if (v > valor) { valor = v; melhor = i; }
    });
    equipe.push(resto.splice(melhor, 1)[0]!);
  }
  const tenho = new Set(colecao.map(p => nomeChave(p.nome)));
  const conseguir = ranking.filter(r => !tenho.has(nomeChave(r.nome))).slice(0, 8);
  const upar = equipe.filter(e => e.pokemon.nivel < NIVEL_PVP).sort((a, b) => a.pokemon.nivel - b.pokemon.nivel);
  return {equipe, banco: resto.slice(0, 5), conseguir, upar};
}
