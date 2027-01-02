import { prisma } from "@/lib/prisma";
import { orcamentoJaFaturado } from "@/lib/faturamento-os";
import { motivoDaLinhaDoOrcamento } from "@/lib/edicao-contexto";
import { round2, totalDoUnitario } from "@/lib/orcamentos/calculo";
import { registrarMudancaDeTotal } from "@/lib/orcamentos/ciclo-server";
import { registrarCampos, retratoDoOrcamento } from "@/lib/orcamentos/historico-campos-server";

/**
 * Parte 18c: as DESPESAS do orçamento (a 3ª tabela da aba Itens, como no Field): deslocamento, estadia,
 * alimentação, pedágio... Entram no total geral como vieram, sem desconto e sem ISS (lib/orcamentos/calculo).
 *
 * Mesma trava das linhas: só no rascunho; aprovado, faturado e com nota são registro fechado. O total geral
 * troca a soma antiga das despesas pela nova; o resto do orçamento (serviços, produtos, desconto, ISS) não muda.
 */
export interface DespesaEntrada { descricao: string; quantidade: number; valorUnitario: number; observacao?: string | null }
export interface DespesaTela { id: string; descricao: string; quantidade: number; valorUnitario: number; valorTotal: number; observacao: string | null }
export type ResultadoDespesa =
  | { ok: true; despesa: DespesaTela | null; totalDespesas: number; totalGeral: number }
  | { ok: false; status: number; erro: string };

const n = (v: unknown) => Number(v ?? 0) || 0;

export const despesaNaTela = (d: { id: string; descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; observacao: string | null }): DespesaTela => ({
  id: d.id, descricao: d.descricao, quantidade: n(d.quantidade), valorUnitario: n(d.valorUnitario), valorTotal: n(d.valorTotal), observacao: d.observacao,
});

type Acao =
  | { tipo: "criar"; dados: DespesaEntrada }
  | { tipo: "editar"; despesaId: string; dados: Partial<DespesaEntrada> }
  | { tipo: "remover"; despesaId: string };

export async function alterarDespesa(empresaId: string, orcamentoId: string, acao: Acao, usuarioId?: string | null): Promise<ResultadoDespesa> {
  const o = await prisma.orcamento.findFirst({
    where: { id: orcamentoId, empresaId },
    select: { id: true, status: true, tipo: true, despesas: { select: { id: true, ordem: true } } },
  });
  if (!o) return { ok: false, status: 404, erro: "Orçamento não encontrado. Atualize a página." };
  if (o.tipo === "PROPOSTA_CONTRATO") return { ok: false, status: 400, erro: "A proposta de contrato não tem despesas." };
  const motivo = motivoDaLinhaDoOrcamento({}, { status: o.status, faturado: !!(await orcamentoJaFaturado(orcamentoId)) });
  if (motivo) return { ok: false, status: 400, erro: motivo };
  if (acao.tipo !== "criar" && !o.despesas.some((d) => d.id === acao.despesaId)) return { ok: false, status: 404, erro: "Despesa não encontrada. Atualize a página." };

  return prisma.$transaction(async (tx) => {
    // Trava a linha do orçamento: duas despesas lançadas ao mesmo tempo não perdem a soma uma da outra
    await tx.$queryRaw`SELECT 1 FROM "orcamentos" WHERE "id" = ${orcamentoId} FOR UPDATE`;
    const antes = await tx.orcamento.findUniqueOrThrow({ where: { id: orcamentoId }, select: { tipo: true, valorMensal: true, totalGeral: true, totalDespesas: true } });
    const retrato = await retratoDoOrcamento(tx, orcamentoId);
    let despesa: DespesaTela | null = null;
    if (acao.tipo === "criar") {
      const d = acao.dados;
      const ordem = o.despesas.reduce((m, x) => Math.max(m, x.ordem + 1), 0);
      despesa = despesaNaTela(await tx.orcamentoDespesa.create({ data: {
        orcamentoId, descricao: d.descricao, quantidade: d.quantidade, valorUnitario: d.valorUnitario,
        valorTotal: totalDoUnitario(d.quantidade, d.valorUnitario), observacao: d.observacao?.trim() || null, ordem,
      } }));
    } else if (acao.tipo === "editar") {
      const atual = await tx.orcamentoDespesa.findUniqueOrThrow({ where: { id: acao.despesaId } });
      const quantidade = acao.dados.quantidade ?? n(atual.quantidade);
      const valorUnitario = acao.dados.valorUnitario ?? n(atual.valorUnitario);
      despesa = despesaNaTela(await tx.orcamentoDespesa.update({ where: { id: acao.despesaId }, data: {
        descricao: acao.dados.descricao ?? atual.descricao, quantidade, valorUnitario, valorTotal: totalDoUnitario(quantidade, valorUnitario),
        observacao: acao.dados.observacao === undefined ? atual.observacao : acao.dados.observacao?.trim() || null,
      } }));
    } else {
      await tx.orcamentoDespesa.delete({ where: { id: acao.despesaId } });
    }
    const soma = await tx.orcamentoDespesa.aggregate({ where: { orcamentoId }, _sum: { valorTotal: true } });
    const totalDespesas = round2(n(soma._sum.valorTotal));
    // O total geral sem as despesas é o mesmo de antes; só a parte das despesas troca
    const totalGeral = round2(n(antes.totalGeral) - n(antes.totalDespesas) + totalDespesas);
    await tx.orcamento.update({ where: { id: orcamentoId }, data: { totalDespesas, totalGeral } });
    await registrarMudancaDeTotal({ empresaId, orcamentoId, usuarioId, antes, depois: { ...antes, totalGeral } }, tx);
    await registrarCampos(tx, { empresaId, orcamentoId, usuarioId, antes: retrato });
    return { ok: true as const, despesa, totalDespesas, totalGeral };
  });
}
