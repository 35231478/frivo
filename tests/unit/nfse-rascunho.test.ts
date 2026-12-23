// @vitest-environment happy-dom
/**
 * EDITOR DA NOTA (Frente F, item 3b): o rascunho da emissão da NFS-e na janela "Emitir NFS-e".
 *  - ao abrir, o texto do rascunho salvo entra no lugar do sugerido, com a linha "Rascunho salvo em … por …";
 *  - "Salvar rascunho" manda as descrições de todas as notas (só guarda: o "Emitir" continua igual);
 *  - "Descartar rascunho" apaga e volta ao texto sugerido;
 *  - sem nota a emitir, não há "Salvar rascunho";
 *  - limparDiscriminacoes: só as chaves que a medição tem hoje, só texto, sem o que é igual ao sugerido.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";
import { fraseRascunho, limparDiscriminacoes } from "@/lib/nfse/rascunho";
import { instanteBR } from "@/lib/fuso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal"] });
const grupo = (chave: string, discriminacao: string) => ({
  chave, rotulo: "Código 140101 (LC 116 14.01)", codigoLc116: "14.01", codigoTributacao: "140101", aliquota: 5, retido: false,
  valorServicos: 100, valorDesconto: 0, discriminacao, locais: ["Goiânia/GO"],
  itens: [{ id: `i-${chave}`, descricao: "Manutenção", quantidade: 1, valorTotal: 100, desconto: 0 }],
});
const PREVIA = {
  medicao: { id: "m1", numero: "MED-1", status: "PC_RECEBIDO" }, ambiente: "HOMOLOGACAO", ambienteLabel: "Homologação (testes)",
  tomador: { nome: "Rede Exemplo", cpfCnpj: "11222333000181", email: "nf@rede.com", emails: ["nf@rede.com", "copia@rede.com"] }, pendencias: [], itensSemServico: [], jaEmNota: 0, produtos: { quantidade: 0, valor: 0 },
  grupos: [grupo("g1", "Manutenção preventiva"), grupo("g2", "Instalação")],
};
/** O ano corrente: a frase só esconde o ano quando é o de hoje, e um ano fixo aqui falharia a partir de janeiro */
const ANO = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date()));
const RASCUNHO = { discriminacoes: { g1: "Manutenção de dezembro | Bloco A" }, emails: ["dir@rede.com"], atualizadoEm: instanteBR(ANO, 11, 22, 14, 50).toISOString(), por: "Marina Souza" };

let previa: any; let rascunho: any; let chamadas: { url: string; metodo: string; corpo: any }[];
let root: Root; let caixa: HTMLDivElement;
beforeEach(() => {
  previa = PREVIA; rascunho = RASCUNHO; chamadas = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(url, "http://localhost");
    const metodo = init?.method ?? "GET";
    chamadas.push({ url: `${u.pathname}${u.search}`, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
    if (u.pathname === "/api/fiscal/notas") return json({ medicaoId: "m1", podeEmitir: true, notas: [], previa, rascunho });
    if (u.pathname === "/api/fiscal/notas/rascunho" && metodo === "PUT") {
      return json({ rascunho: { discriminacoes: JSON.parse(String(init!.body)).discriminacoes, atualizadoEm: instanteBR(ANO, 11, 22, 15, 5).toISOString(), por: "Marina Souza" } });
    }
    if (u.pathname === "/api/fiscal/notas/rascunho" && metodo === "DELETE") return json({ ok: true });
    return json([]);
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (e: Element | null) => { await act(async () => { (e as HTMLElement).click(); }); await esperar(); };

async function abrir() {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { EmitirNfseModal } = await import("@/components/fiscal/nfse-notas");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: FISCAL, children: createElement(EmitirNfseModal, { medicaoId: "m1", origem: "MEDICAO", onFechar: () => {}, onEmitido: () => {} }) }));
  });
  await esperar();
}

