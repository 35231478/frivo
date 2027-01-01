import { gravarItensDoContrato } from "@/lib/contratos/itens-server";
import { descontoGravavel, itensDaCobranca, servicoPrincipal } from "@/lib/contratos/itens";
import { itensDaPropostaNoContrato, textosDaPropostaNoContrato } from "@/lib/contratos/itens-do-orcamento";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { proximoNumero } from "@/lib/numeracao-server";
import { regrasDaProposta } from "@/lib/atendimento/prazo";
import { salvarRegrasDoContrato } from "@/lib/atendimento/prazo-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { definirArtDoContrato, ondeArtDoCliente } from "@/lib/arts/art-server";
import { primeiroVencimentoDoContrato, vencimentoDoContrato } from "@/lib/orcamentos/recorrencia";
import { valorTotalDaVigencia } from "@/lib/contratos/renovacao";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { calcularDataFimContrato } from "@/lib/utils";
import { faturamentoDoContrato } from "@/lib/orcamentos/venda-server";
import { gerarPrevisaoContratoContasReceber } from "@/lib/financeiro-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Converte uma proposta de contrato APROVADA em um Contrato ATIVO.
 * Idempotente: se a proposta já gerou um contrato, retorna o existente.
 */
export async function POST(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("contratos", "criar");
  if (guard.erro) return guard.resposta;
  // Loja de Módulos: ação sobre a proposta (cria a partir dela) — Orçamentos desligado = 403 com o módulo
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "orcamentos");
  if (semModulo) return semModulo;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;

  const orcamento = await prisma.orcamento.findFirst({
    where: { id, empresaId },
    include: {
      contratoGerado: { select: { id: true, numero: true } },
      servicos: { orderBy: { ordem: "asc" } }, produtos: { orderBy: { ordem: "asc" } }, despesas: { orderBy: { ordem: "asc" } },
    },
  });
  if (!orcamento) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });

  // Idempotência
  if (orcamento.contratoGerado) {
    return NextResponse.json({ contratoId: orcamento.contratoGerado.id, numero: orcamento.contratoGerado.numero, jaExistia: true });
  }

  if (orcamento.tipo !== "PROPOSTA_CONTRATO") {
    return NextResponse.json({ erro: "Este orçamento não é uma proposta de contrato." }, { status: 400 });
  }
  if (orcamento.status !== "APROVADO") {
    return NextResponse.json({ erro: "A proposta precisa estar aprovada pelo cliente para ser convertida." }, { status: 400 });
  }

  // O contrato nasce Ativo e cobra: proposta antiga sem o valor mensal não vira contrato vazio
  if (!(Number(orcamento.valorMensal) > 0)) {
    return NextResponse.json({ erro: "A proposta está sem o valor da cobrança. Informe em Editar antes de converter." }, { status: 400 });
  }

  // Proposta sem início: o contrato começa hoje, o DIA de Brasília. Com o instante, depois das 21h as cobranças começavam
  // no dia seguinte: em 31/12 a tela dizia dezembro e a primeira conta a receber nascia em janeiro
  const dataInicio = orcamento.dataInicioContrato ?? hojeDiaCivil();
  // O término combinado em meses conta do início de verdade. Sem início na proposta, a data de término nunca foi gravada,
  // e o contrato de 12 meses nascia por tempo indeterminado
  const dataFim = orcamento.dataFimContrato ?? calcularDataFimContrato(dataInicio, orcamento.vigenciaMeses);

  // Unidades cobertas: derivadas dos equipamentos selecionados na proposta; sem equipamento escolhido, o local da proposta
  let unidadeIds = orcamento.equipamentosCobertos.length
    ? [...new Set(
        (await prisma.equipamento.findMany({
          where: { id: { in: orcamento.equipamentosCobertos }, empresaId },
          select: { unidadeId: true },
        })).map((e) => e.unidadeId),
      )]
    : [];
  if (!unidadeIds.length && orcamento.unidadeId && (await prisma.unidade.findFirst({ where: { id: orcamento.unidadeId, empresaId, clienteId: orcamento.clienteId }, select: { id: true } })))
    unidadeIds = [orcamento.unidadeId];

  const repeticao = { periodicidade: orcamento.frequenciaContrato ?? ("MENSAL" as const), intervaloMeses: orcamento.intervaloContrato };
  const itensDaProposta = itensDaPropostaNoContrato(orcamento);
  const r = await prisma.$transaction(async (tx) => {
    // Dois cliques ou duas pessoas: a proposta fica travada até o contrato nascer, e quem chega depois é levado a ele
    await tx.$executeRaw`SELECT id FROM orcamentos WHERE id = ${id} AND empresa_id = ${empresaId} FOR UPDATE`;
    const existente = await tx.contrato.findUnique({ where: { origemOrcamentoId: id } });
    if (existente) return { contrato: existente, jaExistia: true };
    // Número pelo contador da empresa, sob trava, na mesma transação do INSERT
    const numero = await proximoNumero(tx, empresaId, "contrato");
    const novo = await tx.contrato.create({
      data: {
        empresaId,
        clienteId: orcamento.clienteId,
        numero,
        tipo: "MANUTENCAO_PREVENTIVA",
        status: "ATIVO",
        periodicidade: repeticao.periodicidade,
        intervaloMeses: repeticao.intervaloMeses,
        intervaloVisitas: orcamento.intervaloVisitas,
        valorMensal: orcamento.valorMensal,
        servicoId: itensDaProposta ? servicoPrincipal(itensDaProposta.itens) : null,
        ...descontoGravavel({ tipo: "VALOR", valor: itensDaProposta?.desconto }),
        // O total da vigência é o mesmo do cadastro de contrato: valor da cobrança × cobranças na vigência (indeterminado =
        // sem total). Antes ia o total dos itens da proposta, que não é o valor do contrato.
        valorTotal: valorTotalDaVigencia(
          orcamento.valorMensal != null ? Number(orcamento.valorMensal) : null,
          chaveDiaCivil(dataInicio),
          dataFim ? chaveDiaCivil(dataFim) : null,
          repeticao,
        ),
        dataInicio,
        dataFim,
        // Venda recorrente (como no CA): o dia da geração vira o do contrato; "vencer sempre no dia" vira dia fixo do mês
        // (sem ele, vence no dia da geração, como antes)
        diaFaturamento: orcamento.diaFaturamento,
        ...vencimentoDoContrato({ diaFaturamento: orcamento.diaFaturamento, diaVencimentoContrato: orcamento.diaVencimentoContrato }),
        primeiroVencimento: primeiroVencimentoDoContrato({ inicio: dataInicio, diaFaturamento: orcamento.diaFaturamento, diaVencimentoContrato: orcamento.diaVencimentoContrato }),
        artNumero: orcamento.artNumero,
        responsavelTecnicoId: orcamento.responsavelTecnicoId,
        ...textosDaPropostaNoContrato(orcamento),
        // Nova venda recorrente (23/12): a classificação e o pagamento escolhidos no formulário valem nas cobranças do contrato
        ...faturamentoDoContrato(orcamento),
        origemOrcamentoId: orcamento.id,
        // COM-1.2: o vendedor do contrato é o da proposta (sem vendedor na proposta, quem converte)
        vendedorId: orcamento.vendedorId ?? session.user!.id,
        // Sem recorrência de OS no contrato (anotação do dono, 30/11): a OS periódica vem do plano de manutenção
        unidades: unidadeIds.length ? { create: unidadeIds.map((unidadeId) => ({ unidadeId })) } : undefined,
      },
    });

    // Os itens aprovados, com o desconto, vão para o contrato quando dão o valor da cobrança (o serviço da nota vem deles).
    // Sem itens, ou com outro valor mensal combinado, o valor vira o item único (15/12: o valor da cobrança é a soma dos itens)
    await gravarItensDoContrato(tx, novo.id, itensDaProposta?.itens ?? itensDaCobranca(novo));

    // Anotações 01/12 (D): a ART do cadastro escolhida na proposta passa a cobrir o contrato (o item; o número vira espelho)
    if (orcamento.artId && (await tx.art.findFirst({ where: { id: orcamento.artId, empresaId, ...ondeArtDoCliente(orcamento.clienteId) }, select: { id: true } }))) {
      await definirArtDoContrato(tx, empresaId, novo.id, orcamento.clienteId, orcamento.artId);
    }

    // O prazo de atendimento que a proposta prometeu vira o padrão do contrato (editável lá)
    await salvarRegrasDoContrato(tx, empresaId, novo.id, regrasDaProposta(orcamento));

    // Marca a proposta como convertida
    await tx.orcamento.update({ where: { id: orcamento.id }, data: { status: "CONVERTIDA" } });

    // Espelha o perfil de faturamento acordado no cliente
    await tx.cliente.update({
      where: { id: orcamento.clienteId },
      data: {
        ...(orcamento.perfilFaturamento ? { tipoFaturamento: orcamento.perfilFaturamento } : {}),
        // O dia do cliente vai de 1 a 28; o 29, 30 e o último dia do mês ficam só no contrato
        ...(orcamento.diaFaturamento && orcamento.diaFaturamento <= 28 ? { diaFaturamento: orcamento.diaFaturamento } : {}),
        ...(orcamento.condicaoPagamento ? { condicaoPagamento: orcamento.condicaoPagamento } : {}),
        // Só liga: a proposta sem a marca não tira a exigência que o cadastro do cliente já tinha
        ...(orcamento.exigePcAntesNf ? { exigePcAntesNf: true } : {}),
      },
    });

    return { contrato: novo, jaExistia: false };
  });
  const { contrato } = r;
  if (r.jaExistia) return NextResponse.json({ contratoId: contrato.id, numero: contrato.numero, jaExistia: true });

  // A previsão de contas a receber, como no contrato criado direto. Antes da comissão: a janela "enquanto ativo" nasce das
  // mensalidades que o contrato já cobra
  await gerarPrevisaoContratoContasReceber(contrato.id, session.user!.id).catch((e) => console.error("[gerar contrato] previsões", contrato.id, e));
  // COM-1.2: a proposta virou contrato ATIVO — o contrato está fechado: gera a comissão do vendedor
  const { comissoesDoContratoNoStatus } = await import("@/lib/comissoes/contrato-server");
  await comissoesDoContratoNoStatus(empresaId, contrato.id, null, contrato.status);
  // Retorno programado: o cliente ganhou contrato ativo, os retornos em aberto dele encerram (nunca derruba)
  const { encerrarRetornosPorContrato } = await import("@/lib/retornos/servidor");
  await encerrarRetornosPorContrato(empresaId, contrato.id);

  return NextResponse.json({ contratoId: contrato.id, numero: contrato.numero, jaExistia: false }, { status: 201 });
}
