/**
 * RENOVAÇÃO DO CONTRATO no servidor (proposta 5.4; a regra pura está em lib/contratos/renovacao).
 *
 * Renovar = numa transação com o contrato TRANCADO (FOR UPDATE):
 *  - confere que ele ainda é renovável e que o fim da vigência é o que a pessoa viu (outra aba, outra pessoa);
 *  - grava o fim novo (e o valor total da vigência nova); "Em renovação" volta a "Ativo";
 *  - grava a renovação no histórico de status (com o mesmo status quando ele já era Ativo, como a troca de vendedor).
 * Depois, fora da transação (nada disso pode virar erro para quem renovou): as previsões acompanham a vigência nova
 * (as abertas e os meses que entraram), o reajuste que já chegou vai junto se a pessoa marcou, e a comissão de
 * renovação segue a regra da empresa ("Renovação também gera", lib/comissoes).
 */
import type { Prisma } from "@prisma/client";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, diaCivilDeChave } from "@/lib/fuso";
import { gerarPrevisaoContratoContasReceber, sincronizarPrevisoesDoContrato } from "@/lib/financeiro-server";
import { basesDoPercentual, decidirReajuste, ErroReajuste, reajustarComPercentual } from "@/lib/contratos/reajuste-server";
import { condContratoVencendo, condContratoVencido } from "@/lib/contratos/vigencia";
import type { VigenciaDoContrato } from "@/lib/contratos/atualizar";
import {
  diasAvisoContrato, erroDoFimNovo, motivoDaRecusa, motivoDaRenovacao, podeRenovar, valorTotalDaVigencia,
  type EntradaRecusaRenovacao, type EntradaRenovacao,
} from "@/lib/contratos/renovacao";

export class ErroRenovacao extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

/** Os dias de aviso do fim da vigência da empresa (Configurações; padrão de fábrica 60) */
export async function diasAvisoContratoDaEmpresa(empresaId: string): Promise<number> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { contratoAvisoDias: true } });
  return diasAvisoContrato(c?.contratoAvisoDias);
}

/** Pendências: o que entra em `foraDoNumero` (nada quando não há contrato vencendo, como os documentos da empresa) */
export type ContratosVencendo = { contratosVencendo?: number; contratoVencendoId?: string | null; contratosVencidos?: number; contratoVencidoId?: string | null };
export const SEM_CONTRATOS_VENCENDO: ContratosVencendo = {};

/**
 * Pendências: os contratos ativos com o fim nos dias de aviso da empresa e os que já passaram do fim (um só: ele, para
 * abrir a ficha). O vencido continua ativo e para de cobrar: sem o aviso, ninguém o renova nem encerra.
 */
export async function contarContratosVencendo(empresaId: string, agora = new Date()): Promise<ContratosVencendo> {
  const contar = async (cond: Prisma.ContratoWhereInput) => {
    const where = { empresaId, ...cond };
    const [total, primeiro] = await Promise.all([
      prisma.contrato.count({ where }),
      prisma.contrato.findFirst({ where, orderBy: { dataFim: "asc" }, select: { id: true } }),
    ]);
    return { total, id: total === 1 ? primeiro?.id ?? null : null };
  };
  const [vencendo, vencidos] = await Promise.all([
    diasAvisoContratoDaEmpresa(empresaId).then((dias) => contar(condContratoVencendo(dias, agora))), contar(condContratoVencido(agora)),
  ]);
  return {
    ...(vencendo.total && { contratosVencendo: vencendo.total, contratoVencendoId: vencendo.id }),
    ...(vencidos.total && { contratosVencidos: vencidos.total, contratoVencidoId: vencidos.id }),
  };
}

