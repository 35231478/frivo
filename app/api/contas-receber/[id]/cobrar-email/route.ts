import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { cobrarContaPorEmail } from "@/lib/financeiro/cobrar-por-email-server";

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
  const r = await cobrarContaPorEmail(guard.session.user.empresaId, id, guard.session.user.id);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true, para: r.para, cc: r.cc });
}
