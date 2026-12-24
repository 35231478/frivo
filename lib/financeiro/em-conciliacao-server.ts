/** As parcelas que podem já ter sido pagas: há entrada de mesmo valor no extrato, sem conciliar (./em-conciliacao) */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { ITEM_PENDENTE } from "@/lib/financeiro/conciliacao-server";
import { DIAS_ESPERA, parcelasEmConciliacao, type ParcelaCobrada } from "@/lib/financeiro/em-conciliacao";

export async function emConciliacao(empresaId: string, parcelas: readonly ParcelaCobrada[], agora: Date = new Date()): Promise<Map<string, string>> {
  if (!parcelas.length) return new Map();
  const entradas = await prisma.extratoItem.findMany({
    where: { AND: [{ empresaId, valor: { gt: 0 }, data: { gte: hojeDiaCivil(agora, -DIAS_ESPERA) } }, ITEM_PENDENTE] },
    select: { data: true, valor: true, descricao: true }, orderBy: { data: "asc" },
  });
  if (!entradas.length) return new Map();
  return parcelasEmConciliacao(parcelas, entradas.map((e) => ({ dia: chaveDiaCivil(e.data), valor: Number(e.valor), descricao: e.descricao })), chaveDiaBR(agora));
}

/** A conta a receber no formato da conferência */
export const parcelaCobrada = (c: { id: string; dataVencimento: Date | null; cliente: { id: string; nome: string; nomeFantasia: string | null; cpfCnpj?: string | null } }, saldo: number): ParcelaCobrada =>
  ({ id: c.id, saldo, vencimento: chaveDiaCivil(c.dataVencimento!), clienteId: c.cliente.id, nomes: [c.cliente.nome, c.cliente.nomeFantasia], documento: c.cliente.cpfCnpj });
