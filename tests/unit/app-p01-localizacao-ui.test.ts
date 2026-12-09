// @vitest-environment happy-dom
/**
 * P-01 (varredura do app, g1-28, g1-29, g4-46), com o app de verdade (AppTecnico, o banco do aparelho via
 * fake-indexeddb, o motor real): a "Localização do técnico" decide o primeiro acesso e a trava.
 *  - Não usar: o primeiro acesso não pede a localização (antes pedia como OBRIGATÓRIA e prendia quem negou);
 *  - Só na chegada: pede como recomendada, com "Agora não"; negada, não prende;
 *  - Acompanhar no mapa: obrigatória, como antes;
 *  - "Exigir" sem uso (Não usar, Só na chegada) não trava mais; no Acompanhar trava como antes.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { CHAVE_PRIMEIRO_ACESSO, textoLgpd, versaoLgpd, type PrimeiroAcessoServidor } from "@/lib/tecnico/primeiro-acesso";
import { exigeNoAparelho, modoNoAparelho } from "@/lib/tecnico/localizacao-modo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
vi.mock("@/components/perfil/perfil-client", () => ({ PerfilClient: () => null, redimensionar: async () => "data:image/jpeg;base64,AAAA" }));

const MEIO_DIA = Date.parse("2027-01-04T15:00:00.000Z"); // segunda, 12:00 em Brasília
const HOJE = "2027-01-04";

const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Carlos" }, dia: HOJE, atividades: [], anteriores: [] });
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

/** A permissão de localização deste "aparelho" */
let permissaoGps: PermissionState = "denied";

let root: Root | undefined; let caixa: HTMLDivElement;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/app-tecnico"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  fetchFalso.mockClear();
  permissaoGps = "denied";
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
  // Com GPS no aparelho (a localização pode ser pedida); sem câmera (o item fica indisponível, fora do guia)
  Object.defineProperty(window.navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (_ok: unknown, erro: (e: unknown) => void) => erro({ code: 1, PERMISSION_DENIED: 1 }),
      watchPosition: (_ok: unknown, erro: (e: unknown) => void) => { erro({ code: 1, PERMISSION_DENIED: 1 }); return 1; },
      clearWatch: () => undefined,
    },
  });
  Object.defineProperty(window.navigator, "permissions", { configurable: true, value: { query: async () => ({ state: permissaoGps }) } });
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: undefined });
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
const passo = () => $("[data-guia-primeiro-acesso]")?.getAttribute("data-passo") ?? null;
const clicar = async (el: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => { el!.click(); }); await esperar(3); };

const NAO_USAR: Partial<ConfigApp> = { rastrearLocalizacao: false, exigirLocalizacao: false, raioChegadaM: 0 };
const SO_CHEGADA: Partial<ConfigApp> = { rastrearLocalizacao: false, exigirLocalizacao: false, raioChegadaM: 150 };
const ACOMPANHAR: Partial<ConfigApp> = { rastrearLocalizacao: true, exigirLocalizacao: false, raioChegadaM: 150 };

/** Tudo feito, menos a localização: os dados, a assinatura e a ciência (do texto que esta configuração mostra) */
function servidorFeito(config: ConfigApp): PrimeiroAcessoServidor {
  const entrada = {
    empresa: "Clima Exemplo", rastrearLocalizacao: modoNoAparelho(config) === "ACOMPANHAR", exigirLocalizacao: exigeNoAparelho(config),
    marcaDaguaCoordenadas: false, lancarDespesas: true, pix: false, textoEmpresa: null,
  };
  return { dados: true, lgpdVersao: versaoLgpd(textoLgpd(entrada)), pix: false, assinatura: true, trocarSenha: false, pixAplica: false, temColaborador: true };
}

async function abrirApp(parcial: Partial<ConfigApp>, esperarPor: () => boolean) {
  const config = { ...CONFIG_APP_PADRAO, ...parcial };
  // os recomendados de sempre já dispensados neste aparelho: o guia fica só com o que a localização decide
  const banco = await BancoTecnico.abrir("uT");
  await banco.gravar(CHAVE_PRIMEIRO_ACESSO, { dispensados: ["instalar", "foto", "notificacoes"] });
  banco.fechar();
  const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const usuario = { id: "uT", nome: "Carlos", email: "c@exemplo.test", empresaNome: "Clima Exemplo", podeGravar: true };
  await act(async () => {
    root!.render(createElement("div", null, createElement(Avisos),
      createElement(AppTecnico, { usuario, config, perfilInicial: {} as any, primeiroAcesso: servidorFeito(config) })));
  });
  await ate(esperarPor, "o app abrir");
  await esperar(10);
}

