import { NextRequest, NextResponse } from "next/server";
import { listarAgendamentos, salvarAgendamento, excluirAgendamentos } from "@/lib/relatorios/agendador-server";
import { guardaDoAgendador, responderAgendador, SEM_CACHE } from "@/lib/relatorios/agendador-rotas";

/**
 * Agendador de relatórios: GET = os agendamentos da empresa com o histórico; POST = cria um (lib/relatorios/agendador
 * para a validação); DELETE { ids } = exclui os marcados na lista, todos ou nenhum. Só a empresa da sessão.
 */
export async function GET() {
  const g = await guardaDoAgendador(false);
  if (g.resposta) return g.resposta;
  return NextResponse.json({ agendamentos: await listarAgendamentos(g.ator.empresaId, g.ator, g.ligado) }, { headers: SEM_CACHE });
}

export async function POST(req: NextRequest) {
  const g = await guardaDoAgendador(true);
  if (g.resposta) return g.resposta;
  const corpo = await req.json().catch(() => ({}));
  return responderAgendador(async () => NextResponse.json({ agendamento: await salvarAgendamento(g.ator, null, corpo) }, { status: 201, headers: SEM_CACHE }));
}

export async function DELETE(req: NextRequest) {
  const g = await guardaDoAgendador(true);
  if (g.resposta) return g.resposta;
  const { ids } = (await req.json().catch(() => ({}))) as { ids?: unknown };
  const lista = Array.isArray(ids) ? ids.filter((i): i is string => typeof i === "string").slice(0, 100) : [];
  return responderAgendador(async () => NextResponse.json({ excluidos: await excluirAgendamentos(g.ator, lista) }, { headers: SEM_CACHE }));
}
