// "Esse Pokémon é bom?" — avaliação pura a partir do que a ficha do jogo (#ficha) mostra, para caçar e para PvP. Sem imports nem
// constantes de fora: `avaliarFicha` é serializada (toString) e roda dentro da página, por isso tudo o que usa fica dentro dela.

export type StatKey = 'hp' | 'atk' | 'def' | 'spAtk' | 'spDef' | 'spd';
export type Stats = Record<StatKey, number | null>;
/** O que a ficha mostra: nota 0–10, qualidade 0,8–1,8, potência P1–P5, IV de cada stat (1–32) e stats-base da espécie. */
export interface FichaDados { nota: number | null; quality: number | null; potencia: number | null; ivs: Stats; base: Stats; /** pontos de refino já aplicados em cada stat-base (0 = nenhum) */ refino?: Stats }
/** Desempenho da espécie no PvP ranqueado (tracker público do jogo): posição por uso, winrate e partidas. */
export interface MetaEspecie { posicao: number; total: number; winrate: number; partidas: number }
export type Perfil = 'fisico' | 'especial' | 'misto';
export type Faixa = 'otimo' | 'bom' | 'medio' | 'fraco';
export type Tom = 'bom' | 'ruim' | 'neutro';
export interface Motivo { texto: string; tom: Tom }
/** Quanto cada fator somou na nota (pontos de 0 a `max`; a soma dos `max` é 100). */
export interface Fator { rotulo: string; pontos: number; max: number }
export interface AvaliacaoPvp { score: number; faixa: Faixa; titulo: string; alcance: string | null; motivos: Motivo[]; fatores: Fator[] }
export interface Avaliacao {
  score: number; faixa: Faixa; titulo: string; perfil: Perfil; chave: StatKey[];
  subtitulo: string; motivos: Motivo[]; ivs: {k: StatKey; rotulo: string; iv: number | null; chave: boolean; tom: Tom}[];
  /** soma dos 6 IVs (até 192) e % das capturas com soma MENOR (null se faltar IV) */
  ivTotal: number | null; percentil: number | null;
  /** o que fazer com ele, em uma frase */
  acao: {titulo: string; texto: string; tom: Tom};
  fatores: Fator[];
  /** Ordem sugerida de refino (stats-base com pedras) para caçar; SPD não refina no jogo. `aviso`: refino já gasto onde quase não ajuda. */
  refino: {ordem: StatKey[]; texto: string; aviso: string | null};
  pvp: AvaliacaoPvp;
}

/**
 * Pesos para hunt (PvE): o ataque que os golpes usam domina; IV de SPD encurta a recarga (até 7%, e vale mais em espécie rápida);
 * qualidade multiplica todos os stats; potência soma em todos os stats (P2 +5%, P3 +10%, P4 +25%, P5 +100%); HP e defesas
 * seguram as hunts difíceis. Perfil pelos stats-base da espécie: ATK ≥ 15% acima de SP.ATK = físico, o contrário = especial,
 * senão misto. PvP (estimativa, guia da comunidade): no tabuleiro o HP vale ×1,5 e o alcance sai de SP.ATK − max(ATK, HP).
 */
