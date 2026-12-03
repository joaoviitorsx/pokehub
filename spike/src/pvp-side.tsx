// Aba PvP do Assistente: meta do ranqueado, ranking (você no tracker, prêmios e plano de PR), equipe sugerida com cobertura de tipos,
// ameaças (quem te vence e quem da coleção responde) e guild (guerra do dia). Dados: tracker público do jogo (processo principal, cache)
// e a coleção lida pela /hunt. Somente leitura: não joga, não entra em fila e não se inscreve em nada.
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { EMPATE, FAIXAS, NIVEL_PVP, planoPr, rankMeta, sugerirEquipe, tiposDoMeta, type Colecao, type FaixaPvp, type Meta, type RankingResumo } from '../domain/pvp';
import { avisosRank, cobertura, minhaGuild, nickOk, quemResponde, resumoPartidas, tierNome, type Golpe, type Guerra, type Guilds, type Jogador, type PokemonDetalhe } from '../domain/pvp-tracker';
import { tipoCor, tipoNome } from '../domain/team-pick';
import { Icon, icons } from './icons';
import { gridTabStyle } from './grid-tabs';

const PREFS_KEY = 'pokehub.pvp';
const ALVOS = [100, 500, 2000] as const;
interface Prefs { faixa: FaixaPvp; nicks: Record<string, string>; pr: number | null; ganho: number; winrate: number | null; alvo: typeof ALVOS[number] }
const DEFAULT: Prefs = {faixa: 'todas', nicks: {}, pr: null, ganho: 20, winrate: null, alvo: 500};
function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
    const n = (x: unknown, lo: number, hi: number, d: number | null) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : d;
    const nicks: Record<string, string> = {};
    if (v.nicks && typeof v.nicks === 'object') for (const [k, x] of Object.entries(v.nicks).slice(0, 10)) if (typeof x === 'string') nicks[k] = x.slice(0, 30);
    return {faixa: FAIXAS.includes(v.faixa as FaixaPvp) ? v.faixa as FaixaPvp : 'todas', nicks, pr: n(v.pr, -1e6, 1e6, null),
      ganho: n(v.ganho, 1, 500, 20)!, winrate: n(v.winrate, 0.05, 0.95, null), alvo: ALVOS.includes(v.alvo as typeof ALVOS[number]) ? v.alvo as typeof ALVOS[number] : 500};
  } catch { return DEFAULT; }
}
const full = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 0});
const compact = new Intl.NumberFormat('pt-BR', {notation: 'compact', maximumFractionDigits: 1});
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString('pt-BR')}%`;
const FAIXA_NOME: Record<FaixaPvp, string> = {todas: 'Todas', bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro', platina: 'Platina', diamante: 'Diamante', mestre: 'Mestre+'};
const PREMIO: Record<string, string> = {podio: 'pódio', top10: 'top 10', top50: 'top 50'};
const FAIL = 'Falha de comunicação com o aplicativo.';
type Load<T> = {data: T} | {error: string} | null;
type View = 'meta' | 'ranking' | 'equipe' | 'ameacas' | 'guild';
const VIEWS: [View, string][] = [['meta', 'Meta'], ['ranking', 'Ranking'], ['equipe', 'Equipe'], ['ameacas', 'Ameaças'], ['guild', 'Guild']];
const Tipos = ({tipos}: {tipos: string[]}) => <span className="pvp-tipos">{tipos.map(t => <i key={t} style={{'--t': tipoCor(t)} as CSSProperties}>{tipoNome(t)}</i>)}</span>;
const dataCurta = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
type Res<T> = {ok: true; data: T} | {ok: false; error: string};
/** Carrega um pedido por chave, com cancelamento (resposta velha não sobrescreve a nova) e `reload`. */
function useLoad<T>(on: boolean, key: string, work: () => Promise<Res<T>>, delay = 0): [Load<T>, () => void] {
  const [state, setState] = useState<Record<string, Load<T>>>({});
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const put = (v: Load<T>) => { if (alive) setState(old => ({...old, [key]: v})); };
    const t = setTimeout(() => void work().then(r => put(r.ok ? {data: r.data} : {error: r.error})).catch(() => put({error: FAIL})), delay);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `work` é recriada a cada render; a chave identifica o pedido
  }, [on, key, stamp]);
  return [state[key] ?? null, () => setStamp(v => v + 1)];
}

export function PvpPanel({id, live, active, nick: nickConta}: {id: string | undefined; live: boolean; active: boolean; nick?: string}) {
  const [prefs, setPrefs] = useState(loadPrefs);
  useEffect(() => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* só não persiste */ } }, [prefs]);
  const [view, setView] = useState<View>('meta');
  const [alertMsg, setAlertMsg] = useState('');
  const nickTexto = id ? prefs.nicks[id] ?? '' : '';
  const nick = nickTexto.trim() || nickConta?.trim() || '';
  const nickValido = nickOk(nick);
  const [meta] = useLoad<Meta>(active, `meta:${prefs.faixa}`, () => window.pokehub.pvp.meta(prefs.faixa));
  const [ranking] = useLoad<RankingResumo>(active && view === 'ranking', `ranking:${nick}`, () => window.pokehub.pvp.ranking(nick), 400);
  const [jogador, reloadJogador] = useLoad<Jogador | null>(active && nickValido && (view === 'ranking' || view === 'ameacas' || view === 'guild'), `j:${nick.toLowerCase()}`, () => window.pokehub.pvp.jogador(nick), 500);
  const [colecao, reloadColecao] = useLoad<Colecao>(active && (view === 'equipe' || view === 'ameacas') && Boolean(id) && live, `c:${id}`, () => window.pokehub.pvp.colecao(id!));
  const [golpes] = useLoad<Golpe[]>(active && view === 'equipe', `g:${prefs.faixa}`, () => window.pokehub.pvp.golpes(prefs.faixa));
  const [guild, reloadGuild] = useLoad<{guilds: Guilds; guerra: Guerra | null}>(active && view === 'guild', 'guild', () => window.pokehub.pvp.guild());
  const metaData = meta && 'data' in meta ? meta.data : null;
  const ranked = useMemo(() => metaData ? rankMeta(metaData, 1000) : [], [metaData]);
  const tipos = useMemo(() => metaData ? tiposDoMeta(metaData).slice(0, 6) : [], [metaData]);
  const pokemons = colecao && 'data' in colecao && colecao.data.estado === 'ok' ? colecao.data.pokemons : null;
  const sugestao = useMemo(() => pokemons && ranked.length ? sugerirEquipe(pokemons, ranked) : null, [pokemons, ranked]);
  const golpesData = golpes && 'data' in golpes ? golpes.data : null;
  const cob = useMemo(() => sugestao && golpesData ? cobertura(sugestao.equipe.map(e => ({nome: e.pokemon.nome, tipos: e.pokemon.tipos})), golpesData, ranked) : null, [sugestao, golpesData, ranked]);
  const eu = jogador && 'data' in jogador ? jogador.data : null;
  const ameacas = useMemo(() => eu ? [...eu.counters].sort((a, b) => a.winrate - b.winrate).slice(0, 6) : [], [eu]);
  // quem vence quem: o detalhe das 3 maiores ameaças, um pedido por vez (o serviço enfileira e guarda em cache)
  const [detalhes, setDetalhes] = useState<Record<number, PokemonDetalhe>>({});
  useEffect(() => {
    if (!active || view !== 'ameacas') return;
    let alive = true;
    void (async () => { for (const a of ameacas.slice(0, 3)) { if (!alive) return; const r = await window.pokehub.pvp.pokemon(a.id).catch(() => null); if (alive && r?.ok) setDetalhes(old => ({...old, [a.id]: r.data})); } })();
    return () => { alive = false; };
  }, [active, view, ameacas]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!active) return; const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, [active]);
  const criarAlerta = async (nome: string) => {
    const r = await window.pokehub.market.saveAlert(null, {nome, moeda: null, precoMax: null, notaMin: null, potenciaMin: null, soShiny: false, abaixoMediana: null}).catch(() => null);
    setAlertMsg(r?.ok ? `Alerta criado: aviso quando aparecer ${nome} no RMT.` : r ? r.error : 'Não foi possível criar o alerta.');
  };
  if (!active) return null;
  const msg = (title: string, body: string) => <div className="side-msg" role="status"><strong>{title}</strong><p>{body}</p></div>;
  const jogadorMsg = !nick ? msg('Informe seu nick', 'Cadastre o nome do personagem no perfil desta conta (Gerenciar → Contas) ou digite em Ranking.')
    : !nickValido ? msg('Nick inválido', 'Use o nome do personagem como aparece no jogo.')
    : !jogador ? msg('Lendo seus dados…', `Tracker público do jogo, nick “${nick}”.`)
    : 'error' in jogador ? msg('Tracker indisponível', jogador.error)
    : !jogador.data ? msg('Nick sem partidas', `“${nick}” não tem partidas ranqueadas no tracker. Confira o nick em Ranking.`) : null;
  const colecaoMsg = !id || !live ? msg('Sessão indisponível', 'Escolha uma conta aberta e logada no jogo.')
    : !colecao ? msg('Lendo a coleção…', 'Pela extensão /hunt desta conta.')
    : 'error' in colecao ? msg('Coleção indisponível', colecao.error)
    : colecao.data.estado === 'sem-extensao' ? msg('Precisa da /hunt', 'Ative a extensão /hunt nesta conta (Gerenciar → Extensões).')
    : colecao.data.estado !== 'ok' ? msg('Entre no jogo', 'Entre no jogo nesta conta para ler a coleção.') : null;
  return <div className="side-body pvp">
    <div className="seg side-tabs" role="group" aria-label="PvP" style={gridTabStyle(VIEWS.length, VIEWS.findIndex(([k]) => k === view), 3)}>{VIEWS.map(([k, t]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{t}</button>)}</div>
    {(view === 'meta' || view === 'equipe') && <div className="mkt-row"><label title="Faixa de PR das partidas usadas no meta">Faixa <select value={prefs.faixa} onChange={e => setPrefs(p => ({...p, faixa: e.target.value as FaixaPvp}))}>{FAIXAS.map(f => <option key={f} value={f}>{FAIXA_NOME[f]}</option>)}</select></label></div>}

    {view === 'meta' && (!meta ? msg('Lendo o meta…', 'Dados do tracker público do jogo.') : 'error' in meta ? msg('Meta indisponível', meta.error) : <>
      <p className="side-foot">Temporada {meta.data.temporada} · {compact.format(meta.data.amostra)} entradas em partidas ({FAIXA_NOME[meta.data.faixa]}).</p>
      <h4 className="pvp-h">Tipos mais presentes</h4>
      <p className="pvp-chips">{tipos.map(t => <i key={t.tipo} style={{'--t': tipoCor(t.tipo)} as CSSProperties}>{tipoNome(t.tipo)} {Math.round(t.parte * 100)}%</i>)}</p>
      <h4 className="pvp-h">Mais fortes (vitórias, com 1.000+ partidas)</h4>
      <ol className="pvp-list">{ranked.slice(0, 12).map(r => <li key={r.id}><div><strong>{r.nome}</strong><Tipos tipos={r.tipos}/></div><div className="val"><b>{pct(r.winrate)}</b><small>{r.usoPos}º em uso · {compact.format(r.partidas)}</small></div></li>)}</ol>
      <h4 className="pvp-h">Mais usados</h4>
      <ol className="pvp-list">{meta.data.linhas.slice(0, 8).map((l, n) => <li key={l.id}><div><strong>{n + 1}. {l.nome}</strong><Tipos tipos={l.tipos}/></div><div className="val"><b>{pct(l.winrate)}</b><small>{l.sobrevivencia !== null ? `sobrevive ${Math.round(l.sobrevivencia * 100)}%` : ''}</small></div></li>)}</ol>
      <p className="side-foot">“Mais fortes” ordena pelo limite inferior da taxa de vitória (amostra pequena não passa na frente). Fonte: pokeidle.io/tracker.</p>
    </>)}

    {view === 'ranking' && (() => {
      const rank = eu?.rank ?? null;
      const pr = rank?.pontos ?? prefs.pr;
      const winrate = prefs.winrate ?? (rank && rank.partidas >= 20 ? Math.min(0.95, Math.max(0.05, rank.winrate)) : 0.5);
      return <>
        <div className="pvp-form">
          <label>Nick no jogo <input value={nickTexto} maxLength={30} placeholder={nickConta || 'nome do personagem'} onChange={e => { const v = e.target.value; if (id) setPrefs(p => ({...p, nicks: {...p.nicks, [id]: v}})); }}/></label>
          {!rank && <label>Seu PR agora <input inputMode="numeric" value={prefs.pr ?? ''} placeholder="ex.: 1450" onChange={e => { const v = Number(e.target.value.replace(/\D/g, '')); setPrefs(p => ({...p, pr: e.target.value.trim() === '' || !Number.isFinite(v) ? null : v})); }}/></label>}
          <label title="Veja no jogo quantos PR uma vitória rende para você">PR por vitória <input inputMode="numeric" value={prefs.ganho} onChange={e => { const v = Number(e.target.value.replace(/\D/g, '')); if (v >= 1 && v <= 500) setPrefs(p => ({...p, ganho: v})); }}/></label>
          <label>Suas vitórias <select value={prefs.winrate === null ? '' : Math.round(prefs.winrate * 100)} onChange={e => setPrefs(p => ({...p, winrate: e.target.value ? Number(e.target.value) / 100 : null}))}><option value="">{rank && rank.partidas >= 20 ? `Atual (${Math.round(rank.winrate * 100)}%)` : 'Padrão (50%)'}</option>{[40, 45, 50, 55, 60, 65, 70].map(n => <option key={n} value={n}>{n}%</option>)}</select></label>
          <label>Meta <select value={prefs.alvo} onChange={e => setPrefs(p => ({...p, alvo: Number(e.target.value) as Prefs['alvo']}))}>{ALVOS.map(a => <option key={a} value={a}>Top {full.format(a)}</option>)}</select></label>
        </div>
        {eu && <section className="pvp-card pvp-eu">
          <div className="pvp-head"><h4 className="pvp-h">Você agora · {eu.nick}</h4><button className="icon" aria-label="Atualizar" title="Atualizar (o tracker muda a cada partida)" onClick={reloadJogador}><Icon d={icons.reload}/></button></div>
          {rank ? <>
            <div className="pvp-eu-top"><b>{rank.posicao ? `${full.format(rank.posicao)}º` : '—'}</b><span><strong>{full.format(rank.pontos)} PR</strong><small>{tierNome(rank.tierId, rank.rotulo)} · pico {full.format(rank.pico)}</small></span></div>
            <dl className="pvp-dl"><div><dt>Vitórias</dt><dd>{pct(rank.winrate)}</dd></div><div><dt>V / D</dt><dd>{full.format(rank.vitorias)} / {full.format(rank.derrotas)}</dd></div><div><dt>Sequência</dt><dd>{rank.sequencia > 0 ? `+${rank.sequencia}` : rank.sequencia}</dd></div></dl>
          </> : null}
          {avisosRank(eu, now).map(a => <p key={a.texto} className="pvp-aviso" data-tom={a.tom}>{a.texto}</p>)}
          {eu.temporadas.length > 0 && <details className="pvp-more"><summary>Temporadas anteriores</summary><ul className="pvp-tiers">{eu.temporadas.slice(0, 8).map(t => <li key={t.temporada}><b>{dataCurta(t.temporada)}</b><span>{t.posicao ? `${full.format(t.posicao)}º` : '—'} · {full.format(t.pontos)} PR · {tierNome(t.tierId)}{PREMIO[t.premio] ? ` · ${PREMIO[t.premio]}` : ''}</span></li>)}</ul></details>}
        </section>}
        {nickValido && jogador && 'data' in jogador && !jogador.data && <p className="mkt-warn">“{nick}” não tem partidas ranqueadas no tracker. Confira o nick; enquanto isso, informe o PR à mão.</p>}
        {!ranking ? msg('Lendo o ranking…', 'Dados do tracker público do jogo.') : 'error' in ranking ? msg('Ranking indisponível', ranking.error) : (() => {
          const {mensal, ladder, eu: noMensal} = ranking.data;
          const corteLadder = ladder?.cortes.find(c => c.alvo === prefs.alvo)?.pontos ?? null;
          const corteMensal = mensal?.cortes.find(c => c.alvo === prefs.alvo) ?? null;
          const plano = corteLadder !== null && pr !== null ? planoPr(corteLadder - pr, prefs.ganho, winrate) : null;
          return <>
            {ladder && <section className="pvp-card">
              <h4 className="pvp-h">Ladder da semana ({ladder.temporada}, {full.format(ladder.total)} jogadores)</h4>
              <ul className="pvp-tiers">{ladder.cortes.map(c => <li key={c.alvo} data-on={c.alvo === prefs.alvo || undefined}><b>{full.format(c.alvo)}º</b><span>{c.pontos !== null ? `${full.format(c.pontos)} PR` : '—'}</span></li>)}</ul>
              {pr === null ? <p>Informe seu nick ou PR para ver quanto falta.</p>
                : !plano || corteLadder === null ? <p>Sem o corte do top {full.format(prefs.alvo)} nesta semana (o tracker ainda não chega nessa posição).</p>
                : plano.partidas === 0 ? <p className="ok"><Icon d={icons.check}/> Seu PR já está acima do corte do top {full.format(prefs.alvo)}.</p>
                : plano.partidas === null ? <p className="mkt-warn">Com {Math.round(winrate * 100)}% de vitórias o PR não sobe: a derrota cobra 70% do que a vitória paga, então é preciso mais de {pct(EMPATE)}.</p>
                : <p>Faltam <b>{full.format(corteLadder - pr)} PR</b>. Com {Math.round(winrate * 100)}% de vitórias você ganha ~{full.format(plano.porPartida)} PR por partida: <b>~{full.format(plano.partidas)} partidas</b> ({full.format(plano.vitorias!)} vitórias).</p>}
            </section>}
            {mensal && <section className="pvp-card">
              <h4 className="pvp-h">Prêmio mensal ({mensal.mes}, {mensal.situacao})</h4>
              <ul className="pvp-tiers">{mensal.faixas.map(f => { const c = mensal.cortes.find(x => x.alvo === f.ate); return <li key={f.de} data-on={f.ate === prefs.alvo || undefined}><b>{full.format(f.de)}º–{full.format(f.ate)}º</b><span>{full.format(f.gemas)} gemas cada{mensal.usdtPorGema ? ` (~US$ ${full.format(f.gemas * mensal.usdtPorGema)})` : ''}</span><small>{c?.pontos != null ? `corte: ${full.format(c.pontos)} pontos no mês` : ''}</small></li>; })}</ul>
              {corteMensal?.pontos != null && <p>Para o top {full.format(prefs.alvo)} foram precisos <b>{full.format(corteMensal.pontos)}</b> pontos no mês: cerca de <b>{full.format(corteMensal.pontos / 30)}</b> por dia.</p>}
              {nickValido && <p>{noMensal ? <>Você terminou <b>{full.format(noMensal.posicao)}º</b> com {full.format(noMensal.pontos)} pontos{noMensal.gemas ? ` e ${full.format(noMensal.gemas)} gemas` : ''}.</> : `“${nick}” não está entre os ${full.format(mensal.premiados)} premiados desse mês.`}</p>}
            </section>}
            <p className="side-foot">Estimativa: a derrota cobra 70% do que a vitória paga (guia da comunidade); o ganho real por vitória varia com o PR do adversário. Subir a taxa de vitória rende mais que jogar mais: veja “Ameaças”.</p>
          </>;
        })()}
      </>;
    })()}

    {view === 'equipe' && (colecaoMsg ?? (meta && 'error' in meta ? msg('Meta indisponível', `${meta.error} A sugestão precisa do meta do ranqueado.`)
      : !metaData ? msg('Lendo o meta…', 'A sugestão cruza sua coleção com o meta.')
      : !sugestao ? msg('Meta sem dados nesta faixa', 'Nenhuma espécie tem 1.000+ partidas nesta faixa. Escolha "Todas" ou outra faixa.')
      : <>
        <div className="pvp-head"><h4 className="pvp-h">Equipe sugerida (5)</h4><button className="icon" aria-label="Ler a coleção de novo" title="Ler a coleção de novo" onClick={reloadColecao}><Icon d={icons.reload}/></button></div>
        <ol className="pvp-list">{sugestao.equipe.map(e => <li key={e.pokemon.chave}><div><strong>{e.pokemon.nome} <small>Nv {full.format(e.pokemon.nivel)}{e.pokemon.potencia ? ` · P${e.pokemon.potencia}` : ''}{e.pokemon.equipe ? '' : ' · coleção'}</small></strong><Tipos tipos={e.pokemon.tipos}/><small className="pvp-why">{e.motivos.join(' · ')}</small></div><div className="val"><b>{e.nota}</b><small>nota PvP</small></div></li>)}</ol>
        {cob && <section className="pvp-card">
          <h4 className="pvp-h">Cobertura contra o meta</h4>
          <ul className="pvp-cob">{cob.tipos.map(t => <li key={t.tipo} data-buraco={t.buraco || undefined}>
            <i style={{'--t': tipoCor(t.tipo)} as CSSProperties}>{tipoNome(t.tipo)}</i><small>{Math.round(t.parte * 100)}% dos golpes</small>
            <span>{t.fracos.length ? <>fracos: <b>{t.fracos.join(', ')}</b></> : 'ninguém fraco'}{t.resistem.length ? ` · resistem: ${t.resistem.join(', ')}` : ''}</span>
          </li>)}</ul>
          {cob.tipos.some(t => t.buraco) && <p className="mkt-warn">Ponto fraco: golpes {cob.tipos.filter(t => t.buraco).map(t => tipoNome(t.tipo)).join(' e ')} acertam 2+ do time e ninguém resiste. Troque um por quem resista.</p>}
          {(() => { const sem = cob.ameacas.filter(a => !a.checks.length); return sem.length ? <p>Sem resposta de tipo no time: <b>{sem.map(a => a.nome).join(', ')}</b>.</p> : <p className="ok"><Icon d={icons.check}/> Toda espécie do top 10 tem alguém do time com vantagem de tipo.</p>; })()}
          <p className="side-foot">Tabela de tipos padrão (a do jogo não é pública; o guia diz que é amplificada: super efetivo ×2,5).</p>
        </section>}
        {sugestao.upar.length > 0 && <section className="pvp-card"><h4 className="pvp-h">Upar primeiro (PvE)</h4>
          <p>{sugestao.upar.map(e => `${e.pokemon.nome} (Nv ${full.format(e.pokemon.nivel)})`).join(', ')}: até o nível {NIVEL_PVP} cada nível conta inteiro no PvP; acima disso conta ~37%.</p>
          <p className="side-foot">Na aba Caçar, “Quem colocar em campo?” → <b>Upar</b> mostra a melhor hunt de XP do Pokémon para cada um.</p></section>}
        {sugestao.conseguir.length > 0 && <section className="pvp-card"><h4 className="pvp-h">Para conseguir (fortes no meta que você não tem)</h4>
          <ol className="pvp-list">{sugestao.conseguir.map(r => <li key={r.id}><div><strong>{r.nome}</strong><Tipos tipos={r.tipos}/></div><div className="val"><b>{pct(r.winrate)}</b><button className="opt" title={`Avisar quando aparecer ${r.nome} no RMT`} onClick={() => void criarAlerta(r.nome)}><Icon d={icons.plus}/>Alerta</button></div></li>)}</ol>
          {alertMsg && <p className="side-foot" role="status">{alertMsg}</p>}
          <p className="side-foot">No RMT, abra a ficha dos anúncios: o PokéHub guarda os IVs e mostra a nota de PvP de cada um na aba Mercado.</p></section>}
        <p className="side-foot">Nota = força da espécie no ranqueado (45%) + IVs para o tabuleiro (30%) + nível efetivo (25%); tipos repetidos perdem pontos. É uma estimativa: a fórmula de dano do jogo não é pública.</p>
      </>))}

    {view === 'ameacas' && (jogadorMsg ?? (() => {
      const r = resumoPartidas(eu!.partidas);
      return <>
        {r.jogadas > 0 && <section className="pvp-card">
          <div className="pvp-head"><h4 className="pvp-h">Últimas {r.jogadas} partidas</h4><button className="icon" aria-label="Atualizar" title="Atualizar" onClick={reloadJogador}><Icon d={icons.reload}/></button></div>
          <p><b>{r.vitorias}</b> vitórias, <b>{r.jogadas - r.vitorias}</b> derrotas · saldo <b className={r.saldo >= 0 ? 'ok' : 'mkt-warn'}>{r.saldo >= 0 ? '+' : ''}{full.format(r.saldo)} PR</b></p>
          {r.viloes.length > 0 && <p>Nas derrotas apareceram: {r.viloes.map(v => `${v.nome} (${v.derrotas}×)`).join(', ')}.</p>}
          {r.caem.length > 0 && <p>Seus que mais caem: {r.caem.map(c => `${c.nome} (${c.caiu} de ${c.jogos})`).join(', ')}.</p>}
          {r.golpes.length > 0 && <p>Golpes que mais doeram: {r.golpes.map(g => `${g.nome}${g.tipo ? ` (${tipoNome(g.tipo)})` : ''}`).join(', ')}.</p>}
        </section>}
        <h4 className="pvp-h">Quem mais te vence (temporada)</h4>
        {ameacas.length === 0 ? <p className="side-foot">Sem espécies com vantagem clara contra você ainda.</p>
          : <ol className="pvp-list">{ameacas.map(a => { const resp = pokemons ? quemResponde(a, detalhes[a.id]?.counters ?? null, pokemons) : []; return <li key={a.id}><div>
            <strong>{a.nome}</strong><Tipos tipos={a.tipos}/>
            {pokemons && <small className="pvp-why">{resp.length ? <>Responda com: {resp.map((x, n) => <b key={x.pokemon.chave} title={x.motivo} data-forte={x.forte || undefined}>{n ? ', ' : ''}{x.pokemon.nome}</b>)}</> : 'Ninguém da coleção com vantagem clara: veja “Para conseguir” em Equipe.'}</small>}
          </div><div className="val"><b className={a.winrate < 0.45 ? 'mkt-warn' : undefined}>{pct(a.winrate)}</b><small>suas vitórias · {full.format(a.partidas)}</small></div></li>; })}</ol>}
        {!pokemons && <p className="side-foot">Para ver quem da sua coleção responde a cada ameaça, deixe o jogo aberto nesta conta com a /hunt.</p>}
        <p className="side-foot">“Responda com”: primeiro quem o tracker mostra vencendo a espécie (20+ lutas), depois vantagem de tipo (estimativa). Passe o mouse para ver o motivo.</p>
      </>;
    })())}

    {view === 'guild' && (jogadorMsg ?? (() => {
      const nomeGuild = eu!.guild;
      if (!nomeGuild) return msg('Sem guild', 'Este personagem não está em uma guild. A Guerra de Guildas é todo dia às 19:00 (Brasília).');
      if (!guild) return msg('Lendo as guilds…', 'Tracker público do jogo.');
      if ('error' in guild) return msg('Guilds indisponíveis', guild.error);
      const {guilds, guerra} = guild.data;
      const noRanking = minhaGuild(guilds.ranking, nomeGuild), naGuerra = guerra ? minhaGuild(guerra.guilds, nomeGuild) : null;
      return <>
        <section className="pvp-card pvp-eu">
          <div className="pvp-head"><h4 className="pvp-h">{nomeGuild}</h4><button className="icon" aria-label="Atualizar" title="Atualizar" onClick={reloadGuild}><Icon d={icons.reload}/></button></div>
          <div className="pvp-eu-top"><b>{noRanking ? `${noRanking.posicao}º` : '—'}</b><span><strong>{noRanking ? `${full.format(noRanking.gp)} GP no mês` : `Fora do top ${guilds.ranking.length} do mês`}</strong><small>{noRanking ? `${full.format(noRanking.gpGlobal)} GP no total · as 8 primeiras do mês ganham diamante` : 'As 8 primeiras do mês ganham diamante.'}</small></span></div>
          {guerra && (naGuerra ? <dl className="pvp-dl"><div><dt>Guerra {dataCurta(guerra.dia)}</dt><dd>{naGuerra.pos}º de {full.format(guerra.guildsTotal)}</dd></div><div><dt>GP</dt><dd>{full.format(naGuerra.gp)}</dd></div><div><dt>Abates</dt><dd>{full.format(naGuerra.abates)}</dd></div><div><dt>Vivos</dt><dd>{naGuerra.vivos}/{naGuerra.lutadores}</dd></div><div><dt>MVP</dt><dd title={naGuerra.mvp}>{naGuerra.mvp || '—'}</dd></div></dl>
            : <p>Sua guild não aparece entre as {guerra.guilds.length} primeiras da guerra de {dataCurta(guerra.dia)}.</p>)}
        </section>
        {guerra && <section className="pvp-card">
          <h4 className="pvp-h">Meta da guerra ({dataCurta(guerra.dia)}, {full.format(guerra.lutadores)} lutadores)</h4>
          <p>Mais usados: {guerra.especies.slice(0, 6).map(e => `${e.nome} (${full.format(e.usos)})`).join(', ')}.</p>
          <p className="pvp-chips">{guerra.golpes.slice(0, 6).map(g => <i key={g.nome} style={{'--t': tipoCor(g.tipo)} as CSSProperties} title={`${full.format(g.usos)} usos`}>{g.nome}</i>)}</p>
          <p className="side-foot">Na guerra as passivas não valem: o meta é diferente do ranqueado.</p>
        </section>}
        <h4 className="pvp-h">Últimas guerras</h4>
        <ol className="pvp-list">{guilds.guerras.slice(0, 7).map(g => { const minha = minhaGuild(g.podio, nomeGuild); return <li key={g.dia}><div><strong>{dataCurta(g.dia)} · {g.vencedor}</strong><small className="pvp-why">{g.podio.map(p => `${p.pos}º ${p.nome}`).join(' · ')}</small></div><div className="val">{minha ? <b className="ok">{minha.pos}º</b> : <small>{full.format(g.guilds)} guilds</small>}</div></li>; })}</ol>
        <h4 className="pvp-h">Ranking do mês</h4>
        <ol className="pvp-list">{guilds.ranking.slice(0, 8).map(g => <li key={g.nome} data-eu={g.nome.toLowerCase() === nomeGuild.toLowerCase() || undefined}><div><strong>{g.posicao}. {g.nome}</strong><small className="pvp-why">{full.format(g.gpGlobal)} GP no total</small></div><div className="val"><b>{full.format(g.gp)}</b><small>GP</small></div></li>)}</ol>
      </>;
    })())}
  </div>;
}
