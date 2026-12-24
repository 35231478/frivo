/**
 * Quem já pagou não recebe lembrete: antes de cobrar uma conta com boleto no banco, pergunta ao banco se ele foi pago. A
 * conferência das 9h13 não basta: o aviso do banco pode chegar depois dela (o boleto pago no fim de semana) ou o banco
 * estar fora do ar naquela hora. A baixa, quando há, é a de sempre (./boleto-conferir-server). Só consulta: não emite, não
 * muda e não cancela boleto.
 */
import { prisma } from "@/lib/prisma";
import { adaptadorDoBoleto } from "@/lib/bancos";
import { conferirBoletoDaConta } from "@/lib/financeiro/boleto-conferir-server";

export type AntesDeCobrar = "COBRAR" | "PAGA" | "SEM_RESPOSTA";

export async function conferirAntesDeCobrar(empresaId: string, contaId: string): Promise<AntesDeCobrar> {
  const c = await prisma.contaReceber.findFirst({ where: { id: contaId, empresaId }, select: { boletoId: true, boletoStatus: true, boletoBanco: true } });
  if (c?.boletoStatus === "PAGO") return "PAGA";
  if (!c?.boletoId || c.boletoStatus !== "EMITIDO") return "COBRAR";
  // A empresa desligou o banco: não há a quem perguntar
  if (!(await adaptadorDoBoleto(c.boletoBanco).ativo(empresaId))) return "COBRAR";
  const { conferencia } = await conferirBoletoDaConta(empresaId, contaId).catch(() => ({ conferencia: null }));
  return conferencia === null ? "SEM_RESPOSTA" : conferencia === "PAGO" ? "PAGA" : "COBRAR";
}

/** O envio à mão da conta que o banco já dá por paga: a baixa acabou de entrar e nada sai */
export const MSG_JA_PAGA = "O boleto já foi pago no banco. O recebimento foi registrado e nada foi enviado.";

/**
 * As contas que ainda podem ser cobradas à mão, sem as que o banco dá por pagas. Sem resposta do banco, a conta fica: quem
 * clicou decide.
 */
export async function semAsPagasNoBanco(empresaId: string, contas: string[]): Promise<string[]> {
  const ficam: string[] = [];
  for (let i = 0; i < contas.length; i += 4) {
    const leva = contas.slice(i, i + 4);
    const r = await Promise.all(leva.map((id) => conferirAntesDeCobrar(empresaId, id)));
    ficam.push(...leva.filter((_, k) => r[k] !== "PAGA"));
  }
  return ficam;
}

/** O banco com falha na última conversa: a prévia da régua diz que o lembrete espera (null = banco respondendo) */
export async function bancosSemResposta(empresaId: string): Promise<(boletoBanco: string | null) => boolean> {
  const [inter, outros] = await Promise.all([
    prisma.integracaoInter.findFirst({ where: { empresaId, ultimoErro: { not: null } }, select: { id: true } }),
    prisma.integracaoBancaria.findMany({ where: { empresaId, ultimoErro: { not: null } }, select: { banco: true } }),
  ]);
  const comFalha = new Set<string>([...(inter ? ["INTER"] : []), ...outros.map((o) => o.banco)]);
  return (boletoBanco) => comFalha.has(adaptadorDoBoleto(boletoBanco).id);
}
