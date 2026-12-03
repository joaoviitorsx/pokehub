// DuckDNS: mantém <nome>.duckdns.org apontando para o IP público de casa e publica o TXT do desafio da Let's Encrypt.
// API: https://www.duckdns.org/spec.jsp (GET /update com domains, token, ip vazio = o IP de quem pede, txt/clear, verbose).
import type { Fetch } from './acme';

export const duckNameOk = (name: unknown): name is string => typeof name === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name);
export const duckTokenOk = (token: unknown): token is string => typeof token === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token);
export const duckHost = (name: string) => `${name}.duckdns.org`;

/** Uma chamada ao /update. `txt` publica o TXT; `txt: null` apaga; sem `txt`, atualiza o IP. Devolve o IPv4 que o DuckDNS registrou (ou null). */
export async function duckUpdate(fetch: Fetch, name: string, token: string, txt?: string | null): Promise<string | null> {
  if (!duckNameOk(name) || !duckTokenOk(token)) throw new Error('DuckDNS: nome ou token inválido');
  const q = new URLSearchParams({domains: name, token, verbose: 'true'});
  if (txt === null) { q.set('txt', 'removed'); q.set('clear', 'true'); } else if (txt !== undefined) { if (!/^[A-Za-z0-9_-]{20,100}$/.test(txt)) throw new Error('DuckDNS: TXT inválido'); q.set('txt', txt); } else q.set('ip', '');
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(`https://www.duckdns.org/update?${q}`, {method: 'GET', signal: ctrl.signal});
    const text = (await res.text()).slice(0, 500);
    const [status, ip] = text.split('\n');
    if (!res.ok || status !== 'OK') throw new Error('DuckDNS recusou (confira o nome e o token)');
    return ip && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) ? ip : null;
  } finally { clearTimeout(t); }
}
