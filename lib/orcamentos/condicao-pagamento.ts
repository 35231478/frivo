/**
 * Tipo de venda e condição de pagamento do orçamento, como na venda do Conta Azul: o TIPO diz se a venda é
 * avulsa ou recorrente; a CONDIÇÃO diz em quantas parcelas a cobrança sai; a FORMA diz o meio (boleto, PIX…).
 * Antes o tipo levava as parcelas junto ("Venda avulsa · 3 parcelas mensais") e o documento do cliente
 * mostrava só a forma ("Boleto à vista") mesmo com a venda em 3 parcelas.
 */
import { LABELS_FORMA_PAGAMENTO, LABELS_TIPO_ORCAMENTO } from "@/lib/utils";
import { FORMAS_PAGAMENTO, OPCAO_OUTRO, formaRecebimentoDoOrcamento, lerFormaPagamento } from "@/lib/orcamentos/forma-pagamento";
import { MAX_PARCELAS } from "@/lib/financeiro/parcelas";
import { entradaDoPlano, textoDaEntrada } from "@/lib/orcamentos/entrada";
import { lerPlano } from "@/lib/orcamentos/venda";

/** Parcelas válidas da venda avulsa: 1 (à vista) a MAX_PARCELAS; vazio, zero ou lixo = à vista */
export function parcelasDaVenda(parcelas: unknown): number {
  const n = Math.trunc(Number(parcelas));
  return Number.isFinite(n) && n > 1 ? Math.min(n, MAX_PARCELAS) : 1;
}

/**
 * "Orçamento", "Venda avulsa" ou "Venda recorrente (proposta de contrato)", as três opções do formulário: sem as
 * parcelas, que são da condição. Sem a data da venda, o registro comum é orçamento.
 */
export function rotuloTipoDeVenda(tipo: string, venda: boolean): string {
  if (tipo === "PROPOSTA_CONTRATO") return `Venda recorrente (${(LABELS_TIPO_ORCAMENTO.PROPOSTA_CONTRATO ?? "proposta de contrato").toLowerCase()})`;
  return venda ? "Venda avulsa" : "Orçamento";
}

/** "Entrada de R$ 300,00 + 3 parcelas", quando o plano do orçamento tem entrada */
const condicaoComEntrada = (parcelasPlano: unknown): string | null => {
  const plano = lerPlano(parcelasPlano);
  return plano && entradaDoPlano(plano) ? textoDaEntrada(plano) : null;
};

/** "À vista", "3 parcelas mensais" ou a entrada e as parcelas do saldo (venda recorrente: "Conforme contrato") */
export function rotuloCondicaoPagamento(tipo: string, parcelas: unknown, parcelasPlano?: unknown): string {
  if (tipo === "PROPOSTA_CONTRATO") return "Conforme contrato";
  const entrada = condicaoComEntrada(parcelasPlano);
  if (entrada) return entrada;
  const n = parcelasDaVenda(parcelas);
  return n > 1 ? `${n} parcelas mensais` : "À vista";
}

/** O meio de pagamento da opção escolhida, sem "à vista" nem "parcelado" (que a condição já diz) */
const MEIO_DA_OPCAO: Record<string, string> = {
  PIX: "PIX", BOLETO_A_VISTA: "Boleto", PARCELADO_BOLETO: "Boleto", TRANSFERENCIA: "Transferência / TED",
  CARTAO_CREDITO: "Cartão de crédito", CARTAO_PARCELADO: "Cartão de crédito",
};

/** O texto livre que já combina um pagamento ("40% na aprovação e 60% em 30 dias", "PIX na entrega") */
const DIZ_CONDICAO = /%|\bmetade\b|\bvista\b|\bna (aprova|entrega|conclus|assinatura)/i;

/**
 * Com entrada, a condição é a do plano: da forma só vale o meio (PIX, boleto…). O texto livre que já combina outra
 * condição fica de fora, e dele sobra o meio, quando é um só.
 */
export function meioComEntrada(formaPagamento: string | null | undefined): string | null {
  const e = lerFormaPagamento(formaPagamento);
  if (e.opcao !== OPCAO_OUTRO) return MEIO_DA_OPCAO[e.opcao] ?? null;
  if (!DIZ_PRAZO.test(e.outro) && !DIZ_CONDICAO.test(e.outro)) return e.outro;
  const meio = formaRecebimentoDoOrcamento(e.outro);
  return meio && LABELS_FORMA_PAGAMENTO[meio];
}

/**
 * A linha "Forma de pagamento" do documento do cliente. À vista: o texto escolhido, como sempre. Parcelada: as
 * parcelas mandam ("Boleto em 3 parcelas mensais"); uma forma que não diz o meio ("À vista", "30/60/90 dias",
 * texto livre) não contradiz as parcelas: "À vista" some e as outras ficam ao lado ("30/60/90 dias · 3 parcelas mensais").
 * Com entrada, a condição é a do plano, e a opção "Entrada + saldo na entrega" some: as datas do plano valem.
 */
export function formaPagamentoDoDocumento(formaPagamento: string | null | undefined, parcelas: unknown, parcelasPlano?: unknown): string | null {
  const texto = (formaPagamento ?? "").trim();
  const entrada = condicaoComEntrada(parcelasPlano);
  if (entrada) {
    const meio = meioComEntrada(texto);
    return meio ? `${meio} · ${entrada}` : entrada;
  }
  const n = parcelasDaVenda(parcelas);
  if (n <= 1) return texto || null;
  const condicao = `${n} parcelas mensais`;
  const e = lerFormaPagamento(texto);
  if (!e.opcao || e.opcao === "A_VISTA") return condicao[0].toUpperCase() + condicao.slice(1);
  const meio = e.opcao !== OPCAO_OUTRO ? MEIO_DA_OPCAO[e.opcao] : undefined;
  if (meio) return `${meio} em ${condicao}`;
  const rotulo = e.opcao === OPCAO_OUTRO ? e.outro : FORMAS_PAGAMENTO.find((o) => o.valor === e.opcao)?.rotulo ?? texto;
  return `${rotulo} · ${condicao}`;
}

/** A forma que já diz um prazo: "Faturado 30 dias", "30/60/90 dias", "Entrada + saldo", parcelado, texto livre com dias */
const DIZ_PRAZO = /\d\s*dias?\b|\d\s*\/\s*\d|\bentrada\b|\bsaldo\b|parcelad|\bcontrato\b|\b\d{1,2}\s*x\b/i;

/** Uma cobrança só e nenhuma palavra de prazo na forma: a venda é à vista e vence no dia dela */
export const vendaAVista = (formaPagamento: string | null | undefined, parcelas: unknown): boolean =>
  parcelasDaVenda(parcelas) === 1 && !DIZ_PRAZO.test(formaPagamento ?? "");
