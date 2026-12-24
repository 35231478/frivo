// @vitest-environment happy-dom
/** "Completar cadastro do cliente" de dentro da nota e do boleto (22/12), num DOM de verdade, com o servidor simulado no fetch */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { clienteDaPendencia, CompletarCliente } from "@/components/clientes/completar-cliente";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root, caixa: HTMLDivElement, pedidos: { metodo: string; url: string; corpo: any }[], resposta: { status: number; corpo: unknown };
const CLIENTE = { id: "c1", nome: "Oficina Lima (fictícia)", tipoPessoa: "FISICA", cpfCnpj: null, cep: "01310-100", endereco: "Av. Paulista", numero: null, bairro: "Bela Vista", cidade: "São Paulo", estado: "SP" };
beforeEach(() => {
  pedidos = []; resposta = { status: 200, corpo: { ...CLIENTE, cpfCnpj: "529.982.247-25" } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? "GET";
    pedidos.push({ metodo, url: String(url), corpo: init.body ? JSON.parse(String(init.body)) : undefined });
    const r = metodo === "GET" ? { status: 200, corpo: CLIENTE } : resposta;
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const clicar = async (e: Element | null | undefined) => { expect(e).toBeTruthy(); await act(async () => { (e as HTMLElement).click(); }); await esperar(); };
async function montar(acoes: string[], aoSalvar = () => {}) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { permissoes: montarPermissoes({ clientes: acoes } as any), children: createElement(CompletarCliente, { clienteId: "c1", aoSalvar }) } as any)); });
}
const campo = (rotulo: RegExp) => { const l = [...document.querySelectorAll("label")].find((x) => rotulo.test(x.textContent ?? ""))!; return (l.htmlFor ? document.getElementById(l.htmlFor) : l.querySelector("input")) as HTMLInputElement; };
const digitar = async (i: HTMLInputElement, v: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); }); };
const salvar = () => [...document.querySelectorAll("[role='dialog'] button")].find((b) => /Salvar/.test(b.textContent ?? ""));

describe("completar o cliente de dentro da emissão", () => {
  it("abre com o que o cadastro já tem, grava só o preenchido e avisa quem chamou", async () => {
    const aoSalvar = vi.fn();
    await montar(["visualizar", "editar"], aoSalvar);
    await clicar(document.querySelector("[data-completar-cadastro]"));
    expect(campo(/^Cidade/).value).toBe("São Paulo");
    await digitar(campo(/^CPF/), "52998224725");
    await clicar(salvar());
    const p = pedidos.find((x) => x.metodo === "PATCH")!;
    expect(p.url).toBe("/api/clientes/c1");
    expect(p.corpo.cpfCnpj).toBe("529.982.247-25");
    expect(p.corpo.endereco).toBe("Av. Paulista");
    expect(aoSalvar).toHaveBeenCalledTimes(1);
  });

  it("documento de outro cliente: o aviso diz de quem é e a tela continua aberta", async () => {
    const aoSalvar = vi.fn();
    resposta = { status: 409, corpo: { erro: "CPF/CNPJ já cadastrado: Padaria Sol (fictícia)." } };
    await montar(["visualizar", "editar"], aoSalvar);
    await clicar(document.querySelector("[data-completar-cadastro]"));
    await digitar(campo(/^CPF/), "52998224725");
    await clicar(salvar());
    expect(document.querySelector("[role='dialog']")!.textContent).toContain("Padaria Sol (fictícia)");
    expect(aoSalvar).not.toHaveBeenCalled();
  });

  it("sem Clientes › Editar: diz a permissão que falta, sem botão", async () => {
    await montar(["visualizar"]);
    expect(document.querySelector("[data-completar-cadastro]")).toBeNull();
    expect(document.body.textContent).toContain("Exige a permissão Clientes › Editar.");
  });

  it("só a pendência do cadastro do cliente vira o atalho; a inscrição estadual segue para o cadastro completo", async () => {
    await montar(["editar"]);
    const p = { area: "tomador", texto: "CPF ou CNPJ do cliente.", link: "/clientes/c1/editar" };
    expect(clienteDaPendencia(p)).toBe("c1");
    expect(clienteDaPendencia({ ...p, area: "item" })).toBeNull();
    expect(clienteDaPendencia({ ...p, texto: "O cliente é contribuinte do ICMS, mas está sem inscrição estadual." })).toBeNull();
  });
});
