import { gravarItensDoContrato } from "@/lib/contratos/itens-server";
import { itensDaCobranca } from "@/lib/contratos/itens";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { proximoNumero } from "@/lib/numeracao-server";
import { regrasDaProposta } from "@/lib/atendimento/prazo";
import { salvarRegrasDoContrato } from "@/lib/atendimento/prazo-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { definirArtDoContrato } from "@/lib/arts/art-server";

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
    include: { contratoGerado: { select: { id: true, numero: true } } },
  });
  if (!orcamento) return NextResponse.json({ erro: "Orçamento não encontrado" }, { status: 404 });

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

  // Unidades cobertas: derivadas dos equipamentos selecionados na proposta
  const unidadeIds = orcamento.equipamentosCobertos.length
    ? [...new Set(
        (await prisma.equipamento.findMany({
          where: { id: { in: orcamento.equipamentosCobertos }, empresaId },
          select: { unidadeId: true },
        })).map((e) => e.unidadeId),
      )]
    : [];

  const contrato = await prisma.$transaction(async (tx) => {
    // Número pelo contador da empresa, sob trava, na mesma transação do INSERT
    const numero = await proximoNumero(tx, empresaId, "contrato");
    const novo = await tx.contrato.create({
      data: {
        empresaId,
        clienteId: orcamento.clienteId,
        numero,
        tipo: "MANUTENCAO_PREVENTIVA",
        status: "ATIVO",
        periodicidade: orcamento.frequenciaContrato ?? "MENSAL",
        valorMensal: orcamento.valorMensal,
        valorTotal: orcamento.totalGeral,
        dataInicio: orcamento.dataInicioContrato ?? new Date(),
        dataFim: orcamento.dataFimContrato,
        diaVencimento: orcamento.diaFaturamento,
        artNumero: orcamento.artNumero,
        responsavelTecnicoId: orcamento.responsavelTecnicoId,
        observacoes: orcamento.descricao,
        origemOrcamentoId: orcamento.id,
        // COM-1.2: o vendedor do contrato é o da proposta (sem vendedor na proposta, quem converte)
        vendedorId: orcamento.vendedorId ?? session.user!.id,
        // Sem recorrência de OS no contrato (anotação do dono, 30/11): a OS periódica vem do plano de manutenção
        unidades: unidadeIds.length ? { create: unidadeIds.map((unidadeId) => ({ unidadeId })) } : undefined,
      },
    });

    // Contratos (itens, 15/12): o valor da proposta vira o item único do contrato (o valor da cobrança é a soma dos itens)
    await gravarItensDoContrato(tx, novo.id, itensDaCobranca(novo));

    // Anotações 01/12 (D): a ART do cadastro escolhida na proposta passa a cobrir o contrato (o item; o número vira espelho)
    if (orcamento.artId && (await tx.art.findFirst({ where: { id: orcamento.artId, empresaId, clienteId: orcamento.clienteId }, select: { id: true } }))) {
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
        ...(orcamento.diaFaturamento ? { diaFaturamento: orcamento.diaFaturamento } : {}),
        ...(orcamento.condicaoPagamento ? { condicaoPagamento: orcamento.condicaoPagamento } : {}),
        exigePcAntesNf: orcamento.exigePcAntesNf,
      },
    });

    return novo;
  });

  // COM-1.2: a proposta virou contrato ATIVO — o contrato está fechado: gera a comissão do vendedor
  const { comissoesDoContratoNoStatus } = await import("@/lib/comissoes/contrato-server");
  await comissoesDoContratoNoStatus(empresaId, contrato.id, null, contrato.status);
  // Retorno programado: o cliente ganhou contrato ativo, os retornos em aberto dele encerram (nunca derruba)
  const { encerrarRetornosPorContrato } = await import("@/lib/retornos/servidor");
  await encerrarRetornosPorContrato(empresaId, contrato.id);

  return NextResponse.json({ contratoId: contrato.id, numero: contrato.numero, jaExistia: false }, { status: 201 });
}
