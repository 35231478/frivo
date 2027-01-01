// @vitest-environment happy-dom
/**
 * VERSÃO NOVA PUBLICADA COM A OS EM ANDAMENTO (24/12; docs/app-tecnico/uma-semana.md): no celular cheio, a tela da OS
 * pedia um arquivo da versão antiga, que já não existe, e ficava em "Esta tela ainda não está no celular" com sinal. O
 * app abre de novo na versão nova, uma vez, e só nesse caso (sem sinal, espera o sinal como antes).
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { telaSobDemanda } from "@/components/tecnico/sob-demanda";
import { guardarPagina, useGuardarTela, useRenovarPaginaAoAtualizar } from "@/lib/tecnico/offline/pagina-guardada";
import { esquecerPaginaNova, reabrirNaVersaoNova } from "@/lib/tecnico/versao-nova";
import Erro from "@/app/error";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/erro/acoes-erro", () => ({ useRegistrarErro: () => {}, BotaoTentarDeNovo: () => null, DicaCodigoErro: () => null }));
const ARQUIVO = "/_next/static/chunks/31717.antiga.js";
const erroDeArquivo = () => Object.assign(new Error("Loading chunk 31717 failed."), { name: "ChunkLoadError", request: ARQUIVO });
const servidor = vi.fn(); const recarregar = vi.fn();
let caixa: HTMLDivElement; let raiz: Root;
beforeEach(() => {
  servidor.mockReset().mockResolvedValue(new Response(null, { status: 404 })); recarregar.mockReset(); sessionStorage.clear(); esquecerPaginaNova();
  vi.stubGlobal("fetch", servidor); vi.spyOn(window.location, "reload").mockImplementation(recarregar);
  caixa = document.body.appendChild(document.createElement("div")); raiz = createRoot(caixa);
});
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const mostrar = async (el: React.ReactElement) => { await act(async () => { raiz.render(el); await new Promise((r) => setTimeout(r, 30)); }); };

describe("a tela que saiu do ar com a versão nova", () => {
  it("com sinal: o arquivo não existe mais, o app abre de novo", async () => {
    await mostrar(createElement(telaSobDemanda(() => Promise.reject(erroDeArquivo())).Tela));
    expect(servidor).toHaveBeenCalledWith(ARQUIVO, { method: "HEAD", cache: "no-store" });
    expect(recarregar).toHaveBeenCalledTimes(1);
  });
  it("sem sinal e sem versão nova: não abre de novo, a tela diz que espera o sinal", async () => {
    servidor.mockRejectedValue(new TypeError("Failed to fetch"));
    await mostrar(createElement(telaSobDemanda(() => Promise.reject(erroDeArquivo())).Tela));
    expect(recarregar).not.toHaveBeenCalled();
    expect(caixa.querySelector("[data-tela-sem-sinal]")).toBeTruthy();
  });
  it("sem sinal, com a página da versão nova já guardada: abre de novo", async () => {
    const sw = new EventTarget();
    const guardada = { keys: async () => [], put: async () => {}, delete: async () => true };
    vi.stubGlobal("caches", { open: async () => guardada });
    servidor.mockResolvedValueOnce(new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }));
    const App = () => { useRenovarPaginaAoAtualizar(sw as unknown as ServiceWorkerContainer); return null; };
    await mostrar(createElement(App));
    await act(async () => { sw.dispatchEvent(new Event("controllerchange")); await new Promise((r) => setTimeout(r, 20)); });
    servidor.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await reabrirNaVersaoNova(erroDeArquivo(), recarregar)).toBe(true);
    expect(recarregar).toHaveBeenCalledTimes(1);
  });
  it("a câmera da OS (baixada ao abrir) que saiu do ar também", async () => {
    await mostrar(createElement(Erro, { error: erroDeArquivo(), reset: () => {} }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });
  it("uma vez só: continuou faltando, não fica abrindo sem parar", async () => {
    expect(await reabrirNaVersaoNova(erroDeArquivo(), recarregar)).toBe(true);
    expect(await reabrirNaVersaoNova(erroDeArquivo(), recarregar)).toBe(false);
  });
  it("outro erro, ou arquivo que ainda existe: não abre de novo", async () => {
    expect(await reabrirNaVersaoNova(new Error("falhou"), recarregar)).toBe(false);
    servidor.mockResolvedValue(new Response(null, { status: 200 }));
    expect(await reabrirNaVersaoNova(erroDeArquivo(), recarregar)).toBe(false);
  });
});

describe("o Serviço já feito abre sem sinal antes do primeiro uso", () => {
  const TELA = "/tecnico/ja-feita";
  const html = () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } });
  const guardadas = new Map<string, Response>();
  let sinal = true;
  beforeEach(() => {
    vi.useFakeTimers(); guardadas.clear(); sinal = true;
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => sinal);
    vi.stubGlobal("caches", { open: async (nome: string) => ({ put: async (k: string, r: Response) => { guardadas.set(`${nome} ${k}`, r); } }) });
    servidor.mockImplementation(async () => html());
  });
  afterEach(() => { vi.useRealTimers(); });
  const App = ({ ligada = true }: { ligada?: boolean }) => { useGuardarTela(TELA, ligada); return null; };
  const abrirApp = async (ligada = true) => { await act(async () => { raiz.render(createElement(App, { ligada })); }); await act(async () => { await vi.advanceTimersByTimeAsync(5000); }); };
  const voltaOSinal = async () => { sinal = true; await act(async () => { window.dispatchEvent(new Event("online")); await vi.advanceTimersByTimeAsync(10); }); };

  it("o app aberto com sinal guarda a tela no cache das páginas", async () => {
    await abrirApp();
    expect([...guardadas.keys()]).toEqual([`frivo-paginas ${TELA}`]);
    await voltaOSinal();
    expect(servidor).toHaveBeenCalledTimes(1);
  });
  it("aberto sem sinal: guarda quando ele volta", async () => {
    sinal = false;
    await abrirApp();
    expect(servidor).not.toHaveBeenCalled();
    await voltaOSinal();
    expect(guardadas.size).toBe(1);
  });
  it("quem não tem o Serviço já feito não baixa a tela", async () => {
    await abrirApp(false);
    expect(servidor).not.toHaveBeenCalled();
  });
  it("sessão vencida ou falha: a guardada antes fica", async () => {
    servidor.mockResolvedValueOnce(Object.defineProperty(html(), "redirected", { value: true }));
    expect(await guardarPagina(TELA)).toBe(false);
    servidor.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await guardarPagina(TELA)).toBe(false);
    expect(guardadas.size).toBe(0);
  });
});
