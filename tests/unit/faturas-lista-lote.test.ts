/**
 * VF-13 (varredura do financeiro): a lista de faturas ganha ordenar pelas colunas, seleção e exportar
 * (como Contas a receber). Nenhuma ação em lote edita a fatura; a única é Emitir NFS-e (lacunas do Conta Azul, 22/12).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ENTIDADE, ENTIDADES, podeExportar, podeVerLista, temAcaoMassa } from "@/lib/acoes-massa/acoes";
import { ORDEM_FATURAS, ORDEM_PADRAO_FATURAS } from "@/lib/listas/ordenacao";
import { lerOrdem, ordemPrisma } from "@/lib/listagem";
import type { Permissoes } from "@/lib/permissoes";

const perm = (p: Record<string, string[]>) =>
  Object.fromEntries(Object.entries(p).map(([m, as]) => [m, Object.fromEntries(as.map((a) => [a, true]))])) as unknown as Permissoes;

describe("faturas nas ações em lote", () => {
  it("é uma lista com seleção; a única ação em lote é Emitir NFS-e, que não edita a fatura (lacunas do Conta Azul, 22/12)", () => {
    expect(ENTIDADES).toContain("faturas");
    // "Gerar notas fiscais" do Conta Azul: a emissão de sempre, fatura a fatura (lib/nfse/emitir-lote-server). Valor,
    // itens e cliente da fatura não mudam no lote
    expect(Object.keys(ENTIDADE.faturas.acoes)).toEqual(["emitir-nfse"]);
  });

  it("ver a lista é a permissão da tela (Financeiro › Faturas), não Financeiro › Visualizar", () => {
    expect(podeVerLista(perm({ financeiro: ["medicoes"] }), "OPERADOR", "faturas")).toBe(true);
    expect(podeVerLista(perm({ financeiro: ["visualizar"] }), "OPERADOR", "faturas")).toBe(false);
  });

  it("exportar pede também Relatórios › Exportar; sem ela a lista fica sem checkbox", () => {
    expect(podeExportar(perm({ financeiro: ["medicoes"], relatorios: ["exportar"] }), "OPERADOR", "faturas")).toBe(true);
    expect(podeExportar(perm({ financeiro: ["medicoes"] }), "OPERADOR", "faturas")).toBe(false);
    expect(temAcaoMassa(perm({ financeiro: ["medicoes"] }), "OPERADOR", "faturas")).toBe(false);
    expect(temAcaoMassa(null, "ADMIN", "faturas")).toBe(true);
  });

  it("as outras listas seguem pedindo <módulo> › visualizar", () => {
    expect(podeVerLista(perm({ clientes: ["visualizar"] }), "OPERADOR", "clientes")).toBe(true);
    expect(podeVerLista(perm({ clientes: ["editar"] }), "OPERADOR", "clientes")).toBe(false);
  });
});

describe("ordenar a lista de faturas", () => {
  it("sem escolha: a mais nova primeiro, com o id de desempate", () => {
    expect(ordemPrisma(lerOrdem({}, ORDEM_FATURAS), ORDEM_FATURAS, ORDEM_PADRAO_FATURAS)).toEqual([{ criadoEm: "desc" }, { id: "asc" }]);
  });

  it("referência ordena por ano e depois mês; valor pelo líquido da lista", () => {
    expect(ordemPrisma(lerOrdem({ ordem: "referencia", dir: "desc" }, ORDEM_FATURAS), ORDEM_FATURAS, ORDEM_PADRAO_FATURAS)).toEqual([
      { ano: { sort: "desc", nulls: "last" } }, { mes: { sort: "desc", nulls: "last" } }, { id: "asc" },
    ]);
    expect(ordemPrisma(lerOrdem({ ordem: "valor" }, ORDEM_FATURAS), ORDEM_FATURAS, ORDEM_PADRAO_FATURAS)).toEqual([{ valorLiquido: "asc" }, { id: "asc" }]);
  });

  it("coluna fora da lista branca cai no padrão", () => {
    expect(lerOrdem({ ordem: "empresaId" }, ORDEM_FATURAS).campo).toBeNull();
  });

  it("a página usa a ordem da URL, a seleção e a barra de ações", () => {
    const src = readFileSync("app/(dashboard)/financeiro/faturas/page.tsx", "utf8");
    expect(src).toContain('SelecaoMassaProvider entidade="faturas"');
    expect(src).toContain("<BarraAcoesMassa />");
    for (const k of ["numero", "cliente", "tipo", "referencia", "status", "valor", "criado"]) expect(src).toContain(`ordenar: "${k}"`);
    expect(src).not.toContain('orderBy: [{ criadoEm: "desc" }, { id: "asc" }]');
  });
});
