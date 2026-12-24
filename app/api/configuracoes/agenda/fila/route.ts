import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { FOLGA_PADRAO_MIN, filaDaAgendaSchema } from "@/lib/calendario/fila-de-visitas";

/**
 * D-20, ajuste (Edione, 22/12): a FILA das visitas que o cronograma do PMOC gera — a folga entre dois locais quando
 * falta coordenada e o almoço de quem não tem intervalo na jornada. GET: Configurações › visualizar. PUT: Configurações ›
 * gerenciar. A tela geral de Configurações não sobrescreve estes campos.
 */
const SELECT = { agendaFolgaMin: true, agendaAlmocoInicio: true, agendaAlmocoFim: true } as const;
const resposta = (c: { agendaFolgaMin: number; agendaAlmocoInicio: string | null; agendaAlmocoFim: string | null } | null) => ({
  folgaMin: c?.agendaFolgaMin ?? FOLGA_PADRAO_MIN, almocoInicio: c ? c.agendaAlmocoInicio : "12:00", almocoFim: c ? c.agendaAlmocoFim : "13:00",
});

export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(resposta(await prisma.configuracao.findUnique({ where: { empresaId: guard.session.user!.empresaId }, select: SELECT })));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const body = await req.json().catch(() => null);
  const parsed = filaDaAgendaSchema.safeParse({ folgaMin: body?.folgaMin, almocoInicio: body?.almocoInicio || null, almocoFim: body?.almocoFim || null });
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const dados = { agendaFolgaMin: parsed.data.folgaMin, agendaAlmocoInicio: parsed.data.almocoInicio, agendaAlmocoFim: parsed.data.almocoFim };
  return NextResponse.json(resposta(await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados, select: SELECT })));
}
