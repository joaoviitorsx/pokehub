// Aba PvP do Assistente: meta do ranqueado, metas de ranking (mensal e semanal) e sugestão de equipe a partir da coleção da conta.
// Dados: tracker público do jogo (processo principal, cache de 15 min) e a coleção lida pela /hunt. Somente leitura: não joga por você.
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { EMPATE, FAIXAS, NIVEL_PVP, planoPr, rankMeta, sugerirEquipe, tiposDoMeta, type Colecao, type FaixaPvp, type Meta, type RankingResumo } from '../domain/pvp';
import { tipoCor, tipoNome } from '../domain/team-pick';
import { Icon, icons } from './icons';

const PREFS_KEY = 'pokehub.pvp';
const ALVOS = [100, 500, 2000] as const;
interface Prefs { faixa: FaixaPvp; nick: string; pr: number | null; ganho: number; winrate: number; alvo: typeof ALVOS[number] }
const DEFAULT: Prefs = {faixa: 'todas', nick: '', pr: null, ganho: 20, winrate: 0.5, alvo: 500};
function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
    const n = (x: unknown, lo: number, hi: number, d: number | null) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : d;
    return {faixa: FAIXAS.includes(v.faixa as FaixaPvp) ? v.faixa as FaixaPvp : 'todas', nick: typeof v.nick === 'string' ? v.nick.slice(0, 40) : '', pr: n(v.pr, -1e6, 1e6, null),
      ganho: n(v.ganho, 1, 500, 20)!, winrate: n(v.winrate, 0.05, 0.95, 0.5)!, alvo: ALVOS.includes(v.alvo as typeof ALVOS[number]) ? v.alvo as typeof ALVOS[number] : 500};
  } catch { return DEFAULT; }
}
const full = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 0});
const compact = new Intl.NumberFormat('pt-BR', {notation: 'compact', maximumFractionDigits: 1});
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString('pt-BR')}%`;
const FAIXA_NOME: Record<FaixaPvp, string> = {todas: 'Todas', bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro', platina: 'Platina', diamante: 'Diamante', mestre: 'Mestre+'};
type Load<T> = {data: T} | {error: string} | null;
const Tipos = ({tipos}: {tipos: string[]}) => <span className="pvp-tipos">{tipos.map(t => <i key={t} style={{'--t': tipoCor(t)} as CSSProperties}>{tipoNome(t)}</i>)}</span>;

export function PvpPanel({id, live, active}: {id: string | undefined; live: boolean; active: boolean}) {
  const [prefs, setPrefs] = useState(loadPrefs);
  useEffect(() => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* só não persiste */ } }, [prefs]);
  const [view, setView] = useState<'meta' | 'ranking' | 'equipe'>('meta');
  const [metas, setMetas] = useState<Partial<Record<FaixaPvp, Load<Meta>>>>({});
  const meta = metas[prefs.faixa] ?? null;
  const [ranking, setRanking] = useState<Load<RankingResumo>>(null);
  const [colecao, setColecao] = useState<Record<string, Load<Colecao>>>({});
  const [alertMsg, setAlertMsg] = useState('');
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const faixa = prefs.faixa, put = (v: Load<Meta>) => { if (alive) setMetas(old => ({...old, [faixa]: v})); };
    void window.pokehub.pvp.meta(faixa).then(r => put(r.ok ? {data: r.data} : {error: r.error})).catch(() => put({error: 'Falha de comunicação com o aplicativo.'}));
    return () => { alive = false; };
  }, [active, prefs.faixa]);
  useEffect(() => {
    if (!active || view !== 'ranking') return;
    let alive = true;
    const t = setTimeout(() => void window.pokehub.pvp.ranking(prefs.nick).then(r => { if (alive) setRanking(r.ok ? {data: r.data} : {error: r.error}); }).catch(() => { if (alive) setRanking({error: 'Falha de comunicação com o aplicativo.'}); }), 400); // espera parar de digitar o nick
    return () => { alive = false; clearTimeout(t); };
  }, [active, view, prefs.nick]);
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    if (!active || view !== 'equipe' || !id || !live) return;
    let alive = true;
    void window.pokehub.pvp.colecao(id).then(r => { if (alive) setColecao(old => ({...old, [id]: r.ok ? {data: r.data} : {error: r.error}})); }).catch(() => { if (alive) setColecao(old => ({...old, [id]: {error: 'Falha de comunicação com o aplicativo.'}})); });
    return () => { alive = false; };
  }, [active, view, id, live, stamp]);
  const metaData = meta && 'data' in meta ? meta.data : null;
  const ranked = useMemo(() => metaData ? rankMeta(metaData, 1000) : [], [metaData]);
  const tipos = useMemo(() => metaData ? tiposDoMeta(metaData).slice(0, 6) : [], [metaData]);
  const minha = id ? colecao[id] : null;
  const pokemons = minha && 'data' in minha && minha.data.estado === 'ok' ? minha.data.pokemons : null;
  const sugestao = useMemo(() => pokemons && ranked.length ? sugerirEquipe(pokemons, ranked) : null, [pokemons, ranked]);
  const criarAlerta = async (nome: string) => {
    const r = await window.pokehub.market.saveAlert(null, {nome, moeda: null, precoMax: null, notaMin: null, potenciaMin: null, soShiny: false}).catch(() => null);
    setAlertMsg(r?.ok ? `Alerta criado: aviso quando aparecer ${nome} no RMT.` : r ? r.error : 'Não foi possível criar o alerta.');
  };
  if (!active) return null;
  const msg = (title: string, body: string) => <div className="side-msg" role="status"><strong>{title}</strong><p>{body}</p></div>;
  const views: [typeof view, string][] = [['meta', 'Meta'], ['ranking', 'Ranking'], ['equipe', 'Equipe']];
  return <div className="side-body pvp">
    <div className="seg" role="group" aria-label="PvP" style={{'--n': views.length, '--i': views.findIndex(([k]) => k === view)} as CSSProperties}>{views.map(([k, t]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{t}</button>)}</div>
    <div className="mkt-row"><label title="Faixa de PR das partidas usadas no meta">Faixa <select value={prefs.faixa} onChange={e => setPrefs(p => ({...p, faixa: e.target.value as FaixaPvp}))}>{FAIXAS.map(f => <option key={f} value={f}>{FAIXA_NOME[f]}</option>)}</select></label></div>

    {view === 'meta' && (!meta ? msg('Lendo o meta…', 'Dados do tracker público do jogo.') : 'error' in meta ? msg('Meta indisponível', meta.error) : <>
      <p className="side-foot">Temporada {meta.data.temporada} · {compact.format(meta.data.amostra)} entradas em partidas ({FAIXA_NOME[meta.data.faixa]}).</p>
      <h4 className="pvp-h">Tipos mais presentes</h4>
      <p className="pvp-chips">{tipos.map(t => <i key={t.tipo} style={{'--t': tipoCor(t.tipo)} as CSSProperties}>{tipoNome(t.tipo)} {Math.round(t.parte * 100)}%</i>)}</p>
      <h4 className="pvp-h">Mais fortes (vitórias, com 1.000+ partidas)</h4>
      <ol className="pvp-list">{ranked.slice(0, 12).map(r => <li key={r.id}><div><strong>{r.nome}</strong><Tipos tipos={r.tipos}/></div><div className="val"><b>{pct(r.winrate)}</b><small>{r.usoPos}º em uso · {compact.format(r.partidas)}</small></div></li>)}</ol>
      <h4 className="pvp-h">Mais usados</h4>
      <ol className="pvp-list">{meta.data.linhas.slice(0, 8).map((l, i) => <li key={l.id}><div><strong>{i + 1}. {l.nome}</strong><Tipos tipos={l.tipos}/></div><div className="val"><b>{pct(l.winrate)}</b><small>{l.sobrevivencia !== null ? `sobrevive ${Math.round(l.sobrevivencia * 100)}%` : ''}</small></div></li>)}</ol>
      <p className="side-foot">“Mais fortes” ordena pelo limite inferior da taxa de vitória (amostra pequena não passa na frente). Fonte: pokeidle.io/tracker.</p>
    </>)}

    {view === 'ranking' && <>
      <div className="pvp-form">
        <label>Seu nick <input value={prefs.nick} maxLength={40} placeholder="para achar você no mensal" onChange={e => setPrefs(p => ({...p, nick: e.target.value}))}/></label>
        <label>Seu PR agora <input inputMode="numeric" value={prefs.pr ?? ''} placeholder="ex.: 1450" onChange={e => { const v = Number(e.target.value.replace(/\D/g, '')); setPrefs(p => ({...p, pr: e.target.value.trim() === '' || !Number.isFinite(v) ? null : v})); }}/></label>
        <label title="Veja no jogo quantos PR uma vitória rende para você">PR por vitória <input inputMode="numeric" value={prefs.ganho} onChange={e => { const v = Number(e.target.value.replace(/\D/g, '')); if (v >= 1 && v <= 500) setPrefs(p => ({...p, ganho: v})); }}/></label>
        <label>Suas vitórias <select value={Math.round(prefs.winrate * 100)} onChange={e => setPrefs(p => ({...p, winrate: Number(e.target.value) / 100}))}>{[40, 45, 50, 55, 60, 65, 70].map(n => <option key={n} value={n}>{n}%</option>)}</select></label>
        <label>Meta <select value={prefs.alvo} onChange={e => setPrefs(p => ({...p, alvo: Number(e.target.value) as Prefs['alvo']}))}>{ALVOS.map(a => <option key={a} value={a}>Top {full.format(a)}</option>)}</select></label>
      </div>
      {!ranking ? msg('Lendo o ranking…', 'Dados do tracker público do jogo.') : 'error' in ranking ? msg('Ranking indisponível', ranking.error) : (() => {
        const {mensal, ladder, eu} = ranking.data;
        const corteLadder = ladder?.cortes.find(c => c.alvo === prefs.alvo)?.pontos ?? null;
        const corteMensal = mensal?.cortes.find(c => c.alvo === prefs.alvo) ?? null;
        const plano = corteLadder !== null && prefs.pr !== null ? planoPr(corteLadder - prefs.pr, prefs.ganho, prefs.winrate) : null;
        return <>
          {mensal && <section className="pvp-card">
            <h4 className="pvp-h">Prêmio mensal ({mensal.mes}, {mensal.situacao})</h4>
            <ul className="pvp-tiers">{mensal.faixas.map(f => { const c = mensal.cortes.find(x => x.alvo === f.ate); return <li key={f.de} data-on={f.ate === prefs.alvo || undefined}><b>{full.format(f.de)}º–{full.format(f.ate)}º</b><span>{full.format(f.gemas)} gemas cada{mensal.usdtPorGema ? ` (~US$ ${full.format(f.gemas * mensal.usdtPorGema)})` : ''}</span><small>{c?.pontos != null ? `corte: ${full.format(c.pontos)} pontos no mês` : ''}</small></li>; })}</ul>
            {corteMensal?.pontos != null && <p>Para o top {full.format(prefs.alvo)} foram precisos <b>{full.format(corteMensal.pontos)}</b> pontos no mês: cerca de <b>{full.format(corteMensal.pontos / 30)}</b> por dia.</p>}
            {prefs.nick && <p>{eu ? <>Você terminou <b>{full.format(eu.posicao)}º</b> com {full.format(eu.pontos)} pontos{eu.gemas ? ` e ${full.format(eu.gemas)} gemas` : ''}.</> : `“${prefs.nick}” não está entre os ${full.format(mensal.premiados)} premiados desse mês.`}</p>}
          </section>}
          {ladder && <section className="pvp-card">
            <h4 className="pvp-h">Ladder da semana ({ladder.temporada}, {full.format(ladder.total)} jogadores)</h4>
            <ul className="pvp-tiers">{ladder.cortes.map(c => <li key={c.alvo} data-on={c.alvo === prefs.alvo || undefined}><b>{full.format(c.alvo)}º</b><span>{c.pontos !== null ? `${full.format(c.pontos)} PR` : '—'}</span></li>)}</ul>
            {prefs.pr === null ? <p>Informe seu PR para ver quanto falta.</p>
              : !plano || corteLadder === null ? <p>Sem o corte do top {full.format(prefs.alvo)} nesta semana (o tracker ainda não chega nessa posição).</p>
              : plano.partidas === 0 ? <p className="ok"><Icon d={icons.check}/> Seu PR já está acima do corte do top {full.format(prefs.alvo)}.</p>
              : plano.partidas === null ? <p className="mkt-warn">Com {Math.round(prefs.winrate * 100)}% de vitórias o PR não sobe: a derrota cobra 70% do que a vitória paga, então é preciso mais de {pct(EMPATE)}.</p>
              : <p>Faltam <b>{full.format(corteLadder - prefs.pr)} PR</b>. Com {Math.round(prefs.winrate * 100)}% de vitórias você ganha ~{full.format(plano.porPartida)} PR por partida: <b>~{full.format(plano.partidas)} partidas</b> ({full.format(plano.vitorias!)} vitórias).</p>}
          </section>}
          <p className="side-foot">Estimativa: a derrota cobra 70% do que a vitória paga (guia da comunidade); o ganho real por vitória varia com o PR do adversário. Subir a taxa de vitória rende mais que jogar mais: veja “Minha equipe”.</p>
        </>;
      })()}
    </>}

    {view === 'equipe' && (!id || !live ? msg('Sessão indisponível', 'Escolha uma conta aberta e logada no jogo.')
      : !minha ? msg('Lendo a coleção…', 'Pela extensão /hunt desta conta.')
      : 'error' in minha ? msg('Coleção indisponível', minha.error)
      : minha.data.estado === 'sem-extensao' ? msg('Precisa da /hunt', 'Ative a extensão /hunt nesta conta (Gerenciar → Extensões).')
      : minha.data.estado !== 'ok' ? msg('Entre no jogo', 'Entre no jogo nesta conta para ler a coleção.')
      : meta && 'error' in meta ? msg('Meta indisponível', `${meta.error} A sugestão precisa do meta do ranqueado.`)
      : !metaData ? msg('Lendo o meta…', 'A sugestão cruza sua coleção com o meta.')
      : !sugestao ? msg('Meta sem dados nesta faixa', 'Nenhuma espécie tem 1.000+ partidas nesta faixa. Escolha "Todas" ou outra faixa.')
      : <>
        <div className="pvp-head"><h4 className="pvp-h">Equipe sugerida (5)</h4><button className="icon" aria-label="Ler a coleção de novo" title="Ler a coleção de novo" onClick={() => setStamp(v => v + 1)}><Icon d={icons.reload}/></button></div>
        <ol className="pvp-list">{sugestao.equipe.map(e => <li key={e.pokemon.chave}><div><strong>{e.pokemon.nome} <small>Nv {full.format(e.pokemon.nivel)}{e.pokemon.potencia ? ` · P${e.pokemon.potencia}` : ''}{e.pokemon.equipe ? '' : ' · coleção'}</small></strong><Tipos tipos={e.pokemon.tipos}/><small className="pvp-why">{e.motivos.join(' · ')}</small></div><div className="val"><b>{e.nota}</b><small>nota PvP</small></div></li>)}</ol>
        {sugestao.upar.length > 0 && <section className="pvp-card"><h4 className="pvp-h">Upar primeiro (PvE)</h4>
          <p>{sugestao.upar.map(e => `${e.pokemon.nome} (Nv ${full.format(e.pokemon.nivel)})`).join(', ')}: até o nível {NIVEL_PVP} cada nível conta inteiro no PvP; acima disso conta ~37%.</p>
          <p className="side-foot">Na aba Caçar, “Quem colocar em campo?” → <b>Upar</b> mostra a melhor hunt de XP do Pokémon para cada um.</p></section>}
        {sugestao.conseguir.length > 0 && <section className="pvp-card"><h4 className="pvp-h">Para conseguir (fortes no meta que você não tem)</h4>
          <ol className="pvp-list">{sugestao.conseguir.map(r => <li key={r.id}><div><strong>{r.nome}</strong><Tipos tipos={r.tipos}/></div><div className="val"><b>{pct(r.winrate)}</b><button className="opt" title={`Avisar quando aparecer ${r.nome} no RMT`} onClick={() => void criarAlerta(r.nome)}><Icon d={icons.plus}/>Alerta</button></div></li>)}</ol>
          {alertMsg && <p className="side-foot" role="status">{alertMsg}</p>}
          <p className="side-foot">No RMT, abra a ficha dos anúncios: o PokéHub guarda os IVs e mostra a nota de PvP de cada um na aba Mercado.</p></section>}
        <p className="side-foot">Nota = força da espécie no ranqueado (45%) + IVs para o tabuleiro (30%) + nível efetivo (25%); tipos repetidos perdem pontos. É uma estimativa: a fórmula de dano do jogo não é pública.</p>
      </>)}
  </div>;
}
