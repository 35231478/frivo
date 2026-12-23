/**
 * Movimentações por dia no servidor (regras em lib/financeiro/movimentacoes-dia): as ligações da conta no período, com
 * a linha do banco e os lançamentos do Frivo, e o que falta conciliar. Só a conta da empresa de quem chama.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { PARAMS_FILTRO_EXTRATO, type ExtratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { ITEM_PENDENTE, LIGACAO_VALENDO } from "@/lib/financeiro/conciliacao-server";
import { saldosPorDiaDaConta } from "@/lib/financeiro/conciliacao-saldo-server";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { contasDeFolha } from "@/lib/financeiro/sigilo-folha-server";
import { bancoNaBusca, cartoesPorDia, type CartaoDia, type LadoBanco, type LadoFrivo, type LigacaoDoDia } from "@/lib/financeiro/movimentacoes-dia";
import type { ParamsUrl } from "@/lib/listagem";

const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const reais = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;

type Linha = ExtratoDaEmpresa["visiveis"][number];

export async function movimentacoesPorDia(p: {
  empresaId: string; contaId: string; dias: { de: string; ate: string }; extrato: Pick<ExtratoDaEmpresa, "visiveis" | "ordem">; sp: ParamsUrl;
  /** A conta já importou extrato (sem isso, não há o que comparar) */
  comBanco: boolean; semFolha: boolean;
}, agora = new Date(), db: typeof prisma = prisma): Promise<CartaoDia<Linha>[]> {
  const linhas = p.extrato.visiveis.filter((l) => l.realizada);
  const recebimentos = linhas.filter((l) => l.id.startsWith("r-")).map((l) => l.id.slice(2));
  const pagamentos = linhas.filter((l) => l.id.startsWith("p-")).map((l) => l.id.slice(2));
  const transferencias = linhas.filter((l) => /^t[se]-/.test(l.id)).map((l) => l.id.slice(3));
  const faixa = { gte: dia(p.dias.de), lte: dia(p.dias.ate) };
  const [ligs, itens, saldos] = await Promise.all([
    p.comBanco ? db.conciliacao.findMany({
      where: {
        empresaId: p.empresaId, extratoItem: { contaBancariaId: p.contaId },
        AND: [LIGACAO_VALENDO, { OR: [
          { extratoItem: { data: faixa } }, { recebimentoId: { in: recebimentos } }, { pagamentoId: { in: pagamentos } }, { transferenciaId: { in: transferencias } },
        ] }],
      },
      orderBy: { criadoEm: "asc" },
      select: {
        automatica: true, extratoItem: { select: { id: true, data: true, valor: true, descricao: true } },
        recebimento: { select: { id: true, data: true, valor: true, jurosMulta: true, desconto: true, tarifa: true, contaReceber: { select: { descricao: true } } } },
        pagamento: { select: { id: true, dataPagamento: true, valor: true, contaPagar: { select: { id: true, descricao: true } } } },
        transferencia: { select: { id: true, data: true, valor: true, descricao: true, contaOrigemId: true } },
      },
    }) : [],
    p.comBanco ? db.extratoItem.findMany({
      where: { empresaId: p.empresaId, contaBancariaId: p.contaId, data: faixa, ...ITEM_PENDENTE },
      select: { id: true, data: true, valor: true, descricao: true }, orderBy: [{ data: "asc" }, { criadoEm: "asc" }],
    }) : [],
    saldosPorDiaDaConta(p.empresaId, p.contaId, p.dias, agora, db),
  ]);
  const banco = (i: { id: string; data: Date; valor: unknown; descricao: string }): LadoBanco => ({ id: i.id, dia: chaveDiaCivil(i.data), valor: reais(i.valor), descricao: i.descricao });
  // Folha: quem não a vê não vê com que linha do banco ela casou (a linha do banco traz o nome e o valor da pessoa)
  const folha = p.semFolha ? await contasDeFolha(p.empresaId, ligs.flatMap((l) => (l.pagamento ? [l.pagamento.contaPagar.id] : [])), db) : new Set<string>();
  const porItem = new Map<string, LigacaoDoDia>();
  const escondidos = new Set<string>();
  for (const l of ligs) {
    if (l.pagamento && folha.has(l.pagamento.contaPagar.id)) escondidos.add(l.extratoItem.id);
    const f: LadoFrivo | null = l.recebimento ? { id: `r-${l.recebimento.id}`, dia: chaveDiaCivil(l.recebimento.data), valor: reais(dinheiroDoRecebimento(l.recebimento)), descricao: l.recebimento.contaReceber.descricao }
      : l.pagamento ? { id: `p-${l.pagamento.id}`, dia: chaveDiaCivil(l.pagamento.dataPagamento), valor: -reais(l.pagamento.valor), descricao: l.pagamento.contaPagar.descricao }
      : l.transferencia ? { id: `${l.transferencia.contaOrigemId === p.contaId ? "ts" : "te"}-${l.transferencia.id}`, dia: chaveDiaCivil(l.transferencia.data), valor: l.transferencia.contaOrigemId === p.contaId ? -reais(l.transferencia.valor) : reais(l.transferencia.valor), descricao: l.transferencia.descricao }
      : null;
    if (!f) continue;
    const g = porItem.get(l.extratoItem.id) ?? { banco: banco(l.extratoItem), tipo: l.automatica ? "AUTOMATICA" as const : "MANUAL" as const, frivo: [] };
    g.frivo.push(f);
    porItem.set(l.extratoItem.id, g);
  }
  // Os filtros são do lançamento; só a pesquisa e a situação da conciliação também olham a linha que está só no banco
  const filtro = (k: string) => { const v = p.sp[k]; return (Array.isArray(v) ? v[0] : v)?.trim() ?? ""; };
  const soLinhas = PARAMS_FILTRO_EXTRATO.some((k) => k !== "q" && k !== "conciliacao" && !!filtro(k));
  const q = filtro("q"), conciliacao = filtro("conciliacao");
  const visiveis = new Set(linhas.map((l) => l.id));
  return cartoesPorDia({
    linhas, saldos, soLinhas, ordem: p.extrato.ordem, comBanco: p.comBanco,
    ligacoes: [...porItem.values()].filter((g) => !escondidos.has(g.banco.id) && (g.frivo.some((f) => visiveis.has(f.id)) || (conciliacao !== "NAO_CONCILIADO" && bancoNaBusca(g.banco, q)))),
    pendentes: conciliacao === "CONCILIADO" ? [] : itens.map(banco).filter((b) => bancoNaBusca(b, q)),
  });
}
