/**
 * ORÇAMENTOS igual ao Field (op04): os chips de Filtrar por (Situações, Moeda, Cliente, Criado por), o where da lista
 * com eles e o alto da lista (Exportar Excel, Colunas, Atualizar, Novo orçamento).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { condicoesChips, escreverLista, lerLista, OPCOES_SITUACOES, pedeCancelados } from "@/lib/orcamentos/filtros-chips";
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

  it("sem Situações, o cancelado fica fora; com Situações, elas decidem", () => {
    expect(whereOrcamentos("e1", {}, hoje).status).toEqual({ not: "CANCELADO" });
    const w = whereOrcamentos("e1", { situacoes: "CANCELADO" }, hoje);
    expect(w.status).toBeUndefined();
    expect(w.AND).toContainEqual({ OR: [{ status: "CANCELADO" }] });
    expect(pedeCancelados("APROVADO,CANCELADO")).toBe(true);
  });

  it("o link antigo ?clienteId= (um cliente só) continua valendo", () => {
    expect(whereOrcamentos("e1", { clienteId: "c9" }, hoje).AND).toContainEqual({ clienteId: { in: ["c9"] } });
  });
});

describe("alto da lista", () => {
  it("tem Exportar Excel, Colunas, Atualizar e Novo orçamento, nessa ordem", () => {
    const f = ler("components/orcamento/topo-lista-orcamentos.tsx");
    const ordem = ["data-exportar-orcamentos", "colunas-orcamentos", "data-atualizar-orcamentos", "data-novo-orcamento"].map((t) => f.indexOf(t));
    expect(ordem.every((i) => i > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(f).toContain("/api/orcamentos/exportar");
  });

  it("a lista põe o Colunas da tabela no alto e mostra os seis chips, na ordem do Field", () => {
    const p = ler("app/(dashboard)/orcamentos/page.tsx");
    expect(p).toContain('slotColunas="colunas-orcamentos"');
    const ordem = ["situacoes", "moeda", "clienteId", "marcadorId", "contratanteId", "criadoPorId"].map((param) => p.indexOf(`param: "${param}"`));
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
