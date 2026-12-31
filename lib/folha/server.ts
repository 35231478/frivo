import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { LABELS_FUNCAO } from "@/lib/colaborador-listagem";
import {
  MODELOS_PADRAO, calcularCusto, centavos, competenciaAnterior, type CustoColaborador, type DadosFolha, type ItemEncargo, type ItemFixo, type Regime,
} from "@/lib/folha/calculo";
import { itensDoModelo } from "@/lib/folha/validacao";
import { admissaoNoMeio, demitidoNoMes, quemEntraNaFolha } from "@/lib/folha/quem-entra";
import { beneficiosDiretos, lerPagoEm, pagoEmDaEmpresa, type Beneficio, type ContrachequeDaFoto, type PagoEmPorBeneficio } from "@/lib/folha/financeiro";
import { contrachequesDoMes } from "@/lib/folha/contracheque/mes-server";
import { AJUSTE_ITEM_FORA, AJUSTE_PAGO_EM } from "@/lib/folha/itens-fixos";
import { comLancamentos, SOMA_VAZIA, somarLancamentos, type SomaLancamentos } from "@/lib/folha/lancamentos";

/**
 * Custo de Pessoal — consultas do servidor. TODA função recebe o empresaId da sessão e filtra por ele.
 * Quem chama já conferiu a permissão "financeiro.folha".
 */

/** O banco ou a transação em curso */
export type DbFolha = Prisma.TransactionClient;

const num = (v: Prisma.Decimal | number | null | undefined) => (v == null ? null : Number(v));

export interface ModeloResumo { id: string; nome: string; regime: Regime; padrao: boolean; ativo: boolean; itens: ItemEncargo[] }

/** Cria os modelos padrão na primeira vez (idempotente: nome é único por empresa). */
export async function garantirModelosPadrao(empresaId: string) {
  const existe = await prisma.modeloEncargos.count({ where: { empresaId } });
  if (existe > 0) return;
  // Loja de Módulos: com o Custo de pessoal desligado, LISTAR não cria nada (nascem ao religar, na primeira tela)
  if (!(await temModulo(empresaId, "folha"))) return;
  await prisma.modeloEncargos.createMany({
    data: MODELOS_PADRAO.map((m) => ({ empresaId, nome: m.nome, regime: m.regime, padrao: true, itens: m.itens as any })),
    skipDuplicates: true,
  });
}

export async function listarModelos(empresaId: string, db: DbFolha = prisma): Promise<ModeloResumo[]> {
  const ms = await db.modeloEncargos.findMany({ where: { empresaId }, orderBy: [{ regime: "asc" }, { padrao: "desc" }, { nome: "asc" }] });
  return ms.map((m) => ({ id: m.id, nome: m.nome, regime: m.regime as Regime, padrao: m.padrao, ativo: m.ativo, itens: itensDoModelo(m.itens) }));
}

/** Modelo aplicado: o escolhido no colaborador (se ativo e do mesmo regime); senão o padrão do regime. */
export function modeloAplicado(modelos: ModeloResumo[], regime: Regime, escolhidoId?: string | null) {
  const escolhido = escolhidoId ? modelos.find((m) => m.id === escolhidoId && m.ativo && m.regime === regime) : undefined;
  return escolhido
    ?? modelos.find((m) => m.regime === regime && m.ativo && m.padrao)
    ?? modelos.find((m) => m.regime === regime && m.ativo)
    ?? null;
}

/**
 * FIN-105: quantos colaboradores ativos cada modelo atende, pela mesma regra do cálculo (modeloAplicado): conta o
 * escolhido no colaborador e também quem cai no padrão do tipo de contrato sem vínculo explícito.
 */
export async function usoDosModelos(empresaId: string): Promise<Record<string, number>> {
  const [modelos, colaboradores] = await Promise.all([
    listarModelos(empresaId),
    prisma.tecnico.findMany({ where: { empresaId, ativo: true }, select: { folha: { select: { regime: true, modeloEncargosId: true } } } }),
  ]);
  const uso: Record<string, number> = {};
  for (const c of colaboradores) {
    const m = modeloAplicado(modelos, (c.folha?.regime ?? "CLT") as Regime, c.folha?.modeloEncargosId);
    if (m) uso[m.id] = (uso[m.id] ?? 0) + 1;
  }
  return uso;
}

