/**
 * OS CONTRATOS DE CADA EQUIPE no servidor (30/12): a contagem da lista de Equipes, a aba Contratos da gaveta e a troca em
 * lote. Conta só o contrato ativo (lib/contratos/vigencia): o encerrado e o suspenso ficam fora. A visita é a atividade de
 * OS do contrato, não cancelada, de tipo que usa a equipe do contrato (a corretiva não conta). De quem ela é: visitas-server.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioDiaBR, inicioHojeBR, inicioMesBR, partesBR } from "@/lib/fuso";
import { STATUS_OS_EM_ABERTO } from "@/lib/os/sem-tecnico";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { condContratoAtivo } from "@/lib/contratos/vigencia";
import { nomeDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva";
import { trocaDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva-server";
import { avisarTrocas, entraNaTroca, trocarExecutorDaAtividade, type TrocaFeita } from "@/lib/executor-futuras-server";
import { reservaDoContrato, type EquipeDoContrato, type Executor, type ExecutorComReserva } from "@/lib/pmoc-executor";
import { fraseDaReserva } from "@/lib/pmoc-executor-server";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { tiposQueUsamAEquipe, visitasPorQuem } from "@/lib/equipes/visitas-server";
import { SEM_EQUIPE, donoDoContrato, type ContratoDaEquipe, type SugestaoDeEquipe, type ResultadoMover, type VisitasDeQuemSai } from "@/lib/equipes/contratos-da-equipe";

type Db = Prisma.TransactionClient | typeof prisma;

/** Os contratos ativos da equipe (ou do colaborador, "t:<id>"), ou os que não têm nem um nem outro */
export const whereContratosDaEquipe = (empresaId: string, quem: string) => ({
  empresaId, ...condContratoAtivo(),
  ...(quem === SEM_EQUIPE ? { equipePreventivaId: null, tecnicoPreventivaId: null } : quem.startsWith("t:") ? { tecnicoPreventivaId: donoDoContrato(quem).tecnicoId } : { equipePreventivaId: quem }),
}) satisfies Prisma.ContratoWhereInput;

interface Visitas { noMes: number; proxima: Date | null }
/** As visitas de cada contrato, de quem quer que sejam: as deste mês (feitas e a fazer) e a próxima, de hoje em diante e ainda não concluída */
async function visitasDosContratos(empresaId: string, contratoIds: string[], agora: Date): Promise<Map<string, Visitas>> {
  const tipos = contratoIds.length ? await tiposQueUsamAEquipe(prisma, empresaId) : [];
  if (!tipos.length) return new Map();
  const mes = inicioMesBR(agora), proximo = inicioMesBR(agora, 1), hoje = inicioHojeBR(agora);
  const linhas = await prisma.$queryRaw<{ contrato: string; no_mes: number; proxima: Date | null }[]>`
    SELECT o.contrato_id AS contrato, (COUNT(*) FILTER (WHERE a.data_agendada < ${proximo}))::int AS no_mes,
           MIN(a.data_agendada) FILTER (WHERE a.data_agendada >= ${hoje} AND a.status <> 'CONCLUIDA'::"StatusAtividade") AS proxima
      FROM ordens_servico o JOIN atividades_os a ON a.ordem_servico_id = o.id AND a.empresa_id = o.empresa_id
     WHERE o.empresa_id = ${empresaId} AND o.contrato_id IN (${Prisma.join(contratoIds)}) AND o.status <> 'CANCELADA'::"StatusOS"
       AND a.status <> 'CANCELADA'::"StatusAtividade" AND a.tipo_os_id IN (${Prisma.join(tipos)}) AND a.data_agendada >= ${mes}
     GROUP BY o.contrato_id`;
  return new Map(linhas.map((l) => [l.contrato, { noMes: l.no_mes, proxima: l.proxima }]));
}

