/**
 * O que as abas OS e Cobrança do orçamento dizem quando estão vazias (regra pura). A OS e a conta a receber nascem na
 * aprovação só com a chave da empresa ligada (Configurações › Orçamentos); depois de aprovado, quem cria é o Faturar.
 */
type Orcamento = { tipo: string; status: string };
const ENCERRADOS = ["CANCELADO", "REPROVADO"];

export function textoSemCobranca(o: Orcamento, ctx: { geraCobranca: boolean; financeiro: boolean; podeFaturar: boolean }): string {
  if (o.tipo === "PROPOSTA_CONTRATO" || o.status === "CONVERTIDA") return "Nenhuma cobrança aqui. A cobrança sai pelo contrato.";
  if (ENCERRADOS.includes(o.status) || !ctx.financeiro) return "Este orçamento não tem cobrança.";
  if (o.status === "APROVADO") {
    return ctx.podeFaturar ? "Nenhuma cobrança ainda. Fature o orçamento para criar a conta a receber."
      : "Nenhuma cobrança ainda. A conta a receber é criada quando o orçamento é faturado.";
  }
  return ctx.geraCobranca ? "Nenhuma cobrança ainda. A conta a receber nasce sozinha na aprovação."
    : "Nenhuma cobrança ainda. Depois da aprovação, fature o orçamento para criar a conta a receber.";
}

export function textoSemOs(o: Orcamento, ctx: { geraOs: boolean }): string {
  if (o.tipo === "PROPOSTA_CONTRATO" || o.status === "CONVERTIDA") return "Nenhuma OS aqui. As OS saem do contrato.";
  if (ENCERRADOS.includes(o.status)) return "Este orçamento não tem OS.";
  return ctx.geraOs ? "Nenhuma OS ainda. Ela nasce sozinha quando o orçamento é aprovado." : "Nenhuma OS ainda. Depois da aprovação, use Gerar OS.";
}
