import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { prisma } from "@/lib/prisma";
import { formulariosDaOs } from "@/lib/os/formularios-server";

type Params = { params: Promise<{ id: string }> };

/**
 * OS igual ao Field, parte 3: GET — os formulários da OS para a aba Formulários (lib/os/formularios-server).
 * Só leitura, com as travas de ler a OS: ordens.visualizar, "ver só os próprios" e o modo técnico (só as atividades
 * dele).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;
  if (!(await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true } })))
    return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  const formularios = await formulariosDaOs(empresaId, id, filtroEscopo(escopoDaSessao(guard.session)));
  return NextResponse.json({ formularios });
}
