/**
 * Plano de categorias (Contas a receber, PR 2) — regras puras (lib/financeiro/plano-categorias.ts):
 * o plano padrão, a árvore da tela, a aba A classificar, o seletor de cada lado, a trava da conta, a sugestão
 * pelo uso e a sugestão das categorias padrão.
 */
import { describe, expect, it } from "vitest";
import {
  aClassificar, arvoreDoTipo, categoriaSugerida, contagemSituacao, chaveCategoria, CODIGO_GRUPO_VALIDO, compararCodigo, grupoPadraoDoNome, MSG_CATEGORIA_EH_GRUPO,
  motivoCategoriaDaConta, msgCategoriaOutroTipo, OPERACOES_PADRAO, opcoesDeCategoria, operacaoPadrao, PLANO_PADRAO, rotuloGrupo, sugestaoDeUso,
  type CategoriaPlano, type UsoCategoria,
} from "@/lib/financeiro/plano-categorias";

const g = (id: string, tipo: string, codigo: string, nome: string, extra: Partial<CategoriaPlano> = {}): CategoriaPlano => ({ id, nome, tipo, grupo: true, codigo, ativo: true, ...extra });
const c = (id: string, nome: string, tipo: string | null, grupoId: string | null = null, extra: Partial<CategoriaPlano> = {}): CategoriaPlano => ({ id, nome, tipo, grupo: false, grupoId, ativo: true, ...extra });

const ITENS: CategoriaPlano[] = [
  g("g302", "RECEITA", "3.02", "Receitas Financeiras"),
  g("g301", "RECEITA", "3.01", "Receitas de Vendas e de Serviços"),
  g("g310", "RECEITA", "3.10", "Grupo dez"),
  g("g407", "DESPESA", "4.07", "Despesas com Imóvel"),
  c("servicos", "Receitas de Serviços", "RECEITA", "g301"),
  c("produtos", "Receita de Produtos", "RECEITA", "g301"),
  c("rend", "Rendimentos de Aplicações", "RECEITA", "g302"),
  c("velha", "Venda antiga", "RECEITA", "g301", { ativo: false }),
  c("solta", "Receita solta", "RECEITA"),
  c("aluguel", "Aluguel", "DESPESA", "g407"),
  c("contratos", "Contratos de manutenção", null),
  c("ferramentas", "Ferramentas", null),
];

