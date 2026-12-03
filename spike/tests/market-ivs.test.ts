import { describe, expect, it } from 'vitest';
import { BOOK_TTL_MS, createIvBook, sanitizeCapture } from '../domain/market-ivs';
import { rankDeals, type MarketListing } from '../domain/market';
import { badgesFor, sanitizeBadges } from '../domain/market-badges';

const dados = (atk: number) => ({nota: 5, quality: 1.2, potencia: 1, ivs: {hp: 20, atk, def: 20, spAtk: 10, spDef: 20, spd: 20}, base: {hp: 80, atk: 130, def: 80, spAtk: 60, spDef: 70, spd: 90}});
const listing = (id: string, price: number, over: Partial<MarketListing> = {}): MarketListing => ({id, name: 'Scyther', level: 60, potencia: 1, nota: 5, shiny: false, price, currency: 'gold', smart: null, ...over});

describe('captura passiva da ficha do anúncio', () => {
  it('recalcula as notas aqui (não confia nas da página) e valida id e IVs', () => {
    const cap = sanitizeCapture({id: 'L1', dados: dados(32), caca: 100, pvp: 100});
    expect(cap!.resumo.caca).toBeLessThan(100);
    expect(cap!.resumo.ivTotal).toBe(122); // 20+32+20+10+20+20
    expect(sanitizeCapture({id: 'a b', dados: dados(32)})).toBeNull();
    expect(sanitizeCapture({id: 'L1', dados: {...dados(32), ivs: {hp: 99}}})).toBeNull(); // nenhum IV válido
    expect(sanitizeCapture('x')).toBeNull();
  });
  it('caderno: expira em 24 h e devolve anúncios com a ficha', () => {
    let t = 0;
    const book = createIvBook(() => t);
    expect(book.add([{id: 'L1', dados: dados(30)}, {id: '??', dados: dados(1)}])).toBe(1);
    const [a, b] = book.enrich([listing('L1', 100), listing('L2', 100)]);
    expect(a!.ficha?.ivTotal).toBe(120);
    expect(b!.ficha).toBeUndefined();
    expect(Object.keys(book.all())).toEqual(['L1']);
    t = BOOK_TTL_MS + 1;
    expect(book.get('L1')).toBeNull();
  });
});

describe('ranking com IVs da ficha', () => {
  const bom = sanitizeCapture({id: 'A', dados: dados(32)})!.resumo, ruim = sanitizeCapture({id: 'B', dados: dados(1)})!.resumo;
  it('mesmo preço e nota: o de ATK 32 fica na frente do de ATK 1', () => {
    const deals = rankDeals([listing('B', 100, {ficha: ruim}), listing('A', 100, {ficha: bom}), listing('C', 100)], {focus: 'equilibrado'});
    expect(deals[0]!.listing.id).toBe('A');
    expect(deals.find(d => d.listing.id === 'B')!.score).toBeLessThan(deals.find(d => d.listing.id === 'C')!.score);
    expect(deals[0]!.reasons.some(r => r.includes('IVs lidos da ficha'))).toBe(true);
  });
  it('filtros exigem a ficha lida', () => {
    const all = [listing('A', 100, {ficha: bom}), listing('B', 100, {ficha: ruim}), listing('C', 100)];
    expect(rankDeals(all, {focus: 'equilibrado', minIvTotal: 120}).map(d => d.listing.id)).toEqual(['A', 'B'].filter(id => (id === 'A' ? bom : ruim).ivTotal! >= 120));
    expect(rankDeals(all, {focus: 'equilibrado', minFicha: 1}).map(d => d.listing.id).sort()).toEqual(['A', 'B']);
    expect(rankDeals(all, {focus: 'equilibrado', minFicha: 1, alvo: 'pvp'}).length).toBe(2);
  });
  it('selo marca quando usa os IVs', () => {
    const scan = {open: true, listings: [listing('A', 100, {ficha: bom}), listing('C', 100)], smart: false, page: 1, pages: 1, query: ''};
    const badges = badgesFor(scan, scan.listings);
    expect(badges.find(b => b.id === 'A')!.iv).toBe(true);
    expect(badges.find(b => b.id === 'C')!.iv).toBe(false);
    expect(sanitizeBadges(badges).every(b => typeof b.iv === 'boolean')).toBe(true);
  });
});
