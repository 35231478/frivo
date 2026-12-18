// @vitest-environment happy-dom
/**
 * 17/12, item 6 — a tela do relatório de retenções num DOM de verdade: cartões, as três tabelas com os totais, cada
 * fatura abre a fatura, o ano e o mês só valem no "Filtrar relatório" e o Excel baixa pela rota com os mesmos filtros.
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
  it("cartões, por mês com o total, por cliente e as faturas (cada uma abre a fatura)", async () => {
    await montar();
    expect(txt($("[data-card-total]"))).toContain("211,50");
    expect(txt($("[data-card-faturas]"))).toBe("2");
    expect($$("[data-linha-mes]")).toHaveLength(12);
    expect(txt($('[data-linha-mes="3"] [data-imposto="iss"]'))).toBe("150,00");
    expect(txt($('[data-secao-retencoes="mes"] [data-linha-total] [data-total-retido]'))).toBe("211,50");
    expect($$("[data-linha-cliente]").map((l) => txt(l.querySelector("a")))).toEqual(["Cliente B", "Cliente A"]);
    // O total por cliente tem as mesmas colunas das linhas (a contagem antes dos valores)
    const totalCliente = $('[data-secao-retencoes="cliente"] [data-linha-total]')!;
    expect(totalCliente.querySelectorAll("td")).toHaveLength($('[data-secao-retencoes="cliente"] thead tr')!.querySelectorAll("th").length);
    expect(txt(totalCliente.querySelector("[data-total-lancamentos]"))).toBe("2");
    expect(txt(totalCliente.querySelector("[data-total-retido]"))).toBe("211,50");
    const links = $$("[data-abrir-fatura]") as HTMLAnchorElement[];
    expect(links.map((a) => [txt(a), a.getAttribute("href")])).toEqual([["Fatura m1", "/financeiro/faturas/m1"], ["Fatura m2", "/financeiro/faturas/m2"]]);
    expect($<HTMLAnchorElement>("[data-exportar-retencoes]")!.getAttribute("href")).toBe("/api/financeiro/relatorios/retencoes?ano=2026");
  });

  it("receita avulsa (Nova receita): marcada como avulsa e abre a conta a receber, não uma fatura", async () => {
    await montar(montarRelatorioRetencoes(2026, null, [
      item("m1", "2026-03-10", "A", 1000, { ir: 1.5 }),
      { ...item("x", "2026-04-02", "C", 2000, { iss: 5 }), contaId: "crAv", medicaoId: null, numero: "CR-0042" },
    ]));
    expect(txt($("[data-card-faturas]"))).toBe("2");
    expect(($$("[data-abrir-fatura]") as HTMLAnchorElement[]).map((a) => a.getAttribute("href"))).toEqual(["/financeiro/faturas/m1"]);
    const conta = $<HTMLAnchorElement>('[data-linha-fatura="crAv"] [data-abrir-conta]')!;
    expect([txt(conta), conta.getAttribute("href")]).toEqual(["CR-0042", "/financeiro/contas-receber?q=CR-0042&periodo=todos"]);
    expect(txt($('[data-linha-fatura="crAv"] [data-origem-avulsa]'))).toBe("Receita avulsa");
  });

  it("ano e mês só valem no Filtrar relatório", async () => {
    await montar();
    await mudar($("[data-filtro-mes]"), "3");
    await mudar($("[data-filtro-ano]"), "2025");
    expect(nav.push).not.toHaveBeenCalled();
    await clicar($("[data-filtrar-relatorio]"));
    expect(nav.push).toHaveBeenCalledWith("/financeiro/relatorios/retencoes?ano=2025&mes=3");
  });

  it("sem retenção no período: a mensagem no lugar das tabelas de cliente e de faturas", async () => {
    await montar(montarRelatorioRetencoes(2026, 4, []));
    expect(txt($("[data-sem-retencoes]"))).toContain("Nenhum lançamento com retenção em Abril de 2026");
    expect($$("[data-linha-mes]")).toHaveLength(1);
  });
});