export function avaliarFicha(d: FichaDados, meta: MetaEspecie | null = null): Avaliacao {
  const ROT: Record<StatKey, string> = {hp:'HP', atk:'ATK', def:'DEF', spAtk:'SP.ATK', spDef:'SP.DEF', spd:'SPD'};
  const ORDEM: StatKey[] = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'spd'];
  const n = (iv: number | null) => iv === null ? null : Math.min(1, Math.max(0, (iv - 1) / 31));
  const fmt3 = (x: number) => x.toLocaleString('pt-BR', {minimumFractionDigits:3, maximumFractionDigits:3});
  const pct = (x: number) => Math.round(x * 100) + '%';
  // quantas capturas têm IV maior que v nesse stat (IV sorteado de 1 a 32, chances iguais)
  const acima = (v: number) => (32 - v) / 32;
  const faixaDe = (s: number): Faixa => s >= 75 ? 'otimo' : s >= 58 ? 'bom' : s >= 40 ? 'medio' : 'fraco';
  const somar = (partes: [string, number, number | null][]) => {
    const usadas = partes.filter((p): p is [string, number, number] => p[2] !== null);
    const peso = usadas.reduce((s, p) => s + p[1], 0);
    const score = peso > 0 ? Math.round(usadas.reduce((s, p) => s + p[1] * p[2], 0) / peso * 100) : 0;
    const fatores: Fator[] = usadas.map(([rotulo, w, x]) => ({rotulo, pontos: Math.round(w * x / peso * 100), max: Math.round(w / peso * 100)}));
    return {score, fatores};
  };
  const bA = d.base.atk, bS = d.base.spAtk;
  const perfil: Perfil = bA !== null && bS !== null && bA > 0 && bS > 0 ? (bA >= bS * 1.15 ? 'fisico' : bS >= bA * 1.15 ? 'especial' : 'misto') : 'misto';
  const chave: StatKey[] = perfil === 'fisico' ? ['atk'] : perfil === 'especial' ? ['spAtk'] : ['atk', 'spAtk'];
  // ataque efetivo: no misto, a média ponderada pelos stats-base
  let ataque: number | null;
  if (perfil === 'misto') {
    const a = n(d.ivs.atk), s = n(d.ivs.spAtk), wa = bA ?? 1, ws = bS ?? 1;
    ataque = a !== null && s !== null ? (a * wa + s * ws) / (wa + ws) : a ?? s;
  } else ataque = n(d.ivs[chave[0]!]);
  const fSpd = d.base.spd !== null ? Math.min(1.3, Math.max(0.5, d.base.spd / 100)) : 1;
  const defs = [n(d.ivs.def), n(d.ivs.spDef)].filter((x): x is number => x !== null);
  const defesa = defs.length ? defs.reduce((s, x) => s + x, 0) / defs.length : null;
  const BONUS = [0, 0, 0.05, 0.10, 0.25, 1];
  const pot = d.potencia !== null ? (BONUS[Math.round(d.potencia)] ?? null) : null;
  const q = d.quality !== null ? Math.min(1, Math.max(0, (d.quality - 0.8) / 1.0)) : null;
  const caca = somar([['Ataque', 0.36, ataque], ['SPD (recarga)', 0.16 * fSpd, n(d.ivs.spd)], ['HP', 0.11, n(d.ivs.hp)], ['Defesas', 0.09, defesa], ['Qualidade', 0.18, q], ['Potência', 0.10, pot]]);
  const score = caca.score;
  const faixa = faixaDe(score);
  const notaAlta = d.nota !== null && d.nota >= 6;
  const ataqueFraco = ataque !== null && ataque < 0.35;
  const titulo = notaAlta && ataqueFraco ? 'Nota alta, mas fraco no ataque' : faixa === 'otimo' ? 'Ótimo para caçar' : faixa === 'bom' ? 'Bom para caçar' : faixa === 'medio' ? 'Mediano para caçar' : 'Fraco para caçar';
  const nomePerfil = perfil === 'fisico' ? 'físico' : perfil === 'especial' ? 'especial' : 'misto';
  const subtitulo = `Atacante ${nomePerfil}${bA !== null && bS !== null ? ` (base ATK ${bA} · SP.ATK ${bS})` : ''}`;

  // soma dos IVs e percentil exato (soma de 6 sorteios de 1 a 32)
  const vals = ORDEM.map(k => d.ivs[k]);
  const ivTotal = vals.every(v => v !== null) ? vals.reduce((s: number, v) => s + (v as number), 0) : null;
  let percentil: number | null = null;
  if (ivTotal !== null) {
    let dist = [1];
    for (let i = 0; i < 6; i++) { const nx: number[] = new Array(dist.length + 32).fill(0); dist.forEach((p, s) => { for (let v = 1; v <= 32; v++) nx[s + v] = nx[s + v]! + p / 32; }); dist = nx; }
    percentil = Math.min(99, Math.max(1, Math.round(dist.slice(0, ivTotal).reduce((s, p) => s + p, 0) * 100))); // nunca "100% das capturas"
  }

  const motivos: Motivo[] = [];
  const iv = (k: StatKey) => d.ivs[k];
  const escala = (v: number) => v <= 1 ? 'o pior IV possível' : v >= 32 ? 'o melhor IV possível' : acima(v) <= 0.2 ? `melhor que ${pct((v - 1) / 32)} das capturas` : `${pct(acima(v))} das capturas têm mais`;
  if (perfil === 'misto' && iv('atk') !== null && iv('spAtk') !== null) {
    const a = iv('atk')!, s = iv('spAtk')!, fraco = a <= s ? 'ATK' : 'SP.ATK', v = Math.min(a, s);
    if (v <= 10) motivos.push({tom:'ruim', texto:`${fraco} ${v}/32 (${escala(v)}): os golpes ${fraco === 'ATK' ? 'físicos' : 'especiais'} dele batem fraco.`});
    else if (v >= 26) motivos.push({tom:'bom', texto:`ATK ${a} e SP.ATK ${s}: dano forte com golpes físicos e especiais.`});
  } else if (perfil !== 'misto') {
    const k = chave[0]!, v = iv(k);
    if (v !== null && v <= 12) motivos.push({tom:'ruim', texto:`${ROT[k]} ${v}/32 (${escala(v)}) é o ataque principal dele: menos dano por golpe.`});
    else if (v !== null && v >= 27) motivos.push({tom:'bom', texto:`${ROT[k]} ${v}/32 no ataque principal (${escala(v)}): ótimo dano.`});
  }
  const spd = iv('spd');
  if (spd !== null && spd <= 10) motivos.push({tom:'ruim', texto:`SPD ${spd}/32: recarga dos golpes mais lenta (o IV de SPD tira até 7% do tempo).`});
  else if (spd !== null && spd >= 27) motivos.push({tom:'bom', texto:`SPD ${spd}/32: golpes recarregam mais rápido.`});
  if (d.quality !== null && d.quality >= 1.5) motivos.push({tom:'bom', texto:`Qualidade ${fmt3(d.quality)} (de 0,8 a 1,8) aumenta todos os stats.`});
  else if (d.quality !== null && d.quality < 1.0) motivos.push({tom:'ruim', texto:`Qualidade ${fmt3(d.quality)} (de 0,8 a 1,8) puxa todos os stats para baixo.`});
  if (d.potencia !== null && d.potencia >= 3) motivos.push({tom:'bom', texto:`P${d.potencia}: +${Math.round((BONUS[d.potencia] ?? 0) * 100)}% em todos os stats.`});
  const outro: StatKey | null = perfil === 'fisico' ? 'spAtk' : perfil === 'especial' ? 'atk' : null;
  if (outro && (iv(outro) ?? 0) >= 26 && (ataque ?? 1) < 0.6) motivos.push({tom:'neutro', texto:`${ROT[outro]} alto quase não ajuda: os golpes dele são ${perfil === 'fisico' ? 'físicos' : 'especiais'}.`});
  const hp = iv('hp');
  if (hp !== null && hp <= 8) motivos.push({tom:'ruim', texto:`HP ${hp}/32: aguenta menos nas hunts difíceis (gasta mais poção).`});
  if (!motivos.length) motivos.push({tom:'neutro', texto:'IVs sem ponto forte nem fraco no que importa para caçar.'});
  // primeiro o que mais pesa (ruim antes de bom no mesmo nível), no máximo 4
  const rank = (m: Motivo) => m.tom === 'ruim' ? 0 : m.tom === 'bom' ? 1 : 2;
  const ordenados = motivos.slice(0, 7).sort((a, b) => rank(a) - rank(b)).slice(0, 4);
  // Refino: o ataque que ele usa primeiro (no misto, o de maior base), depois HP e as defesas. SPD não refina.
  const ataques: StatKey[] = perfil === 'fisico' ? ['atk'] : perfil === 'especial' ? ['spAtk'] : ((bA ?? 0) >= (bS ?? 0) ? ['atk', 'spAtk'] : ['spAtk', 'atk']);
  const ordemRefino: StatKey[] = [...ataques, 'hp', ...(perfil === 'especial' ? ['spDef', 'def'] as StatKey[] : ['def', 'spDef'] as StatKey[])];
  const textoRefino = perfil === 'misto' ? `Refino: ${ROT[ataques[0]!]} e ${ROT[ataques[1]!]} (golpes mistos), depois HP.` : `Refino: ${ROT[ataques[0]!]} primeiro, depois HP.`;
  const gasto = outro && d.refino ? d.refino[outro] : null;
  const avisoRefino = outro && gasto !== null && gasto !== undefined && gasto > 0 ? `${ROT[outro]} já tem +${gasto} de refino, que quase não ajuda nas hunts (golpes ${perfil === 'fisico' ? 'físicos' : 'especiais'}).` : null;
  // O que fazer com ele: uma frase direta
  const procurar = `procure ${chave.map(k => ROT[k]).join(' ou ')} 25+ e SPD 20+`;
  const acao = notaAlta && ataqueFraco ? {titulo:'Melhor vender', texto:`A nota alta vale no Mercado, mas o ataque fraco rende pouco nas hunts. Para caçar, ${procurar}.`, tom:'neutro' as Tom}
    : faixa === 'otimo' ? {titulo:'Vale investir', texto:`Use em campo e gaste refino nele (${ROT[ordemRefino[0]!]} primeiro).`, tom:'bom' as Tom}
    : faixa === 'bom' ? {titulo:'Bom para usar', texto:`Rende bem nas hunts. Refine ${ROT[ordemRefino[0]!]} se for ficar com ele.`, tom:'bom' as Tom}
    : faixa === 'medio' ? {titulo:'Quebra-galho', texto:`Serve até achar um melhor da mesma espécie: ${procurar}. Evite gastar muito refino.`, tom:'neutro' as Tom}
    : {titulo:'Substitua', texto:`Não gaste refino nele: ${procurar} (Mercado ou novas capturas).`, tom:'ruim' as Tom};

  // ---- PvP (estimativa) ----
  const pvpPartes = somar([['Ataque', 0.26, ataque], ['HP (×1,5 no tabuleiro)', 0.2, n(d.ivs.hp)], ['Defesas', 0.16, defesa], ['SPD', 0.1, n(d.ivs.spd)], ['Qualidade', 0.18, q], ['Potência', 0.1, pot]]);
  const pvpFaixa = faixaDe(pvpPartes.score);
  const pvpMotivos: Motivo[] = [];
  let alcance: string | null = null;
  if (bS !== null && bA !== null && d.base.hp !== null) {
    const x = bS - Math.max(bA, d.base.hp);
    alcance = x <= 0 ? 'corpo a corpo' : x < 25 ? '2 casas' : x < 50 ? '3 casas' : '4 casas';
    pvpMotivos.push({tom: x >= 25 ? 'bom' : 'neutro', texto:`Alcance estimado: ${alcance} (SP.ATK base ${bS} − maior entre ATK ${bA} e HP ${d.base.hp}).`});
  }
  if (meta) {
    const wr = Math.round(meta.winrate * 1000) / 10;
    const solido = meta.partidas >= 2000;
    pvpMotivos.push({tom: !solido ? 'neutro' : meta.winrate >= 0.52 ? 'bom' : meta.winrate < 0.48 ? 'ruim' : 'neutro', texto:`No ranqueado: ${meta.posicao}º mais usado de ${meta.total}, ${wr.toLocaleString('pt-BR')}% de vitórias${solido ? '' : ' (poucas partidas)'}.`});
  }
  if (hp !== null && hp <= 10) pvpMotivos.push({tom:'ruim', texto:`HP ${hp}/32 pesa mais no PvP (o HP vale ×1,5 no tabuleiro).`});
  else if (hp !== null && hp >= 27) pvpMotivos.push({tom:'bom', texto:`HP ${hp}/32: aguenta mais no tabuleiro.`});
  if (!pvpMotivos.length) pvpMotivos.push({tom:'neutro', texto:'Sem dados da espécie no PvP ainda.'});
  const pvpTitulo = pvpFaixa === 'otimo' ? 'Forte para PvP' : pvpFaixa === 'bom' ? 'Bom para PvP' : pvpFaixa === 'medio' ? 'Mediano para PvP' : 'Fraco para PvP';
  return {
    score, faixa, titulo, perfil, chave, subtitulo, motivos: ordenados, refino: {ordem: ordemRefino, texto: textoRefino, aviso: avisoRefino},
    ivTotal, percentil, acao, fatores: caca.fatores,
    ivs: ORDEM.map(k => { const v = d.ivs[k]; return {k, rotulo: ROT[k], iv: v, chave: chave.includes(k) || k === 'spd', tom: v === null ? 'neutro' : v >= 27 ? 'bom' : v <= 10 ? 'ruim' : 'neutro'}; }),
    pvp: {score: pvpPartes.score, faixa: pvpFaixa, titulo: pvpTitulo, alcance, motivos: pvpMotivos.slice(0, 3), fatores: pvpPartes.fatores},
  };
}

