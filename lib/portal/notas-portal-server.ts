import { prisma } from "@/lib/prisma";
import { baixarNfse } from "@/lib/nfse/plugnotas";
import type { Ambiente } from "@/lib/nfse/regras";
import {
  AMBIENTE_NOTA_PORTAL, NOTAS_NO_PORTAL, STATUS_NOTA_PORTAL, nomeArquivoNota, type TipoArquivoNota,
} from "@/lib/portal/notas-portal";

/** O que separa as notas de um cliente: a empresa E o cliente da sessão, só produção, só com arquivo */
const ondeDoCliente = (empresaId: string, clienteId: string) => ({
  empresaId, clienteId, ambiente: AMBIENTE_NOTA_PORTAL,
  status: { in: [...STATUS_NOTA_PORTAL] }, plugnotasId: { not: null },
});

/** As notas do cliente, as mais recentes primeiro */
export function notasDoCliente(empresaId: string, clienteId: string) {
  return prisma.notaFiscal.findMany({
    where: ondeDoCliente(empresaId, clienteId),
    select: {
      id: true, numero: true, status: true, autorizadaEm: true, criadoEm: true, valorServicos: true,
      medicao: { select: { numero: true } }, ordemServico: { select: { numero: true } },
    },
    orderBy: [{ autorizadaEm: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
    take: NOTAS_NO_PORTAL,
  });
}

/**
 * O PDF ou o XML de uma nota do cliente. `null` = a nota não existe para este cliente (outra empresa, outro
 * cliente, homologação, sem autorização): a rota responde 404 sem dizer qual.
 */
export async function arquivoNotaDoCliente(empresaId: string, clienteId: string, id: string, tipo: TipoArquivoNota) {
  const nota = await prisma.notaFiscal.findFirst({
    where: { id, ...ondeDoCliente(empresaId, clienteId) },
    select: { numero: true, plugnotasId: true, ambiente: true },
  });
  if (!nota?.plugnotasId) return null;
  const a = await baixarNfse(nota.ambiente as Ambiente, tipo, nota.plugnotasId);
  return { ...a, nome: nomeArquivoNota(nota.numero, id, tipo) };
}
