/**
 * Frivo IA — a LISTA com link que volta numa resposta. Sem dependência de servidor: as ferramentas montam a lista
 * (lib/ia/ferramentas-fase1), o assistente a tira dos resultados (lib/ia/assistente) e o chat a desenha
 * (components/ia/lista-resposta-ia).
 */

/**
 * A LISTA de registros de uma resposta (Fase 1, item 3): o resumo (quantidade e, quando o perfil vê valores, o total)
 * e cada registro com o endereço da tela certa. O número sai da MESMA consulta da tela que o `href` abre, para o que
 * a IA diz e o que a tela mostra nunca divergirem. A tela do chat desenha a lista a partir daqui, não do texto da IA.
 */
export interface ListaIA {
  titulo: string;
  /** A tela com a lista inteira, já filtrada como a consulta */
  href: string;
  quantidade: number;
  /** Soma em reais (só quando o perfil vê valores) */
  total?: number;
  itens: ItemListaIA[];
  /** Quantos registros ficaram fora de `itens` (o corte da lista); a tela de `href` mostra todos */
  restantes: number;
  /** O que `quantidade` conta, no singular e no plural ("conta", "contas"); sem ele a contagem não aparece no chat */
  unidade?: Unidade;
}

export type Unidade = [singular: string, plural: string];

export interface ItemListaIA {
  rotulo: string;
  detalhe?: string;
  /** Valor em reais (só quando o perfil vê valores) */
  valor?: number;
  href: string;
}

/** Monta a lista cortada em `max` itens, guardando quantos ficaram fora */
export function lista(titulo: string, href: string, quantidade: number, itens: ItemListaIA[], max: number, total?: number, unidade?: Unidade): ListaIA {
  return {
    titulo, href, quantidade, ...(total === undefined ? {} : { total: Math.round(total * 100) / 100 }),
    itens: itens.slice(0, max), restantes: Math.max(0, quantidade - Math.min(itens.length, max)), ...(unidade ? { unidade } : {}),
  };
}

/** Endereço que o chat aceita como link: só caminho interno do sistema ("/..."), nunca outro site nem `javascript:` */
export function hrefInterno(h: unknown): h is string {
  return typeof h === "string" && h.length <= 500 && /^\/(?![/\\])/.test(h) && !/[\s\\]/.test(h);
}

const MAX_LISTAS = 4;

function listaValida(x: unknown): ListaIA | null {
  if (!x || typeof x !== "object") return null;
  const l = x as Record<string, unknown>;
  if (typeof l.titulo !== "string" || !hrefInterno(l.href) || typeof l.quantidade !== "number" || !Array.isArray(l.itens)) return null;
  const itens: ItemListaIA[] = [];
  for (const i of l.itens as Record<string, unknown>[]) {
    if (!i || typeof i.rotulo !== "string" || !hrefInterno(i.href)) continue;
    itens.push({
      rotulo: i.rotulo, href: i.href,
      ...(typeof i.detalhe === "string" && i.detalhe ? { detalhe: i.detalhe } : {}),
      ...(typeof i.valor === "number" && Number.isFinite(i.valor) ? { valor: i.valor } : {}),
    });
  }
  const unidade = Array.isArray(l.unidade) && l.unidade.length === 2 && l.unidade.every((u) => typeof u === "string") ? l.unidade as Unidade : undefined;
  return {
    titulo: l.titulo, href: l.href, quantidade: l.quantidade,
    ...(typeof l.total === "number" && Number.isFinite(l.total) ? { total: l.total } : {}),
    itens, restantes: typeof l.restantes === "number" ? l.restantes : 0, ...(unidade ? { unidade } : {}),
  };
}

/**
 * As listas que o chat desenha abaixo da resposta (Fase 1, item 3), tiradas dos RESULTADOS das ferramentas, não do
 * texto da IA: o número e os registros são os do sistema. Aceita a lista no topo do resultado (contas, agenda, PMOC)
 * e em `listas` (histórico do cliente). A mesma lista pedida duas vezes aparece uma vez; no máximo 4 por resposta.
 */
export function listasDosResultados(resultados: unknown[]): ListaIA[] {
  const porChave = new Map<string, ListaIA>();
  for (const r of resultados) {
    if (!r || typeof r !== "object") continue;
    const dados = r as Record<string, unknown>;
    const candidatas = [dados, ...(Array.isArray(dados.listas) ? dados.listas : [])];
    for (const c of candidatas) {
      const l = listaValida(c);
      if (!l) continue;
      const chave = `${l.titulo}|${l.href}`;
      porChave.delete(chave);
      porChave.set(chave, l);
    }
  }
  return [...porChave.values()].slice(-MAX_LISTAS);
}
