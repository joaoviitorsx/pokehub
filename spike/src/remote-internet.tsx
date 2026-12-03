// Gerenciar → Acesso remoto → "Pela internet": DuckDNS (nome + token), porta encaminhada no roteador e o certificado da Let's Encrypt.
// Ligar só aqui no PC (confirmação nativa no main). Quem entra: só aparelho pareado em casa e ativado pelo próprio app, com PIN a cada entrada.
import { useEffect, useState } from 'react';
import type { RemoteInternetView } from '../contracts/remote';

type Result<T> = {ok: true; data: T} | {ok: false; error: string};
interface InternetClient {
  internet(): Promise<Result<RemoteInternetView | null>>; internetConfig(v: {name?: string; port?: number; token?: string | null}): Promise<Result<RemoteInternetView | null>>;
  internetEnable(v: boolean): Promise<Result<RemoteInternetView | null>>; internetRetry(): Promise<Result<RemoteInternetView | null>>;
}
const client = () => (window.pokehub as unknown as {remote: InternetClient}).remote;
const dt = (ms: number | null) => ms ? new Date(ms).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'}) : '—';
const PHASE: Record<RemoteInternetView['phase'], string> = {desligado: 'Desligado', 'falta-config': 'Falta o nome ou o token do DuckDNS', emitindo: 'Pedindo o certificado à Let\'s Encrypt (até 2 min)…', pronto: 'No ar', erro: 'Com erro'};

export function RemoteInternet({busy, run, tick}: {busy: boolean; run: (action: () => Promise<Result<unknown>>) => Promise<void>; tick: number}) {
  const [view, setView] = useState<RemoteInternetView | null>(null);
  const [name, setName] = useState(''), [token, setToken] = useState(''), [port, setPort] = useState('');
  useEffect(() => { let alive = true; void client().internet().then(r => { if (alive && r.ok) setView(r.data); }).catch(() => undefined); return () => { alive = false; }; }, [tick]);
  if (!view) return null;
  const url = view.host ? `https://${view.host}${view.port === 443 ? '' : `:${view.port}`}` : null;
  const save = () => run(async () => {
    const patch: {name?: string; port?: number; token?: string} = {};
    if (name.trim()) patch.name = name.trim();
    if (port.trim()) patch.port = Number(port);
    if (token.trim()) patch.token = token.trim();
    const r = await client().internetConfig(patch);
    if (r.ok) { setView(r.data); setName(''); setToken(''); setPort(''); }
    return r;
  });
  const state = view.enabled ? (view.listening ? 'pronto' : view.phase) : 'desligado';
  return <>
    <h2>Pela internet (fora de casa)</h2>
    <p className="note">Abre o PokéHub num endereço fixo e grátis (<strong>DuckDNS</strong>) com certificado de verdade (<strong>Let's Encrypt</strong>), pela porta que você encaminhar no roteador. Só entra um aparelho <strong>já pareado aqui em casa</strong> que você ativar pelo próprio app, e sempre com o <strong>PIN</strong>. Quem abrir o endereço sem isso não vê nada e é banido por 1 hora depois de 20 tentativas. Cada entrada avisa aqui no PC.</p>
    <details className="rm-audit"><summary>Como configurar (uma vez)</summary>
      <ol className="rm-steps">
        <li>Em <code>duckdns.org</code>, entre (Google/GitHub), crie um nome (ex.: <code>meupokehub</code>) e copie o <strong>token</strong>.</li>
        <li>Preencha o nome e o token abaixo e salve. A porta padrão é {view.port}.</li>
        <li>No roteador, reserve o IP deste PC (DHCP fixo) e encaminhe a porta <strong>{view.port} TCP</strong> para ele (no Windows, permita o PokéHub no firewall).</li>
        <li>Ligue “Acesso pela internet”. O certificado sai em até 2 minutos.</li>
        <li>No celular, em casa, abra o app do PokéHub e toque em <strong>Ativar fora de casa</strong> (pede o PIN). Desligue o Wi-Fi e abra o link: pronto.</li>
      </ol>
      <p className="note">Se a operadora usa <strong>CGNAT</strong> (comum em fibra e 4G), a porta não chega até sua casa e o endereço não abre de fora; peça um IP público à operadora ou use a rede de casa.</p>
    </details>
    <form className="rm-pin rm-inet-form" onSubmit={event => { event.preventDefault(); void save(); }}>
      <label>Nome no DuckDNS <input autoComplete="off" spellCheck={false} placeholder={view.name ?? 'meupokehub'} value={name} disabled={view.enabled} onChange={e => setName(e.target.value.toLowerCase().replace(/[^a-z0-9.-]/g, ''))}/></label>
      <label>Token <input type="password" autoComplete="off" spellCheck={false} placeholder={view.tokenSet ? 'salvo (cifrado)' : 'cole o token'} value={token} disabled={view.enabled} onChange={e => setToken(e.target.value)}/></label>
      <label>Porta <input inputMode="numeric" autoComplete="off" placeholder={String(view.port)} value={port} disabled={view.enabled} onChange={e => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))}/></label>
      <button disabled={busy || view.enabled || (!name.trim() && !token.trim() && !port.trim())}>Salvar</button>
    </form>
    {view.enabled && <p className="note">Para mudar nome, token ou porta, desligue antes.</p>}
    <label className="switch"><span>Acesso pela internet</span><input type="checkbox" role="switch" checked={view.enabled} disabled={busy || (!view.enabled && (!view.lanRunning || !view.pinSet || !view.name || !view.tokenSet))} onChange={event => void run(async () => { const r = await client().internetEnable(event.target.checked); if (r.ok) setView(r.data); return r; })}/></label>
    {!view.enabled && !view.pinSet && <p className="note">Defina o PIN acima antes: ele é pedido em toda entrada pela internet.</p>}
    {!view.enabled && !view.lanRunning && <p className="note">Ligue o acesso remoto (rede de casa) primeiro: é por ele que o aparelho é ativado.</p>}
    {view.enabled && <ul className="acc-list rm-inet"><li className="acc">
      <div className="acc-main"><strong>{PHASE[state]}</strong></div>
      {url && <small>Endereço: <code>{url}</code></small>}
      <small>IP público (DuckDNS): {view.ip ?? '—'}{view.ipAt ? ` · atualizado ${dt(view.ipAt)}` : ''}</small>
      <small>Certificado válido até: {dt(view.certUntil)}</small>
      {view.error && <small role="alert">{view.error}{view.nextRetryAt ? ` Nova tentativa em ${dt(view.nextRetryAt)}.` : ''}</small>}
      {view.listenError && <small role="alert">{view.listenError}</small>}
      {view.phase !== 'emitindo' && (view.error || !view.certUntil) && <div className="actions"><button disabled={busy} onClick={() => void run(async () => { const r = await client().internetRetry(); if (r.ok) setView(r.data); return r; })}>Tentar o certificado de novo</button></div>}
    </li></ul>}
  </>;
}