/** Os itens fixos que estão na ficha: quem calcula o custo do colaborador lê junto com a folha */
export const ITENS_FIXOS_DA_FICHA = {
  where: { removidoEm: null }, orderBy: [{ criadoEm: "asc" as const }, { id: "asc" as const }],
  select: { id: true, nome: true, valor: true, categoriaId: true, comEncargos: true },
} satisfies Prisma.Tecnico$folhaItensFixosArgs;

const selectColaborador = {
  id: true, nome: true, tipo: true, salario: true, dataAdmissao: true, dataDemissao: true, ativo: true,
  cargo: { select: { nome: true } },
  equipesLideradas: { where: { status: "ATIVA" as const }, select: { nome: true }, orderBy: { nome: "asc" as const } },
  equipesMembro: { where: { status: "ATIVA" as const }, select: { nome: true }, orderBy: { nome: "asc" as const } },
  folha: true, folhaItensFixos: ITENS_FIXOS_DA_FICHA,
} satisfies Prisma.TecnicoSelect;

type ColaboradorComFolha = Prisma.TecnicoGetPayload<{ select: typeof selectColaborador }>;

type ItemLido = ColaboradorComFolha["folhaItensFixos"][number];
export const itemFixoLido = (i: ItemLido): ItemFixo => ({ id: i.id, nome: i.nome, valor: Number(i.valor), categoriaId: i.categoriaId, comEncargos: i.comEncargos });

export function dadosDoColaborador(c: { salario: Prisma.Decimal | number | null; folha: ColaboradorComFolha["folha"]; folhaItensFixos: readonly ItemLido[] }) {
  const f = c.folha;
  return {
    regime: (f?.regime ?? "CLT") as Regime,
    salario: num(c.salario),
    valorDiaria: num(f?.valorDiaria), diasMes: f?.diasMes ?? null, horasMes: f?.horasMes ?? null,
    adicionalTipo: f?.adicionalTipo ?? "NENHUM", adicionalPercent: num(f?.adicionalPercent), adicionalValor: num(f?.adicionalValor),
    horasExtrasValor: num(f?.horasExtrasValor),
    valeTransporte: num(f?.valeTransporte), descontaVt: f?.descontaVt ?? true,
    valeAlimentacao: num(f?.valeAlimentacao), planoSaude: num(f?.planoSaude), outrosBeneficios: num(f?.outrosBeneficios),
    descontos: num(f?.descontos),
    itensFixos: c.folhaItensFixos.map(itemFixoLido),
  } satisfies DadosFolha;
}

export interface LinhaFolha {
  id: string;
  nome: string;
  /** Função do cadastro (TECNICO_CAMPO, ADMINISTRATIVO…) */
  tipo: string;
  funcao: string;
  equipe: string | null;
  regime: Regime;
  modelo: string | null;
  /** Sem salário/base e com custo zero: aparece como pendência (com ou sem a ficha de folha aberta) */
  semDados: boolean;
  admitidoNoMes: boolean;
  demitidoNoMes: boolean;
  /** Admitido depois do dia 1º da competência: o dia da admissão ("AAAA-MM-DD") */
  admitidoEm: string | null;
  /** Os lançamentos do mês (hora extra, bônus, desconto) que já estão dentro do `custo` */
  lancamentos: SomaLancamentos;
  custo: CustoColaborador;
  /** Os benefícios do `custo`, separados: cada um vira uma conta em Lançar no financeiro */
  beneficios: { vt: number; va: number; plano: number; outros: number };
  /** Os benefícios pagos direto à pessoa neste mês; os outros vão no cartão */
  diretos: Beneficio[];
  /** Os itens fixos da ficha; `fora` = tirado só neste mês (não está no `custo`) */
  itensFixos: (ItemFixo & { fora: boolean })[];
  /** O contracheque do contador no mês */
  contracheque?: ContrachequeDaFoto;
}
/** Os contracheques do mês, por colaborador */
export type ContrachequesDoMes = ReadonlyMap<string, ContrachequeDaFoto>;