describe("plano padrão", () => {
  it("grupos numerados de receita (3.xx) e de despesa (4.xx e 5.xx), sem repetir número nem nome no mesmo lado", () => {
    const codigos = PLANO_PADRAO.map((p) => p.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    expect(PLANO_PADRAO.filter((p) => p.tipo === "RECEITA").map((p) => p.codigo)).toEqual(["3.01", "3.02", "3.03"]);
    expect(PLANO_PADRAO.filter((p) => p.tipo === "DESPESA").every((p) => /^[45]\./.test(p.codigo))).toBe(true);
    expect(codigos.every((x) => CODIGO_GRUPO_VALIDO.test(x))).toBe(true);
    for (const tipo of ["RECEITA", "DESPESA"] as const) {
      const nomes = PLANO_PADRAO.filter((p) => p.tipo === tipo).flatMap((p) => p.categorias.map(chaveCategoria));
      expect(new Set(nomes).size).toBe(nomes.length);
    }
    // Na ordem dos números
    expect([...codigos].sort(compararCodigo)).toEqual(codigos);
  });

  it("não traz o que é só de uma empresa (grupos sem número) e corrige o erro de digitação de lá", () => {
    const tudo = PLANO_PADRAO.flatMap((p) => [p.nome, ...p.categorias]).map(chaveCategoria);
    expect(tudo.some((n) => n.includes("ajuste de saldo inicial"))).toBe(false);
    expect(tudo).not.toContain("compra");
    expect(tudo).toContain(chaveCategoria("Aplicações em Investimentos para Rendimentos"));
    expect(tudo.some((n) => n.includes("investimos"))).toBe(false);
  });

  it("toda operação padrão com sugestão aponta para uma categoria do plano do MESMO lado", () => {
    for (const o of OPERACOES_PADRAO) {
      if (!o.sugestao) continue;
      expect(grupoPadraoDoNome(o.sugestao, o.tipo), o.id).not.toBeNull();
    }
    expect(OPERACOES_PADRAO.filter((o) => o.secao === "FRIVO").map((o) => o.id)).toEqual(["CONTRATO", "MEDICAO", "ORCAMENTO", "VENDA_PRODUTO", "OBRA"]);
    // componente-comum do pagar, item 5: as origens automáticas da despesa também têm categoria padrão
    expect(OPERACOES_PADRAO.filter((o) => o.secao === "FRIVO_DESPESA").map((o) => [o.id, o.tipo])).toEqual([
      ["NOTA_COMPRA", "DESPESA"], ["DESPESA_CAMPO", "DESPESA"], ["VEICULO", "DESPESA"], ["COMISSAO", "DESPESA"],
    ]);
    expect(OPERACOES_PADRAO.filter((o) => o.secao === "FINANCEIRA")).toHaveLength(13);
    expect(new Set(OPERACOES_PADRAO.map((o) => o.id)).size).toBe(OPERACOES_PADRAO.length);
    expect(operacaoPadrao("JUROS_RECEBIDOS")?.tipo).toBe("RECEITA");
    expect(operacaoPadrao("NAO_EXISTE")).toBeNull();
  });
});

describe("compararCodigo", () => {
  it("compara número a número: 3.02 < 3.10 < 4.01; sem código no fim", () => {
    expect(["4.01", "3.10", "3.02", "3.1"].sort(compararCodigo)).toEqual(["3.1", "3.02", "3.10", "4.01"]); // "3.1" = 3.01
    expect([null, "3.01"].sort(compararCodigo)).toEqual(["3.01", null]);
  });
});

describe("árvore da tela", () => {
  it("grupos do tipo em ordem de número, categorias por nome, inativas fora, a sem grupo à parte", () => {
    const a = arvoreDoTipo(ITENS, "RECEITA");
    expect(a.grupos.map((x) => x.grupo.codigo)).toEqual(["3.01", "3.02", "3.10"]);
    expect(a.grupos[0].categorias.map((x) => x.nome)).toEqual(["Receita de Produtos", "Receitas de Serviços"]);
    expect(a.grupos[2].categorias).toEqual([]);
    expect(a.semGrupo.map((x) => x.id)).toEqual(["solta"]);
    expect(arvoreDoTipo(ITENS, "RECEITA", { inativas: true }).grupos[0].categorias.map((x) => x.id)).toContain("velha");
    // Categoria sem tipo nunca aparece nas abas Receita/Despesa
    expect(JSON.stringify(arvoreDoTipo(ITENS, "DESPESA"))).not.toContain("contratos");
  });

  it("pesquisa sem acento: mostra o grupo com só as que batem, ou o grupo inteiro quando o grupo bate", () => {
    const a = arvoreDoTipo(ITENS, "RECEITA", { busca: "servicos" });
    expect(a.grupos.map((x) => [x.grupo.codigo, x.categorias.map((y) => y.id)])).toEqual([["3.01", ["produtos", "servicos"]]]);
    const b = arvoreDoTipo(ITENS, "RECEITA", { busca: "rendimentos" });
    expect(b.grupos.map((x) => [x.grupo.codigo, x.categorias.map((y) => y.id)])).toEqual([["3.02", ["rend"]]]);
    expect(arvoreDoTipo(ITENS, "RECEITA", { busca: "3.02" }).grupos.map((x) => x.grupo.id)).toEqual(["g302"]);
    expect(arvoreDoTipo(ITENS, "RECEITA", { busca: "nada disso" })).toEqual({ grupos: [], semGrupo: [] });
  });

  it("situação: ativas (padrão), inativas (o grupo aparece só com as inativas) e todas; o número não conta grupo", () => {
    const ids = (a: ReturnType<typeof arvoreDoTipo>) => [...a.grupos.flatMap((x) => x.categorias.map((y) => y.id)), ...a.semGrupo.map((y) => y.id)];
    expect(ids(arvoreDoTipo(ITENS, "RECEITA", { situacao: "ativas" }))).toEqual(ids(arvoreDoTipo(ITENS, "RECEITA")));
    const inativas = arvoreDoTipo(ITENS, "RECEITA", { situacao: "inativas" });
    expect(inativas.grupos.map((x) => [x.grupo.codigo, x.categorias.map((y) => y.id)])).toEqual([["3.01", ["velha"]]]);
    expect(inativas.semGrupo).toEqual([]);
    expect(ids(arvoreDoTipo(ITENS, "RECEITA", { situacao: "todas" }))).toEqual(ids(arvoreDoTipo(ITENS, "RECEITA", { inativas: true })));
    expect(ids(arvoreDoTipo(ITENS, "RECEITA", { situacao: "todas" }))).toContain("velha");
    expect(arvoreDoTipo(ITENS, "RECEITA", { situacao: "inativas", busca: "produtos" })).toEqual({ grupos: [], semGrupo: [] });
    const n = contagemSituacao(ITENS, "RECEITA");
    expect(n.todas).toBe(n.ativas + n.inativas);
    expect(n.inativas).toBe(1);
    expect(n.ativas).toBe(ITENS.filter((x) => x.tipo === "RECEITA" && !x.grupo && x.ativo !== false).length);
  });

  it("situação inativas: o grupo inativo aparece mesmo vazio; a categoria ativa dele não", () => {
    const itens = [g("gi", "DESPESA", "4.09", "Antigo", { ativo: false }), c("x", "Ativa no grupo inativo", "DESPESA", "gi")];
    expect(arvoreDoTipo(itens, "DESPESA", { situacao: "inativas" }).grupos.map((x) => [x.grupo.id, x.categorias.length])).toEqual([["gi", 0]]);
    // Em ativas, como antes: o grupo inativo some e a categoria ativa vai para "Sem grupo"
    expect(arvoreDoTipo(itens, "DESPESA").semGrupo.map((x) => x.id)).toEqual(["x"]);
  });

  it("A classificar: só categorias sem tipo (nunca grupo), por nome", () => {
    expect(aClassificar(ITENS).map((x) => x.id)).toEqual(["contratos", "ferramentas"]);
    expect(aClassificar(ITENS, { busca: "ferr" }).map((x) => x.id)).toEqual(["ferramentas"]);
  });

  it("rótulo do grupo com o número", () => {
    expect(rotuloGrupo({ codigo: "3.01", nome: "Receitas" })).toBe("3.01 Receitas");
    expect(rotuloGrupo({ codigo: null, nome: "Receitas" })).toBe("Receitas");
  });
});

describe("seletor de categoria de uma conta", () => {
  it("receita: só categorias de receita (nunca grupo), por grupo; sem grupo depois; A classificar no fim", () => {
    const o = opcoesDeCategoria(ITENS, "RECEITA");
    expect(o.map((x) => [x.secao, x.item.id])).toEqual([
      ["3.01 Receitas de Vendas e de Serviços", "produtos"],
      ["3.01 Receitas de Vendas e de Serviços", "servicos"],
      ["3.02 Receitas Financeiras", "rend"],
      ["Sem grupo", "solta"],
      ["A classificar", "contratos"],
      ["A classificar", "ferramentas"],
    ]);
  });

  it("despesa: as de despesa e as A classificar; nada de receita", () => {
    expect(opcoesDeCategoria(ITENS, "DESPESA").map((x) => x.item.id)).toEqual(["aluguel", "contratos", "ferramentas"]);
  });

  it("o valor que a conta já tem continua aparecendo: inativo no lugar dele, do outro lado no fim", () => {
    expect(opcoesDeCategoria(ITENS, "RECEITA", "velha").map((x) => x.item.id)).toContain("velha");
    const outro = opcoesDeCategoria(ITENS, "RECEITA", "aluguel");
    expect(outro.at(-1)).toMatchObject({ secao: "Categorias de despesa", item: { id: "aluguel" } });
    expect(opcoesDeCategoria(ITENS, "RECEITA", "g301").map((x) => x.item.id)).not.toContain("g301");
  });
});

describe("trava da conta", () => {
  it("grupo nunca; a do outro lado só se a conta já a tinha; sem tipo vale dos dois lados", () => {
    expect(motivoCategoriaDaConta({ id: "g301", tipo: "RECEITA", grupo: true }, "RECEITA")).toBe(MSG_CATEGORIA_EH_GRUPO);
    expect(motivoCategoriaDaConta({ id: "aluguel", tipo: "DESPESA", grupo: false }, "RECEITA")).toBe(msgCategoriaOutroTipo("RECEITA"));
    expect(msgCategoriaOutroTipo("RECEITA")).toBe("Esta categoria é de despesa. Escolha uma categoria de receita.");
    expect(motivoCategoriaDaConta({ id: "aluguel", tipo: "DESPESA", grupo: false }, "RECEITA", ["aluguel"])).toBeNull();
    expect(motivoCategoriaDaConta({ id: "contratos", tipo: null, grupo: false }, "DESPESA")).toBeNull();
    expect(motivoCategoriaDaConta({ id: "servicos", tipo: "RECEITA", grupo: false }, "RECEITA")).toBeNull();
  });
});

describe("sugestão pelo uso (script e aba A classificar)", () => {
  const u = (p: Partial<UsoCategoria>): UsoCategoria => ({ contasReceber: 0, contasPagar: 0, recorrenciasPagar: 0, notasCompra: 0, fornecedores: 0, despesasCampo: 0, contratos: 0, recorrenciasReceber: 0, padroes: 0, automacoes: 0, orcamentos: 0, compras: 0, ...p });
  it("só receita → Receita; qualquer uso de despesa → Despesa; os dois → AMBOS; nada → null", () => {
    expect(sugestaoDeUso(u({ contasReceber: 31 }))).toBe("RECEITA");
    expect(sugestaoDeUso(u({ notasCompra: 1 }))).toBe("DESPESA");
    expect(sugestaoDeUso(u({ fornecedores: 2 }))).toBe("DESPESA");
    expect(sugestaoDeUso(u({ despesasCampo: 1 }))).toBe("DESPESA");
    expect(sugestaoDeUso(u({ contasReceber: 1, contasPagar: 1 }))).toBe("AMBOS");
    expect(sugestaoDeUso(u({ orcamentos: 1 }))).toBe("RECEITA");
    expect(sugestaoDeUso(u({ compras: 1 }))).toBe("DESPESA");
    expect(sugestaoDeUso(u({}))).toBeNull();
  });

  it("o grupo do plano padrão de um nome (sem acento e sem caixa), respeitando o lado", () => {
    expect(grupoPadraoDoNome("aluguel")?.codigo).toBe("4.07");
    expect(grupoPadraoDoNome("Empréstimos de Bancos", "RECEITA")?.codigo).toBe("3.03");
    expect(grupoPadraoDoNome("Empréstimos de Bancos", "DESPESA")?.codigo).toBe("5.02");
    expect(grupoPadraoDoNome("Contratos de manutenção")).toBeNull();
  });
});

describe("sugestão das categorias padrão", () => {
  it("a ativa do mesmo lado com o nome sugerido; nada quando falta, é grupo, é do outro lado ou está inativa", () => {
    const itens = [c("jr", "Juros recebidos", "RECEITA"), c("jp", "Juros pagos", "RECEITA"), c("tx", "Tarifas / Taxas", "DESPESA", null, { ativo: false })];
    expect(categoriaSugerida(operacaoPadrao("JUROS_RECEBIDOS")!, itens)?.id).toBe("jr");
    expect(categoriaSugerida(operacaoPadrao("JUROS_PAGOS")!, itens)).toBeNull();
    expect(categoriaSugerida(operacaoPadrao("TARIFAS")!, itens)).toBeNull();
    expect(categoriaSugerida(operacaoPadrao("CONTRATO")!, itens)).toBeNull();
  });
});
