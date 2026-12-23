/**
 * O que a pessoa escreveu (ou anexou) no campo do Início e a página do Frivo IA pergunta ao abrir. Fica só na memória
 * da aba, entre um clique e a tela seguinte: nada vai no endereço, então um link não faz pergunta sozinho.
 */
export interface EntradaIA { pergunta?: string; arquivo?: File }
let guardada: EntradaIA | null = null;
export function guardarEntradaIA(e: EntradaIA) { guardada = e; }
/** Entrega uma vez só */
export function pegarEntradaIA(): EntradaIA | null { const e = guardada; guardada = null; return e; }

/** As três perguntas prontas do Início, como na abertura do Field. Quem vê só as próprias OS não recebe */
export const PERGUNTAS_INICIO = ["Quais colaboradores estão disponíveis agora?", "Quais OS estão sem técnico?", "Quem concluiu mais atividades no mês?"] as const;
