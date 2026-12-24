/**
 * O hodômetro no banco: grava a leitura do checklist, mantém a quilometragem atual do veículo e lê as leituras do período.
 * Enquanto a tabela não existir (prisma/sql/2027-07-13_veiculo_hodometros.sql), tudo segue como antes: o app não pede a
 * quilometragem e o relatório não mostra os quilômetros.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { kmRodados, trechosDasLeituras, ultimaValida, type LeituraKm } from "@/lib/veiculos/hodometro";

type Db = Prisma.TransactionClient | typeof prisma;

let pronta = false;
/** A tabela existe? Pergunta sem errar (um erro dentro da transação do checklist desfaria o checklist) */
export async function hodometroLigado(db: Db = prisma): Promise<boolean> {
  if (pronta) return true;
  const [r] = await db.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('veiculo_hodometros') IS NOT NULL AS ok`;
  return (pronta = r?.ok === true);
}

/**
 * Grava a leitura do checklist (uma por checklist; a correção troca a mesma linha). Sendo a mais nova do veículo, ela vira
 * a quilometragem atual do cadastro, menos quando está fora da sequência (menor que a anterior, ou alta demais): aí o
 * cadastro fica com a última que serve, até a leitura seguinte confirmar. `foto` ausente mantém a que estava; `km` null tira a leitura.
 */
export async function gravarHodometro(db: Db, l: {
  empresaId: string; veiculoId: string; tecnicoId?: string | null; checklistId: string; dia: Date; lidoEm: Date; km: number | null; foto?: string | null;
}): Promise<void> {
  if (l.km === null) { await db.veiculoHodometro.deleteMany({ where: { checklistId: l.checklistId, empresaId: l.empresaId } }); return; }
  const antiga = await db.veiculoHodometro.findUnique({ where: { checklistId: l.checklistId }, select: { quilometragem: true } });
  await db.veiculoHodometro.upsert({
    where: { checklistId: l.checklistId },
    create: { empresaId: l.empresaId, veiculoId: l.veiculoId, tecnicoId: l.tecnicoId ?? null, checklistId: l.checklistId, dia: l.dia, lidoEm: l.lidoEm, quilometragem: l.km, foto: l.foto ?? null },
    update: { veiculoId: l.veiculoId, quilometragem: l.km, ...(l.foto !== undefined && { foto: l.foto }) },
  });
  const leituras = await ultimasLeituras(db, l.empresaId, l.veiculoId);
  if (leituras.at(-1)?.checklistId !== l.checklistId) return;
  // A quilometragem digitada no cadastro, antes da primeira leitura, também é uma anterior
  const v = await db.veiculo.findFirst({ where: { id: l.veiculoId, empresaId: l.empresaId }, select: { quilometragemAtual: true } });
  const doCadastro = v?.quilometragemAtual != null && leituras.length <= 2 && ![antiga?.quilometragem, ...leituras.map((x) => x.km)].includes(v.quilometragemAtual) ? v.quilometragemAtual : null;
  const base: LeituraKm[] = doCadastro != null && leituras[0].km < doCadastro ? [{ km: doCadastro, dia: leituras[0].dia }] : [];
  const km = ultimaValida([...base, ...leituras])?.km;
  if (km != null && km !== v?.quilometragemAtual) await db.veiculo.updateMany({ where: { id: l.veiculoId, empresaId: l.empresaId }, data: { quilometragemAtual: km } });
}

/** Quantas leituras para trás bastam para saber qual segue a sequência */
const LEITURAS_DA_SEQUENCIA = 30;

/** As últimas leituras do veículo, em ordem de data (o checklist inativado não conta) */
async function ultimasLeituras(db: Db, empresaId: string, veiculoId: string, antesDe?: Date) {
  const linhas = await db.veiculoHodometro.findMany({
    where: { empresaId, veiculoId, ...(antesDe && { lidoEm: { lt: antesDe } }), checklist: { inativadoEm: null } },
    orderBy: [{ lidoEm: "desc" }, { id: "desc" }], take: LEITURAS_DA_SEQUENCIA, select: { checklistId: true, quilometragem: true, dia: true },
  });
  return linhas.reverse().map((x) => ({ checklistId: x.checklistId, km: x.quilometragem, dia: chaveDiaCivil(x.dia) }));
}

/** Os checklists, entre estes, com a leitura fora da sequência: o escritório confere o número */
export async function hodometrosAConferir(empresaId: string, checklistIds: string[]): Promise<Set<string>> {
  const r = new Set<string>();
  if (!checklistIds.length || !(await hodometroLigado())) return r;
  const pedidas = { empresaId, checklistId: { in: checklistIds } };
  const [primeira, veiculos] = await Promise.all([
    prisma.veiculoHodometro.aggregate({ where: pedidas, _min: { lidoEm: true } }),
    prisma.veiculoHodometro.findMany({ where: pedidas, distinct: ["veiculoId"], select: { veiculoId: true } }),
  ]);
  if (!primeira._min.lidoEm) return r;
  // Um mês antes da primeira: a leitura que ela segue
  const desde = new Date(primeira._min.lidoEm.getTime() - 31 * 86_400_000);
  const linhas = await prisma.veiculoHodometro.findMany({
    where: { empresaId, veiculoId: { in: veiculos.map((v) => v.veiculoId) }, lidoEm: { gte: desde }, checklist: { inativadoEm: null } },
    orderBy: [{ lidoEm: "asc" }, { id: "asc" }], select: { veiculoId: true, checklistId: true, quilometragem: true, dia: true },
  });
  const pedidos = new Set(checklistIds);
  for (const { veiculoId } of veiculos) {
    const dele = linhas.filter((l) => l.veiculoId === veiculoId);
    const trechos = trechosDasLeituras(dele.map((l) => ({ km: l.quilometragem, dia: chaveDiaCivil(l.dia) })));
    dele.forEach((l, i) => { if (trechos[i] === null && pedidos.has(l.checklistId)) r.add(l.checklistId); });
  }
  return r;
}

export interface HodometroDoChecklist { quilometragem: number; dia: string; foto: string | null; anterior: LeituraKm | null }

/** A leitura de um checklist, com a anterior do mesmo veículo (para o aviso de leitura menor) */
export async function hodometroDoChecklist(empresaId: string, checklistId: string): Promise<HodometroDoChecklist | null> {
  if (!(await hodometroLigado())) return null;
  const l = await prisma.veiculoHodometro.findFirst({ where: { empresaId, checklistId }, select: { quilometragem: true, dia: true, foto: true, veiculoId: true, lidoEm: true } });
  if (!l) return null;
  return { quilometragem: l.quilometragem, dia: chaveDiaCivil(l.dia), foto: l.foto, anterior: await leituraAnterior(empresaId, l.veiculoId, l.lidoEm) };
}

/** A última leitura de antes que segue a sequência (a errada de ontem não vira a anterior de hoje) */
export async function leituraAnterior(empresaId: string, veiculoId: string, antesDe?: Date): Promise<LeituraKm | null> {
  const a = ultimaValida(await ultimasLeituras(prisma, empresaId, veiculoId, antesDe));
  return a && { km: a.km, dia: a.dia };
}

export interface HodometrosDoPeriodo {
  /** Os quilômetros rodados de cada veículo no período (lib/veiculos/hodometro); sem leitura que baste, o veículo não vem */
  rodados: Map<string, number>;
  /** A última leitura de cada veículo em cada dia: "<veículo>|<dia>" */
  doDia: Map<string, number>;
}

/** Quantas leituras de antes do período: a última pode estar errada, e as de antes dela dizem isso */
const LEITURAS_ANTES = 5;

/** As leituras do período, com as últimas de antes dele. null = a tabela ainda não existe. O checklist inativado não conta. */
export async function hodometrosDoPeriodo(empresaId: string, dias: { de?: string | null; ate?: string | null } | null | undefined, veiculoId?: string | null): Promise<HodometrosDoPeriodo | null> {
  if (!(await hodometroLigado())) return null;
  const de = dias?.de ?? null, ate = dias?.ate ?? null;
  const linhas = await prisma.$queryRaw<{ v: string; dia: string; km: number; dentro: boolean }[]>`
    SELECT x.v, x.dia::text AS dia, x.km, x.dentro FROM (
      SELECT h.veiculo_id AS v, h.dia, h.quilometragem AS km, h.lido_em, h.id, (${de}::date IS NULL OR h.dia >= ${de}::date) AS dentro,
        row_number() OVER (PARTITION BY h.veiculo_id, (${de}::date IS NULL OR h.dia >= ${de}::date) ORDER BY h.lido_em DESC, h.id DESC) AS n
      FROM veiculo_hodometros h JOIN checklist_preenchidos c ON c.id = h.checklist_id
      WHERE h.empresa_id = ${empresaId} AND c.inativado_em IS NULL
        AND (${ate}::date IS NULL OR h.dia <= ${ate}::date) AND (${veiculoId ?? null}::text IS NULL OR h.veiculo_id = ${veiculoId ?? null}::text)
    ) x WHERE x.dentro OR x.n <= ${LEITURAS_ANTES}
    ORDER BY x.v, x.lido_em, x.id`;
  const porVeiculo = new Map<string, { km: number; dia: string; noPeriodo: boolean }[]>(), doDia = new Map<string, number>();
  for (const l of linhas) {
    const lista = porVeiculo.get(l.v) ?? [];
    lista.push({ km: l.km, dia: l.dia, noPeriodo: l.dentro });
    porVeiculo.set(l.v, lista);
    if (l.dentro) doDia.set(`${l.v}|${l.dia}`, l.km);
  }
  const rodados = new Map<string, number>();
  for (const [v, l] of porVeiculo) { const km = kmRodados(l); if (km !== null) rodados.set(v, km); }
  return { rodados, doDia };
}
