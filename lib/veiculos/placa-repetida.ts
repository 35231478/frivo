import { prisma } from "@/lib/prisma";

const soPlaca = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** O veículo da empresa com a mesma placa, com ou sem hífen e espaço ("ABC-1234" e "ABC1234" são o mesmo carro) */
export async function veiculoComPlaca(empresaId: string, placa: string, menosId?: string) {
  const alvo = soPlaca(placa);
  const lista = await prisma.veiculo.findMany({ where: { empresaId, ...(menosId && { id: { not: menosId } }) }, select: { id: true, placa: true, status: true } });
  return lista.find((v) => soPlaca(v.placa) === alvo) ?? null;
}
