/*
 * Agenda do jogo (ver domain/agenda.ts): confere a cada minuto e avisa 1 h antes de cada evento ligado (dia inteiro: às 10:00 do dia).
 * Só relógio, nada lido da conta. Escolhas e avisos já dados ficam em `agenda.json` (cada ocorrência avisa uma vez).
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { AGENDA, AGENDA_PADRAO, avisosDevidos, isAgendaTipo, quando, type AgendaTipo } from '../domain/agenda';

export const AGENDA_TICK_MS = 60_000;
export function createAgenda(deps: {file: string; notify: (title: string, body: string) => void; now?: () => number}) {
  const now = deps.now ?? Date.now;
  let on = new Set<AgendaTipo>(AGENDA_PADRAO), feitos = new Set<string>();
  try {
    const raw = JSON.parse(readFileSync(deps.file, 'utf8')) as {on?: unknown; feitos?: unknown};
    if (Array.isArray(raw.on)) on = new Set(raw.on.filter(isAgendaTipo));
    if (Array.isArray(raw.feitos)) feitos = new Set(raw.feitos.filter((k): k is string => typeof k === 'string' && k.length < 60).slice(-200));
  } catch { /* primeira vez: padrão */ }
  const save = () => { try { writeFileSync(`${deps.file}.tmp`, JSON.stringify({on: [...on], feitos: [...feitos]})); renameSync(`${deps.file}.tmp`, deps.file); } catch { /* só não lembra entre reinícios */ } };
  let timer: ReturnType<typeof setInterval> | undefined;
  const tick = () => {
    const t = now(), devidos = avisosDevidos(t, on, feitos);
    if (!devidos.length) return;
    for (const {key, e} of devidos) { feitos.add(key); deps.notify(`${AGENDA[e.tipo].nome} · ${quando(e, t)}`, e.detalhe); }
    feitos = new Set([...feitos].filter(k => Number(k.split('|')[1]) > t - 3 * 86_400_000)); // a chave leva o instante do evento
    save();
  };
  return {
    start() { clearInterval(timer); timer = setInterval(tick, AGENDA_TICK_MS); tick(); },
    stop() { clearInterval(timer); },
    get: (): AgendaTipo[] => [...on],
    /** Quais eventos avisam. Lança para entrada inválida. */
    set(value: unknown): AgendaTipo[] {
      if (!Array.isArray(value) || value.length > 20 || !value.every(isAgendaTipo)) throw new Error('Preferência inválida');
      on = new Set(value);
      save();
      return [...on];
    },
    tick,
  };
}
