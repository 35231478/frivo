import { prisma } from "@/lib/prisma";
import type { EdicaoLote } from "@/lib/estoque/edicao-lote";
import { locaisDaEmpresa, saldoNoLocal } from "@/lib/estoque/locais-server";
import { PREFIXO_CUSTO } from "@/lib/estoque/movimentacao-manual";
import { acharLocal, localGravado, travarProduto, type AtorManual } from "@/lib/estoque/movimentacao-manual-server";
import { arred, formatarQtd } from "@/lib/estoque/regras";
import { ErroEstoque, movimentar } from "@/lib/estoque/servidor";

export const OBS_EDICAO_LOTE = "Edição em lote";

/**
 * Grava a edição em lote: tudo ou nada. O saldo novo vira um ajuste de saldo e o custo novo um ajuste de custo médio, os
 * mesmos da Nova movimentação, então aparecem no histórico e em Movimentações manuais.
 */
export async function editarEmLote(ator: AtorManual, d: EdicaoLote): Promise<{ produtos: number }> {
  const locais = await locaisDaEmpresa(ator.empresaId);
  const local = acharLocal(locais, d.localId);
  await prisma.$transaction(async (tx) => {
    // Sempre na mesma ordem: duas edições com os mesmos produtos não se travam uma na outra
    for (const i of [...d.itens].sort((a, b) => (a.produtoId < b.produtoId ? -1 : 1))) {
      const p = await travarProduto(tx, ator.empresaId, i.produtoId);
      if (!p.controlaEstoque) throw new ErroEstoque(`${p.nome} não controla estoque.`);
      const ha = d.localId ? await saldoNoLocal(ator.empresaId, p.id, local.id, tx) : arred(Number(p.saldo));
      if (ha == null) throw new ErroEstoque(`${p.nome}: ${local.nome} ainda não tem contagem deste produto.`);
      if (arred(i.visto) !== ha) throw new ErroEstoque(`${p.nome}: o saldo mudou para ${formatarQtd(ha)} ${p.unidade}. Conferir a lista e editar de novo.`);
      const comum = { empresaId: ator.empresaId, produtoId: p.id, usuarioId: ator.id };
      try {
        const delta = i.saldo === undefined ? 0 : arred(i.saldo - ha);
        if (delta !== 0) await movimentar({ ...comum, localId: localGravado(local), operacao: "DIFERENCA_CONTAGEM", origem: "AJUSTE", valor: delta, observacao: OBS_EDICAO_LOTE }, tx);
        if (i.custo !== undefined) await movimentar({ ...comum, localId: null, operacao: "CUSTO_MEDIO", valor: 0, custoUnitario: i.custo, observacao: `${PREFIXO_CUSTO}${OBS_EDICAO_LOTE}` }, tx);
      } catch (e) {
        if (e instanceof ErroEstoque) throw new ErroEstoque(`${p.nome}: ${e.message}`);
        throw e;
      }
    }
  }, { timeout: 30_000, maxWait: 10_000 });
  return { produtos: d.itens.length };
}
