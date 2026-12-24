/**
 * "Confirmação de pagamento" (Configurações › E-mails automáticos) das contas que a baixa acabou de QUITAR. Quem chama
 * passa só as que o registrarRecebimento devolveu com `quitou`, e só depois da transação: a baixa que não valeu ou a
 * parcial não avisa, e a conta já recebida não recebe outra baixa, então cada quitação avisa uma vez. Nunca lança: o
 * recebimento já está gravado.
 */
export async function confirmarQuitadas(ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    const { enviarConfirmacaoPagamento } = await import("@/lib/email");
    for (const id of ids) await enviarConfirmacaoPagamento(id).catch(() => {});
  } catch (e) { console.error("[financeiro] confirmação de pagamento", (e as Error)?.message); }
}
