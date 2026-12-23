/**
 * ORÇAMENTOS igual ao Field (op04): os filtros de várias escolhas (Situações, Moeda, Cliente, Criado por…), o where da
 * lista com eles e o alto da lista no cabeçalho padrão (busca, Filtros, Mais ações › Exportar, Novo orçamento).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { condicoesChips, escreverLista, lerLista, OPCOES_SITUACOES, pedeCancelados, valorDaEtiqueta } from "@/lib/orcamentos/filtros-chips";
import { whereOrcamentos } from "@/lib/listas/filtros";

const raiz = path.resolve(__dirname, "../..");
const ler = (f: string) => fs.readFileSync(path.join(raiz, f), "utf8");
const hoje = new Date(Date.UTC(2026, 11, 11));

describe("chips da lista de orçamentos", () => {
  it("lê e escreve a lista da URL sem vazios nem repetidos", () => {
    expect(lerLista("A,,B,A")).toEqual(["A", "B"]);
    expect(lerLista(undefined)).toEqual([]);
    expect(escreverLista([])).toBeNull();
    expect(escreverLista(["X", "Y", "X"])).toBe("X,Y");
  });

  it("Situações: OU entre as etapas escolhidas; etapa desconhecida é ignorada", () => {
    const c = condicoesChips({ situacoes: "APROVADO,RECUSADO,INVENTADA" }, hoje);
    expect(c).toEqual([{ OR: [{ status: "APROVADO" }, { status: "REPROVADO" }] }]);
    expect(OPCOES_SITUACOES.map((o) => o.label)).toContain("Vencido");
  });

  it("Moeda: real não filtra nada; outra moeda não acha nada", () => {
    expect(condicoesChips({ moeda: "BRL" }, hoje)).toEqual([]);
    expect(condicoesChips({ moeda: "USD" }, hoje)).toEqual([{ id: { in: [] } }]);
  });

  it("Cliente e Criado por aceitam mais de um", () => {
    expect(condicoesChips({ clienteId: "c1,c2", criadoPorId: "u1" }, hoje)).toEqual([
      { clienteId: { in: ["c1", "c2"] } }, { criadoPorId: { in: ["u1"] } },
    ]);
  });

  it("Marcadores (as Etiquetas do Field) e Contratante aceitam mais de um", () => {
    expect(condicoesChips({ marcadorId: "m1,m2", contratanteId: "c3" }, hoje)).toEqual([
      { marcadores: { some: { marcadorId: { in: ["m1", "m2"] } } } }, { contratanteId: { in: ["c3"] } },
    ]);
  });

  it("Etiquetas do cliente: qualquer uma das escolhidas, também a que tem vírgula ou porcentagem no nome", () => {
    const nomes = ["Condomínio, síndico", "100%", "50%2C", "VIP"];
    expect(condicoesChips({ etiquetaCliente: escreverLista(nomes.map(valorDaEtiqueta)) ?? undefined }, hoje)).toEqual([{ cliente: { etiquetas: { hasSome: nomes } } }]);
    expect(whereOrcamentos("e1", { etiquetaCliente: "VIP" }, hoje).AND).toContainEqual({ cliente: { etiquetas: { hasSome: ["VIP"] } } });
  });

  it("sem Situações, o cancelado fica fora; com Situações, elas decidem", () => {
    expect(whereOrcamentos("e1", {}, hoje).status).toEqual({ not: "CANCELADO" });
    const w = whereOrcamentos("e1", { situacoes: "CANCELADO" }, hoje);
    expect(w.status).toBeUndefined();
    expect(w.AND).toContainEqual({ OR: [{ status: "CANCELADO" }] });
    expect(pedeCancelados("APROVADO,CANCELADO")).toBe(true);
  });

  it("Tipo de negociação: Vendas ou Orçamentos; valor desconhecido não filtra", () => {
    expect(whereOrcamentos("e1", { negociacao: "VENDA" }, hoje).AND).toContainEqual({ dataVenda: { not: null } });
    expect(whereOrcamentos("e1", { negociacao: "ORCAMENTO" }, hoje).AND).toContainEqual({ dataVenda: null });
    expect(whereOrcamentos("e1", { negociacao: "X" }, hoje).AND).toBeUndefined();
    expect(whereOrcamentos("e1", { item: "PRODUTO" }, hoje).AND).toContainEqual({ produtos: { some: {} } });
    expect(whereOrcamentos("e1", { item: "SERVICO" }, hoje).AND).toContainEqual({ servicos: { some: {} } });
  });

  it("o link antigo ?clienteId= (um cliente só) continua valendo", () => {
    expect(whereOrcamentos("e1", { clienteId: "c9" }, hoje).AND).toContainEqual({ clienteId: { in: ["c9"] } });
  });
});

describe("alto da lista", () => {
  it("cabeçalho padrão: busca, Filtros, Mais ações (Exportar para o Excel) e Novo orçamento; sem Atualizar", () => {
    const f = ler("components/orcamento/topo-lista-orcamentos.tsx");
    for (const t of ["<CabecalhoLista", "<BuscaUrl", "<BotaoFiltros", "<MaisAcoes", "data-exportar-orcamentos", "data-novo-orcamento", "<FiltrosAplicados"]) expect(f).toContain(t);
    expect(f).not.toContain("data-atualizar-orcamentos"); // a lista se atualiza sozinha
    expect(f).toContain("/api/orcamentos/exportar");
  });

  it("período e contadores na faixa de cima, a barra da seleção na tabela; os sete filtros do Field no painel, na mesma ordem", () => {
    const p = ler("app/(dashboard)/orcamentos/page.tsx");
    expect(p).toContain("<BarraDaLista esquerda={faixa} />");
    expect(p).toContain("barra={barraSelecao}");
    expect(p).not.toContain("slotColunas");
    const ordem = ["situacoes", "moeda", "clienteId", "etiquetaCliente", "marcadorId", "contratanteId", "criadoPorId"].map((param) => p.indexOf(`param: "${param}"`));
    expect(ordem.every((i) => i > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
  });

  it("a planilha usa o mesmo where da lista, com o escopo do vendedor", () => {
    const r = ler("app/api/orcamentos/exportar/route.ts");
    expect(r).toContain("whereListaOrcamentos");
    expect(r).toContain("filtroOrcamentos(u)");
    expect(r).toContain('exigirPermissao("orcamentos", "visualizar")');
  });
});
