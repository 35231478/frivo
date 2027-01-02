/**
 * GARANTIA E RETORNO — leitura no banco (lote 8). Sempre dentro da empresa da sessão.
 * A regra (prazo, textos, quando pode marcar) está em lib/garantia/regras.ts.
 */
import { orcamentosACobrarDaOs, type OrcamentoDaGarantia } from "@/lib/garantia/orcamento-server";
import type { QuemVe } from "@/lib/escopo/proprios";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { situacaoGarantia, type SituacaoGarantia } from "@/lib/equipamento-garantia";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { movimentosDasOs } from "@/lib/estoque/custo-os-server";
import { comprasDaOsForaDoEstoque } from "@/lib/compras/custo-na-obra-server";
import {
  GARANTIA_SEM_RENOVAR_DESDE, GARANTIA_SERVICO_DIAS_PADRAO, fimGarantiaPeca, fimGarantiaServico, motivoNaoMarcarGarantia, rotuloDaOsDe, situacaoDoFim,
  type PecaEmGarantia, type ServicoAnterior,
} from "./regras";

export async function garantiaServicoDias(empresaId: string): Promise<number> {
  const cfg = await prisma.configuracao.findUnique({ where: { empresaId }, select: { garantiaServicoDias: true } });
  return cfg?.garantiaServicoDias ?? GARANTIA_SERVICO_DIAS_PADRAO;
}

/**
 * O serviço que abre prazo de garantia: toda OS concluída antes da regra (o prazo já informado continua) e, desde então,
 * a que não é retorno em garantia nem a preventiva do contrato ou do cronograma do PMOC.
 */
const ABRE_PRAZO: Prisma.OrdemServicoWhereInput = {
  OR: [
    { dataConclusao: { lt: GARANTIA_SEM_RENOVAR_DESDE } },
    {
      emGarantia: false, origem: { not: "RECORRENTE" }, pmocExecucoes: { none: {} },
      OR: [{ periodoRecorrencia: null }, { periodoRecorrencia: { not: { startsWith: "PMOC:" } } }],
    },
  ],
};

/**
 * A OS concluída que responde pela garantia: a última que abriu prazo. Sem nenhuma, o último retorno aponta a OS original
 * dele (`original`), e a última preventiva responde por ela mesma.
 */
async function osDaGarantia(empresaId: string, concluidas: Prisma.OrdemServicoWhereInput): Promise<{ id: string; original?: boolean } | null> {
  const ultima = (where: Prisma.OrdemServicoWhereInput) => prisma.ordemServico.findFirst({
    where, orderBy: [{ dataConclusao: "desc" }, { id: "desc" }], select: { id: true, emGarantia: true, garantiaDeOsId: true },
  });
  const servico = await ultima({ AND: [concluidas, ABRE_PRAZO] });
  if (servico) return { id: servico.id };
  const os = await ultima(concluidas);
  const original = os?.emGarantia && os.garantiaDeOsId ? await ultima({ empresaId, id: os.garantiaDeOsId, status: "CONCLUIDA" }) : null;
  return original ? { id: original.id, original: true } : os && { id: os.id };
}

/** `clienteId`: o serviço feito para outro cliente (o equipamento mudou de dono) não dá garantia a este */
export interface AlvoDaGarantia { equipamentoIds: string[]; unidadeId?: string | null; clienteId?: string | null }

/**
 * O último serviço CONCLUÍDO antes de `referencia` no mesmo equipamento (o da OS ou o atendido numa atividade
 * concluída). Sem equipamento: o último no mesmo local. A situação da garantia é a da data de referência (a abertura
 * da OS nova): a OS aberta dentro do prazo continua "em garantia" depois que o prazo passa.
 * A preventiva e o retorno em garantia não renovam o prazo (osDaGarantia).
 */
