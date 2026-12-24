// @vitest-environment happy-dom
/**
 * NF-e de produto (PR3) — a tela de emitir, num DOM de verdade, com o servidor simulado no fetch:
 *  - orçamento: mostra destinatário, natureza e série escolhidas pelo servidor, itens com CFOP e CSOSN, total e o
 *    número que a nota vai levar; "Emitir" manda a origem e acompanha a situação (Atualizar situação → emitida, chave);
 *  - pendência: o botão fica apagado e cada pendência vem com o atalho para corrigir;
 *  - receita sem orçamento: os produtos escolhidos vão na proposta (o servidor refaz a tributação);
 *  - frete e transportadora opcionais: o frete vai na proposta; a transportadora fica recolhida até abrir;
 *  - com falha: o motivo legível e "Enviar de novo" (o mesmo número);
 *  - na aba Cobrança do orçamento: sem nota, o botão de emitir; com nota, a situação dela.
 * O seletor de cadastro é simulado (tem teste próprio).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/cadastros/seletor-cadastro", () => ({
  SeletorCadastro: (p: { valor: string; onChange: (v: string, item: unknown) => void }) =>
    createElement("input", { "data-seletor-produto": "", value: p.valor, onChange: (e: any) => p.onChange(e.target.value, { id: e.target.value, nome: "x", valorPadrao: "30.00" }) }),
}));

const PROPOSTA = {
  origem: { rotulo: "Orçamento ORC-001", link: "/orcamentos/orc1", linhasDaOrigem: true, valorReceita: null },
  notaExistente: null,
  destinatario: { id: "c1", nome: "Escola Técnica Exemplo (fictícia)", cpfCnpj: "11222333000181", uf: "SP", email: "financeiro@exemplo.com.br", indicadorIe: 9, orgaoPublico: false },
  naturezas: [{ id: "n1", nome: "Venda a contribuinte", tipo: "VENDA" }, { id: "n2", nome: "Venda a não contribuinte", tipo: "VENDA" }],
  naturezaId: "n2",
  series: [{ id: "s1", serie: 1, proximoNumero: 12, padrao: true }],
  serieId: "s1",
  itens: [{ produtoId: "p1", descricao: "Compressor rotativo (fictício)", quantidade: 1, valorUnitario: 1800, valorTotal: 1800, ncm: "8414.30.11", cfop: "5102", csosn: "102", regra: "Simples", pendencia: null }],
  valores: { valorProdutos: 1800, valorFrete: 0, valorDesconto: 0, valorTotal: 1800 },
  pendencias: [], avisos: [], informacoesComplementares: "Documento emitido por ME ou EPP optante pelo Simples Nacional.",
};
const NOTA = { id: "nf1", status: "PROCESSANDO", serie: 1, numero: 12, chave: null, protocolo: null, motivo: null, autorizadaEm: null, valorTotal: "1800.00", destNome: "Escola", tentativa: 0 };

let root: Root;
let caixa: HTMLDivElement;
let rotas: Record<string, { status: number; corpo: unknown }>;
let pedidos: { metodo: string; url: string; corpo: any }[];

beforeEach(() => {
  pedidos = [];
  rotas = { "POST /api/fiscal/nfe/proposta": { status: 200, corpo: PROPOSTA } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? "GET";
    pedidos.push({ metodo, url, corpo: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const r = rotas[`${metodo} ${url}`] ?? { status: 404, corpo: { erro: "rota não simulada" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function montar(tipo: "RECEITA" | "ORCAMENTO" = "ORCAMENTO") {
  const { EmitirNfe } = await import("@/components/fiscal/emitir-nfe");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(EmitirNfe, { origem: { tipo, id: tipo === "ORCAMENTO" ? "orc1" : "cr1" }, aberto: true, onFechar: () => {} })); });
  await esperar(30);
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(30); };
async function digitar(el: HTMLInputElement, valor: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const propostas = () => pedidos.filter((p) => p.url === "/api/fiscal/nfe/proposta");

describe("emitir a partir do orçamento", () => {
  it("mostra o que vai na nota e o número; emite e acompanha até emitida", async () => {
    await montar();
    expect(propostas()[0].corpo).toMatchObject({ origem: { tipo: "ORCAMENTO", id: "orc1" } });
    expect(propostas()[0].corpo.linhas).toBeUndefined();
    expect($("[data-homologacao]")?.textContent).toMatch(/Homologação/);
    expect($("[data-destinatario-nfe]")?.textContent).toMatch(/Escola Técnica Exemplo.*Não contribuinte/);
    expect(($("[data-campo=natureza]") as HTMLSelectElement).value).toBe("n2");
    expect($("[data-item-nfe='0']")?.textContent).toMatch(/CFOP 5102 · CSOSN 102/);
    expect($("[data-total-nfe]")?.textContent).toMatch(/1\.800,00/);
    const botao = $("[data-acao=emitir-nfe]") as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    expect(botao.textContent).toContain("nº 000.000.012");

    rotas["POST /api/fiscal/nfe"] = { status: 201, corpo: { nota: NOTA } };
    await clicar(botao);
    const envio = pedidos.find((p) => p.metodo === "POST" && p.url === "/api/fiscal/nfe")!;
    expect(envio.corpo).toMatchObject({ origem: { tipo: "ORCAMENTO", id: "orc1" }, naturezaId: "n2", serieId: "s1" });
    expect(envio.corpo).not.toHaveProperty("valorFrete"); // sem mexer no campo, vale o frete da venda
    expect($("[data-resultado-nfe]")?.getAttribute("data-resultado-nfe")).toBe("PROCESSANDO");
    expect($("[data-situacao-nfe]")?.textContent).toBe("Em transmissão");

    rotas["GET /api/fiscal/nfe/nf1"] = { status: 200, corpo: { nota: { ...NOTA, status: "CONCLUIDO", chave: "35261212345678000190550010000000121000000123" } } };
    await clicar($("[data-acao=consultar-nfe]"));
    expect($("[data-situacao-nfe]")?.textContent).toBe("Emitida");
    expect($("[data-chave-nfe]")?.textContent).toMatch(/3526 1212 3456/);
    expect($("[data-acao=consultar-nfe]")).toBeNull();
  });

  it("o desconto da venda chega preenchido e segue na emissão", async () => {
    rotas["POST /api/fiscal/nfe/proposta"].corpo = { ...PROPOSTA, valores: { ...PROPOSTA.valores, valorDesconto: 79.56, valorTotal: 1720.44 } };
    rotas["POST /api/fiscal/nfe"] = { status: 201, corpo: { nota: NOTA } };
    await montar();
    expect(propostas()[0].corpo).not.toHaveProperty("valorDesconto");
    await clicar($("[data-acao=emitir-nfe]"));
    expect(pedidos.find((p) => p.url === "/api/fiscal/nfe")!.corpo.valorDesconto).toBe(79.56);
  });

  it("com pendência: não emite e cada uma traz o atalho para corrigir", async () => {
    rotas["POST /api/fiscal/nfe/proposta"] = { status: 200, corpo: { ...PROPOSTA, pendencias: [
      { area: "tomador", texto: "Endereço do cliente: CEP.", link: "/clientes/c1/editar", rotuloLink: "Editar o cliente" },
      { area: "item", texto: "O produto Suporte está sem NCM.", link: "/configuracoes?aba=cadastros&secao=produtos&q=Suporte", rotuloLink: "Abrir o produto" },
    ] } };
    await montar();
    expect(($("[data-acao=emitir-nfe]") as HTMLButtonElement).disabled).toBe(true);
    const links = [...document.body.querySelectorAll("[data-pendencias-nfe] a")].map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([["Abrir o produto", "/configuracoes?aba=cadastros&secao=produtos&q=Suporte"]]);
    // 22/12: o que falta no cadastro do cliente se completa ali mesmo, sem sair da emissão
    expect(document.querySelector("[data-completar-cadastro], [data-completar-sem-permissao]")).not.toBeNull();
  });

  it("frete vai na proposta; a transportadora fica recolhida até abrir", async () => {
    await montar();
    expect($("[data-transporte-nfe]")).toBeNull();
    await clicar($("[data-acao=ver-transporte]"));
    expect($("[data-transporte-nfe]")).toBeTruthy();
    const sel = $("[data-campo=modalidade-frete]") as HTMLSelectElement;
    await act(async () => { sel.value = "0"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar(550);
    expect(propostas().at(-1)!.corpo.transporte).toMatchObject({ modalidadeFrete: 0 });
  });
});

describe("emitir a partir da receita sem orçamento", () => {
  it("os produtos escolhidos vão na proposta, com o preço do cadastro", async () => {
    rotas["POST /api/fiscal/nfe/proposta"] = { status: 200, corpo: { ...PROPOSTA, origem: { ...PROPOSTA.origem, rotulo: "Receita REC-1", linhasDaOrigem: false, valorReceita: 300 }, itens: [] } };
    await montar("RECEITA");
    expect($("[data-linha-nfe='0']")).toBeTruthy();
    await digitar($("[data-seletor-produto]") as HTMLInputElement, "pTubo");
    await esperar(550);
    expect(propostas().at(-1)!.corpo.linhas).toEqual([{ produtoId: "pTubo", quantidade: 1, valorUnitario: 30 }]);
    await clicar($("[data-acao=mais-produto]"));
    expect(document.body.querySelectorAll("[data-linha-nfe]")).toHaveLength(2);
  });
});

describe("nota com falha", () => {
  it("mostra o motivo e envia de novo", async () => {
    rotas["POST /api/fiscal/nfe/proposta"] = { status: 200, corpo: { ...PROPOSTA, notaExistente: { ...NOTA, status: "REJEITADO", motivo: "Falha na validação. Campos: destinatario.endereco.cep." } } };
    await montar();
    expect($("[data-motivo-nfe]")?.textContent).toMatch(/destinatario\.endereco\.cep/);
    expect($("[data-acao=emitir-nfe]")).toBeNull();
    rotas["POST /api/fiscal/nfe/nf1/reenviar"] = { status: 200, corpo: { nota: { ...NOTA, tentativa: 1 } } };
    await clicar($("[data-acao=reenviar-nfe]"));
    expect(pedidos.some((p) => p.metodo === "POST" && p.url === "/api/fiscal/nfe/nf1/reenviar")).toBe(true);
    expect($("[data-situacao-nfe]")?.textContent).toBe("Em transmissão");
  });
});

describe("na aba Cobrança do orçamento", () => {
  async function montarOrigem(extra: { daFatura?: boolean } = {}) {
    const { NfeDaOrigem } = await import("@/components/fiscal/emitir-nfe");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(NfeDaOrigem, { origem: { tipo: "ORCAMENTO", id: "orc1" }, ...extra })); });
    await esperar(30);
  }
  it("sem nota: o botão de emitir abre a tela", async () => {
    rotas["GET /api/fiscal/nfe?origem=ORCAMENTO&id=orc1"] = { status: 200, corpo: { notas: [] } };
    await montarOrigem();
    expect($("[data-nfe-vazio]")).toBeTruthy();
    await clicar($("[data-acao=abrir-emitir-nfe]"));
    expect($("[data-emitir-nfe=ORCAMENTO]")).toBeTruthy();
  });
  it("na fatura da venda de produtos: o Emitir nota do próximo passo abre a NF-e; fora dela, não", async () => {
    rotas["GET /api/fiscal/nfe?origem=ORCAMENTO&id=orc1"] = { status: 200, corpo: { notas: [] } };
    const pedir = async () => { await act(async () => { window.dispatchEvent(new Event("frivo:emitir-nfse")); }); await esperar(10); };
    await montarOrigem();
    await pedir();
    expect($("[data-emitir-nfe=ORCAMENTO]")).toBeFalsy();
    await act(async () => { root!.unmount(); });
    await montarOrigem({ daFatura: true });
    await pedir();
    expect($("[data-emitir-nfe=ORCAMENTO]")).toBeTruthy();
  });
  it("com nota emitida: a situação e sem botão de emitir", async () => {
    rotas["GET /api/fiscal/nfe?origem=ORCAMENTO&id=orc1"] = { status: 200, corpo: { notas: [{ ...NOTA, status: "CONCLUIDO", chave: "3526" }] } };
    await montarOrigem();
    expect($("[data-situacao-nfe]")?.textContent).toBe("Emitida");
    expect($("[data-acao=abrir-emitir-nfe]")).toBeNull();
  });
});
