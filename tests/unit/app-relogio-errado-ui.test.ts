// @vitest-environment happy-dom
/**
 * O CELULAR COM O DIA ERRADO, com o app de verdade (AppTecnico, o banco do aparelho via fake-indexeddb, o motor real): um
 * dia atrasado, a OS de hoje virava "de amanhã" e perdia o "Cheguei"; um dia adiantado, o checklist do veículo saía com a
 * data de amanhã, o servidor recusava e ele se perdia. A hora vem de cada resposta do servidor (lib/tecnico/relogio).
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { agoraAcertado, desvioDoRelogio, esquecerDesvio, horaDoToque } from "@/lib/tecnico/relogio";
import { chaveDiaBR } from "@/lib/fuso";
import { estadoDoCartao, situacaoDoCartao } from "@/lib/tecnico/chegada";
import type { PrimeiroAcessoServidor } from "@/lib/tecnico/primeiro-acesso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
vi.mock("@/components/perfil/perfil-client", () => ({ PerfilClient: () => null, redimensionar: async () => "data:image/jpeg;base64,AAAA" }));
// O aparelho: notificações desligadas (o servidor tem push) e o app fora da tela de início
const push = vi.hoisted(() => ({ estado: { situacao: "inativo", chave: "k" } as any, instalado: false, ativar: vi.fn(async (_k: string) => null as string | null) }));
vi.mock("@/lib/push", async (orig) => ({
  ...(await orig<object>()),
  estadoDoAparelho: async () => push.estado, appInstalado: () => push.instalado, ativarNesteAparelho: (k: string) => push.ativar(k),
}));

const MEIO_DIA = Date.parse("2027-01-04T13:00:00.000Z"); // segunda, 10:00 em Brasília
const HOJE = "2027-01-04";
const os = (atividadeId: string, hora: string, status: string, extra: object = {}) => ({
  atividadeId, osId: `os-${atividadeId}`, osNumero: `OS-${atividadeId}`, titulo: "Preventiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora,
  duracaoMin: null, cliente: "Mercado Exemplo", telefone: null, unidade: `Loja ${atividadeId}`, endereco: "Rua Exemplo, 1", rota: null, descricao: "", equipamentos: 0, atendidos: 0,
  adicionais: 0, pausa: null, local: { chave: `e:${atividadeId}`, nome: `Loja ${atividadeId}` }, ...extra,
});

/** Quanto o relógio do celular está adiantado (negativo = atrasado) */
let erroDoCelular = 0;
let atividades: unknown[] = [];
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json", date: new Date(Date.now() - erroDoCelular).toUTCString() } });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Carlos" }, dia: HOJE, atividades, anteriores: [] });
  if (url.startsWith("/api/tecnico/agenda")) return json({ tecnico: { id: "t1", nome: "Carlos" }, dias: [{ dia: HOJE, atividades }], anteriores: [] });
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root | undefined; let caixa: HTMLDivElement;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/app-tecnico"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  esquecerDesvio();
  (globalThis as any).indexedDB = new IDBFactory();
  atividades = []; fetchFalso.mockClear();
  push.estado = { situacao: "inativo", chave: "k" }; push.instalado = false; push.ativar.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
  Object.defineProperty(window.navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (Linux; Android 14)" });
  // Sem GPS e sem câmera neste "aparelho": os dois itens ficam indisponíveis (não entram no guia)
  Object.defineProperty(window.navigator, "geolocation", { configurable: true, value: undefined });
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
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => { el!.click(); }); await esperar(3); };


async function abrirApp({ servidor = null as PrimeiroAcessoServidor | null, esperarPor }: { servidor?: PrimeiroAcessoServidor | null; esperarPor: () => boolean }) {
  const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const usuario = { id: "uT", nome: "Carlos", email: "c@exemplo.test", empresaNome: "Clima Exemplo", podeGravar: true };
  await act(async () => {
    root!.render(createElement("div", null, createElement(Avisos),
      createElement(AppTecnico, { usuario, config: { ...CONFIG_APP_PADRAO }, perfilInicial: {} as any, primeiroAcesso: servidor })));
  });
  await ate(esperarPor, "o app abrir");
  await esperar(6);
}

const DIA = 24 * 60 * 60_000;

describe("o celular com o dia errado", () => {
  it.each([["um dia atrasado", -DIA], ["um dia adiantado", DIA], ["um ano atrasado", -365 * DIA]])("%s: a OS de hoje tem o Cheguei e abre depois dele", async (_n, erro) => {
    erroDoCelular = erro;
    vi.setSystemTime(MEIO_DIA + erro);
    atividades = [os("a1", "08:00", "AGENDADA")];
    await abrirApp({ esperarPor: () => !!$("[data-cartao='a1']") });
    await ate(() => Math.abs(desvioDoRelogio() + erro) < 2_000, "o relógio acertado");
    expect(chaveDiaBR(agoraAcertado())).toBe(HOJE);
    await ate(() => /Cheguei/.test(texto($("[data-cartao='a1']"))), "o Cheguei na OS de hoje");
    expect(texto($("[data-cartao='a1']"))).not.toContain("Agendada para");
  });

  it("o toque guardado aparece na hora certa, e a chegada que o servidor devolve continua abrindo a OS", async () => {
    erroDoCelular = -DIA;
    vi.setSystemTime(MEIO_DIA - DIA);
    atividades = [os("a1", "08:00", "AGENDADA")];
    await abrirApp({ esperarPor: () => !!$("[data-cartao='a1']") });
    await ate(() => desvioDoRelogio() !== 0, "o relógio acertado");
    const toque = { id: "1", seq: 1, tipo: "avisoCliente", atividadeId: "a1", dados: { evento: "CHEGOU" }, em: new Date().toISOString(), criadoEm: new Date().toISOString(), estado: "pendente" } as any;
    expect(chaveDiaBR(horaDoToque(toque))).toBe(HOJE);
    expect(situacaoDoCartao(atividades[0] as any, [toque]).estado).toBe("chegou");
    // o servidor grava a chegada na hora dele: pelo relógio do celular seria "amanhã", e a OS fechava outra vez
    expect(estadoDoCartao("AGENDADA", { CHEGOU: { em: new Date(MEIO_DIA).toISOString(), status: "ENVIADO" } } as any, undefined, HOJE)).toBe("chegou");
  });
});
