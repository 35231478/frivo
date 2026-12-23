/**
 * Compras por categoria e por mês no servidor (as regras em compras-relatorio.ts): as notas de compra LANÇADAS da
 * empresa, pela data de emissão (o dia de Brasília). Sem período na URL, o ano de hoje.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { faixaDaColuna, type Db } from "@/lib/financeiro/movimentos-server";
import { mesesDoPeriodo } from "@/lib/financeiro/margem";
import { comprasPorCategoria, type Compra } from "@/lib/financeiro/compras-relatorio";

type Sp = Record<string, string | undefined>;

export async function comprasDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  const periodo = lerPeriodo(semPeriodo ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
  const notas = await db.notaCompra.findMany({
    where: { empresaId, status: "LANCADA", ...(periodo.dias ? faixaDaColuna(periodo)("dataEmissao") : {}) },
    select: { id: true, dataEmissao: true, valorTotal: true, categoriaId: true, fornecedorId: true, categoria: { select: { nome: true } } },
  });
  const compras: Compra[] = notas.map((n) => ({
    notaId: n.id, dia: chaveDiaBR(n.dataEmissao), valor: Number(n.valorTotal),
    categoriaId: n.categoriaId, categoria: n.categoria?.nome ?? null, fornecedorId: n.fornecedorId,
  }));
  // Todo o período: da primeira à última compra
  const dias = compras.map((c) => c.dia).sort();
  const de = periodo.dias?.de ?? dias[0] ?? chaveDiaBR(agora);
  const ate = periodo.dias?.ate ?? dias[dias.length - 1] ?? chaveDiaBR(agora);
  return { periodo: periodoTela(periodo), ...comprasPorCategoria(compras.filter((c) => c.dia >= de && c.dia <= ate), mesesDoPeriodo(de, ate)) };
}