export async function servicoAnterior(
  empresaId: string, alvo: AlvoDaGarantia, opts: { referencia?: Date; excetoOsId?: string; dias?: number; osId?: string | null } = {},
): Promise<ServicoAnterior | null> {
  const referencia = opts.referencia ?? new Date();
  const ids = [...new Set(alvo.equipamentoIds.filter(Boolean))];
  if (!opts.osId && !ids.length && !alvo.unidadeId) return null;
  // Sem o cliente dito: o do local ou o de hoje do equipamento
  const doCliente = async () => (opts.osId ? null : alvo.clienteId ?? (alvo.unidadeId
    ? await prisma.unidade.findFirst({ where: { id: alvo.unidadeId, empresaId }, select: { clienteId: true } })
    : (await prisma.equipamento.findFirst({ where: { id: ids[0], empresaId }, select: { unidade: { select: { clienteId: true } } } }))?.unidade)?.clienteId);
  // As OS que atenderam o equipamento numa atividade concluída vêm antes, pelo índice do equipamento: num OU só, o banco
  // conferia as atividades de cada uma das OS concluídas da empresa (40 mil OS = meio segundo na OS aberta)
  const [clienteAchado, pelaAtividade] = await Promise.all([doCliente(), !opts.osId && ids.length
    ? prisma.atividadeOs.findMany({ where: { status: "CONCLUIDA", ordemServico: { empresaId }, equipamentos: { some: { equipamentoId: { in: ids } } } }, select: { ordemServicoId: true }, distinct: ["ordemServicoId"] })
    : []]);
  const clienteId = clienteAchado ?? alvo.clienteId;
  const base: Prisma.OrdemServicoWhereInput = {
    empresaId, status: "CONCLUIDA", dataConclusao: { not: null, lte: referencia },
    ...(opts.excetoOsId && { id: { not: opts.excetoOsId } }),
    ...(clienteId && { clienteId }),
  };
  const daGarantia = opts.osId ? null : await osDaGarantia(empresaId, {
    ...base, ...(ids.length ? { OR: [{ equipamentoId: { in: ids } }, { id: { in: pelaAtividade.map((a) => a.ordemServicoId) } }] } : { unidadeId: alvo.unidadeId! }),
  });
  if (!opts.osId && !daGarantia) return null;
  if (daGarantia?.original) return servicoAnterior(empresaId, alvo, { ...opts, osId: daGarantia.id });
  if (daGarantia) base.id = daGarantia.id;
  // `osId`: a OS original já gravada na OS de garantia (não procura outra)
  const where: Prisma.OrdemServicoWhereInput = opts.osId ? { empresaId, id: opts.osId } : ids.length
    ? { ...base, OR: [{ equipamentoId: { in: ids } }, { id: { in: pelaAtividade.map((a) => a.ordemServicoId) } }] }
    : { ...base, unidadeId: alvo.unidadeId! };
  // A OS e as visitas dela saem juntas (lib/ler-por-partes), com o prazo da empresa e as peças: em fila eram nove idas ao banco
  const [os, dias, pecasDoEquipamento] = await Promise.all([lerPorPartes({
    where, orderBy: [{ dataConclusao: "desc" }, { id: "desc" }],
    select: {
      id: true, numero: true, chamadoNumero: true, dataConclusao: true, equipamentoId: true,
      equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true } },
      atividades: {
        where: { status: "CONCLUIDA" }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
        select: { ...SELECT_QUEM_CONTA, equipamentos: { select: { equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true } } } } },
      },
    },
  } satisfies Prisma.OrdemServicoFindFirstArgs, (a) => prisma.ordemServico.findFirst(a), 2), opts.dias ?? garantiaServicoDias(empresaId),
    ids.length ? pecasEmGarantia(empresaId, { equipamentoIds: ids }, { clienteId, referencia, excetoOsId: opts.excetoOsId }) : []]);
  if (!os?.dataConclusao) return null;

  const fim = fimGarantiaServico(os.dataConclusao, dias);
  const tecnicoIds = [...new Set(os.atividades.flatMap((a) => quemConta(a)))];
  const nomes = tecnicoIds.length
    ? new Map((await prisma.tecnico.findMany({ where: { id: { in: tecnicoIds }, empresaId }, select: { id: true, nome: true } })).map((t) => [t.id, t.nome]))
    : new Map<string, string>();
  // O equipamento em comum (quando a busca foi por equipamento)
  const equipamentos = [os.equipamento, ...os.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamento))].filter((e): e is NonNullable<typeof e> => !!e);
  const emComum = equipamentos.find((e) => ids.includes(e.id)) ?? null;
  return {
    osId: os.id, rotulo: rotuloDaOsDe(os), concluidaEm: os.dataConclusao.toISOString(), fim: fim.toISOString(),
    situacao: situacaoDoFim(fim, referencia), porLocal: !ids.length,
    equipamento: emComum ? rotuloDoEquipamento(emComum) : null,
    tecnicos: tecnicoIds.filter((id) => nomes.has(id)).map((id) => ({ id, nome: nomes.get(id)! })),
    // Sem equipamento na OS: só as peças deste serviço (as dos outros aparelhos do local não dizem nada aqui)
    pecas: ids.length ? pecasDoEquipamento : await pecasEmGarantia(empresaId, { osId: os.id }, { clienteId, referencia, excetoOsId: opts.excetoOsId }),
  };
}

