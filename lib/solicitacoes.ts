/**
 * Solicitações de OS feitas pelos clientes.
 *
 * Não há tabela própria: o Portal do Cliente (POST /api/portal/chamados) e a página
 * pública do QR Code (POST /api/qr/[token]/chamado) gravam a solicitação direto em
 * `ordens_servico`, com origem PORTAL_CLIENTE e status AGUARDANDO_ATENDIMENTO.
 * Atendimento WhatsApp (PR 4): "Abrir OS" na conversa grava do mesmo jeito, com origem WHATSAPP.
 * Enquanto está nesse estado ela é uma solicitação pendente (não um agendamento):
 * fica fora do calendário e só aparece na gaveta/tela de Solicitações.
 * - Aceitar: a MESMA OS vira AGENDADA na data/hora escolhida (mantém o nº do chamado).
 * - Recusar: a OS vira CANCELADA, com o motivo no histórico.
 */
import type { OrigemOS } from "@prisma/client";

/** Todas as origens da OS (o enum OrigemOS) */
export const ORIGENS_OS = ["MANUAL", "RECORRENTE", "PORTAL_CLIENTE", "WHATSAPP"] as const;

/** As origens que fazem da OS uma Solicitação do cliente (portal e QR Code; e a conversa do WhatsApp) */
export const ORIGENS_SOLICITACAO = ["PORTAL_CLIENTE", "WHATSAPP"] as const;
export const SOLICITACAO_PENDENTE = { origem: { in: [...ORIGENS_SOLICITACAO] as OrigemOS[] }, status: "AGUARDANDO_ATENDIMENTO" as const };

/** O filtro de origem da lista: uma origem, ou várias separadas por vírgula ("PORTAL_CLIENTE,WHATSAPP"). Inválida = nada */
export function whereOrigemOs(param: string): string | { in: string[] } {
  const lista = [...new Set(param.split(","))].filter((o) => (ORIGENS_OS as readonly string[]).includes(o));
  // Nenhuma origem válida: não acha nada (lista vazia; um texto fora do enum o Prisma recusa, VF-23)
  return lista.length === 1 ? lista[0] : { in: lista };
}

/** A OS é uma Solicitação do cliente (de qualquer canal)? */
export const ehOrigemSolicitacao = (origem: string | null | undefined) => (ORIGENS_SOLICITACAO as readonly string[]).includes(origem ?? "");
/** Ainda pendente: nem aceita nem recusada */
export const ehSolicitacaoPendente = (os: { origem: string | null | undefined; status: string }) =>
  ehOrigemSolicitacao(os.origem) && os.status === "AGUARDANDO_ATENDIMENTO";

/** Dois despachantes na mesma solicitação: quem chega depois recebe isto */
export const MSG_SOLICITACAO_TRATADA = "Esta solicitação já foi tratada (aceita ou recusada) por outra pessoa. Atualize a página.";

/** A tela Operações › Solicitações, que abre nas pendentes */
export const URL_SOLICITACOES = "/solicitacoes";
/** A solicitação aberta, com a sugestão de quem e quando (a conversa do WhatsApp: quem abriu a OS agenda em seguida) */
export const hrefAceitarSolicitacao = (id: string) => `${URL_SOLICITACOES}?id=${encodeURIComponent(id)}`;

/**
 * O chamado via QR Code guarda o contato do solicitante no fim da descrição
 * ("[Chamado via QR Code] Solicitante: … · E-mail: … · Telefone: …").
 * Separa o texto que o cliente escreveu desse rodapé.
 */
export function separarDescricao(descricao: string): { texto: string; contatoQr: string | null; viaQr: boolean } {
  const m = /\n\n\[(?:Chamado|Orçamento) via QR Code\] ?([\s\S]*)$/.exec(descricao);
  if (!m) return { texto: descricao, contatoQr: null, viaQr: false };
  return { texto: descricao.slice(0, m.index), contatoQr: m[1].trim() || null, viaQr: true };
}
