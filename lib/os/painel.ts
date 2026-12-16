/**
 * O painel da OS por cima da lista (Field, parte 1b): as regras puras do X e da rota.
 *
 * "sobre-lista": a OS foi aberta pela lista (rota interceptada). A lista está montada por baixo; o X volta no
 * histórico, e ela aparece como estava (filtros, página e rolagem).
 * "direto": a OS foi aberta por um link (WhatsApp, e-mail, aviso) ou recarregada. Não há lista no histórico para
 * onde voltar; o X leva à lista de OS.
 */
export type ModoPainelOs = "sobre-lista" | "direto";

export const ROTA_LISTA_OS = "/ordens";

export function fecharPainelOs(modo: ModoPainelOs): "voltar" | "ir-para-lista" {
  return modo === "sobre-lista" ? "voltar" : "ir-para-lista";
}

/**
 * O Esc fecha a OS (como o X)? Só quando nada mais quer o Esc: ninguém o tratou antes, a pessoa não está digitando
 * (o Esc do campo é do campo) e não há outra camada aberta por cima (janela, gaveta, painel do lançamento, menu, lista
 * de opções), que fecha primeiro.
 */
export function escFechaPainelOs(x: { jaTratado: boolean; digitando: boolean; outrasCamadas: number }): boolean {
  return !x.jaTratado && !x.digitando && x.outrasCamadas === 0;
}

/**
 * As páginas fixas dentro de /ordens: não são OS. A camada por baixo (a lista, num link direto) não aparece nelas,
 * e a rota interceptada mostra a página no lugar, sem painel.
 */
export const PAGINAS_FIXAS_ORDENS = ["nova", "etapas", "cumprimento", "conferir-materiais"] as const;
export type PaginaFixaOrdens = (typeof PAGINAS_FIXAS_ORDENS)[number];

export function ehIdDeOs(segmento: string): boolean {
  return segmento !== "" && !(PAGINAS_FIXAS_ORDENS as readonly string[]).includes(segmento);
}
