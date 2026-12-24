/**
 * PMOC — RENOVAÇÃO anual (servidor): lê o plano de origem, monta a prévia do diálogo e cria o plano
 * novo. As regras (o que vai, o que fica, para onde vai cada data) são as de lib/pmoc-renovacao.
 */
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { prisma } from "@/lib/prisma";
import { cobertoPeloPlano, dataBR, dataISO } from "@/lib/pmoc";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { paraData } from "@/lib/pmoc-server";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import {
  PREFIXO_RENOVACAO_GERADA, acaoRenovacaoGerada, acaoRenovadoDe, comReferencia, lerReferencia, nomeDaRenovacao, planejarRenovacao, resumoDoQueFoi, vigenciaProposta,
  type ExecutorDaOrigem, type ItemDeOrigem, type OrigemRenovacao, type PlanoRenovacao, type RenovacaoInput, type Vigencia,
} from "@/lib/pmoc-renovacao";

/** Um item do cronograma de origem, com o que o diálogo mostra dele */
export interface ItemDaPrevia extends ItemDeOrigem { servico: string; aplicaA: string }
export interface PreviaRenovacao {
  pmoc: { id: string; nome: string } & Vigencia;
  /** O que o diálogo propõe; nome e datas podem ser mudados antes de confirmar */
  proposta: { nome: string } & Vigencia;
  equipamentos: { id: string; rotulo: string; ativo: boolean }[];
  itens: ItemDaPrevia[];
  /** Quem executa: o do plano (sem `servico`) e o de cada item que troca */
  executores: ExecutorDaOrigem[];
  /** Quantos ambientes climatizados o plano tem */
  ambientes: number;
  /** Renovações já geradas a partir deste plano que continuam ativas */
  renovacoes: { id: string; nome: string }[];
}

const SELECT_EXECUTOR = {
  tecnico: { select: { id: true, nome: true, ativo: true } },
  equipe: { select: { id: true, nome: true, status: true } },
} as const;

const SELECT_ORIGEM = {
  id: true, nome: true, descricao: true, clienteId: true, unidadeId: true, dataInicio: true, dataExpiracao: true,
  responsavelTecnicoId: true, rtNome: true, rtCrea: true, contratoId: true,
  tecnicoPadrao: SELECT_EXECUTOR.tecnico, equipePadrao: SELECT_EXECUTOR.equipe,
  ambientes: {
    orderBy: { criadoEm: "asc" },
    select: { nome: true, setor: true, areaM2: true, areaEstimada: true, ocupantesFixos: true, ocupantesFlutuantes: true, atividade: true, cargaTermicaBtuh: true },
  },
  equipamentos: { select: { equipamento: { select: { id: true, ativo: true, nome: true, marca: true, modelo: true, patrimonio: true, unidade: { select: { clienteId: true } } } } } },
  cronograma: {
    orderBy: { criadoEm: "asc" },
    select: {
      id: true, ativo: true, tipoEquipamentoId: true, equipamentoId: true, tipoOsId: true, dataInicio: true, intervaloMeses: true, diaExecucao: true,
      fimSemana: true, criadoEm: true, tecnico: SELECT_EXECUTOR.tecnico, equipe: SELECT_EXECUTOR.equipe,
      tipoOs: { select: { nome: true } }, tipoEquipamento: { select: { nome: true } },
      equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true } },
    },
  },
} as const;

type QuemExecuta = { tecnico: { id: string; nome: string; ativo: boolean } | null; equipe: { id: string; nome: string; status: string } | null };
const executorDaOrigem = (e: QuemExecuta, servico?: string): ExecutorDaOrigem | null => {
  const quem = e.tecnico ? { rotulo: e.tecnico.nome, ativo: e.tecnico.ativo } : e.equipe ? { rotulo: rotuloEquipe(e.equipe.nome), ativo: e.equipe.status === "ATIVA" } : null;
  return quem && { ...quem, ...(servico ? { servico } : {}) };
};
/** Só vai quem está ativo: com um inativo, a OS nasceria sem técnico */
const executorQueVai = (e: QuemExecuta) => ({ tecnicoId: e.tecnico?.ativo ? e.tecnico.id : null, equipeId: !e.tecnico && e.equipe?.status === "ATIVA" ? e.equipe.id : null });

