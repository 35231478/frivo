// @vitest-environment happy-dom
/** Cliente novo de dentro do orçamento: o CPF vira pessoa física, o CNPJ vira empresa e, sem documento, um toque escolhe */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root, caixa: HTMLDivElement, criados: any[];
beforeEach(async () => {
  criados = [];
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit = {}) => {
    if (init.method === "POST") { criados.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ id: "c9", nome: "Rita Falcão" }), { status: 201 }); }
    return new Response("[]");
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { permissoes: montarPermissoes({ clientes: ["visualizar", "criar"] } as any), children: createElement(CampoCadastro, { papel: "cliente", value: "", onChange: () => {} } as any) } as any)); });
  await esperar();
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const clicar = async (e: Element | null | undefined) => { expect(e).toBeTruthy(); await act(async () => { (e as HTMLElement).click(); }); await esperar(); };
const digitar = async (i: HTMLInputElement, v: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); }); };
const janela = () => document.querySelector("[role='dialog']")!;
const campo = (r: RegExp) => { const l = [...janela().querySelectorAll("label")].find((x) => r.test(x.textContent ?? ""))!; return (l.htmlFor ? document.getElementById(l.htmlFor) : l.querySelector("input")) as HTMLInputElement; };
const opcao = (v: "FISICA" | "JURIDICA") => janela().querySelector<HTMLInputElement>(`[data-escolha="tipoPessoa"] input[value="${v}"]`)!;
const marcada = () => janela().querySelector<HTMLInputElement>("[data-escolha='tipoPessoa'] input:checked")?.value;
const abrir = async (busca: string) => {
  const i = caixa.querySelector("input")!;
  await act(async () => { i.focus(); }); await digitar(i, busca); await esperar();
  await clicar(document.querySelector("[data-novo-cliente]"));
};
const salvar = () => clicar([...janela().querySelectorAll("button")].find((b) => /Salvar/.test(b.textContent ?? "")));

describe("cliente novo no orçamento: pessoa ou empresa", () => {
  it("sem documento, as três opções ficam à vista e um toque troca", async () => {
    await abrir("Rita Falcão");
    expect([...janela().querySelectorAll("[data-escolha='tipoPessoa'] label")].map((l) => l.textContent)).toEqual(["Pessoa", "Empresa", "Estrangeira"]);
    expect(janela().querySelector("[role='radiogroup']")!.getAttribute("aria-labelledby")).toBeTruthy();
    expect([opcao("FISICA").disabled, opcao("JURIDICA").disabled]).toEqual([false, false]);
    await clicar(opcao("FISICA"));
    await salvar();
    expect(criados).toEqual([{ tipoPessoa: "FISICA", nome: "Rita Falcão" }]);
  });

  it("CPF completo vira pessoa física; CNPJ completo vira empresa; a outra opção trava e diz por quê", async () => {
    await abrir("Rita Falcão");
    expect(marcada()).toBe("JURIDICA");
    await digitar(campo(/^CPF/), "529.982.247-2");
    expect(marcada()).toBe("JURIDICA");
    await digitar(campo(/^CPF/), "529.982.247-25");
    expect(marcada()).toBe("FISICA");
    expect(opcao("JURIDICA").disabled).toBe(true);
    expect(janela().querySelector("[data-escolha]")!.getAttribute("title")).toBe("O CPF digitado é de pessoa física.");
    await digitar(campo(/^CPF/), "11.222.333/0001-81");
    expect([marcada(), opcao("FISICA").disabled]).toEqual(["JURIDICA", true]);
    await digitar(campo(/^CPF/), "");
    expect(opcao("FISICA").disabled).toBe(false);
  });

  it("digitando o CNPJ, o campo passa pelos 11 números sem ser trocado: o foco e o texto ficam", async () => {
    await abrir("Padaria Trigo");
    const i = campo(/^CPF/);
    for (const v of ["1122233300", "11222333000", "112223330001", "11222333000181"]) { await digitar(i, v); expect(campo(/^CPF/)).toBe(i); }
    expect(marcada()).toBe("JURIDICA");
  });

  it("ao gravar, o documento manda no tipo, e documento pela metade é recusado", async () => {
    await CLIENTE.criar({ tipoPessoa: "JURIDICA", nome: "Rita", cpfCnpj: "52998224725" });
    await CLIENTE.criar({ tipoPessoa: "FISICA", nome: "Padaria", cpfCnpj: "11222333000181" });
    expect(criados.map((c) => c.tipoPessoa)).toEqual(["FISICA", "JURIDICA"]);
    await expect(CLIENTE.criar({ tipoPessoa: "FISICA", nome: "Rita", cpfCnpj: "5299822472" })).rejects.toThrow("O CPF tem 11 dígitos e o CNPJ, 14.");
  });
});