const CSS = `
.ph-ana{position:relative}
.ph-ana .fi-cartao-tit{display:flex;align-items:center;gap:6px}
.ph-ana-marca{margin-left:auto;font-size:10px;font-weight:700;letter-spacing:.4px;opacity:.7;text-transform:none}
.ph-ana-top{display:flex;align-items:center;gap:10px;margin:2px 0 6px}
.ph-ana-num{flex:none;min-width:52px;padding:2px 8px;border-radius:7px;text-align:center;font:800 22px/1.25 Tahoma,Verdana,sans-serif;color:#fff6ef;background:#231520;box-shadow:inset 0 0 0 2px #480e1e,0 2px 0 #0005;text-shadow:0 2px 0 #480e1e}
.ph-ana-num small{display:block;font-size:9px;font-weight:700;letter-spacing:.3px;line-height:1.2;opacity:.85;text-shadow:none}
[data-faixa=otimo]>.ph-ana-num,.ph-ana-num[data-faixa=otimo]{color:#8ff0a8}[data-faixa=bom]>.ph-ana-num,.ph-ana-num[data-faixa=bom]{color:#c8f08f}
[data-faixa=medio]>.ph-ana-num,.ph-ana-num[data-faixa=medio]{color:#ffe07a}[data-faixa=fraco]>.ph-ana-num,.ph-ana-num[data-faixa=fraco]{color:#ff9a8c}
.ph-ana-top strong{display:block;font:800 15px/1.2 Tahoma,Verdana,sans-serif}
.ph-ana-top small{display:block;margin-top:2px;font-size:11px;opacity:.8}
.ph-ana-acao{margin:0 0 8px;padding:6px 8px;border-radius:5px;background:#0003;box-shadow:inset 0 0 0 1px #480e1e;font-size:12px;line-height:1.4}
.ph-ana-acao b{font-weight:800}.ph-ana-acao[data-tom=bom] b{color:#8ff0a8}.ph-ana-acao[data-tom=ruim] b{color:#ff9a8c}.ph-ana-acao[data-tom=neutro] b{color:#ffe07a}
.ph-ana-mot{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:4px}
.ph-ana-mot li{position:relative;padding-left:16px;font-size:12px;line-height:1.35}
.ph-ana-mot li::before{content:'';position:absolute;left:3px;top:5px;width:7px;height:7px;border-radius:50%;background:#c9a9b4}
.ph-ana-mot li[data-tom=bom]::before{background:#6fd08a}.ph-ana-mot li[data-tom=ruim]::before{background:#e0604f}
.ph-ana-ivs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px}
.ph-ana-iv{display:grid;gap:3px;padding:4px 5px;border-radius:5px;background:#0003;box-shadow:inset 0 0 0 1px #480e1e;font-size:10px;font-weight:700;text-align:center}
.ph-ana-iv[data-chave]{box-shadow:inset 0 0 0 2px #fccb0f}
.ph-ana-iv i,.ph-ana-fat i{display:block;height:5px;border-radius:3px;background:#231520;overflow:hidden}
.ph-ana-iv i b,.ph-ana-fat i b{display:block;height:100%;border-radius:3px;background:#f0c24a}
.ph-ana-iv[data-tom=bom] i b{background:#6fd08a}.ph-ana-iv[data-tom=ruim] i b{background:#e0604f}
.ph-ana-iv span{opacity:.85}
.ph-ana-ref{margin:8px 0 0;padding:6px 8px;border-radius:5px;background:#0003;box-shadow:inset 0 0 0 1px #480e1e;font-size:11px;line-height:1.4}
.ph-ana-ref b{font-weight:800}.ph-ana-ref-aviso{color:#ffb4a8}
.ph-ana details{margin-top:8px}
.ph-ana summary{cursor:pointer;font-size:11px;font-weight:800;opacity:.85;list-style-position:inside}
.ph-ana-fats{display:grid;gap:4px;margin:6px 0 8px}
.ph-ana-fat{display:grid;grid-template-columns:118px 1fr 44px;align-items:center;gap:6px;font-size:11px}
.ph-ana-fat em{font-style:normal;text-align:right;opacity:.85}
.ph-ana-pvp{margin-top:8px;padding-top:8px;border-top:1px solid #480e1e}
.ph-ana-pvp .ph-ana-num{font-size:17px;min-width:42px}`;

