/**
 * O cliente pagou por fora (Pix, transferência, dinheiro) e o boleto continua valendo no banco: ele consegue pagar de
 * novo. O Informar recebimento e o Definir como recebido avisam e oferecem cancelar o boleto ANTES de lançar: se o banco
 * disser que o boleto já foi pago, a conta é baixada por ele e nada mais é lançado. Quem decide é a pessoa (a caixinha);
 * o cancelamento é o da rota de sempre (DELETE do boleto), a mesma da janela do boleto.
 */
export const MSG_BOLETO_AO_RECEBER = {
  avisoUma: "Esta conta tem boleto emitido no banco.",
  avisoLote: (n: number) => (n === 1 ? "1 conta tem boleto emitido no banco." : `${n} contas têm boleto emitido no banco.`),
  porque: "Sem cancelar, o cliente ainda consegue pagar o boleto.",
  caixaUma: "Cancelar o boleto no banco antes de lançar",
  caixaLote: "Cancelar os boletos no banco antes de lançar",
  dica: "Se o banco informar que o boleto já foi pago, a conta é baixada por ele e nada é lançado em dobro.",
  falhou: "O boleto não foi cancelado e nada foi lançado.",
} as const;

export const boletoAindaVale = (c: { boletoStatus?: string | null }) => c.boletoStatus === "EMITIDO";

/** `cancelado`: pode lançar. `pago`: o banco já recebeu e a conta foi baixada. `erro`: nada mudou */
export type ResultadoCancelar = { situacao: "cancelado" } | { situacao: "pago" | "erro"; motivo: string };

export async function cancelarBoletoAntes(contaId: string): Promise<ResultadoCancelar> {
  try {
    const r = await fetch(`/api/contas-receber/${encodeURIComponent(contaId)}/boleto`, { method: "DELETE" });
    if (r.ok) return { situacao: "cancelado" };
    const d = await r.json().catch(() => ({}));
    const motivo = typeof d.erro === "string" && d.erro ? d.erro : "Não foi possível cancelar o boleto. Tente de novo.";
    return { situacao: r.status === 409 ? "pago" : "erro", motivo };
  } catch {
    return { situacao: "erro", motivo: "Sem conexão. Tente de novo." };
  }
}
