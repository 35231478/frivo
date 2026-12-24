import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { contratoGeraFinanceiro, impactoSaidaDoContrato, impactoVoltaDoContrato } from "@/lib/financeiro-server";
import { avisosSaidaContrato, avisosVoltaContrato } from "@/lib/cadastros/regras-arquivar";
import { sugestaoDoEncerramento } from "@/lib/contratos/encerramento-server";

/**
 * GET /api/contratos/[id]/impacto?status=CANCELADO — o que a troca de status faria AGORA, para o modal
 * mostrar antes de confirmar. Só a saída de Ativo mexe em algo (OS agendadas e intocadas e previsões
 * em aberto são canceladas); voltar a Ativo devolve à agenda as OS futuras que a saída cancelou.
 * Encerrado traz também a sugestão do D5 (proporcional e multa). Nunca bloqueia. Contratos › Editar.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const contrato = await prisma.contrato.findFirst({ where: { id, empresaId: guard.session.user!.empresaId }, select: { id: true } });
  if (!contrato) return NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 });
  const novo = req.nextUrl.searchParams.get("status") ?? "";
  if (contratoGeraFinanceiro(novo)) return NextResponse.json({ bloqueio: null, avisos: avisosVoltaContrato(await impactoVoltaDoContrato(id)) });
  const saida = await impactoSaidaDoContrato(id, novo);
  // D5: ao Encerrar, o proporcional dos dias e (se o contrato tiver) a multa, só como sugestão: nada é gravado aqui
  if (novo === "ENCERRADO") {
    const u = guard.session.user!;
    const sugestao = await sugestaoDoEncerramento(id);
    // Sem Financeiro › Contas a receber, a multa não é sugerida (o PATCH recusaria)
    if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) sugestao.multa = null;
    return NextResponse.json({ bloqueio: null, avisos: avisosSaidaContrato({ ...saida, proporcionalSugerido: !!sugestao.proporcional }), sugestao });
  }
  return NextResponse.json({ bloqueio: null, avisos: avisosSaidaContrato(saida) });
}
