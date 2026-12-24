import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { execucoesDosPlanos } from "@/lib/pmoc-cumprimento-server";
import { acompanhamentoDoPlano, type AcompanhamentoPmoc } from "@/lib/pmoc-acompanhamento";

/** Os números do plano, sempre pela empresa da sessão (null = não é desta empresa) */
export async function lerAcompanhamento(pmocId: string, empresaId: string, agora: Date = new Date()): Promise<AcompanhamentoPmoc | null> {
  const pmoc = await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: { dataInicio: true, dataExpiracao: true } });
  if (!pmoc) return null;
  const [execucoes, ocorrencias] = await Promise.all([
    execucoesDosPlanos(prisma, [pmocId], {}, agora),
    prisma.pmocOcorrencia.findMany({ where: { pmocId, empresaId, ativo: true }, select: { situacao: true } }),
  ]);
  return acompanhamentoDoPlano(execucoes.get(pmocId) ?? [], { dataInicio: dataISO(pmoc.dataInicio)!, dataExpiracao: dataISO(pmoc.dataExpiracao)! }, ocorrencias, hojeISO(agora));
}
