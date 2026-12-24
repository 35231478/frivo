// @vitest-environment happy-dom
/**
 * 17/12, item 6 — a tela do relatório de retenções num DOM de verdade, no formato do "Relatório de impostos" do Conta
 * Azul: cartões compactos, uma linha por nota (nota fiscal, venda, valor bruto, desconto, impostos, total e líquido),
 * os filtros (ano, mês, situação da nota fiscal, cliente) só valem no "Filtrar relatório" e o Exportar leva os mesmos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { calcularRetencoes } from "@/lib/financeiro/retencoes";
import { montarRelatorioRetencoes, type ItemRetencao } from "@/lib/financeiro/relatorio-retencoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/retencoes", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => { nav.push.mockClear(); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const mudar = async (el: Element | null, valor: string) => {
  await act(async () => {
    const s = el as HTMLSelectElement;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, valor);
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

const item = (id: string, dia: string, cliente: string, base: number, r: Parameters<typeof calcularRetencoes>[1]): ItemRetencao => {
  const d = calcularRetencoes(base, r);
  return { contaId: `cr-${id}`, medicaoId: id, numero: `MED-${id}`, dia, clienteId: cliente, cliente: `Cliente ${cliente}`, categoriaId: null, centroCustoId: null, base, linhas: d.linhas, total: d.total };
};
const R = montarRelatorioRetencoes(2026, null, [
  item("m1", "2026-03-10", "A", 1000, { ir: 1.5, pis: 0.65, cofins: 3, csll: 1 }),
  item("m2", "2026-03-20", "B", 3000, { iss: 5 }),
]);

async function montar(relatorio = R) {
  const { RetencoesView } = await import("@/components/financeiro/retencoes-view");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(RetencoesView, { relatorio, anos: [2025, 2026] })); });
}

describe("Relatório de retenções (tela)", () => {
  it("cartões compactos e uma linha por nota, com as colunas do Conta Azul (cada fatura abre a fatura)", async () => {
    await montar(montarRelatorioRetencoes(2026, null, [
      { ...item("m1", "2026-03-10", "A", 1000, { ir: 1.5, pis: 0.65, cofins: 3, csll: 1 }), bruto: 1100, desconto: 100, notas: [{ numero: "28732", status: "CONCLUIDO" }] },
      item("m2", "2026-03-20", "B", 3000, { iss: 5 }),
    ]));
    const card = (id: string) => txt($(`[data-card="${id}"] [data-card-valor]`));
    expect(["bruto", "desconto", "retido", "liquido"].map(card)).toEqual(["R$ 4.100,00", "R$ 100,00", "R$ 211,50", "R$ 3.788,50"]);
    expect(txt($('[data-card="bruto"] [data-card-qtd]'))).toBe("2 notas em 2026");
    expect($$("[data-tabela-impostos] thead th").map(txt)).toEqual([
      "Data", "Nota fiscal", "Venda", "Cliente", "Valor bruto", "Desconto", "COFINS", "CSLL", "INSS", "IRRF", "ISS retido", "PIS", "Total de impostos", "Valor líquido",
    ]);
    const linha = (id: string) => $$(`[data-linha-fatura="${id}"] td`).map(txt);
    expect(linha("m1")).toEqual(["10/03/2026", "NFS-e 28732", "Fatura m1", "Cliente A", "1.100,00", "100,00", "30,00", "10,00", "0,00", "15,00", "0,00", "6,50", "61,50", "938,50"]);
    expect(linha("m2").slice(1, 2)).toEqual(["Sem nota"]);
    expect($$("[data-linha-total] td").map(txt)).toEqual(["Total", "4.100,00", "100,00", "30,00", "10,00", "0,00", "15,00", "150,00", "6,50", "211,50", "3.788,50"]);
    const links = $$("[data-abrir-fatura]") as HTMLAnchorElement[];
    expect(links.map((a) => [txt(a), a.getAttribute("href")])).toEqual([["Fatura m1", "/financeiro/faturas/m1"], ["Fatura m2", "/financeiro/faturas/m2"]]);
    await clicar($("[data-exportar-relatorio]"));
    expect($<HTMLAnchorElement>("[data-exportar='xlsx']")!.getAttribute("href")).toBe("/api/financeiro/relatorios/retencoes?ano=2026&formato=xlsx");
    // sem as tabelas por mês e por cliente na tela (continuam no Excel)
    expect($('[data-secao-retencoes="mes"]')).toBeNull();
    expect($('[data-secao-retencoes="cliente"]')).toBeNull();
    expect(txt($("[data-sem-icms]"))).toContain("Sem ICMS e IPI");
  });

  it("receita avulsa (Nova receita): marcada como avulsa e abre a conta a receber, não uma fatura", async () => {
    await montar(montarRelatorioRetencoes(2026, null, [
      item("m1", "2026-03-10", "A", 1000, { ir: 1.5 }),
      { ...item("x", "2026-04-02", "C", 2000, { iss: 5 }), contaId: "crAv", medicaoId: null, numero: "CR-0042" },
    ]));
    expect(txt($('[data-card="bruto"] [data-card-qtd]'))).toBe("2 notas em 2026");
    expect(($$("[data-abrir-fatura]") as HTMLAnchorElement[]).map((a) => a.getAttribute("href"))).toEqual(["/financeiro/faturas/m1"]);
    const conta = $<HTMLAnchorElement>('[data-linha-fatura="crAv"] [data-abrir-conta]')!;
    expect([txt(conta), conta.getAttribute("href")]).toEqual(["CR-0042", "/financeiro/contas-receber?q=CR-0042&periodo=todos"]);
    expect(txt($('[data-linha-fatura="crAv"] [data-origem-avulsa]'))).toBe("Receita avulsa");
    expect(txt($('[data-linha-fatura="crAv"] [data-nota-fiscal]'))).toBe("Sem nota");
  });

  it("ano, mês, situação da nota e cliente só valem no Filtrar relatório; o Exportar leva os filtros aplicados", async () => {
    await montar();
    expect($$("[data-filtro-situacao] option").map(txt)).toEqual(["Todas", "Em transmissão", "Emitidas", "Com falha", "Canceladas", "Sem nota"]);
    expect($$("[data-filtro-cliente] option").map(txt)).toEqual(["Todos", "Cliente A", "Cliente B"]);
    await mudar($("[data-filtro-mes]"), "3");
    await mudar($("[data-filtro-ano]"), "2025");
    await mudar($("[data-filtro-situacao]"), "sem");
    await mudar($("[data-filtro-cliente]"), "B");
    expect(nav.push).not.toHaveBeenCalled();
    await clicar($("[data-filtrar-relatorio]"));
    expect(nav.push).toHaveBeenCalledWith("/financeiro/relatorios/retencoes?ano=2025&mes=3&situacao=sem&cliente=B");
    act(() => root.unmount()); caixa.remove();
    await montar(montarRelatorioRetencoes(2026, null, [
      item("m1", "2026-03-10", "A", 1000, { ir: 1.5 }), item("m2", "2026-03-20", "B", 3000, { iss: 5 }),
    ], { situacao: "sem", cliente: "B" }));
    expect($$("[data-linha-fatura]").map((l) => l.getAttribute("data-linha-fatura"))).toEqual(["m2"]);
    expect($$("[data-filtro-cliente] option").map(txt)).toEqual(["Todos", "Cliente A", "Cliente B"]); // as opções não somem com o filtro
    await clicar($("[data-exportar-relatorio]"));
    expect($<HTMLAnchorElement>("[data-exportar='xlsx']")!.getAttribute("href")).toBe("/api/financeiro/relatorios/retencoes?ano=2026&situacao=sem&cliente=B&formato=xlsx");
  });

  it("sem retenção no período: a mensagem no lugar da lista", async () => {
    await montar(montarRelatorioRetencoes(2026, 4, []));
    expect(txt($("[data-sem-retencoes]"))).toContain("Nenhuma nota com retenção em Abril de 2026");
    expect($("[data-tabela-impostos]")).toBeNull();
  });
});
