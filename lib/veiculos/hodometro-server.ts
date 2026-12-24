/**
 * O hodômetro no banco: grava a leitura do checklist, mantém a quilometragem atual do veículo e lê as leituras do período.
 * Enquanto a tabela não existir (prisma/sql/2027-07-13_veiculo_hodometros.sql), tudo segue como antes: o app não pede a
 * quilometragem e o relatório não mostra os quilômetros.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { kmRodados } from "@/lib/veiculos/hodometro";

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
 * a quilometragem atual do cadastro. `foto` ausente mantém a que estava; `km` null tira a leitura.
 */
export async function gravarHodometro(db: Db, l: {
  empresaId: string; veiculoId: string; tecnicoId?: string | null; checklistId: string; dia: Date; lidoEm: Date; km: number | null; foto?: string | null;
}): Promise<void> {
  if (l.km === null) { await db.veiculoHodometro.deleteMany({ where: { checklistId: l.checklistId, empresaId: l.empresaId } }); return; }
  await db.veiculoHodometro.upsert({
    where: { checklistId: l.checklistId },
    create: { empresaId: l.empresaId, veiculoId: l.veiculoId, tecnicoId: l.tecnicoId ?? null, checklistId: l.checklistId, dia: l.dia, lidoEm: l.lidoEm, quilometragem: l.km, foto: l.foto ?? null },
    update: { veiculoId: l.veiculoId, quilometragem: l.km, ...(l.foto !== undefined && { foto: l.foto }) },
  });
  const ultima = await db.veiculoHodometro.findFirst({
    where: { empresaId: l.empresaId, veiculoId: l.veiculoId, checklist: { inativadoEm: null } }, orderBy: [{ lidoEm: "desc" }, { id: "desc" }], select: { checklistId: true },
  });
  if (ultima?.checklistId === l.checklistId) await db.veiculo.updateMany({ where: { id: l.veiculoId, empresaId: l.empresaId }, data: { quilometragemAtual: l.km } });
}

export interface HodometroDoChecklist { quilometragem: number; foto: string | null; anterior: number | null }

/** A leitura de um checklist, com a anterior do mesmo veículo (para o aviso de leitura menor) */
export async function hodometroDoChecklist(empresaId: string, checklistId: string): Promise<HodometroDoChecklist | null> {
  if (!(await hodometroLigado())) return null;
  const l = await prisma.veiculoHodometro.findFirst({ where: { empresaId, checklistId }, select: { quilometragem: true, foto: true, veiculoId: true, lidoEm: true } });
  if (!l) return null;
  return { quilometragem: l.quilometragem, foto: l.foto, anterior: await leituraAnterior(empresaId, l.veiculoId, l.lidoEm) };
}

export async function leituraAnterior(empresaId: string, veiculoId: string, antesDe: Date): Promise<number | null> {
  const a = await prisma.veiculoHodometro.findFirst({
    where: { empresaId, veiculoId, lidoEm: { lt: antesDe }, checklist: { inativadoEm: null } }, orderBy: [{ lidoEm: "desc" }, { id: "desc" }], select: { quilometragem: true },
  });
  return a?.quilometragem ?? null;
}

export interface HodometrosDoPeriodo {
  /** Os quilômetros rodados de cada veículo no período (lib/veiculos/hodometro); sem leitura que baste, o veículo não vem */
  rodados: Map<string, number>;
  /** A última leitura de cada veículo em cada dia: "<veículo>|<dia>" */
  doDia: Map<string, number>;
}

/** As leituras do período, com a última de antes dele. null = a tabela ainda não existe. O checklist inativado não conta. */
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
    ) x WHERE x.dentro OR x.n = 1
    ORDER BY x.v, x.lido_em, x.id`;
  const porVeiculo = new Map<string, { km: number; noPeriodo: boolean }[]>(), doDia = new Map<string, number>();
  for (const l of linhas) {
    const lista = porVeiculo.get(l.v) ?? [];
    lista.push({ km: l.km, noPeriodo: l.dentro });
    porVeiculo.set(l.v, lista);
    if (l.dentro) doDia.set(`${l.v}|${l.dia}`, l.km);
  }
  const rodados = new Map<string, number>();
  for (const [v, l] of porVeiculo) { const km = kmRodados(l); if (km !== null) rodados.set(v, km); }
  return { rodados, doDia };
}
