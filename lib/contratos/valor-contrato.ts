/**
 * D2 (decisão do Edione, 21/12: "igual ao Conta Azul") — mudar o valor do contrato no meio da vigência. Regras puras.
 *
 * No CA, ao editar o contrato com vendas previstas, a pergunta é: editar "apenas a venda prevista para dd/mm/aaaa" ou
 * "todas as próximas vendas do contrato". As vendas já geradas (recebidas, com nota) não mudam. No Frivo a "venda
 * prevista" é a cobrança prevista do Contas a Receber (PREVISTO, sem medição, sem boleto emitido):
 *  - PROXIMA: só a próxima parcela prevista leva o valor novo; o contrato (itens e valor) e as demais seguem como estão;
 *  - TODAS: o contrato passa a ter o valor novo e as parcelas previstas da competência atual em diante acompanham
 *    (o que a edição sempre fez).
 * Nos dois casos fica uma linha no Histórico do contrato com o antes e o depois.
 */
import { formatarData, formatarMoeda } from "@/lib/utils";
import { PREFIXO_EVENTO_CONTRATO, rotuloReferencia, passoCobranca, type Repeticao } from "@/lib/financeiro/contrato-previsao";
import { ehRecusaDeRenovacao } from "@/lib/contratos/renovacao";

export const APLICAR_VALOR = ["PROXIMA", "TODAS"] as const;
export type AplicarValor = (typeof APLICAR_VALOR)[number];

/** A próxima parcela prevista do contrato (a que o "apenas esta" mudaria), como a tela e o servidor a descrevem */
export type ProximaParcela = {
  id: string;
  refAno: number;
  refMes: number;
  /** "aaaa-mm-dd" */
  vencimento: string | null;
  valor: number;
  numero: number | null;
  total: number | null;
};

const centavos = (v: number | null | undefined) => Math.round(Number(v ?? 0) * 100);
export const valorMudou = (antes: number | null | undefined, depois: number | null | undefined) => centavos(antes) !== centavos(depois);

/** "2/24" (ou "2" no contrato sem fim) */
export const numeroDaParcela = (p: Pick<ProximaParcela, "numero" | "total">) => (p.numero == null ? null : p.total ? `${p.numero}/${p.total}` : String(p.numero));

/** "parcela 2/24, Ref. 01/2027" */
export function descricaoDaParcela(p: Pick<ProximaParcela, "numero" | "total" | "refAno" | "refMes">, repeticao?: Repeticao | string | null, referencia?: string | null): string {
  const n = numeroDaParcela(p);
  const ref = `Ref. ${rotuloReferencia(p.refAno, p.refMes, passoCobranca(repeticao), referencia)}`;
  return n ? `parcela ${n}, ${ref}` : `parcela ${ref}`;
}

/**
 * A tela pergunta quando: o contrato está Ativo, o valor da cobrança mudou e há uma parcela prevista para mudar.
 * Sem parcela prevista (todas já geradas ou fora da vigência), o valor novo vale para o contrato, sem pergunta.
 */
export function perguntarComoAplicar(o: { status: string | null | undefined; valorAntes: number | null | undefined; valorDepois: number | null | undefined; proxima: ProximaParcela | null | undefined }): boolean {
  return o.status === "ATIVO" && !!o.proxima && valorMudou(o.valorAntes, o.valorDepois);
}

/** Prefixo das linhas de valor no Histórico (a tela usa para dar o título "Valor alterado") */
export const PREFIXO_HISTORICO_VALOR = "Valor";

/**
 * O motivo gravado no Histórico do contrato (o antes e o depois):
 *  - TODAS: "Valor: R$ 4.100,00 → R$ 4.500,00, em todas as próximas parcelas (a partir da parcela 2/24, Ref. 01/2027)."
 *  - PROXIMA: "Valor só da parcela 2/24, Ref. 01/2027 (vence 10/01/2027): R$ 4.100,00 → R$ 4.500,00. O contrato e as
 *    demais parcelas seguem com R$ 4.100,00."
 *  - sem parcela prevista: "Valor: R$ 4.100,00 → R$ 4.500,00."
 */
export function motivoDoValor(o: {
  antes: number; depois: number; aplicar: AplicarValor | null; proxima: ProximaParcela | null;
  repeticao?: Repeticao | string | null; referencia?: string | null;
}): string {
  const de = `${formatarMoeda(o.antes)} → ${formatarMoeda(o.depois)}`;
  if (!o.proxima) return `${PREFIXO_HISTORICO_VALOR}: ${de}.`;
  const parcela = descricaoDaParcela(o.proxima, o.repeticao, o.referencia);
  if (o.aplicar === "PROXIMA") {
    const vence = o.proxima.vencimento ? ` (vence ${formatarData(o.proxima.vencimento)})` : "";
    return `${PREFIXO_HISTORICO_VALOR} só da ${parcela}${vence}: ${de}. O contrato e as demais parcelas seguem com ${formatarMoeda(o.antes)}.`;
  }
  return `${PREFIXO_HISTORICO_VALOR}: ${de}, em todas as próximas parcelas (a partir da ${parcela}).`;
}

const SO_ESTA_PARCELA = "valor só desta parcela: ";
/** O evento na linha do tempo da conta a receber quando só ela muda */
export const detalheSoEstaParcela = (numero: string, antes: number, depois: number) =>
  `${PREFIXO_EVENTO_CONTRATO}contrato ${numero}, ${SO_ESTA_PARCELA}${formatarMoeda(antes)} → ${formatarMoeda(depois)}.`;

/**
 * FX-11: o valor próprio da parcela, pela linha do tempo dela (os detalhes dos eventos "Editada", do mais novo para o mais
 * antigo). Vale até o contrato mudar o valor de todas as próximas. null = a parcela segue o valor do contrato.
 */
export function valorProprioDaParcela(detalhes: readonly (string | null | undefined)[]): number | null {
  for (const d of detalhes) {
    if (!d?.startsWith(PREFIXO_EVENTO_CONTRATO)) continue;
    const i = d.indexOf(SO_ESTA_PARCELA);
    if (i >= 0) {
      const depois = /→\s*R\$\s*([\d.]+,\d{2})/.exec(d.slice(i))?.[1];
      return depois ? Number(depois.replace(/\./g, "").replace(",", ".")) : null;
    }
    if (/ valor R\$/.test(d)) return null;
  }
  return null;
}

/**
 * O título da linha do Histórico quando o status não mudou: a troca de vendedor (COM-1.2), a renovação de um contrato
 * Ativo e a mudança de valor (D2) moram ali com o status igual antes e depois. Antes, toda linha assim aparecia como
 * "Vendedor trocado" (a renovação também).
 */
export function tituloDoHistoricoSemTroca(motivo: string | null | undefined): string {
  const m = motivo?.trim() ?? "";
  if (ehRecusaDeRenovacao(m)) return "Cliente recusou a renovação";
  if (m.startsWith("Renovação")) return "Contrato renovado";
  if (m.startsWith(`${PREFIXO_HISTORICO_VALOR}:`) || m.startsWith(`${PREFIXO_HISTORICO_VALOR} só`)) return "Valor alterado";
  if (m.startsWith("Desconto por meses")) return "Desconto por meses";
  if (m.startsWith("Vendedor")) return "Vendedor trocado";
  return "Contrato alterado";
}
