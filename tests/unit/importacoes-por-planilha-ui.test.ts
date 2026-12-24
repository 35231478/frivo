// @vitest-environment happy-dom
/** Importações › Por planilha: o botão ao lado de Enviar documentos, a gaveta com as planilhas liberadas e a planilha solta na fila. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { TelaFila } from "@/lib/importacoes/servidor";
import { ehPlanilha } from "@/lib/importacoes/fila";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }), usePathname: () => "/financeiro/importacoes", useSearchParams: () => new URLSearchParams(),
}));
const h = vi.hoisted(() => ({ toast: vi.fn(), libera: new Set<string>() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: h.toast }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ admin: false, pode: (m: string, a: string) => h.libera.has(`${m}.${a}`), podeVer: () => true, somenteLeitura: false }) }));

const tela: TelaFila = { aba: "pendentes", contagem: { pendentes: 0, lancados: 0, descartados: 0 }, itens: [], selecionado: null, lancamentos: [], filtro: null };
let caixa: HTMLDivElement, root: Root, envios: string[][];
beforeEach(() => {
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa); envios = []; h.toast.mockClear();
  h.libera = new Set(["clientes.criar", "produtos.criar"]);
  globalThis.fetch = vi.fn(async (_: string, o?: RequestInit) => { envios.push((o!.body as FormData).getAll("arquivo").map((a) => (a as File).name)); return Response.json({ recebidos: [], recusados: [] }); }) as any;
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });
const $ = (s: string) => document.querySelector<HTMLElement>(s);
async function montar(props = {}) {
  const { FilaImportacoes } = await import("@/components/financeiro/importacoes/fila-importacoes");
  await act(async () => { root.render(createElement(FilaImportacoes, { tela, podeLancar: true, abertoNoCelular: false, podePlanilha: true, ...props })); });
}
async function soltar(nomes: string[]) {
  const e = new Event("drop", { bubbles: true, cancelable: true });
  Object.assign(e, { dataTransfer: { files: nomes.map((n) => new File(["x"], n)) } });
  await act(async () => { $("[data-soltar-arquivos]")!.dispatchEvent(e); await new Promise((r) => setTimeout(r, 0)); });
}

describe("Importações: Por planilha", () => {
  it("abre as planilhas que a pessoa pode importar", async () => {
    await montar();
    expect($("[data-importar-dados]")).toBeNull();
    await act(async () => $("[data-por-planilha]")!.click());
    expect($("[data-planilha='clientes']")).not.toBeNull();
    expect($("[data-planilha='colaboradores']")).toBeNull();
  });
  it("sem nenhuma planilha liberada, ou para quem só vê, o botão não aparece", async () => {
    await montar({ podePlanilha: false });
    expect($("[data-por-planilha]")).toBeNull();
    h.libera = new Set();
    await montar();
    const { planilhasDaCentral } = await import("@/lib/importacao/central");
    expect(!!$("[data-por-planilha]")).toBe(planilhasDaCentral(() => false, () => true).length > 0);
  });
  it("planilha solta na fila abre o Por planilha; o PDF do mesmo lote segue para a fila", async () => {
    await montar();
    await soltar(["clientes.XLSX", "nota.pdf"]);
    expect(envios).toEqual([["nota.pdf"]]);
    expect(h.toast).toHaveBeenCalledWith("Planilha não entra como documento. Escolha o cadastro dela.");
    expect($("[data-importar-dados]")).not.toBeNull();
  });
  it("planilha pelo nome do arquivo", () => {
    expect(["a.xlsx", "a.xls", "a.CSV", "a.ods"].every(ehPlanilha)).toBe(true);
    expect(["a.pdf", "a.xml", "xlsx", "a.xlsx.pdf"].some(ehPlanilha)).toBe(false);
  });
});
