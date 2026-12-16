// @vitest-environment happy-dom
/**
 * Anotação 07/12 (C6), Locais: o CNPJ do local consulta sozinho. Com 14 dígitos de um CNPJ válido, depois de parar
 * de digitar, uma consulta só (não a cada tecla, não de novo para o mesmo CNPJ); preenche razão social, fantasia e o
 * endereço vazio, e o nome dado ao local fica. O botão Consultar continua para tentar de novo.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {} }));

let root: Root | null = null, caixa: HTMLDivElement;
const chamadas: string[] = [];
const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLInputElement | null;
async function digitar(el: HTMLInputElement | null, valor: string) {
  expect(el, "campo").toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const consultas = () => chamadas.filter((u) => u.startsWith("/api/cnpj/"));

const CONSULTA = { nome: "Rede Fictícia Comércio Ltda", nomeFantasia: "Loja Norte", endereco: "Av. Brasil", numero: "900", bairro: "Jardim", cidade: "Campinas", estado: "SP", cep: "13020-000" };

beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/forms/unidades-manager");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    chamadas.push(url);
    const corpo = url.startsWith("/api/cnpj/") ? CONSULTA : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function abrirNovoLocal() {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { UnidadesManager } = await import("@/components/forms/unidades-manager");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const un = { id: "u1", nome: "Matriz", principal: true, ativo: true, clienteId: "c1", empresaId: "e1", logradouro: "Rua A", numero: "1", cidade: "Campinas", estado: "SP" };
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(UnidadesManager as any, { clienteId: "c1", unidadesIniciais: [un] }) })); });
  await esperar();
  await act(async () => { ($("[data-novo-endereco]") as unknown as HTMLButtonElement).click(); });
  await esperar();
}

describe("Locais: o CNPJ do local consulta sozinho (07/12 C6)", () => {
  it("14 dígitos válidos: uma consulta só, depois de parar de digitar; preenche e não muda o nome", async () => {
    await abrirNovoLocal();
    const nome = $('input[placeholder="Ex: Matriz, Filial, Depósito"]');
    await digitar(nome, "Filial Campinas");
    await digitar($("[data-local-cnpj]"), "11.222.333/0001");
    await esperar(800);
    expect(consultas()).toEqual([]); // incompleto: nada

    await digitar($("[data-local-cnpj]"), "11.222.333/0001-81");
    expect(consultas()).toEqual([]); // não na mesma tecla: espera parar de digitar
    await esperar(800);
    expect(consultas()).toEqual(["/api/cnpj/11222333000181"]);
    expect($("[data-local-razao]")!.value).toBe("Rede Fictícia Comércio Ltda");
    expect($("[data-local-fantasia]")!.value).toBe("Loja Norte");
    expect($('input[placeholder="Rua, avenida…"]')!.value).toBe("Av. Brasil");
    expect($('input[placeholder="Ex: Matriz, Filial, Depósito"]')!.value).toBe("Filial Campinas");

    // o mesmo CNPJ (agora formatado pela consulta) não consulta de novo
    await esperar(800);
    expect(consultas()).toHaveLength(1);
    // o botão Consultar tenta de novo
    await act(async () => { ($("[data-local-consultar-cnpj]") as unknown as HTMLButtonElement).click(); });
    await esperar();
    expect(consultas()).toHaveLength(2);
  });

  it("CNPJ com 14 dígitos e dígito verificador errado: não consulta", async () => {
    await abrirNovoLocal();
    await digitar($("[data-local-cnpj]"), "11.222.333/0001-82");
    await esperar(800);
    expect(consultas()).toEqual([]);
  });
});
