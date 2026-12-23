// @vitest-environment happy-dom
/**
 * Velocidade das telas do escritório (23/12, docs/varredura/velocidade.md): o filtro Cliente busca a lista quando o
 * painel abre, sem perder o nome do já escolhido, e a lista comprida completa sozinha.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PEDACO, PRIMEIRAS, useAosPoucos } from "@/lib/ui/aos-poucos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const TODOS = Array.from({ length: 200 }, (_, i) => ({ value: `c${i}`, label: i === 150 ? "Pão de Açúcar" : `Cliente ${String(i).padStart(3, "0")}` }));
let root: Root; let caixa: HTMLDivElement; let resposta: () => Promise<Response>; let pedidos: string[];
beforeEach(() => {
  vi.resetModules(); // a lista guardada por 1 minuto é do módulo: cada teste começa sem ela
  pedidos = []; resposta = async () => new Response(JSON.stringify(TODOS), { status: 200 });
  vi.stubGlobal("fetch", vi.fn((url: string) => { pedidos.push(url); return resposta(); }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const esperar = (ms = 0) => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, ms)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (v: string) => {
  const i = $<HTMLInputElement>("[data-campo-busca]")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};

describe("filtro Cliente", () => {
  async function montar(valor = "", escolhidos: { value: string; label: string }[] = []) {
    const { FiltroCliente } = await import("@/components/clientes/filtro-cliente");
    const mudou = vi.fn();
    await act(async () => { root.render(createElement(FiltroCliente, { valor, onChange: mudou, escolhidos, param: "clienteId" })); });
    return mudou;
  }

  it("busca a lista ao aparecer e acha qualquer cliente, sem acento", async () => {
    const mudou = await montar(); await esperar();
    expect(pedidos).toEqual(["/api/clientes/opcoes"]);
    await clicar(caixa.querySelector("button")); await digitar("pao de acucar");
    expect([...document.querySelectorAll("[data-opcao]")].map((o) => o.textContent)).toEqual(["Pão de Açúcar"]);
    await clicar($("[data-opcao]"));
    expect(mudou).toHaveBeenCalledWith("c150");
  });

  it("enquanto a lista não chega: o escolhido com o nome e Carregando, nunca 'Nenhum resultado'", async () => {
    let solta!: (r: Response) => void; resposta = () => new Promise((ok) => { solta = ok; });
    await montar("c7", [{ value: "c7", label: "Hospital Santa Luzia" }]);
    expect(caixa.textContent).toContain("Hospital Santa Luzia");
    await clicar(caixa.querySelector("button")); await digitar("zzz");
    expect($("[data-busca-carregando]")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Nenhum resultado");
    await act(async () => { solta(new Response(JSON.stringify(TODOS), { status: 200 })); }); await esperar();
    expect($("[data-busca-carregando]")).toBeNull();
  });

  it("sem resposta: diz que não carregou, e Tentar de novo busca outra vez", async () => {
    resposta = async () => new Response("{}", { status: 500 });
    await montar(); await esperar();
    expect($("[data-erro-clientes]")?.textContent).toContain("Os clientes não carregaram.");
    resposta = async () => new Response(JSON.stringify(TODOS), { status: 200 });
    await clicar($("[data-erro-clientes] button"));
    expect($("[data-erro-clientes]")).toBeNull();
    expect(pedidos).toHaveLength(2);
  });

  it("abrir de novo logo depois não baixa outra vez", async () => {
    await montar(); await esperar();
    act(() => root.unmount()); root = createRoot(caixa);
    await montar(); await esperar();
    expect(pedidos).toHaveLength(1);
  });
});

describe("muitos campos de cliente na mesma tela (Conciliação)", () => {
  it("a lista de clientes é baixada uma vez só e vale para todos os campos", async () => {
    resposta = async () => new Response(JSON.stringify([{ valor: "c1", nome: "Hospital Santa Luzia Ltda", nomeFantasia: "Hospital Santa Luzia", tipo: "Cliente", falta: false }]), { status: 200 });
    const { CampoCadastro, CadastrosCompartilhados } = await import("@/components/cadastros/campo-cadastro");
    const campos = Array.from({ length: 30 }, (_, i) => createElement(CampoCadastro, { papel: "cliente", key: i, value: "c1", onChange: () => {} }));
    await act(async () => { root.render(createElement(CadastrosCompartilhados, null, ...campos)); }); await esperar();
    expect(pedidos).toEqual(["/api/escolha-cadastro?papel=cliente"]);
    expect(caixa.textContent!.match(/Hospital Santa Luzia/g)).toHaveLength(30);
  });
});

describe("o que cada tela carrega", () => {
  it("a tabela de quem baixa a planilha é igual ao registro dos cadastros", async () => {
    const { PERMISSOES_EXPORTACAO } = await import("@/lib/importacao/permissoes-exportacao");
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    for (const c of ["categorias-financeiras", "centros-custo", "contas-bancarias"] as const) expect(PERMISSOES_EXPORTACAO[c]).toEqual(CADASTROS[c].permissoes.listar);
  });

  it("o campo de cadastro não traz a tela de cadastros nem a importação de planilha", () => {
    for (const f of ["components/cadastros/editores/editor-conta-financeira.tsx", "components/cadastros/salvar-cadastro.ts", "components/cadastros/seletor-cadastro.tsx", "components/cadastros/campo-cadastro.tsx"])
      expect(readFileSync(f, "utf8"), f).not.toMatch(/^import (?!type).*(cadastro-padrao|importacao\/)/m);
  });

  it("o valor em reais sai igual com o formatador único", async () => {
    const { formatarMoeda } = await import("@/lib/utils");
    for (const v of [0, -0.001, 0.004, 0.005, -1234.5, 1e9, 19.999]) expect(formatarMoeda(v)).toBe(new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Math.abs(v) < 0.005 ? 0 : v));
    expect(formatarMoeda(null)).toBe("—");
  });
});

describe("lista comprida que completa sozinha", () => {
  function Lista({ n }: { n: number }) { const q = useAosPoucos(n); return createElement("ul", null, Array.from({ length: q }, (_, i) => createElement("li", { key: i }))); }

  it("começa com as primeiras e chega a todas sem toque nenhum", async () => {
    const n = PRIMEIRAS + PEDACO * 3 + 1;
    act(() => { root.render(createElement(Lista, { n })); });
    expect(caixa.querySelectorAll("li").length).toBe(PRIMEIRAS);
    for (let i = 0; i < 10; i++) await esperar(70);
    expect(caixa.querySelectorAll("li").length).toBe(n);
  });

  it("lista curta sai inteira de uma vez", () => {
    act(() => { root.render(createElement(Lista, { n: 5 })); });
    expect(caixa.querySelectorAll("li").length).toBe(5);
  });
});
