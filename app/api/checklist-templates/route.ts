import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { espelharVeiculoModelo } from "@/lib/formularios/checklist-novo";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { checklistTemplateSchema } from "@/lib/validations";

export async function GET() {
  const guard = await exigirAlgumaPermissao([["configuracoes", "visualizar"], ["veiculos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const templates = await prisma.checklistTemplate.findMany({
    where: { empresaId },
    // Só itens ativos (os removidos na edição ficam no banco para o histórico dos checklists preenchidos)
    include: { itens: { where: { ativo: true }, orderBy: { ordem: "asc" } }, _count: { select: { itens: { where: { ativo: true } }, preenchidos: true } } },
    orderBy: { nome: "asc" },
  });

  return NextResponse.json(templates);
}

export async function POST(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["configuracoes", "gerenciar"], ["veiculos", "gerenciar"]]);
  if (guard.erro) return guard.resposta;
  // FR 13: com a Frota desligada, nem quem gerencia Configurações cria ou muda modelo/config do checklist
  const semFrota = await exigirModuloNaApi(guard.session.user!.empresaId, "veiculos");
  if (semFrota) return semFrota;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const body = await req.json();
  const parsed = checklistTemplateSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const { itens, ...rest } = parsed.data;
  const template = await prisma.checklistTemplate.create({
    data: {
      ...rest,
      empresaId,
      itens: { create: itens.map(({ id: _id, ...it }, idx) => ({ ...it, ordem: it.ordem || idx })) },
    },
    include: { itens: { orderBy: { ordem: "asc" } } },
  });
  // Formulários, modelo único: com a cópia feita, o modelo vai também para o modelo novo
  await espelharVeiculoModelo(prisma, empresaId, template.id);

  return NextResponse.json(template, { status: 201 });
}
