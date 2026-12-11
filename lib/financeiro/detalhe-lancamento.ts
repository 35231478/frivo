/**
 * "Detalhe do lançamento" (docs/financeiro/detalhe-do-lancamento.md, PR A): as regras puras do painel que abre por
 * cima da lista de Contas a receber (e, no PR C, de Contas a pagar). Um componente só para os dois lados: os rótulos
 * mudam pelo `tipo` (receita/despesa), o desenho não.
 *
 * Aqui ficam: os rótulos de cada lado, o título ("Detalhes da receita" / "Detalhes da parcela 2/3"), o "Tipo de
 * receita" (o Frivo não tem "Venda": vale a origem da conta), o endereço com `?conta=` (abre e fecha sem ir ao
 * servidor), o quadro "Valor em aberto × Valor recebido" e o texto da dica do "Resumo do lançamento" na lista.
 */
import { origemDaConta, type OrigemConta } from "@/lib/financeiro/conta-receber-gestao";
import { rotuloNoConjunto } from "@/lib/financeiro/parcelas";

export type TipoLancamento = "receita" | "despesa";

export interface RotulosLancamento {
  /** "Detalhes da receita" */
  titulo: string;
  /** "Cliente" / "Fornecedor" */
  pessoa: string;
  /** "Tipo de receita" / "Tipo de despesa" */
  tipo: string;
  /** "recebimento" / "pagamento" (minúsculo, no meio da frase) */
  movimento: string;
  /** "Informações detalhadas do recebimento" */
  secaoMovimento: string;
  /** "Valor recebido (R$)" / "Valor pago (R$)" no quadro de valores */
  valorMovido: string;
  /** "Informar recebimento" / "Informar pagamento" (a ação principal da conta em aberto) */
  informar: string;
  /** "Desconto/Tarifas R$" (receita) ou "Desconto R$" (despesa: o Conta Azul não tem tarifa no pagar) */
  colunaDesconto: string;
}

export const ROTULOS_LANCAMENTO: Record<TipoLancamento, RotulosLancamento> = {
  receita: {
    titulo: "Detalhes da receita", pessoa: "Cliente", tipo: "Tipo de receita", movimento: "recebimento",
    secaoMovimento: "Informações detalhadas do recebimento", valorMovido: "Valor recebido (R$)", informar: "Informar recebimento",
    colunaDesconto: "Desconto/Tarifas R$",
  },
  despesa: {
    titulo: "Detalhes da despesa", pessoa: "Fornecedor", tipo: "Tipo de despesa", movimento: "pagamento",
    secaoMovimento: "Informações detalhadas do pagamento", valorMovido: "Valor pago (R$)", informar: "Informar pagamento",
    colunaDesconto: "Desconto R$",
  },
};

/** "Detalhes da receita" ou, na parcela, "Detalhes da parcela 2/3" (como no Conta Azul) */
export function tituloDoDetalhe(tipo: TipoLancamento, c: { parcelaNumero?: number | null; parcelaTotal?: number | null }): string {
  const n = rotuloNoConjunto(c.parcelaNumero, c.parcelaTotal);
  return n ? `Detalhes da parcela ${n}` : ROTULOS_LANCAMENTO[tipo].titulo;
}

/**
 * "Tipo de receita". O Conta Azul mostra "Venda" (a receita nasceu de uma venda). O Frivo não tem venda: a conta nasce
 * de uma origem do operacional, e é ela que diz o tipo. Ordem: a fatura avulsa de uma OS é "Ordem de serviço"; a
 * fatura avulsa sem OS é "Fatura"; depois medição, orçamento, contrato e obra; a conta nova de uma renegociação é
 * "Renegociação"; a manual é "Lançamento manual".
 */
export function tipoDeReceita(d: {
  /** A origem já calculada (o GET do detalhe manda); sem ela, sai dos vínculos */
  origem?: OrigemConta | null;
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null; projetoId?: string | null;
  medicao?: { avulsa?: boolean | null } | null; ordens?: readonly unknown[]; renegociacao?: unknown;
}): string {
  const origem: OrigemConta = d.origem ?? origemDaConta(d);
  if (origem === "MEDICAO" && d.medicao?.avulsa) return (d.ordens?.length ?? 0) > 0 ? "Ordem de serviço" : "Fatura";
  if (origem === "MEDICAO") return "Medição";
  if (origem === "ORCAMENTO") return "Orçamento";
  if (origem === "CONTRATO") return "Contrato";
  if (origem === "OBRA") return "Obra";
  if (d.renegociacao) return "Renegociação";
  return "Lançamento manual";
}

/* ───────── O endereço: ?conta=ID ───────── */

/** O parâmetro da URL que diz qual conta está aberta no painel */
export const PARAM_DETALHE = "conta";
/** Marca no history.state da entrada que o painel empilhou (fechar = voltar uma entrada) */
export const MARCA_DETALHE = "frivoDetalhe";

/**
 * O mesmo endereço com a conta aberta (`id`) ou sem ela (`null`). Tudo o mais fica igual: período, filtros, busca,
 * ordem e a página (`pagina` NÃO cai, ao contrário do `navegar` da lista). Devolve caminho + query (+ hash).
 */
export function enderecoComDetalhe(href: string, id: string | null, param = PARAM_DETALHE): string {
  const u = new URL(href, "http://x");
  if (id) u.searchParams.set(param, id); else u.searchParams.delete(param);
  const qs = u.searchParams.toString();
  return `${u.pathname}${qs ? `?${qs}` : ""}${u.hash}`;
}

