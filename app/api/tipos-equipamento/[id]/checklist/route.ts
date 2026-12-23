import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { espelharChecklistDoTipo } from "@/lib/formularios/checklist-novo";
import { exigirPermissao } from "@/lib/permissoes-server";
import { checklistSugerido } from "@/lib/checklist/padrao";
import { checklistSchema, planejarChecklist, tipoDoItem } from "@/lib/checklist/tipo";
import { grandezaDoItem } from "@/lib/checklist/faixas";
import { NOME_GERAL } from "@/lib/checklist/modelos";

const n = (d: { toNumber(): number } | null) => (d === null ? null : d.toNumber());

type Params = { params: Promise<{ id: string }> };

/**
 * O modelo pedido na tela (?modelo=): "geral" (ou vazio) = o checklist geral (itens sem modelo); senão, um modelo extra
 * DESTE tipo e DESTA empresa (D10). Inválido = null.
 */
async function modeloDaTela(empresaId: string, tipoId: string, req: NextRequest): Promise<{ id: string | null } | null> {
  const m = req.nextUrl.searchParams.get("modelo");
  if (!m || m === "geral") return { id: null };
  const achado = await prisma.checklistModelo.findFirst({ where: { id: m, empresaId, tipoEquipamentoId: tipoId }, select: { id: true } });
  return achado ? { id: achado.id } : null;
}

/** O checklist do tipo (itens ativos do modelo, na ordem) + os modelos (D10) + a sugestão para quando o geral está vazio. */
async function carregar(empresaId: string, id: string, modeloId: string | null = null) {
  const tipo = await prisma.tipoEquipamentoCustom.findFirst({ where: { id, empresaId }, select: { id: true, nome: true, chaveEnum: true, ativo: true } });
  if (!tipo) return null;
  const [modelos, tiposOs, geral] = await Promise.all([
    prisma.checklistModelo.findMany({
      where: { empresaId, tipoEquipamentoId: id }, orderBy: [{ ativo: "desc" }, { criadoEm: "asc" }],
      select: { id: true, nome: true, tiposOsIds: true, ativo: true, _count: { select: { itens: { where: { ativo: true } } } } },
    }),
    prisma.tipoOs.findMany({ where: { empresaId }, orderBy: [{ ativo: "desc" }, { nome: "asc" }], select: { id: true, nome: true, ativo: true } }),
    prisma.checklistTipoItem.count({ where: { tipoEquipamentoId: id, ativo: true, modeloId: null } }),
  ]);
  const itens = await prisma.checklistTipoItem.findMany({
    where: { tipoEquipamentoId: id, ativo: true, modeloId },
    orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }],
    select: {
      id: true, texto: true, tipoResposta: true, formatoResposta: true, unidade: true, pedirFoto: true, pedirObservacao: true, ordem: true, grandeza: true, valorMin: true, valorMax: true,
      _count: { select: { respostas: true } },
    },
  });
  return {
    tipo,
    modeloId,
    modelos: [
      { id: null, nome: NOME_GERAL, tiposOsIds: [] as string[], ativo: true, itens: geral },
      ...modelos.map(({ _count, ...m }) => ({ ...m, itens: _count.itens })),
    ],
    tiposOs,
    // A grandeza dos itens antigos vem do texto ("Pressão de sucção" → SUCCAO): a tela já mostra e grava ao salvar
    // T2 (12): o texto longo sai como o terceiro tipo de resposta (no banco, o formato ao lado do enum)
    itens: itens.map(({ _count, valorMin, valorMax, formatoResposta, ...i }) => ({ ...i, tipoResposta: tipoDoItem({ tipoResposta: i.tipoResposta, formatoResposta }), grandeza: grandezaDoItem(i), valorMin: n(valorMin), valorMax: n(valorMax), respostas: _count.respostas })),
    // A sugestão de fábrica é só para o checklist geral (um modelo extra começa vazio ou com a cópia do geral)
    sugestao: modeloId ? [] : checklistSugerido(tipo.chaveEnum).map((i) => ({
      texto: i.texto, pedirFoto: !!i.pedirFoto, pedirObservacao: !!i.pedirObservacao, tipoResposta: i.tipoResposta ?? "OK_ATENCAO_NA", unidade: i.unidade ?? null,
      grandeza: grandezaDoItem({ texto: i.texto, tipoResposta: i.tipoResposta ?? "OK_ATENCAO_NA" }), valorMin: null, valorMax: null,
    })),
  };
}

export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const modelo = await modeloDaTela(empresaId, id, req);
  if (!modelo) return NextResponse.json({ erro: "Modelo de checklist não encontrado. Atualize a página." }, { status: 404 });
  const dados = await carregar(empresaId, id, modelo.id);
  if (!dados) return NextResponse.json({ erro: "Tipo de equipamento não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(dados);
}

/**
 * Grava o checklist inteiro (a lista na ordem da tela): atualiza os itens que mudaram, cria os novos
 * e INATIVA os que saíram — nada é apagado, as respostas antigas continuam no histórico.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;

  const tipo = await prisma.tipoEquipamentoCustom.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!tipo) return NextResponse.json({ erro: "Tipo de equipamento não encontrado. Atualize a página." }, { status: 404 });
  const modelo = await modeloDaTela(empresaId, id, req);
  if (!modelo) return NextResponse.json({ erro: "Modelo de checklist não encontrado. Atualize a página." }, { status: 404 });
  const modeloId = modelo.id;

  const parsed = checklistSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  const atuais = await prisma.checklistTipoItem.findMany({
    where: { tipoEquipamentoId: id, ativo: true, modeloId },
    select: { id: true, texto: true, pedirFoto: true, pedirObservacao: true, ordem: true, tipoResposta: true, formatoResposta: true, unidade: true, grandeza: true, valorMin: true, valorMax: true },
  });
  const r = planejarChecklist(atuais.map(({ formatoResposta, ...a }) => ({ ...a, tipoResposta: tipoDoItem({ tipoResposta: a.tipoResposta, formatoResposta }), valorMin: n(a.valorMin), valorMax: n(a.valorMax) })), parsed.data.itens);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 });

  const { plano } = r;
  await prisma.$transaction(async (tx) => {
    for (const { id: itemId, ...dados } of plano.atualizar) await tx.checklistTipoItem.update({ where: { id: itemId }, data: dados });
    if (plano.criar.length) await tx.checklistTipoItem.createMany({ data: plano.criar.map((c) => ({ ...c, empresaId, tipoEquipamentoId: id, modeloId })) });
    if (plano.inativar.length) await tx.checklistTipoItem.updateMany({ where: { id: { in: plano.inativar }, tipoEquipamentoId: id, modeloId }, data: { ativo: false } });
    // Formulários, modelo único: com a cópia feita, as perguntas do tipo se refazem no modelo novo
    await espelharChecklistDoTipo(tx, empresaId, id);
  });
  return NextResponse.json(await carregar(empresaId, id, modeloId));
}