/** A vigência dos contratos escolhidos em "Atualizar contratos" (o fim de agora e se dá para renovar) e a base do percentual informado */
export async function vigenciasDosContratos(empresaId: string, ids: string[]): Promise<VigenciaDoContrato[]> {
  const [contratos, bases] = await Promise.all([
    prisma.contrato.findMany({
      where: { empresaId, id: { in: ids } },
      select: { id: true, numero: true, status: true, dataFim: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
    basesDoPercentual(empresaId, ids),
  ]);
  return contratos.map((c) => ({
    contratoId: c.id, numero: c.numero, cliente: nomeExibido(c.cliente),
    fim: c.dataFim ? chaveDiaCivil(c.dataFim) : null, renovavel: podeRenovar(c), base: bases.get(c.id),
  }));
}

export async function renovarContrato(empresaId: string, contratoId: string, e: EntradaRenovacao, usuarioId: string, agora = new Date()) {
  const feito = await prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroRenovacao("Contrato não encontrado. Atualize a página.", 404);
    const antes = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId } });
    if (!podeRenovar(antes)) {
      throw new ErroRenovacao(antes.dataFim ? "Só o contrato Ativo ou Em renovação se renova." : "Contrato de prazo indeterminado não tem renovação.");
    }
    const fimAtual = chaveDiaCivil(antes.dataFim!);
    if (fimAtual !== e.fimEsperado) throw new ErroRenovacao("O fim da vigência mudou (outra pessoa renovou ou editou). Atualize a tela.");
    const erro = erroDoFimNovo(fimAtual, e.fimNovo);
    if (erro) throw new ErroRenovacao(erro, 400);

    const valor = antes.valorMensal == null ? null : Number(antes.valorMensal);
    const valorTotal = valorTotalDaVigencia(valor, chaveDiaCivil(antes.dataInicio), e.fimNovo, antes);
    await tx.contrato.update({
      where: { id: contratoId },
      data: { dataFim: diaCivilDeChave(e.fimNovo)!, status: "ATIVO", ...(valorTotal != null ? { valorTotal } : {}) },
    });
    const historico = await tx.contratoHistoricoStatus.create({
      data: { empresaId, contratoId, statusAnterior: antes.status, statusNovo: "ATIVO", motivo: motivoDaRenovacao(fimAtual, e.fimNovo), usuarioId },
      select: { id: true },
    });
    return { antes, fimAtual, historicoId: historico.id };
  });

  // As previsões acompanham a vigência nova: as abertas (vencimento e fim) e os meses que entraram (idempotente)
  await sincronizarPrevisoesDoContrato(contratoId, feito.antes, usuarioId).catch((err) => console.error("[renovação] previsões não sincronizadas", contratoId, err));
  const previsoesCriadas = await gerarPrevisaoContratoContasReceber(contratoId, usuarioId).catch((err) => {
    console.error("[renovação] previsões não geradas", contratoId, err);
    return 0;
  });

  // O reajuste, se a pessoa marcou: o que já chegou ou o percentual que ela digitou (a regra e a trava são as de Contratos › Reajustes)
  let reajuste: { texto: string } | { erro: string } | null = null;
  if (e.reajuste) {
    try {
      const r = "percentual" in e.reajuste
        ? await reajustarComPercentual(empresaId, contratoId, e.reajuste, usuarioId, agora, feito.fimAtual)
        : await decidirReajuste(empresaId, contratoId, { acao: "APLICAR", ano: e.reajuste.ano, valorEsperado: e.reajuste.valorEsperado }, usuarioId, agora, feito.fimAtual);
      const texto = r.situacao === "APLICADO" ? r.texto : "Reajuste aplicado.";
      reajuste = { texto };
      await prisma.contratoHistoricoStatus.update({ where: { id: feito.historicoId }, data: { motivo: motivoDaRenovacao(feito.fimAtual, e.fimNovo, texto) } });
    } catch (err) {
      if (!(err instanceof ErroReajuste)) console.error("[renovação] reajuste", contratoId, err);
      reajuste = { erro: err instanceof ErroReajuste ? err.message : "O reajuste não foi aplicado. Confira em Contratos › Reajustes." };
    }
  }

  // Comissão: a ação Renovar é a renovação do contrato (o mesmo efeito de voltar de "Em renovação" para "Ativo"); só gera
  // com "Renovação também gera" ligado na empresa. Nunca derruba a renovação
  const { comissoesDoContratoNoStatus } = await import("@/lib/comissoes/contrato-server");
  await comissoesDoContratoNoStatus(empresaId, contratoId, "EM_RENOVACAO", "ATIVO", agora);

  return { fimAnterior: feito.fimAtual, fimNovo: e.fimNovo, statusAnterior: feito.antes.status, previsoesCriadas, reajuste };
}

/**
 * O cliente recusou a renovação: fica no Histórico, com o motivo e quem registrou. Nada mais muda: o contrato segue na
 * situação dele até o fim da vigência, sem mexer em cobrança, OS nem plano (encerrar continua sendo decisão da pessoa).
 * O segundo clique com o mesmo motivo não repete a linha; e o cliente que voltou atrás ainda pode renovar.
 */
export async function registrarRecusaDaRenovacao(empresaId: string, contratoId: string, e: EntradaRecusaRenovacao, usuarioId: string) {
  return prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroRenovacao("Contrato não encontrado. Atualize a página.", 404);
    // sem-empresa: o contrato foi trancado com a empresa acima
    const c = await tx.contrato.findUniqueOrThrow({ where: { id: contratoId }, select: { status: true, dataFim: true } });
    if (!podeRenovar(c)) throw new ErroRenovacao(c.dataFim ? "Só o contrato Ativo ou Em renovação se renova." : "Contrato de prazo indeterminado não tem renovação.");
    const fim = chaveDiaCivil(c.dataFim!);
    if (fim !== e.fimEsperado) throw new ErroRenovacao("O fim da vigência mudou (outra pessoa renovou ou editou). Atualize a tela.");
    const motivo = motivoDaRecusa(fim, e.motivo);
    const ja = await tx.contratoHistoricoStatus.findFirst({ where: { contratoId, motivo }, select: { id: true } });
    if (ja) return { id: ja.id, motivo };
    const h = await tx.contratoHistoricoStatus.create({ data: { empresaId, contratoId, statusAnterior: c.status, statusNovo: c.status, motivo, usuarioId }, select: { id: true } });
    return { id: h.id, motivo };
  });
}