export interface NumerosDaEquipe { contratos: number; visitas: number }
/** Contratos e visitas no mês (lib/equipes/visitas-server) das equipes da página, e quantos contratos ativos estão sem equipe */
export async function numerosDasEquipes(empresaId: string, equipeIds: string[], comVisitas: boolean, agora = new Date()) {
  const [doBanco, semEquipe, visitas] = await Promise.all([
    equipeIds.length ? prisma.contrato.findMany({ where: { empresaId, ...condContratoAtivo(), equipePreventivaId: { in: equipeIds } }, select: { equipePreventivaId: true } }) : [],
    prisma.contrato.count({ where: whereContratosDaEquipe(empresaId, SEM_EQUIPE) }),
    comVisitas && equipeIds.length ? visitasPorQuem(empresaId, inicioMesBR(agora), inicioMesBR(agora, 1)) : null,
  ]);
  const porEquipe = new Map<string, NumerosDaEquipe>();
  const somar = (id: string, contratos: number, visitas: number) => { const n = porEquipe.get(id) ?? { contratos: 0, visitas: 0 }; porEquipe.set(id, { contratos: n.contratos + contratos, visitas: n.visitas + visitas }); };
  for (const c of doBanco) somar(c.equipePreventivaId!, 1, 0);
  for (const l of visitas?.linhas ?? []) if (l.quem && equipeIds.includes(l.quem)) somar(l.quem, 0, l.visitas);
  return { porEquipe, semEquipe };
}

const SELECT_CONTRATO = {
  id: true, numero: true, nome: true, cliente: { select: { nome: true, nomeFantasia: true } },
  unidades: { select: { unidade: { select: { nome: true, _count: { select: { equipamentos: { where: { ativo: true } } } } } } } },
  equipePreventiva: { select: { nome: true } }, tecnicoPreventiva: { select: { nome: true } },
} satisfies Prisma.ContratoSelect;

async function paraATela(empresaId: string, l: Prisma.ContratoGetPayload<{ select: typeof SELECT_CONTRATO }>[], comVisitas: boolean, agora: Date): Promise<ContratoDaEquipe[]> {
  const visitas = comVisitas ? await visitasDosContratos(empresaId, l.map((c) => c.id), agora) : null;
  return l.map((c) => {
    const v = visitas?.get(c.id);
    return {
      id: c.id, numero: c.numero, nome: c.nome, cliente: nomeExibido(c.cliente), equipe: nomeDaEquipePreventiva(c),
      locais: c.unidades.map((u) => u.unidade.nome).sort((a, b) => a.localeCompare(b, "pt-BR")),
      equipamentos: c.unidades.reduce((n, u) => n + u.unidade._count.equipamentos, 0),
      ...(visitas && { proximaVisita: v?.proxima ? chaveDiaBR(v.proxima) : null, visitasNoMes: v?.noMes ?? 0 }),
    };
  });
}

/** A aba Contratos: os da equipe (ou os sem equipe), pelo nome do cliente */
export async function contratosDaEquipe(empresaId: string, equipeId: string, comVisitas: boolean, agora = new Date()): Promise<ContratoDaEquipe[]> {
  const l = await prisma.contrato.findMany({ where: whereContratosDaEquipe(empresaId, equipeId), select: { ...SELECT_CONTRATO, clienteId: true } });
  const [itens, doMes, sugestoes] = await Promise.all([
    paraATela(empresaId, l, comVisitas, agora),
    equipeId !== SEM_EQUIPE && comVisitas ? visitasPorQuem(empresaId, inicioMesBR(agora), inicioMesBR(agora, 1), l.map((c) => c.id)) : null,
    equipeId === SEM_EQUIPE && comVisitas ? sugestoesDeEquipe(empresaId, l.map((c) => c.clienteId), agora) : null,
  ]);
  // As visitas no mês são as desta equipe: a que outra fez no mesmo contrato fica com a outra
  if (doMes) for (const c of itens) c.visitasNoMes = doMes.linhas.filter((v) => v.contrato === c.id && v.quem === equipeId).reduce((n, v) => n + v.visitas, 0);
  if (sugestoes) itens.forEach((c, i) => { c.sugestao = sugestoes.get(l[i].clienteId) ?? null; });
  return itens.sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR") || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
}

/**
 * A equipe que mais atendeu cada cliente nos últimos 12 meses, com o número de visitas concluídas (de qualquer tipo). Só a
 * equipe que ainda pode receber o contrato: ativa e com alguém ativo. Empate: a que atendeu por último.
 */