/** O que vale só no mês: os itens fixos tirados e o benefício no cartão ou direto */
export interface AjustesDoMes { itensFora: ReadonlySet<string>; pagoEm: PagoEmPorBeneficio }
const SEM_AJUSTES: AjustesDoMes = { itensFora: new Set(), pagoEm: {} };

export function montarLinha(
  c: ColaboradorComFolha, modelos: ModeloResumo[], competencia?: string, lancamentos: SomaLancamentos = SOMA_VAZIA,
  ajustes: AjustesDoMes = SEM_AJUSTES, pagoEmEmpresa: PagoEmPorBeneficio = {},
): LinhaFolha {
  // Os lançamentos do mês entram pelo cálculo de sempre (lib/folha/lancamentos › comLancamentos)
  const ficha = dadosDoColaborador(c);
  const itensFixos = ficha.itensFixos.map((i) => ({ ...i, fora: ajustes.itensFora.has(i.id) }));
  const dados = comLancamentos({ ...ficha, itensFixos: itensFixos.filter((i) => !i.fora) }, lancamentos);
  const modelo = modeloAplicado(modelos, dados.regime, c.folha?.modeloEncargosId);
  const custo = calcularCusto(dados, modelo?.itens ?? []);
  const equipe = c.equipesLideradas[0]?.nome ?? c.equipesMembro[0]?.nome ?? null;
  const adm = c.dataAdmissao ? c.dataAdmissao.toISOString().slice(0, 7) : null;
  return {
    id: c.id, nome: c.nome, tipo: c.tipo,
    funcao: c.cargo?.nome ?? LABELS_FUNCAO[c.tipo] ?? c.tipo,
    equipe, regime: dados.regime, modelo: modelo?.nome ?? null,
    semDados: custo.base === 0 && custo.total === 0,
    admitidoNoMes: !!competencia && adm === competencia,
    demitidoNoMes: !!competencia && demitidoNoMes(c, competencia),
    admitidoEm: competencia ? admissaoNoMeio(c.dataAdmissao, competencia) : null,
    lancamentos,
    custo,
    beneficios: { vt: dados.valeTransporte ?? 0, va: dados.valeAlimentacao ?? 0, plano: dados.planoSaude ?? 0, outros: dados.outrosBeneficios ?? 0 },
    diretos: beneficiosDiretos(pagoEmEmpresa, lerPagoEm(c.folha?.beneficiosPagoEm), ajustes.pagoEm),
    itensFixos,
  };
}

/**
 * A folha com o custo calculado agora. Com a competência: quem entra nela (lib/folha/quem-entra) e os lançamentos dela;
 * sem a competência, os colaboradores ativos.
 */
export async function folhaAtual(empresaId: string, competencia?: string, contracheques?: ContrachequesDoMes) {
  await garantirModelosPadrao(empresaId);
  return lerFolha(prisma, empresaId, competencia, contracheques);
}

