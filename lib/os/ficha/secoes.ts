/**
 * FICHA DA OS — o cartão "Prazos e etapas" fechado e o cartão Valores. Regra pura (sem React).
 *
 * OS aberta no jeito do Field (parte 1): as seções recolhidas viraram abas (lib/os/abas). Só "Prazos e etapas"
 * continua recolhida, na Geral, embaixo da ficha: fechada, diz o prazo da OS numa linha e acende quando o prazo
 * vencido ou a etapa atrasada estão no que falta. O cartão Valores junta orçado, executado, faturado (ou medido) e
 * o pagamento; cada linha leva à aba onde o número se resolve. Quem não vê o financeiro não vê o cartão.
 */
import { ROTULO_PAGAMENTO, type Pendencia, type SituacaoPagamento } from "@/lib/os/central";
import { textoPrazo } from "@/lib/os/prazos";
import { formatarMoeda } from "@/lib/utils";
import { destinoDaPendencia, destinoDoLink, type AbaOs } from "@/lib/os/abas";

export interface ResumoDaSecao {
  texto: string;
  /** Uma pendência da central aponta para esta seção */
  alerta: boolean;
}

/** "Prazos e etapas" fechada: o prazo da OS numa linha; acende com o prazo vencido ou a etapa atrasada */
export function resumoDosPrazos(prazoOs: Parameters<typeof textoPrazo>[0], falta: Pick<Pendencia, "chave" | "aba">[]): ResumoDaSecao {
  const alerta = falta.some((p) => {
    const d = destinoDaPendencia(p);
    return d.tipo === "aba" && destinoDoLink(d.aba).foco === "prazos";
  });
  return { texto: prazoOs.situacao === "SEM_PRAZO" ? "Sem prazo" : `Prazo da OS: ${textoPrazo(prazoOs).toLowerCase()}`, alerta };
}

export interface EntradaValores {
  contrato: boolean;
  orcado: number;
  medido: number;
  pagamento: SituacaoPagamento;
  /** OS avulsa: total executado (itens marcados e adicionais "Cobrar") e o já faturado; null na de contrato */
  faturamento: { total: number; faturado: number } | null;
}

export interface LinhaDeValor {
  chave: "orcado" | "executado" | "faturado" | "medido" | "pagamento";
  rotulo: string;
  texto: string;
  /** A aba onde o número se resolve */
  aba: AbaOs;
}

/** As linhas do cartão Valores, na ordem em que a OS anda: orçado, executado, faturado (ou medido), pagamento */
export function linhasDosValores(e: EntradaValores): LinhaDeValor[] {
  const linhas: LinhaDeValor[] = [{ chave: "orcado", rotulo: "Orçado", texto: formatarMoeda(e.orcado), aba: "produtos" }];
  if (e.faturamento) {
    linhas.push({ chave: "executado", rotulo: "Executado", texto: formatarMoeda(e.faturamento.total), aba: "produtos" });
    linhas.push({ chave: "faturado", rotulo: "Faturado", texto: formatarMoeda(e.faturamento.faturado), aba: "cobranca" });
  } else {
    linhas.push({ chave: "medido", rotulo: e.contrato ? "Medido" : "Faturado", texto: formatarMoeda(e.medido), aba: "cobranca" });
  }
  linhas.push({ chave: "pagamento", rotulo: "Pagamento", texto: ROTULO_PAGAMENTO[e.pagamento], aba: "cobranca" });
  return linhas;
}
