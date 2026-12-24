import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { espelharVeiculoModelo } from "@/lib/formularios/checklist-novo";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { checklistTemplateEditarSchema } from "@/lib/validations";
import { mesmoConteudo, planejarFilhos } from "@/lib/sincronizar-filhos";
import { motivoNaoInativarModeloChecklist } from "@/lib/cadastros/regras-arquivar";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["configuracoes", "visualizar"], ["veiculos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const template = await prisma.checklistTemplate.findFirst({
    where: { id, empresaId },
    include: { itens: { where: { ativo: true }, orderBy: { ordem: "asc" } } },
  });
  if (!template) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(template);
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["configuracoes", "gerenciar"], ["veiculos", "gerenciar"]]);
  if (guard.erro) return guard.resposta;
  // FR 13: com a Frota desligada, nem quem gerencia Configurações cria ou muda modelo/config do checklist
  const semFrota = await exigirModuloNaApi(guard.session.user!.empresaId, "veiculos");
  if (semFrota) return semFrota;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const existente = await prisma.checklistTemplate.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  // Edição parcial: só muda o que veio no corpo
  const parsed = checklistTemplateEditarSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const { itens, ...rest } = parsed.data;

  // Itens: atualiza os existentes, cria os novos e INATIVA os removidos (nunca apaga — checklists
  // já preenchidos apontam para eles e o histórico do veículo tem que continuar inteiro).
  // Item JÁ usado em checklist preenchido cujo texto/tipo/opções mudou ganha nova versão.
  const plano = itens
    ? planejarFilhos(
      await prisma.checklistItemTemplate.findMany({
        where: { templateId: id },
        select: { id: true, ativo: true, categoria: true, descricao: true, tipo: true, opcoes: true, _count: { select: { itensPreenchidos: true } } },
      }),
      itens.map((it, idx) => ({ ...it, ordem: it.ordem || idx })),
      {
        versionar: (e, it) => e._count.itensPreenchidos > 0
          && (e.categoria !== it.categoria || e.descricao !== it.descricao || e.tipo !== it.tipo || !mesmoConteudo(e.opcoes, it.opcoes)),
      },
    )
    : null;
  if (plano?.invalidos.length) return NextResponse.json({ erro: "Item inválido (não pertence a este checklist)." }, { status: 400 });

  const template = await prisma.$transaction(async (tx) => {
    if (plano) {
      if (plano.inativar.length) await tx.checklistItemTemplate.updateMany({ where: { id: { in: plano.inativar }, templateId: id }, data: { ativo: false } });
      for (const { id: itemId, ...it } of plano.atualizar) await tx.checklistItemTemplate.update({ where: { id: itemId }, data: { ...it, ativo: true } });
      for (const it of plano.criar) await tx.checklistItemTemplate.create({ data: { ...it, templateId: id, ativo: true } });
    }
    const t = await tx.checklistTemplate.update({
      where: { id },
      data: Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)),
      include: { itens: { where: { ativo: true }, orderBy: { ordem: "asc" } } },
    });
    await espelharVeiculoModelo(tx, empresaId, id);
    return t;
  });

  return NextResponse.json(template);
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["configuracoes", "gerenciar"], ["veiculos", "gerenciar"]]);
  if (guard.erro) return guard.resposta;
  // FR 13: com a Frota desligada, nem quem gerencia Configurações cria ou muda modelo/config do checklist
  const semFrota = await exigirModuloNaApi(guard.session.user!.empresaId, "veiculos");
  if (semFrota) return semFrota;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const existente = await prisma.checklistTemplate.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  // O modelo do checklist diário obrigatório não sai: o app do técnico exige que ele esteja ativo
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { checklistDiarioAtivo: true, checklistDiarioTemplateId: true } });
  const motivo = motivoNaoInativarModeloChecklist(id, cfg);
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });

  await prisma.checklistTemplate.update({ where: { id }, data: { ativo: false } });
  await espelharVeiculoModelo(prisma, empresaId, id);
  return NextResponse.json({ ok: true });
}
