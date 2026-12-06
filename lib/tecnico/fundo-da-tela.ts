/**
 * Hotfix 2 do iPhone (06/12) — o app INSTALADO no iPhone (tela inicial, modo standalone, barra de status
 * "black-translucent" e viewport-fit=cover): a página começa embaixo do relógio, mas a área de layout (innerHeight)
 * pode terminar ANTES do fim da tela — falta embaixo mais ou menos a altura da barra de status. O que é `fixed` com
 * `bottom: 0` fica então acima do fim real, e somado à área do indicador de início (env(safe-area-inset-bottom)) e à
 * margem da cápsula sobrava uma faixa vazia de ~85 pt embaixo da barra de navegação (esperado: ~34 pt).
 *
 * `faltaNoFundo` mede essa falta: a altura física da tela (no iPhone, screen.width/height são os da tela em retrato,
 * em pt, sem girar) menos a altura da área de layout. Só no iPhone instalado (`navigator.standalone`, que só o iOS
 * tem): no navegador e no Android dá 0 (no Android, a diferença é a barra do sistema, que não se cobre). Valor fora do
 * razoável (> 120 pt) também dá 0 — nunca empurra a barra para fora da tela.
 * A tela usa a falta na variável --tec-fundo (components/tecnico/app-tecnico.tsx): as barras de baixo descem até o fim
 * real e a área que rola ganha a mesma altura.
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
