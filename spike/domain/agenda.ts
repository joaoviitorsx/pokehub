// Agenda fixa do jogo (horário de Brasília, UTC−3 o ano todo desde 2019). Fonte: guias do pokeidle.blog.br conferidos com a wiki
// do jogo em 30/11/2026 (PvP e bosses). Não lê nada da conta. Puro.

const BRT_MS = -3 * 3_600_000;
export type AgendaTipo = 'guerra' | 'boss' | 'showdown' | 'raid' | 'raid-inscricao' | 'ladder' | 'amador' | 'mundial';
export interface Evento { tipo: AgendaTipo; nome: string; detalhe: string; em: number; /** só o dia é conhecido (sem horário) */ diaTodo: boolean }
export const AGENDA: Record<AgendaTipo, {nome: string; detalhe: string; quando: string}> = {
  guerra: {nome: 'Guerra de Guildas', detalhe: 'Guild registrada. Bônus de XP e loot para o time; diamante para as 8 primeiras do mês.', quando: 'todo dia, 19:00'},
  boss: {nome: 'Troca dos prêmios dos bosses', detalhe: 'Os prêmios raros andam um boss por dia na trinca de cada região.', quando: 'todo dia, 18:00'},
  showdown: {nome: 'Showdown', detalhe: 'Treinador nível 100+. Prêmio: 100 / 50 / 30 diamantes.', quando: 'quarta, 21:00'},
  raid: {nome: 'Raid Gigantamax', detalhe: 'Até 5 Pokémon, travados às 20:00. Não precisa estar online.', quando: 'segunda, 20:00'},
  'raid-inscricao': {nome: 'Inscrição do Raid fecha', detalhe: '1 Bronze Boss Token, de terça 12:00 até segunda 16:00.', quando: 'segunda, 16:00'},
  ladder: {nome: 'Reset da ladder semanal', detalhe: 'Todos voltam a 0 PR. Prêmio da semana só para quem jogou nas últimas 24 h.', quando: 'sábado, 23:59'},
  amador: {nome: 'Campeonato Amador', detalhe: 'Treinador nível 100+. Prêmio: 5.000 / 2.500 / 1.000 Gemas.', quando: 'dia 15'},
  mundial: {nome: 'Campeonato Mundial', detalhe: 'Treinador nível 300+. Prêmio: 20.000 / 10.000 / 5.000 Gemas.', quando: 'último dia do mês'},
};
export const AGENDA_TIPOS = Object.keys(AGENDA) as AgendaTipo[];
/** Avisos ligados de fábrica: os semanais/mensais. Os diários (guerra, bosses) ficam a critério do usuário. */
export const AGENDA_PADRAO: AgendaTipo[] = ['showdown', 'raid', 'raid-inscricao', 'ladder', 'amador', 'mundial'];
export const isAgendaTipo = (v: unknown): v is AgendaTipo => typeof v === 'string' && (AGENDA_TIPOS as string[]).includes(v);

/** Data/hora de Brasília → epoch ms. */
const brt = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m, d, h, min) - BRT_MS;
/** Campos do relógio de Brasília para um instante. */
const campos = (now: number) => { const t = new Date(now + BRT_MS); return {y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), dow: t.getUTCDay()}; };
const DIA = 86_400_000;

function diario(now: number, h: number, min: number): number {
  const {y, m, d} = campos(now);
  const hoje = brt(y, m, d, h, min);
  return hoje > now ? hoje : hoje + DIA;
}
function semanal(now: number, dow: number, h: number, min: number): number {
  const {y, m, d, dow: hoje} = campos(now);
  const t = brt(y, m, d + ((dow - hoje + 7) % 7), h, min);
  return t > now ? t : t + 7 * DIA;
}
/** Próximo dia `dia` do mês (dia 0 = último dia), começando à meia-noite; vale enquanto o dia não acabou. */
function mensal(now: number, dia: number): number {
  const {y, m} = campos(now);
  for (let k = 0; k < 3; k++) {
    const inicio = dia === 0 ? brt(y, m + k + 1, 0) : brt(y, m + k, dia);
    if (inicio + DIA > now) return inicio;
  }
  return brt(y, m + 3, dia);
}
/** Próximo reset da ladder (sábado 23:59). */
export const proximoReset = (now: number) => semanal(now, 6, 23, 59);

/** A próxima ocorrência de cada evento, em ordem. Eventos de dia inteiro aparecem durante o próprio dia. */
export function proximosEventos(now: number): Evento[] {
  const em: Record<AgendaTipo, [number, boolean]> = {
    guerra: [diario(now, 19, 0), false], boss: [diario(now, 18, 0), false], showdown: [semanal(now, 3, 21, 0), false],
    raid: [semanal(now, 1, 20, 0), false], 'raid-inscricao': [semanal(now, 1, 16, 0), false], ladder: [proximoReset(now), false],
    amador: [mensal(now, 15), true], mundial: [mensal(now, 0), true],
  };
  return AGENDA_TIPOS.map(tipo => ({tipo, nome: AGENDA[tipo].nome, detalhe: AGENDA[tipo].detalhe, em: em[tipo][0], diaTodo: em[tipo][1]})).sort((a, b) => a.em - b.em);
}
/** Quando avisar: 1 h antes; evento de dia inteiro, às 10:00 do dia. */
export const avisoEm = (e: Evento) => e.diaTodo ? e.em + 10 * 3_600_000 : e.em - 3_600_000;
/** Avisos que cabem agora (uma vez por ocorrência: a chave leva o instante do evento). */
export function avisosDevidos(now: number, ligados: ReadonlySet<string>, feitos: ReadonlySet<string>): {key: string; e: Evento}[] {
  return proximosEventos(now).flatMap(e => {
    const key = `${e.tipo}|${e.em}`;
    return ligados.has(e.tipo) && !feitos.has(key) && now >= avisoEm(e) && now < (e.diaTodo ? e.em + DIA : e.em) ? [{key, e}] : [];
  });
}
/** "hoje 19:00", "qua 21:00", "15/12". */
export function quando(e: Evento, now: number): string {
  const c = campos(e.em), n = campos(now);
  if (e.diaTodo) return c.d === n.d && c.m === n.m ? 'hoje' : `${String(c.d).padStart(2, '0')}/${String(c.m + 1).padStart(2, '0')}`;
  const t = new Date(e.em + BRT_MS), hora = `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
  const amanha = campos(now + DIA);
  const dia = c.d === n.d && c.m === n.m ? 'hoje' : c.d === amanha.d && c.m === amanha.m ? 'amanhã' : ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][c.dow]!;
  return `${dia} ${hora}`;
}
