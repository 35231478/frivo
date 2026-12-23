/**
 * F9-1 — o centavo do meio: 55,3 × 1.391,85 = 76.969,305 vale 76.969,31. Em ponto flutuante a conta dá 76969,30499…, e
 * a NF-e, a compra e a planilha da obra tiravam um centavo que o orçamento e a fatura não tiravam. A referência é a
 * conta em inteiros (BigInt), sem ponto flutuante nenhum.
 */
import { describe, expect, it } from "vitest";
import { sugestaoEncargos } from "@/lib/financeiro/cobranca-encargos";
import { totalEstimadoPedido } from "@/lib/compras/pedido";
import { round2, totalDaConta } from "@/lib/arredondar";
import { totalDoUnitario } from "@/lib/orcamentos/calculo";
import { totalDoItem, valoresDaNota } from "@/lib/nfe/nota-nfe";
import { valoresDevolvidos } from "@/lib/nfe/devolucao-nfe";
import { totalDaLinha, totaisDaCompra } from "@/lib/compras/movimento";
import { totalDaCotacao } from "@/lib/compras/cotacao";
import { totalItem } from "@/lib/projetos/planilha";
import { valorContratadoLinha } from "@/lib/projetos/medicao";
import { round2 as round2Ia } from "@/lib/ia/orcamento/ajuste";
import { valorDoMovimento } from "@/lib/estoque/relatorios-estoque";
import { calcularTotaisMedicao } from "@/lib/medicao-helpers";

/** quantidade em décimos e preço em centavos → centavos exatos, com o meio para cima */
const exato = (decimos: number, centavos: number) => Number((BigInt(decimos) * BigInt(centavos) + 5n) / 10n) / 100;

describe("o centavo do meio (F9-1)", () => {
  it("quantidade × preço dá o mesmo que a conta exata", () => {
    for (let d = 1; d <= 1500; d += 7) for (let c = 5; c <= 400_005; c += 1_370) expect(totalDaConta(d / 10, c / 100), `${d / 10} × ${c / 100}`).toBe(exato(d, c));
    expect(round2(-1.234)).toBe(-1.23);
  });

  it("orçamento, fatura, NF-e, devolução, compra, cotação, obra e estoque dão o mesmo total", () => {
    for (const [q, v, t] of [[55.3, 1391.85, 76969.31], [83.5, 214.85, 17939.98], [26.5, 325.95, 8637.68], [2, 10, 20]] as const) {
      const item = { quantidade: q, valorUnitario: v };
      const contas = {
        orcamento: totalDoUnitario(q, v), fatura: calcularTotaisMedicao([item], 0, 0).valorTotal,
        nfe: totalDoItem(item), nota: valoresDaNota([item], 0, 0).valorTotal,
        devolucao: valoresDevolvidos({ ...item, valorTotal: t, valorFrete: 0, valorDesconto: 0 } as never, q, { quantidade: 0, valorTotal: 0, valorFrete: 0, valorDesconto: 0 }).valorTotal,
        compra: totalDaLinha(q, v), pedido: totaisDaCompra([{ quantidade: q, valorEstimado: v }], { frete: 0, seguro: 0, impostos: 0, outrasDespesas: 0, desconto: 0 } as never),
        cotacao: totalDaCotacao([{ id: "i", descricao: "x", quantidade: q, unidade: "M" }], { frete: null, precos: [{ pedidoItemId: "i", valorUnitario: v, disponivel: true }] }).total,
        obra: totalItem(item), medicao: valorContratadoLinha({ quantidadeContratada: q, valorUnitario: v }), ia: round2Ia(q * v), estoque: valorDoMovimento(-q, v),
      };
      for (const [nome, valor] of Object.entries(contas)) if (nome !== "pedido") expect(valor, `${nome} ${q} × ${v}`).toBe(t);
      expect(Object.values(contas.pedido)).toContain(t);
    }
  });

  it("a cotação soma as linhas em centavos, como o pedido", () => {
    const itens = [1, 2, 3].map((n) => ({ id: String(n), descricao: "x", quantidade: 0.5, unidade: "M" }));
    const precos = itens.map((i) => ({ pedidoItemId: i.id, valorUnitario: 0.67, disponivel: true }));
    expect(totalDaCotacao(itens, { frete: null, precos }).total).toBe(1.02); // 3 × 0,34; antes 1,01
  });

  // Os dois totais da página da compra: diferentes, ela trocava "Total estimado" por "Itens" e "Total da compra"
  it("o total estimado da página da compra é o mesmo do recebimento e da lista", () => {
    expect(totalEstimadoPedido([{ quantidade: 55.3, valorEstimado: 1391.85 }])).toBe(76969.31);
    expect(totalEstimadoPedido([1, 2, 3].map(() => ({ quantidade: 0.5, valorEstimado: 0.67 })))).toBe(1.02);
    expect(totalEstimadoPedido([{ quantidade: 2, valorEstimado: null }])).toBe(0);
  });

  // 370,00 × 0,65% = 2,405: a conta em ponto flutuante dava 2,40
  it("a multa sugerida no recebimento em atraso não perde o meio centavo", () => {
    const e = { multaPercentual: 0.65, jurosPercentualMes: 0 };
    expect(sugestaoEncargos({ valor: 370, vencimento: "2026-12-01", dataRecebimento: "2026-12-11", forma: "PIX", padrao: { PIX: e, BOLETO: e } })?.multa).toBe(2.41);
  });
});
