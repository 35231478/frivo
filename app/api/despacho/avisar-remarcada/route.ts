import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { prisma } from "@/lib/prisma";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";
import { MSG_SEM_VISITA_A_AVISAR } from "@/lib/despacho/regras";

const corpoSchema = z.object({ atividadeId: z.string().min(1).max(40), motivo: z.string().trim().max(80).optional() }).strict();

/**
 * AVISAR O CLIENTE da visita que acabou de mudar na Agenda ou na Linha do tempo: o mesmo e-mail "Visita remarcada" da lista de
 * Atividades (lib/despacho/aviso-cliente-server), com o dia e a hora que estão gravados. A visita já mudou: o envio que falha
 * não a desfaz, e o motivo volta para a tela e fica no Histórico. "ordens › editar"; só a empresa e o escopo de quem pede.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const u = guard.session.user!;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos." }, { status: 400 });
  const visita = await prisma.atividadeOs.findFirst({
    where: { id: lido.data.atividadeId, empresaId: u.empresaId, ordemServico: comEscopo({ empresaId: u.empresaId }, filtroOrdens(u)) },
    select: { status: true, dataAgendada: true, semHorario: true, ordemServicoId: true },
  });
  if (!visita) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  if (visita.status !== "AGENDADA" || !visita.dataAgendada) return NextResponse.json({ erro: MSG_SEM_VISITA_A_AVISAR }, { status: 422 });
  const aviso = await avisarClienteRemarcacao(u.empresaId, u.id!, {
    osId: visita.ordemServicoId, quando: visita.dataAgendada, semHora: visita.semHorario, ...(lido.data.motivo && { motivo: lido.data.motivo }),
  });
  return NextResponse.json(aviso.ok ? { avisado: true } : { avisado: false, motivo: aviso.motivo });
}