type Equip = { nome: string | null; marca: string; modelo: string; patrimonio: string | null };
const rotuloEquipamento = (e: Equip) => [e.patrimonio, nomeOuFabricante(e)].filter(Boolean).join(" · ");

async function carregarOrigem(pmocId: string, empresaId: string) {
  const p = await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: SELECT_ORIGEM });
  if (!p) return null;
  const vigencia: Vigencia = { dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! };
  const itens: ItemDaPrevia[] = p.cronograma.map((i) => ({
    id: i.id, ativo: i.ativo, tipoEquipamentoId: i.tipoEquipamentoId, equipamentoId: i.equipamentoId, tipoOsId: i.tipoOsId,
    dataInicio: dataISO(i.dataInicio)!, intervaloMeses: i.intervaloMeses, diaExecucao: i.diaExecucao, fimSemana: i.fimSemana, criadoEm: i.criadoEm.toISOString(),
    servico: i.tipoOs.nome,
    aplicaA: i.equipamento ? rotuloEquipamento(i.equipamento) : i.tipoEquipamento ? i.tipoEquipamento.nome : "Todos os equipamentos",
  }));
  // O que mudou para outro cliente não passa para o plano novo, como o inativo (lib/pmoc › cobertoPeloPlano)
  const equipamentos = p.equipamentos.map((v) => ({ id: v.equipamento.id, ativo: cobertoPeloPlano(v.equipamento, p.clienteId), rotulo: rotuloEquipamento(v.equipamento) }));
  const origem: OrigemRenovacao = { pmoc: vigencia, equipamentos, itens };
  const executores = [
    executorDaOrigem({ tecnico: p.tecnicoPadrao, equipe: p.equipePadrao }), ...p.cronograma.filter((i) => i.ativo).map((i) => executorDaOrigem(i, i.tipoOs.nome)),
  ].filter((e): e is ExecutorDaOrigem => !!e);
  return { p, vigencia, itens, equipamentos, origem, executores };
}

