// Início do app do celular: resumo do dia (contas no ar, capturas, shiny, alertas) e um cartão por conta com estado, última captura,
// números de hoje e atalhos grandes (Jogo, Caçar, Capturas). Tudo com o que o app já recebe (SSE de estado, capturas e alertas): nada novo do PC.
import type { CSSProperties } from 'react';
import { STATE_TEXT, type Account } from './api';
import { LastCapture } from './captures-ui';
import type { RemoteAlert, RemoteCapture } from './r3-types';

export type Sub = 'hunt' | 'jogo' | 'capturas';
const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const TONE: Record<string, 'ok' | 'wait' | 'bad'> = {ready: 'ok', loading: 'wait', suspended: 'wait', offline: 'bad', auth_required: 'bad', error: 'bad'};

export function Home({accounts, captures, alerts, down, now, onOpen}: {accounts: Account[]; captures: readonly RemoteCapture[]; alerts: readonly RemoteAlert[]; down: ReadonlySet<string>; now: number; onOpen: (id: string, sub: Sub) => void}) {
  const today = localDay(new Date(now).toISOString());
  const caps = captures.filter(c => localDay(c.at) === today), alertsToday = alerts.filter(a => localDay(a.at) === today);
  const ready = accounts.filter(a => !a.suspended && a.state === 'ready').length;
  const hour = new Date(now).getHours(), hello = hour < 5 ? 'Boa madrugada' : hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const problem = accounts.filter(a => !a.suspended && TONE[a.state] === 'bad').length;
  return <>
    <section className="hero" aria-label="Resumo de hoje">
      <p className="hero-hi">{hello}! {accounts.length === 0 ? 'Aguardando as contas do PC.' : problem ? `${problem} conta${problem > 1 ? 's' : ''} precisa${problem > 1 ? 'm' : ''} de atenção.` : 'Tudo rodando.'}</p>
      <dl className="hero-stats">
        <div data-tone={problem ? 'bad' : 'ok'}><dt>No ar</dt><dd>{ready}<small>/{accounts.length}</small></dd></div>
        <div><dt>Capturas hoje</dt><dd>{caps.length}</dd></div>
        <div data-tone={caps.some(c => c.shiny) ? 'gold' : undefined}><dt>Shiny hoje</dt><dd>{caps.filter(c => c.shiny).length}</dd></div>
        <div><dt>Alertas hoje</dt><dd>{alertsToday.length}</dd></div>
      </dl>
    </section>
    <h2 className="sect">Suas contas</h2>
    {accounts.length === 0 ? <section className="card"><p className="muted" role="status">Nenhuma conta ainda.</p></section> : <ul className="acards">{accounts.map(a => {
      const state = a.suspended ? 'suspended' : a.state, mine = caps.filter(c => c.profileId === a.id), last = captures.find(c => c.profileId === a.id);
      return <li key={a.id} className="acard" style={{'--c': a.color} as CSSProperties} data-tone={TONE[state] ?? 'wait'}>
        <button className="acard-head" onClick={() => onOpen(a.id, 'hunt')} aria-label={`Abrir ${a.label}`}>
          <i className="gem" style={{background: a.color}}/>
          <span className="acard-name"><strong>{a.label}{down.has(a.id) && <i className="down-dot" role="img" aria-label="Conta caiu" title="Conta caiu"/>}</strong>{last ? <LastCapture c={last}/> : <small className="muted">Sem capturas recentes</small>}</span>
          <span className="pill" data-tone={TONE[state] ?? 'wait'}>{STATE_TEXT[state] ?? 'Iniciando'}</span>
        </button>
        <div className="acard-stats"><span><b>{mine.length}</b> capturas hoje</span><span data-gold={mine.some(c => c.shiny) || undefined}><b>{mine.filter(c => c.shiny).length}</b> shiny</span></div>
        <div className="acard-go" role="group" aria-label={`Atalhos de ${a.label}`}>
          <button onClick={() => onOpen(a.id, 'jogo')}>Jogo</button><button onClick={() => onOpen(a.id, 'hunt')}>Caçar</button><button onClick={() => onOpen(a.id, 'capturas')}>Capturas</button>
        </div>
      </li>;
    })}</ul>}
  </>;
}
