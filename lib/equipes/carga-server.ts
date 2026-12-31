/**
 * A CARGA DA EQUIPE no servidor (31/12): as visitas dos contratos ativos em cada mês, com a mesma régua da aba Contratos
 * (contratos-da-equipe-server): atividade de OS do contrato, não cancelada, de tipo que usa a equipe do contrato. O PMOC já
 * gera as OS até o fim da vigência, então a visita futura é a visita real, sem projeção.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioDiaBR, inicioMesBR, partesBR } from "@/lib/fuso";
import { condContratoAtivo } from "@/lib/contratos/vigencia";
import { nomeDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { SELECT_AUSENCIA } from "@/lib/operacao/ausencia";
import { horasDaAtividade } from "@/lib/projetos/custo-real";
import { tempoDeExecucaoMs } from "@/lib/pausas/regras";
import { donoDoContrato } from "@/lib/equipes/contratos-da-equipe";
import { tiposQueUsamAEquipe } from "@/lib/equipes/contratos-da-equipe-server";
import { MESES_DA_CARGA, PEDIDO_VAZIO, jornadaDaEquipe, ocupacao, somar, type MesDaCarga, type OcupacaoAntesDepois, type PedidoDoMes } from "@/lib/equipes/carga";

/** Os meses "AAAA-MM", a partir do corrente */
const mesesDesde = (agora: Date, n: number) => Array.from({ length: n }, (_, i) => chaveDiaBR(inicioMesBR(agora, i)).slice(0, 7));
type PorContrato = Map<string, PedidoDoMes[]>;

/** A média, em minutos, das visitas já feitas em cada local nos últimos 12 meses: do início à conclusão, sem as pausas */
async function mediaDosLocais(empresaId: string, unidadeIds: string[], tipos: string[], agora: Date): Promise<Map<string, number>> {
  if (!unidadeIds.length) return new Map();
  const { ano, mes, dia } = partesBR(agora);
  const feitas = await prisma.atividadeOs.findMany({
    where: { empresaId, status: "CONCLUIDA", tipoOsId: { in: tipos }, concluidaEm: { gte: inicioDiaBR(ano - 1, mes, dia) }, iniciadaEm: { not: null }, ordemServico: { empresaId, unidadeId: { in: unidadeIds }, status: { not: "CANCELADA" } } },
    select: { iniciadaEm: true, concluidaEm: true, pausas: { select: { inicio: true, fim: true } }, ordemServico: { select: { unidadeId: true } } },
  });
  const soma = new Map<string, { min: number; n: number }>();
  for (const a of feitas) {
    const min = horasDaAtividade(a.iniciadaEm, a.concluidaEm, a.pausas, tempoDeExecucaoMs) * 60;
    if (min < 1) continue; // sem tempo registrado não diz quanto a visita dura
    const s = soma.get(a.ordemServico.unidadeId!) ?? { min: 0, n: 0 };
    soma.set(a.ordemServico.unidadeId!, { min: s.min + min, n: s.n + 1 });
  }
  return new Map([...soma].map(([id, s]) => [id, Math.round(s.min / s.n)]));
}

/** O que cada contrato pede em cada mês */
async function pedidoDosContratos(empresaId: string, contratoIds: string[], meses: string[], agora: Date): Promise<PorContrato> {
  const r: PorContrato = new Map();
  const tipos = contratoIds.length ? await tiposQueUsamAEquipe(prisma, empresaId) : [];
  if (!tipos.length) return r;
  const linhas = await prisma.$queryRaw<{ contrato: string; mes: string; unidade: string | null; visitas: number; equipamentos: number; minutos: number; sem: number }[]>`
    SELECT o.contrato_id AS contrato, to_char(a.data_agendada AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') AS mes, o.unidade_id AS unidade,
           COUNT(*)::int AS visitas, COALESCE(SUM(e.n), 0)::int AS equipamentos,
           COALESCE(SUM(a.duracao_min) FILTER (WHERE a.duracao_min > 0), 0)::int AS minutos, (COUNT(*) FILTER (WHERE COALESCE(a.duracao_min, 0) <= 0))::int AS sem
      FROM ordens_servico o JOIN atividades_os a ON a.ordem_servico_id = o.id AND a.empresa_id = o.empresa_id
      LEFT JOIN LATERAL (SELECT COUNT(*) AS n FROM atividade_equipamentos ae WHERE ae.atividade_id = a.id) e ON TRUE
     WHERE o.empresa_id = ${empresaId} AND o.contrato_id IN (${Prisma.join(contratoIds)}) AND o.status <> 'CANCELADA'::"StatusOS"
       AND a.status <> 'CANCELADA'::"StatusAtividade" AND a.tipo_os_id IN (${Prisma.join(tipos)})
       AND a.data_agendada >= ${inicioMesBR(agora)} AND a.data_agendada < ${inicioMesBR(agora, meses.length)}
     GROUP BY 1, 2, 3`;
  const media = await mediaDosLocais(empresaId, [...new Set(linhas.filter((l) => l.sem && l.unidade).map((l) => l.unidade!))], tipos, agora);
  for (const l of linhas) {
    const i = meses.indexOf(l.mes);
    if (i < 0) continue;
    const doLocal = l.unidade ? media.get(l.unidade) : undefined;
    const daVez: PedidoDoMes = { visitas: l.visitas, equipamentos: l.equipamentos, minutos: l.minutos + (doLocal ? doLocal * l.sem : 0), semDuracao: doLocal ? 0 : l.sem };
    const doContrato = r.get(l.contrato) ?? meses.map(() => PEDIDO_VAZIO);
    doContrato[i] = somar(doContrato[i], daVez);
    r.set(l.contrato, doContrato);
  }
  return r;
}