/** `simulados`: os contracheques da prévia da importação, no lugar dos gravados */
async function lerFolha(db: DbFolha, empresaId: string, competencia?: string, simulados?: ContrachequesDoMes) {
  const [colaboradores, modelos, lancamentos, ajustes, cfg, contracheques] = await Promise.all([
    db.tecnico.findMany({ where: { empresaId, ...(competencia ? quemEntraNaFolha(competencia) : { ativo: true }) }, select: selectColaborador, orderBy: { nome: "asc" } }),
    listarModelos(empresaId, db),
    competencia
      ? db.folhaLancamento.findMany({ where: { empresaId, competencia, excluidoEm: null }, select: { colaboradorId: true, tipo: true, valor: true } })
      : Promise.resolve([]),
    competencia
      ? db.folhaAjusteMes.findMany({ where: { empresaId, competencia }, select: { colaboradorId: true, tipo: true, referencia: true, valor: true } })
      : Promise.resolve([]),
    db.configuracao.findUnique({ where: { empresaId }, select: { folhaFinanceiro: true } }),
    simulados ?? (competencia ? contrachequesDoMes(empresaId, competencia, db) : new Map<string, ContrachequeDaFoto>()),
  ]);
  const pagoEmEmpresa = pagoEmDaEmpresa(cfg?.folhaFinanceiro);
  const ajustesDe = (id: string): AjustesDoMes => {
    const dele = ajustes.filter((a) => a.colaboradorId === id);
    return {
      itensFora: new Set(dele.filter((a) => a.tipo === AJUSTE_ITEM_FORA).map((a) => a.referencia)),
      pagoEm: lerPagoEm(Object.fromEntries(dele.filter((a) => a.tipo === AJUSTE_PAGO_EM).map((a) => [a.referencia, a.valor]))),
    };
  };
  const porColaborador = new Map<string, { tipo: string; valor: number }[]>();
  for (const l of lancamentos) {
    const lista = porColaborador.get(l.colaboradorId) ?? [];
    lista.push({ tipo: l.tipo, valor: Number(l.valor) });
    porColaborador.set(l.colaboradorId, lista);
  }
  const linhas = colaboradores.map((c): LinhaFolha => {
    const contracheque = contracheques.get(c.id);
    return { ...montarLinha(c, modelos, competencia, somarLancamentos(porColaborador.get(c.id) ?? []), ajustesDe(c.id), pagoEmEmpresa), ...(contracheque && { contracheque }) };
  });
  return { linhas, modelos };
}

/** O mês fechado, pela foto dele (vazio: o mês não foi fechado) */
export async function folhaFechada(empresaId: string, competencia: string) {
  const fotos = await prisma.folhaSnapshot.findMany({ where: { empresaId, competencia }, orderBy: { nome: "asc" } });
  return fotos.map((f) => {
    const detalhe = (f.detalhe ?? {}) as { semDados?: boolean; demitidoNoMes?: boolean };
    return {
      nome: f.nome, funcao: f.funcao ?? "", equipe: f.equipe, regime: f.regime as Regime, semDados: !!detalhe.semDados, demitidoNoMes: !!detalhe.demitidoNoMes,
      custo: {
        base: Number(f.base), adicional: Number(f.adicionais), horasExtras: 0, fixos: 0, encargos: Number(f.encargos), beneficios: Number(f.beneficios),
        descontos: Number(f.descontos), total: Number(f.custoTotal), custoHora: Number(f.custoHora),
      },
    };
  });
}

export interface Agrupado { chave: string; qtd: number; total: number }