/** Planos ativos desta empresa já gerados como renovação deste (pela linha do histórico) */
export async function renovacoesDoPlano(pmocId: string, empresaId: string): Promise<{ id: string; nome: string }[]> {
  const linhas = await prisma.pmocHistorico.findMany({ where: { pmocId, acao: { startsWith: PREFIXO_RENOVACAO_GERADA } }, select: { detalhes: true }, orderBy: { criadoEm: "asc" } });
  const ids = [...new Set(linhas.map((l) => lerReferencia(l.detalhes).pmocId).filter((id): id is string => !!id))];
  if (!ids.length) return [];
  return prisma.pmoc.findMany({ where: { id: { in: ids }, empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { criadoEm: "asc" } });
}

/** O que o diálogo "Renovar" mostra (null = o plano não existe nesta empresa) */
export async function previaDaRenovacao(pmocId: string, empresaId: string): Promise<PreviaRenovacao | null> {
  const o = await carregarOrigem(pmocId, empresaId);
  if (!o) return null;
  const nova = vigenciaProposta(o.vigencia.dataExpiracao);
  return {
    pmoc: { id: o.p.id, nome: o.p.nome, ...o.vigencia },
    proposta: { nome: nomeDaRenovacao(o.p.nome, o.vigencia, nova), ...nova },
    equipamentos: o.equipamentos,
    itens: o.itens.filter((i) => i.ativo),
    executores: o.executores, ambientes: o.p.ambientes.length,
    renovacoes: await renovacoesDoPlano(pmocId, empresaId),
  };
}

export interface ResultadoRenovacao { id: string; plano: PlanoRenovacao }

/**
 * Cria o plano novo, em RASCUNHO, com os equipamentos ativos, o cronograma deslocado, quem executa e os ambientes, e
 * liga os dois planos pelo histórico. Tudo numa transação. Não leva ART, link público, histórico, avisos, ocorrências nem
 * execuções: nada disso é lido do plano de origem. Devolve null se o plano não é desta empresa.
 */
export async function renovarPmoc(pmocId: string, ator: { empresaId: string; usuarioId: string }, d: RenovacaoInput, agora: Date = new Date()): Promise<ResultadoRenovacao | null> {
  const o = await carregarOrigem(pmocId, ator.empresaId);
  if (!o) return null;
  const nova: Vigencia = { dataInicio: d.dataInicio, dataExpiracao: d.dataExpiracao };
  const plano = planejarRenovacao(o.origem, nova);
  const doPlano = executorQueVai({ tecnico: o.p.tecnicoPadrao, equipe: o.p.equipePadrao });
  const doItem = new Map(o.p.cronograma.map((i) => [i.id, executorQueVai(i)]));
  const id = await prisma.$transaction(async (tx) => {
    const novo = await tx.pmoc.create({
      data: {
        empresaId: ator.empresaId, criadoPorId: ator.usuarioId, status: "RASCUNHO",
        nome: d.nome, descricao: o.p.descricao, clienteId: o.p.clienteId, unidadeId: o.p.unidadeId,
        dataInicio: paraData(d.dataInicio), dataExpiracao: paraData(d.dataExpiracao),
        responsavelTecnicoId: o.p.responsavelTecnicoId, rtNome: o.p.rtNome, rtCrea: o.p.rtCrea,
        // O plano renovado continua ligado ao mesmo contrato (as OS dele seguem no contrato — decisão C.2, 30/11)
        contratoId: o.p.contratoId,
        tecnicoPadraoId: doPlano.tecnicoId, equipePadraoId: doPlano.equipeId,
        equipamentos: { create: plano.equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
      },
      select: { id: true },
    });
    if (plano.itens.length) {
      await tx.pmocCronograma.createMany({
        // `criadoEm` um milissegundo depois do outro: a ordem de criação (o desempate da substituição) é a do plano de origem
        data: plano.itens.map((i, n) => ({
          pmocId: novo.id, tipoEquipamentoId: i.tipoEquipamentoId, equipamentoId: i.equipamentoId, tipoOsId: i.tipoOsId,
          dataInicio: paraData(i.dataInicio), intervaloMeses: i.intervaloMeses, diaExecucao: i.diaExecucao, fimSemana: i.fimSemana,
          ...doItem.get(i.origemId), criadoEm: new Date(agora.getTime() + n),
        })),
      });
    }
    if (o.p.ambientes.length) {
      await tx.pmocAmbiente.createMany({ data: o.p.ambientes.map((a, n) => ({ ...a, empresaId: ator.empresaId, pmocId: novo.id, criadoEm: new Date(agora.getTime() + n) })) });
    }
    await registrarHistorico(tx, {
      pmocId: novo.id, usuarioId: ator.usuarioId, acao: acaoRenovadoDe(o.p.nome),
      detalhes: comReferencia(`Vigência anterior: ${dataBR(o.vigencia.dataInicio)} a ${dataBR(o.vigencia.dataExpiracao)}. ${resumoDoQueFoi(plano, { ambientes: o.p.ambientes.length, executores: o.executores })}`, o.p.id),
    });
    await registrarHistorico(tx, {
      pmocId: o.p.id, usuarioId: ator.usuarioId, acao: acaoRenovacaoGerada(d.nome),
      detalhes: comReferencia(`Nova vigência: ${dataBR(d.dataInicio)} a ${dataBR(d.dataExpiracao)}. O plano novo nasce em rascunho.`, novo.id),
    });
    return novo.id;
  });
  return { id, plano };
}
