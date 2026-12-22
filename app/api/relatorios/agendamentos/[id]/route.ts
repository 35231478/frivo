import { NextRequest, NextResponse } from "next/server";
import { alterarAtivo, enviarAgendamento, excluirAgendamento, salvarAgendamento } from "@/lib/relatorios/agendador-server";
import { guardaDoAgendador, responderAgendador, SEM_CACHE } from "@/lib/relatorios/agendador-rotas";

/**
 * Um agendamento: PATCH = edita (ou só { ativo } para pausar/ativar); DELETE = exclui (o histórico vai junto);
 * POST { acao: "enviar" } = "Enviar agora", com o período que a frequência leva e a permissão de quem pediu.
 * Agendamento de outra empresa: 404.
 */
export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const g = await guardaDoAgendador(true);
  if (g.resposta) return g.resposta;
  const { id } = await ctx.params;
  const corpo = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return responderAgendador(async () => {
    const soAtivo = Object.keys(corpo).length === 1 && typeof corpo.ativo === "boolean";
    const agendamento = soAtivo ? await alterarAtivo(g.ator, id, corpo.ativo as boolean) : await salvarAgendamento(g.ator, id, corpo);
    return NextResponse.json({ agendamento }, { headers: SEM_CACHE });
  });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const g = await guardaDoAgendador(true);
  if (g.resposta) return g.resposta;
  const { id } = await ctx.params;
  return responderAgendador(async () => {
    await excluirAgendamento(g.ator, id);
    return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const g = await guardaDoAgendador(true);
  if (g.resposta) return g.resposta;
  const { id } = await ctx.params;
  const corpo = (await req.json().catch(() => ({}))) as { acao?: unknown };
  if (corpo.acao !== "enviar") return NextResponse.json({ erro: "Ação desconhecida." }, { status: 400, headers: SEM_CACHE });
  return responderAgendador(async () => {
    const envio = await enviarAgendamento({ empresaId: g.ator.empresaId, agendamentoId: id, ator: g.ator });
    return NextResponse.json({ envio }, { status: 201, headers: SEM_CACHE });
  });
}
