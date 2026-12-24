// @vitest-environment happy-dom
/**
 * As páginas que o cliente abre por link, para quem amplia a tela, usa o teclado ou o leitor de tela (varredura "quem entra
 * de fora", 24/12): zoom liberado, um título e um <main> por página, foto do QR alcançável e a lista de dados do relatório.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { resultadoNoIdioma } from "@/lib/relatorio-os/idioma";
import { viewport } from "@/app/(publico)/layout";
import { QrPublicoClient } from "@/components/public/qr-publico-client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const DADOS = {
  token: "tk", empresaNome: "Gelo Sul", logo: "data:image/png;base64,QQ==", boasVindas: "", cor: "#0F7490", equipamento: null, localizacao: null,
  historico: [], historicoOculto: false, proxima: null, botoes: { whatsapp: null, site: null, chamado: "form" as const, orcamento: null },
};
async function abrir(d: Partial<typeof DADOS> | { logo: null } = {}) {
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(h(QrPublicoClient, { dados: { ...DADOS, ...d } as any })); });
}
const digitar = (el: HTMLElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

it("o cliente pode ampliar a página com os dedos", () => {
  expect(viewport).toMatchObject({ maximumScale: 5, userScalable: true });
});

it("o texto mais claro da paleta usa o tom de apoio nas telas do cliente", () => {
  expect(readFileSync("app/globals.css", "utf8")).toContain('.tela-do-cliente .text-ink-subtle { color: theme("colors.ink.muted"); }');
});

describe("QR Code do equipamento", () => {
  it("com e sem logo, a empresa é o único título da página, e o logo não repete o nome", async () => {
    for (const logo of [DADOS.logo, null]) {
      await abrir({ logo } as any);
      expect([...document.querySelectorAll("h1")].map((x) => x.textContent)).toEqual(["Gelo Sul"]);
      if (logo) expect($("header img")?.getAttribute("alt")).toBe("");
      act(() => root!.unmount()); document.body.innerHTML = "";
    }
  });
  it("a foto do chamado é alcançada pelo teclado, e a confirmação recebe o foco", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ chamadoNumero: "CHM-1" }), { status: 201 })));
    await abrir();
    await act(async () => { $("[data-abrir-chamado]")!.click(); });
    const foto = $("input[type=file]")!;
    expect(foto.className).toBe("sr-only");
    expect(foto.getAttribute("aria-label")).toBe("Adicionar fotos");
    const [nome, email] = [...document.querySelectorAll<HTMLInputElement>("[data-form-qr] input")];
    await digitar(nome, "Ana Souza"); await digitar(email, "ana@cliente.exemplo"); await digitar($("textarea")!, "Pingando");
    await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect($("[data-protocolo]")?.textContent).toBe("CHM-1");
    expect(document.activeElement).toBe($("[data-confirmacao-qr]"));
  });
});

it("um equipamento e uma atividade: a frase do resumo concorda, também com nada concluído", () => {
  const r = { texto: "", relato: "", atendidos: 0, totalEquipamentos: 1, atividades: 1, concluidas: 0 };
  expect(resultadoNoIdioma(r, "es")).toBe("0 de 1 equipo atendido · 0 de 1 actividad concluida");
  expect(resultadoNoIdioma({ ...r, totalEquipamentos: 3, atividades: 2 }, "es")).toBe("0 de 3 equipos atendidos · 0 de 2 actividades concluidas");
});