export function agrupar(linhas: LinhaFolha[], por: (l: LinhaFolha) => string): Agrupado[] {
  const m = new Map<string, Agrupado>();
  for (const l of linhas) {
    const k = por(l);
    const g = m.get(k) ?? { chave: k, qtd: 0, total: 0 };
    g.qtd++; g.total = Math.round((g.total + l.custo.total) * 100) / 100;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

/** Uma coisa por vez no mês da folha: fechar o mês e lançar nele esperam a mesma trava */
export const travarMesDaFolha = (tx: DbFolha, empresaId: string, competencia: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`folha-mes:${empresaId}:${competencia}`}))`;

/** A foto de cada linha: a mesma que o fechamento grava e que a prévia do mês aberto lê */
const fotografar = (linhas: LinhaFolha[], empresaId: string, competencia: string, criadoPor: string) => linhas.map((l) => {
  const fixos = l.itensFixos.filter((i) => !i.fora).map(({ nome, valor, categoriaId }) => ({ nome, valor, categoriaId }));
  return {
    empresaId, competencia, colaboradorId: l.id, nome: l.nome, funcao: l.funcao, equipe: l.equipe, regime: l.regime,
    base: l.custo.base, adicionais: centavos(l.custo.adicional + l.custo.horasExtras + l.custo.fixos), encargos: l.custo.encargos,
    beneficios: l.custo.beneficios, descontos: l.custo.descontos, custoTotal: l.custo.total,
    horasMes: l.custo.horasMes, custoHora: l.custo.custoHora,
    detalhe: { modelo: l.modelo, percentualEncargos: l.custo.percentualEncargos, encargos: l.custo.encargosItens, semDados: l.semDados, lancamentos: l.lancamentos, adicional: l.custo.adicional, horasExtras: l.custo.horasExtras, beneficios: l.beneficios, ...(l.demitidoNoMes && { demitidoNoMes: true }), ...(l.admitidoEm && { admitidoEm: l.admitidoEm }), ...(fixos.length && { fixos }), ...(l.diretos.length && { diretos: l.diretos }), ...(l.contracheque && { contracheque: l.contracheque }) } as any,
    criadoPor,
  };
});

/** A foto do mês ainda aberto, sem gravar nada */
export async function fotoDoMesAberto(empresaId: string, competencia: string, contracheques?: ContrachequesDoMes) {
  const { linhas } = await folhaAtual(empresaId, competencia, contracheques);
  return { linhas, fotos: fotografar(linhas, empresaId, competencia, "") };
}

/** Grava a foto do mês dentro da transação de quem chama: substitui a da competência */
export async function fecharMesEm(tx: DbFolha, empresaId: string, competencia: string, criadoPor: string) {
  await travarMesDaFolha(tx, empresaId, competencia);
  const { linhas } = await lerFolha(tx, empresaId, competencia);
  const data = fotografar(linhas, empresaId, competencia, criadoPor);
  // Ninguém trabalhava no mês: a foto que houver fica como está
  if (data.length) {
    await tx.folhaSnapshot.deleteMany({ where: { empresaId, competencia } });
    await tx.folhaSnapshot.createMany({ data });
  }
  return { linhas, data };
}

/** Grava a foto do mês: substitui a da competência (refazer = fotografar de novo com os dados atuais). */
export async function fecharMes(empresaId: string, competencia: string, criadoPor: string) {
  await garantirModelosPadrao(empresaId);
  // Duas pessoas fechando juntas: uma foto por vez (a última vale), sem a segunda cair na chave única. Os dados são lidos
  // DEPOIS da trava, que é a mesma do lançamento do mês: o que foi lançado no mesmo instante ou entra na foto, ou é recusado
  const { linhas, data } = await prisma.$transaction((tx) => fecharMesEm(tx, empresaId, competencia, criadoPor), { timeout: 20_000, maxWait: 10_000 });
  // `comDados` só conta: a foto grava todo colaborador do mês, inclusive quem entra com custo zero
  return {
    colaboradores: data.length,
    comDados: linhas.filter((l) => !l.semDados).length,
    total: Math.round(data.reduce((s, d) => s + d.custoTotal, 0) * 100) / 100,
  };
}

/** Os meses já fechados da empresa ("AAAA-MM", do mais recente ao mais antigo): a tela de fechar outro mês avisa o refazer */
export async function competenciasFechadas(empresaId: string) {
  const rows = await prisma.folhaSnapshot.findMany({ where: { empresaId }, distinct: ["competencia"], select: { competencia: true }, orderBy: { competencia: "desc" } });
  return rows.map((r) => r.competencia);
}

/** Evolução mês a mês (meses fechados), das `meses` competências até `ate` (inclusive). */
export async function evolucao(empresaId: string, ate: string, meses = 12) {
  const desde = competenciaAnterior(ate, meses - 1);
  const rows = await prisma.folhaSnapshot.groupBy({
    by: ["competencia"],
    where: { empresaId, competencia: { gte: desde, lte: ate } },
    _sum: { custoTotal: true, encargos: true },
    _count: { _all: true },
    orderBy: { competencia: "asc" },
  });
  return rows.map((r) => ({
    competencia: r.competencia,
    total: Number(r._sum.custoTotal ?? 0),
    encargos: Number(r._sum.encargos ?? 0),
    colaboradores: r._count._all,
  }));
}
