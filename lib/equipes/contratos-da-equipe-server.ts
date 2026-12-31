/**
 * OS CONTRATOS DE CADA EQUIPE no servidor (30/12): a contagem da lista de Equipes, a aba Contratos da gaveta e a troca em
 * lote. Conta só o contrato ativo (lib/contratos/vigencia): o encerrado e o suspenso ficam fora. A visita é a atividade de
 * OS do contrato, não cancelada, de tipo que usa a equipe do contrato (a corretiva não conta).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioHojeBR, inicioMesBR } from "@/lib/fuso";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { condContratoAtivo } from "@/lib/contratos/vigencia";
import { nomeDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva";
import { TIPO_USA_EQUIPE_DO_CONTRATO, trocaDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva-server";
import { avisarTrocas, entraNaTroca, trocarExecutorDaAtividade, type TrocaFeita } from "@/lib/executor-futuras-server";
import type { Executor } from "@/lib/pmoc-executor";
import { SEM_EQUIPE, type ContratoDaEquipe, type ResultadoMover } from "@/lib/equipes/contratos-da-equipe";

type Db = Prisma.TransactionClient | typeof prisma;

/** Os contratos ativos da equipe, ou os que não têm equipe nem colaborador */
export const whereContratosDaEquipe = (empresaId: string, equipeId: string) => ({
  empresaId, ...condContratoAtivo(),
  ...(equipeId === SEM_EQUIPE ? { equipePreventivaId: null, tecnicoPreventivaId: null } : { equipePreventivaId: equipeId }),
}) satisfies Prisma.ContratoWhereInput;

const tiposQueUsam = async (db: Db, empresaId: string) => (await db.tipoOs.findMany({ where: { empresaId, ...TIPO_USA_EQUIPE_DO_CONTRATO }, select: { id: true } })).map((t) => t.id);

