// @vitest-environment happy-dom
/**
 * Pontas soltas do escritório (05/12), PR 2, Operação e comercial — as telas num DOM de verdade (dados fictícios):
 *  - O2: OS › Etapas com prazo: "Avançar etapa" e "Cancelar etapas" com mensagem quando a API recusa ou a rede cai;
 *  - O5: "Converter em Contrato" só com "Contratos › Criar" e o módulo Contratos ligado;
 *  - O6: ficha do cliente › Atendimento: "Nova OS" só com "OS › Criar"; falha na leitura como erro (não "nenhuma OS");
 *    aviso quando a lista passou do teto da API;
 *  - O12: ARTs: falha na leitura como erro com "Tentar de novo" (não "Nenhuma ART por aqui").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/arts", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
const avisos = vi.hoisted(() => ({ toast: (() => {}) as any }));
vi.mock("@/components/ui/avisos", async (o) => {
  const { vi: v } = await import("vitest");
  avisos.toast = v.fn();
  return { ...(await o<object>()), toast: (...a: unknown[]) => avisos.toast(...a), confirmar: v.fn(async () => true) };
});

type Resp = { status: number; corpo: unknown; headers?: Record<string, string> } | "rede";
let root: Root | undefined; let caixa: HTMLDivElement | undefined;
let pedidos: { url: string; metodo: string }[];
let respostas: Record<string, Resp>;

beforeEach(() => {
  pedidos = []; respostas = {};
  avisos.toast.mockClear?.();
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const u = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url: u, metodo });
    const r = respostas[`${metodo} ${u}`] ?? { status: 200, corpo: {} };
    if (r === "rede") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json", ...(r.headers ?? {}) } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
const texto = () => (document.body.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (rotulo: string | RegExp) => [...document.body.querySelectorAll("button")].find((b) => (typeof rotulo === "string" ? (b.textContent ?? "").includes(rotulo) || b.title === rotulo : rotulo.test(b.textContent ?? "")));
const responder = (chave: string, corpo: unknown, status = 200, headers?: Record<string, string>) => { respostas[chave] = { status, corpo, headers }; };

async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais(), desligados: string[] = []) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ModulosProvider } = await import("@/components/providers/modulos-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ModulosProvider, { desligados, children: createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el }) })); });
  await esperar();
}

describe("O2: Avançar / Cancelar etapas com mensagem na falha", () => {
  const PRAZO = { id: "pz-1", nome: "Compra de peça", status: "ATIVO", etapaAtual: 1, template: null, etapas: [
    { id: "e1", nome: "Cotação", prazoHoras: 24, prazoLimite: "2026-12-06T12:00:00.000Z", status: "EM_ANDAMENTO", responsavel: "EMPRESA", ordem: 1 },
  ] };
  async function abrir() {
    responder("GET /api/ordens/os-1/prazos", [PRAZO]);
    const { OsPrazos } = await import("@/components/os/os-prazos");
    await montar(createElement(OsPrazos, { osId: "os-1" }));
    expect(texto()).toContain("Compra de peça");
  }

  it("avançar recusado pela API: a mensagem da API no aviso de erro", async () => {
    await abrir();
    responder("POST /api/os-prazos/pz-1/avancar", { erro: "Prazo não está ativo" }, 400);
    await clicar(botao("Avançar etapa"));
    expect(avisos.toast).toHaveBeenCalledWith("Prazo não está ativo", "erro");
  });

  it("avançar com a rede fora: aviso de conexão; com sucesso, recarrega sem aviso", async () => {
    await abrir();
    respostas["POST /api/os-prazos/pz-1/avancar"] = "rede";
    await clicar(botao("Avançar etapa"));
    expect(avisos.toast).toHaveBeenCalledWith(expect.stringContaining("Sem conexão"), "erro");
    avisos.toast.mockClear();
    responder("POST /api/os-prazos/pz-1/avancar", { ok: true });
    const antes = pedidos.filter((p) => p.url === "/api/ordens/os-1/prazos").length;
    await clicar(botao("Avançar etapa"));
    expect(avisos.toast).not.toHaveBeenCalled();
    expect(pedidos.filter((p) => p.url === "/api/ordens/os-1/prazos").length).toBe(antes + 1);
  });

  it("cancelar recusado pela API: mensagem de erro (antes, nada acontecia)", async () => {
    await abrir();
    responder("DELETE /api/os-prazos/pz-1", { erro: "Sem permissão para esta ação. Fale com o administrador." }, 403);
    await clicar(botao("Cancelar etapas"));
    expect(pedidos.some((p) => p.metodo === "DELETE")).toBe(true);
    expect(avisos.toast).toHaveBeenCalledWith("Sem permissão para esta ação. Fale com o administrador.", "erro");
    respostas["DELETE /api/os-prazos/pz-1"] = "rede";
    await clicar(botao("Cancelar etapas"));
    expect(avisos.toast).toHaveBeenCalledWith(expect.stringContaining("Sem conexão"), "erro");
  });
});

describe("O5: Converter em Contrato com permissão e módulo", () => {
  async function abrir(permissoes: Permissoes, desligados: string[] = []) {
    const { ConverterContrato } = await import("@/components/orcamento/converter-contrato");
    await montar(createElement(ConverterContrato, { orcamentoId: "orc-1" }), permissoes, desligados);
  }
  it("com Contratos › Criar e o módulo ligado: o botão aparece", async () => {
    await abrir(montarPermissoes({ orcamentos: ["visualizar"], contratos: ["visualizar", "criar"] }));
    expect(botao("Converter em Contrato")).toBeTruthy();
  });
  it("sem Contratos › Criar: nada", async () => {
    await abrir(montarPermissoes({ orcamentos: ["visualizar", "editar"], contratos: ["visualizar"] }));
    expect(botao("Converter em Contrato")).toBeUndefined();
    expect(texto()).toBe("");
  });
  it("com a permissão e o módulo Contratos desligado: nada", async () => {
    await abrir(permissoesTotais(), ["contratos"]);
    expect(botao("Converter em Contrato")).toBeUndefined();
  });
});

describe("O6: ficha do cliente › Atendimento", () => {
  const OS = { id: "os-1", numero: "OS-2026-0001", status: "ABERTA", prioridade: "NORMAL", descricao: "Limpeza do split da sala", criadoEm: "2026-11-20T13:00:00.000Z", dataConclusao: null, unidade: null, responsavel: null };
  const URL_OS = "GET /api/ordens?clienteId=cli-1";
  async function abrir(permissoes: Permissoes = permissoesTotais()) {
    const { AtendimentoCliente } = await import("@/components/forms/atendimento-cliente");
    await montar(createElement(AtendimentoCliente, { clienteId: "cli-1", ativo: true }), permissoes);
  }
  const linkNova = () => $('a[href="/ordens/nova?clienteId=cli-1"]');

  it("sem OS › Visualizar (403): diz quem libera, não 'Nenhuma ordem de serviço', e não oferece repetir", async () => {
    responder(URL_OS, { erro: "Sem permissão para esta ação. Fale com o administrador." }, 403);
    await abrir();
    expect(texto()).toContain("Sem permissão para ver as ordens de serviço.O administrador da empresa libera o acesso em Configurações.");
    expect(texto()).not.toContain("Nenhuma ordem de serviço");
    expect($("[data-erro-lista]")).toBeTruthy();
    expect($("[data-tentar-de-novo]")).toBeNull();
    act(() => root!.unmount()); caixa?.remove();
    responder(URL_OS, [OS]);
    await abrir();
    expect(pedidos.filter((p) => `${p.metodo} ${p.url}` === URL_OS)).toHaveLength(2);
    expect(texto()).toContain("OS-2026-0001");
    expect($("[data-erro-lista]")).toBeNull();
  });

  it("rede fora: erro de conexão, não lista vazia", async () => {
    respostas[URL_OS] = "rede";
    await abrir();
    expect(texto()).toContain("Sem conexão");
    expect(texto()).not.toContain("Nenhuma ordem de serviço");
  });

  it("'Nova OS' só com OS › Criar (no vazio e na lista)", async () => {
    responder(URL_OS, []);
    await abrir(montarPermissoes({ ordens: ["visualizar"], clientes: ["visualizar"] }));
    expect(texto()).toContain("Nenhuma ordem de serviço para este cliente.");
    expect(linkNova()).toBeNull();
    act(() => root!.unmount()); root = undefined;
    responder(URL_OS, [OS]);
    await abrir(montarPermissoes({ ordens: ["visualizar"] }));
    expect(texto()).toContain("OS-2026-0001");
    expect(linkNova()).toBeNull();
    act(() => root!.unmount()); root = undefined;
    await abrir(montarPermissoes({ ordens: ["visualizar", "criar"] }));
    expect(linkNova()).toBeTruthy();
  });

  it("lista cortada pela API: o aviso com o link para a lista de OS do cliente; sem corte, sem aviso", async () => {
    responder(URL_OS, [OS], 200, { "X-Lista-Cortada": "100" });
    await abrir();
    expect($("[data-aviso-corte]")?.textContent).toContain("só as 100 OS mais recentes");
    expect($('[data-aviso-corte] a[href="/ordens?clienteId=cli-1&periodo=todos"]')).toBeTruthy();
    act(() => root!.unmount()); root = undefined;
    responder(URL_OS, [OS]);
    await abrir();
    expect($("[data-aviso-corte]")).toBeNull();
  });
});

describe("O12: ARTs, erro separado do vazio", () => {
  const URL_ARTS = "GET /api/arts?";
  async function abrir() {
    const { ArtsTela } = await import("@/components/arts/arts-tela");
    await montar(createElement(ArtsTela, { clientes: [], rts: [], podeCriar: true, podeEditar: true, podeExcluir: true }));
  }
  it("falha na leitura: mensagem e Tentar de novo, sem 'Nenhuma ART por aqui'; tentar de novo carrega", async () => {
    responder(URL_ARTS, { erro: "Falha ao ler as ARTs" }, 500);
    await abrir();
    expect(texto()).toContain("Falha ao ler as ARTs");
    expect($("[data-sem-arts]")).toBeNull();
    responder(URL_ARTS, []);
    await clicar($("[data-tentar-de-novo]"));
    expect($("[data-erro-lista]")).toBeNull();
    expect($("[data-sem-arts]")).toBeTruthy();
  });
  it("rede fora: erro de conexão", async () => {
    respostas[URL_ARTS] = "rede";
    await abrir();
    expect(texto()).toContain("Sem conexão");
    expect($("[data-sem-arts]")).toBeNull();
  });
  it("leitura certa e vazia: o vazio de sempre", async () => {
    responder(URL_ARTS, []);
    await abrir();
    expect($("[data-sem-arts]")).toBeTruthy();
    expect($("[data-erro-lista]")).toBeNull();
  });
});
