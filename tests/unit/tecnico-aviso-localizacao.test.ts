// @vitest-environment happy-dom
/**
 * G11 (teste de campo de 19/12, OS-4479): o aviso verde "Localização permitida."
 *  - só aparece quando a permissão MUDA pelo toque do técnico (estava por perguntar e ficou permitida);
 *  - com a permissão já dada, abrir o app (o passo, a tela) não avisa nada, e tocar de novo também não;
 *  - o toast fica abaixo da área segura do celular (relógio e bateria do iPhone); no computador, o mesmo top-5 de antes.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { avisoDaPermissao, type PrimeiroAcessoServidor } from "@/lib/tecnico/primeiro-acesso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<typeof import("@/components/ui/avisos")>()), toast: avisos.toast }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

describe("avisoDaPermissao (regra pura)", () => {
  it("avisa só quando mudou: estava por perguntar ou negada e o técnico permitiu", () => {
    expect(avisoDaPermissao("localizacao", { estado: "prompt", situacao: "falta" }, true)).toBe("Localização permitida.");
    expect(avisoDaPermissao("localizacao", { estado: "denied", situacao: "bloqueado" }, true)).toBe("Localização permitida.");
    expect(avisoDaPermissao("camera", { estado: "prompt", situacao: "falta" }, true)).toBe("Câmera permitida.");
  });
  it("já permitida antes do toque, já feita neste aparelho ou não permitiu: sem aviso", () => {
    expect(avisoDaPermissao("localizacao", { estado: "granted", situacao: "falta" }, true)).toBeNull();
    expect(avisoDaPermissao("localizacao", { estado: "prompt", situacao: "feito" }, true)).toBeNull();
    expect(avisoDaPermissao("localizacao", { estado: "prompt", situacao: "falta" }, false)).toBeNull();
  });
});

describe("o passo Localização no aparelho", () => {
  const SERVIDOR: PrimeiroAcessoServidor = { dados: true, lgpdVersao: null, pix: false, assinatura: true, trocarSenha: false, pixAplica: false, temColaborador: true };
  let estado: PermissionState = "prompt";
  let root: Root | undefined; let caixa: HTMLDivElement | undefined;
  const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  const $ = (s: string) => document.querySelector(s) as HTMLElement | null;

  beforeEach(() => {
    (globalThis as any).indexedDB = new IDBFactory();
    avisos.toast.mockClear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    // O GPS responde e, ao responder, a permissão fica dada (o que o navegador faz quando o técnico toca em Permitir)
    Object.defineProperty(window.navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: (ok: PositionCallback) => { estado = "granted"; ok({ coords: { latitude: -23.5, longitude: -46.6, accuracy: 10 } } as GeolocationPosition); } },
    });
    Object.defineProperty(window.navigator, "permissions", {
      configurable: true,
      value: { query: async ({ name }: { name: string }) => ({ state: name === "geolocation" ? estado : "denied" }) },
    });
    Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: undefined });
  });
  afterEach(() => {
    if (root) act(() => root!.unmount());
    root = undefined; caixa?.remove(); vi.unstubAllGlobals();
  });

  async function montar() {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { ProvedorPrimeiroAcesso, usePrimeiroAcesso } = await import("@/components/tecnico/primeiro-acesso");
    const { PassoPrimeiroAcesso } = await import("@/components/tecnico/primeiro-acesso-telas");
    function Passo() {
      const item = usePrimeiroAcesso()?.lista?.find((i) => i.item === "localizacao");
      return item ? createElement(PassoPrimeiroAcesso, { item: "localizacao", situacao: item.situacao }) : null;
    }
    const usuario = { id: "uG11", nome: "Carlos", email: "c@exemplo.test", empresaNome: "Clima Exemplo", podeGravar: true };
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement(ProvedorTecnico, { usuario, config: CONFIG_APP_PADRAO, children: createElement(ProvedorPrimeiroAcesso, { servidor: SERVIDOR, children: createElement(Passo) }) }));
    });
    for (let i = 0; i < 100 && !$("[data-passo-permissao]"); i++) await esperar(1);
    expect($("[data-passo-permissao]")).toBeTruthy();
  }

  it("com a permissão já dada: abrir não avisa (nem aparece o botão)", async () => {
    estado = "granted";
    await montar();
    await esperar(6);
    expect($("[data-situacao-permissao]")?.getAttribute("data-situacao-permissao")).toBe("feito");
    expect($("[data-permitir]")).toBeNull();
    expect(avisos.toast).not.toHaveBeenCalled();
  });

  it("quando muda (por perguntar → permitida, pelo toque): avisa uma vez", async () => {
    estado = "prompt";
    await montar();
    expect(avisos.toast).not.toHaveBeenCalled();
    await act(async () => { $("[data-permitir]")!.click(); });
    await esperar(8);
    expect(avisos.toast).toHaveBeenCalledTimes(1);
    expect(avisos.toast).toHaveBeenCalledWith("Localização permitida.");
    expect($("[data-situacao-permissao]")?.getAttribute("data-situacao-permissao")).toBe("feito");
  });

  it("o passo ainda pedia, mas o aparelho já tinha permitido (sem pergunta nova): sem aviso", async () => {
    estado = "prompt";
    await montar();
    estado = "granted"; // a permissão chegou por fora (configurações do celular) antes do toque
    await act(async () => { $("[data-permitir]")?.click(); });
    await esperar(8);
    expect(avisos.toast).not.toHaveBeenCalled();
  });
});

describe("o toast abaixo da área segura", () => {
  const src = readFileSync(join(process.cwd(), "components/ui/avisos.tsx"), "utf8");
  it("o host dos toasts usa a área segura do topo (--area-segura-topo = env(safe-area-inset-top))", async () => {
    const { TOPO_TOAST } = await vi.importActual<typeof import("@/components/ui/avisos")>("@/components/ui/avisos");
    expect(TOPO_TOAST).toBe("top-[max(1.25rem,calc(var(--area-segura-topo)+0.5rem))]");
    expect(src).toMatch(/fixed \$\{TOPO_TOAST\} right-5/);
    expect(src).not.toMatch(/fixed top-5 right-5/);
    expect(readFileSync(join(process.cwd(), "app/globals.css"), "utf8")).toMatch(/--area-segura-topo: env\(safe-area-inset-top, 0px\)/);
    expect(readFileSync(join(process.cwd(), "app/layout.tsx"), "utf8")).toMatch(/viewportFit: "cover"/);
  });
  it("renderizado: o contêiner dos toasts leva a classe da área segura", async () => {
    const { Avisos } = await vi.importActual<typeof import("@/components/ui/avisos")>("@/components/ui/avisos");
    const caixa = document.createElement("div"); document.body.appendChild(caixa);
    const root = createRoot(caixa);
    await act(async () => { root.render(createElement(Avisos)); });
    const host = document.querySelector("[data-toasts]")!;
    expect(host.className).toContain("top-[max(1.25rem,calc(var(--area-segura-topo)+0.5rem))]");
    expect(host.className).not.toMatch(/(^|\s)top-5(\s|$)/);
    act(() => root.unmount()); caixa.remove();
  });
});
