import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

const corpoSchema = z.object({ arquivar: z.boolean() }).strict();

/**
 * OS igual ao Field, parte 2: PUT { arquivar } — arquiva (true) ou desarquiva (false) a atividade.
 * Arquivar só tira a atividade da lista da OS (o filtro "Arquivadas" mostra): o status, a execução, os relatórios e o
 * desempenho não mudam. Fica no histórico da OS.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { empresaId, id: usuarioId } = guard.session.user;
  const atividade = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ordemServicoId: id, empresaId }, select: { id: true, titulo: true, arquivadaEm: true } });
  if (!atividade) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  const { arquivar } = corpo.data;
  // já está como pedido: responde o que está gravado, sem histórico repetido
  if (arquivar === !!atividade.arquivadaEm) return NextResponse.json({ id: atividade.id, arquivadaEm: atividade.arquivadaEm });
  const gravada = await prisma.$transaction(async (tx) => {
    const a = await tx.atividadeOs.update({
      where: { id: atividadeId },
      data: arquivar ? { arquivadaEm: new Date(), arquivadaPorId: usuarioId } : { arquivadaEm: null, arquivadaPorId: null },
      select: { id: true, arquivadaEm: true },
    });
    await tx.osHistorico.create({
      data: { ordemServicoId: id, usuarioId, acao: arquivar ? "Atividade arquivada" : "Atividade desarquivada", detalhes: `"${atividade.titulo}"` },
    });
    return a;
  });
  return NextResponse.json(gravada);
}
