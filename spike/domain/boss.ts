// "Pronto para o boss?": nível de cada região de boss e a penalidade de equipe. Fonte: guia de bosses do pokeidle.blog.br conferido
// com a wiki do jogo em 30/11/2026 (o mesmo nível vale para o treinador entrar e para o boss lutar). Puro.

export const BOSSES = [
  {regiao: 'Kanto', trinca: 'Articuno, Moltres, Zapdos', nivel: 300},
  {regiao: 'Johto', trinca: 'Suicune, Entei, Raikou', nivel: 650},
  {regiao: 'Hoenn', trinca: 'Groudon, Kyogre, Rayquaza', nivel: 3_100},
  {regiao: 'Sinnoh', trinca: 'Dialga, Palkia, Giratina', nivel: 9_750},
  {regiao: 'Unova', trinca: 'Reshiram, Zekrom, Kyurem', nivel: 22_700},
  {regiao: 'Kalos', trinca: 'Xerneas, Yveltal, Zygarde', nivel: 44_050},
  {regiao: 'Alola', trinca: 'Solgaleo, Lunala, Necrozma', nivel: 75_900},
  {regiao: 'Galar', trinca: 'Zacian e Zamazenta coroados, Eternatus', nivel: 120_350},
  {regiao: 'Paldea', trinca: 'Okidogi, Munkidori, Fezandipiti', nivel: 179_500},
] as const;
/**
 * Dano que o boss causa em você conforme quantos da equipe estão no nível dele: 5+ ×1, 4 ×3, 3 ×9, 1 ×81 e até ×243 (guia).
 * O guia não lista 2: ×27 segue a mesma progressão (×3 por Pokémon a menos), por isso sai como estimativa.
 */
export function penalidade(noNivel: number): {mult: number; estimada: boolean} {
  const n = Math.max(0, Math.min(5, Math.floor(noNivel)));
  return {mult: n === 0 ? 243 : 3 ** (5 - n), estimada: n === 2};
}
export interface Prontidao { regiao: string; trinca: string; nivel: number; noNivel: number; mult: number; estimada: boolean; faltam: {nome: string; nivel: number}[] }
/** Para cada região: quantos do time estão no nível do boss, o multiplicador de dano e quem falta upar (os mais perto primeiro). */
export function prontidao(time: readonly {nome: string; nivel: number}[]): Prontidao[] {
  return BOSSES.map(b => {
    const noNivel = time.filter(p => p.nivel >= b.nivel).length;
    const {mult, estimada} = penalidade(noNivel);
    const faltam = time.filter(p => p.nivel < b.nivel).sort((a, b2) => b2.nivel - a.nivel).slice(0, Math.max(0, 5 - noNivel)).map(p => ({nome: p.nome, nivel: p.nivel}));
    return {regiao: b.regiao, trinca: b.trinca, nivel: b.nivel, noNivel, mult, estimada, faltam};
  });
}
