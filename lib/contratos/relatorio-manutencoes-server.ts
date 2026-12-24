import { prisma } from "@/lib/prisma";
import { dataAgendadaRecorrencia, ehOcorrencia, intervaloMeses } from "@/lib/recorrencia-helpers";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { periodoDaOs } from "@/lib/pmoc-cronograma";
import { SELECT_COMECOU } from "@/lib/os/comecou";
import { osAtrasada } from "@/lib/os/prazo-execucao";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";

/**
 * Contratos › Relatório de manutenções: um item por contrato ATIVO com manutenção prevista no mês.
 *
 * De onde vem a manutenção do mês (anotação do dono, 30/11 — decisão C.2):
 *  - **o plano de manutenção (PMOC) ligado ao contrato** — publicado, ativo — que tem execução no mês: a data prevista é
 *    a primeira do mês e a OS é a que o cronograma gerou (lida pela execução: vale também para a OS antiga do plano, de
 *    antes de a OS levar o contrato);
 *  - **a recorrência antiga do contrato**, que não gera mais OS: o contrato continua aparecendo no mês da frequência
 *    dele, com a OS que já existia (ou "pendente", o sinal para criar o plano).
 * O chamado do contrato não entra quando o plano já tem a OS do mês.
 * Contrato com mais de um local: a situação do mês sai de TODOS os locais (uma rede com 40 lojas só fica concluída com as
 * 40 feitas), e `locais` diz como está cada um.
 * Tudo filtrado pela empresa.
 */
export type StatusMes = "CONCLUIDO" | "EM_ANDAMENTO" | "PENDENTE" | "ATRASADO";

export interface OsDoMes { id: string; numero: string; status: string; previsaoConclusao: string | null; tecnicoId: string | null; tecnicoNome: string | null }
/** A manutenção do mês num local do contrato */
export interface ManutencaoDoLocal { unidadeId: string; nome: string; statusMes: StatusMes; dataAgendada: string; os: OsDoMes | null }

/** A situação do contrato no mês: o pior caso entre os locais; concluído só com todos feitos */
export function situacaoDosLocais(locais: readonly { statusMes: StatusMes }[]): StatusMes {
  if (locais.every((l) => l.statusMes === "CONCLUIDO")) return "CONCLUIDO";
  if (locais.some((l) => l.statusMes === "ATRASADO")) return "ATRASADO";
  return locais.some((l) => l.statusMes !== "PENDENTE") ? "EM_ANDAMENTO" : "PENDENTE";
}

/** O número, a situação e o técnico da OS só de quem a vê; a situação do mês continua contando com todas */
export function soOsVisiveis<T extends { os: OsDoMes | null; locais: ManutencaoDoLocal[] }>(itens: T[], visiveis: ReadonlySet<string>): T[] {
  const os = (o: OsDoMes | null) => (o && visiveis.has(o.id) ? o : null);
  return itens.map((i) => ({ ...i, os: os(i.os), locais: i.locais.map((l) => ({ ...l, os: os(l.os) })) }));
}
/** As OS que o relatório cita, para conferir quem as vê */
export const osCitadas = (itens: readonly { os: OsDoMes | null; locais: ManutencaoDoLocal[] }[]) =>
  [...new Set(itens.flatMap((i) => [i.os, ...i.locais.map((l) => l.os)]).flatMap((o) => (o ? [o.id] : [])))];
/** O filtro de colaborador: a OS do mês ou a de qualquer local */
export const temTecnico = (i: { os: OsDoMes | null; locais: ManutencaoDoLocal[] }, tecnicoId: string) =>
  i.os?.tecnicoId === tecnicoId || i.locais.some((l) => l.os?.tecnicoId === tecnicoId);

