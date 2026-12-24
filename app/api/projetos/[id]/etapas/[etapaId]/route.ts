import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { etapaSchema } from "@/lib/projetos/regras";
import { editarEtapa, excluirEtapa } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { aplicarExecutorDaEtapa, textoEtapa } from "@/lib/projetos/executor-etapa-server";

type Params = { params: Promise<{ id: string; etapaId: string }> };

/** PUT — edita a etapa (inclusive o ajuste manual do avanço, que pede o motivo). Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const corpo = await req.json().catch(() => ({}));
  const parsed = etapaSchema.safeParse(corpo);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, etapaId } = await params;
  const empresaId = guard.session.user!.empresaId;
  // D-23: "Aplicar às N OS futuras não iniciadas" (a caixa da tela). Mexer na OS pede também Ordens de serviço › Editar.
  const u = guard.session.user!;
  const aplicar = corpo?.aplicarNasFuturas === true && pode(u.permissoes, "ordens", "editar", u.role);
  const antes = aplicar ? await prisma.projetoEtapa.findFirst({ where: { id: etapaId, projetoId: id, empresaId }, select: { tecnicoId: true, equipeId: true } }) : null;
  return tratar(async () => {
    const r = await editarEtapa(empresaId, id, etapaId, parsed.data, quemDa(guard.session));
    const trocou = antes && ((parsed.data.tecnicoId ?? null) !== antes.tecnicoId || (parsed.data.equipeId ?? null) !== antes.equipeId);
    const aplicado = trocou && antes ? await aplicarExecutorDaEtapa(empresaId, id, etapaId, antes, quemDa(guard.session)) : null;
    return NextResponse.json(aplicado ? { ...r, osExecutor: textoEtapa(aplicado) } : r);
  });
}

/** DELETE — exclui a etapa (recusa quando ela já tem OS). Pede Projetos › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const { id, etapaId } = await params;
  return tratar(async () => {
    await excluirEtapa(guard.session.user!.empresaId, id, etapaId, quemDa(guard.session));
    return NextResponse.json({ ok: true });
  });
}
