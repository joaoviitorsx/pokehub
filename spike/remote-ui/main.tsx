// App do celular (PWA): pareamento, Contas, Conta (Onde caçar, Capturas), Mercado, Saúde e Alertas (histórico + push); a Loja chega numa próxima fase.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { deviceNameFromUA } from '../remote/device-name';
import { ago, compact, expectedFingerprint, get, Locked, mb, num, startPair, Unauthorized, waitPair, post, type Account, type Me } from './api';
import { Ball } from '../src/icons';
import { PixelIcon } from './pixel-icons';
import { AlertsView } from './alerts-ui';
import { CapturesView } from './captures-ui';
import { AccountActions, ActsProvider, LiteToggle, ShopView, useActsState } from './shop-ui';
import { GameView } from './screen-ui';
import { Home, type Sub } from './home-ui';
import { resyncPush } from './push-client';
import { downAccounts, resolveHash, isRemoteAlert, isRemoteCapture, mergeAlerts, mergeCaptures, PUSH_URL_RE } from './push-helpers';
import type { RemoteAlert, RemoteCapture } from './r3-types';
import type { ShopEvent } from '../contracts/remote';
import type { Tab } from './push-helpers';
import './remote.css';

const TABS: {id: Tab; label: string; soon?: boolean}[] = [{id: 'contas', label: 'Contas'}, {id: 'conta', label: 'Conta'}, {id: 'loja', label: 'Loja'}, {id: 'mercado', label: 'Mercado'}, {id: 'alertas', label: 'Alertas'}];

function Pair({onDone}: {onDone: () => void}) {
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [sas, setSas] = useState<string | null>(null), [sw, setSw] = useState<'wait' | 'ok' | 'off'>('wait');
  const fp = expectedFingerprint(location.hash), abort = useRef<AbortController | null>(null);
  const full = code.length === 8;
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    // o pareamento só é aceito pelo service worker registrado: sem ele (certificado ainda não confiável) o botão fica desligado
    let alive = true; const sync = () => { if (alive) setSw(navigator.serviceWorker?.controller ? 'ok' : 'wait'); };
    if (!navigator.serviceWorker) { const t = setTimeout(() => setSw('off'), 0); return () => clearTimeout(t); }
    void navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(sync, () => { if (alive) setSw('off'); });
    navigator.serviceWorker.addEventListener('controllerchange', sync); sync();
    return () => { alive = false; navigator.serviceWorker.removeEventListener('controllerchange', sync); };
  }, []);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy || !full || sw !== 'ok') return;
    setBusy(true); setMessage(''); setSas(null); const ctrl = new AbortController(); abort.current = ctrl;
    try {
      const started = await startPair(code, deviceNameFromUA(navigator.userAgent));
      if (!started.ok) { setMessage(started.error); return; }
      setSas(started.start.sas);
      const result = await waitPair(started.start.requestId, ctrl.signal);
      if (result.ok) onDone(); else { setSas(null); setMessage(result.error ?? 'Não foi possível parear.'); }
    } catch { if (!ctrl.signal.aborted) { setSas(null); setMessage('Sem conexão com o PC. Confira o Wi-Fi e tente de novo.'); } } finally { setBusy(false); }
  };
  return <main className="pair"><div className="wood"><form onSubmit={submit}>
    <div className="empty-art" aria-hidden="true"><Ball className="wobble"/><i className="stand"/><i className="shadow"/></div>
    <h1>Poké<em>Hub</em></h1>
    <p>Para ver suas contas aqui, pareie este celular com o PC. No PC: <strong>Gerenciar → Acesso remoto → Parear novo aparelho</strong>.</p>
    <div className="well fp"><strong>Impressão digital do certificado</strong>
      {fp ? <><p className="mono" aria-label="Impressão digital esperada">{fp}</p><p className="hint">É a que o PC mostra? Compare bloco a bloco com a tela do PC. Se o celular já instalou o certificado, confira também nos detalhes dele (SHA-256). <strong>Se algum bloco for diferente, pare: não instale nem digite o código.</strong></p></> : <p className="hint">Abra o endereço pelo QR do PC (ele leva a impressão digital) e compare com a que o PC mostra. Sem essa conferência, não continue.</p>}</div>
    {sw === 'off' && <p role="alert" className="msg">Este navegador não ativou o app. Instale e confie no certificado do PokéHub (passo no PC) e abra o endereço de novo.</p>}
    <div className="well"><label htmlFor="pair-code">Digite o código que aparece no PC</label>
      <div className="code">{[0, 1, 2, 3].map(i => <span key={i} data-on={i === code.length ? '' : undefined}>{code[i] ?? ''}</span>)}<i aria-hidden="true"/>{[4, 5, 6, 7].map(i => <span key={i} data-on={i === code.length ? '' : undefined}>{code[i] ?? ''}</span>)}
        <input id="pair-code" value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0').replace(/[^0-9A-Z]/g, '').slice(0, 8))} inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={9} aria-describedby="pair-msg" autoFocus/></div>
      <p className="hint">8 letras e números. O código vale 2 minutos.</p></div>
    <button className="primary" disabled={busy || !full || sw !== 'ok'}>{busy ? 'Aguarde…' : sw === 'wait' ? 'Preparando…' : 'Parear'}</button>
    {sas && <p className="sas" role="status">No PC deve aparecer o número <strong>{sas}</strong>. Se for outro, recuse no PC.</p>}
    <p id="pair-msg" role={message ? 'alert' : 'status'} className="msg">{busy ? 'Agora aceite o pedido na tela do PC.' : message}</p>
  </form></div></main>;
}

