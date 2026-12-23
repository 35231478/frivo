// @vitest-environment happy-dom
/**
 * FRIVO IA, FASE 2 (PR4) — anexar o documento no chat da Frivo IA, num DOM de verdade:
 *  - o clipe só para quem pode criar conta a pagar (Financeiro › fluxo de caixa) e com o Financeiro ligado;
 *  - o arquivo vai para a MESMA leitura do Ler documento (/api/contas-pagar/ler-documento), nunca para o chat da IA;
 *  - a resposta é um cartão com o que foi lido (o que faltou diz "não encontrado"), os avisos (duplicidade) e o
 *    "Abrir na Nova despesa", que leva a leitura guardada na aba; nada é gravado; sem cara de IA nos textos;
 *  - o documento não entra no histórico mandado ao chat; a conversa guardada na aba traz o cartão de volta.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import { camposDaLeitura, lerXmlNfeDespesa, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { documentoPendente } from "@/components/financeiro/lancamento/documento-pendente";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const XML_4521 = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4521-frigelar.xml"), "utf8");
const DUP = { tipo: "conta", id: "cp-velha", numero: "CP-0041", descricao: "NF-e 4521 · Frigelar", vencimento: "2026-11-14", valor: 583.1, motivo: "chave" };
const completa = (l: LeituraDocumento, fornecedor: { id: string; nome: string; ativo: boolean } | null, extra: Record<string, unknown> = {}) =>
  ({ leitura: l, ...camposDaLeitura(l), conferir: ["valor", "vencimento"], fornecedor, categoria: null, duplicadas: [], avisos: [], ...extra });

let caixa: HTMLDivElement; let root: Root;
let leitura: { status: number; corpo: unknown };
const chamadas: { url: string; corpo: any }[] = [];
beforeEach(() => {
  window.sessionStorage.clear();
  chamadas.length = 0;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  leitura = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }) };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, corpo: init.body instanceof FormData ? init.body : init.body ? JSON.parse(String(init.body)) : null });
    const r = url === "/api/contas-pagar/ler-documento" ? leitura : { status: 200, corpo: { resposta: "Tudo certo.", ferramentas: [], listas: [] } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar({ permissoes = permissoesTotais(), desligados = [] as string[], props = {} as Record<string, unknown> } = {}) {
  await act(async () => {
    root.render(createElement(ModulosProvider, { desligados, children:
      createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children:
        createElement(ConversaFrivoIA, { pagina: true, guardarEm: "frivo-ia:u1", estado: { disponivel: true, ferramentas: ["resumo_financeiro"] }, sugestoes: [], ...props }) }) }));
  });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function anexar(conteudo: string, nome: string, tipo = "text/xml") {
  const input = $<HTMLInputElement>("[data-arquivo-conversa]")!;
  Object.defineProperty(input, "files", { value: [new File([conteudo], nome, { type: tipo })], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}

describe("Chat da Frivo IA: anexar documento", () => {
  it("sem a permissão de criar conta a pagar, ou com o Financeiro desligado: sem o clipe", async () => {
    await montar({ permissoes: permissoesVazias() });
    expect($("[data-anexar-documento]")).toBeNull();
    expect($("[data-dica-anexar]")).toBeNull();
    act(() => root.unmount()); root = createRoot(caixa);
    await montar({ desligados: ["financeiro"] });
    expect($("[data-anexar-documento]")).toBeNull();
  });

  it("com a permissão: o clipe e uma dica curta; o arquivo vai para a leitura do documento, não para o chat", async () => {
    await montar();
    expect($("[data-anexar-documento]")!.getAttribute("aria-label")).toBe("Anexar nota, boleto ou recibo");
    expect($<HTMLInputElement>("[data-arquivo-conversa]")!.accept).toBe(".xml,text/xml,application/xml,image/*,application/pdf");
    expect(txt($("[data-dica-anexar]"))).toContain("anexe a nota fiscal, o boleto, o recibo ou o XML da NF-e");
    await anexar(XML_4521, "nfe-4521.xml");
    expect(chamadas.map((c) => c.url)).toEqual(["/api/contas-pagar/ler-documento"]);
    expect(((chamadas[0].corpo as FormData).get("arquivo") as File).name).toBe("nfe-4521.xml");
    expect(txt($("[data-anexo-conversa]"))).toBe("nfe-4521.xml");
  });

  it("o cartão: o que foi lido, o aviso de duplicidade e o 'Abrir na Nova despesa' com a leitura guardada na aba", async () => {
    leitura = { status: 200, corpo: completa(lerXmlNfeDespesa(XML_4521), { id: "f1", nome: "Frigelar", ativo: true }, {
      categoria: { id: "cat1", nome: "Materiais e peças", vezes: 2, de: 2 }, duplicadas: [DUP],
    }) };
    await montar();
    await anexar(XML_4521, "nfe-4521.xml");
    const cartao = $("[data-documento-lido]")!;
    const linhas = [...cartao.querySelectorAll("li")].map((li) => txt(li).replace(/\s/g, " "));
    expect(txt(cartao.querySelector("p"))).toBe("NF-e 4521 · Frigelar");
    expect(linhas).toEqual(["Valor: R$ 1.749,30", "Vencimento: 14/11/2026 · 3 parcelas", "Emissão: 15/10/2026", "Categoria sugerida: Materiais e peças"]);
    expect(txt(cartao.querySelector("[data-aviso-documento]"))).toBe("Esta NF-e já foi lançada em outra conta.");
    const abrir = cartao.querySelector<HTMLAnchorElement>("[data-abrir-nova-despesa]")!;
    expect(txt(abrir)).toBe("Abrir na Nova despesa");
    const id = new URL(abrir.href, "http://x").searchParams.get("documento");
    expect(abrir.getAttribute("href")).toBe(`/financeiro/contas-pagar/nova?documento=${id}`);
    const guardado = documentoPendente(id)!;
    expect(guardado.leitura!.leitura.chaveNfe).toBe("35261011222333000181550010000045211000045217");
    expect(guardado.arquivo!.name).toBe("nfe-4521.xml");
    expect(txt(cartao)).toContain("Nada é gravado antes do Salvar.");
    // Sem cara de IA
    expect(txt(caixa)).not.toMatch(/\bIA\b|intelig|lido pela/i);
  });

  it("fornecedor não cadastrado e valor que o documento não trouxe: dito como faltou, nunca inventado", async () => {
    const l = { ...lerXmlNfeDespesa(XML_4521), valor: null, vencimento: null, parcelas: [] };
    leitura = { status: 200, corpo: completa(l, null) };
    await montar();
    await anexar(XML_4521, "nfe-4521.xml");
    const linhas = [...$("[data-documento-lido]")!.querySelectorAll("li")].map((li) => txt(li));
    expect(linhas).toContain("Valor: não encontrado");
    expect(linhas).toContain("Vencimento: não encontrado");
    expect(linhas).toContain("Fornecedor não cadastrado (11.222.333/0001-81): o cadastro vem preenchido.");
  });

  it("a leitura falhou: a mensagem da rota numa bolha de erro e nenhum cartão", async () => {
    leitura = { status: 422, corpo: { erro: "Não foi possível ler este documento. Tente outra foto ou preencha à mão." } };
    await montar();
    await anexar("x", "foto.jpg", "image/jpeg");
    expect(txt(caixa)).toContain("Não foi possível ler este documento. Tente outra foto ou preencha à mão.");
    expect($("[data-documento-lido]")).toBeNull();
  });

  it("o documento não entra no histórico da próxima pergunta ao chat", async () => {
    await montar();
    await anexar(XML_4521, "nfe-4521.xml");
    const campo = $<HTMLTextAreaElement>("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, "Como está o contas a pagar?");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { $<HTMLFormElement>("form")!.requestSubmit(); });
    await esperar();
    const chat = chamadas.find((c) => c.url === "/api/ia/chat")!;
    expect(chat.corpo).toEqual({ pergunta: "Como está o contas a pagar?", historico: [] });
  });

  it("a conversa guardada na aba traz o cartão; leitura que não está mais na memória pede o arquivo de novo", async () => {
    await montar();
    await anexar(XML_4521, "nfe-4521.xml");
    act(() => root.unmount()); root = createRoot(caixa);
    await montar();
    expect($("[data-abrir-nova-despesa]")).not.toBeNull();
    // Recarregou a página: a conversa volta, a leitura não (a memória da aba foi junto)
    const guardada = JSON.parse(window.sessionStorage.getItem("frivo-ia:u1")!);
    guardada[1].documento.id = "de-antes-de-recarregar";
    // E um cartão torto (mexido à mão) fica só como texto
    guardada.push({ papel: "assistente", texto: "Cartão torto", documento: { id: "x", titulo: 1, linhas: "nada", avisos: [] } });
    window.sessionStorage.setItem("frivo-ia:u1", JSON.stringify(guardada));
    act(() => root.unmount()); root = createRoot(caixa);
    await montar();
    expect($("[data-abrir-nova-despesa]")).toBeNull();
    expect(txt($("[data-documento-expirado]"))).toBe("Para abrir na Nova despesa, anexe o arquivo de novo.");
    expect(caixa.querySelectorAll("[data-documento-lido]")).toHaveLength(1);
    expect(txt(caixa)).toContain("Cartão torto");
  });
});
