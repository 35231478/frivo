// @vitest-environment happy-dom
/**
 * Importar clientes pela nota fiscal de venda, na tela (como o "Importar ▾ Por nota fiscal de venda" do Conta Azul):
 *  - pela nota: sem o modelo da planilha, só XML, vários de uma vez; cada arquivo vai como `arquivo` e as notas que
 *    ficaram de fora aparecem com o motivo;
 *  - pela planilha (o de sempre): modelo e só planilha, um arquivo;
 *  - a lista de clientes tem as duas entradas no Mais opções.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: () => true, role: "ADMIN" }) }));

let raiz: Root | null = null;
let caixa: HTMLDivElement;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); });
afterEach(() => { act(() => raiz?.unmount()); raiz = null; caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;

async function montar(pelaNota: boolean) {
  const { AssistenteImportacao } = await import("@/components/importacao/importar-planilha");
  raiz = createRoot(caixa);
  await act(async () => { raiz!.render(createElement(AssistenteImportacao, { entidade: "clientes", pelaNota })); });
  await esperar();
}

describe("importar clientes pela nota fiscal de venda", () => {
  it("pela nota: sem modelo, só XML e vários; envia cada arquivo e mostra o que ficou de fora", async () => {
    const corpos: FormData[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      corpos.push(init.body as FormData);
      return new Response(JSON.stringify({ erro: "Nenhuma nota serviu.", xmlRecusados: [{ arquivo: "compra.xml", motivo: "Nota de compra: o emitente é outro." }] }), { status: 400 });
    }));
    await montar(true);
    expect($("[data-passo-xml]")!.textContent).toContain("Separe os XML das notas fiscais de venda");
    expect($('[data-acao="baixar-modelo-xlsx"]')).toBeNull();
    const input = $<HTMLInputElement>('input[data-campo="arquivo"]')!;
    expect(input.accept).toBe(".xml,text/xml,application/xml");
    expect(input.multiple).toBe(true);
    const arquivos = [new File(["<a/>"], "venda-1.xml", { type: "text/xml" }), new File(["<b/>"], "compra.xml", { type: "text/xml" })];
    Object.defineProperty(input, "files", { value: arquivos, configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    expect(corpos).toHaveLength(1);
    expect(corpos[0].getAll("arquivo").map((f) => (f as File).name)).toEqual(["venda-1.xml", "compra.xml"]);
    expect($("[data-xml-recusados]")!.textContent).toContain("compra.xml: Nota de compra");
    expect($("[data-arquivos]")!.textContent).toBe("2 XML de NF-e");
  });

  it("pela planilha (o de sempre): modelo, só planilha e um arquivo", async () => {
    await montar(false);
    expect($("[data-passo-xml]")).toBeNull();
    expect($('[data-acao="baixar-modelo-xlsx"]')).toBeTruthy();
    const input = $<HTMLInputElement>('input[data-campo="arquivo"]')!;
    expect(input.accept.split(",")).not.toContain(".xml");
    expect(input.multiple).toBe(false);
  });

  it("a lista de clientes tem as duas entradas: Importar planilha e Importar por nota fiscal de venda", () => {
    const topo = readFileSync("components/clientes/topo-lista-clientes.tsx", "utf8");
    expect(topo).toContain('rotulo: "Importar planilha"');
    expect(topo).toContain('rotulo: "Importar por nota fiscal de venda"');
    expect(topo).toMatch(/<GavetaImportacao entidade="clientes" pelaNota /);
  });
});
