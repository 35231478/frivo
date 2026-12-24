/**
 * RELATÓRIOS DO OPERACIONAL › CLIMATIZAÇÃO: o PMOC do mês, os equipamentos que mais voltam e as garantias por técnico.
 *
 * Nenhuma regra nova: a situação da manutenção é a do documento do PMOC (lib/pmoc-cumprimento), nos planos que cobram; o
 * retorno e a OS de garantia são os do Desempenho (lib/desempenho/retornos-server), com o prazo de retorno da empresa.
 */
import { prisma } from "@/lib/prisma";
import { hojeISO, dataISO } from "@/lib/pmoc";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { cumprimentoDoPlano, type SituacaoExecucao } from "@/lib/pmoc-cumprimento";
import { execucoesDosPlanos, wherePlanosQueCobram } from "@/lib/pmoc-cumprimento-server";
import { DIA_MS, osDeGarantia, retornosNoEquipamento, type Garantia, type Retorno } from "@/lib/desempenho/retornos-server";
import { retornoDiasDaEmpresa } from "@/lib/desempenho/retorno-dias-server";
import { soProprios } from "@/lib/escopo/proprios";
import type { RecorteLista } from "./abas";
import { mesesDoPmoc, SITUACOES_PMOC, type SituacaoPmoc } from "./climatizacao";
import { faixaDoPeriodo, whereOs, whereOsDosColaboradores, type ContextoRelatorio } from "./contexto";

/** Lê em lotes de ids, para não passar do limite de parâmetros de uma consulta */
async function porId<T extends { id: string }>(ids: Iterable<string>, ler: (lote: string[]) => Promise<T[]>): Promise<Map<string, T>> {
  const todos = [...new Set(ids)], de = new Map<string, T>();
  for (let i = 0; i < todos.length; i += 5000) for (const x of await ler(todos.slice(i, i + 5000))) de.set(x.id, x);
  return de;
}

