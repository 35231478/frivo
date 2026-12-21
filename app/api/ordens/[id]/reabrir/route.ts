import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { prisma } from "@/lib/prisma";
import { lerMotivoReabrir, mensagemDoBloqueio } from "@/lib/os/reabrir";
import { alvoDaReabertura, impedimentosReabrir, reabrir } from "@/lib/os/reabrir-server";

type Params = { params: Promise<{ id: string }> };

/**
 * REABRIR OS (lib/os/reabrir.ts). Só quem tem "Ordens de serviço › Reabrir OS" (ordens.reabrir): sem ela, 403.
 *  GET  ?atividadeId=  → o que seria reaberto, as atividades concluídas da OS e o que impede (a tela mostra antes)
 *  POST { motivo, atividadeId? } → reabre; com impedimento, 409 com a lista do que impede e onde resolver
 * G12 (teste de campo de 19/12): o app do colaborador usa o mesmo "Reabrir" na atividade concluída (só na OS dele e com a
 * mesma permissão; SEG-17 › appDoColaborador).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "reabrir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id, { appDoColaborador: true });
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;

  const alvo = await alvoDaReabertura(id, empresaId, req.nextUrl.searchParams.get("atividadeId"));
  if ("erro" in alvo) return NextResponse.json({ erro: alvo.erro }, { status: alvo.status });
  const [impedimentos, concluidas] = await Promise.all([
    impedimentosReabrir(id, alvo.atividade?.id ?? null),
    prisma.atividadeOs.findMany({
      where: { ordemServicoId: id, empresaId, status: "CONCLUIDA" },
      orderBy: [{ concluidaEm: { sort: "desc", nulls: "last" } }, { atualizadoEm: "desc" }],
      select: { id: true, titulo: true, concluidaEm: true },
    }),
  ]);
  return NextResponse.json({ os: { id: alvo.os.id, numero: alvo.os.numero, status: alvo.os.status }, atividade: alvo.atividade, concluidas, impedimentos });
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "reabrir");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id, { appDoColaborador: true });
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  const body = await req.json().catch(() => ({}));
  const lido = lerMotivoReabrir(body?.motivo);
  if (!lido.ok) return NextResponse.json({ erro: lido.erro }, { status: 400 });
  const atividadeId = typeof body?.atividadeId === "string" && body.atividadeId ? body.atividadeId : null;

  const alvo = await alvoDaReabertura(id, empresaId, atividadeId);
  if ("erro" in alvo) return NextResponse.json({ erro: alvo.erro }, { status: alvo.status });
  const impedimentos = await impedimentosReabrir(id, alvo.atividade?.id ?? null);
  if (impedimentos.length) return NextResponse.json({ erro: mensagemDoBloqueio(impedimentos), impedimentos }, { status: 409 });

  const r = await reabrir(alvo, empresaId, session.user!.id, lido.motivo);
  return NextResponse.json({ ok: true, status: r.statusOs, descartados: r.descartados, atividade: r.atividade });
}
