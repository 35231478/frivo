/**
 * PMOC — RENOVAÇÃO anual (servidor): lê o plano de origem, monta a prévia do diálogo e cria o plano
 * novo. As regras (o que vai, o que fica, para onde vai cada data) são as de lib/pmoc-renovacao.
 */
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { prisma } from "@/lib/prisma";
import { cobertoPeloPlano, contarCobertos, dataBR, dataISO, efeitoDoContrato, hojeISO, pendenciasPublicacao } from "@/lib/pmoc";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { artQueCobre, artsDosContratos } from "@/lib/pmoc-rt-art-do-contrato-server";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { paraData } from "@/lib/pmoc-server";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import {
  PREFIXO_RENOVACAO_GERADA, acaoRenovacaoGerada, acaoRenovadoDe, comReferencia, lerReferencia, nomeDaRenovacao, planejarRenovacao, resumoDoQueFoi, vigenciaProposta,
  type ExecutorDaOrigem, type ItemDeOrigem, type LinhaDoLote, type OrigemRenovacao, type PlanoRenovacao, type RenovacaoInput, type SituacaoRenovacao, type Vigencia,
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
  /** Equipamentos ativos dos locais do plano que não estão em nenhum plano em vigor ou por vir: entram se forem marcados */
  novos: { id: string; rotulo: string; local: string }[];
  /** O contrato ligado: até quando vai (null = sem contrato) */
  contrato: { id: string; numero: string; fim: string | null; reajusteMes: number | null } | null;
}

const SELECT_EXECUTOR = {
  tecnico: { select: { id: true, nome: true, ativo: true } },
  equipe: { select: { id: true, nome: true, status: true } },
} as const;

const SELECT_ORIGEM = {
  id: true, nome: true, descricao: true, clienteId: true, unidadeId: true, dataInicio: true, dataExpiracao: true,
  responsavelTecnicoId: true, rtNome: true, rtCrea: true, contratoId: true,
  contrato: { select: { id: true, numero: true, dataFim: true, reajusteAtivo: true, reajusteMesAniversario: true, reajusteDataBase: true } },
  tecnicoPadrao: SELECT_EXECUTOR.tecnico, equipePadrao: SELECT_EXECUTOR.equipe,
  ambientes: {
    orderBy: { criadoEm: "asc" },
    select: { nome: true, setor: true, areaM2: true, areaEstimada: true, ocupantesFixos: true, ocupantesFlutuantes: true, atividade: true, cargaTermicaBtuh: true },
  },
  equipamentos: { select: { equipamento: { select: { id: true, ativo: true, nome: true, marca: true, modelo: true, patrimonio: true, unidadeId: true, unidade: { select: { clienteId: true } } } } } },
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

/* ───────── o que entrou no local depois do plano ───────── */

interface OrigemDosLocais { id: string; clienteId: string; unidades: string[] }
const origemDosLocais = (p: { id: string; clienteId: string; unidadeId: string; equipamentos: { equipamento: { ativo: boolean; unidadeId: string; unidade: { clienteId: string } | null } }[] }): OrigemDosLocais => ({
  id: p.id, clienteId: p.clienteId,
  unidades: [...new Set([p.unidadeId, ...p.equipamentos.filter((v) => cobertoPeloPlano(v.equipamento, p.clienteId)).map((v) => v.equipamento.unidadeId)])],
});

/**
 * Por plano: os equipamentos ativos dos locais dele que não estão em NENHUM plano ativo em vigor ou por vir (nem neste).
 * Quem entrou no meio do ano e ficou de fora aparece na renovação em vez de ser esquecido por mais um ano.
 */
async function equipamentosSemPlano(empresaId: string, planos: OrigemDosLocais[], agora = new Date()): Promise<Map<string, { id: string; rotulo: string; local: string }[]>> {
  const unidades = [...new Set(planos.flatMap((p) => p.unidades))];
  const livres = unidades.length ? await prisma.equipamento.findMany({
    where: {
      empresaId, ativo: true, unidadeId: { in: unidades },
      pmocs: { none: { pmoc: { empresaId, ativo: true, OR: [{ id: { in: planos.map((p) => p.id) } }, { dataExpiracao: { gte: paraData(hojeISO(agora)) } }] } } },
    },
    select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, unidadeId: true, unidade: { select: { nome: true, clienteId: true } } },
    orderBy: [{ unidadeId: "asc" }, { patrimonio: "asc" }, { criadoEm: "asc" }],
  }) : [];
  return new Map(planos.map((p) => [p.id, livres.filter((e) => p.unidades.includes(e.unidadeId) && e.unidade?.clienteId === p.clienteId)
    .map((e) => ({ id: e.id, rotulo: rotuloEquipamento(e), local: e.unidade!.nome }))]));
}

/* ───────── a ligação entre o plano e a renovação dele ───────── */