const lerEquipamentos = (empresaId: string, ids: Iterable<string>) => porId(ids, (lote) => prisma.equipamento.findMany({
  where: { empresaId, id: { in: lote } },
  select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true, unidade: { select: { id: true, nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
}));
type EquipamentoLido = Awaited<ReturnType<typeof lerEquipamentos>> extends Map<string, infer E> ? E : never;
const nomeCliente = (c: { nome: string; nomeFantasia: string | null } | null | undefined) => (c ? c.nomeFantasia || c.nome : "");

/* ───────── PMOC ───────── */

export type ContagemPmoc = Record<SituacaoPmoc, number>;
export interface LocalPmoc { id: string; cliente: string; local: string; situacoes: ContagemPmoc }
export interface PainelPmoc {
  /** "2026-12" a "2026-12"; `de` null = desde o início */
  meses: { de: string | null; ate: string };
  situacoes: ContagemPmoc; total: number;
  /** Feitas ÷ vencidas, como no documento; null = nada venceu ainda */
  percentual: number | null;
  locais: LocalPmoc[];
}

interface ManutencaoLida { id: string; pmocId: string; cronogramaId: string; equipamentoId: string; dia: string; situacao: SituacaoPmoc; osId: string | null }

const naContagem = (s: SituacaoExecucao): s is SituacaoPmoc => (SITUACOES_PMOC as readonly string[]).includes(s);

async function lerManutencoes(ctx: ContextoRelatorio): Promise<ManutencaoLida[]> {
  const { clienteId, tecnicoIds, periodo } = ctx.filtros;
  const { de, ate } = mesesDoPmoc(periodo.dias, ctx.agora);
  const planos = await prisma.pmoc.findMany({ where: { AND: [wherePlanosQueCobram(ctx.empresaId), clienteId ? { clienteId } : {}] }, select: { id: true, dataInicio: true, dataExpiracao: true } });
  if (!planos.length) return [];
  // Quem vê só o que é dele, e o filtro Colaborador, alcançam as manutenções das OS dele
  const peloColaborador = tecnicoIds.length > 0 || soProprios(ctx.quem, "ordens");
  const porPlano = await execucoesDosPlanos(prisma, planos.map((p) => p.id), {
    periodo: { ...(de && { gte: de }), lte: ate }, ...(peloColaborador && { ordemServico: { AND: [whereOs(ctx), whereOsDosColaboradores(tecnicoIds)] } }),
  }, ctx.agora);
  const hoje = hojeISO(ctx.agora);
  return planos.flatMap((p) => cumprimentoDoPlano(porPlano.get(p.id) ?? [], { dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! }, hoje).execucoes
    .flatMap((x) => (naContagem(x.situacao) ? [{ id: x.execucaoId, pmocId: p.id, cronogramaId: x.cronogramaId, equipamentoId: x.equipamentoId, dia: x.dia, situacao: x.situacao, osId: x.osId }] : [])));
}

const contagemVazia = (): ContagemPmoc => ({ REALIZADA: 0, ATRASADA: 0, NAO_REALIZADA: 0, PREVISTA: 0 });
/** O equipamento sem local (não deveria haver) fica numa linha só */
const SEM_LOCAL_PMOC = "sem";
const localDe = (e: EquipamentoLido | undefined) => e?.unidade.id ?? SEM_LOCAL_PMOC;

export async function painelPmoc(ctx: ContextoRelatorio): Promise<PainelPmoc> {
  const l = await lerManutencoes(ctx);
  const equipamentos = await lerEquipamentos(ctx.empresaId, l.map((x) => x.equipamentoId));
  const situacoes = contagemVazia(), locais = new Map<string, LocalPmoc>();
  for (const x of l) {
    const e = equipamentos.get(x.equipamentoId), id = localDe(e);
    let local = locais.get(id);
    if (!local) locais.set(id, local = { id, cliente: nomeCliente(e?.unidade.cliente), local: e?.unidade.nome ?? "Sem local", situacoes: contagemVazia() });
    situacoes[x.situacao]++; local.situacoes[x.situacao]++;
  }
  const vencidas = situacoes.REALIZADA + situacoes.ATRASADA + situacoes.NAO_REALIZADA;
  return {
    meses: mesesDoPmoc(ctx.filtros.periodo.dias, ctx.agora), situacoes, total: l.length, percentual: vencidas ? Math.floor((situacoes.REALIZADA * 100) / vencidas) : null,
    // Primeiro onde há mais o que resolver
    locais: [...locais.values()].sort((a, b) => b.situacoes.ATRASADA - a.situacoes.ATRASADA || b.situacoes.NAO_REALIZADA - a.situacoes.NAO_REALIZADA || a.cliente.localeCompare(b.cliente, "pt-BR") || a.local.localeCompare(b.local, "pt-BR") || a.id.localeCompare(b.id)),
  };
}

export interface LinhaPmocRelatorio { id: string; pmocId: string; osId: string | null; numero: string | null; cliente: string; local: string; equipamento: string; servico: string; dia: string; situacao: SituacaoPmoc }

export async function listaDoPmoc(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ todas: ManutencaoLida[]; detalhar: (l: ManutencaoLida[]) => Promise<LinhaPmocRelatorio[]> }> {
  let todas = await lerManutencoes(ctx);
  if (r.sit) todas = todas.filter((x) => x.situacao === r.sit);
  if (r.local) { const e = await lerEquipamentos(ctx.empresaId, todas.map((x) => x.equipamentoId)); todas = todas.filter((x) => localDe(e.get(x.equipamentoId)) === r.local); }
  todas.sort((a, b) => a.dia.localeCompare(b.dia) || a.id.localeCompare(b.id));
  return {
    todas,
    detalhar: async (l) => {
      const [equipamentos, ordens, itens] = await Promise.all([
        lerEquipamentos(ctx.empresaId, l.map((x) => x.equipamentoId)),
        porId(l.flatMap((x) => x.osId ?? []), (lote) => prisma.ordemServico.findMany({ where: { empresaId: ctx.empresaId, id: { in: lote } }, select: { id: true, numero: true, chamadoNumero: true } })),
        porId(l.map((x) => x.cronogramaId), (lote) => prisma.pmocCronograma.findMany({ where: { id: { in: lote }, pmoc: { empresaId: ctx.empresaId } }, select: { id: true, tipoOs: { select: { nome: true } } } })),
      ]);
      return l.map((x) => {
        const e = equipamentos.get(x.equipamentoId), os = x.osId ? ordens.get(x.osId) : null;
        return {
          id: x.id, pmocId: x.pmocId, osId: os?.id ?? null, numero: os ? os.chamadoNumero ?? os.numero : null, cliente: nomeCliente(e?.unidade.cliente), local: e?.unidade.nome ?? "Sem local", equipamento: e ? rotuloDoEquipamento(e) : "Equipamento",
          servico: itens.get(x.cronogramaId)?.tipoOs.nome ?? "", dia: x.dia, situacao: x.situacao,
        };
      });
    },
  };
}

/* ───────── retornos e garantias ───────── */

interface RetornoLido { id: string; osId: string; equipamentoId: string | null; aberta: Date; origemOsId: string; origemEm: Date | null; executores: string[]; garantia: boolean }

const daGarantia = (g: Garantia, equipamentoId: string | null): RetornoLido => ({
  id: equipamentoId ? `${g.os.id}|${equipamentoId}` : g.os.id, osId: g.os.id, equipamentoId, aberta: g.os.criadoEm, origemOsId: g.origem.ordemServicoId, origemEm: g.origem.concluidaEm, executores: g.origem.executores, garantia: true,
});
const doTipo = (x: Retorno): RetornoLido => ({ id: `${x.os.id}|${x.equipamentoId}`, osId: x.os.id, equipamentoId: x.equipamentoId, aberta: x.os.criadoEm, origemOsId: x.origem.ordemServicoId, origemEm: x.origem.feitoEm, executores: x.origem.executores, garantia: false });
const maisNovo = (a: RetornoLido, b: RetornoLido) => b.aberta.getTime() - a.aberta.getTime() || a.id.localeCompare(b.id);

/**
 * As OS do período que voltaram: `retornos`, uma linha por OS e equipamento (as do tipo de retorno e as de garantia, sem
 * repetir); `garantias`, uma por OS de garantia. O filtro Colaborador é o de quem fez o serviço anterior.
 */
async function lerRetornos(ctx: ContextoRelatorio): Promise<{ retornos: RetornoLido[]; garantias: RetornoLido[] }> {
  const { empresaId, filtros: { tecnicoIds, periodo } } = ctx;
  const faixa = faixaDoPeriodo(periodo) ?? {}, os = whereOs(ctx);
  const [pelosTipos, garantias] = await Promise.all([
    retornoDiasDaEmpresa(empresaId).then((dias) => retornosNoEquipamento(empresaId, { faixa, dias, os })), osDeGarantia(empresaId, { faixa, os }),
  ]);
  const dele = (x: RetornoLido) => !tecnicoIds.length || x.executores.some((id) => tecnicoIds.includes(id));
  // Os equipamentos da OS de garantia: o da OS e os das atividades
  const daOs = await porId(garantias.map((g) => g.os.id), (lote) => prisma.ordemServico.findMany({
    where: { empresaId, id: { in: lote } }, select: { id: true, equipamentoId: true, atividades: { where: { status: { not: "CANCELADA" } }, select: { equipamentos: { select: { equipamentoId: true } } } } },
  }));
  const retornos = new Map<string, RetornoLido>();
  for (const x of pelosTipos) retornos.set(`${x.os.id}|${x.equipamentoId}`, doTipo(x));
  // A OS de garantia diz de qual serviço voltou: vale essa origem
  for (const g of garantias) {
    const o = daOs.get(g.os.id);
    for (const e of [o?.equipamentoId, ...(o?.atividades ?? []).flatMap((a) => a.equipamentos.map((y) => y.equipamentoId))]) if (e) retornos.set(`${g.os.id}|${e}`, daGarantia(g, e));
  }
  return { retornos: [...retornos.values()].filter(dele).sort(maisNovo), garantias: garantias.map((g) => daGarantia(g, null)).filter(dele).sort(maisNovo) };
}

export interface EquipamentoQueVolta { id: string; nome: string; cliente: string; local: string; retornos: number }
export interface PainelClimatizacao {
  /** null = sem acesso ao PMOC */
  pmoc: PainelPmoc | null;
  retornos: number; garantias: number;
  /** Os dias de retorno da empresa e se ela marcou algum tipo de OS como retorno */
  retornoDias: number; temTipos: boolean;
  equipamentos: EquipamentoQueVolta[];
  tecnicos: { id: string; nome: string; quantas: number }[];
}
export const MAX_EQUIPAMENTOS = 10;

export async function painelClimatizacao(ctx: ContextoRelatorio, vePmoc: boolean): Promise<PainelClimatizacao> {
  const { empresaId } = ctx;
  const [pmoc, { retornos, garantias }, retornoDias, tipos] = await Promise.all([
    vePmoc ? painelPmoc(ctx) : null, lerRetornos(ctx), retornoDiasDaEmpresa(empresaId), prisma.desempenhoTipoRetorno.count({ where: { empresaId } }),
  ]);
  const contar = (chaves: string[]) => { const m = new Map<string, number>(); for (const c of chaves) m.set(c, (m.get(c) ?? 0) + 1); return [...m]; };
  const porEquipamento = contar(retornos.map((x) => x.equipamentoId!)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, MAX_EQUIPAMENTOS);
  // O técnico vê a conta dele, não a de quem estava junto
  const porTecnico = contar(garantias.flatMap((x) => x.executores).filter((id) => !ctx.filtros.tecnicoIds.length || ctx.filtros.tecnicoIds.includes(id)));
  const [equipamentos, tecnicos] = await Promise.all([
    lerEquipamentos(empresaId, porEquipamento.map(([id]) => id)), porId(porTecnico.map(([id]) => id), (lote) => prisma.tecnico.findMany({ where: { empresaId, id: { in: lote } }, select: { id: true, nome: true } })),
  ]);
  return {
    pmoc, retornos: retornos.length, garantias: garantias.length, retornoDias, temTipos: tipos > 0,
    equipamentos: porEquipamento.flatMap(([id, n]) => { const e = equipamentos.get(id); return e ? [{ id, nome: rotuloDoEquipamento(e), cliente: nomeCliente(e.unidade.cliente), local: e.unidade.nome, retornos: n }] : []; }),
    tecnicos: porTecnico.map(([id, quantas]) => ({ id, nome: tecnicos.get(id)?.nome ?? "Colaborador", quantas })).sort((a, b) => b.quantas - a.quantas || a.nome.localeCompare(b.nome, "pt-BR")),
  };
}

export interface LinhaRetornoRelatorio {
  id: string; osId: string; numero: string; cliente: string; local: string | null; equipamento: string | null; aberta: string; garantia: boolean;
  /** O serviço anterior: a OS, quantos dias antes e quem o fez */
  origem: string; dias: number | null; tecnicos: string[];
}

export async function listaDeRetornos(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ todos: RetornoLido[]; detalhar: (l: RetornoLido[]) => Promise<LinhaRetornoRelatorio[]> }> {
  const lidos = await lerRetornos(ctx);
  const todos = r.lista === "garantias" ? lidos.garantias.filter((x) => !r.colab || x.executores.includes(r.colab)) : lidos.retornos.filter((x) => !r.equip || x.equipamentoId === r.equip);
  return {
    todos,
    detalhar: async (l) => {
      const { empresaId } = ctx;
      const [ordens, equipamentos, tecnicos] = await Promise.all([
        porId(l.flatMap((x) => [x.osId, x.origemOsId]), (lote) => prisma.ordemServico.findMany({
          where: { empresaId, id: { in: lote } }, select: { id: true, numero: true, chamadoNumero: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } } },
        })),
        lerEquipamentos(empresaId, l.flatMap((x) => x.equipamentoId ?? [])),
        porId(l.flatMap((x) => x.executores), (lote) => prisma.tecnico.findMany({ where: { empresaId, id: { in: lote } }, select: { id: true, nome: true } })),
      ]);
      const numero = (id: string) => { const o = ordens.get(id); return o ? o.chamadoNumero ?? o.numero : ""; };
      return l.map((x) => {
        const os = ordens.get(x.osId), e = x.equipamentoId ? equipamentos.get(x.equipamentoId) : null;
        return {
          id: x.id, osId: x.osId, numero: numero(x.osId), cliente: nomeCliente(os?.cliente), local: os?.unidade?.nome ?? null, equipamento: e ? rotuloDoEquipamento(e) : null, aberta: x.aberta.toISOString(), garantia: x.garantia,
          origem: numero(x.origemOsId), dias: x.origemEm ? Math.max(0, Math.round((x.aberta.getTime() - x.origemEm.getTime()) / DIA_MS)) : null, tecnicos: x.executores.flatMap((id) => tecnicos.get(id)?.nome ?? []),
        };
      });
    },
  };
}
