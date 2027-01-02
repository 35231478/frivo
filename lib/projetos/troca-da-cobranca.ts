/**
 * O orçamento que vira obra já com a cobrança feita (a aprovação fatura sozinha): o que a janela Gerar obra mostra.
 * Intacta (sem boleto, sem nota, sem recebimento): oferece trocar pelo plano de recebimento da obra, com confirmação.
 * Se já andou: diz por quê, e a cobrança fica como está. Nada é cancelado sozinho.
 */
import { reais } from "@/lib/projetos/planilha";

export interface CobrancaDoOrcamento {
  /** A fatura que a troca cancela; null = a cobrança fica (ver `motivo`) */
  medicaoId: string | null;
  numeros: string;
  valor: number;
  parcelas: number;
  /** Por que não dá para trocar; null = intacta */
  motivo: string | null;
}

export const fraseDaCobranca = (c: CobrancaDoOrcamento) =>
  `Orçamento já cobrado: ${c.numeros}, ${reais(c.valor)}${c.parcelas > 1 ? ` em ${c.parcelas} parcelas` : ""}.`;
export const fraseMantida = (motivo: string) => `${motivo} A cobrança continua como está.`;
export const ROTULO_TROCA = "Trocar pelo plano de recebimento da obra";
export const AJUDA_TROCA = "A fatura é cancelada e as parcelas passam para a aba Financeiro da obra, com as mesmas datas e valores.";
export const confirmacaoDaTroca = (c: CobrancaDoOrcamento) => ({
  titulo: "Trocar a cobrança",
  mensagem: `A ${c.numeros.replace(/^Fatura/, "fatura")} (${reais(c.valor)}) será cancelada. A cobrança passa para o plano da obra, com as mesmas datas e valores.`,
  confirmarTexto: "Trocar e criar obra",
});