/** Entrada pela internet: PIN do PC a cada sessão (8 h, ou 30 min parado). O servidor confere e bloqueia como nas ações. */
function Gate({onDone}: {onDone: () => void}) {
  const [pin, setPin] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy || pin.length !== 6) return;
    setBusy(true); setMessage('');
    try { const r = await post('/api/inet/unlock', {pin}); if (r.ok) onDone(); else { setPin(''); setMessage(r.error ?? 'PIN não aceito.'); } }
    catch { setMessage('Sem conexão com o PC.'); } finally { setBusy(false); }
  };
  return <main className="pair"><div className="wood"><form onSubmit={submit}>
    <div className="empty-art" aria-hidden="true"><Ball className="wobble"/><i className="stand"/><i className="shadow"/></div>
    <h1>Poké<em>Hub</em></h1>
    <p>Fora de casa. Digite o <strong>PIN</strong> do PC para entrar.</p>
    <div className="well"><label htmlFor="gate-pin">PIN (6 dígitos)</label>
      <div className="code">{[0, 1, 2, 3, 4, 5].map(i => <span key={i} data-on={i === pin.length ? '' : undefined}>{pin[i] ? '•' : ''}</span>)}
        <input id="gate-pin" type="password" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="off" maxLength={6} aria-describedby="gate-msg" autoFocus/></div>
      <p className="hint">Cada entrada avisa no PC. Erros seguidos bloqueiam este aparelho.</p></div>
    <button className="primary" disabled={busy || pin.length !== 6}>{busy ? 'Conferindo…' : 'Entrar'}</button>
    <p id="gate-msg" role={message ? 'alert' : 'status'} className="msg">{message}</p>
  </form></div></main>;
}
/** Em casa: pede ao PC o link de uso único (30 min) que ativa este aparelho no endereço da internet. */
function InetLink({me}: {me: Me}) {
  const [pin, setPin] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [url, setUrl] = useState<string | null>(null);
  if (!me.inet || me.inet.via || !me.inet.available) return null;
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy || pin.length !== 6) return;
    setBusy(true); setMessage('');
    try { const r = await post('/api/inet/link', {pin}); const d = r.data as {url?: unknown} | undefined; if (r.ok && typeof d?.url === 'string' && /^https:\/\/[a-z0-9-]+\.duckdns\.org(:\d+)?\/ativar\?t=/.test(d.url)) setUrl(d.url); else setMessage(r.error ?? 'Não foi possível gerar o link.'); }
    catch { setMessage('Sem conexão com o PC.'); } finally { setBusy(false); setPin(''); }
  };
  return <section className="card"><h2>Usar fora de casa</h2>
    {me.inet.active && !url && <p className="muted">Este aparelho já está ativado. Gere outro link só se trocou de navegador.</p>}
    {url ? <><p>Link pronto (vale 30 min, uma vez). <strong>Desligue o Wi-Fi</strong> e abra:</p><p><a className="primary" href={url} rel="noreferrer">Abrir o PokéHub pela internet</a></p><p className="hint">Depois, salve esse endereço na tela inicial. Fora de casa ele pede o PIN.</p></>
      : <form onSubmit={submit}><label htmlFor="link-pin">PIN do PC</label> <input id="link-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}/> <button disabled={busy || pin.length !== 6}>{busy ? '…' : 'Ativar fora de casa'}</button></form>}
    {message && <p className="msg" role="alert">{message}</p>}
  </section>;
}