export interface RenovacaoDoPlano { id: string; nome: string; status: SituacaoRenovacao }
/** A renovação ativa de cada plano da empresa (a publicada na frente do rascunho). Sem `ids`, de todos os planos */
export async function renovacoesDosPlanos(empresaId: string, ids?: string[]): Promise<Map<string, RenovacaoDoPlano>> {
  const linhas = await prisma.pmocHistorico.findMany({
    where: { acao: { startsWith: PREFIXO_RENOVACAO_GERADA }, pmoc: { empresaId }, ...(ids ? { pmocId: { in: ids } } : {}) },
    select: { pmocId: true, detalhes: true }, orderBy: { criadoEm: "asc" },
  });
  const pares = linhas.flatMap((l) => { const para = lerReferencia(l.detalhes).pmocId; return para ? [{ de: l.pmocId, para }] : []; });
  const saida = new Map<string, RenovacaoDoPlano>();
  if (!pares.length) return saida;
  const novos = new Map((await prisma.pmoc.findMany({ where: { id: { in: [...new Set(pares.map((x) => x.para))] }, empresaId, ativo: true }, select: { id: true, nome: true, status: true } })).map((p) => [p.id, p]));
  for (const { de, para } of pares) {
    const n = novos.get(para);
    if (n && saida.get(de)?.status !== "PUBLICADO") saida.set(de, n as RenovacaoDoPlano);
  }
  return saida;
}
/** Os planos cuja próxima vigência já está publicada: não têm mais o que avisar */
export const planosRenovadosEPublicados = async (empresaId: string): Promise<string[]> =>
  [...(await renovacoesDosPlanos(empresaId))].filter(([, r]) => r.status === "PUBLICADO").map(([id]) => id);

/** Os planos marcados na lista, com o que a janela "Renovar" e a "Publicar" mostram, na ordem de expiração */
export async function previaDoLote(empresaId: string, ids: string[]): Promise<LinhaDoLote[]> {
  const planos = await prisma.pmoc.findMany({
    where: { id: { in: ids }, empresaId }, orderBy: [{ dataExpiracao: "asc" }, { nome: "asc" }],
    select: {
      id: true, nome: true, ativo: true, status: true, clienteId: true, unidadeId: true, dataInicio: true, dataExpiracao: true, rtNome: true, rtCrea: true, artNumero: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      contratoId: true, contrato: { select: { numero: true, status: true, dataFim: true } },
      equipamentos: { select: { equipamento: { select: { ativo: true, unidadeId: true, unidade: { select: { clienteId: true } } } } } },
    },
  });
  const [renovacoes, novos, arts] = await Promise.all([
    renovacoesDosPlanos(empresaId, ids), equipamentosSemPlano(empresaId, planos.map(origemDosLocais)),
    artsDosContratos(empresaId, planos.filter((p) => p.status === "RASCUNHO" && !p.artNumero?.trim()).flatMap((p) => (p.contratoId ? [p.contratoId] : []))),
  ]);
  return planos.map((p) => {
    const vigencia = { dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! }, nova = vigenciaProposta(vigencia.dataExpiracao);
    const total = contarCobertos(p.equipamentos.map((v) => v.equipamento), p.clienteId), fim = dataISO(p.contrato?.dataFim);
    const art = p.artNumero?.trim() || (p.contratoId && artQueCobre(arts.get(p.contratoId), vigencia.dataInicio)?.numero) || null;
    return {
      id: p.id, nome: p.nome, cliente: nomeExibido(p.cliente), ativo: p.ativo, status: p.status, contratoEncerrado: efeitoDoContrato(p.contrato) === "ENCERRADO",
      vigencia, proposta: { nome: nomeDaRenovacao(p.nome, vigencia, nova), ...nova },
      equipamentos: total, inativos: p.equipamentos.length - total, novos: novos.get(p.id)?.length ?? 0,
      renovacao: renovacoes.get(p.id) ?? null,
      contratoAte: p.contrato && fim && fim < nova.dataExpiracao ? { numero: p.contrato.numero, fim } : null,
      faltam: p.status === "RASCUNHO" ? pendenciasPublicacao({ ...p, artNumero: art }, total) : [],
    };
  });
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
  const c = o.p.contrato;
  return {
    pmoc: { id: o.p.id, nome: o.p.nome, ...o.vigencia },
    proposta: { nome: nomeDaRenovacao(o.p.nome, o.vigencia, nova), ...nova },
    equipamentos: o.equipamentos,
    itens: o.itens.filter((i) => i.ativo),
    executores: o.executores, ambientes: o.p.ambientes.length,
    renovacoes: await renovacoesDoPlano(pmocId, empresaId),
    novos: (await equipamentosSemPlano(empresaId, [origemDosLocais(o.p)])).get(pmocId) ?? [],
    contrato: c && { id: c.id, numero: c.numero, fim: dataISO(c.dataFim), reajusteMes: c.reajusteAtivo ? c.reajusteDataBase ? c.reajusteDataBase.getUTCMonth() + 1 : c.reajusteMesAniversario : null },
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
  // Só entra o que a prévia ofereceu: do mesmo cliente, de um local do plano e fora de outro plano
  const pedidos = new Set(d.equipamentosNovos ?? []);
  const entram = pedidos.size ? ((await equipamentosSemPlano(ator.empresaId, [origemDosLocais(o.p)], agora)).get(pmocId) ?? []).filter((e) => pedidos.has(e.id)).map((e) => e.id) : [];
  plano.equipamentoIds.push(...entram);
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
      detalhes: comReferencia(`Vigência anterior: ${dataBR(o.vigencia.dataInicio)} a ${dataBR(o.vigencia.dataExpiracao)}. ${resumoDoQueFoi(plano, { ambientes: o.p.ambientes.length, executores: o.executores })}${entram.length ? ` ${entram.length === 1 ? "Entrou 1 equipamento novo" : `Entraram ${entram.length} equipamentos novos`} do local.` : ""}`, o.p.id),
    });
    await registrarHistorico(tx, {
      pmocId: o.p.id, usuarioId: ator.usuarioId, acao: acaoRenovacaoGerada(d.nome),
      detalhes: comReferencia(`Nova vigência: ${dataBR(d.dataInicio)} a ${dataBR(d.dataExpiracao)}. O plano novo nasce em rascunho.`, novo.id),
    });
    return novo.id;
  });
  return { id, plano };
}
