import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { emailConfigAtiva, enviarCobrancaManual } from "@/lib/email";
import { MSG_COBRANCA_EMAIL, motivoNaoCobrarPorEmail } from "@/lib/financeiro/cobranca-email";

type Params = { params: Promise<{ id: string }> };

/**
 * "Enviar cobrança por e-mail" pelo sistema (prova de 22/12, como no Conta Azul): manda o modelo da régua (lembrete até
 * o vencimento, cobrança em atraso depois) aos e-mails de cobrança do cliente, pelo e-mail configurado da empresa.
 * Grava a data da notificação e o evento no histórico da conta, como o "Abrir e-mail" já fazia. Só a conta em aberto
 * da empresa da sessão; sem o e-mail da empresa configurado, a tela usa o "Abrir e-mail".
 */
export async function POST(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;

  const conta = await prisma.contaReceber.findFirst({ where: { id, empresaId, excluidaEm: null }, select: { id: true, status: true } });
  if (!conta) return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
  const motivo = motivoNaoCobrarPorEmail(conta.status);
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 400 });
  if (!(await emailConfigAtiva(empresaId))) return NextResponse.json({ erro: MSG_COBRANCA_EMAIL.semConfig }, { status: 409 });

  const r = await enviarCobrancaManual(conta.id);
  if (!r.ok) return NextResponse.json({ erro: r.erro ?? MSG_COBRANCA_EMAIL.falhou }, { status: r.semDestinatario ? 400 : 502 });

  await prisma.contaReceber.update({ where: { id: conta.id }, data: { notificacaoEnviadaEm: new Date() } });
  await registrarEventoCR({ empresaId, contaReceberId: conta.id, tipo: "COBRANCA_ENVIADA", usuarioId: guard.session.user.id, detalhe: `E-mail para ${r.para}` });
  return NextResponse.json({ ok: true, para: r.para, cc: r.cc ?? [] });
}
