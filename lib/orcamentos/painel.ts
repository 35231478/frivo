/**
 * O orçamento aberto por cima da lista (Field, op05 e op06): as regras puras das abas, da rota, do X e da trava do
 * vencido. A tela e o servidor usam as mesmas.
 *
 * "sobre-lista": aberto pela lista (rota interceptada `orcamentos/@camada/(.)[id]`). A lista fica montada por baixo;
 * o X e o Esc voltam no histórico e ela aparece como estava (chips, página e rolagem).
 * "direto": aberto por um link ou recarregado. O X leva à lista de orçamentos.
 * Sem a lista por baixo (o orçamento recém-salvo, vindo do Novo ou do Editar), voltar levaria ao formulário: o X
 * também leva à lista.
 */
import { etapaCiclo, type EtapaCiclo, type OrcamentoCiclo } from "@/lib/orcamentos/ciclo";

export type ModoPainelOrcamento = "sobre-lista" | "direto";
export const ROTA_LISTA_ORCAMENTOS = "/orcamentos";

export function fecharPainelOrcamento(modo: ModoPainelOrcamento, listaPorBaixo = true): "voltar" | "ir-para-lista" {
  return modo === "sobre-lista" && listaPorBaixo ? "voltar" : "ir-para-lista";
}

/** As páginas fixas dentro de /orcamentos que a rota interceptada mostra no lugar, sem painel */
export const PAGINAS_FIXAS_ORCAMENTOS = ["novo"] as const;
export function ehIdDeOrcamento(segmento: string): boolean {
  return segmento !== "" && !(PAGINAS_FIXAS_ORCAMENTOS as readonly string[]).includes(segmento);
}

/** As abas do Field (Geral, Itens, Anexos, Histórico) e, do Frivo, a OS e a Cobrança que nascem da aprovação */
export const ABAS_ORCAMENTO = ["geral", "itens", "anexos", "historico", "os", "cobranca"] as const;
export type AbaOrcamento = (typeof ABAS_ORCAMENTO)[number];
export const ROTULO_ABA: Record<AbaOrcamento, string> = { geral: "Geral", itens: "Itens", anexos: "Anexos", historico: "Histórico", os: "Ordem de serviço", cobranca: "Cobrança" };

export function lerAbaOrcamento(v: string | string[] | undefined | null): AbaOrcamento {
  const s = Array.isArray(v) ? v[0] : v;
  return (ABAS_ORCAMENTO as readonly string[]).includes(s ?? "") ? (s as AbaOrcamento) : "geral";
}

// ───────────────────────── Vencido (expirado) travado ─────────────────────────

export const AVISO_VENCIDO = "Este orçamento venceu. Para editar, use Reabrir.";
export const MOTIVO_REABRA = "Orçamento vencido: use Reabrir para editar.";

/** Passou da validade sem resposta: nada se edita (itens, opções, anexos) até reabrir */
export function travadoPorVencer(o: OrcamentoCiclo, agora: Date = new Date()): boolean {
  return etapaCiclo(o, agora) === "EXPIRADO";
}

// ───────────────────────── Reabrir ─────────────────────────

export type ComoReabrir = { tipo: "rascunho" } | { tipo: "reativar" } | { tipo: "nao"; motivo: string };

/**
 * O Reabrir do topo (Field): devolve o orçamento a Rascunho para editar e enviar de novo.
 * Enviado, visualizado, vencido e recusado voltam pelo PUT `{ status: "RASCUNHO" }`; o cancelado é reativado
 * (PATCH `{ ativo: true }`, volta a Rascunho). Aprovado e convertido não reabrem: já viraram OS, cobrança ou contrato.
 */
export function comoReabrir(etapa: EtapaCiclo): ComoReabrir {
  switch (etapa) {
    case "ENVIADO": case "VISUALIZADO": case "EXPIRADO": case "RECUSADO": return { tipo: "rascunho" };
    case "CANCELADO": return { tipo: "reativar" };
    case "RASCUNHO": return { tipo: "nao", motivo: "Já está em rascunho: use Editar." };
    case "APROVADO": return { tipo: "nao", motivo: "Aprovado não reabre: já gerou a OS e a cobrança." };
    case "CONVERTIDO": return { tipo: "nao", motivo: "Convertido em contrato: não reabre." };
  }
}

// ───────────────────────── Compartilhar ─────────────────────────

/**
 * O Compartilhar do topo só compartilha (varredura 16/12, CO-07): e-mail, WhatsApp e copiar o link. Editar, PDF,
 * Reabrir e a resposta do cliente por fora ficam no topo e em Mais ações. Sem nada para enviar, o botão fica
 * desligado com o motivo. Enviar exige Orçamentos › editar, como a rota de envio.
 */
export function motivoSemCompartilhar(etapa: EtapaCiclo, editaOrcamentos: boolean, venda = false, travaDesconto: string | null = null): string | null {
  if (!editaOrcamentos) return "Sem permissão para enviar orçamentos. Fale com o administrador.";
  // Desconto acima do limite: nada vai ao cliente até aprovarem (lib/orcamentos/aprovacao-desconto)
  if (travaDesconto && etapa === "RASCUNHO") return travaDesconto;
  switch (etapa) {
    case "RASCUNHO": case "ENVIADO": case "VISUALIZADO": case "RECUSADO": return null;
    case "EXPIRADO": return "Orçamento vencido: use Reabrir para enviar de novo.";
    case "CANCELADO": return "Orçamento cancelado: use Reabrir para enviar de novo.";
    // A venda aprovada vai ao cliente como pedido de venda
    case "APROVADO": return venda ? null : "Aprovado: não há mais o que enviar.";
    case "CONVERTIDO": return "Convertido em contrato: não há mais o que enviar.";
  }
}

/** A resposta do cliente registrada pela equipe (Mais ações): aprovou com quem aprova; recusou com quem edita */
export function respostaPorFora(etapa: EtapaCiclo, p: { aprova: boolean; edita: boolean; travaDesconto?: string | null }): { aprovou: boolean; recusou: boolean } {
  const aguardando = etapa === "ENVIADO" || etapa === "VISUALIZADO";
  return { aprovou: p.aprova && !p.travaDesconto && (aguardando || etapa === "RASCUNHO"), recusou: p.edita && aguardando };
}
