// @vitest-environment happy-dom
/**
 * DADOS FISCAIS (22/12), num DOM de verdade com o fetch falso:
 *  - BlocosNotas: alertas no topo e um bloco por tipo de nota, uma linha por função com o status e o botão;
 *  - PassoAPassoCidade: sem código, pede o código; com 7 dígitos, lê /api/fiscal/cidade e mostra cada passo com o
 *    estado; "Atualizar" lê de novo; o erro do servidor (503: emissor desligado) aparece no lugar; trocar a versão
 *    (depois de salvar) refaz a leitura.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { blocosDasNotas } from "@/lib/nfse/cidade";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: any) => createElement("a", { href, ...r }, children) }));

let root: Root;
let caixa: HTMLDivElement;
let resposta: { status: number; corpo: unknown };
const urls: string[] = [];

const GOIANIA = {
  codigo: "5208707", cidade: { nome: "Goiânia", uf: "GO" }, via: "NACIONAL", rotuloVia: "Padrão Nacional", completo: false,
  passos: [
    { id: "atendida", estado: "feito", titulo: "Cidade atendida pelo emissor", texto: "Goiânia/GO emite pelo Padrão Nacional." },
    { id: "certificado", estado: "falta", titulo: "Certificado digital A1", texto: "Envie o arquivo." },
    { id: "prefeitura", estado: "info", titulo: "Login da prefeitura", texto: "Não é preciso." },
  ],
};

beforeEach(() => {
  urls.length = 0;
  resposta = { status: 200, corpo: GOIANIA };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => { urls.push(String(url)); return new Response(JSON.stringify(resposta.corpo), { status: resposta.status }); }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.removeChild(caixa);
  vi.unstubAllGlobals();
});

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 20)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];

describe("BlocosNotas", () => {
  it("alerta do certificado vencido, blocos com uma linha por função, status e botão para corrigir", async () => {
    const { BlocosNotas } = await import("@/components/fiscal/status-tipos-nota");
    const r = blocosDasNotas({
      emitente: { status: "ERRO", pendencias: [], ultimoErro: "CNPJ recusado" },
      certificado: { validoAte: "2026-12-19T00:00:00.000Z", dias: -3, vencido: true, vencendo: false },
      aviso: { ativo: false, registradoEm: null, erro: null, desatualizado: false },
      nfe: { inscricaoEstadual: true, naturezas: 1, regras: 1, produtosSemNcm: 0 }, hrefNfe: "/configuracoes?secao=nfe-produto",
    });
    await act(async () => { root.render(createElement(BlocosNotas, r)); });
    expect($$("[data-alerta-nota]").map((a) => a.dataset.alertaNota)).toEqual(["certificado-vencido", "emissor-recusou"]);
    expect($("[data-acao-alerta=certificado-vencido]")!.getAttribute("href")).toBe("#certificado-a1");
    expect($$("[data-tipo-nota]").map((b) => b.dataset.tipoNota)).toEqual(["NFSE", "NFE"]);
    expect($$("[data-linha-nota]").map((l) => [l.dataset.linhaNota, l.querySelector("[data-estado-linha]")!.textContent])).toEqual([
      ["emissao-nfse", "Recusado"], ["certificado", "Vencido"], ["aviso", "Desconfigurado"], ["emissao-nfe", "Em teste"], ["regras-nfe", "Configurado"],
    ]);
    expect($("[data-acao-linha=emissao-nfse]")!.textContent).toBe("Corrigir");
    expect($("[data-acao-linha=emissao-nfse]")!.getAttribute("href")).toBe("#emitente-nfse");
    expect($("[data-acao-linha=regras-nfe]")!.getAttribute("href")).toBe("/configuracoes?secao=nfe-produto");
    expect($("[data-acao-linha=emissao-nfe]")!.getAttribute("href")).toBe("/financeiro/notas-fiscais?tipo=nfe");
  });
});

describe("PassoAPassoCidade", () => {
  const montar = async (props: { codigo: string | null; versao: string; nomeInicial?: string | null }) => {
    const { PassoAPassoCidade } = await import("@/components/fiscal/passo-a-passo-cidade");
    await act(async () => { root.render(createElement(PassoAPassoCidade, props)); });
    await esperar();
  };

  it("sem código de 7 dígitos: não consulta o emissor", async () => {
    await montar({ codigo: "52087", versao: "1" });
    expect(urls).toEqual([]);
    expect($$("[data-passo]")).toHaveLength(0);
  });

  it("com o código: título com a cidade, a via e cada passo com o estado", async () => {
    await montar({ codigo: "5208707", versao: "1", nomeInicial: "Goiânia/GO" });
    expect(urls).toEqual(["/api/fiscal/cidade?codigo=5208707"]);
    expect($("[data-titulo-cidade]")!.textContent).toBe("Passo a passo de Goiânia/GO");
    expect($("[data-via-cidade]")!.textContent).toContain("Padrão Nacional");
    expect($$("[data-passo]").map((p) => [p.dataset.passo, p.dataset.estadoPasso])).toEqual([["atendida", "feito"], ["certificado", "falta"], ["prefeitura", "info"]]);
    expect($("[data-cidade-completa]")).toBeNull();
  });

  it("Atualizar consulta de novo; trocar a versão (salvou) também; tudo feito mostra a frase de completo", async () => {
    await montar({ codigo: "5208707", versao: "1" });
    await act(async () => { $("[data-atualizar-cidade]")!.click(); });
    await esperar();
    expect(urls).toHaveLength(2);
    resposta = { status: 200, corpo: { ...GOIANIA, completo: true, passos: GOIANIA.passos.map((p) => ({ ...p, estado: p.estado === "falta" ? "feito" : p.estado })) } };
    await montar({ codigo: "5208707", versao: "2" });
    expect(urls).toHaveLength(3);
    expect($("[data-cidade-completa]")).not.toBeNull();
  });

  it("erro do servidor (emissor desligado): a mensagem no lugar dos passos", async () => {
    resposta = { status: 503, corpo: { erro: "O passo a passo da cidade aparece quando o emissor de NFS-e estiver ligado. Fale com o suporte do Frivo." } };
    await montar({ codigo: "5208707", versao: "1", nomeInicial: "Goiânia/GO" });
    expect($("[data-erro-cidade]")!.textContent).toContain("emissor de NFS-e estiver ligado");
    expect($$("[data-passo]")).toHaveLength(0);
  });
});
