/**
 * O que as abas OS e Cobrança do orçamento dizem quando estão vazias (regra pura). A OS e a conta a receber nascem na
 * aprovação só com a chave da empresa ligada (Configurações › Orçamentos); depois de aprovado, quem cria é o Faturar.
 */
type Orcamento = { tipo: string; status: string };
export interface AbaVazia { frase: string; texto?: string }
/** Quem não vê o Financeiro: não se afirma que não há cobrança, porque pode haver */
export const COBRANCA_DO_FINANCEIRO: AbaVazia = { frase: "Cobrança visível só no Financeiro.", texto: "O perfil deste usuário não mostra contas a receber nem faturas." };
const ENCERRADOS = ["CANCELADO", "REPROVADO"];

export function semCobranca(o: Orcamento, ctx: { geraCobranca: boolean; financeiro: boolean; podeFaturar: boolean; veFinanceiro?: boolean }): AbaVazia {
  const frase = "Nenhuma cobrança gerada.";
  if (o.tipo === "PROPOSTA_CONTRATO" || o.status === "CONVERTIDA") return { frase, texto: "A cobrança sai pelo contrato." };
  if (ENCERRADOS.includes(o.status) || !ctx.financeiro) return { frase };
  if (o.status === "APROVADO") {
    if (ctx.veFinanceiro === false && !ctx.podeFaturar) return COBRANCA_DO_FINANCEIRO;
    return { frase, texto: ctx.podeFaturar ? "Fature o orçamento para criar a conta a receber." : "A conta a receber é criada quando o orçamento é faturado." };
  }
  return { frase, texto: ctx.geraCobranca ? "A conta a receber é criada na aprovação do orçamento." : "Depois da aprovação, fature o orçamento para criar a conta a receber." };
}

export function semOs(o: Orcamento, ctx: { geraOs: boolean }): AbaVazia {
  const frase = "Nenhuma OS gerada.";
  if (o.tipo === "PROPOSTA_CONTRATO" || o.status === "CONVERTIDA") return { frase, texto: "As OS saem do contrato." };
  if (ENCERRADOS.includes(o.status)) return { frase };
  return { frase, texto: ctx.geraOs ? "A OS é criada na aprovação do orçamento." : "Depois da aprovação, use Gerar OS." };
}
