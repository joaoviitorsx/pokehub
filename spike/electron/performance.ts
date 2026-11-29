// Regras de desempenho do processo principal (sem Electron, para testar): início escalonado, som e flags do Chromium.
export const STAGGER_MS = 2500;
/** Ordem de abertura das sessões: a em foco (ou a primeira) logo, as demais uma a cada 2,5 s. */
export function startupPlan(ids: readonly string[], focusedId: string | null, stepMs = STAGGER_MS): {id: string; delay: number}[] {
  const first = focusedId !== null && ids.includes(focusedId) ? focusedId : ids[0];
  if (first === undefined) return [];
  return [first,...ids.filter(id => id !== first)].map((id,index) => ({id,delay:index * stepMs}));
}
/** Com a opção ligada, só a conta visível (em foco ou na grade) tem som; sem a opção, nada é mutado. */
export const audioMuted = (enabled: boolean, visible: boolean): boolean => enabled && !visible;
/** Guarda de memória: a página do jogo cresce sem parar em sessões longas (um renderer de 3,7 GB levou o app inteiro no OOM). O pico normal medido fica abaixo de 0,8 GB. */
export const MEMORY_LIMIT_KB = 2 * 1024 * 1024, MEMORY_CHECK_MS = 5 * 60_000;
/** Contas cujo renderer passou do limite (`workingSetSize` do `getAppMetrics`, em KB). */
export function overMemory(metrics: readonly {pid: number; memory?: {workingSetSize?: number}}[], pids: ReadonlyMap<string, number | null>, limitKb = MEMORY_LIMIT_KB): string[] {
  const rss = new Map(metrics.map(metric => [metric.pid,metric.memory?.workingSetSize ?? 0]));
  return [...pids].filter(([,pid]) => pid !== null && (rss.get(pid) ?? 0) > limitKb).map(([id]) => id);
}
/** Junta recursos ao `--disable-features` já existente, sem duplicar. */
export function mergeDisableFeatures(existing: string | undefined, add: readonly string[]): string {
  return [...new Set([...(existing ?? '').split(',').map(item => item.trim()).filter(Boolean),...add])].join(',');
}
/** Barra de título nativa escondida: no Windows/Linux os botões min/max/fechar são do próprio app (sem overlay; bordas e Aero Snap seguem nativos); no macOS ficam os semáforos. */
export function windowChrome(platform: string) {
  if (platform === 'darwin') return {titleBarStyle: 'hiddenInset' as const};
  return {titleBarStyle: 'hidden' as const};
}
