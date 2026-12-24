import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { Prisma } from "@prisma/client";
import { formularioEditarSchema } from "@/lib/formulario-schema";
import { respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { mesmoConteudo, planejarFilhos } from "@/lib/sincronizar-filhos";
import { SELECT_CONDICOES, comChave, gravarCondicoes } from "@/lib/formularios/condicoes-server";
import { mudancaDasPerguntas, mudancasGerais } from "@/lib/formularios/historico";
import { registrarHistorico } from "@/lib/formularios/historico-server";

type Params = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const existente = await prisma.formularioTemplate.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Formulário não encontrado. Atualize a página." }, { status: 404 });

  // Só os campos do formulário (empresaId e afins do corpo são descartados) e edição parcial
  const parsed = formularioEditarSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const { campos: camposCorpo, tipoOsId, ...resto } = parsed.data;
  const campos = camposCorpo ? comChave(camposCorpo) : undefined;
  try { await validarRefEmpresa("tipoOs", tipoOsId, empresaId, "Tipo de OS"); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // Campos: atualiza os existentes, cria os novos e INATIVA os removidos (nunca apaga — as
  // respostas de atividades antigas apontam para eles e o histórico tem que continuar inteiro).
  // Campo JÁ respondido cuja pergunta/tipo/opções mudou ganha nova versão (o antigo fica inativo).
  const plano = campos
    ? planejarFilhos(
      await prisma.formularioCampo.findMany({
        where: { formularioId: id },
        select: { id: true, ativo: true, label: true, tipo: true, opcoes: true, _count: { select: { respostas: true, respostasEquipamento: true } } },
      }),
      campos,
      {
        versionar: (e, c) => e._count.respostas + e._count.respostasEquipamento > 0
          && (e.label !== c.label || e.tipo !== c.tipo || !mesmoConteudo(e.opcoes, c.opcoes)),
      },
    )
    : null;
  if (plano?.invalidos.length) return NextResponse.json({ erro: "Campo inválido (não pertence a este formulário)." }, { status: 400 });
  const dadosCampo = (c: NonNullable<typeof campos>[number]) => ({
    label: c.label, tipo: c.tipo, obrigatorio: c.obrigatorio ?? false, ordem: c.ordem ?? 0,
    // a descrição só muda quando vem no corpo; mudar só a descrição não versiona a pergunta
    ...(c.descricao !== undefined ? { descricao: c.descricao } : {}),
    opcoes: c.opcoes ?? Prisma.DbNull,
    // os pontos só mudam quando vêm no corpo (o construtor antigo não manda: ficam como estão)
    ...(c.pontos !== undefined ? { pontos: c.pontos ?? Prisma.DbNull } : {}),
  });

  // as perguntas como estavam, para o histórico
  const perguntasAntes = campos
    ? await prisma.formularioCampo.findMany({ where: { formularioId: id, ativo: true }, orderBy: { ordem: "asc" }, select: { label: true, tipo: true, obrigatorio: true } })
    : null;

  const atualizado = await prisma.$transaction(async (tx) => {
    if (plano && campos) {
      const idDaChave = new Map<string, string>();
      if (plano.inativar.length) await tx.formularioCampo.updateMany({ where: { id: { in: plano.inativar }, formularioId: id }, data: { ativo: false } });
      for (const c of plano.atualizar) { await tx.formularioCampo.update({ where: { id: c.id }, data: { ...dadosCampo(c), ativo: true } }); idDaChave.set(c.chave, c.id); }
      for (const c of plano.criar) { const n = await tx.formularioCampo.create({ data: { ...dadosCampo(c), formularioId: id, ativo: true }, select: { id: true } }); idDaChave.set(c.chave, n.id); }
      await gravarCondicoes(tx, id, campos, idDaChave);
    }
    const salvo = await tx.formularioTemplate.update({
      where: { id },
      data: {
        ...Object.fromEntries(Object.entries(resto).filter(([, v]) => v !== undefined)),
        // Arquivar (ativo: false) guarda quando; desarquivar limpa
        ...(resto.ativo !== undefined && { arquivadoEm: resto.ativo ? null : (existente.arquivadoEm ?? new Date()) }),
        ...(tipoOsId !== undefined && { tipoOsId: tipoOsId || null }),
      },
      include: {
        campos: { where: { ativo: true }, orderBy: { ordem: "asc" }, include: { condicoes: SELECT_CONDICOES } },
        tipoOs: { select: { id: true, nome: true, cor: true } },
      },
    });
    await registrarHistorico(tx, { empresaId, formularioId: id, usuarioId: session.user!.id }, [
      ...mudancasGerais(
        { nome: existente.nome, descricao: existente.descricao, visibilidade: existente.visibilidade, avaliado: existente.avaliado, ativo: existente.ativo },
        { nome: resto.nome, descricao: resto.descricao, visibilidade: resto.visibilidade, avaliado: resto.avaliado, ativo: resto.ativo },
      ),
      perguntasAntes ? mudancaDasPerguntas(perguntasAntes, salvo.campos) : null,
    ]);
    return salvo;
  });

  return NextResponse.json(atualizado);
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const existente = await prisma.formularioTemplate.findFirst({ where: { id, empresaId } });
  if (!existente) return NextResponse.json({ erro: "Formulário não encontrado. Atualize a página." }, { status: 404 });

  await prisma.$transaction(async (tx) => {
    await tx.formularioTemplate.update({ where: { id }, data: { ativo: false, arquivadoEm: existente.arquivadoEm ?? new Date() } });
    if (existente.ativo) await registrarHistorico(tx, { empresaId, formularioId: id, usuarioId: session.user!.id }, [{ acao: "arquivado", descricao: "arquivou o formulário" }]);
  });
  return NextResponse.json({ ok: true });
}
