// @vitest-environment happy-dom
/**
 * Teste de campo 05/12 (defeito do R1 no iPhone em 4G fraco): o "Baixar PDF" e o "Imprimir" do relatório nunca deixam
 * tela branca. O toque mostra "Preparando o PDF..." (na primeira geração, avisa que leva alguns segundos), espera o
 * PDF ficar pronto e só então abre: no celular na mesma aba (o leitor do aparelho), no computador numa aba nova que
 * já abre com o aviso. Falhou: avisa e deixa tentar de novo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  AcoesRelatorioAtividade, TEXTO_FALHOU, TEXTO_PREPARANDO, TEXTO_PRIMEIRA_VEZ, urlEtapaPdf, urlImprimirPdf,
} from "@/components/relatorio/acoes-relatorio-atividade";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const PDF = "/relatorio/atividade/a1/pdf?t=TOKEN";
let raiz: Root, el: HTMLElement;
let assign: ReturnType<typeof vi.fn>;
const q = (s: string) => el.querySelector(s) as HTMLElement | null;

/** fetch das etapas: `estado` responde na hora; `preparar` só quando o teste soltar */
function etapas(guardado: boolean, falhar = false) {
  let soltar!: () => void;
  const preparar = new Promise<void>((r) => { soltar = r; });
  const chamadas: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    chamadas.push(url);
    if (falhar) return new Response("{}", { status: 500 });
    if (url.endsWith("etapa=estado")) return Response.json({ guardado });
    await preparar;
    return Response.json({ pronto: true });
  }));
  return { soltar: () => act(async () => { soltar(); await new Promise((r) => setTimeout(r, 0)); }), chamadas };
}
const toque = (sim: boolean) => vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: sim })));
const clicar = (s: string) => act(async () => { q(s)!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => {
  el = document.createElement("div"); document.body.appendChild(el); raiz = createRoot(el);
  assign = vi.fn();
  vi.spyOn(window.location, "assign").mockImplementation(assign as any);
  act(() => raiz.render(createElement(AcoesRelatorioAtividade, { pdf: PDF })));
});
afterEach(() => { act(() => raiz.unmount()); el.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Baixar PDF e Imprimir sem tela branca", () => {
  it("os endereços das etapas e do imprimir", () => {
    expect(urlEtapaPdf(PDF, "estado")).toBe(`${PDF}&etapa=estado`);
    expect(urlEtapaPdf("/x/pdf", "preparar")).toBe("/x/pdf?etapa=preparar");
    expect(urlImprimirPdf(PDF)).toBe(`${PDF}&imprimir=1`);
    // sem script, os links abrem o PDF direto
    expect(q("[data-baixar-pdf]")!.getAttribute("href")).toBe(PDF);
    expect(q("[data-imprimir-relatorio]")!.getAttribute("href")).toBe(`${PDF}&imprimir=1`);
  });

  it("Baixar: 'Preparando o PDF...' e o aviso da primeira vez; pronto, baixa na mesma aba", async () => {
    toque(false);
    const e = etapas(false);
    await clicar("[data-baixar-pdf]");
    expect(q("[data-baixar-pdf]")!.textContent).toBe(TEXTO_PREPARANDO);
    expect(q("[data-baixar-pdf]")!.getAttribute("aria-disabled")).toBe("true");
    expect(q("[data-aviso-pdf]")!.textContent).toBe(TEXTO_PRIMEIRA_VEZ);
    expect(assign).not.toHaveBeenCalled();
    await e.soltar();
    expect(e.chamadas).toEqual([`${PDF}&etapa=estado`, `${PDF}&etapa=preparar`]);
    expect(assign).toHaveBeenCalledWith(PDF);
    expect(q("[data-baixar-pdf]")!.textContent).toBe("Baixar PDF");
    expect(q("[data-aviso-pdf]")).toBeNull();
  });

  it("já guardado: sem o aviso da primeira vez", async () => {
    toque(false);
    const e = etapas(true);
    await clicar("[data-baixar-pdf]");
    expect(q("[data-aviso-pdf]")).toBeNull();
    await e.soltar();
    expect(assign).toHaveBeenCalledWith(PDF);
  });

  it("Imprimir no CELULAR: abre o PDF na mesma aba, no leitor do aparelho (nenhuma aba em branco)", async () => {
    toque(true);
    const abrir = vi.spyOn(window, "open");
    const e = etapas(false);
    await clicar("[data-imprimir-relatorio]");
    expect(q("[data-imprimir-relatorio]")!.textContent).toBe(TEXTO_PREPARANDO);
    await e.soltar();
    expect(abrir).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith(`${PDF}&imprimir=1`);
  });

  it("Imprimir no COMPUTADOR: a aba nova abre já com o aviso e recebe o PDF quando fica pronto", async () => {
    toque(false);
    const aba = { document: { title: "", body: { innerHTML: "" } }, location: { href: "" }, close: vi.fn() };
    const abrir = vi.spyOn(window, "open").mockReturnValue(aba as unknown as Window);
    const e = etapas(false);
    await clicar("[data-imprimir-relatorio]");
    expect(abrir).toHaveBeenCalledWith("", "_blank");
    expect(aba.document.body.innerHTML).toContain(TEXTO_PREPARANDO);
    expect(aba.location.href).toBe("");
    await e.soltar();
    expect(aba.location.href).toBe(`${PDF}&imprimir=1`);
    expect(assign).not.toHaveBeenCalled();
  });

  it("falhou: avisa, fecha a aba do aviso e deixa tentar de novo", async () => {
    toque(false);
    const aba = { document: { title: "", body: { innerHTML: "" } }, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(aba as unknown as Window);
    etapas(false, true);
    await clicar("[data-imprimir-relatorio]");
    expect(q("[data-aviso-pdf]")!.textContent).toBe(TEXTO_FALHOU);
    expect(aba.close).toHaveBeenCalled();
    expect(q("[data-imprimir-relatorio]")!.textContent).toBe("Imprimir");
    expect(q("[data-imprimir-relatorio]")!.getAttribute("aria-disabled")).toBeNull();
  });
});
