/**
 * O relatório de contas a receber e a pagar do sistema anterior (puro): cada linha é uma PARCELA, com o valor original,
 * o que já foi pago, o que falta e a data do último pagamento. O Frivo lança o que falta:
 *  - nada pago: o valor original, em aberto;
 *  - paga em parte: o saldo, em aberto, e a linha avisa (o que já entrou está no saldo inicial da conta);
 *  - paga inteira: o valor original, com a baixa na data do último pagamento;
 *  - cancelada: fica de fora.
 * Sem a coluna do que falta, vale a situação: a paga sem data é erro, e a paga em parte avisa (não entra calada em aberto).
 * Os cabeçalhos são os que esses relatórios costumam usar. Outro nome se liga na tela.
 */
import type { Celula } from "@/lib/folha/planilha";
import { formatarMoeda } from "@/lib/utils";
import { chaveNome, numero, texto, type ColunaImportacao } from "@/lib/importacao/motor";

export const COLUNAS_PARCELA_ANTERIOR: ColunaImportacao[] = [
  { chave: "valor_em_aberto", titulo: "valor_em_aberto", tipo: "valor", exemplo: "", ajuda: "O que falta da parcela paga em parte",
    apelidos: ["valor_da_parcela_em_aberto_r", "valor_da_parcela_em_aberto", "valor_em_aberto_r", "saldo_em_aberto", "saldo_devedor", "valor_restante", "valor_total_da_parcela_em_aberto_r"] },
  { chave: "ultimo_pagamento", titulo: "ultimo_pagamento", tipo: "data", exemplo: "", ajuda: "Data do último pagamento da parcela", apelidos: ["data_do_ultimo_pagamento", "data_do_ultimo_recebimento"] },
  { chave: "situacao", titulo: "situacao", exemplo: "", ajuda: "Situação da parcela no sistema anterior", apelidos: ["status", "situacao_da_parcela"] },
  { chave: "origem_da_conta", titulo: "origem_da_conta", exemplo: "", ajuda: "De onde a conta veio no sistema anterior (venda, contrato)", apelidos: ["origem", "origem_do_lancamento"] },
];
/** Os cabeçalhos do valor da parcela nesses relatórios */
export const APELIDOS_VALOR_ORIGINAL = ["valor_original_da_parcela_r", "valor_original_da_parcela", "valor_original_r", "valor_original"];

export type ParcelaLida =
  | { cancelada: true }
  | { cancelada?: undefined; valor: Celula; baixa: Celula; avisos: string[]; erros: string[]; /** Paga em parte: o valor inteiro da parcela, em reais */ parcela?: number };

const centavos = (n: number) => Math.round(n * 100);
const PAGA = /^(quitad|pag|recebid|liquidad|baixad|conciliad)[oa]$/;
const EM_PARTE = /parcial|em parte/;
/** O valor e a baixa da linha. `baixa`: a coluna da data do recebimento ou do pagamento, que continua valendo */
export function lerParcela(v: Record<string, Celula>, baixa: Celula, colunaBaixa: string): ParcelaLida {
  if (/^(cancelad[oa]|excluid[oa]|estornad[oa])$/.test(chaveNome(texto(v.situacao) ?? ""))) return { cancelada: true };
  const igual: ParcelaLida = { valor: v.valor, baixa, avisos: [], erros: [] };
  const aberto = numero(v.valor_em_aberto ?? null), valor = numero(v.valor);
  if (aberto === undefined) {
    if (texto(baixa)) return igual;
    const situacao = chaveNome(texto(v.situacao) ?? ""), data = v.ultimo_pagamento ?? null;
    if (PAGA.test(situacao)) return texto(data) ? { ...igual, baixa: data } : { ...igual, erros: [`${colunaBaixa}: a parcela está paga e falta a data do pagamento.`] };
    return EM_PARTE.test(situacao) || texto(data) ? { ...igual, avisos: ["Tem pagamento no sistema anterior, mas falta a coluna do valor em aberto: entra em aberto, pelo valor inteiro."] } : igual;
  }
  if (Number.isNaN(aberto)) return { ...igual, erros: [`valor_em_aberto: “${texto(v.valor_em_aberto)}” não é um número. Escreva como 1250,00.`] };
  if (valor === undefined || Number.isNaN(valor)) return igual;
  const falta = centavos(Math.abs(aberto)), total = centavos(Math.abs(valor));
  if (falta > 0) {
    // A data do último pagamento é a do pedaço que já entrou, não a baixa desta conta
    if (falta >= total) return { ...igual, baixa: null };
    return { valor: ((valor < 0 ? -1 : 1) * falta) / 100, baixa: null, erros: [], parcela: total / 100,
      avisos: [`Paga em parte: entra o saldo de ${formatarMoeda(falta / 100)} dos ${formatarMoeda(total / 100)}.`] };
  }
  const data = texto(baixa) ? baixa : v.ultimo_pagamento ?? null;
  return texto(data) ? { ...igual, baixa: data } : { ...igual, erros: [`${colunaBaixa}: a parcela está paga e falta a data do pagamento.`] };
}
export const PARCELA_CANCELADA = "Cancelada no sistema anterior: não entra.";

/** A mensalidade de contrato sem a coluna contrato: ao ativar o contrato, o Frivo cobraria o mês de novo */
export function avisoDeMensalidade(v: Record<string, Celula>, descricao: string, numerosDoCliente: string[]): string | null {
  if (!numerosDoCliente.length || texto(v.contrato)) return null;
  const deContrato = /contrato|recorren/.test(chaveNome(texto(v.origem_da_conta) ?? "")) || /\b(contrato|mensalidade)\b/.test(chaveNome(descricao));
  return deContrato ? `Parece mensalidade de contrato. Preencha a coluna contrato (${numerosDoCliente.slice(0, 3).join(" ou ")}) para o mês não ser cobrado de novo.` : null;
}