/**
 * Script do mundo isolado: lê a ficha aberta (somente texto/números do DOM), avalia e mostra um cartão "Para caçar" (com a nota de
 * PvP) logo depois do topo da ficha (ou do quadro da Smart Market). Um MutationObserver refaz ao trocar de Pokémon. Não clica (os
 * botões "+1" de refino gastam pedras e nunca são tocados), não lê campos, não faz rede. `enabled=false` remove tudo.
 * Mercado (passivo): quando o usuário abre um anúncio do RMT, guarda os IVs da ficha com o id do anúncio clicado (só escuta o
 * clique dele; nunca clica). O processo principal recolhe essas leituras com FICHA_DRAIN.
 */
export const FICHA_VERSION = 3; // subir ao mudar o script: a página troca o observador antigo pelo novo
/** Desempenho por espécie no PvP, por nome normalizado (minúsculas, sem acento): [posição por uso, winrate, partidas]. */
export type MetaMap = Record<string, [number, number, number]>;
export interface FichaMeta { total: number; especies: MetaMap }
/** Nome normalizado para casar a ficha com o tracker. */
export const nomeChave = (nome: string) => nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Assinatura curta do meta embutido (a sonda reinstala o script quando o meta muda). */
export const metaSig = (meta: FichaMeta | null) => meta ? `${meta.total}:${Object.keys(meta.especies).length}:${Object.values(meta.especies).slice(0, 5).map(v => v.join('/')).join(',')}` : '';
/** Já instalado nesta página (mesma versão e mesmo meta, observando a ficha atual)? Barato: roda a cada ciclo. */
export const fichaProbe = (sig: string) => `(() => { const s = window.__phFicha; const f = document.querySelector('#ficha'); return Boolean(s && s.versao === ${FICHA_VERSION} && s.metaSig === ${JSON.stringify(sig)} && (f ? s.obs && s.alvo === f : s.ouvindo)); })()`;
export const FICHA_PROBE = fichaProbe('');
/** Recolhe (e esvazia) as fichas de anúncios lidas desde a última vez. */
export const FICHA_DRAIN = `(() => { const s = window.__phFicha; if (!s || !Array.isArray(s.caps)) return []; const c = s.caps; s.caps = []; return c; })()`;
export function fichaScript(enabled: boolean, meta: FichaMeta | null = null): string {
  const config = JSON.stringify({enabled, css:CSS, versao:FICHA_VERSION, meta, metaSig:metaSig(meta)});
  return `(() => {
  const C = ${config};
  const avaliar = ${avaliarFicha.toString()};
  const st = window.__phFicha || (window.__phFicha = {obs:null, alvo:null, sig:'', t:0, versao:0, caps:[], clique:null, ouvindo:false});
  if (!Array.isArray(st.caps)) st.caps = [];
  const limpar = () => { document.querySelectorAll('.ph-ana').forEach((e) => e.remove()); const css = document.getElementById('ph-ana-css'); if (css) css.remove(); st.sig = ''; };
  if (!C.enabled) { if (st.obs) st.obs.disconnect(); st.obs = null; st.alvo = null; st.versao = 0; st.metaSig = ''; st.caps = []; limpar(); return 'off'; }
  const trocou = st.versao !== C.versao || st.metaSig !== C.metaSig; st.versao = C.versao; st.metaSig = C.metaSig; if (trocou) st.sig = '';
  st.meta = C.meta;
  if (!document.getElementById('ph-ana-css')) { const s = document.createElement('style'); s.id = 'ph-ana-css'; s.textContent = C.css; (document.head || document.documentElement).appendChild(s); }
  else if (document.getElementById('ph-ana-css').textContent !== C.css) document.getElementById('ph-ana-css').textContent = C.css;
  const num = (t) => { if (t == null) return null; const m = String(t).replace(/\\s+/g, '').match(/-?\\d[\\d.,]*/); if (!m) return null; let s = m[0]; if (s.includes(',')) s = s.replace(/\\./g, '').replace(',', '.'); else if (/^\\d{1,3}(\\.\\d{3})+$/.test(s)) s = s.replace(/\\./g, ''); const v = Number(s); return Number.isFinite(v) ? v : null; };
  const norm = (v) => String(v == null ? '' : v).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const CHAVES = {'HP':'hp','ATK':'atk','DEF':'def','SP.ATK':'spAtk','SP.DEF':'spDef','SPD':'spd'};
  const vazio = () => ({hp:null, atk:null, def:null, spAtk:null, spDef:null, spd:null});
  const ler = (ficha) => {
    const ivs = vazio(), base = vazio();
    ficha.querySelectorAll('.fi-stats:not(.fi-stats-refino) > .fi-stat').forEach((r) => { const k = CHAVES[(r.querySelector('.fi-stat-nome')?.textContent || '').trim().toUpperCase()]; const e = r.querySelector('.fi-iv'); if (k && e) { const v = num(e.textContent); ivs[k] = v !== null && v >= 1 && v <= 32 ? v : null; } });
    const refino = vazio();
    ficha.querySelectorAll('.fi-stats-refino > .fi-stat').forEach((r) => { const k = CHAVES[(r.querySelector('.fi-stat-nome')?.textContent || '').trim().toUpperCase()]; const v = num(r.querySelector('.fi-stat-num')?.textContent); if (k && v !== null && v > 0 && v < 1000) base[k] = v; const m = r.querySelector('.fi-refino-mais'); if (k && m) { const p = num(m.textContent); refino[k] = p !== null && p >= 0 && p < 10000 ? p : 0; } });
    const notaEl = ficha.querySelector('[data-nota]'); const nota = notaEl ? num(notaEl.getAttribute('data-nota').replace('.', ',')) : null;
    const placa = (sel) => { const b = ficha.querySelector(sel + ' b'); return b ? b.textContent : null; };
    const pot = num(placa('.pk-selo-pot')); const q = num(placa('.pk-selo-q'));
    return {nota: nota !== null && nota >= 0 && nota <= 10 ? nota : null, quality: q !== null && q >= 0.5 && q <= 3 ? q : null, potencia: pot !== null && pot >= 1 && pot <= 5 ? pot : null, ivs, base, refino};
  };
  const nomeDa = (ficha) => { const e = ficha.querySelector('.fi-nome'); return e ? String(e.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80) : ''; };
  // Mercado: lembra o card do RMT em que o usuário clicou (só escuta; não clica, não impede o clique)
  if (!st.ouvindo) {
    st.ouvindo = true;
    document.addEventListener('pointerdown', (ev) => {
      const card = ev.target && ev.target.closest ? ev.target.closest('#cm-lista > .cm-card') : null;
      if (!card || ev.target.closest('button')) return; // favoritar/comprar não abre a ficha
      const f = document.querySelector('#ficha');
      const fav = card.querySelector('button.cm-fav'); const nome = card.querySelector('.cm-nome-txt');
      st.clique = {id: fav ? String(fav.getAttribute('data-fav') || '').slice(0, 40) : '', nome: nome ? String(nome.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80) : '', em: Date.now(), antes: f && f.getClientRects().length ? JSON.stringify(ler(f).ivs) + nomeDa(f) : ''};
    }, {capture:true, passive:true});
  }
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const lista = (motivos) => { const ul = el('ul', 'ph-ana-mot'); motivos.forEach((m) => { const li = el('li', '', m.texto); li.dataset.tom = m.tom; ul.appendChild(li); }); return ul; };
  const fatores = (fs) => { const box = el('div', 'ph-ana-fats'); fs.forEach((f) => { const r = el('div', 'ph-ana-fat'); r.appendChild(el('span', '', f.rotulo)); const bar = el('i'); const fill = el('b'); fill.style.width = (f.max ? Math.round(f.pontos / f.max * 100) : 0) + '%'; bar.appendChild(fill); r.appendChild(bar); r.appendChild(el('em', '', f.pontos + ' / ' + f.max)); box.appendChild(r); }); return box; };
  const nota = (score, faixa, rotulo) => { const b = el('b', 'ph-ana-num', String(score)); b.dataset.faixa = faixa; b.appendChild(el('small', '', rotulo)); return b; };
  const desenhar = () => {
    const ficha = document.querySelector('#ficha');
    if (!ficha || !ficha.getClientRects().length) return;
    const heroi = ficha.querySelector('.fi-heroi'); if (!heroi) return;
    const d = ler(ficha);
    if (Object.values(d.ivs).every((v) => v === null)) { ficha.querySelectorAll('.ph-ana').forEach((e) => e.remove()); st.sig = ''; return; }
    const nome = nomeDa(ficha);
    const m = st.meta && st.meta.especies && Object.prototype.hasOwnProperty.call(st.meta.especies, norm(nome)) ? st.meta.especies[norm(nome)] : null;
    const metaInfo = m ? {posicao: m[0], winrate: m[1], partidas: m[2], total: st.meta.total} : null;
    const a = avaliar(d, metaInfo);
    // anúncio do RMT aberto pelo usuário há pouco, com o mesmo nome: guarda os IVs para o Mercado do PokéHub
    const c = st.clique;
    const rmt = document.querySelector('#cm-lista');
    // só a ficha que abriu DEPOIS do clique (conteúdo diferente do que estava na tela), com o mesmo nome do card
    if (c && c.id && rmt && rmt.getClientRects().length && Date.now() - c.em < 10000 && nome && norm(nome) === norm(c.nome) && JSON.stringify(d.ivs) + nome !== c.antes) {
      st.clique = null;
      st.caps.push({id: c.id, nome: c.nome, dados: d, caca: a.score, pvp: a.pvp.score, ivTotal: a.ivTotal});
      if (st.caps.length > 40) st.caps.splice(0, st.caps.length - 40);
    }
    const sm = ficha.querySelector('.pp-badge');
    const ancora = sm && sm.parentElement === heroi.parentElement ? sm : heroi;
    const sig = JSON.stringify([d, nome, Boolean(sm), metaInfo]);
    const atual = ficha.querySelector('.ph-ana');
    if (atual && st.sig === sig && atual.previousElementSibling === ancora) return;
    st.sig = sig;
    const aberto = Boolean(atual && atual.querySelector('details[open]'));
    const card = el('section', 'fi-cartao ph-ana');
    card.dataset.faixa = a.faixa;
    card.setAttribute('aria-label', 'Avaliação do PokéHub: para caçar ' + a.score + ' de 100, ' + a.titulo + '; para PvP ' + a.pvp.score + ' de 100');
    const tit = el('h3', 'fi-cartao-tit', 'Para caçar'); tit.appendChild(el('span', 'ph-ana-marca', 'PokéHub')); card.appendChild(tit);
    const top = el('div', 'ph-ana-top'); top.appendChild(nota(a.score, a.faixa, 'caçar'));
    const tx = el('div'); tx.appendChild(el('strong', '', a.titulo));
    tx.appendChild(el('small', '', a.subtitulo + (a.ivTotal !== null ? ' · IV ' + a.ivTotal + '/192, melhor que ' + a.percentil + '% das capturas' : '')));
    top.appendChild(tx); card.appendChild(top);
    const acao = el('p', 'ph-ana-acao'); acao.dataset.tom = a.acao.tom; acao.appendChild(el('b', '', a.acao.titulo + ': ')); acao.appendChild(document.createTextNode(a.acao.texto)); card.appendChild(acao);
    card.appendChild(lista(a.motivos));
    const grade = el('div', 'ph-ana-ivs');
    a.ivs.forEach((x) => { const c2 = el('div', 'ph-ana-iv'); c2.dataset.tom = x.tom; if (x.chave) c2.dataset.chave = ''; c2.title = x.rotulo + (x.chave ? ' (pesa para caçar)' : '') + ': IV ' + (x.iv == null ? '?' : x.iv) + '/32'; c2.appendChild(el('span', '', x.rotulo)); const bar = el('i'); const fill = el('b'); fill.style.width = (x.iv == null ? 0 : Math.round(x.iv / 32 * 100)) + '%'; bar.appendChild(fill); c2.appendChild(bar); c2.appendChild(el('span', '', x.iv == null ? '—' : String(x.iv))); grade.appendChild(c2); });
    card.appendChild(grade);
    const ref = el('p', 'ph-ana-ref'); ref.appendChild(el('b', '', a.refino.texto)); if (a.refino.aviso) ref.appendChild(el('span', 'ph-ana-ref-aviso', ' ' + a.refino.aviso)); card.appendChild(ref);
    const pvp = el('div', 'ph-ana-pvp'); const ptop = el('div', 'ph-ana-top'); ptop.appendChild(nota(a.pvp.score, a.pvp.faixa, 'PvP'));
    const ptx = el('div'); ptx.appendChild(el('strong', '', a.pvp.titulo)); ptx.appendChild(el('small', '', 'Estimativa pelos IVs, qualidade e potência' + (metaInfo ? ' + uso da espécie no ranqueado' : ''))); ptop.appendChild(ptx); pvp.appendChild(ptop);
    pvp.appendChild(lista(a.pvp.motivos)); card.appendChild(pvp);
    const det = el('details'); if (aberto) det.open = true; det.appendChild(el('summary', '', 'De onde vêm as notas'));
    det.appendChild(el('small', '', 'Caçar')); det.appendChild(fatores(a.fatores));
    det.appendChild(el('small', '', 'PvP')); det.appendChild(fatores(a.pvp.fatores));
    card.appendChild(det);
    if (atual) atual.remove();
    ancora.after(card);
  };
  const agendar = () => { clearTimeout(st.t); st.t = setTimeout(desenhar, 80); };
  const ficha = document.querySelector('#ficha');
  if (ficha && (st.alvo !== ficha || trocou)) {
    if (st.obs) st.obs.disconnect();
    st.alvo = ficha;
    const nosso = (n) => { const e = n && (n.nodeType === 1 ? n : n.parentElement); return Boolean(e && (e.classList.contains('ph-ana') || (e.closest && e.closest('.ph-ana')))); };
    st.obs = new MutationObserver((ms) => { if (ms.every((m) => nosso(m.target) || (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every(nosso)))) return; agendar(); });
    st.obs.observe(ficha, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['class', 'hidden', 'data-nota']});
  }
  desenhar();
  return ficha ? 'on' : 'sem-ficha';
})()`;
}
