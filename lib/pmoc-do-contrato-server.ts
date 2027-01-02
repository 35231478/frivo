/**
 * PMOC — o plano de manutenção que nasce do CONTRATO (servidor). As regras estão em lib/pmoc-do-contrato.
 *
 *  - o RT e a ART do contrato vêm de lib/pmoc-rt-art-do-contrato-server (o plano ligado a ele herda, editável).
 *  - `locaisDoContrato`: os locais cobertos e o plano ativo ligado a este contrato em cada um.
 *  - `criarRascunhosDoContrato`: um plano em RASCUNHO por local SEM plano ligado a este contrato, já preenchido.
 *    Rascunho não gera OS (só publicar gera), então criar nunca mexe na agenda. Sob uma trava por contrato: dois
 *    cliques ao mesmo tempo não criam dois planos para o mesmo local.
 *
 * Sempre presos à empresa de quem pede: contrato de outra empresa é "não encontrado".
 */
import { prisma } from "@/lib/prisma";
import { contarCobertos, dataISO, hojeISO, dataBR, DESCRICAO_PADRAO_PMOC, pendenciasPublicacao } from "@/lib/pmoc";
import { assinaturasDosPlanos, paraATela } from "@/lib/pmoc-assinatura-server";
import { executorDoItem } from "@/lib/pmoc-executor";
import { entregaDosEquipamentos, FIM_SEMANA_PADRAO, primeiraPreventiva } from "@/lib/pmoc-cronograma";
import { entregaDoEquipamento, SELECT_ENTREGA } from "@/lib/pmoc-cronograma-server";
import { paraData } from "@/lib/pmoc-server";
import { configPmoc, registrarHistorico } from "@/lib/pmoc-documento-server";
import {
  diaDoRascunho, intervaloDaPeriodicidade, nomeDoRascunho, tipoOsDoRascunho, vigenciaDoRascunho,
  type LocalDoContrato, type ResultadoRascunhos,
} from "@/lib/pmoc-do-contrato";
import { artsDosRenovados, rtEArtDoContrato } from "@/lib/pmoc-rt-art-do-contrato-server";
import { textoRepetir, visitasSeparadas } from "@/lib/contratos/frequencia-visitas";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";

const SELECT_CONTRATO = {
  id: true, numero: true, clienteId: true, periodicidade: true, intervaloMeses: true, intervaloVisitas: true, dataInicio: true, dataFim: true,
  unidades: { select: { unidade: { select: { id: true, nome: true, clienteId: true } } } },
  recorrenciasLocais: { select: { unidadeId: true, frequencia: true, tipoOsId: true, dataPrimeiraOs: true, fimSemana: true } },
  origemOrcamento: { select: { diaExecucao: true, equipamentosCobertos: true, unidade: { select: { id: true, nome: true, clienteId: true } } } },
} as const;

async function lerContrato(empresaId: string, contratoId: string) {
  const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: SELECT_CONTRATO });
  if (!c) return null;
  // Os locais do contrato (do mesmo cliente). A proposta sem equipamento escolhido gera o contrato sem local: vale o local
  // da própria proposta.
  let unidades = c.unidades.map((u) => u.unidade).filter((u) => u.clienteId === c.clienteId);
  const doOrcamento = c.origemOrcamento?.unidade;
  if (!unidades.length && doOrcamento && doOrcamento.clienteId === c.clienteId) unidades = [doOrcamento];
  unidades.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { c, unidades };
}

/** Os locais cobertos pelo contrato e o plano ATIVO ligado a ele em cada um (null = o contrato não é desta empresa) */
export async function locaisDoContrato(empresaId: string, contratoId: string): Promise<LocalDoContrato[] | null> {
  const lido = await lerContrato(empresaId, contratoId);
  if (!lido) return null;
  const planos = await prisma.pmoc.findMany({
    where: { empresaId, contratoId, ativo: true, unidadeId: { in: lido.unidades.map((u) => u.id) } },
    orderBy: { dataInicio: "desc" },
    select: { id: true, nome: true, unidadeId: true, status: true, clienteId: true, rtNome: true, rtCrea: true, artNumero: true, tecnicoPadraoId: true, equipePadraoId: true,
      contrato: { select: { tecnicoPreventivaId: true, equipePreventivaId: true } },
      equipamentos: { select: { equipamento: { select: { ativo: true, unidade: { select: { clienteId: true } } } } } } },
  });
  const [assinaturas, doContrato, renovados] = await Promise.all([assinaturasDosPlanos(empresaId, planos.map((p) => p.id)), rtEArtDoContrato(empresaId, contratoId), artsDosRenovados(empresaId, contratoId)]);
  return lido.unidades.map((u) => {
    const p = planos.find((x) => x.unidadeId === u.id);
    if (!p) return { unidadeId: u.id, nome: u.nome, plano: null };
    const equipamentos = contarCobertos(p.equipamentos.map((e) => e.equipamento), p.clienteId);
    // O rascunho criado antes de o contrato ter RT ou ART herda os dois na hora de publicar (lib/pmoc-publicar-server).
    // O renovado só herda a ART que alcança a nova vigência: a outra, a pessoa confirma
    const renovado = renovados.get(p.id), herdaArt = !renovado || renovado.alcanca;
    const falta = p.status === "RASCUNHO" ? pendenciasPublicacao({
      rtNome: p.rtNome || doContrato?.rtNome, rtCrea: p.rtNome ? p.rtCrea : doContrato?.rtCrea, artNumero: p.artNumero || (herdaArt ? doContrato?.artNumero : null),
    }, equipamentos) : [];
    return { unidadeId: u.id, nome: u.nome, plano: { id: p.id, nome: p.nome, status: p.status, equipamentos, falta, ...(renovado?.art && { artDoContrato: { ...renovado.art, alcanca: renovado.alcanca } }), semExecutor: p.status === "RASCUNHO" && !executorDoItem({}, p, p.contrato), assinatura: paraATela(assinaturas.get(p.id)) } };
  });
}

