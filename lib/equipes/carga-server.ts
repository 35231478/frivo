/**
 * A CARGA DA EQUIPE no servidor (31/12): as visitas dos contratos ativos em cada mês, com a mesma régua da aba Contratos
 * (contratos-da-equipe-server): atividade de OS do contrato, não cancelada, de tipo que usa a equipe do contrato. O PMOC já
 * gera as OS até o fim da vigência, então a visita futura é a visita real, sem projeção.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioDiaBR, inicioMesBR, partesBR } from "@/lib/fuso";
import { nomeDaEquipePreventiva } from "@/lib/contratos/equipe-preventiva";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { SELECT_AUSENCIA } from "@/lib/operacao/ausencia";
import { horasDaAtividade } from "@/lib/projetos/custo-real";
import { tempoDeExecucaoMs } from "@/lib/pausas/regras";
import { donoDoContrato } from "@/lib/equipes/contratos-da-equipe";
import { visitasPorQuem, type VisitasDeQuem } from "@/lib/equipes/visitas-server";
import { MESES_DA_CARGA, PEDIDO_VAZIO, jornadaDaEquipe, ocupacao, somar, type MesDaCarga, type OcupacaoAntesDepois, type PedidoDoMes } from "@/lib/equipes/carga";

/** Os meses "AAAA-MM", a partir do corrente */
const mesesDesde = (agora: Date, n: number) => Array.from({ length: n }, (_, i) => chaveDiaBR(inicioMesBR(agora, i)).slice(0, 7));

/** A média, em minutos, das visitas já feitas em cada local nos últimos 12 meses: do início à conclusão, sem as pausas */
async function mediaDosLocais(empresaId: string, unidadeIds: string[], tipos: string[], agora: Date): Promise<Map<string, number>> {
  if (!unidadeIds.length) return new Map();
  const { ano, mes, dia } = partesBR(agora);
  const feitas = await prisma.atividadeOs.findMany({
    where: { empresaId, status: "CONCLUIDA", tipoOsId: { in: tipos }, concluidaEm: { gte: inicioDiaBR(ano - 1, mes, dia) }, iniciadaEm: { not: null }, ordemServico: { empresaId, unidadeId: { in: unidadeIds }, status: { not: "CANCELADA" } } },
    select: { iniciadaEm: true, concluidaEm: true, pausas: { select: { inicio: true, fim: true, motivo: true } }, ordemServico: { select: { unidadeId: true } } },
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

/** O pedido de cada mês, somado pela chave que `chave` dá a cada grupo de visitas (null = fora da conta) */
async function pedidos(empresaId: string, meses: string[], agora: Date, chave: (v: VisitasDeQuem) => string | null, contratoIds?: string[]): Promise<Map<string, PedidoDoMes[]>> {
  const { linhas: todas, tipos } = await visitasPorQuem(empresaId, inicioMesBR(agora), inicioMesBR(agora, meses.length), contratoIds);
  const linhas = todas.flatMap((v) => { const k = chave(v); return k !== null ? [{ ...v, k }] : []; });
  const media = await mediaDosLocais(empresaId, [...new Set(linhas.filter((l) => l.sem && l.unidade).map((l) => l.unidade!))], tipos, agora);
  const r = new Map<string, PedidoDoMes[]>();
  for (const l of linhas) {
    const i = meses.indexOf(l.mes);
    if (i < 0) continue;
    const doLocal = l.unidade ? media.get(l.unidade) : undefined;
    const daVez: PedidoDoMes = { visitas: l.visitas, equipamentos: l.equipamentos, minutos: l.minutos + (doLocal ? doLocal * l.sem : 0), semDuracao: doLocal ? 0 : l.sem };
    const soma = r.get(l.k) ?? meses.map(() => PEDIDO_VAZIO);
    soma[i] = somar(soma[i], daVez);
    r.set(l.k, soma);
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

/** A carga de cada equipe (ou colaborador), mês a mês. A lista de Equipes pede só o mês corrente */
export async function cargaDasEquipes(empresaId: string, quem: string[], n = MESES_DA_CARGA, agora = new Date()): Promise<Map<string, MesDaCarga[]>> {
  if (!quem.length) return new Map();
  const meses = mesesDesde(agora, n);
  const [pedido, horas] = await Promise.all([pedidos(empresaId, meses, agora, (v) => (v.quem && quem.includes(v.quem) ? v.quem : null)), jornadas(empresaId, quem, meses, agora)]);
  return new Map(quem.map((q) => [q, meses.map((mes, i) => ({ mes, jornada: horas.get(q)?.[i] ?? null, ...(pedido.get(q)?.[i] ?? PEDIDO_VAZIO) }))]));
}

/**
 * Como fica a ocupação antes de passar: a de quem perde e a de quem recebe, com as visitas a fazer dos contratos escolhidos: as
 * feitas ficam com quem as fez. `para` null = sem equipe. Os contratos que já são de quem recebe não mudam nada.
 */
export async function ocupacaoAoPassar(empresaId: string, contratoIds: string[], de: string | null, para: string | null, agora = new Date()): Promise<OcupacaoAntesDepois[]> {
  const quem = [...new Set([de, para].filter((x): x is string => !!x))];
  if (!quem.length) return [];
  const meses = mesesDesde(agora, MESES_DA_CARGA);
  // As visitas a fazer dos contratos escolhidos, por quem atende hoje ("" = sem equipe)
  const [carga, aFazer, nomes] = await Promise.all([
    cargaDasEquipes(empresaId, quem, MESES_DA_CARGA, agora),
    pedidos(empresaId, meses, agora, (v) => (v.feita || v.quem === para ? null : v.quem ?? ""), contratoIds), nomesDe(empresaId, quem),
  ]);
  const doMes = (q: string, i: number) => (q === para ? [...aFazer.values()] : [aFazer.get(q) ?? []]).reduce((s, l) => somar(s, l[i] ?? PEDIDO_VAZIO), PEDIDO_VAZIO);
  return quem.filter((q) => nomes.has(q)).map((q) => ({
    nome: nomes.get(q)!,
    meses: carga.get(q)!.map((m, i) => ({ mes: m.mes, antes: ocupacao(m), depois: ocupacao({ jornada: m.jornada, ...somar(m, doMes(q, i), q === para ? 1 : -1) }) })),
  }));
}

async function nomesDe(empresaId: string, quem: string[]): Promise<Map<string, string>> {
  const donos = quem.map((q) => ({ q, ...donoDoContrato(q) }));
  const l = await Promise.all(donos.map(async (d) => [d.q, d.tecnicoId
    ? nomeDaEquipePreventiva({ tecnicoPreventiva: await prisma.tecnico.findFirst({ where: { id: d.tecnicoId, empresaId }, select: { nome: true } }) })
    : nomeDaEquipePreventiva({ equipePreventiva: await prisma.equipe.findFirst({ where: { id: d.equipeId!, empresaId }, select: { nome: true } }) })] as const));
  return new Map(l.filter((x): x is [string, string] => !!x[1]));
}
