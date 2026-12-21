/**
 * Decisão D1 do Edione (21/12): a categoria das contas a receber do contrato é a escolhida no contrato; sem ela, a
 * padrão que a empresa definir (Categorias financeiras › Configurar categorias padrão › Mensalidade de contrato). Sem
 * nenhuma das duas, a conta nasce sem categoria e o campo pede para escolher. Nada de categoria criada sozinha e nada do
 * texto "Contrato (sem cadastro)". Puro (tela, servidor e testes).
 */

/** Onde a pessoa define a padrão: a tela de categorias já abre a janela das categorias padrão */
export const HREF_CATEGORIAS_PADRAO = "/financeiro/categorias?padrao=1";

export type CategoriaDoContrato =
  | { origem: "CONTRATO"; nome: string }
  | { origem: "PADRAO"; nome: string }
  | { origem: "NENHUMA"; nome: null };

/** De onde vem a categoria das cobranças: a do contrato vence a padrão da empresa */
export function categoriaDoContrato(doContrato: { nome: string } | null | undefined, padrao: { nome: string } | null | undefined): CategoriaDoContrato {
  if (doContrato) return { origem: "CONTRATO", nome: doContrato.nome };
  if (padrao) return { origem: "PADRAO", nome: padrao.nome };
  return { origem: "NENHUMA", nome: null };
}

/** O que a ficha do contrato mostra na linha "Categoria financeira" */
export function textoCategoriaDoContrato(c: CategoriaDoContrato): string {
  if (c.origem === "CONTRATO") return c.nome;
  if (c.origem === "PADRAO") return `${c.nome} (padrão da empresa)`;
  return "Sem categoria: escolha no contrato ou defina a padrão";
}

/** O vazio do seletor no formulário: com padrão, diz qual vale; sem, pede para escolher */
export const vazioCategoriaDoContrato = (padrao: { nome: string } | null | undefined) =>
  padrao ? `A padrão da empresa: ${padrao.nome}` : "Escolha a categoria";

/** O aviso embaixo do campo quando o contrato não tem categoria e a empresa não tem padrão */
export const AVISO_SEM_CATEGORIA_CONTRATO =
  "Sem categoria aqui e sem categoria padrão na empresa: as contas a receber deste contrato vão nascer sem categoria.";
