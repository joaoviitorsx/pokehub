import { useEffect, useMemo, useState } from 'react';
import { prontidao } from '../domain/boss';
import type { Colecao } from '../domain/pvp';
import { Icon, icons } from './icons';

const full = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 0});
/** "Pronto para o boss?": quantos da equipe estão no nível de cada região e o multiplicador de dano que você toma. Lê a coleção só ao abrir. */
export function BossCard({id, live, active}: {id: string | undefined; live: boolean; active: boolean}) {
  const [open, setOpen] = useState(false);
  const [stamp, setStamp] = useState(0);
  const [todas, setTodas] = useState(false);
  const [data, setData] = useState<Record<string, {data: Colecao} | {error: string}>>({});
  useEffect(() => {
    if (!open || !active || !id || !live) return;
    let alive = true;
    void window.pokehub.pvp.colecao(id).then(r => { if (alive) setData(old => ({...old, [id]: r.ok ? {data: r.data} : {error: r.error}})); }).catch(() => { if (alive) setData(old => ({...old, [id]: {error: 'Falha de comunicação com o aplicativo.'}})); });
    return () => { alive = false; };
  }, [open, active, id, live, stamp]);
  const entry = id ? data[id] : undefined;
  const time = useMemo(() => entry && 'data' in entry && entry.data.estado === 'ok' ? entry.data.pokemons.filter(p => p.equipe).map(p => ({nome: p.nome, nivel: p.nivel})) : null, [entry]);
  const regioes = useMemo(() => time ? prontidao(time) : [], [time]);
  if (!active) return null;
  const pronto = [...regioes].reverse().find(r => r.mult === 1), proximo = regioes.find(r => r.mult > 1);
  return <details className="boss" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><Icon d={icons.crown}/><span><strong>Pronto para o boss?</strong><small>{!time ? 'Penalidade de equipe por região' : pronto ? `×1 até ${pronto.regiao}${proximo ? ` · próximo: ${proximo.regiao}` : ''}` : `Kanto: ×${regioes[0]?.mult ?? '?'} de dano`}</small></span></summary>
    {!id || !live ? <p className="side-foot">Escolha uma conta aberta no jogo.</p>
      : !entry ? <p className="side-foot">Lendo a equipe pela /hunt…</p>
      : 'error' in entry ? <p className="mkt-warn">{entry.error}</p>
      : entry.data.estado !== 'ok' ? <p className="side-foot">{entry.data.estado === 'sem-extensao' ? 'Ative a extensão /hunt nesta conta.' : 'Entre no jogo nesta conta.'}</p>
      : !time?.length ? <p className="side-foot">Nenhum Pokémon na equipe.</p>
      : <>
        <ul className="boss-list">{(todas ? regioes : regioes.slice(0, Math.max(2, regioes.findIndex(r => r.mult > 1) + 2))).map(r => <li key={r.regiao} data-ok={r.mult === 1 || undefined} title={r.trinca}>
          <span><b>{r.regiao}</b><small>Nv {full.format(r.nivel)} · {Math.min(r.noNivel, 5)}/5 no nível</small></span>
          <i className="boss-mult" data-m={r.mult === 1 ? 'ok' : r.mult <= 9 ? 'medio' : 'ruim'}>×{r.mult}{r.estimada ? '*' : ''}</i>
        </li>)}</ul>
        {regioes.length > 2 && <button className="linkish" onClick={() => setTodas(v => !v)}>{todas ? 'Mostrar menos regiões' : `Ver as ${regioes.length} regiões`}</button>}
        {proximo && proximo.faltam.length > 0 && <p>Para {proximo.regiao} (Nv {full.format(proximo.nivel)}) sem penalidade, upe: <b>{proximo.faltam.map(f => `${f.nome} (${full.format(f.nivel)})`).join(', ')}</b>.</p>}
        <p className="side-foot">O boss multiplica o dano que você toma: 5+ no nível ×1, 4 ×3, 3 ×9, 1 ×81, até ×243 (guia de bosses; *×27 com 2 é estimado). O treinador também precisa do nível da região. <button className="linkish" onClick={() => setStamp(v => v + 1)}>Ler de novo</button></p>
      </>}
  </details>;
}
