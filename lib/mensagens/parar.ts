/**
 * PARAR DE RECEBER: o cliente desliga, por e-mail e por assunto, o aviso que não é obrigatório. Sem banco nem rede.
 *
 * Só entra aqui o que é lembrete ou cortesia. Cobrança em atraso, boleto, fatura, nota fiscal, orçamento enviado,
 * relatório, PMOC, contrato, convite, senha, resposta de chamado e visita remarcada saem sempre.
 */
export const GRUPOS_OPCIONAIS = ["VISITA", "ORCAMENTO", "VENCIMENTO", "PAGAMENTO", "PEDIDO"] as const;
export type GrupoOpcional = (typeof GRUPOS_OPCIONAIS)[number];

export const TEXTO_GRUPO: Record<GrupoOpcional, { nome: string; detalhe: string }> = {
  VISITA: { nome: "Avisos da visita", detalhe: "Técnico a caminho e chegada ao local." },
  ORCAMENTO: { nome: "Lembretes de orçamento", detalhe: "Orçamento sem resposta, perto de vencer ou vencido." },
  VENCIMENTO: { nome: "Lembretes de vencimento", detalhe: "Cobrança que ainda vai vencer. Com todos os e-mails de cobrança desligados, o WhatsApp também para." },
  PAGAMENTO: { nome: "Confirmações de pagamento", detalhe: "Recibo do pagamento registrado." },
  PEDIDO: { nome: "Lembretes de pedido de compra", detalhe: "Pedido de compra que falta enviar." },
};

const GRUPO_DO_TIPO: Record<string, GrupoOpcional> = {
  TECNICO_A_CAMINHO: "VISITA", TECNICO_CHEGOU: "VISITA",
  ORCAMENTO_NAO_RESPONDIDO: "ORCAMENTO", ORCAMENTO_VENCENDO: "ORCAMENTO", ORCAMENTO_VENCIDO: "ORCAMENTO", ORCAMENTO_APROVADO_SEM_OS: "ORCAMENTO",
  LEMBRETE_VENCIMENTO: "VENCIMENTO",
  CONFIRMACAO_PAGAMENTO: "PAGAMENTO",
  PEDIDO_CLIENTE_LEMBRETE: "PEDIDO", PEDIDO_CLIENTE_LEMBRETE_SEM_PORTAL: "PEDIDO",
};
/** O assunto que o cliente pode desligar; null = obrigatório, sai sempre */
export const grupoDoTipo = (tipo: string): GrupoOpcional | null => GRUPO_DO_TIPO[tipo] ?? null;

export const ehGrupo = (v: unknown): v is GrupoOpcional => (GRUPOS_OPCIONAIS as readonly unknown[]).includes(v);
export const chaveEmail = (e: string) => e.trim().toLowerCase();

export const MSG_NINGUEM_RECEBE = "O cliente parou de receber este aviso por e-mail.";

/** Régua: a cobrança que ainda vai vencer não sai por nenhum canal para o cliente que parou de receber */
export const MSG_PAROU_VENCIMENTO = "O cliente parou de receber os lembretes de vencimento.";

/**
 * Minha conta: os assuntos que a pessoa recebe. O Usuário de local não recebe cobrança (lib/portal/avisos-local), então
 * essas chaves não aparecem para ele. Ficam as que ele já desligou (para religar) e, com o e-mail dele em Compras ou nas
 * cópias do cliente, as que chegam por ali.
 */
export function gruposDaPessoa(p: { papelPortal?: string | null; email: string | null; comprasEmail?: string | null; copias?: readonly string[]; parados: readonly GrupoOpcional[] }): GrupoOpcional[] {
  const email = chaveEmail(p.email ?? "");
  if (p.papelPortal !== "LOCAL" || (p.copias ?? []).some((c) => chaveEmail(c) === email)) return [...GRUPOS_OPCIONAIS];
  return GRUPOS_OPCIONAIS.filter((g) => g === "VISITA" || g === "ORCAMENTO" || p.parados.includes(g) || (g === "PEDIDO" && chaveEmail(p.comprasEmail ?? "") === email));
}

/** Tira quem parou; sem ninguém no "Para", a primeira cópia sobe. null = ninguém mais recebe */
export function semQuemParou(para: string[], cc: string[], parados: Set<string>): { para: string[]; cc: string[] } | null {
  const fica = (e: string) => !parados.has(chaveEmail(e));
  const p = para.filter(fica), c = cc.filter(fica);
  if (p.length) return { para: p, cc: c };
  return c.length ? { para: [c[0]], cc: c.slice(1) } : null;
}
