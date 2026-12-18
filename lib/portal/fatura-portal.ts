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

/** Quantos itens o cartão mostra; o resto está no documento ("Ver a fatura") */
export const ITENS_NO_CARTAO = 5;

/** O parâmetro que marca a página pública da fatura aberta pelo portal */
export const ORIGEM_PORTAL = "portal";

/** O link de "Ver a fatura" no portal */
export const linkDaFaturaNoPortal = (token: string) => `/medicao/${token}?origem=${ORIGEM_PORTAL}`;

/** A página pública foi aberta pelo portal? (`?origem=portal`) */
export function abertaPeloPortal(sp: Record<string, string | string[] | undefined> | undefined): boolean {
  const v = sp?.origem;
  return (Array.isArray(v) ? v[0] : v) === ORIGEM_PORTAL;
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
