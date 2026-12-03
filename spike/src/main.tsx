import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { Profile, ProfileInput } from '../domain/profiles';
import type { DiagnosticsSample, ProcessesSample } from '../contracts/diagnostics';
import type { PerformancePrefs, StartupMode, TrayPrefs } from '../contracts/preferences';
import type { AuditFinding, AuditVerdict, ExtensionInfo } from '../contracts/extensions';
import type { UpdateInfo, UpdateStatus } from '../contracts/update';
import type { NetworkInfo, NetworkMode } from '../contracts/network';
import type { StreamPlatform, TwitchAccount, TwitchInfo } from '../contracts/twitch';
import type { MarketAlert, MarketAlertHit, MarketAlertInput } from '../domain/market-alerts';
import './style.css';
import { removeProfileAndData } from './remove-profile';
import { profileFormChanged } from './profile-form';
import { elementOf } from './element';
import { Ball, El, EmptyArt, Icon, ViewIcon, elements, icons } from './icons';
import { HuntSide, loadSidePrefs, saveSidePrefs } from './hunt-side';
import type { HuntSnapshot } from '../contracts/hunt';
import type { TeamPick } from '../contracts/team';
import type { Deadline } from '../domain/deadlines';
import type { StockRules } from '../domain/stock';
import type { StockEntry } from '../electron/stock-watch';
import type { FichaResumo, MarketScan } from '../domain/market';
import type { Colecao, FaixaPvp, Meta, RankingResumo } from '../domain/pvp';
import type { Golpe, Guerra, Guilds, Jogador, PokemonDetalhe } from '../domain/pvp-tracker';
import type { AgendaTipo } from '../domain/agenda';
import type { Mediana } from '../domain/market-history';
import type { Capture } from '../domain/captures';
import type { MarketProgress } from '../domain/market-session';
import type { ShopLineResult, ShopPlanEntry, ShopProgress, ShopRead } from '../domain/shop';
import { PairModal, RemoteSection } from './remote-section';
import { ScreenBanner } from './screen-banner';
import { UpdateModal } from './update-modal';
import { loadSoundPrefs, playAlertSound } from './alert-sound';
import { columns, COL_HEAD, MAX_PROFILES, sideWidth, TOP_BAR } from '../electron/layout';

