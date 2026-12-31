import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { travarParaFaturar } from "@/lib/faturamento-os";
import { detalharRetencoes, ehMista, retencoesDaFatura, SELECT_ITEM_RETENCAO } from "@/lib/financeiro/retencao-por-servico";
import { retencoesHerdadas } from "@/lib/financeiro/retencoes-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { medicaoSchema } from "@/lib/validations";
import { calcularTotaisMedicao } from "@/lib/medicao-helpers";
import { totalDaLinhaDaFatura } from "@/lib/orcamentos/calculo";
import { exclusaoDaMedicao, motivoNaoExcluirMedicao, SELECT_EXCLUSAO_MEDICAO } from "@/lib/cadastros/regras-arquivar";
import { precosAnterioresDaMedicao, registrarPrecoDeTabelaNaFatura, verificarPrecoDeTabela } from "@/lib/precos/trava-tabela-server";
import { itensDaMedicaoParaTrava } from "@/lib/precos/trava-tabela";
import { competenciaJaCobrada } from "@/lib/faturamento/medicao-contrato-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { mudou } from "@/lib/auditoria/trilha";
import { rotuloMedicao, numeroFatura } from "@/lib/faturamento/fatura";
import { corpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { formatarMoeda } from "@/lib/utils";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const medicao = await prisma.medicao.findFirst({
    where: { id, empresaId },
    include: {
      cliente: true,
      contrato: { select: { id: true, numero: true } },
      itens: { orderBy: { ordem: "asc" } },
      nfs: { orderBy: { emitidaEm: "desc" } },
      contasReceber: true,
    },
  });
  if (!medicao) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(medicao);
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const lida = await prisma.medicao.findFirst({ where: { id, empresaId }, include: { itens: { orderBy: { ordem: "asc" }, select: SELECT_ITEM_RETENCAO } } });
  if (!lida) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const { itens: itensGravados, ...existente } = lida;
  if (existente.status !== "RASCUNHO") {
    return NextResponse.json({ erro: "Só é possível editar faturas em rascunho." }, { status: 400 });
  }

  const body = await req.json();
  const parsed = medicaoSchema.safeParse(body);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const data = parsed.data;
  // 35ª volta: a tela manda a versão que abriu. Se a fatura mudou depois, pergunta antes de gravar por cima: a lista de
  // itens vai inteira, e o item que outra pessoa incluiu sairia da cobrança sem ninguém ver
  const versao = typeof body?.versao === "string" ? body.versao : null;
  const mudouAntes = () => NextResponse.json(corpoMudou(null, [], [`Valor da fatura: ${formatarMoeda(Number(existente.valorLiquido))}`]), { status: 409 });
  if (versao && body.gravarPorCima !== true && versao !== existente.atualizadoEm.toISOString()) return mudouAntes();
  // Serviços/produtos do catálogo precisam ser da mesma empresa
  try {
    await Promise.all([
      // SEG-06: o cliente também é da empresa (como no POST); antes, outro CNPJ ia parar no PDF da medição
      validarRefEmpresa("cliente", data.clienteId, empresaId, "Cliente"),
      validarRefsEmpresa("servico", data.itens.map((i) => i.servicoId), empresaId, "Serviço"),
      validarRefsEmpresa("produto", data.itens.map((i) => i.produtoId), empresaId, "Produto"),
      validarRefsEmpresa("ordemServico", data.itens.map((i) => i.ordemServicoId), empresaId, "OS"),
      validarRefsEmpresa("orcamento", data.itens.map((i) => i.orcamentoId), empresaId, "Orçamento"),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // QA-50: a edição também não leva a medição para um mês do contrato que já está cobrado (a própria não conta)
  if (data.contratoId) {
    // Caçada FA-5: o contrato é do cliente da fatura (antes, o de outro cliente da empresa ocupava o mês dele)
    const ct = await prisma.contrato.findFirst({ where: { id: data.contratoId, empresaId, clienteId: data.clienteId }, select: { id: true } });
    if (!ct) return NextResponse.json({ erro: "Contrato inválido: escolha um contrato deste cliente." }, { status: 400 });
  }
  const jaCobrada = await competenciaJaCobrada(prisma, data, id);
  if (jaCobrada) return NextResponse.json({ erro: jaCobrada.erro, competenciaJaCobrada: true }, { status: 409 });
  // Preço de tabela travado (a mesma regra do orçamento e da OS): o preço já gravado na medição não pede de novo
  const trava = await verificarPrecoDeTabela({
    user: session.user!, empresaId, clienteId: data.clienteId, contratoId: data.contratoId || null, itens: itensDaMedicaoParaTrava(data.itens),
    anteriores: await precosAnterioresDaMedicao(id), motivo: data.motivoPrecoTabela,
  });
  if (!trava.veredito.ok) return NextResponse.json({ erro: trava.veredito.erro, precoTabela: true }, { status: trava.veredito.status });
  const motivoPrecoTabela = trava.veredito.motivo;
  // O item que já estava na fatura guarda o total gravado enquanto a quantidade e o unitário não mudam: o preço aprovado
  // no orçamento não é sempre quantidade × unitário (15 × 30,48 = 457,20, e o aprovado é 457,14)
  const antigos = new Map((await prisma.medicaoItem.findMany({ where: { medicaoId: id }, select: { id: true, ordemServicoId: true, orcamentoId: true, osItemId: true, quantidade: true, valorUnitario: true, valorTotal: true } })).map((a) => [a.id, a]));
  // Gravando por cima, o item que a outra pessoa removeu não volta: voltaria sem o vínculo com a OS, e ela seria cobrada de novo
  const removido = versao ? data.itens.find((it) => it.id && !antigos.has(it.id)) : undefined;
  if (removido) return NextResponse.json({ erro: `Outra pessoa removeu “${removido.descricao}” desta fatura. Atualize a página.` }, { status: 409 });
  const linhas = data.itens.map((it) => {
    const a = it.id ? antigos.get(it.id) : undefined;
    return { ...it, gravada: a ? { quantidade: Number(a.quantidade), valorUnitario: Number(a.valorUnitario), valorTotal: Number(a.valorTotal) } : null };
  });
  const totais = calcularTotaisMedicao(linhas, data.descontoValor, data.descontoPercent);
  // Retenções marcadas continuam as mesmas; o valor delas acompanha os serviços da nota (produto não entra na base)
  // Cada serviço com a sua retenção: refeita com os itens de agora, pela mesma conta da fatura nova
  const comTotal = linhas.map((i) => ({ ...i, valorTotal: totalDaLinhaDaFatura(i) }));
  const mista = ehMista(detalharRetencoes({ ...existente, itens: itensGravados }))
    ? await retencoesHerdadas(empresaId, { valorTotal: totais.valorTotal, valorLiquido: totais.valorLiquido, linhas: comTotal }, { clienteId: data.clienteId, contratoId: data.contratoId || null })
    : null;
  const retencoes = mista?.detalhe ?? retencoesDaFatura({ ...existente, ...totais, valorRetencoes: null, itens: comTotal.map((i) => ({ tipo: i.tipo, valorTotal: i.valorTotal })) });
  if (retencoes.liquido < 0) return NextResponse.json({ erro: "As retenções passam do novo valor. Ajuste as retenções antes." }, { status: 400 });

  // Caçada FA-1: o item que já estava na fatura guarda o vínculo com a OS, o orçamento e o material de campo (a tela não
  // manda esses campos). Antes, salvar o rascunho sem mudar nada os apagava: a OS e o material voltavam ao "A faturar"
  // e podiam ser cobrados de novo
  const itensComVinculo = linhas.map((it) => {
    const antigo = it.id ? antigos.get(it.id) : undefined;
    return antigo
      ? { ...it, ordemServicoId: antigo.ordemServicoId, orcamentoId: antigo.orcamentoId, osItemId: antigo.osItemId }
      : { ...it, ordemServicoId: it.ordemServicoId || null, orcamentoId: it.orcamentoId || null, osItemId: null };
  });

  const gravar = itensComVinculo.map((it, idx) => ({
    id: it.id && antigos.has(it.id) ? it.id : null,
    tipo: it.tipo,
    servicoId: it.servicoId || null,
    produtoId: it.produtoId || null,
    ordemServicoId: it.ordemServicoId,
    orcamentoId: it.orcamentoId,
    osItemId: it.osItemId,
    descricao: it.descricao,
    quantidade: it.quantidade,
    valorUnitario: it.valorUnitario,
    valorTotal: totalDaLinhaDaFatura(it),
    codigoMunicipal: it.codigoMunicipal || null,
    aliquotaISS: it.aliquotaISS ?? null,
    aliquotaPIS: it.aliquotaPIS ?? null,
    aliquotaCOFINS: it.aliquotaCOFINS ?? null,
    aliquotaCSLL: it.aliquotaCSLL ?? null,
    aliquotaIR: it.aliquotaIR ?? null,
    observacao: it.observacao ?? null,
    ordem: idx,
    ...mista?.itens[idx],
  }));
  const mantidos = gravar.flatMap((i) => (i.id ? [i.id] : []));

  // Trava (a/c): a edição não pode trazer OS/orçamento já faturado em OUTRA medição viva
  const r = await prisma.$transaction(async (tx) => {
    // Outra gravação entrou entre a leitura e a escrita: os itens lidos acima já não são os da fatura
    const [agora] = await tx.$queryRaw<{ atualizado_em: Date }[]>`SELECT atualizado_em FROM medicoes WHERE id = ${id} FOR UPDATE`;
    if (agora && agora.atualizado_em.getTime() !== existente.atualizadoEm.getTime()) return { mudou: true as const };
    // Caçada FA-6: ainda é rascunho AGORA (outra aba pode ter enviado ao cliente); a linha fica trancada até o fim
    const ainda = await tx.medicao.updateMany({ where: { id, empresaId, status: "RASCUNHO" }, data: { status: "RASCUNHO" } });
    if (ainda.count !== 1) return { conflito: "Esta fatura já saiu do rascunho (outra aba). Atualize a página." };
    const travadas = await travarParaFaturar(tx, {
      osIds: itensComVinculo.map((i) => i.ordemServicoId), orcamentoIds: itensComVinculo.map((i) => i.orcamentoId), ignorarMedicaoId: id,
    });
    const ja = [...travadas.os, ...travadas.orcamentos][0];
    if (ja) return { conflito: `Um item já está na fatura ${numeroFatura(ja.medicao.numero)}. Cancele-a antes de faturar de novo.` };
    // Caçada FA-4: o contrato trancado e a competência conferida de novo (a própria fatura não conta)
    if (data.contratoId) {
      await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${data.contratoId} FOR UPDATE`;
      const cobrada = await competenciaJaCobrada(tx, data, id);
      if (cobrada) return { conflito: cobrada.erro };
    }
    if (motivoPrecoTabela) {
      await registrarPrecoDeTabelaNaFatura(tx, { empresaId, usuarioId: session.user!.id, numero: existente.numero, avulsa: existente.avulsa, alteracoes: trava.alteracoes, motivo: motivoPrecoTabela });
    }
    const m = mudou("Valor", existente.valorLiquido, totais.valorLiquido, "moeda");
    if (m) await registrarTrilha({ empresaId, usuarioId: session.user!.id, grupo: "FATURA", acao: `Alterou a ${rotuloMedicao(existente)}`, mudancas: [m] }, tx);
    return { atualizada: await tx.medicao.update({
    where: { id },
    data: {
      clienteId: data.clienteId,
      contratoId: data.contratoId || null,
      tipo: data.tipo,
      mes: data.mes ?? null,
      ano: data.ano ?? null,
      descricao: data.descricao ?? null,
      observacao: data.observacao ?? null,
      valorTotal: totais.valorTotal,
      descontoValor: data.descontoValor,
      descontoPercent: data.descontoPercent,
      valorLiquido: totais.valorLiquido,
      ...mista?.campos, valorRetencoes: retencoes.total,
      // O item que continua guarda o id: outra aba aberta ainda o reconhece (e o vínculo com a OS e o material fica)
      itens: {
        deleteMany: { id: { notIn: mantidos } },
        update: gravar.flatMap(({ id: itemId, ...item }) => (itemId ? [{ where: { id: itemId }, data: item }] : [])),
        create: gravar.flatMap(({ id: itemId, ...item }) => (itemId ? [] : [item])),
      },
    },
    }) };
  }, { timeout: 20_000 });
  if ("mudou" in r) return mudouAntes();
  if ("conflito" in r) return NextResponse.json({ erro: r.conflito }, { status: 409 });
  return NextResponse.json(r.atualizada);
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.medicao.findFirst({ where: { id, empresaId }, select: SELECT_EXCLUSAO_MEDICAO });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  // D9: excluir de verdade só o rascunho que não gerou conta nem nota; o resto é documento e se cancela
  const motivo = motivoNaoExcluirMedicao(exclusaoDaMedicao(existente));
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });

  // Atômico: a mesma regra no DELETE (uma conta ou nota que nasceu neste instante segura a exclusão). Apaga a
  // medição e os itens dela (cascata); nada mais é apagado. Relatório ou execução da rotina que apontavam para
  // este rascunho continuam existindo, só sem o vínculo (a rotina já trata "a medição foi apagada")
  const r = await prisma.$transaction(async (tx) => {
    const era = await tx.medicao.findFirst({ where: { id, empresaId }, select: { numero: true, avulsa: true, valorLiquido: true, cliente: { select: { nome: true } } } });
    const apagou = await tx.medicao.deleteMany({
      where: {
        id, empresaId, status: "RASCUNHO",
        contasReceber: { none: {} }, notasFiscais: { none: {} }, nfs: { none: {} },
      },
    });
    if (apagou.count === 1 && era) await registrarTrilha({
      empresaId, usuarioId: session.user!.id, grupo: "FATURA", acao: `Excluiu a ${rotuloMedicao(era)}`,
      mudancas: [`Cliente: ${era.cliente.nome}`, `Valor: ${formatarMoeda(Number(era.valorLiquido))}`],
    }, tx);
    return apagou;
  });
  if (r.count !== 1) {
    const agora = await prisma.medicao.findFirst({ where: { id, empresaId }, select: SELECT_EXCLUSAO_MEDICAO });
    const erro = (agora && motivoNaoExcluirMedicao(exclusaoDaMedicao(agora))) || "A fatura mudou de situação. Atualize a página.";
    return NextResponse.json({ erro }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
