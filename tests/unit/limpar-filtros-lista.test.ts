/**
 * @vitest-environment happy-dom
 * Lista vazia (31ª volta): "Limpar filtros" tira só o que é filtro naquela tela.
 *  - em Faturas, Orçamentos, Compras e extratos, `tipo` é filtro (noutras é aba): conta e sai;
 *  - no relatório pronto, o `modelo` e o desenho dele ficam: sem isso, a página virava "não encontrada".
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Periodicidade, Segmento, StatusOsPrazo, TipoEquipamento } from "@prisma/client";
import { lerFiltros } from "@/lib/equipamento-listagem";
import { eFiltro, temFiltro } from "@/lib/listagem/tem-filtro";
import { anoDoEndereco, daLista, inteiroEntre, mesDoEndereco } from "@/lib/listagem/valor-do-endereco";
import { whereClientes, whereContratos } from "@/lib/listas/filtros";
import { LABELS_PERIODICIDADE, LABELS_SEGMENTO, LABELS_STATUS_OS_PRAZO, LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";

const nav = vi.hoisted(() => ({ caminho: "/financeiro/faturas", busca: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => nav.caminho, useSearchParams: () => new URLSearchParams(nav.busca),
}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("o que é filtro", () => {
  it("`tipo` só conta onde a tela diz que ele é filtro", () => {
    expect(temFiltro({ tipo: "SERVICO" })).toBe(false);
    expect(temFiltro({ tipo: "SERVICO" }, ["tipo"])).toBe(true);
    expect(temFiltro({ tipo: " " }, ["tipo"])).toBe(false);
    expect(temFiltro({ periodo: "todos", pagina: "2", ordem: "nome" }, ["tipo"])).toBe(false);
  });
  it("o relatório aberto e o desenho dele não são filtro; o cliente e a busca são", () => {
    for (const p of ["modelo", "personalizado", "lista", "form", "colunas", "linhas", "grafico", "totais", "base", "regime", "ordenar"]) expect(eFiltro(p), p).toBe(false);
    for (const p of ["clienteId", "busca", "q", "status", "centroCustoId"]) expect(eFiltro(p), p).toBe(true);
  });
  it("as telas em que `tipo` (ou a data) é filtro dizem isso", () => {
    const ler = (a: string) => readFileSync(path.resolve(__dirname, "../..", a), "utf8");
    for (const a of ["app/(dashboard)/financeiro/faturas/page.tsx", "app/(dashboard)/orcamentos/page.tsx", "components/compras/lista-compras.tsx"]) {
      expect(ler(a), a).toMatch(/temFiltro\([\s\S]{1,60}\["tipo"\]\)/);
      expect(ler(a), a).toContain('filtros={["tipo"]}');
    }
    for (const a of ["app/(dashboard)/estoque/[produtoId]/page.tsx", "components/financeiro/extrato-view.tsx"]) expect(ler(a), a).toContain('filtros={["tipo"]}');
    expect(ler("app/(dashboard)/estoque/notas/page.tsx")).toContain('filtros={["data"]}');
  });
});

describe("Limpar filtros", () => {
  let raiz: Root, caixa: HTMLDivElement;
  const montar = async (caminho: string, busca: string, filtros?: string[]) => {
    nav.caminho = caminho; nav.busca = busca;
    const { LimparDoEndereco } = await import("@/components/ui/sem-dado-cliente");
    await act(async () => raiz.render(createElement(LimparDoEndereco, { rotulo: "Limpar filtros", filtros })));
    return caixa.querySelector<HTMLButtonElement>("[data-limpar-sem-resultado]");
  };
  beforeEach(() => { nav.replace.mockClear(); caixa = document.createElement("div"); document.body.append(caixa); raiz = createRoot(caixa); });
  afterEach(async () => { await act(async () => raiz.unmount()); caixa.remove(); });

  it("Faturas filtradas só pelo tipo: o botão aparece e tira o tipo, sem mexer no período", async () => {
    const b = await montar("/financeiro/faturas", "periodo=todos&tipo=CONTRATO&pagina=3", ["tipo"]);
    await act(async () => b!.click());
    expect(nav.replace).toHaveBeenCalledWith("/financeiro/faturas?periodo=todos", { scroll: false });
  });
  it("relatório pronto: tira o cliente e continua no mesmo relatório, com as colunas escolhidas", async () => {
    const b = await montar("/financeiro/relatorios/consulta", "modelo=vendas-mes&colunas=a,b&clienteId=c1&de=2026-01-01");
    await act(async () => b!.click());
    expect(nav.replace).toHaveBeenCalledWith("/financeiro/relatorios/consulta?modelo=vendas-mes&colunas=a%2Cb&de=2026-01-01", { scroll: false });
  });
  it("sem filtro nenhum, só o relatório e o período: não há o que limpar", async () => {
    expect(await montar("/financeiro/relatorios/consulta", "modelo=vendas-mes&de=2026-01-01&base=emissao")).toBeNull();
  });
});

describe("valor que não existe no endereço é ignorado", () => {
  it("situação, segmento e frequência fora da lista não chegam ao banco; mês e ano fora da faixa viram os de hoje", () => {
    expect([daLista("SAUDE", LABELS_SEGMENTO), daLista("ZZZ", LABELS_SEGMENTO), daLista("toString", LABELS_SEGMENTO), daLista("", LABELS_SEGMENTO), daLista(undefined, LABELS_SEGMENTO)])
      .toEqual(["SAUDE", null, null, null, null]);
    expect([mesDoEndereco("3", 12), mesDoEndereco("-5", 12), mesDoEndereco("13", 12), mesDoEndereco("abc", 12), mesDoEndereco(undefined, 12)]).toEqual([3, 12, 12, 12, 12]);
    expect([anoDoEndereco("2027", 2026), anoDoEndereco("-5", 2026), anoDoEndereco("99999", 2026)]).toEqual([2027, 2026, 2026]);
    expect(inteiroEntre("31", 1, 31)).toBe(31);
    const onde = (segmento: string, frequencia: string) => JSON.stringify([whereClientes("e1", { segmento }), whereContratos("e1", { frequencia })]);
    expect(onde("ZZZ", "ZZZ")).not.toContain("ZZZ");
    expect(onde("SAUDE", "MENSAL")).toMatch(/"segmento":"SAUDE"[\s\S]*"periodicidade":"MENSAL"/);
    expect(lerFiltros({ tipos: "ZZZ,CHILLER" }).tipos).toEqual(["CHILLER"]);
  });
  it("todo valor do banco tem nome na lista (senão o filtro certo seria ignorado)", () => {
    for (const [e, r] of [[Segmento, LABELS_SEGMENTO], [Periodicidade, LABELS_PERIODICIDADE], [TipoEquipamento, LABELS_TIPO_EQUIPAMENTO], [StatusOsPrazo, LABELS_STATUS_OS_PRAZO]] as const)
      expect(Object.keys(e).filter((v) => !(v in r))).toEqual([]);
  });
});
