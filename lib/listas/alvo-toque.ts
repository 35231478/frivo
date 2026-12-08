/**
 * QA-62: área de toque dos botões só de ícone nas telas do escritório (Visualizar, Editar, Imprimir...).
 *
 * No celular (abaixo de md, onde as listas viram cartões) o alvo tem pelo menos 44 x 44 px; de md em diante volta ao
 * tamanho compacto da tabela. O ícone não muda: cresce só a área que recebe o toque, com o ícone no centro.
 * Um jeito só: as telas usam estas classes em vez de repetir o tamanho em cada botão.
 */
export const ALVO_TOQUE = "inline-flex items-center justify-center min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0";

/** Espaço entre ícones vizinhos da mesma linha: com o alvo de 44 px, os ícones ficam a mais de 28 px um do outro. */
export const ENTRE_ALVOS = "gap-1 md:gap-0.5";
