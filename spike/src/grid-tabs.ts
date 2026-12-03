import type { CSSProperties } from 'react';
/** Abas `.side-tabs`: posição do realce na grade (cols × linhas) da lateral estreita e na linha única da larga. */
export const gridTabStyle = (n: number, i: number, cols: number) => ({'--n': n, '--i': Math.max(0, i), '--cols': cols, '--rows': Math.ceil(n / cols), '--col': Math.max(0, i) % cols, '--row': Math.floor(Math.max(0, i) / cols)}) as CSSProperties;