/** Os equipamentos (da lista) que já estão num plano vigente que cruza a vigência dada (B3: um plano vigente por equipamento) */
async function emOutroPlanoVigente(empresaId: string, equipamentoIds: string[], v: { dataInicio: Date; dataExpiracao: Date }): Promise<Set<string>> {
  if (!equipamentoIds.length) return new Set();
  const linhas = await prisma.pmocEquipamento.findMany({
    where: {
      equipamentoId: { in: equipamentoIds },
      pmoc: { empresaId, ativo: true, status: "PUBLICADO", dataInicio: { lte: v.dataExpiracao }, dataExpiracao: { gte: v.dataInicio } },
    },
    select: { equipamentoId: true, pmoc: { select: { clienteId: true } }, equipamento: { select: { unidade: { select: { clienteId: true } } } } },
  });
  return new Set(linhas.filter((l) => l.equipamento.unidade?.clienteId === l.pmoc.clienteId).map((l) => l.equipamentoId));
}

export class ErroRascunhoDoContrato extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/**
 * Cria um plano em RASCUNHO para cada local do contrato que ainda não tem plano ATIVO ligado a este contrato.
 * O rascunho já vem com: o cliente, o local, o contrato ligado, a vigência (lib/pmoc-do-contrato › vigenciaDoRascunho),
 * o RT e a ART do contrato, o texto técnico padrão da empresa, os equipamentos ativos do local (os que a proposta
 * escolheu, quando ela escolheu neste local; sem os que já estão em outro plano vigente) e, quando há um tipo de OS
 * para isso, o item do cronograma "todos os equipamentos" na frequência das visitas do contrato (sem ela, a da cobrança).
 */
