/**
 * O TEXTO DA ETIQUETA de um filtro aplicado. O valor do endereço é um código (o do banco ou o de um cadastro) e nunca
 * aparece na tela: ou vira o nome que a pessoa conhece, ou a etiqueta diz que não achou.
 */
export type NomesDoFiltro = Readonly<Record<string, string>> | readonly { value: string; label: string }[];

const nomeDe = (nomes: NomesDoFiltro | undefined, v: string): string | undefined =>
  Array.isArray(nomes) ? nomes.find((o) => o.value === v)?.label : nomes && Object.hasOwn(nomes, v) ? (nomes as Record<string, string>)[v] : undefined;

const valores = (v: string | null | undefined) => (v ?? "").split(",").filter(Boolean);

export const NAO_ENCONTRADO = "não encontrado";

/**
 * Filtro de LISTA FIXA (status, situação, prioridade): "Status: Atrasado". A lista ignora o valor que não existe
 * (lib/listagem/valor-do-endereco), então ele não tem etiqueta: null, e o filtro não conta como aplicado.
 */
export function etiquetaDeOpcao(rotulo: string, valor: string | null | undefined, nomes: NomesDoFiltro): string | null {
  const achados = valores(valor).map((v) => nomeDe(nomes, v)).filter(Boolean);
  return achados.length ? `${rotulo}: ${achados.join(", ")}` : null;
}

/** Os nomes dos cadastros escolhidos (cliente, cargo, categoria): a lista filtra por eles, achados ou não */
export const nomesDosCadastros = (valor: string | null | undefined, opcoes: NomesDoFiltro | undefined): string =>
  [...new Set(valores(valor).map((v) => nomeDe(opcoes, v) ?? NAO_ENCONTRADO))].join(", ");

export const etiquetaDeCadastro = (rotulo: string, valor: string | null | undefined, opcoes: NomesDoFiltro | undefined): string =>
  `${rotulo}: ${nomesDosCadastros(valor, opcoes)}`;
