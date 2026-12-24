import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { espelharChecklistDoTipo } from "@/lib/formularios/checklist-novo";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modeloSchema } from "@/lib/checklist/modelos";
import { validarTiposDoModelo } from "@/lib/checklist/modelos-rotas";
import { listaPronta, SERVICOS_PRONTOS } from "@/lib/checklist/prontos";
import { paraBanco } from "@/lib/checklist/tipo";

type Params = { params: Promise<{ id: string }> };

const criarSchema = modeloSchema.extend({ copiarDoGeral: z.boolean().optional(), pronto: z.enum(SERVICOS_PRONTOS).optional() });

/**
 * D10 — cria um modelo extra do checklist deste tipo de equipamento ("Vale para os tipos de OS…"). Começa vazio, ou
 * com uma CÓPIA dos itens do checklist geral (para enxugar: a corretiva com um checklist curto), ou com a LISTA PRONTA
 * do serviço (lib/checklist/prontos).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const tipo = await prisma.tipoEquipamentoCustom.findFirst({ where: { id, empresaId }, select: { id: true, chaveEnum: true } });
  if (!tipo) return NextResponse.json({ erro: "Tipo de equipamento não encontrado. Atualize a página." }, { status: 404 });

  const parsed = criarSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { nome, tiposOsIds, copiarDoGeral, pronto } = parsed.data;
  const invalido = await validarTiposDoModelo(empresaId, id, tiposOsIds);
  if (invalido) return NextResponse.json({ erro: invalido }, { status: 400 });

  const modelo = await prisma.$transaction(async (tx) => {
    const m = await tx.checklistModelo.create({ data: { empresaId, tipoEquipamentoId: id, nome, tiposOsIds: [...new Set(tiposOsIds)] }, select: { id: true } });
    if (pronto) {
      const itens = listaPronta(pronto, tipo.chaveEnum);
      await tx.checklistTipoItem.createMany({ data: itens.map((i, n) => ({ ...i, ...paraBanco(i.tipoResposta), ordem: n + 1, empresaId, tipoEquipamentoId: id, modeloId: m.id })) });
    } else if (copiarDoGeral) {
      const geral = await tx.checklistTipoItem.findMany({
        where: { tipoEquipamentoId: id, empresaId, ativo: true, modeloId: null }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }],
        select: { texto: true, tipoResposta: true, formatoResposta: true, pedirFoto: true, pedirObservacao: true, unidade: true, grandeza: true, valorMin: true, valorMax: true, ordem: true },
      });
      if (geral.length) await tx.checklistTipoItem.createMany({ data: geral.map((i) => ({ ...i, empresaId, tipoEquipamentoId: id, modeloId: m.id })) });
    }
    await espelharChecklistDoTipo(tx, empresaId, id);
    return m;
  });
  return NextResponse.json({ id: modelo.id }, { status: 201 });
}
