import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { chaveDiaBR, chaveDiaCivil, chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { DIAS_MAX_ATRAS } from "@/lib/tecnico/despesas";
import { pedeLitros, pedeVeiculo, veiculoDoDia, type VeiculosDaDespesa } from "@/lib/execucao/veiculo-despesa";

type Db = Prisma.TransactionClient | typeof prisma;
const DIA_MS = 86_400_000;

/** O veículo do colaborador em cada dia da faixa: o do último checklist do dia; o dia do "não vou usar" fica null */
async function doChecklist(empresaId: string, tecnicoId: string, de: string, ate: string, db: Db): Promise<Record<string, string | null>> {
  // Meia-noite de Brasília = 03:00 UTC
  const inicio = new Date(diaCivilDeChave(de)!.getTime() + 3 * 3_600_000), fim = new Date(diaCivilDeChave(ate)!.getTime() + DIA_MS + 3 * 3_600_000);
  const [feitos, semUso] = await Promise.all([
    db.checklistPreenchido.findMany({ where: { empresaId, colaboradorId: tecnicoId, inativadoEm: null, criadoEm: { gte: inicio, lt: fim } }, orderBy: { criadoEm: "asc" }, select: { veiculoId: true, criadoEm: true } }),
    db.checklistDiario.findMany({ where: { empresaId, tecnicoId, situacao: "NAO_VAI_USAR", dia: { gte: diaCivilDeChave(de)!, lte: diaCivilDeChave(ate)! } }, select: { dia: true } }),
  ]);
  return Object.fromEntries([...semUso.map((d) => [chaveDiaCivil(d.dia), null] as const), ...feitos.map((c) => [chaveDiaBR(c.criadoEm), c.veiculoId] as const)]);
}

/** O que o formulário precisa para já trazer o veículo do dia. null = a empresa não usa o módulo Veículos ou não tem veículo em uso */
export async function veiculosDaDespesa(empresaId: string, tecnicoId: string, hoje: string = chaveHojeBR()): Promise<VeiculosDaDespesa | null> {
  if (!(await temModulo(empresaId, "veiculos"))) return null;
  const de = chaveDiaCivil(new Date(diaCivilDeChave(hoje)!.getTime() - DIAS_MAX_ATRAS * DIA_MS));
  const [veiculos, tecnico, porDia] = await Promise.all([
    prisma.veiculo.findMany({ where: { empresaId, status: { not: "INATIVO" } }, orderBy: { placa: "asc" }, select: { id: true, placa: true, marca: true, modelo: true } }),
    prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { veiculoId: true } }),
    doChecklist(empresaId, tecnicoId, de, hoje, prisma),
  ]);
  if (!veiculos.length) return null;
  const emUso = new Set(veiculos.map((v) => v.id));
  const vale = (id: string | null | undefined) => (id && emUso.has(id) ? id : null);
  return {
    lista: veiculos.map((v) => ({ id: v.id, placa: v.placa, modelo: [v.marca, v.modelo].filter(Boolean).join(" ") })),
    porDia: Object.fromEntries(Object.entries(porDia).map(([dia, id]) => [dia, vale(id)])), padrao: vale(tecnico?.veiculoId),
  };
}

/**
 * O que se grava. Os litros só no combustível; o veículo só nas categorias dele. O app de antes não manda o veículo
 * (`undefined`): fica o do dia. O veículo que não é da empresa, ou que foi excluído enquanto a despesa esperava o sinal,
 * também cai no do dia: a despesa nunca deixa de entrar por causa dele.
 */
export async function litrosEVeiculo(
  empresaId: string, tecnicoId: string, d: { categoria: string; data: string; litros?: number | null; veiculoId?: string | null }, db: Db = prisma,
): Promise<{ litros: number | null; veiculoId: string | null }> {
  const litros = pedeLitros(d.categoria) ? d.litros ?? null : null;
  if (!pedeVeiculo(d.categoria) || d.veiculoId === null) return { litros, veiculoId: null };
  if (d.veiculoId && (await veiculoDaEmpresa(empresaId, d.veiculoId, db))) return { litros, veiculoId: d.veiculoId };
  if (!(await temModulo(empresaId, "veiculos"))) return { litros, veiculoId: null };
  const [porDia, tecnico] = await Promise.all([
    doChecklist(empresaId, tecnicoId, d.data, d.data, db), db.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { veiculoId: true } }),
  ]);
  const id = veiculoDoDia({ porDia, padrao: tecnico?.veiculoId ?? null }, d.data);
  return { litros, veiculoId: id && (await veiculoDaEmpresa(empresaId, id, db)) ? id : null };
}

export const veiculoDaEmpresa = async (empresaId: string, id: string, db: Db = prisma) => !!(await db.veiculo.findFirst({ where: { id, empresaId }, select: { id: true } }));
export const placaDoVeiculo = async (empresaId: string, id: string | null, db: Db = prisma) => (id ? (await db.veiculo.findFirst({ where: { id, empresaId }, select: { placa: true } }))?.placa ?? null : null);