interface Visitas { noMes: number; proxima: Date | null }
/** As visitas de cada contrato: as deste mês (feitas e a fazer) e a próxima, de hoje em diante e ainda não concluída */
async function visitasDosContratos(empresaId: string, contratoIds: string[], agora: Date): Promise<Map<string, Visitas>> {
  const tipos = contratoIds.length ? await tiposQueUsam(prisma, empresaId) : [];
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
/** Contratos e visitas no mês das equipes da página, e quantos contratos ativos estão sem equipe */
export async function numerosDasEquipes(empresaId: string, equipeIds: string[], comVisitas: boolean, agora = new Date()) {
  const [doBanco, semEquipe] = await Promise.all([
    equipeIds.length ? prisma.contrato.findMany({ where: { empresaId, ...condContratoAtivo(), equipePreventivaId: { in: equipeIds } }, select: { id: true, equipePreventivaId: true } }) : [],
    prisma.contrato.count({ where: whereContratosDaEquipe(empresaId, SEM_EQUIPE) }),
  ]);
  const visitas = comVisitas ? await visitasDosContratos(empresaId, doBanco.map((c) => c.id), agora) : new Map<string, Visitas>();
  const porEquipe = new Map<string, NumerosDaEquipe>();
  for (const c of doBanco) {
    const n = porEquipe.get(c.equipePreventivaId!) ?? { contratos: 0, visitas: 0 };
    porEquipe.set(c.equipePreventivaId!, { contratos: n.contratos + 1, visitas: n.visitas + (visitas.get(c.id)?.noMes ?? 0) });
  }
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
  const l = await prisma.contrato.findMany({ where: whereContratosDaEquipe(empresaId, equipeId), select: SELECT_CONTRATO });
  return (await paraATela(empresaId, l, comVisitas, agora)).sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR") || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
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

const daEquipe = (c: { equipePreventivaId: string | null; tecnicoPreventivaId: string | null }): Executor | null =>
  c.tecnicoPreventivaId ? { tecnicoId: c.tecnicoPreventivaId, equipeId: null } : c.equipePreventivaId ? { tecnicoId: null, equipeId: c.equipePreventivaId } : null;

const OS_NAO_INICIADA = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"] as const;
/**
 * As visitas futuras do contrato que a troca alcança: OS não iniciada, de hoje em diante, de tipo que usa a equipe do
 * contrato, e com a equipe anterior ou sem ninguém (lib/executor-futuras-server › entraNaTroca). Na OS do cronograma, só
 * quando a equipe vem do contrato: o item e o plano com executor próprio continuam com o deles.
 */
async function futurasDosContratos(db: Db, empresaId: string, contratos: { id: string; de: Executor | null }[], para: Executor, tipos: string[], agora: Date) {
  if (!contratos.length || !tipos.length) return [];
  const de = new Map(contratos.map((c) => [c.id, c.de]));
  const hoje = inicioHojeBR(agora);
  const atividades = await db.atividadeOs.findMany({
    where: {
      empresaId, status: "AGENDADA", dataAgendada: { gte: hoje }, tipoOsId: { in: tipos },
      ordemServico: { empresaId, contratoId: { in: [...de.keys()] }, status: { in: [...OS_NAO_INICIADA] }, planoVisitas: null, atividades: { none: { status: { in: ["EM_ANDAMENTO", "CONCLUIDA"] } } } },
      equipamentos: { none: { feito: true } }, avisosCliente: { none: { registradoEm: { gte: hoje } } },
    },
    select: {
      id: true, tecnicoId: true, equipeId: true, tipoOsId: true,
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

const jaEsta = (c: { equipePreventivaId: string | null; tecnicoPreventivaId: string | null }, para: string | null) => !c.tecnicoPreventivaId && c.equipePreventivaId === para;

/** Quantas OS futuras iriam para a equipe nova */
export async function contarFuturasDosContratos(empresaId: string, contratoIds: string[], para: string, agora = new Date()): Promise<number> {
  const [cs, tipos] = await Promise.all([
    prisma.contrato.findMany({ where: { empresaId, id: { in: contratoIds } }, select: { id: true, equipePreventivaId: true, tecnicoPreventivaId: true } }),
    tiposQueUsam(prisma, empresaId),
  ]);
  const l = await futurasDosContratos(prisma, empresaId, cs.filter((c) => !jaEsta(c, para)).map((c) => ({ id: c.id, de: daEquipe(c) })), { tecnicoId: null, equipeId: para }, tipos, agora);
  return new Set(l.map((a) => a.ordemServico.id)).size;
}

/**
 * Passa os contratos para a equipe (null = sem equipe) e, com `levarFuturas`, as OS futuras não iniciadas deles. Cada
 * contrato é uma gravação inteira, com as OS dele, sob a trava dos planos ligados: não corre junto com um "Reagendar". Sem
 * equipe não mexe em OS. Contrato de outra empresa não é achado e fica de fora.
 */
export async function moverContratos(
  ator: { empresaId: string; usuarioId: string }, contratoIds: string[], para: string | null, levarFuturas: boolean, agora = new Date(),
): Promise<ResultadoMover> {
  const { empresaId, usuarioId } = ator;
  const r: ResultadoMover = { contratos: 0, os: 0, ficaram: [] };
  const avisos: TrocaFeita[] = [];
  const novo: Executor | null = para ? { tecnicoId: null, equipeId: para } : null;
  const tipos = novo && levarFuturas ? await tiposQueUsam(prisma, empresaId) : [];
  try {
    for (const id of [...new Set(contratoIds)].sort()) {
      const daVez: TrocaFeita[] = [];
      const feito = await prisma.$transaction(async (tx) => {
        const planos = await tx.pmoc.findMany({ where: { empresaId, contratoId: id }, select: { id: true }, orderBy: { id: "asc" } });
        for (const p of planos) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-cronograma:${p.id}`}))`;
        await tx.$executeRaw`SELECT 1 FROM contratos WHERE id = ${id} AND empresa_id = ${empresaId} FOR UPDATE`;
        const c = await tx.contrato.findFirst({ where: { id, empresaId, ...condContratoAtivo() }, select: { id: true, numero: true, status: true, equipePreventivaId: true, tecnicoPreventivaId: true } });
        if (!c || jaEsta(c, para)) return null;
        const depois = { equipePreventivaId: para, tecnicoPreventivaId: null };
        const troca = await trocaDaEquipePreventiva(tx, empresaId, c, depois);
        await tx.contrato.update({ where: { id, empresaId }, data: depois });
        await tx.contratoHistoricoStatus.create({ data: { empresaId, contratoId: id, statusAnterior: c.status, statusNovo: c.status, motivo: troca, usuarioId } });
        const os = new Set<string>(), ficaram = new Map<string, string>();
        const alcancadas = novo && levarFuturas ? await futurasDosContratos(tx, empresaId, [{ id, de: daEquipe(c) }], novo, tipos, agora) : [];
        for (const a of alcancadas) {
          const comp = await trocarExecutorDaAtividade(tx, empresaId, a, novo!, a.tipoOsId!, daVez);
          if (!("responsavel" in comp)) { ficaram.set(a.ordemServico.numero, comp.motivo); continue; }
          await tx.osHistorico.create({ data: { ordemServicoId: a.ordemServico.id, usuarioId, acao: "Equipe trocada pelo contrato", detalhes: `Contrato ${c.numero}: ${troca}.${comp.veiculo}` } });
          os.add(a.ordemServico.id);
        }
        return { os: os.size, ficaram: [...ficaram].map(([numero, motivo]) => ({ numero, motivo })) };
      }, { timeout: 60_000, maxWait: 20_000 });
      if (!feito) continue;
      r.contratos++; r.os += feito.os; r.ficaram.push(...feito.ficaram); avisos.push(...daVez);
    }
  } finally {
    // Se um contrato falhar no meio do lote, quem teve OS trocada nos anteriores é avisado mesmo assim
    await avisarTrocas(empresaId, avisos);
  }
  return r;
}