export async function criarRascunhosDoContrato(
  empresaId: string, contratoId: string, ator: { usuarioId: string }, agora: Date = new Date(),
): Promise<ResultadoRascunhos> {
  const lido = await lerContrato(empresaId, contratoId);
  if (!lido) throw new ErroRascunhoDoContrato("Contrato não encontrado. Atualize a página.", 404);
  const { c, unidades } = lido;
  if (!unidades.length) throw new ErroRascunhoDoContrato("O contrato não tem local coberto. Inclua o local no contrato para criar o plano.", 409);

  const hoje = hojeISO(agora);
  const vig = vigenciaDoRascunho({ dataInicio: dataISO(c.dataInicio)!, dataFim: dataISO(c.dataFim) }, hoje);
  const vigencia = { dataInicio: paraData(vig.dataInicio), dataExpiracao: paraData(vig.dataExpiracao) };
  const [rtArt, config, tipos, equipamentos] = await Promise.all([
    rtEArtDoContrato(empresaId, contratoId),
    configPmoc(empresaId),
    prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true } }),
    prisma.equipamento.findMany({
      where: { empresaId, ativo: true, unidadeId: { in: unidades.map((u) => u.id) }, unidade: { clienteId: c.clienteId } },
      orderBy: { criadoEm: "asc" }, select: { id: true, unidadeId: true, ...SELECT_ENTREGA },
    }),
  ]);
  const ocupados = await emOutroPlanoVigente(empresaId, equipamentos.map((e) => e.id), vigencia);
  const escolhidos = new Set(c.origemOrcamento?.equipamentosCobertos ?? []);
  const descricao = config.textoPadrao?.trim() ? config.textoPadrao : DESCRICAO_PADRAO_PMOC;
  // As visitas separadas da cobrança vencem até a recorrência antiga do local: alguém escolheu no contrato
  const separadas = visitasSeparadas(c);

  return prisma.$transaction(async (tx) => {
    // Uma criação por contrato de cada vez: o segundo clique espera e encontra os planos do primeiro
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-do-contrato:${empresaId}:${contratoId}`}))`;
    const jaLigados = await tx.pmoc.findMany({
      where: { empresaId, contratoId, ativo: true, unidadeId: { in: unidades.map((u) => u.id) } },
      orderBy: { dataInicio: "desc" }, select: { id: true, nome: true, unidadeId: true },
    });
    const r: ResultadoRascunhos = { criados: [], jaTinham: [] };
    for (const [n, u] of unidades.entries()) {
      const ligado = jaLigados.find((p) => p.unidadeId === u.id);
      if (ligado) { r.jaTinham.push({ id: ligado.id, nome: ligado.nome, local: u.nome }); continue; }
      const doLocal = equipamentos.filter((e) => e.unidadeId === u.id);
      // A proposta que escolheu equipamentos deste local: só eles (os outros do local ficam de fora do plano)
      const daProposta = doLocal.filter((e) => escolhidos.has(e.id));
      const ids = (daProposta.length ? daProposta : doLocal).map((e) => e.id).filter((id) => !ocupados.has(id));
      const antiga = c.recorrenciasLocais.find((x) => x.unidadeId === u.id);
      const tipoOsId = tipoOsDoRascunho(tipos, antiga?.tipoOsId);
      const intervalo = separadas ?? (antiga?.frequencia ? intervaloDaPeriodicidade(antiga.frequencia) : passoCobranca(c));
      const dia = diaDoRascunho(c.origemOrcamento?.diaExecucao ?? (antiga?.dataPrimeiraOs ? Number(dataISO(antiga.dataPrimeiraOs)!.slice(8, 10)) : null), vig.dataInicio);
      // Equipamentos de uma obra entregue: a primeira preventiva sai um período depois da entrega (editável no rascunho). O dia
      // de execução já escolhido na proposta ou no contrato fica, no mês sugerido
      const noPlano = new Set(ids);
      const sugerida = primeiraPreventiva(entregaDosEquipamentos(doLocal.filter((e) => noPlano.has(e.id)).map((e) => ({ entrega: entregaDoEquipamento(e.projeto) }))), intervalo, hoje);
      const diaEscolhido = !!(c.origemOrcamento?.diaExecucao || antiga?.dataPrimeiraOs);
      const primeira = sugerida && (diaEscolhido ? `${sugerida.dataInicio.slice(0, 8)}${String(dia).padStart(2, "0")}` : sugerida.dataInicio);
      const daEntrega = primeira && primeira > vig.dataInicio && primeira <= vig.dataExpiracao ? primeira : null;
      const nome = nomeDoRascunho(u.nome, vig.dataInicio);
      const plano = await tx.pmoc.create({
        data: {
          empresaId, criadoPorId: ator.usuarioId, status: "RASCUNHO", nome, descricao,
          clienteId: c.clienteId, unidadeId: u.id, contratoId: c.id, ...vigencia,
          responsavelTecnicoId: rtArt?.responsavelTecnicoId ?? null, rtNome: rtArt?.rtNome ?? null, rtCrea: rtArt?.rtCrea ?? null,
          artId: rtArt?.artId ?? null, artNumero: rtArt?.artNumero ?? null,
          equipamentos: { create: ids.map((equipamentoId) => ({ equipamentoId })) },
          ...(tipoOsId ? {
            cronograma: { create: [{
              tipoOsId, dataInicio: daEntrega ? paraData(daEntrega) : vigencia.dataInicio, intervaloMeses: intervalo, diaExecucao: daEntrega && !diaEscolhido ? sugerida!.diaExecucao : dia,
              fimSemana: antiga?.fimSemana ?? FIM_SEMANA_PADRAO, criadoEm: new Date(agora.getTime() + n),
            }] },
          } : {}),
        },
        select: { id: true },
      });
      const fora = (daProposta.length ? daProposta : doLocal).length - ids.length;
      await registrarHistorico(tx, {
        pmocId: plano.id, usuarioId: ator.usuarioId, acao: `Plano criado em rascunho a partir do contrato ${c.numero}`,
        detalhes: [
          `Vigência: ${dataBR(vig.dataInicio)} a ${dataBR(vig.dataExpiracao)}.`,
          `${ids.length === 1 ? "1 equipamento" : `${ids.length} equipamentos`} do local${fora ? ` (${fora === 1 ? "1 ficou de fora: já está" : `${fora} ficaram de fora: já estão`} em outro plano vigente)` : ""}.`,
          tipoOsId ? separadas ? `Cronograma: todos os equipamentos, com visita a cada ${textoRepetir(separadas)}, como no contrato.` : "Cronograma: todos os equipamentos, na frequência do contrato." : "Sem cronograma: nenhum tipo de OS de preventiva ou PMOC cadastrado.",
        ].join(" "),
      });
      r.criados.push({ id: plano.id, nome, local: u.nome, equipamentos: ids.length, comCronograma: !!tipoOsId });
    }
    return r;
  }, { timeout: 30_000 });
}
