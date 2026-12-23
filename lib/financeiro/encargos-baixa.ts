/**
 * ENCARGOS DA BAIXA na Visão de competência e na DRE (decisão de 22/12, como no Conta Azul): o lançamento entra pelo
 * valor dele, na data dele; os juros, a multa, o desconto e a tarifa entram na DATA DA BAIXA, cada um na categoria
 * padrão dele (Configurações › Categorias padrão). Regras puras, sem Prisma.
 *
 *  - recebimento: juros e multa recebidos (receita), desconto concedido e tarifa (despesa);
 *  - pagamento: juros e multa pagos (despesa), desconto obtido (receita);
 *  - renegociação: os juros, a multa e o desconto combinados, no dia em que a renegociação foi feita (a cobrança original
 *    continua valendo pelo valor dela).
 * O estorno da baixa tira os encargos dela, em qualquer mês.
 */
import { chaveCategoria, operacaoPadrao } from "@/lib/financeiro/plano-categorias";
import type { CategoriaDre } from "@/lib/financeiro/dre";

export type OperacaoEncargo =
  | "JUROS_RECEBIDOS" | "MULTAS_RECEBIDAS" | "DESCONTOS_FINANCEIROS_CONCEDIDOS" | "TARIFAS"
  | "JUROS_PAGOS" | "MULTAS_PAGAS" | "DESCONTOS_FINANCEIROS_OBTIDOS";
export const OPERACOES_ENCARGO: readonly OperacaoEncargo[] = [
  "JUROS_RECEBIDOS", "MULTAS_RECEBIDAS", "DESCONTOS_FINANCEIROS_CONCEDIDOS", "TARIFAS", "JUROS_PAGOS", "MULTAS_PAGAS", "DESCONTOS_FINANCEIROS_OBTIDOS",
];
export const rotuloEncargo = (op: OperacaoEncargo) => operacaoPadrao(op)!.rotulo;
export const ladoDoEncargo = (op: OperacaoEncargo): "ENTRADA" | "SAIDA" => (operacaoPadrao(op)!.tipo === "RECEITA" ? "ENTRADA" : "SAIDA");

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
export interface ParteEncargo { operacao: OperacaoEncargo; valor: number }
const partes = (xs: [OperacaoEncargo, number][]): ParteEncargo[] => xs.filter(([, c]) => c > 0).map(([operacao, c]) => ({ operacao, valor: c / 100 }));

/** Os juros são `jurosMulta` menos a parte que é multa (a baixa antiga, sem a multa à parte, vai toda em juros) */
export const encargosDoRecebimento = (r: { jurosMulta?: unknown; multa?: unknown; desconto?: unknown; tarifa?: unknown }): ParteEncargo[] => partes([
  ["JUROS_RECEBIDOS", cent(r.jurosMulta) - cent(r.multa)], ["MULTAS_RECEBIDAS", cent(r.multa)],
  ["DESCONTOS_FINANCEIROS_CONCEDIDOS", cent(r.desconto)], ["TARIFAS", cent(r.tarifa)],
]);
export const encargosDoPagamento = (p: { jurosMulta?: unknown; multa?: unknown; desconto?: unknown }): ParteEncargo[] => partes([
  ["JUROS_PAGOS", cent(p.jurosMulta) - cent(p.multa)], ["MULTAS_PAGAS", cent(p.multa)], ["DESCONTOS_FINANCEIROS_OBTIDOS", cent(p.desconto)],
]);
export const encargosDaRenegociacao = (c: { renegJuros?: unknown; renegMulta?: unknown; renegDesconto?: unknown }): ParteEncargo[] => partes([
  ["JUROS_RECEBIDOS", cent(c.renegJuros)], ["MULTAS_RECEBIDAS", cent(c.renegMulta)], ["DESCONTOS_FINANCEIROS_CONCEDIDOS", cent(c.renegDesconto)],
]);

/**
 * O valor do lançamento da despesa: o total da conta sem o que as baixas somaram (juros e multa) e tiraram (desconto).
 * O pagamento muda o total da conta (lib/financeiro/pagamento-pagar › ajusteDoTotal); aqui a mudança é desfeita.
 */
export const valorDoLancamentoPagar = (c: { valorTotal: unknown; pagamentos: readonly { jurosMulta?: unknown; desconto?: unknown }[] }): number =>
  (cent(c.valorTotal) - c.pagamentos.reduce((s, p) => s + cent(p.jurosMulta) - cent(p.desconto), 0)) / 100;

/* ───────── A categoria de cada encargo ───────── */

const PREFIXO = "encargo:";
/** Sem categoria padrão no plano da empresa, o encargo tem uma linha própria, no grupo em que o plano padrão a põe */
export const categoriaPropriaDoEncargo = (op: OperacaoEncargo) => `${PREFIXO}${op}`;
const GRUPO_PROPRIO = { ENTRADA: `${PREFIXO}receitas`, SAIDA: `${PREFIXO}despesas` } as const;

interface CategoriaDoPlano { id: string; nome: string; tipo?: string | null; grupo?: boolean | null; ativo?: boolean | null }
/**
 * A categoria de cada operação: a configurada em Categorias padrão (ativa ou não: o lançamento antigo continua no
 * lugar); sem ela, a do plano com o nome sugerido, a mesma que a tela de Categorias padrão sugere; sem as duas, a linha
 * própria do encargo.
 */
export function categoriasDosEncargos(configuradas: Readonly<Record<string, string>>, plano: readonly CategoriaDoPlano[]): Record<OperacaoEncargo, string> {
  return Object.fromEntries(OPERACOES_ENCARGO.map((op) => {
    const o = operacaoPadrao(op)!;
    const configurada = plano.find((c) => c.id === configuradas[op] && !c.grupo);
    const sugerida = plano.find((c) => !c.grupo && c.ativo !== false && c.tipo === o.tipo && chaveCategoria(c.nome) === chaveCategoria(o.sugestao ?? o.rotulo));
    return [op, (configurada ?? sugerida)?.id ?? categoriaPropriaDoEncargo(op)];
  })) as Record<OperacaoEncargo, string>;
}

/** As linhas próprias dos encargos para montar a DRE (só aparecem quando há valor) */
export function categoriasDeEncargo(): CategoriaDre[] {
  return [
    { id: GRUPO_PROPRIO.ENTRADA, nome: "Juros, multas e descontos recebidos", grupo: true, codigo: "3.02.99", rotulo: "Juros, multas e descontos recebidos" },
    { id: GRUPO_PROPRIO.SAIDA, nome: "Juros, multas, descontos e tarifas", grupo: true, codigo: "4.10.99", rotulo: "Juros, multas, descontos e tarifas" },
    ...OPERACOES_ENCARGO.map((op) => ({ id: categoriaPropriaDoEncargo(op), nome: rotuloEncargo(op), grupoId: GRUPO_PROPRIO[ladoDoEncargo(op)] })),
  ];
}
