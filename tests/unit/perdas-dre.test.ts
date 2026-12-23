/** D-13: a linha de perdas da DRE (grupo próprio em 08 Outras despesas, as não operacionais) e o texto da recuperação parcial */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarDre, secaoDaCategoria } from "@/lib/financeiro/dre";
import { CATEGORIA_PERDAS_DRE, categoriasDePerda, movimentosDePerda } from "@/lib/financeiro/perdas-dre";

describe("D-13: perda na DRE", () => {
  it("o grupo da perda cai em Outras despesas, as não operacionais (e não é do plano da empresa)", () => {
    const [grupo] = categoriasDePerda();
    expect(secaoDaCategoria(null, grupo, "SAIDA")).toBe("OUTRAS_DESPESAS");
  });

  it("uma despesa por conta, pelo valor perdido; sem valor, nada", () => {
    expect(movimentosDePerda([
      { contaId: "a", dia: "2026-12-10", valor: 2200.5, centroCustoId: "obras" },
      { contaId: "b", dia: "2026-12-11", valor: 0, centroCustoId: null },
    ])).toEqual([{ tipo: "SAIDA", dia: "2026-12-10", valor: 2200.5, categoriaId: CATEGORIA_PERDAS_DRE, centroCustoId: "obras" }]);
  });

  it("na DRE: a receita fica, a perda sai na linha própria e o resultado mostra o que entrou", () => {
    const d = montarDre({
      ano: 2026, centro: null, categorias: [{ id: "g", nome: "Receitas", grupo: true, codigo: "3.01" }, { id: "rec", nome: "Serviços", grupoId: "g" }, ...categoriasDePerda()],
      movimentos: [{ tipo: "ENTRADA", dia: "2026-12-01", valor: 3200.5, categoriaId: "rec" }, ...movimentosDePerda([{ contaId: "a", dia: "2026-12-10", valor: 2200.5, centroCustoId: null }])],
    });
    const op = d.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === "OUTRAS_DESPESAS") as any;
    expect(op.secao.grupos.map((g: any) => [g.rotulo, g.valores[11]])).toEqual([["08.1 Perdas com contas a receber", -2200.5]]);
    expect((d.linhas.find((l: any) => l.resultado === "RESULTADO_OPERACIONAL") as any).valores[12]).toBe(3200.5);
    expect((d.linhas.find((l: any) => l.resultado === "RESULTADO_LIQUIDO") as any).valores[12]).toBe(1000);
  });

  it("a tela da recuperação diz que o resto continua como perda", () => {
    const f = readFileSync(path.resolve(__dirname, "../../components/financeiro/conta-receber-acoes.tsx"), "utf8");
    expect(f).toContain("Registra o recebimento; o que faltar continua como perda.");
    expect(f).toContain('dica="Menos que o perdido: o restante continua como perda."');
    expect(f).not.toContain("volta a ficar em aberto");
    // Lote 2: a perda saiu do Editar; o menu de ações da conta em perda tem o Reverter perda
    expect(f).toContain('id="reverter-perda"');
  });
});