export async function manutencoesDoMes(empresaId: string, ano: number, mes: number, agora = new Date()) {
  const inicioMes = new Date(ano, mes - 1, 1, 0, 0, 0);
  const fimMes = new Date(ano, mes, 0, 23, 59, 59);
  const periodo = `${ano}-${String(mes).padStart(2, "0")}`;

  // Contratos ativos cuja vigência cobre o mês, com plano ligado ou com a recorrência antiga
  const contratos = await prisma.contrato.findMany({
    where: {
      empresaId, status: "ATIVO", dataInicio: { lte: fimMes }, OR: [{ dataFim: null }, { dataFim: { gte: inicioMes } }],
      AND: [{ OR: [{ recorrencia: true }, { pmocs: { some: { ativo: true, status: "PUBLICADO" } } }] }],
    },
    include: { cliente: { select: { id: true, nome: true, nomeFantasia: true } } },
  });
  const idsContratos = contratos.map((c) => c.id);

  // As execuções do mês dos planos ligados (o cronograma: o que o plano prevê para este mês)
  const execucoes = idsContratos.length ? await prisma.pmocExecucao.findMany({
    where: { periodo, pmoc: { empresaId, ativo: true, status: "PUBLICADO", contratoId: { in: idsContratos } } },
    select: { dataPrevista: true, ordemServicoId: true, equipamento: { select: { unidadeId: true } }, pmoc: { select: { contratoId: true } } },
  }) : [];
  const doPlano = new Map<string, { data: Date; osIds: Set<string> }>();
  for (const x of execucoes) {
    const cid = x.pmoc.contratoId!;
    const g = doPlano.get(cid) ?? { data: x.dataPrevista, osIds: new Set<string>() };
    if (x.dataPrevista < g.data) g.data = x.dataPrevista;
    if (x.ordemServicoId) g.osIds.add(x.ordemServicoId);
    doPlano.set(cid, g);
  }

  const doMes = contratos.filter((c) => doPlano.has(c.id) || (c.recorrencia && ehOcorrencia(c.dataInicio, ano, mes, c.frequenciaRecorrencia ? intervaloMeses(c.frequenciaRecorrencia) : passoCobranca(c))));
  const ids = doMes.map((c) => c.id);
  const osDoPlano = [...new Set([...doPlano.values()].flatMap((g) => [...g.osIds]))];

  // OS do mês: as do plano (pela execução) e as do contrato (pelo período ou pela previsão dentro do mês)
  const ossMes = ids.length
    ? await prisma.ordemServico.findMany({
        where: {
          empresaId,
          OR: [
            ...(osDoPlano.length ? [{ id: { in: osDoPlano } }] : []),
            { contratoId: { in: ids }, OR: [{ periodoRecorrencia: { in: [periodo, periodoDaOs(periodo)] } }, { previsaoConclusao: { gte: inicioMes, lte: fimMes } }] },
          ],
        },
        include: { responsavel: { select: { id: true, nome: true } }, atividades: { select: SELECT_COMECOU } },
        orderBy: [{ previsaoConclusao: "asc" }, { criadoEm: "asc" }],
      })
    : [];
  const contratoDaOsDoPlano = new Map<string, string>();
  for (const [cid, g] of doPlano) for (const osId of g.osIds) contratoDaOsDoPlano.set(osId, cid);
  // A OS que representa o mês: a primeira ainda aberta (a que falta fazer); todas fechadas, a concluída; a cancelada só
  // se não houver outra
  const peso = (s: string) => (s === "CANCELADA" ? 2 : s === "CONCLUIDA" ? 1 : 0);
  type Os = (typeof ossMes)[number];
  const osPorContrato = new Map<string, Os>();
  // Por contrato, os locais com manutenção no mês: os do cronograma (a data do primeiro equipamento) e os das OS
  const locaisPorContrato = new Map<string, Map<string, { data: Date | null; os: Os | null }>>();
  const localDe = (cid: string, unidadeId: string) => {
    const locais = locaisPorContrato.get(cid) ?? new Map<string, { data: Date | null; os: Os | null }>();
    locaisPorContrato.set(cid, locais);
    const l = locais.get(unidadeId) ?? { data: null, os: null };
    locais.set(unidadeId, l);
    return l;
  };
  const escolhida = (atual: Os | null | undefined, os: Os) => (!atual || peso(os.status) < peso(atual.status) ? os : atual);
  const osPorId = new Map(ossMes.map((o) => [o.id, o]));
  for (const x of execucoes) {
    const unidadeId = (x.ordemServicoId && osPorId.get(x.ordemServicoId)?.unidadeId) || x.equipamento.unidadeId;
    const l = localDe(x.pmoc.contratoId!, unidadeId);
    if (!l.data || x.dataPrevista < l.data) l.data = x.dataPrevista;
  }
  for (const os of ossMes) {
    const cid = contratoDaOsDoPlano.get(os.id) ?? os.contratoId;
    if (!cid || !ids.includes(cid)) continue;
    // com as OS do plano no mês, a manutenção é a delas: o chamado do mesmo mês não conta como feita nem como pendente
    if (os.chamadoNumero && doPlano.get(cid)?.osIds.size && !contratoDaOsDoPlano.has(os.id)) continue;
    osPorContrato.set(cid, escolhida(osPorContrato.get(cid), os));
    if (os.unidadeId) { const l = localDe(cid, os.unidadeId); l.os = escolhida(l.os, os); }
  }
  const idsLocais = [...new Set([...locaisPorContrato.values()].flatMap((m) => (m.size > 1 ? [...m.keys()] : [])))];
  const nomes = new Map(idsLocais.length
    ? (await prisma.unidade.findMany({ where: { empresaId, id: { in: idsLocais } }, select: { id: true, nome: true } })).map((l) => [l.id, l.nome]) : []);

  const situacao = (os: Os | null, agendada: Date): { statusMes: StatusMes; progresso: number } => {
    if (os && os.status !== "CANCELADA") {
      if (os.status === "CONCLUIDA") return { statusMes: "CONCLUIDO", progresso: 100 };
      // atrasada pelo PRAZO de execução (o próprio ou, sem ele, o dia previsto)
      return { statusMes: osAtrasada(os, agora) ? "ATRASADO" : "EM_ANDAMENTO", progresso: 50 };
    }
    return { statusMes: agendada < agora ? "ATRASADO" : "PENDENTE", progresso: 0 };
  };
  const osDoMes = (os: Os | null): OsDoMes | null => (os ? {
    id: os.id, numero: os.numero, status: os.status, previsaoConclusao: os.previsaoConclusao?.toISOString() ?? null, tecnicoId: os.responsavel?.id ?? null, tecnicoNome: os.responsavel?.nome ?? null,
  } : null);

  // Última manutenção concluída por contrato
  const ultimas = ids.length
    ? await prisma.ordemServico.groupBy({ by: ["contratoId"], where: { empresaId, contratoId: { in: ids }, status: "CONCLUIDA" }, _max: { dataConclusao: true } })
    : [];
  const ultimaPorContrato = new Map(ultimas.map((u) => [u.contratoId!, u._max.dataConclusao]));

  const itens = doMes.map((c) => {
    const os = osPorContrato.get(c.id) ?? null;
    const plano = doPlano.get(c.id);
    const agendada = plano ? plano.data : dataAgendadaRecorrencia(ano, mes, c.diaRecorrencia ?? c.diaVencimento ?? 1, c.fimSemanaRecorrencia);
    let { statusMes, progresso } = situacao(os, agendada);
    const doContrato = locaisPorContrato.get(c.id);
    const locais: ManutencaoDoLocal[] = doContrato && doContrato.size > 1 ? [...doContrato].map(([unidadeId, l]) => {
      const dia = l.data ?? l.os?.previsaoConclusao ?? agendada;
      return { unidadeId, nome: nomes.get(unidadeId) ?? "Local", statusMes: situacao(l.os, dia).statusMes, dataAgendada: dia.toISOString(), os: osDoMes(l.os) };
    }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })) : [];
    const locaisFeitos = locais.filter((l) => l.statusMes === "CONCLUIDO").length;
    if (locais.length) { statusMes = situacaoDosLocais(locais); progresso = Math.floor((locaisFeitos / locais.length) * 100); }
    const ultima = ultimaPorContrato.get(c.id);
    return {
      contratoId: c.id, numero: c.numero, cliente: nomeExibido(c.cliente), clienteId: c.cliente.id,
      periodicidade: c.periodicidade, intervaloMeses: c.intervaloMeses, valorMensal: c.valorMensal ? Number(c.valorMensal) : null,
      /** De onde vem a manutenção do mês: o plano ligado ou a recorrência antiga (que não gera mais OS) */
      origem: plano ? ("PLANO" as const) : ("RECORRENCIA_ANTIGA" as const),
      statusMes, progresso,
      /** Só do contrato com mais de um local no mês; com um local, a OS do mês já diz tudo */
      locais, locaisFeitos,
      dataAgendada: agendada.toISOString(),
      os: osDoMes(os),
      ultimaManutencao: ultima ? ultima.toISOString() : null,
    };
  });
  const clientes = [...new Map(doMes.map((c) => [c.cliente.id, { value: c.cliente.id, label: nomeExibido(c.cliente) }])).values()];
  return { itens, clientes };
}
