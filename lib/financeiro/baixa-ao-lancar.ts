import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { motivoSemConta, type LadoFinanceiro } from "@/lib/financeiro/conta-obrigatoria";

/**
 * A chave "Pago" (Nova despesa) e "Recebido" (Nova receita), como no Conta Azul: a conta à vista nasce com a baixa do
 * valor inteiro, na mesma gravação. Só à vista e sem repetir. As regras são as da baixa: sem data futura e com a conta
 * bancária (lib/financeiro/baixa-futura e conta-obrigatoria). Puro: a tela e as rotas usam as mesmas mensagens.
 */
export const ROTULO_BAIXA: Record<LadoFinanceiro, { chave: string; data: string; aviso: string }> = {
  pagar: { chave: "Pago", data: "Data do pagamento", aviso: "Despesa criada e paga." },
  receber: { chave: "Recebido", data: "Data do recebimento", aviso: "Receita criada e recebida." },
};

/** O dia que a tela sugere: o do vencimento, ou hoje quando ele ainda não chegou */
export const diaDaBaixa = (vencimento: string | null | undefined, hoje: string) => (vencimento && vencimento < hoje ? vencimento : hoje);

/** Por que a conta não pode nascer com a baixa, no campo certo; null = pode */
export function motivoBaixaAoLancar(lado: LadoFinanceiro, p: {
  dia: string | null | undefined; contaBancariaId: string | null | undefined; parcelado: boolean; repetindo: boolean;
}, hoje?: string): { campo: "baixaEm" | "contaBancariaId"; erro: string } | null {
  const r = ROTULO_BAIXA[lado];
  if (p.parcelado || p.repetindo) return { campo: "baixaEm", erro: `“${r.chave}” vale só para o lançamento à vista, sem repetir.` };
  if (!p.dia) return { campo: "baixaEm", erro: `Informe a ${r.data.toLowerCase()}.` };
  if (baixaFutura(p.dia, hoje)) return { campo: "baixaEm", erro: msgBaixaFutura(r.data) };
  const semConta = motivoSemConta(lado, p.contaBancariaId);
  return semConta ? { campo: "contaBancariaId", erro: semConta } : null;
}
