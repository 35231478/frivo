import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { formularioCriarSchema as formularioSchema } from "@/lib/formulario-schema";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { SELECT_CONDICOES, comChave, gravarCondicoes } from "@/lib/formularios/condicoes-server";
import { linhasDasPerguntas } from "@/lib/formularios/historico";
import { registrarHistorico } from "@/lib/formularios/historico-server";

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
  const enviados = comChave(campos ?? []);
  const formulario = await prisma.$transaction(async (tx) => {
    const f = await tx.formularioTemplate.create({ data: { ...resto, empresaId, tipoOsId: tipoOsId || null } });
    // um a um, para saber o id de cada chave (a condição de uma pergunta aponta para outra)
    const idDaChave = new Map<string, string>();
    for (const { id: _id, chave, condicao: _c, pontos, ...c } of enviados) {
      const criado = await tx.formularioCampo.create({ data: { ...c, ...(pontos ? { pontos } : {}), formularioId: f.id }, select: { id: true } });
      idDaChave.set(chave, criado.id);
    }
    await gravarCondicoes(tx, f.id, enviados, idDaChave);
    await registrarHistorico(tx, { empresaId, formularioId: f.id, usuarioId: session.user!.id }, [
      { acao: "criado", descricao: "criou o formulário", depois: linhasDasPerguntas([...enviados].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((c) => ({ label: c.label, tipo: c.tipo, obrigatorio: c.obrigatorio ?? false }))) },
    ]);
    return tx.formularioTemplate.findUniqueOrThrow({
      where: { id: f.id },
      include: { campos: { orderBy: { ordem: "asc" }, include: { condicoes: SELECT_CONDICOES } } },
    });
  });

  return NextResponse.json(formulario, { status: 201 });
}
