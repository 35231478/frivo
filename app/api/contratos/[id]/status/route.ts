import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { acaoDoStatusContrato } from "@/lib/cadastros/regras-arquivar";
import { StatusContrato } from "@prisma/client";
import { mudarStatusContrato, statusHttp } from "@/lib/acoes-massa/regras";
import { prisma } from "@/lib/prisma";
import { textoCobradoAoEncerrar, valorConfirmado } from "@/lib/contratos/encerramento";
import { ErroEncerramento, aplicarProporcional, lancarMultaDeRescisao } from "@/lib/contratos/encerramento-server";

type Params = { params: Promise<{ id: string }> };

const STATUS_VALIDOS = Object.values(StatusContrato) as string[];

/**
 * Altera o status do contrato e registra a mudança no histórico.
 * Body: { status: StatusContrato, motivo?: string, proporcional?: { contaId, valor }, multa?: { valor, vencimento } }
 * D5: proporcional e multa só com Encerrado, e só o que a pessoa confirmou no modal (a sugestão vem do GET …/impacto).
 * O proporcional muda a cobrança deste mês ANTES de encerrar (se não der, nada muda); a multa nasce depois.
 * Cancelar exige "Contratos › Excluir" (permissão própria, como cancelar OS e orçamento); as outras
 * trocas, "Contratos › Editar". O impacto da saída de Ativo é mostrado antes (GET …/impacto).
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const usuarioId = session.user!.id;

  const body = await req.json().catch(() => ({}));
  const novoStatus = body?.status as string | undefined;
  const motivo = typeof body?.motivo === "string" && body.motivo.trim() ? body.motivo.trim() : null;

  if (!novoStatus || !STATUS_VALIDOS.includes(novoStatus)) {
    return NextResponse.json({ erro: "Situação inválida. Atualize a página e tente de novo." }, { status: 400 });
  }
  if (acaoDoStatusContrato(novoStatus) === "excluir" && !pode(session.user!.permissoes, "contratos", "excluir", session.user!.role)) {
    return NextResponse.json({ erro: "Sem permissão para cancelar contratos (Contratos › Excluir). Fale com o administrador." }, { status: 403 });
  }

  // D5: o que a pessoa confirmou ao Encerrar (valores conferidos; fora do Encerrado, ignorados)
  const encerrando = novoStatus === "ENCERRADO";
  const prop = encerrando && body?.proporcional ? { contaId: String(body.proporcional.contaId ?? ""), valor: valorConfirmado(body.proporcional.valor) } : null;
  const multa = encerrando && body?.multa ? { valor: valorConfirmado(body.multa.valor), vencimento: String(body.multa.vencimento ?? "") } : null;
  if (prop && (!prop.contaId || prop.valor == null)) return NextResponse.json({ erro: "Informe o valor proporcional (maior que zero)." }, { status: 400 });
  if (multa && (multa.valor == null || !/^\d{4}-\d{2}-\d{2}$/.test(multa.vencimento))) {
    return NextResponse.json({ erro: "Informe o valor e o vencimento da multa." }, { status: 400 });
  }
  // A multa é uma conta a receber nova: precisa também de Financeiro › Contas a receber (como a Nova receita)
  if (multa && !pode(session.user!.permissoes, "financeiro", "contasReceber", session.user!.role)) {
    return NextResponse.json({ erro: "Sem permissão para lançar a multa (Financeiro › Contas a receber). Fale com o administrador." }, { status: 403 });
  }
  if (prop) {
    const atual = await prisma.contrato.findFirst({ where: { id, empresaId }, select: { status: true } });
    if (!atual) return NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 });
    if (atual.status === "ENCERRADO") return NextResponse.json({ erro: "O contrato já está nesta situação. Atualize a página." }, { status: 409 });
    try { await aplicarProporcional({ empresaId, contratoId: id, contaId: prop.contaId, valor: prop.valor!, usuarioId }); }
    catch (e) { if (e instanceof ErroEncerramento) return NextResponse.json({ erro: e.message }, { status: 409 }); throw e; }
  }

  // Mesma regra da ação em massa (lib/acoes-massa/regras.ts): troca o status e grava o histórico
  const r = await mudarStatusContrato(id, novoStatus as StatusContrato, { empresaId, usuarioId, usuarioNome: session.user!.name ?? "usuário", motivo: motivo ?? undefined });
  if (!r.ok) return NextResponse.json({ erro: r.codigo === "nao_encontrado" ? "Contrato não encontrado. Atualize a página." : r.motivo }, { status: statusHttp(r) });
  const historico = r.dados!.historico as any;
  let multaLancada: { id: string; numero: string } | null = null;
  if (multa) {
    const m = await lancarMultaDeRescisao({ empresaId, contratoId: id, valor: multa.valor!, vencimento: multa.vencimento, usuarioId });
    multaLancada = { id: m.id, numero: m.numero };
  }
  // O que o Encerrar cobrou fica no Histórico do contrato, junto do motivo que a pessoa digitou
  const cobrado = textoCobradoAoEncerrar({ proporcional: prop?.valor ?? null, multa: multaLancada && multa ? { valor: multa.valor!, numero: multaLancada.numero } : null });
  if (cobrado) {
    historico.motivo = [historico.motivo?.trim(), cobrado].filter(Boolean).join(" · ").slice(0, 500);
    await prisma.contratoHistoricoStatus.update({ where: { id: historico.id }, data: { motivo: historico.motivo } });
  }

  return NextResponse.json({
    ok: true,
    status: novoStatus,
    multa: multaLancada,
    historico: {
      id: historico.id,
      statusAnterior: historico.statusAnterior,
      statusNovo: historico.statusNovo,
      motivo: historico.motivo,
      createdAt: historico.createdAt,
      usuario: historico.usuario,
    },
  });
}
