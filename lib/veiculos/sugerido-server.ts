/**
 * O veículo que a OS recebe de quem executa, no servidor. A regra é a de lib/veiculo-sugestao (equipe → veículo da
 * equipe; colaborador → veículo padrão dele; sem vínculo ou inativo → vazio), a mesma da tela. Vale para a OS aberta à
 * mão, a gerada (PMOC e obra) e a que troca de executor (plano, obra, Agenda e Assumir visita). Aceita a transação de quem
 * chama.
 */
import type { Prisma } from "@prisma/client";
import type { prisma } from "@/lib/prisma";
import { sugerirVeiculo, type VeiculoResumo } from "@/lib/veiculo-sugestao";

type Db = Prisma.TransactionClient | typeof prisma;
export interface QuemExecuta { responsavel: string | null; equipeId: string | null }

export const SELECT_VEICULO_RESUMO = { id: true, placa: true, modelo: true, marca: true, status: true, equipeId: true } as const;

async function ler(db: Db, empresaId: string, r: QuemExecuta): Promise<{ veiculos: VeiculoResumo[]; padrao: string | null }> {
  if (r.equipeId) return { veiculos: await db.veiculo.findMany({ where: { empresaId, equipeId: r.equipeId }, select: SELECT_VEICULO_RESUMO }), padrao: null };
  if (!r.responsavel) return { veiculos: [], padrao: null };
  const t = await db.tecnico.findFirst({ where: { id: r.responsavel, empresaId }, select: { veiculoId: true } });
  if (!t?.veiculoId) return { veiculos: [], padrao: null };
  return { veiculos: await db.veiculo.findMany({ where: { empresaId, id: t.veiculoId }, select: SELECT_VEICULO_RESUMO }), padrao: t.veiculoId };
}

const sugerir = (r: QuemExecuta, l: Awaited<ReturnType<typeof ler>>, veiculos = l.veiculos) =>
  sugerirVeiculo({ equipeId: r.equipeId, responsavelId: r.responsavel }, veiculos, () => l.padrao).veiculoId;

export async function veiculoSugerido(db: Db, empresaId: string, r: QuemExecuta): Promise<string | null> {
  return sugerir(r, await ler(db, empresaId, r));
}

/**
 * O veículo que está na OS veio deste executor (e não de escolha à mão)? Conta também o que era o sugerido e foi para a
 * oficina ou foi inativado depois.
 */
export async function veioDoExecutor(db: Db, empresaId: string, veiculoId: string, r: QuemExecuta): Promise<boolean> {
  const l = await ler(db, empresaId, r);
  return veiculoId === sugerir(r, l) || veiculoId === sugerir(r, l, l.veiculos.map((v) => ({ ...v, status: "ATIVO" })));
}

/** As placas, para o Histórico da OS (null = sem veículo) */
export async function placasDe(db: Db, empresaId: string, ids: (string | null)[]): Promise<(id: string | null) => string> {
  const pedidos = [...new Set(ids.filter((x): x is string => !!x))];
  const lidos = pedidos.length ? await db.veiculo.findMany({ where: { empresaId, id: { in: pedidos } }, select: { id: true, placa: true } }) : [];
  const placa = new Map(lidos.map((v) => [v.id, v.placa]));
  return (id) => (id && placa.get(id)) || "sem veículo";
}

/** O veículo que mudou na visita, com o que vai para o Histórico da OS */
export interface TrocaDeVeiculo { de: string | null; para: string | null; frase: string; mudanca: { campo: string; antes: string; depois: string } }

export async function trocaDeVeiculo(db: Db, empresaId: string, de: string | null, para: string | null): Promise<TrocaDeVeiculo | null> {
  if (de === para) return null;
  const placa = await placasDe(db, empresaId, [de, para]);
  return { de, para, frase: ` Veículo: ${placa(de)} → ${placa(para)}.`, mudanca: { campo: "Veículo", antes: placa(de), depois: placa(para) } };
}

/**
 * Trocou quem executa: o veículo acompanha só quando estava vazio ou era o sugerido de quem estava antes. O escolhido à
 * mão fica (null = nada muda). `para`: o sugerido de quem entra.
 */
export async function veiculoAcompanha(db: Db, empresaId: string, atual: string | null, antes: QuemExecuta, para: string | null): Promise<TrocaDeVeiculo | null> {
  if (atual === para || (atual && !(await veioDoExecutor(db, empresaId, atual, antes)))) return null;
  return trocaDeVeiculo(db, empresaId, atual, para);
}
