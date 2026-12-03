// Aba "Contas": um cartão por conta com o que o PokéHub já lê (estado da sessão, ouro e estoque baixo, capturas de hoje, próximo prazo
// de bônus) e o PvP do personagem no tracker público. Nada novo é lido do jogo; atualiza a cada minuto só com a aba aberta.
import { useEffect, useState, type CSSProperties } from 'react';
import type { Profile } from '../domain/profiles';
import type { Capture } from '../domain/captures';
import { deadlineTitle, restante, urgencia, type Deadline } from '../domain/deadlines';
import { nickOk, tierNome, type Jogador } from '../domain/pvp-tracker';
import { El, Icon, icons } from './icons';

type StockAll = Extract<Awaited<ReturnType<typeof window.pokehub.stock.get>>, {ok: true}>['data']['all'];
const compact = new Intl.NumberFormat('pt-BR', {notation: 'compact', maximumFractionDigits: 1});
const full = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 0});
const ESTADO: Record<string, [string, string]> = {ready: ['Online', 'ok'], loading: ['Carregando', 'wait'], auth_required: ['Deslogada', 'bad'], offline: ['Offline', 'bad'], error: ['Erro', 'bad'], suspended: ['Suspensa', 'wait']};
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const diaLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function ContasPanel({profiles, states, active, onPick}: {profiles: Profile[]; states: Record<string, string>; active: boolean; onPick: (id: string) => void}) {
  const [stock, setStock] = useState<StockAll>({});
  const [prazos, setPrazos] = useState<Record<string, Deadline[]>>({});
  const [caps, setCaps] = useState<Capture[]>([]);
  const [pvp, setPvp] = useState<Record<string, Jogador | null>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const load = async () => {
      setNow(Date.now());
      const [s, d, c] = await Promise.all([window.pokehub.stock.get().catch(() => null), window.pokehub.deadlines.get().catch(() => null), window.pokehub.captures.list({limit: 1000}).catch(() => null)]);
      if (!alive) return;
      if (s?.ok) setStock(s.data.all);
      if (d?.ok) setPrazos(d.data);
      if (c?.ok) setCaps(c.data);
      for (const p of profiles) { // um nick por vez; o serviço guarda 2 min em cache
        if (!alive || !nickOk(p.characterName)) continue;
        const r = await window.pokehub.pvp.jogador(p.characterName).catch(() => null);
        if (alive && r?.ok) setPvp(old => ({...old, [p.id]: r.data}));
      }
    };
    void load();
    const t = window.setInterval(() => void load(), 60_000);
    const offStock = window.pokehub.stock.onChanged(all => { if (alive) setStock(all); });
    const offPrazo = window.pokehub.deadlines.onChanged(all => { if (alive) setPrazos(all); });
    return () => { alive = false; clearInterval(t); offStock(); offPrazo(); };
  }, [active, profiles]);
  if (!active) return null;
  const dia = hoje();
  const totalOuro = profiles.reduce((s, p) => s + (stock[p.id]?.stock.gold ?? 0), 0);
  const capsHoje = caps.filter(c => diaLocal(c.at) === dia);
  return <div className="side-body contas">
    <div className="ct-total"><span><small>Ouro total</small><b>{totalOuro ? compact.format(totalOuro) : '—'}</b></span><span><small>Capturas hoje</small><b>{full.format(capsHoje.length)}</b></span><span><small>Shiny hoje</small><b>{full.format(capsHoje.filter(c => c.shiny).length)}</b></span></div>
    <ul className="ct-list">{profiles.map(p => {
      const st = states[p.id] ?? 'loading', [estado, tom] = ESTADO[st] ?? ['Iniciando', 'wait'];
      const s = stock[p.id], mine = capsHoje.filter(c => c.profileId === p.id), shiny = mine.filter(c => c.shiny).length;
      const prazo = (prazos[p.id] ?? []).filter(d => d.ate > now).sort((a, b) => a.ate - b.ate)[0];
      const j = pvp[p.id], rank = j?.rank;
      return <li key={p.id} className="ct-card" style={{'--c': p.colorToken} as CSSProperties}>
        <button className="ct-head" onClick={() => onPick(p.id)} title={`Ver ${p.label} na aba Caçar`}>
          <El color={p.colorToken}/><span className="ct-name"><strong>{p.label}</strong><small>{p.characterName || 'sem nick no perfil'}</small></span>
          <i className="ct-state" data-t={tom}>{estado}</i>
        </button>
        <dl className="ct-stats">
          <div><dt>Ouro</dt><dd>{s?.stock.gold != null ? compact.format(s.stock.gold) : '—'}</dd></div>
          <div><dt>Capturas</dt><dd>{full.format(mine.length)}{shiny ? <small className="ct-shiny"> ✨{shiny}</small> : null}</dd></div>
          <div><dt>PR{rank?.posicao ? ` · ${full.format(rank.posicao)}º` : ''}</dt><dd title={rank ? `${tierNome(rank.tierId, rank.rotulo)} · ${pct(rank.winrate)} de vitórias` : undefined}>{rank ? full.format(rank.pontos) : j === undefined && nickOk(p.characterName) ? '…' : '—'}</dd></div>
        </dl>
        {(prazo || s?.low.length) ? <p className="ct-alerts">
          {prazo && <span data-u={urgencia(prazo.ate, now)}><Icon d={icons.stopwatch}/>{deadlineTitle(prazo)} acaba em {restante(prazo.ate, now)}</span>}
          {s?.low.length ? <span data-u="perto"><Icon d={icons.warn}/>Estoque baixo: {s.low.join(', ')}</span> : null}
        </p> : null}
      </li>;
    })}</ul>
    <p className="side-foot">Ouro e estoque vêm da leitura da Loja (a cada poucos minutos); capturas, do painel de capturas; PvP, do tracker público pelo nick do perfil. Toque numa conta para abri-la na aba Caçar.</p>
  </div>;
}
const pct = (x: number) => `${Math.round(x * 100)}%`;
