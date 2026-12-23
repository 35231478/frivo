/**
 * Coluna "Nota fiscal" da lista de Orçamentos (como no Conta Azul): as notas autorizadas de cada orçamento ou venda. A NFS-e
 * vem da fatura (direto ou pela OS gerada); a NF-e, do próprio orçamento ou da receita dele. Só leitura, uma consulta por tipo.
 */
import { prisma } from "@/lib/prisma";

export interface NotaDaLinha { rotulo: string; /** Homologação: sem valor fiscal */ teste: boolean }

export async function notasDosOrcamentos(empresaId: string, ids: string[]): Promise<Map<string, NotaDaLinha[]>> {
  const mapa = new Map<string, NotaDaLinha[]>();
  if (!ids.length) return mapa;
  const por = (id: string | null | undefined, nota: NotaDaLinha) => {
    if (!id || !ids.includes(id)) return;
    const lista = mapa.get(id) ?? [];
    if (!lista.some((n) => n.rotulo === nota.rotulo)) mapa.set(id, [...lista, nota]);
  };
  const [servico, produto] = await Promise.all([
    prisma.notaFiscal.findMany({
      where: { empresaId, status: "CONCLUIDO", medicao: { itens: { some: { OR: [{ orcamentoId: { in: ids } }, { ordemServico: { orcamentoOrigemId: { in: ids } } }] } } } },
      select: { numero: true, ambiente: true, medicao: { select: { itens: { select: { orcamentoId: true, ordemServico: { select: { orcamentoOrigemId: true } } } } } } },
      orderBy: { criadoEm: "asc" },
    }),
    prisma.notaFiscalProduto.findMany({
      where: { empresaId, status: "CONCLUIDO", finalidade: 1, OR: [{ orcamentoId: { in: ids } }, { contaReceber: { orcamentoId: { in: ids } } }] },
      select: { numero: true, ambiente: true, orcamentoId: true, contaReceber: { select: { orcamentoId: true } } },
      orderBy: { criadoEm: "asc" },
    }),
  ]);
  for (const n of servico) for (const i of n.medicao?.itens ?? []) por(i.orcamentoId ?? i.ordemServico?.orcamentoOrigemId, { rotulo: `NFS-e ${n.numero ?? "sem número"}`, teste: n.ambiente !== "PRODUCAO" });
  for (const n of produto) por(n.orcamentoId ?? n.contaReceber?.orcamentoId, { rotulo: `NF-e ${n.numero}`, teste: n.ambiente !== "PRODUCAO" });
  return mapa;
}
