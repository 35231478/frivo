// @vitest-environment happy-dom
/**
 * N1 (decisão do Edione, app do técnico): "Exibir dados do cliente" desligado esconde o cliente também nas comissões.
 *  - o servidor: pedido do APP (cabeçalho `x-frivo-app`) com a opção desligada sai SEM o nome do cliente (o nome nem
 *    chega ao aparelho, como no chat do app); o Perfil web (sem o cabeçalho) continua igual; com a opção ligada, igual;
 *  - a tela: no app, o extrato pede com o cabeçalho e a linha sem cliente mostra só a OS (sem "·" sobrando); o card de
 *    comissões do Meu dia também pede como app; o Perfil web pede sem.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CABECALHO_APP, PEDIDO_DO_APP, extratoSemCliente } from "@/lib/tecnico/comissao";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const EXTRATO = {
  vendas: [
    { chave: "os:1", tipo: "OS", orcamentoId: null, codigo: "CH-10", nome: "Serviço executado", cliente: "Hospital Fictício", osNumero: null, prevista: 15, liberada: 0, paga: 0, itens: [{ descricao: "Limpeza — Split", regra: "R$ 15 por equipamento", valor: 15 }] },
    { chave: "o2", tipo: "VENDA", orcamentoId: "o2", codigo: "ORC-2", nome: "Instalação", cliente: "Padaria Fictícia", osNumero: "OS-77", prevista: 0, liberada: 30, paga: 0, itens: [] },
  ],
  totais: { prevista: 15, liberada: 30, paga: 0 },
};

const servidor = vi.hoisted(() => ({ exibirDadosCliente: true }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "uT", empresaId: "e1" } })) }));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: vi.fn(async () => true) }));
vi.mock("@/lib/comissoes/servidor", () => ({
  empresaUsaComissao: vi.fn(async () => true),
  extratoDoUsuario: vi.fn(async () => structuredClone(EXTRATO)),
  papeisDoUsuario: vi.fn(async () => null),
}));
vi.mock("@/lib/tecnico/config-app-server", () => ({ carregarConfigApp: vi.fn(async () => ({ ...CONFIG_APP_PADRAO, exibirDadosCliente: servidor.exibirDadosCliente })) }));

async function pedir(doApp: boolean) {
  const { NextRequest } = await import("next/server");
  const { GET } = await import("@/app/api/perfil/comissoes/route");
  const res = await GET(new NextRequest("http://localhost/api/perfil/comissoes", { headers: doApp ? { [CABECALHO_APP]: "1" } : {} }));
  return res.json();
}

describe("N1 — o servidor: o app com 'Exibir dados do cliente' desligado não recebe o cliente", () => {
  beforeEach(() => { servidor.exibirDadosCliente = true; });

  it("app + desligado: o extrato sai sem o nome do cliente (código, OS e valores ficam)", async () => {
    servidor.exibirDadosCliente = false;
    const r = await pedir(true);
    expect(JSON.stringify(r)).not.toContain("Hospital Fictício");
    expect(JSON.stringify(r)).not.toContain("Padaria Fictícia");
    expect(r.vendas.map((v: any) => [v.codigo, v.cliente, v.osNumero, v.prevista + v.liberada])).toEqual([["CH-10", "", null, 15], ["ORC-2", "", "OS-77", 30]]);
    expect(r.totais).toEqual(EXTRATO.totais);
  });

  it("Perfil web (sem o cabeçalho do app), mesmo com a opção desligada: continua igual, com o cliente", async () => {
    servidor.exibirDadosCliente = false;
    const r = await pedir(false);
    expect(r.vendas.map((v: any) => v.cliente)).toEqual(["Hospital Fictício", "Padaria Fictícia"]);
  });

  it("app com a opção ligada: com o cliente", async () => {
    const r = await pedir(true);
    expect(r.vendas.map((v: any) => v.cliente)).toEqual(["Hospital Fictício", "Padaria Fictícia"]);
  });

  it("extratoSemCliente: tira só o cliente", () => {
    const s = extratoSemCliente(EXTRATO);
    expect(s.vendas.map((v) => v.cliente)).toEqual(["", ""]);
    expect(s.vendas[1]).toMatchObject({ codigo: "ORC-2", osNumero: "OS-77", liberada: 30 });
    expect(EXTRATO.vendas[0].cliente).toBe("Hospital Fictício"); // não mexe no original
  });
});

describe("N1 — a tela: o app pede como app; a linha sem cliente fica só com a OS", () => {
  let root: Root | undefined; let caixa: HTMLDivElement | undefined;
  const chamadas: { url: string; init?: RequestInit }[] = [];
  let corpo: unknown = EXTRATO;
  beforeEach(() => {
    chamadas.length = 0; corpo = EXTRATO;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url: String(url), init });
      return new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });
    }));
  });
  afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; caixa = undefined; vi.unstubAllGlobals(); });
  const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
  async function montar(el: any) {
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(el); });
    await esperar();
  }
  const cabecalhoApp = (init?: RequestInit) => (init?.headers as Record<string, string> | undefined)?.[CABECALHO_APP];

  it("no app (`app`): pede com o cabeçalho; sem o cliente, a linha mostra só a OS, sem '·' sobrando", async () => {
    corpo = extratoSemCliente(EXTRATO);
    const { MinhasComissoes } = await import("@/components/perfil/minhas-comissoes");
    await montar(createElement(MinhasComissoes, { app: true }));
    expect(chamadas.map((c) => [c.url, cabecalhoApp(c.init)])).toEqual([["/api/perfil/comissoes", "1"]]);
    expect(caixa!.querySelector("[data-venda-comissao='os:1'] [data-cliente-comissao]")).toBeNull();
    expect(caixa!.querySelector("[data-venda-comissao='o2'] [data-cliente-comissao]")!.textContent).toBe("OS-77");
    expect(caixa!.textContent).not.toContain("Fictício");
  });

  it("Perfil web (sem `app`): pede sem o cabeçalho e mostra o cliente como antes", async () => {
    const { MinhasComissoes } = await import("@/components/perfil/minhas-comissoes");
    await montar(createElement(MinhasComissoes));
    expect(chamadas.map((c) => cabecalhoApp(c.init))).toEqual([undefined]);
    expect(caixa!.querySelector("[data-venda-comissao='o2'] [data-cliente-comissao]")!.textContent).toBe("Padaria Fictícia · OS-77");
    expect(caixa!.querySelector("[data-venda-comissao='os:1'] [data-cliente-comissao]")!.textContent).toBe("Hospital Fictício");
  });

  it("o pedido do app é o mesmo para o extrato do Perfil e o card do Meu dia (um jeito só)", async () => {
    expect(cabecalhoApp(PEDIDO_DO_APP)).toBe("1");
    const fs = await import("node:fs");
    const fonte = fs.readFileSync("components/tecnico/comissoes-do-dia.tsx", "utf8");
    expect(fonte).toContain('buscarComPrazo("/api/perfil/comissoes", PEDIDO_DO_APP)');
  });
});
