// @vitest-environment happy-dom
/**
 * O dono confere a OS pelo celular: as fotos do técnico abrem de dentro do painel Conferir, em tela cheia, sem trocar de
 * aba nem rolar a página. Sem foto, não há botão; conferida, o painel só diz quem conferiu.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PainelConferir } from "@/components/os/conferir/painel-conferir";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams("") }));

let root: Root;
let caixa: HTMLDivElement;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const foto = (n: number) => ({ chave: `EXECUCAO:${n}`, origem: "EXECUCAO", id: `f${n}`, src: `/foto/${n}`, baixar: `/foto/${n}`, legenda: `Filtro ${n}`,
  equipamentoId: null, atividade: { id: "a1", titulo: "Preventiva", aberta: false }, item: null, momento: null, enviadoPor: "Rafael Souza", enviadoEm: "2026-12-09T14:00:00.000Z" });

async function montar(fotos: unknown[], situacao = "pendente") {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ conferencia: { situacao, item: { lancados: [], destaques: [], tecnicos: ["Rafael Souza"], conferidoPor: null } }, podeAprovar: true, proxima: null })));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PainelConferir, { os: { id: "os1", galeria: { equipamentos: [], documentos: [], fotos } },
    verValores: true, podeEditar: true, faturarJunto: true, onFechar: () => {}, onDecidir: () => {}, onMudou: () => {} } as any)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
}
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("Painel Conferir: as fotos da OS", () => {
  it("o botão diz quantas são e abre a primeira em tela cheia; fechar volta ao painel", async () => {
    await montar([foto(1), foto(2)]);
    const botao = $("[data-fotos-conferir]")!;
    expect(txt(botao)).toBe("Ver as fotos (2)");
    await act(async () => { botao.click(); });
    expect($<HTMLImageElement>('img[src="/foto/1"]')).toBeTruthy();
    expect(document.body.textContent).toContain("Atividade: Preventiva");
    expect(document.body.textContent).toContain("Rafael Souza");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" })); });
    expect($<HTMLImageElement>('img[src="/foto/2"]')).toBeTruthy();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(document.querySelector("img")).toBeNull();
    expect($("[data-aprovar-conferencia]")).toBeTruthy();
  });

  it("sem foto, ou com a OS já conferida, não há botão", async () => {
    await montar([]);
    expect($("[data-fotos-conferir]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar([foto(1)], "conferida");
    expect($("[data-fotos-conferir]")).toBeNull();
    expect(txt($("[data-conferir-fora]"))).toContain("Conferida");
  });
});