function Pick({accounts, value, onChange}: {accounts: Account[]; value: string | null; onChange: (id: string) => void}) {
  return <div className="chips" role="group" aria-label="Conta">{accounts.map(a => <button key={a.id} className="chip" aria-pressed={a.id === value} onClick={() => onChange(a.id)}><i className="gem" style={{background: a.color}}/>{a.label}</button>)}</div>;
}

interface Diag { accounts: {id: string; cpuPercent: number | null; privateKb: number | null; workingSetKb: number | null}[]; hub: {cpuPercent: number | null; privateKb: number | null}; gpu: {cpuPercent: number | null; privateKb: number | null}; other: {cpuPercent: number | null; privateKb: number | null}; host: {totalKb: number; freeKb: number} }
function Health({accounts}: {accounts: Account[]}) {
  const [diag, setDiag] = useState<Diag | null>(null), [error, setError] = useState('');
  useEffect(() => {
    let alive = true, timer = 0;
    const tick = async () => { if (!document.hidden) { try { const d = await get<Diag>('/api/diag'); if (alive) { setDiag(d); setError(''); } } catch (e) { if (alive && !(e instanceof Unauthorized)) setError('Não foi possível medir agora.'); } } if (alive) timer = window.setTimeout(() => void tick(), 5000); };
    void tick(); return () => { alive = false; clearTimeout(timer); };
  }, []);
  const used = diag ? diag.host.totalKb - diag.host.freeKb : 0;
  useEffect(() => { if (diag && location.hash === '#saude') document.getElementById('saude')?.scrollIntoView(); }, [diag]);
  return <section className="card" id="saude"><h2>Saúde do PC</h2>{error && <p className="msg" role="alert">{error}</p>}{!diag ? <p className="muted" role="status">Medindo…</p> : <>
    <p>Memória do PC: <span className="big">{Math.round(used / diag.host.totalKb * 100)}%</span> <small className="muted">{mb(used)} de {mb(diag.host.totalKb)}</small></p>
    <div className="bar" data-hot={used / diag.host.totalKb > .85 ? 'alto' : used / diag.host.totalKb > .7 ? 'medio' : undefined} role="meter" aria-valuemin={0} aria-valuemax={diag.host.totalKb} aria-valuenow={used} aria-label="Memória do PC em uso"><i style={{width: `${Math.min(100, used / diag.host.totalKb * 100)}%`}}/></div>
    <ul className="rows health">{diag.accounts.map(item => <li key={item.id}><span>{accounts.find(a => a.id === item.id)?.label ?? 'Conta'}</span><span>CPU {item.cpuPercent === null ? '—' : `${num(item.cpuPercent)}%`}</span><span>{mb(item.privateKb)}</span></li>)}
      <li><span>PokéHub</span><span>CPU {diag.hub.cpuPercent === null ? '—' : `${num(diag.hub.cpuPercent)}%`}</span><span>{mb(diag.hub.privateKb)}</span></li></ul></>}</section>;
}

