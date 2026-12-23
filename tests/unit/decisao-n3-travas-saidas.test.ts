// @vitest-environment happy-dom
/**
 * N3 (decisão do Edione, app do técnico): as travas (localização obrigatória e checklist do veículo) oferecem
 * "Sincronização" e "Sair", com o app de verdade (AppTecnico, o banco do aparelho via fake-indexeddb, o motor real):
 *  - Sincronização abre Perfil › Sincronização POR CIMA da trava (o botão da trava e o indicador do topo); o voltar
 *    devolve à trava — antes, o indicador mudava a vista mas a trava continuava na frente;
 *  - Sair é o MESMO do Perfil: sem sinal, avisa e não sai; com gravações no aparelho, pergunta antes; sem nada, sai.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import type { ResumoPorteiro } from "@/lib/checklist-diario/regras";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MSG_SAIR_SEM_SINAL } from "@/components/tecnico/sair";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const signOut = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("next-auth/react", () => ({ signOut, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
vi.mock("@/components/perfil/perfil-client", () => ({ PerfilClient: () => null }));

const MEIO_DIA = Date.parse("2027-01-04T15:00:00.000Z"); // segunda, 12:00 em Brasília
const HOJE = "2027-01-04";
const RESUMO: ResumoPorteiro = {
  dias: [1, 2, 3, 4, 5], diaServidor: HOJE, veiculo: { id: "v1", placa: "ABC1D23", modelo: "Strada" }, registro: null,
  modelo: { id: "tpl", nome: "Diário", itens: [{ id: "i-pneu", categoria: "Pneus", descricao: "Calibragem", tipo: "OK_NOK", opcoes: ["OK", "NOK"], obrigatorio: true, ordem: 0 }] },
} as ResumoPorteiro;

let online = true;
/** A fila do app nunca termina de subir (a gravação fica "no aparelho" enquanto o teste olha) */
let segurarSync = false;
const fetchFalso = vi.fn(async (url: string) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/sync" && segurarSync) return new Promise<Response>(() => {});
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Carlos" }, dia: HOJE, atividades: [], anteriores: [] });
  return json({}, 404);
});

let root: Root | undefined; let caixa: HTMLDivElement;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/app-tecnico"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; segurarSync = false; fetchFalso.mockClear(); signOut.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  // Sem GPS no aparelho: com "Exigir localização", a trava fica ("sem-suporte")
  Object.defineProperty(window.navigator, "geolocation", { configurable: true, value: undefined });
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined; caixa?.remove(); document.body.innerHTML = "";
  vi.unstubAllGlobals(); vi.useRealTimers();
});

const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function ate(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 200; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => { el!.click(); }); await esperar(3); };
const toasts = () => [...document.querySelectorAll("[data-toast] [data-toast-texto]")].map((t) => texto(t));

async function abrirApp({ porteiro = null, config = {} }: { porteiro?: ResumoPorteiro | null; config?: Partial<ConfigApp> } = {}) {
  const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const usuario = { id: "uT", nome: "Carlos", email: "c@x.com", empresaNome: "Clima", podeGravar: true };
  await act(async () => {
    root!.render(createElement("div", null, createElement(Avisos), createElement(AppTecnico, { usuario, config: { ...CONFIG_APP_PADRAO, ...config }, perfilInicial: {} as any, porteiro })));
  });
  await ate(() => !!$("[data-porteiro]") || !!$("[data-bloqueio-localizacao]"), "a trava abrir");
}
const saidas = () => [...document.querySelectorAll("[data-saidas-trava] button")].map((b) => texto(b));

describe("N3 — trava do checklist do veículo: Sincronização e Sair", () => {
  it("a trava oferece as duas saídas; Sincronização abre a tela por cima da trava e o voltar devolve à trava", async () => {
    await abrirApp({ porteiro: RESUMO });
    expect(saidas()).toEqual(["Sincronização", "Sair"]);
    expect(document.querySelectorAll("[data-nav]")).toHaveLength(0); // a navegação continua fora (só a trava)
    await clicar($("[data-trava-sincronizacao]"));
    await ate(() => !!$("[data-painel-sync]"), "a Sincronização");
    expect($("[data-porteiro]")).toBeNull();
    expect(new URLSearchParams(window.location.search).get("sec")).toBe("sincronizacao");
    await clicar($("[data-voltar-subtela]"));
    await ate(() => !!$("[data-porteiro]"), "de volta à trava");
    expect($("[data-painel-sync]")).toBeNull();
  });

  it("Sair sem sinal: o mesmo aviso do Perfil, e não sai", async () => {
    online = false;
    await abrirApp({ porteiro: RESUMO });
    await clicar($("[data-trava-sair]"));
    expect(toasts().join(" ")).toContain(MSG_SAIR_SEM_SINAL);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("Sair com sinal e nada no aparelho: sai (o signOut de sempre)", async () => {
    await abrirApp({ porteiro: RESUMO });
    await clicar($("[data-trava-sair]"));
    expect($("[data-confirmacao]")).toBeNull();
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/login" });
  });
});

describe("N3 — trava da localização obrigatória: Sincronização e Sair", () => {
  // P-01: o "exigir" só trava no "Acompanhar no mapa" (rastrear ligado; a página já desligou sem o Mapa)
  it("a trava oferece as duas saídas; o indicador do topo (e o botão) abrem a Sincronização por cima da trava", async () => {
    await abrirApp({ config: { exigirLocalizacao: true, rastrearLocalizacao: true } });
    expect($("[data-bloqueio-localizacao]")!.getAttribute("data-estado")).toBe("sem-suporte");
    expect(saidas()).toEqual(["Sincronização", "Sair"]);
    // o indicador do topo: antes, a vista mudava mas a trava continuava na frente
    await clicar($("[data-topo-app] [data-sync]"));
    await ate(() => !!$("[data-painel-sync]"), "a Sincronização pelo indicador");
    expect($("[data-bloqueio-localizacao]")).toBeNull();
    await clicar($("[data-voltar-subtela]"));
    await ate(() => !!$("[data-bloqueio-localizacao]"), "de volta à trava");
    await clicar($("[data-trava-sincronizacao]"));
    await ate(() => !!$("[data-painel-sync]"), "a Sincronização pelo botão da trava");
  });

  it("Sair com gravação no aparelho: pergunta antes (Ficar não sai; 'Sair mesmo assim' sai)", async () => {
    segurarSync = true;
    const banco = await BancoTecnico.abrir("uT");
    await banco.enfileirar({ id: "op1", tipo: "comentario", atividadeId: "sem-os", em: new Date(MEIO_DIA).toISOString(), dados: { clientId: "m1", texto: "Chego em 10 minutos" }, criadoEm: new Date(MEIO_DIA).toISOString(), estado: "pendente", tentativas: 0 } as any);
    banco.fechar();
    await abrirApp({ config: { exigirLocalizacao: true, rastrearLocalizacao: true } });
    await clicar($("[data-trava-sair]"));
    await ate(() => !!$("[data-confirmacao]"), "a pergunta");
    expect(texto($("[data-confirmacao]"))).toContain("Sair com gravações no aparelho?");
    expect(texto($("[data-confirmacao]"))).toContain("Há 1 gravação no aparelho");
    await clicar($("[data-confirmar-nao]"));
    expect(signOut).not.toHaveBeenCalled();
    await clicar($("[data-trava-sair]"));
    await ate(() => !!$("[data-confirmacao]"), "a pergunta de novo");
    await clicar($("[data-confirmar-sim]"));
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/login" });
  });
});
