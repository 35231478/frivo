import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { itemCronogramaSchema } from "@/lib/pmoc-cronograma";
import { carregarCronograma, lerCronograma } from "@/lib/pmoc-cronograma-server";
import { levarExecutorAsFuturas, textoTroca, trocaDoPedido } from "@/lib/pmoc-executor-futuras-server";
import { atorDoCronograma, dadosDoItem, gerarAoSalvar, planoEditavel, validarExecutorDoItem, validarItem } from "@/lib/pmoc-cronograma-rotas";
import { erroDeValidacao } from "@/lib/forms/erros-server";

type Params = { params: Promise<{ id: string; itemId: string }> };

const itemDoPlano = (pmocId: string, itemId: string) => prisma.pmocCronograma.findFirst({ where: { id: itemId, pmocId, ativo: true }, select: { id: true, fimSemana: true, tipoOsId: true, tecnicoId: true, equipeId: true, _count: { select: { execucoes: true } } } });
const NAO_ENCONTRADO = () => NextResponse.json({ erro: "Item do cronograma não encontrado. Atualize a página." }, { status: 404 });

/** Edita um item. As OS que passarem a faltar são geradas; mudar datas das já geradas é o "Reagendar atividades". */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, itemId } = await params;
  const { pmoc, erro } = await planoEditavel(id, empresaId);
  if (erro) return erro;
  const atual = await itemDoPlano(id, itemId);
  if (!atual) return NAO_ENCONTRADO();

  const corpo = await req.json().catch(() => ({}));
  const parsed = itemCronogramaSchema.safeParse(corpo);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const invalido = await validarItem(pmoc!, empresaId, parsed.data);
  if (invalido) return NextResponse.json({ erro: invalido }, { status: 400 });
  const executorInvalido = await validarExecutorDoItem(empresaId, parsed.data, pmoc, atual);
  if (executorInvalido) return executorInvalido;

  // D-19: a caixa "Levar para as N OS futuras não iniciadas" — quem executava ANTES de gravar o item
  const trocou = parsed.data.tecnicoId !== undefined && ((parsed.data.tecnicoId ?? null) !== atual.tecnicoId || (parsed.data.equipeId ?? null) !== atual.equipeId);
  const plano = corpo?.levarExecutor === true && trocou ? await carregarCronograma(prisma, id, empresaId) : null;
  const troca = plano ? trocaDoPedido(plano, itemId, { tecnicoId: parsed.data.tecnicoId ?? null, equipeId: parsed.data.equipeId ?? null }) : null;

  await prisma.pmocCronograma.update({ where: { id: itemId }, data: dadosDoItem(parsed.data, atual.fimSemana) });
  const gerado = await gerarAoSalvar(id, atorDoCronograma(guard.session));
  const levado = troca ? await levarExecutorAsFuturas(id, { empresaId, usuarioId: guard.session.user!.id! }, troca) : null;
  return NextResponse.json({ cronograma: await lerCronograma(id, empresaId), gerado, osExecutor: textoTroca(levado) });
}

/**
 * Exclui um item do cronograma. Item que já gerou OS não é apagado: fica inativo (o vínculo das OS
 * com o plano continua). As OS futuras dele só saem da agenda no "Reagendar atividades".
 */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, itemId } = await params;
  const { erro } = await planoEditavel(id, empresaId);
  if (erro) return erro;
  const item = await itemDoPlano(id, itemId);
  if (!item) return NAO_ENCONTRADO();
  if (item._count.execucoes) await prisma.pmocCronograma.update({ where: { id: itemId }, data: { ativo: false } });
  else await prisma.pmocCronograma.delete({ where: { id: itemId } });
  return NextResponse.json({ cronograma: await lerCronograma(id, empresaId) });
}
