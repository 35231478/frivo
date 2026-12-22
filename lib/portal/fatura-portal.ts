/**
 * PC2-11 e PC2-12: a fatura que o cliente aprova no portal.
 *
 * Antes, a aprovação pedia nome, CPF e assinatura sem mostrar o que estava sendo cobrado, e o número aparecia
 * com o prefixo do escritório ("MED-9001"). Agora o cartão mostra as OS e os itens e leva ao documento
 * ("Ver a fatura"). A página pública aberta pelo portal diz Fatura no título, no número e em "Fatura aprovada";
 * o link que o escritório manda por e-mail continua como era.
 */
import { numeroFatura } from "@/lib/faturamento/fatura";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { ORIGEM_PORTAL } from "@/lib/portal/paginas-publicas";

/** Quantos itens o cartão mostra; o resto está no documento ("Ver a fatura") */
export const ITENS_NO_CARTAO = 5;

/** O marcador da página pública aberta pelo portal (mora em paginas-publicas: o mesmo da fatura, do orçamento e do relatório) */
export { ORIGEM_PORTAL, abertaPeloPortal } from "@/lib/portal/paginas-publicas";

/** O link de "Ver a fatura" no portal */
export const linkDaFaturaNoPortal = (token: string) => `/medicao/${token}?origem=${ORIGEM_PORTAL}`;

/**
 * O "Ver a fatura" de quem não aprova: a versão de impressão, sem o quadro "Aprovar fatura" (caçada do portal P-1).
 * Antes, todo acesso abria a página da aprovação e aprovava, mesmo com "Sem permissão para aprovar faturas" no cartão.
 */
export const linkDaFaturaSoLeitura = (token: string) => `/medicao/${token}/imprimir?origem=${ORIGEM_PORTAL}`;

/** O link do cartão: quem aprova vai à página da aprovação; quem só vê os valores, à impressão; sem valores, nenhum */
export function linkDoCartaoDaFatura(token: string, o: { podeAprovar: boolean; verValores: boolean }): string | null {
  if (o.podeAprovar) return linkDaFaturaNoPortal(token);
  return o.verValores ? linkDaFaturaSoLeitura(token) : null;
}


/** O número da fatura no portal, sem o prefixo do escritório: "Fatura 9001" */
export const tituloDaFaturaNoPortal = (numero: string) => `Fatura ${numeroFatura(numero)}`;

export interface ItemDaFatura {
  descricao: string;
  quantidade: unknown;
  valorTotal: unknown;
  ordemServico?: { numero: string } | null;
}

export interface ResumoDaFatura {
  /** As OS cobradas, sem repetir, na ordem dos itens */
  os: string[];
  itens: { descricao: string; quantidade: number; valorTotal: number }[];
  /** Os itens que não couberam no cartão */
  restantes: number;
}

export function resumoDaFatura(itens: readonly ItemDaFatura[]): ResumoDaFatura {
  const os: string[] = [];
  for (const i of itens) {
    const n = i.ordemServico?.numero?.trim();
    if (n && !os.includes(rotuloDaOs(n))) os.push(rotuloDaOs(n));
  }
  return {
    os,
    itens: itens.slice(0, ITENS_NO_CARTAO).map((i) => ({ descricao: i.descricao, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal) })),
    restantes: Math.max(0, itens.length - ITENS_NO_CARTAO),
  };
}