describe("Emitir NFS-e: rascunho", () => {
  it("abre com o texto e os e-mails do rascunho no lugar dos sugeridos e diz quando e quem salvou", async () => {
    await abrir();
    expect([...document.querySelectorAll("[data-emails-nota] [data-chip]")].map((c) => c.getAttribute("data-chip"))).toEqual(["dir@rede.com"]);
    expect($<HTMLTextAreaElement>('[data-discriminacao="g1"]')!.value).toBe("Manutenção de dezembro | Bloco A");
    expect($<HTMLTextAreaElement>('[data-discriminacao="g2"]')!.value).toBe("Instalação");
    expect(txt($("[data-rascunho-salvo] span"))).toBe("Rascunho salvo em 22/12 às 14:50 por Marina");
    expect(txt($("[data-acao=\"descartar-rascunho\"]"))).toBe("Descartar rascunho");
  });

  it("Salvar rascunho manda as descrições das duas notas (e não emite)", async () => {
    await abrir();
    const ta = $<HTMLTextAreaElement>('[data-discriminacao="g2"]')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(ta, "Instalação do split | Sala 2");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar($('[data-acao="salvar-rascunho"]'));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/fiscal/notas/rascunho");
    expect(put.corpo).toEqual({ medicaoId: "m1", discriminacoes: { g1: "Manutenção de dezembro | Bloco A", g2: "Instalação do split | Sala 2" }, emails: ["dir@rede.com"] });
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
    expect(txt($("[data-rascunho-salvo]"))).toContain("Rascunho salvo em 22/12 às 15:05");
  });

  it("Descartar rascunho apaga e volta ao texto sugerido", async () => {
    await abrir();
    await clicar($('[data-acao="descartar-rascunho"]'));
    expect(chamadas.find((c) => c.metodo === "DELETE")!.url).toBe("/api/fiscal/notas/rascunho?medicaoId=m1");
    expect($<HTMLTextAreaElement>('[data-discriminacao="g1"]')!.value).toBe("Manutenção preventiva");
    expect($("[data-rascunho-salvo]")).toBeNull();
    // os e-mails voltam aos sugeridos do cliente
    expect([...document.querySelectorAll("[data-emails-nota] [data-chip]")].map((c) => c.getAttribute("data-chip"))).toEqual(["nf@rede.com", "copia@rede.com"]);
  });

  it("sem rascunho, nenhuma linha e os e-mails sugeridos; sem nota a emitir, nenhum Salvar rascunho", async () => {
    rascunho = null;
    await abrir();
    expect($("[data-rascunho-salvo]")).toBeNull();
    expect([...document.querySelectorAll("[data-emails-nota] [data-chip]")].map((c) => c.getAttribute("data-chip"))).toEqual(["nf@rede.com", "copia@rede.com"]);
    expect(txt($("[data-email-nota]"))).toContain("nf@rede.com");
    // o Emitir manda os e-mails junto
    previa = { ...PREVIA };
    expect($('[data-acao="salvar-rascunho"]')).not.toBeNull();
    act(() => root.unmount()); caixa.remove();
    previa = { ...PREVIA, grupos: [] };
    await abrir();
    expect($('[data-acao="salvar-rascunho"]')).toBeNull();
  });
});

describe("Emitir NFS-e: NBS e deduções preparados e desligados", () => {
  it("os dois campos aparecem vazios, com o aviso de que estão desligados", async () => {
    await abrir();
    const nbs = [...document.querySelectorAll('[data-campo-desligado="nbs"]')].map(txt);
    const ded = [...document.querySelectorAll('[data-campo-desligado="deducoes"]')].map(txt);
    expect(nbs).toEqual(["NBS— Desligado: falta validar com o contador.", "NBS— Desligado: falta validar com o contador."].map((t) => t.replace("— ", "—")));
    expect(ded).toEqual(["DeduçõesR$ 0,00Desligado: falta validar com o contador.", "DeduçõesR$ 0,00Desligado: falta validar com o contador."].map((t) => t.replace(/\u00a0/g, " ")));
  });
});

describe("limparDiscriminacoes e fraseRascunho", () => {
  const grupos = [{ chave: "g1", discriminacao: "Sugerido 1" }, { chave: "g2", discriminacao: "Sugerido 2" }];
  it("fica só o que é texto, das chaves de hoje, e diferente do sugerido", () => {
    expect(limparDiscriminacoes({ g1: "Meu texto", g2: "Sugerido 2", g3: "De um grupo que saiu", g4: 12 }, grupos)).toEqual({ g1: "Meu texto" });
    expect(limparDiscriminacoes(null, grupos)).toEqual({});
    expect(limparDiscriminacoes(["x"], grupos)).toEqual({});
  });
  it("a frase mostra o ano só quando é outro; sem quem salvou, sem o nome", () => {
    const agora = instanteBR(2026, 11, 22);
    expect(fraseRascunho({ atualizadoEm: instanteBR(2026, 0, 5, 9, 3).toISOString(), por: "Ana Lima" }, agora)).toBe("Rascunho salvo em 05/01 às 09:03 por Ana");
    expect(fraseRascunho({ atualizadoEm: instanteBR(2025, 11, 30, 18, 0).toISOString(), por: null }, agora)).toBe("Rascunho salvo em 30/12/2025 às 18:00");
  });
});
