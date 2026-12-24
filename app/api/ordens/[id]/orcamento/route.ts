import { NextRequest, NextResponse } from "next/server";
import { conferirCatalogoDoCliente } from "@/lib/precos/catalogo-cliente-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { osDaEmpresa } from "@/lib/os-server";
import { respostaRefEmpresa } from "@/lib/ref-empresa";
import { itemOsSchema } from "@/lib/validations";
import { criarItemOs, fixarCustosDosMateriaisOs, INCLUIR_ITEM_OS, prepararItemOsConferido, regraDaOs } from "@/lib/os/materiais-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { semCustoNosItensOs } from "@/lib/os/custo";
import { travaDasLinhasDaOs } from "@/lib/os/trava-edicao-server";
import { verificarItemDaOs } from "@/lib/precos/trava-tabela-server";
import { textoDaTrilha } from "@/lib/precos/trava-tabela";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { plural } from "@/lib/texto/plural";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/ordens/[id]/orcamento — item da OS sem orçamento. Linha livre (como sempre: descrição, qtd, unitário),
 * serviço ou produto do catálogo e, no serviço com composição (E3.3b), o snapshot dos materiais: o item vale base +
 * ajuste dos inclusos (ou o manual) e cada peça vira um item PRODUTO derivado, cobrado à parte. Sem baixa (E4).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  if (!(await osDaEmpresa(id, empresaId))) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  // Registro fechado (OS assinada pelo cliente, faturada ou com nota): não entra linha nova
  const fechada = await travaDasLinhasDaOs(id);
  if (fechada) return NextResponse.json({ erro: fechada }, { status: 400 });
  const body = await req.json();
  const parsed = itemOsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  // Custo na OS: o custo dos materiais é decidido aqui (custo médio), nunca o que veio do navegador
  await fixarCustosDosMateriaisOs(empresaId, null, parsed.data.materiais);
  let prep;
  // Item lançado depois de concluída a OS já foi feito: nasce executado, como os que a conclusão marca
  // (lib/execucao/itens-ao-concluir). "desmarcar" na linha corrige.
  let concluida = false;
  // "Orçamento E2": a regra de cobrança dos materiais da OS (fixada aqui se ainda não tinha e o item tem materiais)
  const regra = await regraDaOs(id, empresaId, !!parsed.data.materiais?.length);
  try {
    // Anotações 03/12: linha NOVA com serviço/produto exclusivo da tabela de preço de outro cliente não entra
    const os = await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { clienteId: true, status: true } });
    concluida = os?.status === "CONCLUIDA";
    await conferirCatalogoDoCliente(empresaId, os?.clienteId, { servicoIds: [parsed.data.servicoId], produtoIds: [parsed.data.produtoId] });
    prep = await prepararItemOsConferido(empresaId, parsed.data, regra);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // Preço que veio da tabela do cliente: travado (só com a permissão e o motivo — lib/precos/trava-tabela)
  const trava = await verificarItemDaOs({ user: session.user!, empresaId, osId: id, item: { ...parsed.data, ...prep }, motivo: parsed.data.motivoPrecoTabela });
  if (!trava.veredito.ok) return NextResponse.json({ erro: trava.veredito.erro, precoTabela: true }, { status: trava.veredito.status });
  const criado = await prisma.$transaction(async (tx) => {
    const item = await criarItemOs(tx, id, prep, concluida ? { executado: true, executadoEm: new Date() } : {});
    if (trava.alteracoes.length && trava.veredito.ok && trava.veredito.motivo)
      await tx.osHistorico.create({ data: { ordemServicoId: id, usuarioId: session.user!.id, acao: "Preço de tabela alterado", detalhes: textoDaTrilha(trava.alteracoes, trava.veredito.motivo).slice(0, 500) } });
    await tx.osHistorico.create({
      data: { ordemServicoId: id, usuarioId: session.user!.id, acao: "Item de orçamento adicionado", detalhes: prep.pecas.length ? `${prep.descricao} (+ ${plural(prep.pecas.length, "peça", "peças")} à parte)` : prep.descricao },
    });
    return item;
  });
  const item = await prisma.osItemOrcamento.findUnique({ where: { id: criado.id }, include: INCLUIR_ITEM_OS });
  const pecas = await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: id, material: { osItemId: criado.id } }, orderBy: { ordem: "asc" }, include: INCLUIR_ITEM_OS });
  // Sem permissão de ver custo, a resposta não traz o custo dos materiais (a chave some)
  const ver = usuarioVeCustoDeCompra(session.user);
  const [itemSaida] = item && !ver ? semCustoNosItensOs([item]) : [item];
  return NextResponse.json({ ...itemSaida, pecas: ver ? pecas : semCustoNosItensOs(pecas) }, { status: 201 });
}
