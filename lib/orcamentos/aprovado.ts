/**
 * O que a aprovação gerou sozinha (OS e cobrança): a regra pura do texto da linha do tempo. O servidor está em
 * aprovado-server.ts.
 */
export type PassoAutomatico =
  | { feito: "criada"; numero: string; id: string }
  | { feito: "existente"; numero: string; id: string }
  | { feito: "nao"; motivo: string };

function passo(nome: string, p: PassoAutomatico): string {
  if (p.feito === "criada") return `${nome} ${p.numero} gerada`;
  if (p.feito === "existente") return `${nome} ${p.numero} já existia`;
  return `${nome} não gerada: ${p.motivo}`;
}

/** "OS OS-1290 gerada · Cobrança FAT-0042 gerada" (ou o motivo de cada uma que não saiu) */
export function resumoAutomatico(r: { os: PassoAutomatico; cobranca: PassoAutomatico }): string {
  return `${passo("OS", r.os)} · ${passo("Cobrança", r.cobranca)}`;
}

/** Configurações › "Quando o orçamento é aprovado" desligadas: a OS e a fatura saem só pelos botões (Opção A) */
export const APROVACAO_MANUAL = { aprovacaoGeraOs: false, aprovacaoGeraCobranca: false } as const;
