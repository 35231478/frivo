/** As contas a pagar vencidas que podem ser o débito com juros (lib/financeiro/conciliacao-juros), sempre só da empresa */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { hrefContaPagar } from "@/lib/financeiro/movimentos";
import { FORNECEDOR_DA_CONTA, type Db } from "@/lib/financeiro/movimentos-server";
import { contasDeFolha } from "@/lib/financeiro/sigilo-folha-server";
import { PAGAR_EM_ABERTO } from "@/lib/financeiro/extrato";
import { somarDias, tipoDaLinha, type CandidatoFrivo, type LinhaBanco, type PessoaDoBanco } from "@/lib/financeiro/conciliacao";
import { DIAS_COM_JUROS, sugestoesComJuros, type SugestaoComJuros } from "@/lib/financeiro/conciliacao-juros";

/**
 * As sugestões das `linhas` que ficaram sem par. `fora`: as contas que já são par de outra linha. Sem a permissão Folha,
 * a conta de folha não é sugerida.
 */
export async function debitosComJuros(empresaId: string, contaId: string, linhas: readonly LinhaBanco[], fora: ReadonlySet<string>, db: Db = prisma, semFolha = false, pessoas: readonly PessoaDoBanco[] = []): Promise<Map<string, SugestaoComJuros>> {
  const saidas = linhas.filter((l) => tipoDaLinha(l) === "SAIDA");
  if (!saidas.length) return new Map();
  const dias = saidas.map((l) => l.dia).sort(), maior = Math.max(...saidas.map((l) => Math.abs(l.valor)));
  const contas = await db.contaPagar.findMany({
    where: {
      empresaId, status: { in: [...PAGAR_EM_ABERTO] }, OR: [{ contaBancariaId: contaId }, { contaBancariaId: null }], saldoRestante: { gt: 0, lt: maior },
      dataVencimento: { gte: new Date(`${somarDias(dias[0], -DIAS_COM_JUROS)}T00:00:00Z`), lt: new Date(`${dias.at(-1)!}T00:00:00Z`) },
    },
    select: { id: true, numero: true, descricao: true, saldoRestante: true, dataVencimento: true, contaBancariaId: true, contaBancaria: { select: { nome: true } }, categoriaFinanceira: { select: { nome: true } }, ...FORNECEDOR_DA_CONTA },
  });
  const livres = contas.filter((c) => c.dataVencimento && !fora.has(`cp:${c.id}`));
  const folha = semFolha ? await contasDeFolha(empresaId, livres.map((c) => c.id), db) : new Set<string>();
  const candidatos = livres.filter((c) => !folha.has(c.id)).map((c): CandidatoFrivo => {
    const f = fornecedorDaConta(c), dia = chaveDiaCivil(c.dataVencimento!);
    return {
      chave: `cp:${c.id}`, origem: "PAGAR_ABERTA", tipo: "SAIDA", dia, vencimento: dia, valor: Math.round(Number(c.saldoRestante) * 100) / 100, descricao: c.descricao,
      nome: f.id || c.fornecedor ? f.nome : "", numero: c.numero, href: hrefContaPagar(c.id), contaBancariaId: c.contaBancariaId, contaNome: c.contaBancaria?.nome ?? null,
      categoria: c.categoriaFinanceira?.nome ?? null, lancamentoId: c.id,
    };
  });
  return sugestoesComJuros(saidas, candidatos, pessoas);
}