/** A jornada, em minutos, de cada equipe (ou do colaborador "t:<id>") em cada mês */
async function jornadas(empresaId: string, quem: string[], meses: string[], agora: Date): Promise<Map<string, (number | null)[]>> {
  const donos = quem.map((q) => ({ q, ...donoDoContrato(q) }));
  const ids = (l: (string | null)[]) => l.filter((x): x is string => !!x);
  const membro = { where: { ativo: true }, select: { id: true, ...SELECT_AUSENCIA } } as const;
  const [equipes, tecnicos, feriados] = await Promise.all([
    prisma.equipe.findMany({ where: { empresaId, id: { in: ids(donos.map((d) => d.equipeId)) } }, select: { id: true, membros: membro } }),
    prisma.tecnico.findMany({ where: { empresaId, id: { in: ids(donos.map((d) => d.tecnicoId)) } }, select: membro.select }),
    feriadosDaEmpresa(prisma, empresaId),
  ]);
  const hoje = chaveDiaBR(agora);
  return new Map(donos.map((d) => {
    const membros = d.tecnicoId ? tecnicos.filter((t) => t.id === d.tecnicoId) : equipes.find((e) => e.id === d.equipeId)?.membros ?? [];
    return [d.q, meses.map((m) => jornadaDaEquipe(membros, m, feriados, hoje))];
  }));
}

const quemAtende = (c: { equipePreventivaId: string | null; tecnicoPreventivaId: string | null }) => (c.tecnicoPreventivaId ? `t:${c.tecnicoPreventivaId}` : c.equipePreventivaId);

async function contratosDe(empresaId: string, quem: string[]) {
  const donos = quem.map(donoDoContrato), ids = (l: (string | null)[]) => l.filter((x): x is string => !!x);
  return prisma.contrato.findMany({
    where: { empresaId, ...condContratoAtivo(), OR: [{ equipePreventivaId: { in: ids(donos.map((d) => d.equipeId)) } }, { tecnicoPreventivaId: { in: ids(donos.map((d) => d.tecnicoId)) } }] },
    select: { id: true, equipePreventivaId: true, tecnicoPreventivaId: true },
  });
}

/** A carga de cada equipe (ou colaborador), mês a mês. A lista de Equipes pede só o mês corrente */
export async function cargaDasEquipes(empresaId: string, quem: string[], n = MESES_DA_CARGA, agora = new Date()): Promise<Map<string, MesDaCarga[]>> {
  if (!quem.length) return new Map();
  const meses = mesesDesde(agora, n);
  const contratos = await contratosDe(empresaId, quem);
  const [pedido, horas] = await Promise.all([pedidoDosContratos(empresaId, contratos.map((c) => c.id), meses, agora), jornadas(empresaId, quem, meses, agora)]);
  return new Map(quem.map((q) => {
    const daEquipe = contratos.filter((c) => quemAtende(c) === q);
    return [q, meses.map((mes, i) => ({ mes, jornada: horas.get(q)?.[i] ?? null, ...daEquipe.reduce((s, c) => somar(s, pedido.get(c.id)?.[i] ?? PEDIDO_VAZIO), PEDIDO_VAZIO) }))];
  }));
}

/**
 * Como fica a ocupação antes de passar: a de quem perde e a de quem recebe, com as visitas dos contratos escolhidos. `para`
 * null = sem equipe. Os contratos que já são de quem recebe não mudam nada.
 */
export async function ocupacaoAoPassar(empresaId: string, contratoIds: string[], de: string | null, para: string | null, agora = new Date()): Promise<OcupacaoAntesDepois[]> {
  const quem = [...new Set([de, para].filter((x): x is string => !!x))];
  if (!quem.length) return [];
  const meses = mesesDesde(agora, MESES_DA_CARGA);
  const escolhidos = await prisma.contrato.findMany({ where: { empresaId, id: { in: contratoIds }, ...condContratoAtivo() }, select: { id: true, equipePreventivaId: true, tecnicoPreventivaId: true } });
  const mudam = escolhidos.filter((c) => quemAtende(c) !== para);
  const [carga, pedido, nomes] = await Promise.all([
    cargaDasEquipes(empresaId, quem, MESES_DA_CARGA, agora), pedidoDosContratos(empresaId, mudam.map((c) => c.id), meses, agora), nomesDe(empresaId, quem),
  ]);
  return quem.filter((q) => nomes.has(q)).map((q) => {
    const saemOuEntram = q === para ? mudam : mudam.filter((c) => quemAtende(c) === q);
    return {
      nome: nomes.get(q)!,
      meses: carga.get(q)!.map((m, i) => {
        const troca = saemOuEntram.reduce((s, c) => somar(s, pedido.get(c.id)?.[i] ?? PEDIDO_VAZIO), PEDIDO_VAZIO);
        return { mes: m.mes, antes: ocupacao(m), depois: ocupacao({ jornada: m.jornada, ...somar(m, troca, q === para ? 1 : -1) }) };
      }),
    };
  });
}

async function nomesDe(empresaId: string, quem: string[]): Promise<Map<string, string>> {
  const donos = quem.map((q) => ({ q, ...donoDoContrato(q) }));
  const l = await Promise.all(donos.map(async (d) => [d.q, d.tecnicoId
    ? nomeDaEquipePreventiva({ tecnicoPreventiva: await prisma.tecnico.findFirst({ where: { id: d.tecnicoId, empresaId }, select: { nome: true } }) })
    : nomeDaEquipePreventiva({ equipePreventiva: await prisma.equipe.findFirst({ where: { id: d.equipeId!, empresaId }, select: { nome: true } }) })] as const));
  return new Map(l.filter((x): x is [string, string] => !!x[1]));
}
