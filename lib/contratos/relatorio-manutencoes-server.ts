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
 * Tudo filtrado pela empresa.
 */
export type StatusMes = "CONCLUIDO" | "EM_ANDAMENTO" | "PENDENTE" | "ATRASADO";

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
    select: { dataPrevista: true, ordemServicoId: true, pmoc: { select: { contratoId: true } } },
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
  const osPorContrato = new Map<string, (typeof ossMes)[number]>();
  for (const os of ossMes) {
    const cid = contratoDaOsDoPlano.get(os.id) ?? os.contratoId;
    if (!cid || !ids.includes(cid)) continue;
    const atual = osPorContrato.get(cid);
    if (!atual || peso(os.status) < peso(atual.status)) osPorContrato.set(cid, os);
  }

  // Última manutenção concluída por contrato
  const ultimas = ids.length
    ? await prisma.ordemServico.groupBy({ by: ["contratoId"], where: { empresaId, contratoId: { in: ids }, status: "CONCLUIDA" }, _max: { dataConclusao: true } })
    : [];
  const ultimaPorContrato = new Map(ultimas.map((u) => [u.contratoId!, u._max.dataConclusao]));

  const itens = doMes.map((c) => {
    const os = osPorContrato.get(c.id) ?? null;
    const plano = doPlano.get(c.id);
    const agendada = plano ? plano.data : dataAgendadaRecorrencia(ano, mes, c.diaRecorrencia ?? c.diaVencimento ?? 1, c.fimSemanaRecorrencia);
    let statusMes: StatusMes;
    let progresso: number;
    if (os && os.status !== "CANCELADA") {
      if (os.status === "CONCLUIDA") { statusMes = "CONCLUIDO"; progresso = 100; }
      // atrasada pelo PRAZO de execução (o próprio ou, sem ele, o dia previsto)
      else if (osAtrasada(os, agora)) { statusMes = "ATRASADO"; progresso = 50; }
      else { statusMes = "EM_ANDAMENTO"; progresso = 50; }
    } else if (agendada < agora) { statusMes = "ATRASADO"; progresso = 0; }
    else { statusMes = "PENDENTE"; progresso = 0; }
    const ultima = ultimaPorContrato.get(c.id);
    return {
      contratoId: c.id, numero: c.numero, cliente: nomeExibido(c.cliente), clienteId: c.cliente.id,
      periodicidade: c.periodicidade, intervaloMeses: c.intervaloMeses, valorMensal: c.valorMensal ? Number(c.valorMensal) : null,
      /** De onde vem a manutenção do mês: o plano ligado ou a recorrência antiga (que não gera mais OS) */
      origem: plano ? ("PLANO" as const) : ("RECORRENCIA_ANTIGA" as const),
      statusMes, progresso,
      dataAgendada: agendada.toISOString(),
      os: os ? { id: os.id, numero: os.numero, status: os.status, previsaoConclusao: os.previsaoConclusao?.toISOString() ?? null, tecnicoId: os.responsavel?.id ?? null, tecnicoNome: os.responsavel?.nome ?? null } : null,
      ultimaManutencao: ultima ? ultima.toISOString() : null,
    };
  });
  const clientes = [...new Map(doMes.map((c) => [c.cliente.id, { value: c.cliente.id, label: nomeExibido(c.cliente) }])).values()];
  return { itens, clientes };
}