type Result<T> = {ok:true; data:T} | {ok:false; error:string};
type Status = {id:string;state:string};
type WinState = {maximized:boolean; focused:boolean};
declare global { interface Window { pokehub: {
 win:{state():Promise<Result<WinState>>; minimize():Promise<Result<void>>; toggleMaximize():Promise<Result<void>>; close():Promise<Result<void>>; onState(callback:(state:WinState)=>void):()=>void};
 getTray():Promise<Result<TrayPrefs>>; setTray(value:Partial<TrayPrefs>):Promise<Result<TrayPrefs>>; onPerformance(callback:(value:PerformancePrefs)=>void):()=>void; getPerformance():Promise<Result<PerformancePrefs>>; setPerformance(value:Partial<PerformancePrefs>):Promise<Result<PerformancePrefs>>; suspend(id:string):Promise<Result<void>>; resume(id:string):Promise<Result<void>>; processes():Promise<Result<ProcessesSample>>;
 list(): Promise<Result<Profile[]>>; initialFocus():Promise<Result<string|null>>; getPreferences():Promise<Result<StartupMode>>; setStartupMode(mode:StartupMode):Promise<Result<StartupMode>>; create(input:ProfileInput): Promise<Result<Profile>>; update(id:string,input:ProfileInput): Promise<Result<Profile>>; remove(id:string,wipe?:boolean): Promise<Result<void>>; orphans(): Promise<Result<{count:number}>>; wipeOrphans(): Promise<Result<{queued:number}>>;
 layout(id:string|null,hide:boolean,side:boolean,panel?:number,account?:string|null): Promise<Result<void>>; onToggleExpand(callback:(id:string|null)=>void):()=>void; drag(active:boolean): Promise<Result<void>>; huntSnapshot(id:string,soLiberadas?:boolean):Promise<Result<HuntSnapshot>>; huntTeam(id:string,force?:boolean):Promise<Result<TeamPick>>; dayType:{notify():Promise<Result<boolean>>; setNotify(on:boolean):Promise<Result<boolean>>}; stock:{get():Promise<Result<{all:Record<string,StockEntry>; rules:StockRules}>>; setRules(rules:StockRules):Promise<Result<StockRules>>; refresh():Promise<Result<void>>; onChanged(callback:(all:Record<string,StockEntry>)=>void):()=>void; onOpenRestock(callback:(profileId:string)=>void):()=>void}; deadlines:{get():Promise<Result<Record<string,Deadline[]>>>; refresh():Promise<Result<void>>; notify():Promise<Result<boolean>>; setNotify(on:boolean):Promise<Result<boolean>>; onChanged(callback:(all:Record<string,Deadline[]>)=>void):()=>void}; onToggleSide(callback:()=>void):()=>void; reload(id:string): Promise<Result<void>>; restart(id:string): Promise<Result<void>>; clearSession(id:string,full?:boolean): Promise<Result<void>>; states(): Promise<Result<Record<string,string>>>; diagnostics():Promise<Result<DiagnosticsSample>>; onStatus(callback:(status:Status)=>void):()=>void; onFocus(callback:(id:string|null)=>void):()=>void; autoFocus():Promise<Result<string|null>>; onAutoFocus(callback:(id:string|null)=>void):()=>void;
 market: {badges():Promise<Result<boolean>>; setBadges(on:boolean):Promise<Result<boolean>>; alerts():Promise<Result<{alerts:MarketAlert[]; hits:MarketAlertHit[]}>>; saveAlert(id:string|null,input:MarketAlertInput):Promise<Result<{alerts:MarketAlert[]; hits:MarketAlertHit[]}>>; removeAlert(id:string):Promise<Result<{alerts:MarketAlert[]; hits:MarketAlertHit[]}>>; onAlertHit(callback:(hits:MarketAlertHit[])=>void):()=>void; testToast():Promise<Result<void>>; onOpenAlerts(callback:()=>void):()=>void; scan(id:string):Promise<Result<MarketScan>>; readAll(id:string):Promise<Result<void>>; locate(id:string,req:{key:string; page:number|null; query:string}):Promise<Result<void>>; stop(id:string):Promise<Result<boolean>>; onProgress(callback:(progress:MarketProgress)=>void):()=>void; fichas():Promise<Result<Record<string,FichaResumo>>>; medianas(keys:string[]):Promise<Result<Record<string,Mediana>>>};
 captures: {list(query?:{profileId?:string;onlyAlerts?:boolean;limit?:number;notaMin?:number|null}):Promise<Result<Capture[]>>; clear():Promise<Result<void>>; watch(open:boolean,notify?:boolean,notaMin?:number|null):Promise<Result<void>>; onNew(callback:(captures:Capture[])=>void):()=>void};
 shop: {read(id:string):Promise<Result<ShopRead>>; run(plan:ShopPlanEntry[]):Promise<Result<ShopLineResult[]>>; stop():Promise<Result<boolean>>; onProgress(callback:(progress:ShopProgress)=>void):()=>void};
 streams: {get(platform:StreamPlatform):Promise<Result<TwitchInfo>>; setChannel(platform:StreamPlatform,value:string):Promise<Result<TwitchInfo>>; link(platform:StreamPlatform,id:string):Promise<Result<TwitchInfo>>; unlink(platform:StreamPlatform,id:string):Promise<Result<TwitchInfo>>; update(platform:StreamPlatform,id:string,patch:Partial<Pick<TwitchAccount,'enabled'|'autoClaim'|'sound'>>):Promise<Result<TwitchInfo>>; show(platform:StreamPlatform,id:string):Promise<Result<TwitchInfo>>; hide(platform:StreamPlatform,id:string):Promise<Result<TwitchInfo>>; rewards(platform:StreamPlatform,id:string):Promise<Result<TwitchInfo>>; browser(platform:StreamPlatform):Promise<Result<TwitchInfo>>; onChanged(callback:(info:TwitchInfo)=>void):()=>void};
 ficha: {review():Promise<Result<boolean>>; setReview(on:boolean):Promise<Result<boolean>>};
 pvp: {meta(faixa:FaixaPvp):Promise<Result<Meta>>; ranking(nick:string):Promise<Result<RankingResumo>>; colecao(id:string):Promise<Result<Colecao>>; jogador(nick:string):Promise<Result<Jogador|null>>; pokemon(id:number):Promise<Result<PokemonDetalhe>>; golpes(faixa:FaixaPvp):Promise<Result<Golpe[]>>; guild():Promise<Result<{guilds:Guilds; guerra:Guerra|null}>>};
 agenda: {get():Promise<Result<AgendaTipo[]>>; set(on:AgendaTipo[]):Promise<Result<AgendaTipo[]>>};
 network: {get():Promise<Result<NetworkInfo>>; setMode(mode:NetworkMode):Promise<Result<NetworkInfo>>; allow(host:string):Promise<Result<NetworkInfo>>; disallow(host:string):Promise<Result<NetworkInfo>>};
 extensions: {list():Promise<Result<ExtensionInfo[]>>; detect():Promise<Result<ExtensionInfo[]>>; add():Promise<Result<ExtensionInfo[]>>; toggle(id:string,enabled:boolean):Promise<Result<ExtensionInfo[]>>; remove(id:string):Promise<Result<ExtensionInfo[]>>; approve(id:string,hosts:string[]):Promise<Result<ExtensionInfo[]>>; openStore(id:string):Promise<Result<void>>};
 updates: {get():Promise<Result<UpdateInfo>>; check():Promise<Result<UpdateInfo>>; download():Promise<Result<UpdateInfo>>; install():Promise<Result<void>>; setAuto(enabled:boolean):Promise<Result<UpdateInfo>>; onStatus(callback:(status:UpdateStatus)=>void):()=>void};
} } }
const blank: ProfileInput = {label:'',emailLabel:'',characterName:'',colorToken:'#d4a65f'};
const labels: Record<string,string> = {loading:'Carregando',ready:'Página carregada',offline:'Sem conexão',auth_required:'Login no provedor',error:'Erro ao carregar',suspended:'Conta suspensa'};
const shortLabels: Record<string,string> = {loading:'Carregando',ready:'',offline:'Offline',auth_required:'Login',error:'Erro',suspended:'Suspensa'};
// Bola de captura em quatro cores (mesma arte de build/icon.svg, sem o fundo): ids únicos por instância.
function Logo() {
 const id = useId();
 return <svg className="logo" viewBox="62 62 388 388" aria-hidden="true"><defs><clipPath id={`${id}c`}><circle cx="256" cy="256" r="184"/></clipPath><radialGradient id={`${id}s`} cx="34%" cy="28%" r="70%"><stop offset="0" stopColor="#fff" stopOpacity=".35"/><stop offset=".45" stopColor="#fff" stopOpacity="0"/></radialGradient></defs>
  <g clipPath={`url(#${id}c)`}><rect x="72" y="72" width="184" height="184" fill="#f25f5c"/><rect x="256" y="72" width="184" height="184" fill="#ffca3a"/><rect x="72" y="256" width="184" height="184" fill="#3fa7d6"/><rect x="256" y="256" width="184" height="184" fill="#59cd90"/><rect x="72" y="72" width="368" height="368" fill={`url(#${id}s)`}/><rect x="72" y="238" width="368" height="36" fill="#480e1e"/><rect x="253" y="72" width="6" height="368" fill="#480e1e"/></g>
  <circle cx="256" cy="256" r="184" fill="none" stroke="#480e1e" strokeWidth="20"/><circle cx="256" cy="256" r="66" fill="#480e1e"/><circle cx="256" cy="256" r="44" fill="#fff6ef"/><circle cx="256" cy="256" r="22" fill="none" stroke="#f1d3b7" strokeWidth="6"/></svg>;
}
// Botões da janela (Windows/Linux). Ícones em pixel art: grade 10×10 só com retângulos de coordenadas inteiras, ampliada ×2 sem suavização; a sombra é o mesmo desenho deslocado 1 pixel.
const PIX: Record<'min'|'max'|'restore'|'close',number[][]> = {
 min: [[1,6,6,2]],
 max: [[0,0,8,2],[0,2,1,6],[7,2,1,6],[1,7,6,1]],
 restore: [[2,0,6,2],[7,2,1,4],[6,5,1,1],[0,2,6,2],[0,4,1,4],[5,4,1,4],[1,7,4,1]],
 close: Array.from({length:7},(_,r) => r === 3 ? [[3,4,2,1]] : [[r,r+1,2,1],[6-r,r+1,2,1]]).flat(),
};
function PixelIcon({kind}: {kind: keyof typeof PIX}) {
 const rects = PIX[kind].map(([x,y,w,h],i) => <rect key={i} x={x} y={y} width={w} height={h}/>);
 return <svg className="pix" viewBox="0 0 10 10" width="20" height="20" shapeRendering="crispEdges" aria-hidden="true"><g className="pix-sh" transform="translate(1 1)">{rects}</g><g className="pix-fg">{rects}</g></svg>;
}
function WinControls({tray}: {tray: boolean}) {
 const [state,setState] = useState<WinState>({maximized:false,focused:true});
 useEffect(() => { void window.pokehub.win.state().then(result => { if (result.ok) setState(result.data); }).catch(() => undefined); return window.pokehub.win.onState(setState); },[]);
 const run = (action: () => Promise<unknown>) => () => { void action().catch(() => undefined); };
 return <div className="winctl" role="group" aria-label="Controles da janela" data-focused={state.focused}>
  <button aria-label="Minimizar" title="Minimizar" onClick={run(window.pokehub.win.minimize)}><PixelIcon kind="min"/></button>
  <button aria-label={state.maximized ? 'Restaurar' : 'Maximizar'} title={state.maximized ? 'Restaurar' : 'Maximizar'} onClick={run(window.pokehub.win.toggleMaximize)}><PixelIcon kind={state.maximized ? 'restore' : 'max'}/></button>
  <button className="wc-close" aria-label="Fechar" title={tray ? 'Fechar (continua na bandeja)' : 'Fechar'} onClick={run(window.pokehub.win.close)}><PixelIcon kind="close"/></button>
 </div>;
}
// Sublinhado único das abas: segue a aba ativa lida do DOM (a largura muda com rótulo, estado e media query).
function placeIndicator(el: HTMLElement | null) {
 if (!el) return;
 const tab = el.parentElement?.querySelector<HTMLElement>('.tab[aria-pressed=true]');
 el.dataset.on = String(Boolean(tab));
 if (!tab) return;
 el.style.width = `${tab.offsetWidth - 20}px`;
 el.style.transform = `translateX(${tab.offsetLeft + 10}px)`;
 el.style.setProperty('--c',tab.style.getPropertyValue('--c'));
}
const verdicts: Record<AuditVerdict,string> = {leitura:'Só leitura',interage:'Interage com a página',externa:'Acessa outros sites',bloqueada:'Bloqueada'};
const findingLabels: Record<AuditFinding['kind'],string> = {network:'Rede fora do jogo',link:'Link',fetch:'Rede/socket',click:'Clique',dispatch:'Evento na página',send:'Envio por socket',eval:'Código dinâmico',obfuscation:'Ofuscação',info:'Informação',skipped:'Não auditado'};
const SMART_MARKET_ID = 'lhfeijlnlbglakplddjgbaopgcdfkcmm';
const extSignature = (list: ExtensionInfo[]) => list.map(item => `${item.id}|${item.path}|${item.enabled}|${item.approvedHosts.join(';')}`).join(',');
const fairUse = 'Use apenas suas contas e respeite o limite total do jogo.';
type Section = 'accounts' | 'ext' | 'upd' | 'layout' | 'remote' | 'diag';
const sections: {id: Section; label: string}[] = [{id:'accounts',label:'Contas'},{id:'ext',label:'Extensões'},{id:'upd',label:'Atualizações'},{id:'layout',label:'Layout'},{id:'remote',label:'Acesso remoto'},{id:'diag',label:'Diagnóstico'}];
const expandHint = 'Ctrl+Shift+Enter alterna de qualquer lugar (inclusive dentro do jogo); Esc ou Ctrl+Enter na barra e nos cabeçalhos também voltam à grade.';
const fmtCpu = (value: number | null) => value === null ? '—' : `${new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(value)}%`;
const fmtMem = (kb: number | null) => kb === null ? '—' : `${new Intl.NumberFormat('pt-BR',{maximumFractionDigits:0}).format(kb / 1024)} MB`;
const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName));
function App() {
 const [profiles,setProfiles] = useState<Profile[]>([]);
 const [states,setStates] = useState<Record<string,string>>({});
 const [focus,setFocus] = useState<string|null>(null);
 const [expandedId,setExpandedId] = useState<string|null>(null); // conta aberta por "Expandir" a partir da grade: Esc/o mesmo botão voltam à grade
 const [autoFocus,setAutoFocus] = useState<string|null>(null);
 const [editor,setEditor] = useState<'new'|'manage'|string|null>(null);
 const [editorFrom,setEditorFrom] = useState<'manage'|null>(null); // o formulário de perfil foi aberto por Gerenciar → Contas: volta para lá
 const [section,setSection] = useState<Section>('accounts');
 const [form,setForm] = useState<ProfileInput>(blank);
 const [initialForm,setInitialForm] = useState<ProfileInput>(blank);
 const [message,setMessage] = useState('');
 const [busy,setBusy] = useState(false);
 const [ask,setAsk] = useState<{kind:'remove'|'removeData'|'clear'; profile:Profile; wipe:boolean} | null>(null); // confirmação de remoção/limpeza (com a opção de apagar o login em disco)
 const [orphans,setOrphans] = useState(0); // pastas de sessão sem perfil
 const [loaded,setLoaded] = useState(false);
 const [loadError,setLoadError] = useState(false);
 const [diagnostics,setDiagnostics] = useState<DiagnosticsSample | null>(null);
 const [startupMode,setStartupMode] = useState<StartupMode | null>(null);
 const [savedStartupMode,setSavedStartupMode] = useState<StartupMode | null>(null);
 const [settingsSaved,setSettingsSaved] = useState(false);
 const [ext,setExt] = useState<ExtensionInfo[] | null>(null);
 const [net,setNet] = useState<NetworkInfo | null>(null);
 const [openFindings,setOpenFindings] = useState<string | null>(null);
 const [upd,setUpd] = useState<UpdateInfo | null>(null);
 const [updOpen,setUpdOpen] = useState(false); // modal da atualização
 const [extReload,setExtReload] = useState(false);
 const [side,setSide] = useState(false);
 const [sidePick,setSidePick] = useState<string|null>(null);
 const [sidePrefs,setSidePrefs] = useState(loadSidePrefs);
 useEffect(() => saveSidePrefs(sidePrefs),[sidePrefs]);
 const [size,setSize] = useState(() => ({w:window.innerWidth,h:window.innerHeight}));
 useEffect(() => {
   const update = () => setSize({w:window.innerWidth,h:window.innerHeight});
   window.addEventListener('resize',update);
   return () => window.removeEventListener('resize',update);
 },[]);
 const focusEventReceived = useRef(false);
 const hoverCol = useRef<string|null>(null); // última coluna sob o ponteiro: alvo do Ctrl+Enter
 const indicator = useRef<HTMLElement>(null);
 useEffect(() => {
   const place = () => placeIndicator(indicator.current);
   window.addEventListener('resize',place);
   return () => window.removeEventListener('resize',place);
 },[]);
 const [perf,setPerf] = useState<PerformancePrefs>({lite:false,muteUnfocused:false});
 const [tray,setTray] = useState<TrayPrefs>({onClose:true,onMinimize:true,hintShown:false});
 const [procs,setProcs] = useState<ProcessesSample | null>(null);
 const [fichaReview,setFichaReview] = useState<boolean | null>(null); // análise "Para caçar" na ficha do jogo
 const [dayNotify,setDayNotify] = useState<boolean | null>(null); // aviso da tipagem do dia
 const [deadlineNotify,setDeadlineNotify] = useState<boolean | null>(null); // lembretes de prazo
 useEffect(() => { if (editor === 'manage' && section === 'layout') void window.pokehub.deadlines.notify().then(result => { if (result.ok) setDeadlineNotify(result.data); }).catch(() => undefined); },[editor,section]);
 async function changeDeadlineNotify(on: boolean) { setDeadlineNotify(on); try { const result = await window.pokehub.deadlines.setNotify(on); if (!result.ok) { setDeadlineNotify(!on); setMessage(result.error); } } catch { setDeadlineNotify(!on); setMessage('Não foi possível salvar os lembretes.'); } }
 useEffect(() => { if (editor === 'manage' && section === 'layout') void window.pokehub.dayType.notify().then(result => { if (result.ok) setDayNotify(result.data); }).catch(() => undefined); },[editor,section]);
 async function changeDayNotify(on: boolean) { setDayNotify(on); try { const result = await window.pokehub.dayType.setNotify(on); if (!result.ok) { setDayNotify(!on); setMessage(result.error); } } catch { setDayNotify(!on); setMessage('Não foi possível salvar o aviso da tipagem.'); } }
 useEffect(() => { if (editor === 'manage' && section === 'layout') void window.pokehub.ficha.review().then(result => { if (result.ok) setFichaReview(result.data); }).catch(() => undefined); },[editor,section]);
 async function changeFichaReview(on: boolean) { setFichaReview(on); try { const result = await window.pokehub.ficha.setReview(on); if (!result.ok) { setFichaReview(!on); setMessage(result.error); } } catch { setFichaReview(!on); setMessage('Não foi possível salvar a opção da ficha.'); } }
 useEffect(() => { if (editor === 'manage' && section === 'accounts') void window.pokehub.orphans().then(result => { if (result.ok) setOrphans(result.data.count); }).catch(() => undefined); },[editor,section,profiles]);
 const [memLimitGb,setMemLimitGb] = useState(() => { try { const value = Number(localStorage.getItem('pokehub.memLimitGb')); return value > 0 ? value : 2; } catch { return 2; } });
 useEffect(() => { try { localStorage.setItem('pokehub.memLimitGb',String(memLimitGb)); } catch { /* preferência só não persiste */ } },[memLimitGb]);
 useEffect(() => { if (perf.lite) document.documentElement.dataset.lite = ''; else delete document.documentElement.dataset.lite; },[perf.lite]); // Modo leve: sem animações (CSS)
 useEffect(() => { void window.pokehub.getPerformance().then(result => { if (result.ok) setPerf(result.data); }).catch(() => undefined); },[]);
 useEffect(() => { void window.pokehub.getTray().then(result => { if (result.ok) setTray(result.data); }).catch(() => undefined); return window.pokehub.onPerformance(setPerf); },[]); // o menu da bandeja também muda o Modo leve
 async function refresh() {
   const result = await window.pokehub.list();
   if (result.ok) {setProfiles(result.data);setLoadError(false);} else {setLoadError(true);setMessage(result.error);}
   setLoaded(true);
 }
 async function initialize() {
   const [profilesResult,focusResult] = await Promise.all([window.pokehub.list(),window.pokehub.initialFocus()]);
   if (!profilesResult.ok || !focusResult.ok) {
     setLoadError(true);setMessage(!profilesResult.ok ? profilesResult.error : !focusResult.ok ? focusResult.error : '');setLoaded(true);return;
   }
   setProfiles(profilesResult.data);
   if (!focusEventReceived.current) setFocus(focusResult.data);
   setLoadError(false);setLoaded(true);
 }
 useEffect(() => {
   let receivedAutoFocus = false;
   const unsubscribeAutoFocus = window.pokehub.onAutoFocus(id => {receivedAutoFocus = true;setAutoFocus(id);});
   void window.pokehub.autoFocus().then(result => {if (result.ok && !receivedAutoFocus) setAutoFocus(result.data);}).catch(() => setMessage('Não foi possível consultar o layout.'));
   const unsubscribeFocus = window.pokehub.onFocus(id => {focusEventReceived.current = true;setFocus(id);});
   const unsubscribe = window.pokehub.onStatus(({id,state}) => setStates(old => ({...old,[id]:state})));
   const unsubscribeUpdate = window.pokehub.updates.onStatus(status => setUpd(old => old ? {...old,status} : old));
   void window.pokehub.updates.get().then(result => {if (result.ok) setUpd(result.data);}).catch(() => undefined);
   // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial assíncrona via IPC no mount
   void initialize().catch(() => {setMessage('Não foi possível carregar os perfis.');setLoadError(true);setLoaded(true);});
   void window.pokehub.states().then(result => {if(result.ok) setStates(old => ({...result.data,...old}));}).catch(() => setMessage('Não foi possível consultar os estados das sessões.'));
   return () => {unsubscribe();unsubscribeFocus();unsubscribeAutoFocus();unsubscribeUpdate();};
 },[]);
 if (expandedId !== null && focus !== expandedId) setExpandedId(null); // qualquer outra troca de foco encerra o "expandido"
 const active = profiles.find(p => p.id === (focus ?? autoFocus));
 useLayoutEffect(() => placeIndicator(indicator.current),[active?.id,profiles,states,editor,size.w,loaded]); // reposiciona só quando a aba ou a largura muda
 // A lateral "Onde caçar?" vale em qualquer modo (grade, foco, expandido). Se a grade não couber ao lado dela, o processo principal reduz colunas/linhas
 // e, em último caso, mostra só a conta escolhida na lateral (foco automático). Largura: sideWidth() em electron/layout.ts.
 const sideAllowed = loaded && !loadError && profiles.length > 0;
 const sideShown = side && sideAllowed && editor === null;
 useEffect(() => window.pokehub.onToggleSide(() => { if (sideAllowed && editor === null) setSide(open => !open); }),[sideAllowed,editor]);
 // modais desenhados na interface (atualização, confirmação) ficam embaixo das views do jogo, que são nativas: escondê-las enquanto abertos
 const overlay = ask !== null || (updOpen && upd !== null && (upd.status.state === 'available' || upd.status.state === 'downloading' || upd.status.state === 'ready'));
 useEffect(() => { if (loaded) void window.pokehub.layout(focus,editor !== null || loadError || overlay,sideShown,sidePrefs.width,sideShown ? sidePick : null).then(result => {if (!result.ok) setMessage(result.error);}).catch(() => setMessage('Falha de comunicação com o aplicativo.')); },[focus,editor,loaded,loadError,overlay,profiles.length,sideShown,sidePrefs.width,sidePick]);
 const unsavedProfile = editor !== null && editor !== 'manage' && editor !== 'pair' && profileFormChanged(initialForm,form);
 const unsavedSettings = editor === 'manage' && startupMode !== null && savedStartupMode !== null && startupMode !== savedStartupMode;
 useEffect(() => {
   if (!unsavedProfile && !unsavedSettings && !busy) return;
   const preventUnload = (event: BeforeUnloadEvent) => {event.preventDefault();event.returnValue = '';};
   window.addEventListener('beforeunload',preventUnload);
   return () => window.removeEventListener('beforeunload',preventUnload);
 },[unsavedProfile,unsavedSettings,busy]);
 function canLeaveEditor() { return !(unsavedProfile || unsavedSettings) || window.confirm('Descartar alterações não salvas?'); }
 // Fecha qualquer tela (formulário, Gerenciar) e opcionalmente muda o foco.
 function go(id: string|null|undefined) { if (!canLeaveEditor()) return; setEditor(null);setEditorFrom(null);setMessage('');if (id !== undefined) setFocus(id); }
 // Salvar/cancelar/remover um perfil volta a Gerenciar se foi de lá que o formulário abriu.
 function closeEditor() { const back = editor === 'manage' || editorFrom === 'manage'; setEditor(back ? 'manage' : null);setEditorFrom(null); }
 function openEditor(profile?: Profile) {
   if (editor !== 'manage' && !canLeaveEditor()) return;
   const values = profile ? {label:profile.label,emailLabel:profile.emailLabel,characterName:profile.characterName,colorToken:profile.colorToken} : blank;
   setEditorFrom(editor === 'manage' ? 'manage' : null);setMessage('');setForm(values);setInitialForm(values);setEditor(profile?.id ?? 'new');
 }
 async function submit(event: FormEvent) {
   event.preventDefault(); if (!editor || busy) return; setBusy(true);setMessage('');
   try { const result = editor === 'new' ? await window.pokehub.create(form) : await window.pokehub.update(editor,form);
     if (!result.ok) {setMessage(result.error);return;} await refresh();closeEditor();
   } catch {setMessage('Falha de comunicação com o aplicativo.');} finally {setBusy(false);}
 }
 function remove(profile: Profile) { setAsk({kind:'remove',profile,wipe:true}); }
 async function removeNow(profile: Profile, wipe: boolean) {
   setBusy(true);try {const result = await window.pokehub.remove(profile.id,wipe);if (!result.ok) {setMessage(result.error);return;} if (focus === profile.id) setFocus(null);closeEditor();await refresh();} catch {setMessage('Falha de comunicação com o aplicativo.');} finally {setBusy(false);}
 }
 function removeWithData(profile: Profile) { setAsk({kind:'removeData',profile,wipe:true}); }
 async function removeWithDataNow(profile: Profile) {
   setBusy(true); setMessage('');
   try {
     const result = await removeProfileAndData({clear: async () => (await window.pokehub.clearSession(profile.id)).ok, remove: async () => (await window.pokehub.remove(profile.id,true)).ok});
     if (result === 'clear-failed') {setMessage('Não foi possível confirmar a limpeza. O perfil foi mantido; os dados podem ter sido parcialmente apagados.');return;}
     if (result === 'remove-failed') {setMessage('Os dados foram limpos, mas não foi possível confirmar a remoção do perfil. Atualize a lista e verifique.');await refresh();return;}
     if (focus === profile.id) setFocus(null); closeEditor(); await refresh();
   } catch {setMessage('Não foi possível concluir a operação. Atualize a lista e verifique o perfil.');}
   finally {setBusy(false);}
 }
 async function wipeOrphans() {
   setBusy(true);
   try {const result = await window.pokehub.wipeOrphans(); if (result.ok) {setOrphans(0); setMessage(result.data.queued > 0 ? `${result.data.queued} pasta(s) de sessão antiga serão apagadas no próximo início.` : 'Nada a apagar.');} else setMessage(result.error);}
   catch {setMessage('Não foi possível agendar o apagamento.');}
   finally {setBusy(false);}
 }
 async function confirmAsk() {
   const current = ask; if (!current) return; setAsk(null);
   if (current.kind === 'remove') await removeNow(current.profile,current.wipe);
   else if (current.kind === 'removeData') await removeWithDataNow(current.profile);
   else await clearSessionNow(current.profile,current.wipe);
 }
 async function sampleDiagnostics() {
   setBusy(true); setMessage('');
   try { const result = await window.pokehub.diagnostics(); if (result.ok) setDiagnostics(result.data); else setMessage(result.error); }
   catch { setMessage('Não foi possível obter o diagnóstico local.'); }
   finally { setBusy(false); }
 }
 // Monitor por conta: atualiza a cada 4 s só com Gerenciar → Diagnóstico aberto e a janela visível.
 useEffect(() => {
   if (editor !== 'manage' || section !== 'diag') return;
   let alive = true, timer = 0;
   const tick = async () => {
     if (!document.hidden) { try { const result = await window.pokehub.processes(); if (alive && result.ok) setProcs(result.data); } catch { /* tenta de novo no próximo ciclo */ } }
     if (alive) timer = window.setTimeout(() => void tick(),4000);
   };
   void tick();
   return () => { alive = false; clearTimeout(timer); setProcs(null); };
 },[editor,section]);
 async function changePerf(change: Partial<PerformancePrefs>) {
   try { const result = await window.pokehub.setPerformance(change); if (result.ok) setPerf(result.data); else setMessage(result.error); }
   catch { setMessage('Não foi possível salvar o Modo leve.'); }
 }
 async function changeTray(change: Partial<TrayPrefs>) {
   try { const result = await window.pokehub.setTray(change); if (result.ok) setTray(result.data); else setMessage(result.error); }
   catch { setMessage('Não foi possível salvar a opção da bandeja.'); }
 }
 async function suspendToggle(id: string, suspended: boolean) {
   try { const result = await (suspended ? window.pokehub.resume(id) : window.pokehub.suspend(id)); if (!result.ok) setMessage(result.error); }
   catch { setMessage('Não foi possível alterar a conta.'); }
 }
 function selectSection(next: Section) {
   setSection(next);setMessage('');
   if (next === 'diag') {setDiagnostics(null);void sampleDiagnostics();}
 }
 // Gerenciar: contas, extensões, atualizações, layout e diagnóstico numa tela só. Os dados são carregados ao abrir.
 async function openManage(target: Section = 'accounts') {
   if (editor !== 'manage' && !canLeaveEditor()) return;
   setEditor('manage');setEditorFrom(null);setSection(target);setStartupMode(null);setSavedStartupMode(null);setSettingsSaved(false);setExt(null);setNet(null);setExtReload(false);setOpenFindings(null);setDiagnostics(null);setMessage('');setBusy(true);
   try {const result=await window.pokehub.getPreferences();if(result.ok) {setStartupMode(result.data);setSavedStartupMode(result.data);}else setMessage(result.error);
     const extensions=await window.pokehub.extensions.list();if(extensions.ok) setExt(extensions.data);
     const network=await window.pokehub.network.get();if(network.ok) setNet(network.data);
     const info=await window.pokehub.updates.get();if(info.ok) setUpd(info.data);}
   catch {setMessage('Não foi possível carregar as configurações.');}
   finally {setBusy(false);}
   if (target === 'diag') void sampleDiagnostics();
 }
 async function saveSettings() {
   if (!startupMode || busy) return;
   setBusy(true);setMessage('');setSettingsSaved(false);
   try {const result=await window.pokehub.setStartupMode(startupMode);if(result.ok){setStartupMode(result.data);setSavedStartupMode(result.data);setSettingsSaved(true);}else setMessage(result.error);}
   catch {setMessage('Não foi possível salvar as configurações.');}
   finally {setBusy(false);}
 }
 // As extensões aplicam na hora (não dependem de "Salvar"); páginas já abertas só mudam ao recarregar.
 async function changeExtensions(action: () => Promise<Result<ExtensionInfo[]>>) {
   if (busy) return;
   setBusy(true);setMessage('');
   try {
     const result=await action();
     if (!result.ok) {setMessage(result.error);return;}
     if (ext && result.data.some(item => item.sessions > 0) && extSignature(result.data) !== extSignature(ext)) setExtReload(true);
     setExt(result.data);
   } catch {setMessage('Não foi possível atualizar as extensões.');}
   finally {setBusy(false);}
 }
 // Rede das contas: aplica na hora, sem "Salvar".
 async function changeNetwork(action: () => Promise<Result<NetworkInfo>>) {
   if (busy) return;
   setBusy(true);setMessage('');
   try {const result=await action();if(result.ok) setNet(result.data);else setMessage(result.error);}
   catch {setMessage('Não foi possível atualizar a rede das contas.');}
   finally {setBusy(false);}
 }
 async function removeExtension(item: ExtensionInfo) {
   if (!window.confirm(`Remover “${item.name}” da lista? A pasta da extensão não é apagada.`)) return;
   await changeExtensions(() => window.pokehub.extensions.remove(item.id));
 }
 async function approveExtension(item: ExtensionInfo) {
   const sites = item.hosts.join(', ');
   if (!window.confirm(`Permitir que “${item.name}” acesse ${sites}?\n\nA extensão roda dentro das suas sessões do jogo e passará a fazer requisições a esses sites; eles verão o seu IP. O PokéHub não vê nem filtra esse tráfego. Só permita se você confia na extensão e nesses sites.\n\nSe a extensão passar a acessar outro site, o PokéHub deixa de carregá-la e pergunta de novo.`)) return;
   await changeExtensions(() => window.pokehub.extensions.approve(item.id,item.hosts));
 }
 async function reloadSessions() {
   if (busy) return;
   setBusy(true);setMessage('');
   try {
     const results=await Promise.all(profiles.map(profile => window.pokehub.reload(profile.id)));
     if (results.every(result => result.ok)) setExtReload(false); else setMessage('Nem todas as sessões recarregaram. Use “Recarregar” em cada sessão.');
   } catch {setMessage('Não foi possível recarregar as sessões.');}
   finally {setBusy(false);}
 }
// Atualização do app: o selo da barra e a seção de Gerenciar usam o mesmo estado.
 async function updateAction(action: () => Promise<Result<UpdateInfo>>) {
   try {const result=await action();if (result.ok) setUpd(result.data);else setMessage(result.error);}
   catch {setMessage('Não foi possível falar com o atualizador.');}
 }
 // Alerta do RMT: o som toca aqui (a interface vive mesmo com a janela na bandeja); "Ver" no aviso abre o Assistente → Mercado.
 const [sideTab,setSideTab] = useState<{tab:'mercado' | 'loja'; n:number; profileId?: string} | null>(null);
 useEffect(() => {
   const offHit = window.pokehub.market.onAlertHit(() => { const prefs = loadSoundPrefs(); if (prefs.on) playAlertSound(prefs); });
   const offOpen = window.pokehub.market.onOpenAlerts(() => { setEditor(null); setSide(true); setSideTab(old => ({tab:'mercado', n:(old?.n ?? 0) + 1})); });
   const offStock = window.pokehub.stock.onOpenRestock(profileId => { setEditor(null); setSide(true); setSideTab(old => ({tab:'loja', n:(old?.n ?? 0) + 1, profileId})); });
   return () => { offHit(); offOpen(); offStock(); };
 },[]);
 const [updStarted,setUpdStarted] = useState(false); // o usuário pediu pelo modal: ao terminar o download, instala sozinho
 const startUpdate = () => { setUpdStarted(true); void updateAction(window.pokehub.updates.download); };
 const closeUpdate = () => { setUpdOpen(false); setUpdStarted(false); };
 async function installUpdate() {
   if (!canLeaveEditor()) return;
   try {const result=await window.pokehub.updates.install();if (!result.ok) setMessage(result.error);}
   catch {setMessage('Não foi possível reiniciar para atualizar.');}
 }
 const updState = upd?.status;
 // O selo só abre o modal; baixar e instalar acontecem lá (com progresso e reinício automático).
 const updatePill = updState?.state === 'available' ? <button className="update" aria-label={`Atualização ${updState.version ?? ''} disponível`} title={`Versão ${updState.version ?? ''} disponível: ver novidades e atualizar`} onClick={() => setUpdOpen(true)}><Icon d={icons.download}/><span className="u-long">Atualização {updState.version}</span><span className="u-short">{updState.version}</span></button>
  : updState?.state === 'downloading' ? <button className="update" aria-label={`Baixando a atualização, ${updState.percent ?? 0}%`} title="Ver o download da atualização" onClick={() => setUpdOpen(true)}><Icon d={icons.download}/><span className="u-long">Baixando {updState.percent ?? 0}%</span><span className="u-short">{updState.percent ?? 0}%</span></button>
  : updState?.state === 'ready' ? <button className="update ready" aria-label="Reiniciar e atualizar" title="Instala a atualização e abre o PokéHub de novo" onClick={() => setUpdOpen(true)}><Icon d={icons.restart}/><span className="u-long">Reiniciar e atualizar</span><span className="u-short">Reiniciar</span></button> : null;
 const updText = !upd ? '' : {idle:'Ainda não verificado.',checking:'Verificando…',available:`Versão ${upd.status.version ?? ''} disponível.`,none:'Você já usa a versão mais recente.',downloading:`Baixando… ${upd.status.percent ?? 0}%`,ready:'Atualização baixada. Reinicie para instalar.',error:'A última verificação falhou.',disabled:'A atualização automática só funciona no aplicativo instalado.'}[upd.status.state];
 function clearSession(profile: Profile) { setAsk({kind:'clear',profile,wipe:false}); }
 async function clearSessionNow(profile: Profile, full: boolean) {
   setBusy(true); setMessage('');
   try {const result = await window.pokehub.clearSession(profile.id,full); setMessage(result.ok ? (full ? 'Dados locais da sessão apagados; o restante no disco será apagado no próximo início. Entre novamente no jogo.' : 'Dados locais da sessão apagados. Entre novamente no jogo.') : result.error);}
   catch {setMessage('A limpeza pode ter sido parcial. Verifique a sessão e tente novamente.');}
   finally {setBusy(false);}
 }
 async function reload(id: string) {
   try {const result = await window.pokehub.reload(id); if (!result.ok) setMessage(result.error);}
   catch {setMessage('Não foi possível recarregar a sessão.');}
 }
 async function restart(id: string) {
   try {const result = await window.pokehub.restart(id); if (!result.ok) setMessage(result.error);}
   catch {setMessage('Não foi possível reabrir a sessão.');}
 }
 const focusIndex = active ? profiles.indexOf(active) : null;
 const colsShown = loaded && !loadError && editor === null && profiles.length > 0;
 const rects = colsShown ? columns(Math.max(0,size.w),Math.max(size.h,TOP_BAR),profiles.length,focusIndex,sideWidth(size.w,sideShown,sidePrefs.width)) : [];
 // Expandir uma conta é o foco nela, lembrando que veio da grade; as sessões continuam abertas (nada recarrega).
 const expand = (id: string) => {setExpandedId(id);setFocus(id);};
 const collapse = () => {setExpandedId(null);setFocus(null);};
 useEffect(() => {
   const toggle = (id: string|null) => {
     if (!colsShown || busy) return;
     if (focus !== null) {setExpandedId(null);setFocus(null);return;}
     const target = [id,hoverCol.current].find(candidate => candidate && profiles.some(p => p.id === candidate)) ?? profiles[0]?.id;
     if (target) {setExpandedId(target);setFocus(target);}
   };
   const key = (event: KeyboardEvent) => {
     if (event.defaultPrevented || event.altKey || event.metaKey) return;
     if (event.key === 'Escape' && expandedId !== null && colsShown && !typing(event.target)) {event.preventDefault();setExpandedId(null);setFocus(null);}
     else if (event.key === 'Enter' && event.ctrlKey && !event.shiftKey && !typing(event.target)) {event.preventDefault();toggle(null);}
   };
   window.addEventListener('keydown',key);
   const unsubscribe = window.pokehub.onToggleExpand(toggle);
   return () => {window.removeEventListener('keydown',key);unsubscribe();};
 },[colsShown,busy,focus,expandedId,profiles]);
 const barAlert = message !== '' && editor === null && (loadError || profiles.length > 0);
 const smallWindow = 'Janela pequena: exibindo uma sessão por vez. Amplie para ver a grade.';
 return <>
 {updOpen && upd && (upd.status.state === 'available' || upd.status.state === 'downloading' || upd.status.state === 'ready') && <UpdateModal status={upd.status} current={upd.version} started={updStarted} onStart={startUpdate} onInstall={() => void installUpdate()} onClose={closeUpdate}/>}
 {ask && <div className="ask-dialog" role="alertdialog" aria-modal="true" aria-label="Confirmação"><div className="shop-dlg-body">
  <h2>{ask.kind === 'clear' ? 'Limpar dados da sessão' : ask.kind === 'remove' ? 'Remover perfil' : 'Apagar perfil e dados'}</h2>
  <p>{ask.kind === 'clear' ? `Apagar os dados locais da sessão de “${ask.profile.label}”? Você precisará entrar novamente. Esta ação não pode ser desfeita.` : ask.kind === 'remove' ? `Remover o perfil “${ask.profile.label}”?` : `Apagar o perfil “${ask.profile.label}” e os dados locais de sua sessão? A ação é irreversível e exigirá novo login. As pastas de login em disco são apagadas no próximo início do PokéHub.`}</p>
  {ask.kind !== 'removeData' && <label className="ask-opt"><input type="checkbox" checked={ask.wipe} onChange={event => setAsk({...ask,wipe:event.target.checked})}/>{ask.kind === 'remove' ? 'Também apagar os dados de login deste perfil no disco' : 'Apagar também tudo no disco no próximo início (limpeza completa)'}</label>}
  <div className="shop-dlg-btns"><button autoFocus onClick={() => setAsk(null)}>Cancelar</button><button className="danger" onClick={() => void confirmAsk()}>Confirmar</button></div>
 </div></div>}
 <header className="bar" onDoubleClick={event => { const t = event.target as HTMLElement; if (t === event.currentTarget || t.closest('.brand') || t.tagName === 'NAV') void window.pokehub.win.toggleMaximize().catch(() => undefined); }}><div className="brand"><Logo/><strong>PokéHub</strong></div>
 {barAlert ? <div className="bar-alert" role="alert"><span title={message}>{message}</span><button className="icon" aria-label="Dispensar aviso" title="Dispensar aviso" onClick={() => setMessage('')}><Icon d={icons.close}/></button></div> :
 <nav aria-label="Sessões"><div className="seg" role="group" aria-label="Visualização"><button disabled={!loaded || loadError || busy} aria-keyshortcuts="Control+0" title={autoFocus ? smallWindow : 'Grade (Ctrl+0)'} aria-pressed={!active} onClick={() => go(null)}><ViewIcon mode="grid"/><span>Grade</span></button><button disabled={!loaded || loadError || busy || profiles.length === 0} title="Focar uma sessão" aria-pressed={Boolean(active)} onClick={() => go(active?.id ?? profiles[0]?.id ?? null)}><ViewIcon mode="focus"/><span>Foco</span></button></div>{autoFocus && <span className="sr" role="status">{smallWindow}</span>}{profiles.map((p,index) => {const state=states[p.id] ?? '';const label=labels[state] ?? 'Iniciando';const short=shortLabels[state] ?? 'Iniciando';return <button key={p.id} className="tab" style={{'--c':p.colorToken} as CSSProperties} disabled={!loaded || loadError || busy} aria-keyshortcuts={`Control+${index+1}`} aria-label={`${p.label} · ${label}`} title={`Focar ${p.label} (Ctrl+${index+1}) · ${label}`} aria-pressed={active?.id===p.id} onClick={() => go(p.id)}><El color={p.colorToken}/><span className="name">{p.label}</span><span className="st" data-state={state}><b/><span className="sr">{label}</span>{short && <small aria-hidden="true">{short}</small>}</span></button>;})}<i className="ind" ref={indicator} aria-hidden="true"/></nav>}
 <ScreenBanner/><div className="tools">{updatePill}<button className="icon" disabled={!sideAllowed || busy} aria-label="Assistente: caçar e mercado" aria-keyshortcuts="Control+H" title="Assistente: onde caçar e mercado (Ctrl+H)" aria-pressed={sideShown} onClick={() => {if (editor === null) setSide(!side); else if (canLeaveEditor()) {setEditor(null);setEditorFrom(null);setMessage('');setSide(true);}}}><Icon d={icons.target}/></button><button className="icon" disabled={!loaded || busy} aria-label="Gerenciar" title="Gerenciar contas, extensões, atualizações e layout" aria-pressed={editor==='manage' || editorFrom==='manage'} onClick={() => void openManage()}><Icon d={icons.gear}/></button><button className="primary" disabled={!loaded || loadError || profiles.length >= MAX_PROFILES || busy} title={profiles.length >= MAX_PROFILES ? `Limite de ${MAX_PROFILES} perfis atingido` : 'Novo perfil'} onClick={() => openEditor()}><Icon d={icons.plus}/><span>Perfil</span></button></div><WinControls tray={tray.onClose}/></header>
 {editor === 'manage' && <main><section className="panel manage" aria-busy={busy}>
  <div className="manage-nav" role="group" aria-label="Seções de Gerenciar">{sections.map(item => <button key={item.id} aria-pressed={section === item.id} onClick={() => selectSection(item.id)}>{item.label}</button>)}<span className="grow"/><button onClick={() => go(undefined)}>Fechar</button></div>
  <div className="manage-body"><h1>Gerenciar · {sections.find(item => item.id === section)?.label}</h1>
  {section === 'accounts' && <section aria-label="Contas">
   <p>Seus perfis do jogo. Cada um usa uma sessão local separada.</p>
   {orphans > 0 && <p className="note" role="status">Dados órfãos encontrados: {orphans}. <button disabled={busy} onClick={() => void wipeOrphans()}>Apagar no próximo início</button></p>}
   {profiles.length === 0 ? <p className="ext-state" data-on="false">Nenhum perfil ainda.</p> : <ul className="acc-list">{profiles.map(p => {const state=states[p.id] ?? '';return <li key={p.id} className="acc-row" style={{'--c':p.colorToken} as CSSProperties}>
    <div className="acc-main"><El color={p.colorToken}/><strong>{p.label}</strong><span className="pill" data-state={state}>{labels[state] ?? 'Iniciando'}</span></div>
    <small>{p.characterName ? `${p.characterName} · ` : ''}{p.emailLabel}</small>
    <div className="actions"><button disabled={busy} onClick={() => openEditor(p)}>Editar</button><button disabled={busy || state === 'suspended'} onClick={() => void reload(p.id)}>Recarregar</button><button disabled={busy} onClick={() => void suspendToggle(p.id,state === 'suspended')}>{state === 'suspended' ? 'Retomar' : 'Suspender'}</button><button disabled={busy} onClick={() => void restart(p.id)}>Reabrir sessão</button><button disabled={busy} onClick={() => void clearSession(p)}>Limpar dados</button><button className="danger" disabled={busy} onClick={() => void remove(p)}>Remover</button></div></li>;})}</ul>}
   <div className="actions"><button className="primary" disabled={busy || loadError || profiles.length >= MAX_PROFILES} title={profiles.length >= MAX_PROFILES ? `Limite de ${MAX_PROFILES} perfis atingido` : 'Novo perfil'} onClick={() => openEditor()}><Icon d={icons.plus}/>Novo perfil</button></div>
   <p className="note">{fairUse}</p></section>}
  {section === 'ext' && (ext ? <section className="ext" aria-label="Extensões">
  {ext.length === 0 && <p className="ext-state" data-on="false">Nenhuma extensão. Use “Detectar no navegador” para achar /hunt e Smart Market, ou adicione uma pasta.</p>}
  <ul className="ext-list">{ext.map(item => <li key={item.id} className="ext-card">
   <div className="ext-head"><strong>{item.name}</strong>{item.version && <small>{item.version}</small>}{item.verdict && <span className="verdict" data-verdict={item.verdict}>{verdicts[item.verdict]}</span>}<span className="grow"/>
    <label className="switch mini"><span className="sr">Usar {item.name}</span><input type="checkbox" role="switch" checked={item.enabled} disabled={busy || item.verdict === 'bloqueada'} onChange={event => {const enabled=event.target.checked;void changeExtensions(() => window.pokehub.extensions.toggle(item.id,enabled));}}/></label>
    <button className="danger" disabled={busy} onClick={() => void removeExtension(item)}>Remover</button></div>
   <p className="ext-state" role="status" data-on={item.enabled && item.loaded > 0}>{!item.enabled ? 'Desativada.' : item.verdict === 'bloqueada' ? 'Não será carregada.' : item.pending ? 'Não será carregada até você permitir os sites abaixo.' : item.sessions === 0 ? 'Será carregada ao abrir uma sessão.' : `Carregada em ${item.loaded} de ${item.sessions} ${item.sessions === 1 ? 'sessão' : 'sessões'}.`}</p>
   {item.error && <p role="alert">{item.error}</p>}
   {item.verdict === 'externa' && item.hosts.length > 0 && <div className="ext-hosts"><p>Esta extensão acessa outros sites (além do jogo):</p><ul>{item.hosts.map(host => <li key={host}><code>{host}</code>{item.approvedHosts.includes(host) && <small> · permitido</small>}</li>)}</ul>
    {item.pending && <button className="primary" disabled={busy} onClick={() => void approveExtension(item)}>Permitir estes sites</button>}</div>}
   {item.findings.length > 0 && <><button className="link" aria-expanded={openFindings === item.id} onClick={() => setOpenFindings(openFindings === item.id ? null : item.id)}>{openFindings === item.id ? 'Ocultar achados' : `Ver achados (${item.findings.length})`}</button>
    {openFindings === item.id && <ul className="findings">{item.findings.map((finding,index) => <li key={index} data-kind={finding.kind}><b>{findingLabels[finding.kind]}</b> <span>{finding.detail}</span> <small>{finding.file}</small></li>)}</ul>}</>}
   <p className="ext-path">{item.path}</p></li>)}</ul>
  {!ext.some(item => item.catalogId === SMART_MARKET_ID) && <div className="ext-rec" role="note">
   <span className="ext-rec-tag">Recomendada</span>
   <strong>Smart Market</strong>
   <p>Preço de mercado em Gemas e Coins na ficha do Pokémon, selos de desconto no RMT e ajuda para anunciar. Instale pela Chrome Web Store: ao abrir, o PokéHub a detecta e carrega sozinho nas contas (ela passa pela auditoria: “Interage com a página”, sem sites externos).</p>
   <div className="ext-rec-btns"><button className="primary" disabled={busy} onClick={() => void window.pokehub.extensions.openStore(SMART_MARKET_ID)}>Abrir na Chrome Web Store</button><button disabled={busy} onClick={() => void changeExtensions(() => window.pokehub.extensions.detect())}>Já instalei: detectar</button></div>
  </div>}
  <div className="actions"><button disabled={busy} onClick={() => void changeExtensions(() => window.pokehub.extensions.detect())}>Detectar no navegador</button><button disabled={busy} onClick={() => void changeExtensions(() => window.pokehub.extensions.add())}>Adicionar pasta…</button>{extReload && <button className="primary" disabled={busy} onClick={() => void reloadSessions()}>Recarregar sessões para aplicar</button>}</div>
  <p className="note">A auditoria é heurística: confira a origem da extensão.</p>
  <p className="note">/hunt e Smart Market são de terceiros e rodam dentro das suas sessões do jogo. O PokéHub não as copia nem as modifica. Cada pasta passa por uma auditoria estática (o código não é executado): extensões que compram, vendem ou clicam sozinhas (automação) não são suportadas. “Só leitura”, “Interage com a página” e “Acessa outros sites” são estimativas pelo que o código parece fazer, não garantia. Uma extensão que acessa outros sites só carrega depois que você permite aquela lista exata de sites.</p>
 {net && <section className="ext-card net" aria-label="Rede das contas">
   <div className="ext-head"><strong>Rede das contas</strong><span className="grow"/>
    <div className="seg" role="group" aria-label="Modo da rede">{(['registrar','bloquear'] as NetworkMode[]).map(mode => <button key={mode} className="opt" aria-pressed={net.mode === mode} disabled={busy} onClick={() => void changeNetwork(() => window.pokehub.network.setMode(mode))}>{mode === 'registrar' ? 'Registrar' : 'Bloquear'}</button>)}</div></div>
   <p className="note">As sessões só deveriam falar com o jogo, com o login (Google/Discord) e com os sites aprovados das extensões carregadas. Em “Registrar” (padrão) qualquer outro site é permitido, mas aparece na lista abaixo; em “Bloquear” as requisições para eles são canceladas, o que pode quebrar o jogo se ele usar um CDN que ainda não foi permitido. Libere um site com “Permitir” (vale para todas as contas).</p>
   {net.unknown.length === 0 ? <p className="ext-state" data-on="false">Nenhum site desconhecido visto nesta execução.</p> : <ul className="ext-hosts">{net.unknown.map(row => <li key={row.host + row.account}><code>{row.host}</code> <small>· {row.count}× · {row.accountName} · desde {new Date(row.firstSeen).toLocaleTimeString()}</small> <button className="link" disabled={busy} onClick={() => void changeNetwork(() => window.pokehub.network.allow(row.host))}>Permitir</button></li>)}</ul>}
   {net.allowlist.length > 0 && <p className="note">Permitidos por você: {net.allowlist.map(host => <span key={host}><code>{host}</code> <button className="link" disabled={busy} onClick={() => void changeNetwork(() => window.pokehub.network.disallow(host))}>remover</button> </span>)}</p>}
  </section>}
 </section> : busy ? <p role="status">Carregando extensões…</p> : null)}
  {section === 'upd' && (upd ? <section className="ext" aria-label="Atualizações">
  <p className="ext-state" data-on="false">Versão atual: {upd.version}</p>
  <label className="switch"><span>Verificar automaticamente (ao abrir e a cada 6 h)</span><input type="checkbox" role="switch" checked={upd.autoCheck} disabled={!upd.packaged} onChange={event => {const enabled=event.target.checked;void updateAction(() => window.pokehub.updates.setAuto(enabled));}}/></label>
  <p className="ext-state" role="status" data-on={upd.status.state === 'none' || upd.status.state === 'ready'}>{updText}</p>
  {upd.status.error && <p role="alert">{upd.status.error}</p>}
  <div className="actions"><button disabled={!upd.packaged || upd.status.state === 'checking' || upd.status.state === 'downloading'} onClick={() => void updateAction(window.pokehub.updates.check)}>Verificar agora</button>{(upd.status.state === 'available' || upd.status.state === 'downloading' || upd.status.state === 'ready') && <button className="primary" onClick={() => setUpdOpen(true)}>{upd.status.state === 'ready' ? 'Reiniciar e atualizar' : upd.status.state === 'downloading' ? 'Ver download' : `Atualizar para ${upd.status.version}`}</button>}</div>
 </section> : <p role="status">Carregando…</p>)}
  {section === 'layout' && <section aria-label="Layout"><p>Escolha como o workspace aparece na próxima abertura.</p>{startupMode && <fieldset className="settings-choice"><legend>Ao iniciar</legend><label><input type="radio" name="startupMode" checked={startupMode==='grid'} onChange={() => {setStartupMode('grid');setSettingsSaved(false);}}/>Abrir em grade</label><label><input type="radio" name="startupMode" checked={startupMode==='focus-first'} onChange={() => {setStartupMode('focus-first');setSettingsSaved(false);}}/>Focar a primeira conta</label></fieldset>}{!startupMode && busy && <p role="status">Carregando configuração…</p>}<div className="actions"><button className="primary" disabled={busy || !startupMode} onClick={() => void saveSettings()}>Salvar</button></div>{settingsSaved && <p className="ok" role="status"><i className="burst" aria-hidden="true"/>Preferência salva para a próxima abertura.</p>}
   <label className="switch"><span>Modo leve</span><input type="checkbox" role="switch" checked={perf.lite} onChange={event => void changePerf({lite:event.target.checked})}/></label>
   <p className="note">Reduz o consumo de CPU, GPU e memória: sem animações, lateral Caçar a cada 20 s e sem pré-aquecimento das outras contas, início em Foco e som só na conta em foco.</p>
   {perf.lite && <p className="lite-tip" role="note">Nas contas que você não está olhando, ative o Modo economia do próprio jogo (botão na tela de sessão) — economiza CPU/GPU.</p>}
   <label className="switch"><span>Som só na conta em foco</span><input type="checkbox" role="switch" checked={perf.muteUnfocused || perf.lite} disabled={perf.lite} onChange={event => void changePerf({muteUnfocused:event.target.checked})}/></label>
   <p className="note">Silencia as contas que não estão visíveis (em Foco, as outras). Na grade todas as colunas continuam com som. O Modo leve já inclui esta opção.</p>
   <label className="switch"><span>Análise “Para caçar” na ficha do Pokémon</span><input type="checkbox" role="switch" checked={fichaReview === true} disabled={fichaReview === null} onChange={event => void changeFichaReview(event.target.checked)}/></label>
   <p className="note">Ao abrir a ficha de um Pokémon no jogo, mostra uma nota de 0 a 100 para caçar: pesa o IV do ataque que ele usa (físico ou especial, pelos stats-base da espécie), o IV de SPD (recarga dos golpes), HP, qualidade e potência, e explica os pontos fortes e fracos. Com a Smart Market ativa, fica compacta.</p>
   <label className="switch"><span>Lembretes de prazo dos bônus</span><input type="checkbox" role="switch" checked={deadlineNotify === true} disabled={deadlineNotify === null} onChange={event => void changeDeadlineNotify(event.target.checked)}/></label>
   <p className="note">Avisa 1 dia e 1 hora antes de acabar o VIP, o Boost e o Boss da guild e os bônus Twitch/Kick de cada conta (o que o jogo mostra em "bônus ativos"). A contagem aparece no Assistente → Caçar.</p>
   <label className="switch"><span>Avisar a tipagem do dia</span><input type="checkbox" role="switch" checked={dayNotify === true} disabled={dayNotify === null} onChange={event => void changeDayNotify(event.target.checked)}/></label>
   <p className="note">Uma notificação por dia e por conta quando a tipagem 2× do dia combina com Pokémon da equipe ou da coleção (precisa da extensão /hunt). Não avisa se a conta não tem nenhum do tipo.</p>
   <label className="switch"><span>Ao fechar, continuar na bandeja</span><input type="checkbox" role="switch" checked={tray.onClose} onChange={event => void changeTray({onClose:event.target.checked})}/></label>
   <label className="switch"><span>Ao minimizar, ir para a bandeja</span><input type="checkbox" role="switch" checked={tray.onMinimize} onChange={event => void changeTray({onMinimize:event.target.checked})}/></label>
   <p className="note">Na bandeja o PokéHub fica só no ícone da área de notificação e os jogos continuam rodando. Para encerrar de vez: clique com o botão direito no ícone da bandeja → Sair do PokéHub. No macOS minimizar segue o Dock.</p>
   <p className="note">Atalhos: Ctrl+0 grade, Ctrl+1–4 foca uma conta, Ctrl+H abre o assistente (Caçar e Mercado). {expandHint}</p></section>}
  {section === 'remote' && <RemoteSection onPair={() => setEditor('pair')}/>}
  {section === 'diag' && <section aria-label="Diagnóstico"><p>Valores dos processos do PokéHub, incluindo as páginas do jogo. Os dados ficam nesta máquina.</p>{diagnostics && <dl className="diagnostics"><div><dt>Processos</dt><dd>{diagnostics.processCount}</dd></div><div><dt>Memória residente somada</dt><dd>{diagnostics.memoryKb === null ? 'Indisponível' : `${new Intl.NumberFormat('pt-BR').format(diagnostics.memoryKb)} KB`}</dd></div><div><dt>CPU somada</dt><dd>{diagnostics.cpuPercent === null ? 'Indisponível' : `${new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(diagnostics.cpuPercent)}%`}</dd></div>{diagnostics.cpuIntervalMs !== null && <div><dt>Intervalo aproximado da CPU</dt><dd>{new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(diagnostics.cpuIntervalMs / 1000)} s</dd></div>}</dl>}<p>A memória compartilhada pode ser contada mais de uma vez. A CPU pode ultrapassar 100% e exige duas amostras com pelo menos 1 segundo de intervalo; mudanças nos processos reiniciam a comparação.</p>{diagnostics && <p>Última amostra: {new Date(diagnostics.sampledAt).toLocaleTimeString('pt-BR')}</p>}
   <div className="diag-procs"><h2>Por conta</h2>{procs ? <table className="diag-table"><thead><tr><th>Item</th><th>CPU</th><th>Memória privada</th><th>Conjunto de trabalho</th><th/></tr></thead><tbody>
    {procs.accounts.map(item => {const profile=profiles.find(p => p.id === item.id);const over=item.privateKb !== null && item.privateKb > memLimitGb * 1024 * 1024;return <tr key={item.id} data-over={over || undefined}><td>{profile?.label ?? item.id}{states[item.id] === 'suspended' ? ' (suspensa)' : ''}</td><td>{fmtCpu(item.cpuPercent)}</td><td>{fmtMem(item.privateKb)}</td><td>{fmtMem(item.workingSetKb)}</td><td>{over && <button disabled={busy} title="Recarrega só esta conta; nada é recarregado sozinho" onClick={() => void reload(item.id)}>Recarregar</button>}</td></tr>;})}
    {([['Hub (janela do PokéHub)',procs.hub],['GPU',procs.gpu],['Outros',procs.other]] as const).map(([name,group]) => <tr key={name}><td>{name}</td><td>{fmtCpu(group.cpuPercent)}</td><td>{fmtMem(group.privateKb)}</td><td>{fmtMem(group.workingSetKb)}</td><td/></tr>)}
   </tbody></table> : <p role="status">Medindo…</p>}
   <label>Avisar acima de <input type="number" min={0.5} max={32} step={0.5} value={memLimitGb} onChange={event => {const value=Number(event.target.value);if (value > 0) setMemLimitGb(value);}}/> GB de memória privada por conta</label>
   <p className="note">Atualiza a cada 4 s enquanto esta seção está aberta. A CPU aparece a partir da segunda leitura. Uma conta acima do limite ganha o botão Recarregar (não recarrega sozinha).</p></div><div className="actions"><button className="primary" disabled={busy} onClick={() => void sampleDiagnostics()}>{busy ? 'Consultando…' : 'Atualizar'}</button></div></section>}
  {message && <p role="alert">{message}</p>}</div></section></main>}
 {editor === 'pair' && <PairModal onClose={() => {setEditor('manage');setSection('remote');}}/>}
 {editor !== null && editor !== 'manage' && editor !== 'pair' && <main><section className="panel"><h1>{editor==='new'?'Novo perfil':'Editar perfil'}</h1><p>O e-mail é apenas uma identificação. O login acontece na página oficial do jogo.</p><form aria-busy={busy} onSubmit={event => void submit(event)}><label>Nome do perfil<input required maxLength={80} value={form.label} onChange={e => setForm({...form,label:e.target.value})}/></label><label>E-mail de identificação<input required type="email" maxLength={254} value={form.emailLabel} onChange={e => setForm({...form,emailLabel:e.target.value})}/></label><label>Personagem (opcional)<input maxLength={80} value={form.characterName} onChange={e => setForm({...form,characterName:e.target.value})}/></label><label className="color" style={{'--c':form.colorToken} as CSSProperties}>Cor<span><input type="color" value={form.colorToken} onChange={e => setForm({...form,colorToken:e.target.value})}/><El color={form.colorToken}/>{elements[elementOf(form.colorToken)].name}</span></label><div className="actions"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={() => {if (canLeaveEditor()) closeEditor();}}>Cancelar</button></div>{editor !== 'new' && <div className="zone"><h2>Dados e remoção</h2><div className="actions"><button type="button" disabled={busy} onClick={() => {const profile=profiles.find(p=>p.id===editor);if(profile) void clearSession(profile);}}>Limpar dados da sessão</button><button type="button" className="danger" disabled={busy} onClick={() => {const profile=profiles.find(p=>p.id===editor);if(profile) void remove(profile);}}>Remover só o perfil</button><button type="button" className="danger" disabled={busy} onClick={() => {const profile=profiles.find(p=>p.id===editor);if(profile) void removeWithData(profile);}}>Apagar perfil e dados</button></div></div>}</form>{message && <p role="alert">{message}</p>}<p className="note">{fairUse}</p></section></main>}
 {colsShown && <div className="cols">{profiles.map((p,index) => {const r = rects[index]; if (!r) return null; const state = states[p.id] ?? ''; const label = labels[state] ?? 'Iniciando'; const short = shortLabels[state] ?? 'Iniciando'; const focused = active?.id === p.id; const expanded = expandedId === p.id && focused;
  const toggle = () => { if (focused) { if (focus !== null) collapse(); } else expand(p.id); };
  return <Fragment key={p.id}>{state === 'suspended' && <div className="col-suspended" style={{left:r.x,top:r.y + COL_HEAD,width:r.width,height:Math.max(0,r.height - COL_HEAD)}}><p>Conta suspensa</p><button className="primary" disabled={busy} onClick={() => void suspendToggle(p.id,true)}>Retomar</button></div>}<section className="col-head" aria-label={`Sessão ${p.label}`} data-state={state} style={{'--c':p.colorToken,left:r.x,top:r.y,width:r.width,height:COL_HEAD} as CSSProperties}
   onPointerEnter={() => {hoverCol.current = p.id;}} onDoubleClick={event => {if (!busy && !(event.target as HTMLElement).closest('button') && !(focused && focus === null)) toggle();}}>
   <El color={p.colorToken}/><strong title={p.characterName ? `${p.label} · ${p.characterName}` : p.label}>{p.label}</strong>{short && <span className="pill" data-state={state} role="status" title={label}><span className="t">{short}</span></span>}<span className="grow"/>
   <button className="icon" disabled={busy || (focused && focus === null)} aria-pressed={expanded} aria-keyshortcuts="Control+Shift+Enter" aria-label={focused ? 'Voltar à grade' : `Expandir ${p.label}`} title={focused ? (focus === null ? smallWindow : `Voltar à grade (${expanded ? 'Esc · ' : ''}Ctrl+Shift+Enter)`) : `Expandir ${p.label} (Ctrl+Shift+Enter ou duplo clique no cabeçalho). ${expandHint}`} onClick={toggle}><Icon d={focused ? icons.collapse : icons.expand}/></button>
   <button className="suspend" disabled={busy} title={state === 'suspended' ? `Retomar ${p.label}` : `Suspender ${p.label}: fecha a página do jogo e libera memória; o login é mantido`} onClick={() => void suspendToggle(p.id,state === 'suspended')}>{state === 'suspended' ? 'Retomar' : 'Suspender'}</button>
   <button className="icon" disabled={busy || state === 'suspended'} aria-label={`Recarregar ${p.label}`} title={`Recarregar ${p.label}`} onClick={() => void reload(p.id)}><Icon d={icons.reload}/></button>
   <button className="icon" disabled={busy} aria-label={`Reabrir sessão de ${p.label}`} title={`Reabrir sessão de ${p.label}`} onClick={() => void restart(p.id)}><Icon d={icons.restart}/></button>
  </section></Fragment>;})}</div>}
 {sideShown && <HuntSide profiles={profiles} states={states} prefs={sidePrefs} onPrefs={setSidePrefs} onClose={() => setSide(false)} onSettings={() => void openManage('ext')} focusId={active?.id ?? null} onAccount={setSidePick} lite={perf.lite} tabRequest={sideTab}/>}
 {!loaded && <main><section className="panel loading" role="status"><Ball className="wobble"/><h1>Carregando perfis</h1><p>Preparando suas sessões locais.</p></section></main>}
 {loaded && loadError && editor === null && <main><section className="panel"><h1>Não foi possível carregar os perfis</h1><p>Verifique o armazenamento local e tente novamente.</p><button className="primary" onClick={() => {setLoaded(false);void initialize().catch(() => {setLoadError(true);setLoaded(true);});}}>Tentar novamente</button></section></main>}
 {loaded && !loadError && editor === null && profiles.length === 0 && <main><section className="panel empty"><EmptyArt/><h1>Suas sessões em um só lugar</h1><p>Crie um perfil para abrir o PokéIdle. Cada perfil usa uma sessão local separada.</p><button className="primary" onClick={() => openEditor()}>Criar primeiro perfil</button>{message && <p role="alert">{message}</p>}<p className="note">{fairUse}</p></section></main>}
 </>;
}
if (navigator.userAgent.includes('Mac')) document.documentElement.dataset.mac = ''; // semáforos do macOS à esquerda da barra
createRoot(document.getElementById('root')!).render(<App/>);