interface HuntRow { nome: string; regiao: string; nivel: number; xpPorHora: number; ouroPorHora: number; shinyPorHora: number | null; liberada: boolean; umHit: boolean }
type Hunt = {estado: 'sem-extensao' | 'sem-jogo' | 'sem-pokemon'} | {estado: 'ok'; pokemon: {nome: string; nivel: number}; hunts: HuntRow[]; liberadas: number; total: number} | {ok: false; error: string};
const HUNT_MSG: Record<string, string> = {'sem-extensao': 'A extensão /hunt não está ativa nesta conta (no PC).', 'sem-jogo': 'O jogo ainda não terminou de carregar.', 'sem-pokemon': 'Nenhum Pokémon ativo na conta.'};
function HuntView({id}: {id: string}) {
  const [data, setData] = useState<Hunt | null>(null), [sort, setSort] = useState<'xp' | 'ouro' | 'shiny'>('xp'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = useCallback(async () => { setBusy(true); setError(''); try { setData(await get<Hunt>(`/api/hunt/${encodeURIComponent(id)}`)); } catch (e) { if (!(e instanceof Unauthorized)) setError('Não foi possível ler agora.'); } finally { setBusy(false); } }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga assíncrona via API no mount
    setData(null); void load();
  }, [load]);
  const rows = data && 'hunts' in data ? [...data.hunts].sort((a, b) => sort === 'xp' ? b.xpPorHora - a.xpPorHora : sort === 'ouro' ? b.ouroPorHora - a.ouroPorHora : (b.shinyPorHora ?? 0) - (a.shinyPorHora ?? 0)).slice(0, 20) : [];
  return <section className="card"><h2>Onde caçar</h2>
    <div className="seg" role="group" aria-label="Ordenar por">{(['xp', 'ouro', 'shiny'] as const).map(k => <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)}>{k === 'xp' ? 'XP/h' : k === 'ouro' ? 'Ouro/h' : 'Shiny/h'}</button>)}<button onClick={() => void load()} disabled={busy}>{busy ? '…' : 'Atualizar'}</button></div>
    {error && <p className="msg" role="alert">{error}</p>}
    {!data ? <p className="muted" role="status">Lendo…</p> : 'error' in data ? <p className="muted">{data.error}</p> : data.estado !== 'ok' ? <p className="muted">{HUNT_MSG[data.estado]}</p> : <>
      <p>{data.pokemon.nome} · nível {data.pokemon.nivel} · {data.liberadas}/{data.total} hunts liberadas</p>
      <ol className="rows hunts">{rows.map(h => <li key={`${h.nome}${h.regiao}`}><strong>{h.nome}</strong><small>{h.regiao} · nv {h.nivel}{h.umHit ? ' · 1 hit' : ''}</small><span>{compact(h.xpPorHora)} XP/h</span><span>{compact(h.ouroPorHora)} ouro/h</span><span>{h.shinyPorHora === null ? '—' : `${num(h.shinyPorHora)} shiny/h`}</span></li>)}</ol></>}
  </section>;
}

