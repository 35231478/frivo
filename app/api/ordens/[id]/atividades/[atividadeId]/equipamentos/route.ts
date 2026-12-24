import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { atorDaSessao, contextoExecucao } from "@/lib/execucao/contexto";
import { vincularEquipamentos } from "@/lib/execucao/acoes";
import { filtroEscopo } from "@/lib/tecnico/escopo";
import { escopoBarra } from "@/lib/escopo/proprios-server";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

const equipSelect = {
  id: true,
  feito: true,
  feitoEm: true,
  equipamento: {
    select: {
      id: true, nome: true, marca: true, modelo: true, numeroSerie: true,
      localizacao: true, tipo: true, tipoEquipamentoId: true,
      tipoEquipamento: { select: { id: true, nome: true } },
    },
  },
} as const;

async function getAtividade(empresaId: string, id: string, atividadeId: string, escopo: Parameters<typeof filtroEscopo>[0]) {
  return prisma.atividadeOs.findFirst({
    where: { id: atividadeId, ordemServicoId: id, empresaId, ...filtroEscopo(escopo) },
    select: { id: true },
  });
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  if (!(await getAtividade(empresaId, id, atividadeId, atorDaSessao(session).escopo))) {
    return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  }

  const itens = await prisma.atividadeEquipamento.findMany({
    where: { atividadeId },
    select: equipSelect,
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
  });
  return NextResponse.json(itens);
}

/** A26: `refazer`, os que entram de novo de propósito (já atendidos, ou em aberto, em outra atividade da OS) */
const postSchema = z.object({ equipamentoIds: z.array(z.string().min(1)).min(1).max(200), refazer: z.array(z.string().min(1)).max(200).optional() });

/**
 * Vincula equipamentos (escolhidos na lista da unidade) à atividade — na montagem da OS ou durante a
 * execução (por isso também com "concluir", como o técnico em campo). Só do cliente da OS e ativos.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const ctx = await contextoExecucao(id, atividadeId);
  if (!ctx.ok) return ctx.resposta;

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  const r = await vincularEquipamentos(ctx, parsed.data.equipamentoIds, { refazer: parsed.data.refazer });
  // A26: a recusa por equipamento já atendido traz os conflitos (a tela oferece "Atender de novo")
  if (!r.ok) return NextResponse.json({ erro: r.erro, ...r.extra }, { status: r.status });

  const itens = await prisma.atividadeEquipamento.findMany({
    where: { atividadeId },
    select: equipSelect,
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
  });
  return NextResponse.json(itens, { status: 201 });
}