export async function sugestoesDeEquipe(empresaId: string, clienteIds: string[], agora = new Date()): Promise<Map<string, SugestaoDeEquipe>> {
  const clientes = [...new Set(clienteIds)];
  const equipes = clientes.length ? await prisma.equipe.findMany({ where: { empresaId, status: "ATIVA", membros: { some: { ativo: true } } }, select: { id: true, nome: true } }) : [];
  if (!equipes.length) return new Map();
  const { ano, mes, dia } = partesBR(agora), desde = inicioDiaBR(ano - 1, mes, dia);
  const linhas = await prisma.$queryRaw<{ cliente: string; equipe: string; n: number }[]>`
    SELECT DISTINCT ON (o.cliente_id) o.cliente_id AS cliente, x.equipe_id AS equipe, COUNT(DISTINCT a.id)::int AS n
      FROM ordens_servico o JOIN atividades_os a ON a.ordem_servico_id = o.id AND a.empresa_id = o.empresa_id
      CROSS JOIN LATERAL (SELECT a.equipe_id UNION SELECT ae.equipe_id FROM atividade_equipes ae WHERE ae.atividade_id = a.id) x
     WHERE o.empresa_id = ${empresaId} AND o.cliente_id IN (${Prisma.join(clientes)}) AND o.status <> 'CANCELADA'::"StatusOS"
       AND a.status = 'CONCLUIDA'::"StatusAtividade" AND COALESCE(a.concluida_em, a.data_agendada) >= ${desde} AND x.equipe_id IN (${Prisma.join(equipes.map((e) => e.id))})
     GROUP BY o.cliente_id, x.equipe_id
     ORDER BY o.cliente_id, COUNT(DISTINCT a.id) DESC, MAX(COALESCE(a.concluida_em, a.data_agendada)) DESC, x.equipe_id`;
  const nome = new Map(equipes.map((e) => [e.id, rotuloEquipe(e.nome)]));
  return new Map(linhas.map((l) => [l.cliente, { equipeId: l.equipe, nome: nome.get(l.equipe)!, visitas: l.n }]));
}

/** Adicionar contratos: os ativos que não são desta equipe, com a equipe atual. Os sem equipe vêm primeiro */
export async function contratosParaAdicionar(empresaId: string, equipeId: string, busca: string, limite = 50): Promise<{ itens: ContratoDaEquipe[]; total: number }> {
  const contem = { contains: busca, mode: "insensitive" as const };
  const where = {
    empresaId, ...condContratoAtivo(),
    AND: [
      { OR: [{ equipePreventivaId: null }, { equipePreventivaId: { not: equipeId } }] },
      ...(busca ? [{ OR: [{ numero: contem }, { nome: contem }, { cliente: { nome: contem } }, { cliente: { nomeFantasia: contem } }, { equipePreventiva: { nome: contem } }] }] : []),
    ],
  } satisfies Prisma.ContratoWhereInput;
  const [l, total] = await Promise.all([
    prisma.contrato.findMany({
      where, select: SELECT_CONTRATO, take: limite,
      orderBy: [{ equipePreventivaId: { sort: "asc", nulls: "first" } }, { tecnicoPreventivaId: { sort: "asc", nulls: "first" } }, { cliente: { nome: "asc" } }, { numero: "asc" }],
    }),
    prisma.contrato.count({ where }),
  ]);
  return { itens: await paraATela(empresaId, l, false, new Date()), total };
}

const SELECT_EQUIPE = { equipePreventivaId: true, tecnicoPreventivaId: true, equipeReservaId: true, tecnicoReservaId: true } as const;
const igual = (a: Executor, b: Executor) => a.tecnicoId === b.tecnicoId && a.equipeId === b.equipeId;
/** Quem atende hoje, com a reserva: a visita que ficou com a reserva também é da série */
const daEquipe = (c: EquipeDoContrato): ExecutorComReserva | null => (c.tecnicoPreventivaId || c.equipePreventivaId
  ? { tecnicoId: c.tecnicoPreventivaId ?? null, equipeId: c.tecnicoPreventivaId ? null : c.equipePreventivaId ?? null, reserva: reservaDoContrato(c) } : null);
/** A reserva do contrato depois da troca: sem titular, ou quando a reserva é quem assume, ela sai */
function reservaDepois(c: EquipeDoContrato, novo: Executor | null): Executor | null {
  const r = reservaDoContrato(c);
  return novo && r && !igual(novo, r) ? r : null;
}

const OS_NAO_INICIADA = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"] as const;
/**
 * As visitas futuras do contrato que a troca alcança: OS não iniciada, de hoje em diante, de tipo que usa a equipe do
 * contrato, e com a equipe anterior ou sem ninguém (lib/executor-futuras-server › entraNaTroca). Na OS do cronograma, só
 * quando a equipe vem do contrato: o item e o plano com executor próprio continuam com o deles.
 *
 * `comAtrasadas` (01/01, quem atende foi inativado): entram também as atrasadas, e quem diz se começou é a visita, não a OS.
 * A em andamento, a pausada (que segue em andamento) e a concluída nunca mudam.
 */
