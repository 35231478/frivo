/**
 * O app INSTALADO no iPhone (tela inicial, modo standalone, barra de status "black-translucent" e viewport-fit=cover):
 * a área de layout (innerHeight) pode terminar ANTES do fim da tela, mais ou menos a altura da barra de status.
 *
 * `faltaNoFundo` mede essa falta: a altura física da tela (no iPhone, screen.width/height são os da tela em retrato,
 * em pt, sem girar) menos a altura da área de layout. Só no iPhone instalado (`navigator.standalone`, que só o iOS
 * tem): no navegador e no Android dá 0 (no Android, a diferença é a barra do sistema, que não se cobre). Valor fora do
 * razoável (> 120 pt) também dá 0.
 *
 * app-08 (teste de campo 19/12, OS-4479): o hotfix 2 (06/12) descia a barra de baixo, o rodapé, a tela interna e a
 * câmera essa falta além do fim da área de layout, e ali o sistema corta: a barra aparecia pela metade, atrás de uma
 * faixa cinza. Agora nada passa do fim da área do app; a falta só desconta a parte da área segura que já ficou fora
 * dela (`areaSeguraBaixo`, em --area-segura-baixo, components/tecnico/app-tecnico.tsx), para não sobrar o espaço vazio
 * dobrado embaixo da barra.
 */
export const LIMITE_FALTA_PX = 120;

export function faltaNoFundo(p: {
  standalone: boolean; alturaJanela: number; larguraJanela: number; alturaTela: number; larguraTela: number;
}): number {
  if (!p.standalone || !(p.alturaJanela > 0)) return 0;
  const retrato = p.alturaJanela >= p.larguraJanela;
  const fisica = retrato ? Math.max(p.alturaTela, p.larguraTela) : Math.min(p.alturaTela, p.larguraTela);
  const falta = Math.round(fisica - p.alturaJanela);
  return falta > 0 && falta <= LIMITE_FALTA_PX ? falta : 0;
}

/** A falta no aparelho de agora (0 fora do navegador) */
export function faltaNoFundoAgora(): number {
  if (typeof window === "undefined") return 0;
  return faltaNoFundo({
    standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    alturaJanela: window.innerHeight, larguraJanela: window.innerWidth,
    alturaTela: window.screen?.height ?? 0, larguraTela: window.screen?.width ?? 0,
  });
}

/**
 * app-08: o espaço da área segura de baixo que ainda cai DENTRO da área do app: a área segura menos a falta (nunca
 * negativo). Sem falta, null (vale o padrão do CSS, env(safe-area-inset-bottom)).
 */
export function areaSeguraBaixo(falta: number): string | null {
  return falta > 0 ? `max(0px, calc(env(safe-area-inset-bottom, 0px) - ${falta}px))` : null;
}

/**
 * O espaço no fim da página do app. Com a barra de baixo: a altura dela (que já inclui a área segura) + folga. Sem a
 * barra (checklist do veículo, travas, teclado aberto): a área segura + folga — antes ficava só a folga e o fim da
 * página caía embaixo da barra de gestos do iPhone (varredura do app, 22/12).
 */
export const espacoNoFimDaTela = (semBarra: boolean) =>
  semBarra ? "calc(var(--area-segura-baixo, 0px) + 1rem)" : "calc(var(--tec-barra, 6rem) + 1rem)";
