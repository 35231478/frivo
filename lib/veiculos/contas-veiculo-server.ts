/** As contas a pagar do veículo, no servidor (textos em lib/veiculos/contas-veiculo). Só leitura. */
import { prisma } from "@/lib/prisma";
import { CADASTROS } from "@/lib/cadastros/registro";
import { A_PAGAR_EM_ABERTO } from "@/lib/clientes/pendencias";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { temModulo } from "@/lib/modulos/servidor";
import { pode, type Permissoes } from "@/lib/permissoes";
import type { ContasDoLote, SemCategoriaPadrao } from "@/lib/veiculos/contas-veiculo";

/** A empresa com o Financeiro e sem a categoria padrão "Despesa de veículo" (ou com ela inativa) */
export async function semCategoriaDeVeiculo(empresaId: string, u: { role?: string; permissoes?: unknown }): Promise<SemCategoriaPadrao> {
  if (!(await temModulo(empresaId, "financeiro")) || (await categoriaPadraoId(prisma, empresaId, "VEICULO"))) return null;
  const editar = CADASTROS["categorias-financeiras"].permissoes.editar;
  return { configura: !editar || editar.some(([m, a]) => pode(u.permissoes as Permissoes, m, a, u.role)) };
}

/** Prévia de inativar em lote: as contas em aberto dos veículos escolhidos que ainda não estão inativos. Null = sem o Financeiro */
export async function contasDoLote(empresaId: string, ids: readonly string[], comValor: boolean): Promise<ContasDoLote | null> {
  if (!(await temModulo(empresaId, "financeiro"))) return null;
  const where = { contaPagarId: { not: null } };
  const veiculos = await prisma.veiculo.findMany({
    where: { empresaId, id: { in: [...ids] }, status: { not: "INATIVO" } }, orderBy: { placa: "asc" },
    select: { placa: true, documentos: { where, select: { contaPagarId: true } }, manutencoes: { where, select: { contaPagarId: true } } },
  });
  const porVeiculo = veiculos.map((v) => ({ placa: v.placa, contas: [...v.documentos, ...v.manutencoes].map((x) => x.contaPagarId!) }));
  const abertas = await prisma.contaPagar.findMany({
    where: { empresaId, id: { in: [...new Set(porVeiculo.flatMap((v) => v.contas))] }, ...A_PAGAR_EM_ABERTO }, select: { id: true, saldoRestante: true },
  });
  const ligadas = new Set(abertas.map((c) => c.id));
  const com = porVeiculo.filter((v) => v.contas.some((c) => ligadas.has(c)));
  return {
    veiculos: com.length, contas: abertas.length, placas: com.map((v) => v.placa),
    valor: comValor ? Math.round(abertas.reduce((s, c) => s + Number(c.saldoRestante), 0) * 100) / 100 : null,
  };
}
