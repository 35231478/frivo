// @vitest-environment happy-dom
/**
 * HOTFIX CÂMERA EM TELA CHEIA (iPhone, PWA, 06/12): a câmera do rodapé do equipamento (A1, antes e depois automático)
 * abria presa numa faixa preta no pé da tela, sob a barra de navegação, sem o disparo. Causa: o rodapé tem desfoque
 * (backdrop-blur), e o desfoque faz dele a caixa dos filhos "fixed" (e a pilha z-20 do rodapé fica sob a barra z-30).
 *  - a câmera do equipamento e a câmera rápida vão para o <body>, fora de qualquer rodapé, acima da barra;
 *  - enquanto abertas, a barra de navegação some (html[data-tela-cheia] + CSS) e o fundo não rola; ao fechar, tudo volta;
 *  - o contador "14 de 15" fica numa linha.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/qr/leitor", () => ({ abrirCamera: vi.fn(async () => { throw new Error("sem câmera"); }), pararCamera: vi.fn(), causaSemCamera: () => "sem câmera", lerQrDaFoto: vi.fn(), lerQrDoCanvas: vi.fn() }));
vi.mock("@/components/tecnico/contexto", async (orig) => ({
  ...(await orig<typeof import("@/components/tecnico/contexto")>()),
  useTecnico: () => ({ config: { marcaDagua: {} }, motor: null, usuario: { id: "u1", nome: "João" } }),
}));

const RAIZ = path.resolve(__dirname, "../..");
let caixa: HTMLDivElement;
let root: Root;
async function montar(el: ReactElement) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  caixa?.remove();
});

/** O rodapé do equipamento como ele é: fixo, z-20, com desfoque */
const rodape = (filho: ReactElement) => createElement("div", { className: "fixed inset-x-0 z-20 backdrop-blur", "data-rodape-teste": "" }, filho);

describe("câmera em tela cheia, fora do rodapé com desfoque", () => {
  it("a câmera do equipamento aberta pelo botão do rodapé vai para o <body>, acima da barra, e esconde a barra enquanto aberta", async () => {
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: vi.fn() }, configurable: true });
    const { BotaoCamera } = await import("@/components/tecnico/camera-sequencia");
    document.body.style.overflow = "auto";
    await montar(rodape(createElement(BotaoCamera, { rotulo: "Antes", titulo: "Sala de aula 03", passos: () => [{ chave: "antes", rotulo: "Foto antes do serviço", onFoto: () => {}, varias: true }] })));
    const botao = document.querySelector<HTMLButtonElement>("[data-rodape-teste] [data-botao-camera]")!;
    expect(botao).toBeTruthy();
    await act(async () => { botao.click(); });

    const camera = document.querySelector<HTMLElement>("[data-camera-sequencia]")!;
    expect(camera).toBeTruthy();
    expect(camera.parentElement).toBe(document.body);
    expect(camera.closest("[data-rodape-teste]")).toBeNull();
    expect(camera.className).toMatch(/\bfixed\b/);
    expect(camera.className).toMatch(/\binset-0\b/);
    expect(camera.className).toContain("z-[60]");
    expect(camera.className).toContain("h-[100dvh]");
    expect(camera.querySelector("[data-disparar]")).toBeTruthy();
    expect(document.documentElement.hasAttribute("data-tela-cheia")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");

    // Fechar no X: a barra volta e o fundo rola de novo como antes
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-fechar-camera]")!.click(); });
    expect(document.querySelector("[data-camera-sequencia]")).toBeNull();
    expect(document.documentElement.hasAttribute("data-tela-cheia")).toBe(false);
    expect(document.body.style.overflow).toBe("auto");
  });

  it("a câmera rápida da OS também vai para o <body> e esconde a barra; desmontar devolve tudo", async () => {
    const { CameraRapida } = await import("@/components/tecnico/camera-rapida");
    document.body.style.overflow = "";
    await montar(rodape(createElement(CameraRapida, { atividadeId: "a1", resolverQr: () => null, nomeDoEquipamento: () => "", onPronto: () => {} })));
    const camera = document.querySelector<HTMLElement>("[data-camera-rapida]")!;
    expect(camera).toBeTruthy();
    expect(camera.parentElement).toBe(document.body);
    expect(camera.className).toContain("z-[60]");
    expect(document.documentElement.hasAttribute("data-tela-cheia")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
    await act(async () => { root.unmount(); });
    expect(document.documentElement.hasAttribute("data-tela-cheia")).toBe(false);
    expect(document.body.style.overflow).toBe("");
  });

  it("o CSS tira a barra de navegação da frente quando a câmera está aberta, e a câmera fica acima dela (z 60 > 30)", () => {
    const css = fs.readFileSync(path.join(RAIZ, "app/globals.css"), "utf8");
    expect(css).toMatch(/html\[data-tela-cheia\] \.barra-app \{ display: none; \}/);
    const app = fs.readFileSync(path.join(RAIZ, "components/tecnico/app-tecnico.tsx"), "utf8");
    expect(app).toMatch(/<nav ref=\{barra\} className="fixed bottom-0 inset-x-0 z-30 barra-app"/);
  });

  it("o contador de equipamentos ('14 de 15') e o progresso não quebram linha", () => {
    const tela = fs.readFileSync(path.join(RAIZ, "components/tecnico/equipamento.tsx"), "utf8");
    expect(tela).toMatch(/className="[^"]*\bwhitespace-nowrap\b[^"]*" data-posicao-equipamento/);
    expect(tela).toMatch(/className="[^"]*\bwhitespace-nowrap\b[^"]*" data-progresso/);
    expect(tela).toMatch(/whitespace-nowrap">\{proxPosicao\} de \{total\}/);
  });
});
