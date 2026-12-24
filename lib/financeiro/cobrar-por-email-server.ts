import { prisma } from "@/lib/prisma";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { emailConfigAtiva, enviarCobrancaManual } from "@/lib/email";
import { conferirAntesDeCobrar, MSG_JA_PAGA } from "@/lib/financeiro/conferir-antes-de-cobrar-server";
import { MSG_COBRANCA_EMAIL, motivoNaoCobrarPorEmail } from "@/lib/financeiro/cobranca-email";

export type ResultadoCobrancaEmail =
  | { ok: true; para: string; cc: string[]; numero: string | null }
  | { ok: false; erro: string; status: number };

/**
 * Manda pelo sistema a cobrança de uma conta a receber (o modelo da régua: lembrete até o vencimento, cobrança em atraso
 * depois), grava a data da notificação e o evento no histórico da conta. Usado pelo "Enviar cobrança por e-mail" da conta
 * e pela venda avulsa salva com "Enviar a cobrança ao salvar".
 */
export async function cobrarContaPorEmail(empresaId: string, contaId: string, usuarioId: string | null): Promise<ResultadoCobrancaEmail> {
  const conta = await prisma.contaReceber.findFirst({ where: { id: contaId, empresaId, excluidaEm: null }, select: { id: true, status: true, numero: true } });
  if (!conta) return { ok: false, erro: "Conta não encontrada. Atualize a página.", status: 404 };
  const motivo = motivoNaoCobrarPorEmail(conta.status);
  if (motivo) return { ok: false, erro: motivo, status: 400 };
  if (!(await emailConfigAtiva(empresaId))) return { ok: false, erro: MSG_COBRANCA_EMAIL.semConfig, status: 409 };
  if ((await conferirAntesDeCobrar(empresaId, conta.id)) === "PAGA") return { ok: false, erro: MSG_JA_PAGA, status: 409 };

  const r = await enviarCobrancaManual(conta.id);
  if (!r.ok) return { ok: false, erro: r.erro ?? MSG_COBRANCA_EMAIL.falhou, status: r.semDestinatario ? 400 : 502 };

  await prisma.contaReceber.update({ where: { id: conta.id }, data: { notificacaoEnviadaEm: new Date() } });
  await registrarEventoCR({ empresaId, contaReceberId: conta.id, tipo: "COBRANCA_ENVIADA", usuarioId, detalhe: `E-mail para ${r.para}` });
  return { ok: true, para: r.para ?? "", cc: r.cc ?? [], numero: conta.numero ?? null };
}

/** A parcela que a venda cobra primeiro: a conta em aberto da fatura com o vencimento mais próximo (as outras, a régua) */
export async function primeiraContaDaFatura(empresaId: string, medicaoId: string): Promise<string | null> {
  const c = await prisma.contaReceber.findFirst({
    where: { empresaId, medicaoId, excluidaEm: null, status: { in: ["PREVISTO", "A_RECEBER", "ATRASADO"] } },
    orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }],
    select: { id: true },
  });
  return c?.id ?? null;
}
