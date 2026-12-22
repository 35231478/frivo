import { prisma } from "@/lib/prisma";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { msgSaldoAoInativar, temSaldo } from "@/lib/financeiro/inativar-conta";

/** D-15: o que impede inativar esta conta financeira pelo saldo de hoje (null = pode). A regra em inativar-conta.ts */
export async function bloqueioSaldoAoInativar(empresaId: string, contaId: string, agora: Date = new Date()): Promise<string | null> {
  const conta = await prisma.contaBancaria.findFirst({ where: { id: contaId, empresaId }, select: { tipo: true } });
  if (!conta) return null;
  const saldo = (await saldosDaEmpresa(empresaId, agora)).porConta.get(contaId) ?? 0;
  return temSaldo(saldo) ? msgSaldoAoInativar(saldo, conta.tipo) : null;
}
