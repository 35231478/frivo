import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { formularioCriarSchema as formularioSchema } from "@/lib/formulario-schema";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { SELECT_CONDICOES } from "@/lib/formularios/condicoes-server";
import { criarFormulario } from "@/lib/formularios/criar-server";

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  // Por padrão só os ativos (é o que os seletores usam); ?inativos=1 devolve os arquivados (aba "Arquivados")
  const inativos = searchParams.get("inativos") === "1";

  const formularios = await prisma.formularioTemplate.findMany({
    // Cópia do legado (prisma/sql/2027-07-01_formularios_copia/): o checklist de equipamento e o de veículo
    // copiados ficam fora até a troca de cada tela, para não aparecerem em dois lugares
    where: { empresaId, ativo: !inativos, origemLegado: null },
    // CF-02: o "Tipo de OS vinculado" (tipoOsId) não decide nada e saiu da tela: a lista não filtra nem traz por ele
    include: {
      // removidos na edição ficam só no histórico
      campos: { where: { ativo: true }, orderBy: { ordem: "asc" }, include: { condicoes: SELECT_CONDICOES } },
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
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  const { campos, tipoOsId, ...resto } = parsed.data;
  try { await validarRefEmpresa("tipoOs", tipoOsId, empresaId, "Tipo de OS"); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  const formulario = await prisma.$transaction((tx) => criarFormulario(tx, { empresaId, usuarioId: session.user!.id }, { ...resto, tipoOsId: tipoOsId || null }, campos ?? []));

  return NextResponse.json(formulario, { status: 201 });
}