async function futurasDosContratos(db: Db, empresaId: string, contratos: { id: string; de: ExecutorComReserva | null }[], para: Executor, tipos: string[], agora: Date, comAtrasadas = false) {
  if (!contratos.length || !tipos.length) return [];
  const de = new Map(contratos.map((c) => [c.id, c.de]));
  const hoje = inicioHojeBR(agora);
  const atividades = await db.atividadeOs.findMany({
    where: {
      empresaId, status: "AGENDADA", dataAgendada: comAtrasadas ? { not: null } : { gte: hoje }, tipoOsId: { in: tipos },
      ordemServico: {
        empresaId, contratoId: { in: [...de.keys()] }, planoVisitas: null,
        ...(comAtrasadas ? { status: { in: [...STATUS_OS_EM_ABERTO] } } : { status: { in: [...OS_NAO_INICIADA] }, atividades: { none: { status: { in: ["EM_ANDAMENTO", "CONCLUIDA"] } } } }),
      },
      equipamentos: { none: { feito: true } }, avisosCliente: { none: { registradoEm: { gte: hoje } } },
    },
    select: {
      id: true, tecnicoId: true, equipeId: true, tipoOsId: true, dataAgendada: true,
      ordemServico: { select: {
        id: true, numero: true, contratoId: true,
        pmocExecucoes: { select: { cronograma: { select: { tecnicoId: true, equipeId: true } }, pmoc: { select: { tecnicoPadraoId: true, equipePadraoId: true } } } },
      } },
    },
    orderBy: [{ dataAgendada: "asc" }, { id: "asc" }],
  });
  return atividades.filter((a) => {
    const proprio = a.ordemServico.pmocExecucoes.some((x) => x.cronograma.tecnicoId || x.cronograma.equipeId || x.pmoc.tecnicoPadraoId || x.pmoc.equipePadraoId);
    return !proprio && entraNaTroca(a, de.get(a.ordemServico.contratoId!) ?? null, para);
  });
}

const jaEsta = (c: EquipeDoContrato, novo: Executor | null) => igual(daEquipe(c) ?? { tecnicoId: null, equipeId: null }, novo ?? { tecnicoId: null, equipeId: null });

const atrasada = (a: { dataAgendada: Date | null }, agora: Date) => !!a.dataAgendada && a.dataAgendada < inicioHojeBR(agora);

/** Quantas OS futuras iriam para quem assume */
export async function contarFuturasDosContratos(empresaId: string, contratoIds: string[], para: string, agora = new Date()): Promise<number> {
  return new Set((await alcancadasPelaTroca(empresaId, contratoIds, para, agora)).map((a) => a.ordemServico.id)).size;
}

/** Ao inativar quem atende: quantas visitas atrasadas e quantas futuras iriam para quem assume */
export async function contarVisitasDeQuemSai(empresaId: string, contratoIds: string[], para: string, agora = new Date()): Promise<VisitasDeQuemSai> {
  const l = await alcancadasPelaTroca(empresaId, contratoIds, para, agora, true), atrasadas = l.filter((a) => atrasada(a, agora)).length;
  return { atrasadas, futuras: l.length - atrasadas };
}

async function alcancadasPelaTroca(empresaId: string, contratoIds: string[], para: string, agora: Date, comAtrasadas = false) {
  const [cs, tipos] = await Promise.all([
    prisma.contrato.findMany({ where: { empresaId, id: { in: contratoIds } }, select: { id: true, ...SELECT_EQUIPE } }),
    tiposQueUsamAEquipe(prisma, empresaId),
  ]);
  const novo = donoDoContrato(para);
  return futurasDosContratos(prisma, empresaId, cs.filter((c) => !jaEsta(c, novo)).map((c) => ({ id: c.id, de: daEquipe(c) })), novo, tipos, agora, comAtrasadas);
}

/**
 * Passa os contratos para a equipe ou o colaborador (null = sem equipe) e, com `levarFuturas`, a série inteira das visitas
 * futuras não iniciadas deles. A reserva do contrato fica, a não ser que ela mesma assuma ou não haja mais titular. Cada
 * contrato é uma gravação inteira, com as OS dele, sob a trava dos planos ligados: não corre junto com um "Reagendar". Sem
 * equipe não mexe em OS. Contrato de outra empresa não é achado e fica de fora. `levarAtrasadas`: ao inativar quem atende, as
 * visitas atrasadas não iniciadas vão junto com as futuras.
 */