interface Deal { listing: {name: string; level: number | null; potencia: number | null; nota: number | null; shiny: boolean; price: number; currency: 'gold' | 'orb' | null}; score: number; reasons: string[] }
type Market = {estado: 'indisponivel'; erro: string} | {estado: 'ok'; fonte: string; query: string; anuncios: number; paginasLidas: number; paginas: number | null; ofertas: Deal[]};
function MarketView({accounts, id, onPick}: {accounts: Account[]; id: string | null; onPick: (id: string) => void}) {
  const [data, setData] = useState<Market | null>(null), [foco, setFoco] = useState<'equilibrado' | 'qualidade' | 'desconto'>('equilibrado'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = useCallback(async () => { if (!id) return; setBusy(true); setError(''); try { setData(await get<Market>(`/api/market/${encodeURIComponent(id)}?foco=${foco}`)); } catch (e) { if (!(e instanceof Unauthorized)) setError('Não foi possível ler agora.'); } finally { setBusy(false); } }, [id, foco]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga assíncrona via API no mount
    setData(null); void load();
  }, [load]);
  return <><Pick accounts={accounts} value={id} onChange={onPick}/><section className="card"><h2>Mercado</h2>
    <div className="seg" role="group" aria-label="Foco">{(['equilibrado', 'qualidade', 'desconto'] as const).map(k => <button key={k} aria-pressed={foco === k} onClick={() => setFoco(k)}>{k === 'equilibrado' ? 'Equilibrado' : k === 'qualidade' ? 'Qualidade' : 'Desconto'}</button>)}<button onClick={() => void load()} disabled={busy}>{busy ? '…' : 'Atualizar'}</button></div>
    {error && <p className="msg" role="alert">{error}</p>}
    {!data ? <p className="muted" role="status">Lendo…</p> : data.estado !== 'ok' ? <p className="muted">{data.erro}</p> : <>
      <p className="muted">Busca “{data.query || '—'}” · {data.anuncios} anúncios ({data.paginasLidas} página{data.paginasLidas === 1 ? '' : 's'}{data.paginas ? ` de ${data.paginas}` : ''}) · fonte: {data.fonte}</p>
      <ol className="rows deals">{data.ofertas.map((d, i) => <li key={i}><strong>{d.listing.shiny ? '✨ ' : ''}{d.listing.name}</strong><small>{d.listing.level ? `nv ${d.listing.level}` : ''}{d.listing.potencia ? ` · P${d.listing.potencia}` : ''}{d.listing.nota !== null ? ` · nota ${num(d.listing.nota)}` : ''}</small><span>{compact(d.listing.price)} {d.listing.currency === 'orb' ? 'gemas' : d.listing.currency === 'gold' ? 'ouro' : ''}</span><small>{d.reasons.slice(0, 2).join(' · ')}</small></li>)}</ol></>}
  </section></>;
}

