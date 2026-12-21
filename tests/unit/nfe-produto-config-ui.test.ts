// @vitest-environment happy-dom
/**
 * NF-e de produto (PR1) — a tela de Configurações › NF-e de produto, num DOM de verdade:
 *  - três abas: naturezas e regras abrem o cadastro padrão de cada uma; a lista de regras diz para que a regra vale;
 *  - "Conferir regra": o botão só liga com produto e natureza; manda o destino; mostra CFOP, CSOSN, PIS, COFINS e IBS/CBS;
 *  - o motivo da recusa vem com o atalho: "Abrir o produto" (sem NCM) ou "Abrir as regras fiscais" (nenhuma serve).
 * O cadastro padrão e o seletor são simulados (têm testes próprios); aqui vale o que a tela faz com eles.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const vistos = vi.hoisted(() => ({ cadastros: [] as { entidade: string; celula?: (c: string, i: any) => unknown }[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/cadastros/cadastro-padrao", () => ({
  CadastroPadrao: (p: { entidade: string; celula?: (c: string, i: any) => unknown }) => {
    vistos.cadastros.push(p);
    return createElement("div", { "data-cadastro": p.entidade });
  },
}));
vi.mock("@/components/cadastros/seletor-cadastro", () => ({
  SeletorCadastro: (p: { id: string; valor: string; onChange: (v: string) => void }) =>
    createElement("input", { id: p.id, "data-seletor": p.id, value: p.valor, onChange: (e: any) => p.onChange(e.target.value) }),
}));

let root: Root;
let caixa: HTMLDivElement;
let resposta: { status: number; corpo: unknown };
const urls: string[] = [];

beforeEach(() => {
  urls.length = 0;
  vistos.cadastros.length = 0;
  resposta = { status: 200, corpo: {} };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar() {
  const { NfeProdutoConfig } = await import("@/components/fiscal/nfe-produto-config");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(NfeProdutoConfig, { podeEditar: true })); });
}
const aba = (id: string) => caixa.querySelector(`[data-aba="${id}"]`) as HTMLButtonElement;
const clicar = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
/** O valor muda como na digitação (o React lê o evento "input") */
async function escolher(id: string, valor: string) {
  const el = caixa.querySelector(`#${id}`) as HTMLInputElement | HTMLSelectElement;
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe("Configurações › NF-e de produto", () => {
  it("as abas abrem o cadastro de naturezas e o de regras; a regra diz para que vale", async () => {
    await montar();
    expect(caixa.querySelector('[data-cadastro="naturezas-operacao"]')).toBeTruthy();
    await clicar(aba("regras"));
    expect(caixa.querySelector('[data-cadastro="regras-fiscais"]')).toBeTruthy();
    const celula = vistos.cadastros.find((c) => c.entidade === "regras-fiscais")!.celula!;
    const texto = (v: unknown) => { const d = document.createElement("div"); const r = createRoot(d); act(() => r.render(v as any)); const t = d.textContent; act(() => r.unmount()); return t; };
    expect(texto(celula("produto", { produto: { nome: "Split 12.000 (fictício)" } }))).toBe("Split 12.000 (fictício)");
    expect(texto(celula("produto", { ncm: "84151011" }))).toBe("NCM 8415.10.11");
    expect(texto(celula("produto", { ncm: "8415" }))).toBe("NCM 8415…");
    expect(texto(celula("produto", {}))).toBe("Todos os produtos");
    expect(texto(celula("natureza", {}))).toBe("Todas");
    expect(celula("csosn", {})).toBeUndefined();
  });

  it("Conferir: liga com produto e natureza, manda o destino e mostra o que a nota leva", async () => {
    await montar();
    await clicar(aba("conferir"));
    const botao = caixa.querySelector("[data-conferir]") as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    await escolher("conferir-produto", "pSplit");
    await escolher("conferir-natureza", "nNao");
    await escolher("conferir-destino", "fora");
    expect(botao.disabled).toBe(false);
    resposta = { status: 200, corpo: {
      produto: { nome: "Split (fictício)", ncm: "84151011" }, natureza: { nome: "Venda a não contribuinte" },
      tributacao: { regra: { id: "r1", nome: "Ar-condicionado" }, cfop: "6108", csosn: "101", aliquotaCreditoSn: 1.25, cstPis: "49", cstCofins: "49", ibscbsClassTrib: null, observacao: "Texto da regra" },
    } };
    await clicar(botao);
    await esperar();
    expect(urls[0]).toBe("/api/fiscal/nfe-regra?produtoId=pSplit&naturezaId=nNao&destino=fora");
    const valor = (r: string) => caixa.querySelector(`[data-valor="${r}"]`)?.textContent;
    expect(valor("Regra que vale")).toBe("Ar-condicionado");
    expect(valor("CFOP")).toBe("6108");
    expect(valor("CSOSN")).toBe("101 – Tributada com permissão de crédito");
    expect(valor("Crédito de ICMS")).toBe("1,25%");
    expect(valor("PIS")).toBe("49 – Outras operações de saída");
    expect(valor("IBS/CBS")).toBe("Padrão da empresa");
    expect(valor("NCM do produto")).toBe("8415.10.11");
    expect(valor("Observação na nota")).toBe("Texto da regra");
  });

  it("sem NCM: o motivo e o atalho para abrir o produto", async () => {
    await montar();
    await clicar(aba("conferir"));
    await escolher("conferir-produto", "pCap");
    await escolher("conferir-natureza", "nVenda");
    resposta = { status: 422, corpo: { erro: "O produto Capacitor (fictício) está sem NCM. Preencha nos dados fiscais do produto.", corrigir: "produto", produtoNome: "Capacitor (fictício)" } };
    await clicar(caixa.querySelector("[data-conferir]")!);
    await esperar();
    expect(caixa.querySelector("[data-conferir-erro]")?.textContent).toMatch(/sem NCM/);
    const link = caixa.querySelector('[data-corrigir="produto"]') as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/configuracoes?aba=operacao&secao=produtos&q=Capacitor%20(fict%C3%ADcio)");
    expect(caixa.querySelector('[data-corrigir="regra"]')).toBeNull();
  });

  it("nenhuma regra serve: o atalho leva para a aba de regras", async () => {
    await montar();
    await clicar(aba("conferir"));
    await escolher("conferir-produto", "pCap");
    await escolher("conferir-natureza", "nVenda");
    resposta = { status: 422, corpo: { erro: "Nenhuma regra fiscal serve para Capacitor (fictício) (NCM 8532.25.90) em Venda a contribuinte. Crie uma em Regras fiscais.", corrigir: "regra" } };
    await clicar(caixa.querySelector("[data-conferir]")!);
    await esperar();
    await clicar(caixa.querySelector('[data-corrigir="regra"]')!);
    expect(caixa.querySelector('[data-cadastro="regras-fiscais"]')).toBeTruthy();
  });

  it("PR2 › Série e numeração: o aviso de homologação e a lista de séries com número, ambiente e padrão", async () => {
    await montar();
    await clicar(aba("series"));
    expect(caixa.querySelector('[data-cadastro="series-nfe"]')).toBeTruthy();
    const aviso = caixa.querySelector("[data-ambiente-nfe]")!.textContent!;
    expect(aviso).toContain("Ambiente: Homologação (teste)");
    expect(aviso).toContain("só a homologação está liberada");
    const celula = vistos.cadastros.find((c) => c.entidade === "series-nfe")!.celula!;
    const texto = (v: unknown) => { const d = document.createElement("div"); const r = createRoot(d); act(() => r.render(v as any)); const t = d.textContent; act(() => r.unmount()); return t; };
    expect(texto(celula("proximoNumero", { proximoNumero: 1234 }))).toBe("000.001.234");
    expect(texto(celula("ambiente", { ambiente: "HOMOLOGACAO" }))).toBe("Homologação");
    expect(texto(celula("ambiente", { ambiente: "PRODUCAO" }))).toBe("Produção");
    expect(texto(celula("padrao", { padrao: true }))).toBe("Padrão");
    expect(texto(celula("padrao", { padrao: false }))).toBe("–");
    expect(celula("serie", {})).toBeUndefined();
    // os textos da aba também são curtos
    const w = document.createTreeWalker(caixa, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.textContent!.trim();
      if (t) { expect(t.length, t).toBeLessThan(110); expect(t).not.toMatch(/!|\bvocê\b|\p{Extended_Pictographic}/u); }
    }
  });

  it("os textos da tela: curtos, sem exclamação, sem emoji", async () => {
    await montar();
    await clicar(aba("conferir"));
    const textos: string[] = [];
    const w = document.createTreeWalker(caixa, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent?.trim()) textos.push(n.textContent.trim());
    expect(textos.length).toBeGreaterThan(5);
    for (const t of textos) {
      expect(t.length, t).toBeLessThan(110);
      expect(t).not.toMatch(/!|\bvocê\b|\p{Extended_Pictographic}/u);
    }
  });
});
