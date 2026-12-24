import { acrescimosDoContrato, type Acrescimos } from "@/lib/contratos/acrescimos";
import { limiteDoContrato } from "@/lib/contratos/publico";
import { contratoPublico } from "@/lib/contratos/publico-server";

/** Os acréscimos do contrato com órgão público ou Sistema S. null = contrato particular (nada aparece) */
export async function acrescimosParaVer(empresaId: string, c: {
  id: string; valorMensal: unknown; limiteAcrescimo?: unknown; cliente: { orgaoPublico: boolean };
  historicoStatus: { motivo: string | null; createdAt: Date }[];
  reajustes: { data: Date; valorAnterior: unknown; valorNovo: unknown; situacao: string; desfeitoEm: Date | null }[];
}): Promise<Acrescimos | null> {
  if (!(await contratoPublico(empresaId, c.id, c.cliente))) return null;
  return { limite: limiteDoContrato(c.limiteAcrescimo), ...acrescimosDoContrato({
    valorAtual: Number(c.valorMensal ?? 0),
    historico: c.historicoStatus.map((h) => ({ motivo: h.motivo, quando: h.createdAt })),
    reajustes: c.reajustes.map((r) => ({ quando: r.data, valorAnterior: Number(r.valorAnterior), valorNovo: Number(r.valorNovo), situacao: r.situacao, desfeito: !!r.desfeitoEm })),
  }) };
}
