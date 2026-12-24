import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { horaPadraoAgenda, horaPadraoAgendaSchema } from "@/lib/calendario/hora-padrao";

/**
 * AGENDA da empresa da sessão (anotação do Edione, 07/12): a hora que o campo da hora já traz ao agendar.
 * GET: quem agenda (Ordens › criar ou editar, PMOC › editar) ou quem vê Configurações. PUT: Configurações › gerenciar.
 * Na tela, o campo é gravado com a fila (./fila), em Configurações › Horário comercial › Agenda.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["ordens", "criar"], ["ordens", "editar"], ["pmoc", "editar"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const c = await prisma.configuracao.findUnique({ where: { empresaId: guard.session.user!.empresaId }, select: { agendaHoraPadrao: true } });
  return NextResponse.json({ horaPadrao: horaPadraoAgenda(c?.agendaHoraPadrao) });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const parsed = horaPadraoAgendaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const dados = { agendaHoraPadrao: parsed.data.horaPadrao };
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return NextResponse.json({ horaPadrao: parsed.data.horaPadrao });
}
