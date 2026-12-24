/**
 * "Confirmação de pagamento" (Configurações › E-mails automáticos): a única porta do aviso, para toda baixa (manual,
 * lote, extrato, conciliação, boleto, fatura, Frivo IA). Quem chama passa só as contas que o registrarRecebimento
 * devolveu com `quitou`, e só depois da transação: a baixa que não valeu ou a parcial não avisa. Daqui em diante:
 *  - só avisa o recebimento de até DIAS_PARA_CONFIRMAR dias atrás (conciliar extrato antigo não avisa ninguém);
 *  - conta importada por planilha (a mudança de sistema) nunca avisa, nem as parcelas dela;
 *  - as contas do mesmo cliente saem juntas, num e-mail só;
 *  - uma vez por conta: a baixa estornada e refeita não manda outra. O envio fica no histórico da conta.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { diasAteDiaCivil } from "@/lib/fuso";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";

export const DIAS_PARA_CONFIRMAR = 5;
export const EVENTO_CONFIRMADA = "CONFIRMACAO_ENVIADA";

/** O recebimento é de até 5 dias atrás? */
export const recebimentoRecente = (data: Date | string | null | undefined, agora = new Date()): boolean => {
  const dias = diasAteDiaCivil(data, agora);
  return dias !== null && -dias <= DIAS_PARA_CONFIRMAR;
};

/** A linha do histórico que toda receita vinda de planilha tem (lib/importacao/receitas-server) */
const NASCEU_NA_PLANILHA: Prisma.ContaReceberWhereInput = { eventos: { some: { tipo: "CRIADA", detalhe: { startsWith: "Importada por planilha" } } } };

/** Tira as que vieram da planilha; a parcela segue a conta que foi parcelada */
export async function semImportadas(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  // sem-empresa: as contas vêm da baixa, que já conferiu a empresa
  const importadas = await prisma.contaReceber.findMany({ where: { id: { in: ids }, OR: [NASCEU_NA_PLANILHA, { lancamento: NASCEU_NA_PLANILHA }] }, select: { id: true } });
  const fora = new Set(importadas.map((c) => c.id));
  return ids.filter((id) => !fora.has(id));
}

/** Avisa o cliente das contas quitadas. Nunca lança: o recebimento já está gravado. */
export async function confirmarQuitadas(ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    // sem-empresa: as contas vêm da baixa, que já conferiu a empresa
    const contas = await prisma.contaReceber.findMany({
      where: { id: { in: await semImportadas([...new Set(ids)]) }, status: "RECEBIDO", clienteId: { not: null }, eventos: { none: { tipo: EVENTO_CONFIRMADA } } },
      orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }], select: { id: true, empresaId: true, clienteId: true, dataRecebimento: true },
    });
    const porCliente = new Map<string, string[]>();
    for (const c of contas) if (recebimentoRecente(c.dataRecebimento)) porCliente.set(c.clienteId!, [...(porCliente.get(c.clienteId!) ?? []), c.id]);
    if (!porCliente.size) return;
    const { enviarConfirmacaoPagamento } = await import("@/lib/email");
    const empresaDe = new Map(contas.map((c) => [c.id, c.empresaId]));
    for (const doCliente of porCliente.values()) {
      const r = await enviarConfirmacaoPagamento(doCliente).catch(() => null);
      // Só o que saiu conta: com falha ou aviso desligado, a próxima baixa ainda confirma
      if (r?.ok) for (const id of doCliente) await registrarEventoCR({ empresaId: empresaDe.get(id)!, contaReceberId: id, tipo: EVENTO_CONFIRMADA });
    }
  } catch (e) { console.error("[financeiro] confirmação de pagamento", (e as Error)?.message); }
}