/** Link direto (#conta, #mercado, #saude…): abre a aba certa; as notificações das próximas fases vão usar isto. */
function Shell({me, onLogout, onLocked}: {me: Me; onLogout: () => void; onLocked: () => void}) {
  const [tab, setTab] = useState<Tab>(() => resolveHash(location.hash).tab), [accounts, setAccounts] = useState<Account[]>([]), [selected, setSelected] = useState<string | null>(() => resolveHash(location.hash).account ?? null);
  const [sub, setSub] = useState<Sub>('hunt'), [alerts, setAlerts] = useState<RemoteAlert[]>([]), [captures, setCaptures] = useState<RemoteCapture[]>([]);
  const [updated, setUpdated] = useState<number | null>(null), [online, setOnline] = useState(true), [now, setNow] = useState(() => Date.now());
  const [shopLog, setShopLog] = useState<ShopEvent[]>([]), acts = useActsState(me, now);
  useEffect(() => {
    const events = new EventSource('/api/events');
    const apply = (event: MessageEvent<string>) => { try { const data = JSON.parse(event.data) as {accounts: Account[]}; setAccounts(data.accounts); setUpdated(Date.now()); setOnline(true); } catch { /* quadro inválido: ignora */ } };
    events.addEventListener('state', apply as EventListener);
    events.addEventListener('capture', ((event: MessageEvent<string>) => { try { const d = JSON.parse(event.data) as {captures?: unknown}; const list = d.captures; if (Array.isArray(list)) setCaptures(old => mergeCaptures(list.filter(isRemoteCapture), old)); } catch { /* ignora */ } }) as EventListener);
    events.addEventListener('alert', ((event: MessageEvent<string>) => { try { const a: unknown = JSON.parse(event.data); if (isRemoteAlert(a)) setAlerts(old => mergeAlerts([a], old)); } catch { /* ignora */ } }) as EventListener);
    events.addEventListener('shop', ((event: MessageEvent<string>) => { try { const d = JSON.parse(event.data) as ShopEvent; if (d && typeof d === 'object' && typeof d.confirmId === 'string') setShopLog(old => [...old.slice(-150), d]); } catch { /* ignora */ } }) as EventListener);
    events.onopen = () => setOnline(true);
    events.onerror = () => { setOnline(false); void get('/api/me').catch(e => { if (e instanceof Unauthorized) onLogout(); else if (e instanceof Locked) onLocked(); }); };
    const clock = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => { events.close(); clearInterval(clock); };
  }, [onLogout, onLocked]);
  const loadAlerts = useCallback(async () => { try { const r = await get<{alerts: unknown[]}>('/api/alerts?limit=100'); if (Array.isArray(r.alerts)) setAlerts(old => mergeAlerts(r.alerts.filter(isRemoteAlert), old)); } catch { /* o histórico fica como está */ } }, []);
  const loadCaptures = useCallback(async () => { try { const r = await get<{captures: unknown[]}>('/api/captures?limit=200'); if (Array.isArray(r.captures)) setCaptures(old => mergeCaptures(old, r.captures.filter(isRemoteCapture))); } catch { /* idem */ } }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga assíncrona via API no mount
    void loadAlerts(); void loadCaptures();
  }, [loadAlerts, loadCaptures]);
  useEffect(() => {
    // links diretos: o endereço (#alertas, #contas, #conta/<id>) e as mensagens do service worker ao tocar numa notificação
    const go = (hash: string) => { const t = resolveHash(hash); setTab(t.tab); if (t.account) { setSelected(t.account); setSub('hunt'); } if (t.tab === 'alertas') void loadAlerts(); };
    const onHash = () => go(location.hash);
    const onMessage = (event: MessageEvent) => { const d = event.data as {type?: string; url?: unknown} | null; if (d?.type === 'ph-nav' && typeof d.url === 'string' && PUSH_URL_RE.test(d.url)) { history.replaceState(null, '', d.url); go(d.url); } else if (d?.type === 'ph-resync') void resyncPush(); };
    window.addEventListener('hashchange', onHash); navigator.serviceWorker?.addEventListener('message', onMessage);
    if (window.isSecureContext) void navigator.serviceWorker?.register('/sw.js').catch(() => undefined);
    return () => { window.removeEventListener('hashchange', onHash); navigator.serviceWorker?.removeEventListener('message', onMessage); };
  }, [loadAlerts]);
  const down = useMemo(() => downAccounts(alerts), [alerts]), colors = useMemo(() => new Map(accounts.map(a => [a.id, a.color])), [accounts]);
  const current = selected && accounts.some(a => a.id === selected) ? selected : accounts[0]?.id ?? null;
  const open = (id: string, to: Sub = 'hunt') => { setSelected(id); setSub(to); setTab('conta'); window.scrollTo({top: 0}); };
  const [seenAlerts, setSeenAlerts] = useState(() => Number(localStorage.getItem('ph.alertsSeen') ?? 0) || 0);
  const unseen = alerts.filter(a => Date.parse(a.at) > seenAlerts).length;
  const markSeen = () => { const t = alerts.reduce((m, a) => Math.max(m, Date.parse(a.at) || 0), now); localStorage.setItem('ph.alertsSeen', String(t)); setSeenAlerts(t); }; // até o alerta mais novo já recebido
  return <ActsProvider value={acts}>
    <header className="top"><Ball/><strong>PokéHub</strong>{me.inet?.via && <span className="via" title="Conectado pela internet">fora de casa</span>}<span className={online ? 'stamp' : 'stamp off'} role="status">{online ? `Atualizado ${ago(updated, now)}` : `Sem conexão com o PC · atualizado ${ago(updated, now)}`}</span></header>
    <main>
      {tab === 'contas' && <><Home accounts={accounts} captures={captures} alerts={alerts} down={down} now={now} onOpen={open}/>
        <LiteToggle/>
        <Health accounts={accounts}/>
        <InetLink me={me}/>
        <section className="card"><p className="muted">{me.inet?.via ? `Fora de casa, como ${me.name}.` : `Pareado como ${me.name}.`}</p>{me.inet?.via ? <button onClick={() => void post('/api/inet/lock', {}).then(onLocked)}>Bloquear (pedir o PIN de novo)</button> : <button onClick={() => { if (confirm('Sair deste aparelho? Para voltar, será preciso parear de novo.')) void post('/api/logout', {}).then(onLogout); }}>Sair deste aparelho</button>}</section></>}
      {tab === 'conta' && (current ? <><Pick accounts={accounts} value={current} onChange={setSelected}/>
        <div className="seg subtabs" role="group" aria-label="Seções da conta"><button aria-pressed={sub === 'hunt'} onClick={() => setSub('hunt')}>Onde caçar</button><button aria-pressed={sub === 'jogo'} onClick={() => setSub('jogo')}>Jogo</button><button aria-pressed={sub === 'capturas'} onClick={() => setSub('capturas')}>Capturas</button></div>
        {sub === 'jogo' ? <GameView key={current} id={current} label={accounts.find(a => a.id === current)?.label ?? ''}/> : sub === 'hunt' ? <HuntView id={current}/> : <CapturesView id={current} live={captures}/>}
        <AccountActions account={accounts.find(a => a.id === current)!}/></> : <section className="card"><p className="muted">Nenhuma conta.</p></section>)}
      {tab === 'loja' && <ShopView accounts={accounts} log={shopLog}/>}
      {tab === 'mercado' && <MarketView accounts={accounts} id={current} onPick={setSelected}/>}
      {tab === 'alertas' && <AlertsView alerts={alerts} colors={colors} now={now} onRefresh={loadAlerts}/>}
    </main>
    <nav className="tabs" aria-label="Seções">{TABS.map(t => <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} disabled={t.soon} onClick={() => { setTab(t.id); window.scrollTo({top: 0}); if (t.id === 'alertas') { void loadAlerts(); markSeen(); } if (t.id === 'loja' || t.id === 'contas' || t.id === 'conta') void acts.refresh(); }}><PixelIcon name={t.id}/>{t.label}{t.id === 'alertas' && unseen > 0 && tab !== 'alertas' && <i className="badge" aria-label={`${unseen} novos`}>{unseen > 99 ? '99+' : unseen}</i>}{t.soon && <small>em breve</small>}</button>)}</nav>
  </ActsProvider>;
}

function App() {
  const [phase, setPhase] = useState<'loading' | 'pair' | 'gate' | 'app'>('loading'), [me, setMe] = useState<Me | null>(null);
  const check = useCallback(async () => { try { setMe(await get<Me>('/api/me')); setPhase('app'); } catch (e) { setPhase(e instanceof Locked ? 'gate' : 'pair'); } }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga assíncrona via API no mount
    void check();
  }, [check]);
  const logout = useCallback(() => { setMe(null); setPhase('pair'); }, []);
  const locked = useCallback(() => { setMe(null); setPhase('gate'); }, []);
  if (phase === 'loading') return <main className="loading" role="status"><Ball className="wobble"/><p className="muted">Carregando…</p></main>;
  if (phase === 'gate') return <Gate onDone={() => void check()}/>;
  return phase === 'app' && me ? <Shell me={me} onLogout={logout} onLocked={locked}/> : <Pair onDone={() => void check()}/>;
}
createRoot(document.getElementById('root')!).render(<App/>);