/**
 * As peças com garantia do fabricante, de TODOS os serviços concluídos do equipamento: a preventiva feita depois não
 * apaga a garantia do compressor trocado antes. A peça lançada em outro aparelho da mesma OS e a tirada da OS não contam;
 * a lançada sem dizer o aparelho vale para os da OS. A mesma peça trocada de novo fica com a garantia da última troca.
 */
async function pecasEmGarantia(
  empresaId: string, alvo: { equipamentoIds: string[] } | { osId: string }, op: { clienteId?: string | null; referencia: Date; excetoOsId?: string },
): Promise<PecaEmGarantia[]> {
  const ids = "osId" in alvo ? [] : alvo.equipamentoIds;
  const naOs: Prisma.OrdemServicoWhereInput = { status: "CONCLUIDA", dataConclusao: { not: null, lte: op.referencia }, ...(op.excetoOsId && { id: { not: op.excetoOsId } }), ...(op.clienteId && { clienteId: op.clienteId }) };
  const lista = await prisma.atividadeMaterial.findMany({
    where: {
      empresaId, removidoEm: null, doCliente: false, produto: { garantiaFabricanteMeses: { gt: 0 } }, atividade: { status: { not: "CANCELADA" } }, ordemServico: naOs,
      ...("osId" in alvo ? { ordemServicoId: alvo.osId } : {
        OR: [{ equipamentoId: { in: ids } }, { equipamentoId: null, OR: [{ ordemServico: { equipamentoId: { in: ids } } }, { atividade: { equipamentos: { some: { equipamentoId: { in: ids } } } } }] }],
      }),
    },
    select: {
      descricao: true, produto: { select: { nome: true, garantiaFabricanteMeses: true } },
      equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true } },
      ordemServico: { select: { id: true, numero: true, chamadoNumero: true, dataConclusao: true } },
    },
  });
  const pecas = new Map<string, PecaEmGarantia>();
  for (const m of lista) {
    const fim = fimGarantiaPeca(m.ordemServico.dataConclusao!, m.produto!.garantiaFabricanteMeses!).toISOString();
    const nome = m.produto!.nome, chave = `${nome}|${m.equipamento?.id ?? ""}`;
    const antes = pecas.get(chave);
    if (antes && antes.fim >= fim) continue;
    pecas.set(chave, {
      nome, fim, situacao: situacaoDoFim(fim, op.referencia), osId: m.ordemServico.id, osRotulo: rotuloDaOsDe(m.ordemServico),
      // O aparelho só aparece quando há mais de um na OS nova
      equipamento: ids.length > 1 && m.equipamento ? rotuloDoEquipamento(m.equipamento) : null,
    });
  }
  return [...pecas.values()].sort((a, b) => b.fim.localeCompare(a.fim) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** A garantia do fabricante dos equipamentos (a mesma situação da ficha do equipamento: vigente, vencendo, vencida). */
export async function garantiaDosEquipamentos(empresaId: string, equipamentoIds: string[], hoje: Date = new Date()) {
  const ids = [...new Set(equipamentoIds.filter(Boolean))];
  if (!ids.length) return [];
  const [lista, prazos] = await Promise.all([
    prisma.equipamento.findMany({ where: { id: { in: ids }, empresaId, garantiaAte: { not: null } }, select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, garantiaAte: true } }),
    prazosAvisoDaEmpresa(empresaId),
  ]);
  return lista
    .map((e) => ({ id: e.id, rotulo: rotuloDoEquipamento(e), fim: e.garantiaAte!.toISOString(), situacao: situacaoGarantia(e.garantiaAte, hoje, prazos.garantiaEquipamento) as SituacaoGarantia }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

/** Os equipamentos da OS: o da OS e os das atividades não canceladas. */
export async function equipamentosDaOs(empresaId: string, osId: string): Promise<string[]> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { equipamentoId: true, atividades: { where: { status: { not: "CANCELADA" } }, select: { equipamentos: { select: { equipamentoId: true } } } } },
  });
  if (!os) return [];
  return [...new Set([os.equipamentoId, ...os.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))].filter((x): x is string => !!x))];
}

/**
 * O CUSTO da OS de garantia: a compra direta para ela e as peças que saíram do estoque, pelo custo médio da hora (a regra da
 * margem, lib/estoque/custo-os), e as despesas de campo aprovadas. Mão de obra não entra: não há custo por hora do técnico.
 */
