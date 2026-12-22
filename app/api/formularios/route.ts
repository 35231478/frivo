import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { formularioCriarSchema as formularioSchema } from "@/lib/formulario-schema";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  // Por padrão só os ativos (é o que os seletores usam); ?inativos=1 devolve os arquivados (aba "Arquivados")
  const inativos = searchParams.get("inativos") === "1";

  const formularios = await prisma.formularioTemplate.findMany({
    where: { empresaId, ativo: !inativos },
    // CF-02: o "Tipo de OS vinculado" (tipoOsId) não decide nada e saiu da tela: a lista não filtra nem traz por ele
    include: {
      campos: { where: { ativo: true }, orderBy: { ordem: "asc" } }, // removidos na edição ficam só no histórico
    },
    orderBy: { nome: "asc" },
  });

  return NextResponse.json(formularios);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const body = await req.json();
  const parsed = formularioSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos" }, { status: 400 });

  const { campos, tipoOsId, ...resto } = parsed.data;
  try { await validarRefEmpresa("tipoOs", tipoOsId, empresaId, "Tipo de OS"); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  const formulario = await prisma.formularioTemplate.create({
    data: {
      ...resto,
      empresaId,
      tipoOsId: tipoOsId || null,
      campos: campos ? { create: campos.map(({ id: _id, pontos, ...c }) => ({ ...c, ...(pontos ? { pontos } : {}) })) } : undefined,
    },
    include: { campos: { orderBy: { ordem: "asc" } } },
  });

  return NextResponse.json(formulario, { status: 201 });
}
