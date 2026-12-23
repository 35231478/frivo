import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroRecorrencia, pularOcorrencia } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { lerMotivoCancelamento } from "@/lib/financeiro/motivo-cancelamento";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/erro-conta";

/**
 * PULAR uma ocorrência da despesa recorrente: a conta daquele mês é CANCELADA (status, nunca
 * exclusão) e a regra continua valendo — o mês seguinte nasce normalmente. Conta já paga não pula.
 * Exige "Financeiro › Fluxo de caixa".
 * D12 (05/12): o "Cancelar conta" da tela manda o motivo digitado (`{ motivo }`), que fica na conta; sem corpo, a
 * ocorrência é só pulada, como antes.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  const corpo = await req.json().catch(() => null) as { motivo?: unknown } | null;
  let motivo: string | undefined;
  if (corpo && corpo.motivo !== undefined && corpo.motivo !== null) {
    const lido = lerMotivoCancelamento(corpo);
    if (lido.erro !== undefined) return NextResponse.json({ erro: lido.erro, campo: "motivo" }, { status: 400 });
    motivo = lido.motivo;
  }
  try {
    return NextResponse.json(await pularOcorrencia(guard.session.user.empresaId, id, motivo, guard.session.user.id));
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
