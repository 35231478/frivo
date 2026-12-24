// @vitest-environment happy-dom
/**
 * 23/12, PRIMEIRO DIA do técnico: entrou com sinal, fez o checklist do veículo na garagem sem sinal e a tela do guia do
 * primeiro acesso ainda não estava no celular (o app instalado guarda perto de 800 arquivos; até terminar, nenhum
 * vale). Aparecia "Não foi possível carregar", o dia de trabalho sumia e não voltava nem com o sinal.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import { REGRAS_PRIMEIRO_ACESSO_PADRAO, type PrimeiroAcessoServidor } from "@/lib/tecnico/primeiro-acesso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const rede = vi.hoisted(() => ({ guia: false, pedidos: 0 }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
// A tela do guia "não está no celular" enquanto rede.guia for false
vi.mock("@/components/tecnico/primeiro-acesso-telas", () => ({
  get GuiaPrimeiroAcesso() { rede.pedidos++; if (!rede.guia) throw new Error("ChunkLoadError"); return () => createElement("div", { "data-guia-teste": "" }); },
}));

const SERVIDOR: PrimeiroAcessoServidor = { dados: false, lgpdVersao: null, pix: false, assinatura: true, trocarSenha: false, pixAplica: false, temColaborador: true };
let root: Root | undefined; let caixa: HTMLDivElement;
beforeAll(async () => { await import("@/components/tecnico/app-tecnico"); }, 120_000);
beforeEach(() => {
  (globalThis as any).indexedDB = new IDBFactory();
  rede.guia = false; rede.pedidos = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url === "/api/tecnico/meu-dia" ? { tecnico: { id: "t1", nome: "Carlos" }, dia: "2027-01-04", atividades: [], anteriores: [] } : {}), { status: url === "/api/tecnico/meu-dia" ? 200 : 404, headers: { "content-type": "application/json" } })));
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const esperar = async (n = 1) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function ate(cond: () => boolean, msg: string) { for (let i = 0; i < 200; i++) { if (cond()) return; await esperar(); } throw new Error(`não aconteceu: ${msg}`); }
const $ = (s: string) => document.querySelector(s);
const montar = async (filho: any) => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); await act(async () => { root!.render(filho); }); };

describe("o guia do primeiro acesso não prende o dia", () => {
  it("sem a tela do guia, o Meu dia abre; quando o sinal volta, o guia abre sozinho", async () => {
    const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
    await montar(createElement(AppTecnico, {
      usuario: { id: "uT", nome: "Carlos", email: "c@ficticio.test", empresaNome: "Clima", podeGravar: true } as any,
      config: { ...CONFIG_APP_PADRAO, primeiroAcesso: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO, ativo: true } } as ConfigApp,
      perfilInicial: { nome: "Carlos", email: "c@ficticio.test", avatar: null, empresaNome: "Clima", perfilNome: null, cargo: null } as any, primeiroAcesso: SERVIDOR,
    }));
    await ate(() => rede.pedidos > 0, "o app tentou baixar o guia");
    await ate(() => !!$("[data-barra-app]") && !!$("main")!.textContent!.includes("Hoje"), "o Meu dia, com a barra de baixo");
    expect(document.body.textContent).not.toMatch(/Não foi possível carregar/);
    rede.guia = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await ate(() => !!$("[data-guia-teste]"), "o guia, com o sinal de volta");
  });
});

describe("as telas baixadas só quando abrem", () => {
  it("sem sinal, a tela diz o que falta (sem trocar a página pelo erro) e abre sozinha com o sinal", async () => {
    const { telaSobDemanda, MSG_TELA_SEM_SINAL } = await import("@/components/tecnico/sob-demanda");
    let sinal = false;
    const { Tela, adiantar } = telaSobDemanda<{ n: number }>(async () => { if (!sinal) throw new Error("ChunkLoadError"); return ({ n }) => createElement("p", { "data-tela": n }, "a OS"); });
    expect(await adiantar()).toBe(false);
    await montar(createElement(Tela, { n: 7 }));
    await ate(() => !!$("[data-tela-sem-sinal]"), "o aviso");
    expect($("[data-tela-sem-sinal]")!.textContent).toBe(MSG_TELA_SEM_SINAL);
    sinal = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await ate(() => $("[data-tela]")?.getAttribute("data-tela") === "7", "a tela aberta");
  });

  it("adianta as telas só enquanto o app instalado não está no controle; uma por vez, de novo quando o sinal volta", async () => {
    const { useAdiantarTelas } = await import("@/components/tecnico/sob-demanda");
    const ordem: string[] = [];
    const telas = ["os", "guia"].map((n) => ({ adiantar: async () => { ordem.push(n); return true; } }));
    const Sonda = () => { useAdiantarTelas(telas, true); return null; };
    const sw = (controller: unknown) => Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { controller } });
    try {
      sw({}); await montar(createElement(Sonda)); await esperar(3);
      expect(ordem).toEqual([]);
      act(() => root!.unmount()); caixa.remove();
      sw(null); await montar(createElement(Sonda)); await esperar(3);
      expect(ordem).toEqual(["os", "guia"]);
      await act(async () => { window.dispatchEvent(new Event("online")); }); await esperar(3);
      expect(ordem).toEqual(["os", "guia", "os", "guia"]);
    } finally { delete (navigator as any).serviceWorker; }
  });
});