const itensDaTela = (grupo: string) =>
  [...document.querySelectorAll(`[data-grupo-primeiro-acesso='${grupo}'] [data-item-primeiro-acesso]`)].map((b) => b.getAttribute("data-item-primeiro-acesso"));

describe("P-01 — o primeiro acesso só pede a localização quando ela é usada", () => {
  it("Não usar, com a localização negada no navegador: o guia não abre e o Meu dia fica livre", async () => {
    await abrirApp(NAO_USAR, () => !!$("[data-nav='dia']") || !!$("[data-guia-primeiro-acesso]"));
    expect($("[data-guia-primeiro-acesso]")).toBeNull();
    expect($("[data-bloqueio-localizacao]")).toBeNull();
    expect($("[data-nav='dia']")).toBeTruthy();
    // Perfil › Primeiro acesso: o item nem aparece
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-linha-perfil='acesso']"), "a linha no Perfil");
    await clicar($("[data-linha-perfil='acesso']"));
    await ate(() => !!$("[data-tela-primeiro-acesso]"), "a tela");
    expect($("[data-item-primeiro-acesso='localizacao']")).toBeNull();
  });

  it("Só na chegada, ainda não respondida: passo recomendado, com 'Agora não', que tira do guia", async () => {
    permissaoGps = "prompt";
    await abrirApp(SO_CHEGADA, () => !!$("[data-guia-primeiro-acesso]"));
    expect(passo()).toBe("localizacao");
    expect($("[data-agora-nao]")).toBeTruthy();
    await clicar($("[data-agora-nao]"));
    await ate(() => !$("[data-guia-primeiro-acesso]") && !!$("[data-nav='dia']"), "o Meu dia de volta");
  });

  it("Só na chegada, negada no navegador: não prende (recomendado bloqueado fica só no Perfil)", async () => {
    await abrirApp(SO_CHEGADA, () => !!$("[data-nav='dia']") || !!$("[data-guia-primeiro-acesso]"));
    expect($("[data-guia-primeiro-acesso]")).toBeNull();
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-linha-perfil='acesso']"), "a linha no Perfil");
    await clicar($("[data-linha-perfil='acesso']"));
    await ate(() => !!$("[data-tela-primeiro-acesso]"), "a tela");
    expect(itensDaTela("Recomendados")).toContain("localizacao");
    expect(itensDaTela("Obrigatórios")).not.toContain("localizacao");
    expect($("[data-item-primeiro-acesso='localizacao']")!.getAttribute("data-situacao")).toBe("bloqueado");
  });

  it("Acompanhar no mapa, negada: obrigatória como antes (sem 'Agora não')", async () => {
    await abrirApp(ACOMPANHAR, () => !!$("[data-guia-primeiro-acesso]"));
    expect(passo()).toBe("localizacao");
    expect($("[data-agora-nao]")).toBeNull();
    expect($("[data-passo-permissao='localizacao']")).toBeTruthy();
  });
});

describe("P-01 — 'Exigir localização' só trava no Acompanhar", () => {
  it("exigir ligado com Não usar ou Só na chegada (o caso que travava por nada): o app abre", async () => {
    for (const modo of [NAO_USAR, SO_CHEGADA]) {
      await abrirApp({ ...modo, exigirLocalizacao: true, primeiroAcesso: { ...CONFIG_APP_PADRAO.primeiroAcesso, ativo: false } }, () => !!$("[data-nav='dia']") || !!$("[data-bloqueio-localizacao]"));
      expect($("[data-bloqueio-localizacao]")).toBeNull();
      expect($("[data-nav='dia']")).toBeTruthy();
      act(() => root!.unmount()); root = undefined; caixa.remove(); document.body.innerHTML = "";
      (globalThis as any).indexedDB = new IDBFactory();
    }
  });

  it("exigir ligado no Acompanhar: a trava, como antes", async () => {
    await abrirApp({ ...ACOMPANHAR, exigirLocalizacao: true }, () => !!$("[data-bloqueio-localizacao]"));
    expect($("[data-bloqueio-localizacao]")).toBeTruthy();
    expect(document.querySelectorAll("[data-nav]")).toHaveLength(0);
  });
});
