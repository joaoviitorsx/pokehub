// Tabela de tipos (padrão dos jogos principais, geração 6+). A do PokeIdle não é pública: o guia da comunidade diz que ela "vale nos
// dois sentidos, amplificada" (super efetivo ×2,5, resistido ×0,33), então aqui só importa a direção (fraco, neutro, resiste). Puro.

const T = ['NORMAL', 'FIRE', 'WATER', 'ELECTRIC', 'GRASS', 'ICE', 'FIGHTING', 'POISON', 'GROUND', 'FLYING', 'PSYCHIC', 'BUG', 'ROCK', 'GHOST', 'DRAGON', 'DARK', 'STEEL', 'FAIRY'] as const;
export type Tipo = typeof T[number];
export const TIPOS_LISTA: readonly Tipo[] = T;
// atacante → [super efetivo contra, pouco efetivo contra, sem efeito contra]
const R: Record<Tipo, [string, string, string]> = {
  NORMAL: ['', 'ROCK STEEL', 'GHOST'],
  FIRE: ['GRASS ICE BUG STEEL', 'FIRE WATER ROCK DRAGON', ''],
  WATER: ['FIRE GROUND ROCK', 'WATER GRASS DRAGON', ''],
  ELECTRIC: ['WATER FLYING', 'ELECTRIC GRASS DRAGON', 'GROUND'],
  GRASS: ['WATER GROUND ROCK', 'FIRE GRASS POISON FLYING BUG DRAGON STEEL', ''],
  ICE: ['GRASS GROUND FLYING DRAGON', 'FIRE WATER ICE STEEL', ''],
  FIGHTING: ['NORMAL ICE ROCK DARK STEEL', 'POISON FLYING PSYCHIC BUG FAIRY', 'GHOST'],
  POISON: ['GRASS FAIRY', 'POISON GROUND ROCK GHOST', 'STEEL'],
  GROUND: ['FIRE ELECTRIC POISON ROCK STEEL', 'GRASS BUG', 'FLYING'],
  FLYING: ['GRASS FIGHTING BUG', 'ELECTRIC ROCK STEEL', ''],
  PSYCHIC: ['FIGHTING POISON', 'PSYCHIC STEEL', 'DARK'],
  BUG: ['GRASS PSYCHIC DARK', 'FIRE FIGHTING POISON FLYING GHOST STEEL FAIRY', ''],
  ROCK: ['FIRE ICE FLYING BUG', 'FIGHTING GROUND STEEL', ''],
  GHOST: ['PSYCHIC GHOST', 'DARK', 'NORMAL'],
  DRAGON: ['DRAGON', 'STEEL', 'FAIRY'],
  DARK: ['PSYCHIC GHOST', 'FIGHTING DARK FAIRY', ''],
  STEEL: ['ICE ROCK FAIRY', 'FIRE WATER ELECTRIC STEEL', ''],
  FAIRY: ['FIGHTING DRAGON DARK', 'FIRE POISON STEEL', ''],
};
const CHART = new Map<string, number>();
for (const atk of T) R[atk].forEach((list, i) => { for (const def of list.split(' ').filter(Boolean)) CHART.set(`${atk}>${def}`, [2, 0.5, 0][i]!); });
export const isTipo = (v: unknown): v is Tipo => typeof v === 'string' && (T as readonly string[]).includes(v);
/** Multiplicador padrão do golpe `atk` contra um Pokémon com os tipos `def` (1 para tipo desconhecido). */
export function efetividade(atk: string, def: readonly string[]): number {
  return def.reduce((m, d) => m * (CHART.get(`${atk}>${d}`) ?? 1), 1);
}
/** Melhor multiplicador de um Pokémon atacando com os próprios tipos (golpes do tipo dele, como o boss e o PvP fazem). */
export const melhorContra = (atacante: readonly string[], def: readonly string[]) => atacante.length ? Math.max(...atacante.map(t => efetividade(t, def))) : 1;