export async function custoDaGarantia(empresaId: string, osId: string): Promise<{ materiais: number; despesas: number; total: number }> {
  const [movimentos, despesas, compras] = await Promise.all([
    movimentosDasOs(prisma, empresaId, { osIds: [osId] }),
    prisma.despesaCampo.aggregate({ where: { empresaId, ordemServicoId: osId, status: "APROVADA" }, _sum: { valor: true } }),
    comprasDaOsForaDoEstoque(prisma, empresaId, { osIds: [osId] }),
  ]);
  const arred = (v: number) => Math.round(v * 100) / 100;
  // O valor já vem positivo na saída e negativo no estorno
  const materiais = arred(movimentos.reduce((t, m) => t + (m.valor ?? 0), 0) + compras.reduce((t, c) => t + c.valor, 0));
  const desp = arred(Number(despesas._sum.valor ?? 0));
  return { materiais, despesas: desp, total: arred(materiais + desp) };
}

export interface GarantiaNaOs {
  emGarantia: boolean;
  /** Na OS de garantia, a OS original gravada; nas outras, o último serviço no mesmo equipamento ou local */
  servico: ServicoAnterior | null;
  equipamentos: { id: string; rotulo: string; fim: string; situacao: SituacaoGarantia }[];
  /** Só na OS de garantia e para quem vê custo */
  custo: { materiais: number; despesas: number; total: number } | null;
  /** Por que não dá para marcar como garantia (null = dá) */
  motivoNaoMarcar: string | null;
  /** Fora do prazo, quem tem "Dar garantia fora do prazo" pode dar por cortesia (com motivo) */
  podeCortesia: boolean;
  /** Na OS de garantia por cortesia, o motivo gravado */
  cortesiaMotivo: string | null;
  /** D-34: a empresa paga comissão ao técnico e esta garantia não é cortesia (a tela explica quem não recebe) */
  comissaoSoDeOutro: boolean;
  /** D-35: na OS de garantia, os orçamentos aprovados dela que continuam para faturar */
  orcamentosACobrar: OrcamentoDaGarantia[];
}

/** O que o topo da OS mostra de garantia (lote 8). Tolerante: quem chama segura o erro e a OS abre sem o selo. */
export async function garantiaNaOs(
  empresaId: string,
  os: { id: string; status: string; criadoEm: Date; clienteId?: string; unidadeId: string | null; emGarantia: boolean; garantiaDeOsId: string | null; garantiaCortesiaMotivo?: string | null },
  /** `temFatura`: a resposta ou a leitura dela, que sai junto com as outras */
  opts: { verCusto: boolean; temFatura: boolean | Promise<boolean>; podeCortesia?: boolean; quem?: QuemVe },
): Promise<GarantiaNaOs> {
  const semCortesia = os.emGarantia && !!os.garantiaDeOsId && !os.garantiaCortesiaMotivo;
  const lerServico = async () => {
    const equipamentoIds = await equipamentosDaOs(empresaId, os.id);
    return Promise.all([
      os.emGarantia && os.garantiaDeOsId
        ? servicoAnterior(empresaId, { equipamentoIds, unidadeId: os.unidadeId, clienteId: os.clienteId }, { referencia: os.criadoEm, osId: os.garantiaDeOsId, excetoOsId: os.id })
        : servicoAnterior(empresaId, { equipamentoIds, unidadeId: os.unidadeId, clienteId: os.clienteId }, { referencia: os.criadoEm, excetoOsId: os.id }),
      // Como o serviço e as peças: vale a data de abertura. A garantia que vence com a OS aberta não some do topo
      garantiaDosEquipamentos(empresaId, equipamentoIds, os.criadoEm),
    ]);
  };
  const [temFatura, [servico, equipamentos], custo, regrasDoTecnico, orcamentosACobrar] = await Promise.all([
    opts.temFatura,
    lerServico(),
    os.emGarantia && opts.verCusto ? custoDaGarantia(empresaId, os.id) : null,
    semCortesia ? prisma.comissaoRegra.count({ where: { empresaId, papel: "EXECUTOR", ativo: true } }) : 0,
    os.emGarantia && opts.quem ? orcamentosACobrarDaOs(empresaId, os.id, opts.quem) : [],
  ]);
  return {
    emGarantia: os.emGarantia, servico, equipamentos, custo, orcamentosACobrar,
    motivoNaoMarcar: os.emGarantia ? null : motivoNaoMarcarGarantia({ servico, temFatura, cancelada: os.status === "CANCELADA" }),
    // A cortesia só vale para o serviço vencido, sem fatura e com a OS não cancelada (o motivo a tela pede)
    podeCortesia: !os.emGarantia && !!opts.podeCortesia && servico?.situacao === "vencida" && !temFatura && os.status !== "CANCELADA",
    cortesiaMotivo: os.emGarantia ? os.garantiaCortesiaMotivo ?? null : null,
    comissaoSoDeOutro: regrasDoTecnico > 0,
  };
}
