/**
 * A BARRA DE AÇÕES do Meu dia (Ler QR, Lançar despesa, Comissões): uma barra só, dividida por um fio, sem um bloco
 * por ação (docs/padrao-visual-app-tecnico.md, regra 4). `BARRA_ATALHOS` é a barra; `ATALHO_DIA`, cada ação (o ícone
 * em cima, porque é botão, e o rótulo curto embaixo). A barra divide a largura entre as ações que a empresa liga.
 */
// O fio só entre os botões (o leitor de QR e o lançamento de despesa abrem a sua tela ao lado do botão, na barra)
export const BARRA_ATALHOS = "flex bg-white rounded-card border border-surface-border overflow-hidden empty:hidden [&>button~button]:border-l [&>button~button]:border-surface-border";
export const ATALHO_DIA = "relative flex-1 min-w-0 px-2 py-2 min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-center text-sm font-semibold leading-tight text-ink active:bg-surface-alt touch-target";
export const ICONE_ATALHO = "w-5 h-5 text-primary-700";
