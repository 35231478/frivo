/**
 * "Enviar cobrança por e-mail" pelo sistema (prova de 22/12): as regras e os textos, sem servidor (a tela e a rota usam).
 */

export const MSG_COBRANCA_EMAIL = {
  semConfig: "E-mail da empresa não configurado. Configure em Configurações › E-mail ou use Abrir e-mail.",
  semSaldo: "Conta sem saldo a cobrar.",
  falhou: "O e-mail não saiu. Tente de novo ou use Abrir e-mail.",
  enviado: (para: string) => `Cobrança enviada para ${para}.`,
  modelo: (vencida: boolean) => `Vai o modelo "${vencida ? "Cobrança em atraso" : "Lembrete de vencimento"}" das configurações de e-mail, com o link do boleto ou a chave Pix da empresa.`,
} as const;

/** Só a conta em aberto recebe cobrança (a recebida, a cancelada, a perdida, a renegociada e a parcelada, não) */
export function motivoNaoCobrarPorEmail(status: string): string | null {
  return status === "A_RECEBER" || status === "ATRASADO" || status === "PREVISTO" ? null : MSG_COBRANCA_EMAIL.semSaldo;
}
