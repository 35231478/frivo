// @vitest-environment happy-dom
/**
 * Varredura do operacional, Clientes (aba Dados):
 *  - CLI-01: o contato de compras carrega na edição e o salvar manda o que estava gravado (antes ia vazio e apagava);
 *  - CLI-04 (aprovado em 07/12): o Segmento volta ao formulário e aparece na ficha;
 *  - "Boleto único mensal" e "Reembolsa as despesas de campo" saem da tela; a edição não manda os dois campos e o
 *    esquema não os preenche com o padrão, então o valor gravado fica como está (sem UPDATE);
 *  - vocabulário (docs/vocabulario.md): a aba e a seção dos locais se chamam "Locais";
 *  - anotação 07/12 (C4): a tabela de preços sai do formulário (fica só em Tabelas de preços); o salvar não manda
 *    tabelaPrecoId e o esquema não o preenche, então a tabela ligada ao cliente fica como está.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { clienteSchema } from "@/lib/validations";
import { secoesDaFicha } from "@/lib/clientes/ficha";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ sp: new URLSearchParams() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {}, confirmar: async () => false }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.sp, usePathname: () => "/",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

let chamadas: { metodo: string; url: string; corpo?: any }[] = [];
let root: Root; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null | undefined) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); }
async function escolher(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await flush();
}

async function montar(props: Record<string, unknown>) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ClienteForm } = await import("@/components/forms/cliente-form");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ClienteForm, props as any) })); });
  await flush();
}

beforeEach(() => {
  nav.sp = new URLSearchParams(); chamadas = [];
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const metodo = (init?.method ?? "GET").toUpperCase();
    chamadas.push({ metodo, url: String(u), corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(String(u).includes("/historico") ? { eventos: [] } : {}), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

// Cliente fictício com o pedido exigido, contato de compras e os campos que saíram da tela ligados
const CLIENTE: any = {
  id: "cl9", nome: "Mercado Fictício Ltda", nomeFantasia: "Mercado Fictício", tipoPessoa: "JURIDICA", cpfCnpj: "11222333000181",
  ativo: true, statusFinanceiro: "ADIMPLENTE", logo: null, segmento: "COMERCIO",
  exigePcAntesNf: true, exigePedidoExecutar: false,
  comprasNome: "Rita Compras", comprasEmail: "compras@mercado.exemplo", comprasTelefone: "1133334444",
  boletoUnicoMensal: true, reembolsaDespesas: true, agrupaAdicionais: false,
  unidades: [], anexos: [], contatosCliente: [], unidadesInativas: [], contatosInativos: [], _count: { contratos: 0 },
};

describe("CLI-01: o contato de compras não se perde ao salvar", () => {
  it("abre preenchido na edição e o salvar manda o que estava gravado", async () => {
    await montar({ initialData: CLIENTE });
    const valor = (n: string) => ($(`[name="${n}"]`) as HTMLInputElement | null)?.value;
    expect(valor("comprasNome")).toBe("Rita Compras");
    expect(valor("comprasEmail")).toBe("compras@mercado.exemplo");
    expect(valor("comprasTelefone")).toBe("1133334444");
    await clicar($("[data-salvar-cliente]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/clientes/cl9");
    expect(put.corpo.comprasNome).toBe("Rita Compras");
    expect(put.corpo.comprasEmail).toBe("compras@mercado.exemplo");
    expect(put.corpo.comprasTelefone).toBe("1133334444");
  });
});

describe("o que saiu da tela não é apagado ao salvar", () => {
  it("a edição não manda Boleto único mensal nem Reembolsa as despesas de campo", async () => {
    await montar({ initialData: CLIENTE });
    expect(txt(caixa)).not.toContain("Boleto único mensal");
    expect(txt(caixa)).not.toContain("Reembolsa as despesas de campo");
    expect($("[data-reembolsa-despesas-cliente]")).toBeNull();
    await clicar($("[data-salvar-cliente]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect("boletoUnicoMensal" in put.corpo).toBe(false);
    expect("reembolsaDespesas" in put.corpo).toBe(false);
    // o que continua na tela segue indo
    expect(put.corpo.agrupaAdicionais).toBe(false);
    expect([put.corpo.exigePcAntesNf, put.corpo.exigePedidoExecutar]).toEqual([true, false]);
  });

  it("o esquema não preenche os dois com o padrão: sem o campo, o servidor não toca na coluna", () => {
    const base = { tipoPessoa: "JURIDICA", nome: "Mercado Fictício", cpfCnpj: "11222333000181" };
    const r = clienteSchema.parse(base);
    expect(r.boletoUnicoMensal).toBeUndefined();
    expect(r.reembolsaDespesas).toBeUndefined();
    // quem mandar o campo (uma integração antiga) ainda grava
    expect(clienteSchema.parse({ ...base, boletoUnicoMensal: true }).boletoUnicoMensal).toBe(true);
  });
});

describe("C4 (07/12): a tabela de preços fica só em Tabelas de preços", () => {
  it("o formulário não tem o seletor e salvar não manda tabelaPrecoId (a tabela ligada fica)", async () => {
    await montar({ initialData: { ...CLIENTE, tabelaPrecoId: "tab-hosp", tabelaPreco: { id: "tab-hosp", nome: "Hospitais", ativo: true } } });
    expect(txt(caixa)).not.toContain("Tabela de preços");
    expect(chamadas.some((c) => c.url.includes("tabelas-preco"))).toBe(false);
    await clicar($("[data-salvar-cliente]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/clientes/cl9");
    expect("tabelaPrecoId" in put.corpo).toBe(false);
  });

  it("o esquema não preenche tabelaPrecoId: sem o campo, o servidor não toca no vínculo", () => {
    const base = { tipoPessoa: "JURIDICA", nome: "Mercado Fictício", cpfCnpj: "11222333000181" };
    expect("tabelaPrecoId" in clienteSchema.parse(base)).toBe(false);
    // quem mandar o campo ainda grava ("" e null = sem tabela)
    expect(clienteSchema.parse({ ...base, tabelaPrecoId: "tab-hosp" }).tabelaPrecoId).toBe("tab-hosp");
    expect(clienteSchema.parse({ ...base, tabelaPrecoId: "" }).tabelaPrecoId).toBeNull();
    expect(clienteSchema.parse({ ...base, tabelaPrecoId: null }).tabelaPrecoId).toBeNull();
  });
});

describe("CLI-04: o Segmento volta ao cliente", () => {
  it("o seletor traz o gravado e manda o escolhido; \"Sem segmento\" vira nulo", async () => {
    await montar({ initialData: CLIENTE });
    const sel = $<HTMLSelectElement>("[data-segmento-cliente]")!;
    expect(sel.value).toBe("COMERCIO");
    expect([...sel.options].map((o) => o.textContent)).toEqual(expect.arrayContaining(["Sem segmento", "Comércio", "Saúde", "Indústria"]));
    await escolher(sel, "SAUDE");
    await clicar($("[data-salvar-cliente]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo.segmento).toBe("SAUDE");
    expect(clienteSchema.parse({ tipoPessoa: "JURIDICA", nome: "Mercado", cpfCnpj: "11222333000181", segmento: "" }).segmento).toBeNull();
  });

  it("a ficha mostra o Segmento em Comercial", () => {
    const comercial = secoesDaFicha({ nome: "Mercado", segmento: "COMERCIO" }).find((s) => s.id === "comercial")!;
    expect(comercial.linhas[0]).toEqual({ rotulo: "Segmento", valor: "Comércio" });
  });
});

describe("vocabulário: Locais", () => {
  it("a aba e a seção dos locais se chamam Locais (o ?aba=enderecos dos links antigos continua abrindo)", async () => {
    await montar({ initialData: CLIENTE, abaInicial: "enderecos" });
    expect(txt($('[data-aba="enderecos"]'))).toBe("Locais");
    expect($('[data-aba="enderecos"]')!.getAttribute("aria-selected")).toBe("true");
    expect($$("h3").map(txt)).toContain("Locais");
    expect(txt(caixa)).not.toMatch(/Locais de atendimento|Endereços/);
  });
});
