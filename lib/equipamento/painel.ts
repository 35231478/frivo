/**
 * O equipamento por cima da lista (como no Field): as páginas fixas de /equipamentos não são equipamento. A rota
 * interceptada (`equipamentos/@camada/(.)[id]`) mostra a página fixa no lugar da lista, sem painel, e a camada por
 * baixo (a lista, no link direto) não aparece nelas. Página fixa nova em /equipamentos entra aqui.
 */
export const PAGINAS_FIXAS_EQUIPAMENTOS = ["novo", "conferir"] as const;

export function ehIdDeEquipamento(segmento: string): boolean {
  return segmento !== "" && !(PAGINAS_FIXAS_EQUIPAMENTOS as readonly string[]).includes(segmento);
}

export const ROTA_LISTA_EQUIPAMENTOS = "/equipamentos";
