/**
 * Alvo de toque no celular (QA-62): abaixo de `sm` (640 px), todo controle pequeno de ícone ocupa pelo menos
 * 44 × 44 px (Apple HIG; o mínimo da WCAG 2.2 é 24). No computador o tamanho de antes fica.
 * Use junto do padding de sempre: `cn("p-1.5 rounded ...", ALVO_CELULAR)`.
 */
export const ALVO_CELULAR = "max-sm:min-w-11 max-sm:min-h-11 max-sm:inline-flex max-sm:items-center max-sm:justify-center";

/** A caixa de marcar da linha: 20 px no celular, dentro de uma área de 44 px que não muda a altura da linha */
export const CAIXA_MARCAR = "w-4 h-4 max-sm:w-5 max-sm:h-5 rounded border-surface-border accent-acento cursor-pointer align-middle";
export const AREA_CAIXA_MARCAR = "inline-flex items-center justify-center p-1 -m-1 max-sm:p-3 max-sm:-m-3 cursor-pointer";