/** A conta aberta segundo o endereço (null = nenhuma) */
export function detalheDoEndereco(search: string, param = PARAM_DETALHE): string | null {
  return new URLSearchParams(search).get(param) || null;
}

/* ───────── O quadro "Valor em aberto × Valor recebido" ───────── */

export interface LinhasDoQuadro { parcelas: number; descontos: number; juros: number; multas: number; tarifas: number; total: number }

const cent = (v: number) => Math.round(v * 100);
const reais = (c: number) => c / 100;

/**
 * O quadro que abre e fecha embaixo da tabela (como no Conta Azul): o que falta e o que entrou, por Parcelas,
 * Descontos, Juros, Multas e Tarifas.
 *  - Em aberto: o saldo da conta (o Frivo não calcula juros e multa antes do recebimento) — o resto, 0,00.
 *  - Recebido: Parcelas = o que abateu a conta; Juros = `jurosMulta − multa` (o Frivo grava os dois juntos em
 *    `jurosMulta`; desde o PR B a multa fica também à parte); Multas, Descontos e Tarifas = os do recebimento.
 *    O total é o dinheiro que entrou (parcelas + juros + multas − descontos − tarifas). Estornado não conta.
 */
export function quadroDeValores(d: {
  saldo?: number | null;
  recebimentos?: readonly { valor: number; jurosMulta?: number | null; multa?: number | null; desconto?: number | null; tarifa?: number | null; estornadoEm?: string | Date | null }[];
  /** Recebida antes do histórico de recebimentos: o valor da conta entrou inteiro, sem detalhe */
  baixaAntiga?: boolean; valor?: number;
}): { aberto: LinhasDoQuadro; recebido: LinhasDoQuadro } {
  const validos = (d.recebimentos ?? []).filter((r) => !r.estornadoEm);
  const soma = (f: (r: (typeof validos)[number]) => number) => validos.reduce((s, r) => s + cent(f(r)), 0);
  let parcelas = soma((r) => Number(r.valor));
  const multas = soma((r) => Number(r.multa ?? 0));
  const juros = soma((r) => Number(r.jurosMulta ?? 0)) - multas;
  const descontos = soma((r) => Number(r.desconto ?? 0));
  const tarifas = soma((r) => Number(r.tarifa ?? 0));
  if (d.baixaAntiga && validos.length === 0) parcelas = cent(Number(d.valor ?? 0));
  const aberto = cent(Number(d.saldo ?? 0));
  return {
    aberto: { parcelas: reais(aberto), descontos: 0, juros: 0, multas: 0, tarifas: 0, total: reais(aberto) },
    recebido: {
      parcelas: reais(parcelas), descontos: reais(descontos), juros: reais(juros), multas: reais(multas), tarifas: reais(tarifas),
      total: reais(parcelas + juros + multas - descontos - tarifas),
    },
  };
}

/* ───────── Informar recebimento / pagamento (PR B) ───────── */

export interface Encargos { juros: number; multa: number; desconto: number; tarifa: number }

/** "Total Recebido" do Conta Azul: valor + juros + multa − desconto − tarifa (centavos exatos) */
export function totalDoRecebimento(valor: number, e: Encargos): number {
  return reais(cent(valor) + cent(e.juros) + cent(e.multa) - cent(e.desconto) - cent(e.tarifa));
}

/**
 * Por que os encargos não fecham (null = fecham): nenhum negativo; desconto e tarifa não passam do que entraria
 * (o total não fica negativo). A mesma regra na tela e no servidor.
 */
export function motivoEncargosRecebimento(valor: number, e: Encargos): string | null {
  if ([e.juros, e.multa, e.desconto, e.tarifa].some((v) => !Number.isFinite(v) || v < 0)) return "Juros, multa, desconto e tarifa não podem ser negativos.";
  if (totalDoRecebimento(valor, e) < 0) return "Desconto e tarifa passam do valor recebido com juros e multa.";
  return null;
}

/* ───────── Os níveis empilhados: ?conta=ID&painel=receber|editar ───────── */

/** O parâmetro do nível de cima (o painel aberto por cima do detalhe) */
export const PARAM_PAINEL = "painel";
/** Os painéis que empilham por cima do detalhe (como no Conta Azul: r09–r12): Informar recebimento e Editar lançamento */
export const PAINEIS = ["receber", "editar"] as const;
export type PainelEmpilhado = (typeof PAINEIS)[number];
export const ehPainel = (v: string | null | undefined): v is PainelEmpilhado => !!v && (PAINEIS as readonly string[]).includes(v);

/** O mesmo endereço com o painel de cima (`null` tira). Tudo o mais fica igual */
export function enderecoComPainel(href: string, painel: PainelEmpilhado | null): string {
  return enderecoComDetalhe(href, painel, PARAM_PAINEL);
}

/* ───────── A dica do "Resumo do lançamento" (lista) ───────── */

/**
 * As linhas da dica ao passar o mouse no resumo da linha (como no Conta Azul: "Venda N", "Categoria: …",
 * "Cliente: …"). No Frivo o documento é a origem (OS, contrato, medição…) quando há, senão o número da conta.
 */
export function linhasDaDicaDoResumo(c: { numero: string; origem?: string | null; categoria?: string | null; pessoa: string }, tipo: TipoLancamento = "receita"): string[] {
  return [
    c.origem ? `${c.origem} · ${c.numero}` : c.numero,
    `Categoria: ${c.categoria || "Sem categoria"}`,
    `${ROTULOS_LANCAMENTO[tipo].pessoa}: ${c.pessoa}`,
  ];
}
