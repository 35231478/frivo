/**
 * O cliente por cima da lista (como no Field): as páginas fixas de /clientes não são cliente. A rota interceptada
 * (`clientes/@camada/(.)[id]`) mostra a página fixa no lugar da lista, sem painel, e a camada por baixo (a lista, no
 * link direto) não aparece nelas. Página fixa nova em /clientes entra aqui.
 */
export const PAGINAS_FIXAS_CLIENTES = ["novo"] as const;

export function ehIdDeCliente(segmento: string): boolean {
  return segmento !== "" && !(PAGINAS_FIXAS_CLIENTES as readonly string[]).includes(segmento);
}

export const ROTA_LISTA_CLIENTES = "/clientes";
