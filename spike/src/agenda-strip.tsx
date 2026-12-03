import { useEffect, useState } from 'react';
import { AGENDA, proximosEventos, quando, type AgendaTipo } from '../domain/agenda';
import { restante } from '../domain/deadlines';
import { Icon, icons } from './icons';

/** Próximos eventos fixos do jogo (horário de Brasília) e o sino de cada um: aviso no PC 1 h antes. */
export function AgendaStrip({active}: {active: boolean}) {
  const [on, setOn] = useState<AgendaTipo[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [all, setAll] = useState(false);
  useEffect(() => { let alive = true; void window.pokehub.agenda.get().then(r => { if (alive && r.ok) setOn(r.data); }).catch(() => undefined); return () => { alive = false; }; }, []);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, [active]);
  if (!active) return null;
  const toggle = (tipo: AgendaTipo) => {
    if (!on) return;
    const next = on.includes(tipo) ? on.filter(t => t !== tipo) : [...on, tipo];
    setOn(next);
    void window.pokehub.agenda.set(next).then(r => { if (r.ok) setOn(r.data); }).catch(() => undefined);
  };
  const eventos = proximosEventos(now);
  const shown = all ? eventos : eventos.slice(0, 4);
  return <section className="dl ag" aria-label="Agenda do jogo">
    <h3><Icon d={icons.calendar}/>Agenda do jogo<button className="ag-more" onClick={() => setAll(v => !v)} aria-expanded={all}>{all ? 'Menos' : `Todos (${eventos.length})`}</button></h3>
    <ul>{shown.map(e => { const ligado = on?.includes(e.tipo) ?? false; const agora = !e.diaTodo && e.em - now <= 3_600_000; return <li key={e.tipo} data-u={agora ? 'agora' : e.em - now <= 6 * 3_600_000 ? 'perto' : 'ok'} title={`${AGENDA[e.tipo].quando} (Brasília) · ${e.detalhe}`}>
      <span className="dl-nome"><b>{e.nome}</b><small>{quando(e, now)}{e.diaTodo ? '' : ` · em ${restante(e.em, now)}`}</small></span>
      <button className="icon ag-bell" aria-pressed={ligado} disabled={!on} aria-label={`${ligado ? 'Desligar' : 'Ligar'} aviso: ${e.nome}`} title={ligado ? 'Aviso no PC ligado (1 h antes)' : 'Avisar no PC 1 h antes'} onClick={() => toggle(e.tipo)}><Icon d={ligado ? icons.bell : icons.bellOff}/></button>
    </li>; })}</ul>
    {all && <p className="side-foot">Horários de Brasília pelo guia da comunidade (pokeidle.blog.br, conferido com a wiki do jogo em 30/11/2026). Campeonatos: o guia dá só o dia.</p>}
  </section>;
}
