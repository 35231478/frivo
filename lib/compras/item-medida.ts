/**
 * A MEDIDA DA COMPRA (o campo "Conversão de unidade de medida" do Conta Azul): compra-se 2 rolos a R$ 100,00 e o estoque
 * recebe 30 m, porque 1 rolo = 15 m. O item do pedido fica sempre na unidade do produto, a do estoque, da nota e do
 * custo; a medida guarda como foi comprado, para a tela e o documento do fornecedor. Puro.
 */
import { round2 } from "@/lib/arredondar";
import { FATOR_MAX, formatarFator, mesmaUnidade } from "@/lib/estoque/preco";
import { mesmaUnidade as mesmaComOutroNome } from "@/lib/compras/unidade-do-item";

export interface MedidaCompra { quantidade: number; unidade: string; fator: number; /** Por unidade da compra */ valor: number | null }

export const CASAS_QUANTIDADE = 3;
const casas = (n: number, c: number) => Number(Math.round(Number(`${n.toFixed(10)}e${c}`)) + `e-${c}`);
export const arred3 = (n: number) => casas(n, 3);
export const arredFator = (n: number) => casas(n, 6);
/** Até 3 casas, como o estoque */
export const quantidadeCabe = (n: number) => Math.abs(n - arred3(n)) < 1e-9;
export const MSG_CASAS = "No máximo 3 casas decimais.";

/** Quantas unidades do produto entram no estoque */
export const noEstoque = (m: Pick<MedidaCompra, "quantidade" | "fator">) => arred3(m.quantidade * m.fator);
/** O preço por unidade do produto: o total da linha não muda com a conversão (2 × 100,00 = 30 × 6,666…) */
export function valorNoEstoque(m: MedidaCompra, quantidade = noEstoque(m)): number | null {
  if (m.valor == null) return null;
  return quantidade > 0 ? (m.quantidade * m.valor) / quantidade : m.valor / m.fator;
}

/** A medida precisa de linha própria: unidade convertida ou 3ª casa, que as colunas do item não guardam */
export const precisaDeMedida = (m: MedidaCompra, unidadeProduto: string) =>
  m.fator !== 1 || !mesmaUnidade(m.unidade, unidadeProduto) || round2(m.quantidade) !== m.quantidade;
/** Comprado em outra unidade (a 3ª casa sozinha não muda o que a tela mostra) */
export const temConversao = (m: MedidaCompra, unidadeProduto: string) => m.fator !== 1 || !mesmaUnidade(m.unidade, unidadeProduto);

/** "1 rolo = 15 m" */
export const textoConversao = (unidade: string, fator: number, unidadeProduto: string) => `1 ${unidade} = ${formatarFator(fator)} ${unidadeProduto}`;

/** O fator digitado vale: maior que zero e até o limite */
export const fatorDigitadoVale = (f: number | null): f is number => f != null && Number.isFinite(f) && arredFator(f) > 0 && f <= FATOR_MAX;

/** O fator vale na linha: produto do cadastro, com a unidade escrita diferente da dele ("pç" e "un" podem ter conversão no cadastro) */
export const aceitaConversao = (produtoId: string | null | undefined, unidade: string, unidadeProduto: unknown): unidadeProduto is string =>
  !!produtoId && !!unidade.trim() && typeof unidadeProduto === "string" && !!unidadeProduto.trim() && !mesmaUnidade(unidade.trim(), unidadeProduto);
/** A linha da tela pede a conversão: a unidade é outra, e não a mesma com outro nome ("pç" e "un", "metro" e "m") */
export const pedeConversao = (produtoId: string | null | undefined, unidade: string, unidadeProduto: unknown): unidadeProduto is string =>
  aceitaConversao(produtoId, unidade, unidadeProduto) && !mesmaComOutroNome(unidade.trim(), unidadeProduto);

/** O item como a pessoa comprou: pela medida ou, sem ela, na unidade do produto */
export const comoComprou = (i: { quantidade: number; unidade: string; medida?: MedidaCompra | null }) =>
  (i.medida ? { quantidade: i.medida.quantidade, unidade: i.medida.unidade } : { quantidade: i.quantidade, unidade: i.unidade });

/** O mesmo, para a linha do histórico: "2 rolo (1 rolo = 15 m)". A troca só do fator também aparece */
export function medidaNoHistorico(i: { quantidade: number; unidade: string; medida?: MedidaCompra | null }) {
  const m = i.medida && temConversao(i.medida, i.unidade) ? i.medida : null;
  return m ? { quantidade: m.quantidade, unidade: `${m.unidade} (${textoConversao(m.unidade, m.fator, i.unidade)})` } : { quantidade: i.quantidade, unidade: i.unidade };
}

/** O preço sugerido por unidade do produto, na unidade da compra. Mudou a unidade ou o fator: só o valor que era a sugestão acompanha */
export const valorPelaConversao = (valor: number | null, sugerido: number | null, fatorAntes: number, fatorDepois: number): number | null =>
  (valor != null && sugerido != null && round2(valor) === round2(sugerido * fatorAntes) ? round2(sugerido * fatorDepois) : valor);

export interface ItemGravado { produtoId: string | null; valorEstimado: unknown; medida?: MedidaCompra | null }
/**
 * O estimado gravado, por unidade da compra que a tela mandou: para quem edita o pedido sem ver os valores. A mesma medida
 * devolve o preço combinado; outra conversão acompanha o preço por unidade do produto. Item novo ou de outro produto: null.
 */
export function estimadoGravado(gravado: ItemGravado | undefined, daTela: { produtoId?: string | null; unidade: string; fatorConversao?: number | null }): number | null {
  if (!gravado || gravado.valorEstimado == null || gravado.produtoId !== (daTela.produtoId || null)) return null;
  const fator = arredFator(daTela.fatorConversao ?? 1), m = gravado.medida;
  return m && m.fator === fator && mesmaUnidade(m.unidade, daTela.unidade) ? m.valor : round2(Number(gravado.valorEstimado) * fator);
}
