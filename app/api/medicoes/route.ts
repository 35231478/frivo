import { ignorarAcento } from "@/lib/busca-sem-acento";
import { NextRequest, NextResponse } from "next/server";
import { travarParaFaturar } from "@/lib/faturamento-os";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { retencoesHerdadas } from "@/lib/financeiro/retencoes-server";
import { respostaRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { medicaoSchema } from "@/lib/validations";
import { calcularTotaisMedicao } from "@/lib/medicao-helpers";
import { periodoInstanteBR } from "@/lib/fuso";
import { ENUMS_DA_URL, doEnum } from "@/lib/listas/filtros";
import { proximoNumero } from "@/lib/numeracao-server";
import { registrarPrecoDeTabelaNaFatura, verificarPrecoDeTabela } from "@/lib/precos/trava-tabela-server";
import { itensDaMedicaoParaTrava } from "@/lib/precos/trava-tabela";
import { competenciaJaCobrada } from "@/lib/faturamento/medicao-contrato-server";

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const { searchParams } = new URL(req.url);
  // Caçada FA-9: status e tipo só da lista (antes um valor qualquer chegava ao Prisma e dava 500)
  const status = doEnum(searchParams.get("status") ?? undefined, ENUMS_DA_URL.statusMedicao);
  const clienteId = searchParams.get("clienteId");
  const tipo = doEnum(searchParams.get("tipo") ?? undefined, ENUMS_DA_URL.tipoMedicao);
  const dataInicio = searchParams.get("dataInicio");
  const dataFim = searchParams.get("dataFim");
  const busca = searchParams.get("busca") ?? "";

  const where: any = { empresaId };
  if (status) where.status = status;
  if (clienteId) where.clienteId = clienteId;
  if (tipo) where.tipo = tipo;
  if (dataInicio || dataFim) {
    where.criadoEm = periodoInstanteBR(dataInicio, dataFim) ?? {}; // dias de Brasília
  }
  if (busca) {
    where.OR = [
      { numero: { contains: busca, mode: "insensitive" } },
      { descricao: { contains: busca, mode: "insensitive" } },
      { cliente: { nome: { contains: busca, mode: "insensitive" } } },
      { cliente: { nomeFantasia: { contains: busca, mode: "insensitive" } } },
    ];
  }

  const medicoes = await prisma.medicao.findMany({
    where: await ignorarAcento("Medicao", empresaId, where),
    include: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      _count: { select: { itens: true } },
    },
    orderBy: { criadoEm: "desc" },
    take: 200,
  });

  return NextResponse.json(medicoes);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const body = await req.json();
  const parsed = medicaoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { erro: "Dados inválidos. Confira os campos e tente de novo.", detalhes: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const data = parsed.data;

  // Garante que o cliente pertence ao tenant
  const cliente = await prisma.cliente.findFirst({ where: { id: data.clienteId, empresaId } });
  if (!cliente) return NextResponse.json({ erro: "Cliente inválido. Escolha outro." }, { status: 400 });

  // Serviços/produtos do catálogo precisam ser da mesma empresa
  try {
    await Promise.all([
      validarRefsEmpresa("servico", data.itens.map((i) => i.servicoId), empresaId, "Serviço"),
      validarRefsEmpresa("produto", data.itens.map((i) => i.produtoId), empresaId, "Produto"),
      validarRefsEmpresa("ordemServico", data.itens.map((i) => i.ordemServicoId), empresaId, "OS"),
      validarRefsEmpresa("orcamento", data.itens.map((i) => i.orcamentoId), empresaId, "Orçamento"),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // Preço de tabela travado: a mesma regra do orçamento e da OS (lib/precos/trava-tabela)
  const trava = await verificarPrecoDeTabela({ user: session.user!, empresaId, clienteId: data.clienteId, contratoId: data.contratoId || null, itens: itensDaMedicaoParaTrava(data.itens), motivo: data.motivoPrecoTabela });
  if (!trava.veredito.ok) return NextResponse.json({ erro: trava.veredito.erro, precoTabela: true }, { status: trava.veredito.status });
  const motivoPrecoTabela = trava.veredito.motivo;

  // QA-50: Mensal fixo (ou Fatura única) de um mês do contrato que já está cobrado não nasce (antes a tela só avisava,
  // e a medição era criada e aprovada cobrando o mês em dobro)
  if (data.contratoId) {
    // Caçada FA-5: o contrato é do cliente da fatura (antes, o de outro cliente da empresa ocupava o mês dele)
    const ct = await prisma.contrato.findFirst({ where: { id: data.contratoId, empresaId, clienteId: data.clienteId }, select: { id: true } });
    if (!ct) return NextResponse.json({ erro: "Contrato inválido: escolha um contrato deste cliente." }, { status: 400 });
  }
  const jaCobrada = await competenciaJaCobrada(prisma, data);
  if (jaCobrada) return NextResponse.json({ erro: jaCobrada.erro, competenciaJaCobrada: true }, { status: 409 });

  const tokenPublico = crypto.randomUUID();

  const totais = calcularTotaisMedicao(data.itens, data.descontoValor, data.descontoPercent);

  // As retenções que os serviços marcam, como na fatura da venda e do contrato: a nota sai com elas, e a conta a receber também
  const ret = await retencoesHerdadas(empresaId, {
    valorTotal: totais.valorTotal, valorLiquido: totais.valorLiquido, linhas: data.itens.map((i) => ({ ...i, valorTotal: Math.round(i.quantidade * i.valorUnitario * 100) / 100 })),
  }, { clienteId: data.clienteId, contratoId: data.contratoId || null });

  // Enriquece itens com dados fiscais do serviço de catálogo, quando vinculado
  const servicoIds = data.itens.map((i) => i.servicoId).filter((x): x is string => !!x);
  const servicosFiscais = servicoIds.length
    ? await prisma.servico.findMany({
        where: { id: { in: servicoIds }, empresaId },
        select: {
          id: true, codigoMunicipal: true,
          aliquotaISS: true, aliquotaPIS: true, aliquotaCOFINS: true, aliquotaCSLL: true, aliquotaIR: true,
        },
      })
    : [];
  const fiscalPorServico = new Map(servicosFiscais.map((s) => [s.id, s]));

  // Trava (a/c): OS e orçamentos dos itens TRANCADOS na transação; já numa medição viva = 409
  // (a medição manual não pode cobrar de novo o que outro caminho já faturou)
  const r = await prisma.$transaction(async (tx) => {
    const travadas = await travarParaFaturar(tx, {
      osIds: data.itens.map((i) => i.ordemServicoId), orcamentoIds: data.itens.map((i) => i.orcamentoId),
    });
    const ja = [...travadas.os, ...travadas.orcamentos][0];
    if (ja) return { conflito: `Um item desta medição já está faturado na medição ${ja.medicao.numero}. Cancele-a antes de faturar de novo.` };
    // Caçada FA-4: o contrato trancado e a competência conferida de novo, como no caminho automático (duas abas, ou a
    // rotina no mesmo instante, criavam duas faturas do mesmo mês)
    if (data.contratoId) {
      await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${data.contratoId} FOR UPDATE`;
      const cobrada = await competenciaJaCobrada(tx, data);
      if (cobrada) return { conflito: cobrada.erro };
    }
    // Número pelo contador da empresa, sob trava, na mesma transação do INSERT
    const numero = await proximoNumero(tx, empresaId, "medicao");
    const medicao = await tx.medicao.create({
      data: {
        empresaId,
        clienteId: data.clienteId,
        contratoId: data.contratoId || null,
        numero,
        tipo: data.tipo,
        mes: data.mes ?? null,
        ano: data.ano ?? null,
        descricao: data.descricao ?? null,
        observacao: data.observacao ?? null,
        status: "RASCUNHO",
        valorTotal: totais.valorTotal,
        descontoValor: data.descontoValor,
        descontoPercent: data.descontoPercent,
        valorLiquido: totais.valorLiquido,
        ...ret.campos, valorRetencoes: ret.total,
        tokenPublico,
        itens: {
          create: data.itens.map((it, idx) => {
            const f = it.servicoId ? fiscalPorServico.get(it.servicoId) : undefined;
            return {
              tipo: it.tipo,
              servicoId: it.servicoId || null,
              produtoId: it.produtoId || null,
              ordemServicoId: it.ordemServicoId || null,
              orcamentoId: it.orcamentoId || null,
              descricao: it.descricao,
              quantidade: it.quantidade,
              valorUnitario: it.valorUnitario,
              valorTotal: it.quantidade * it.valorUnitario,
              codigoMunicipal: it.codigoMunicipal ?? f?.codigoMunicipal ?? null,
              aliquotaISS: it.aliquotaISS ?? f?.aliquotaISS ?? null,
              aliquotaPIS: it.aliquotaPIS ?? f?.aliquotaPIS ?? null,
              aliquotaCOFINS: it.aliquotaCOFINS ?? f?.aliquotaCOFINS ?? null,
              aliquotaCSLL: it.aliquotaCSLL ?? f?.aliquotaCSLL ?? null,
              aliquotaIR: it.aliquotaIR ?? f?.aliquotaIR ?? null,
              observacao: it.observacao ?? null,
              ordem: idx,
              ...ret.itens[idx],
            };
          }),
        },
      },
    });
    if (motivoPrecoTabela) {
      await registrarPrecoDeTabelaNaFatura(tx, { empresaId, usuarioId: session.user!.id, numero, avulsa: medicao.avulsa, alteracoes: trava.alteracoes, motivo: motivoPrecoTabela });
    }
    return { medicao };
  }, { timeout: 20_000 });
  if ("conflito" in r) return NextResponse.json({ erro: r.conflito }, { status: 409 });
  const { medicao } = r;

  return NextResponse.json(medicao, { status: 201 });
}