export async function moverContratos(
  ator: { empresaId: string; usuarioId: string }, contratoIds: string[], para: string | null, levarFuturas: boolean, agora = new Date(), levarAtrasadas = false,
): Promise<ResultadoMover> {
  const { empresaId, usuarioId } = ator;
  const comAtrasadas = levarFuturas && levarAtrasadas;
  const r: ResultadoMover = { contratos: 0, os: 0, ...(comAtrasadas && { visitas: { atrasadas: 0, futuras: 0 } }), ficaram: [] };
  const avisos: TrocaFeita[] = [];
  const novo: Executor | null = para ? donoDoContrato(para) : null;
  const tipos = novo && levarFuturas ? await tiposQueUsamAEquipe(prisma, empresaId) : [];
  try {
    for (const id of [...new Set(contratoIds)].sort()) {
      const daVez: TrocaFeita[] = [];
      const feito = await prisma.$transaction(async (tx) => {
        const planos = await tx.pmoc.findMany({ where: { empresaId, contratoId: id }, select: { id: true }, orderBy: { id: "asc" } });
        for (const p of planos) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-cronograma:${p.id}`}))`;
        await tx.$executeRaw`SELECT 1 FROM contratos WHERE id = ${id} AND empresa_id = ${empresaId} FOR UPDATE`;
        const c = await tx.contrato.findFirst({ where: { id, empresaId, ...condContratoAtivo() }, select: { id: true, numero: true, status: true, ...SELECT_EQUIPE } });
        if (!c || jaEsta(c, novo)) return null;
        const reserva = reservaDepois(c, novo);
        const depois = { equipePreventivaId: novo?.equipeId ?? null, tecnicoPreventivaId: novo?.tecnicoId ?? null, equipeReservaId: reserva?.equipeId ?? null, tecnicoReservaId: reserva?.tecnicoId ?? null };
        const troca = await trocaDaEquipePreventiva(tx, empresaId, c, depois);
        await tx.contrato.update({ where: { id, empresaId }, data: depois });
        await tx.contratoHistoricoStatus.create({ data: { empresaId, contratoId: id, statusAnterior: c.status, statusNovo: c.status, motivo: troca, usuarioId } });
        const os = new Set<string>(), visitas: VisitasDeQuemSai = { atrasadas: 0, futuras: 0 }, ficaram = new Map<string, string>();
        const alcancadas = novo && levarFuturas ? await futurasDosContratos(tx, empresaId, [{ id, de: daEquipe(c) }], novo, tipos, agora, comAtrasadas) : [];
        for (const a of alcancadas) {
          const comp = await trocarExecutorDaAtividade(tx, empresaId, a, { ...novo!, reserva }, a.tipoOsId!, daVez);
          if (!("responsavel" in comp)) { ficaram.set(a.ordemServico.numero, comp.motivo); continue; }
          const eraAtrasada = atrasada(a, agora);
          await tx.osHistorico.create({ data: { ordemServicoId: a.ordemServico.id, usuarioId, acao: "Equipe trocada pelo contrato", detalhes: `Contrato ${c.numero}: ${troca}.${eraAtrasada ? ` Visita atrasada, marcada para ${chaveDiaBR(a.dataAgendada!).split("-").reverse().join("/")}.` : ""}${fraseDaReserva(comp)}${comp.veiculo}` } });
          os.add(a.ordemServico.id); visitas[eraAtrasada ? "atrasadas" : "futuras"]++;
        }
        return { os: os.size, visitas, ficaram: [...ficaram].map(([numero, motivo]) => ({ numero, motivo })) };
      }, { timeout: 60_000, maxWait: 20_000 });
      if (!feito) continue;
      r.contratos++; r.os += feito.os; r.ficaram.push(...feito.ficaram); avisos.push(...daVez);
      if (r.visitas) { r.visitas.atrasadas += feito.visitas.atrasadas; r.visitas.futuras += feito.visitas.futuras; }
    }
  } finally {
    // Se um contrato falhar no meio do lote, quem teve OS trocada nos anteriores é avisado mesmo assim
    await avisarTrocas(empresaId, avisos);
  }
  return r;
}
