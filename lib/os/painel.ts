/**
 * O painel da OS por cima da lista (Field, parte 1b): as regras puras do X e da rota.
 *
 * "sobre-lista": a OS foi aberta pela lista (rota interceptada). A lista está montada por baixo; o X volta no
 * histórico, e ela aparece como estava (filtros, página e rolagem).
 * "direto": a OS foi aberta de outra tela do sistema (Início, Linha do tempo, Mapa...), por um link (WhatsApp, e-mail,
 * aviso) ou recarregada. Com a tela de onde ela foi aberta guardada, o X volta para lá; sem ela, leva à lista de OS.
 */
export type ModoPainelOs = "sobre-lista" | "direto";

export const ROTA_LISTA_OS = "/ordens";

export function fecharPainelOs(modo: ModoPainelOs): "voltar" | "ir-para-lista" {
  return modo === "sobre-lista" ? "voltar" : "ir-para-lista";
}

/**
 * De onde a OS aberta "direto" veio. `nova` é a origem que o clique guardou (components/ui/memoria-da-origem.tsx) e
 * `guardada`, a da OS aberta antes. Uma OS aberta de dentro de outra mantém a origem da primeira: as duas não ficam
 * fechando uma para a outra. Sem origem nova (a mesma OS montada de novo), vale a guardada.
 */
export function origemDaOs<T extends { url: string }>(nova: T | null, guardada: T | null): T | null {
  if (!nova) return guardada;
  const [, raiz, id = ""] = nova.url.split(/[?#]/)[0].split("/");
  return raiz === "ordens" && ehIdDeOs(id) ? guardada : nova;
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
export const PAGINAS_FIXAS_ORDENS = ["nova", "etapas", "cumprimento", "conferir-materiais", "ja-feita"] as const;
export type PaginaFixaOrdens = (typeof PAGINAS_FIXAS_ORDENS)[number];

export function ehIdDeOs(segmento: string): boolean {
  return segmento !== "" && !(PAGINAS_FIXAS_ORDENS as readonly string[]).includes(segmento);
}
