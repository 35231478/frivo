/**
 * QA-62: área de toque dos botões só de ícone nas telas do escritório (Visualizar, Editar, Imprimir...).
 *
 * No celular (abaixo de md, onde as listas viram cartões) o alvo tem pelo menos 44 x 44 px; de md em diante volta ao
 * tamanho compacto da tabela. O ícone não muda: cresce só a área que recebe o toque, com o ícone no centro.
 * Um jeito só: as telas usam estas classes em vez de repetir o tamanho em cada botão.
 */
export const ALVO_TOQUE = "inline-flex items-center justify-center min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0";

/**
 * O mesmo alvo de 44 px nas peças que mudam junto com o menu e a tela cheia (abaixo de lg): setas do período, ícones do
 * topo, ligado/desligado. No computador, o tamanho de sempre.
 */
export const ALVO_TOQUE_LG = "max-lg:inline-flex max-lg:items-center max-lg:justify-center max-lg:min-h-11 max-lg:min-w-11";

/**
 * Área invisível de 44 px em volta de um link ou ícone pequeno, só nas telas do escritório abaixo de lg (app/globals.css):
 * o desenho não muda. Só em elemento que já não é `absolute` nem `fixed`, e longe de outro alvo.
 */
export const ALVO_INVISIVEL = "alvo-44";

/** Espaço entre ícones vizinhos da mesma linha: com o alvo de 44 px, os ícones ficam a mais de 28 px um do outro. */
export const ENTRE_ALVOS = "gap-1 md:gap-0.5";

/** A caixa de marcar da linha: 20 px no celular, dentro de uma área de 44 px (a margem negativa mantém a altura da linha) */
export const CAIXA_MARCAR = "w-4 h-4 max-md:w-5 max-md:h-5 rounded border-surface-border accent-acento cursor-pointer align-middle";
export const AREA_CAIXA_MARCAR = "inline-flex items-center justify-center p-1 -m-1 max-md:p-3 max-md:-m-3 cursor-pointer";
