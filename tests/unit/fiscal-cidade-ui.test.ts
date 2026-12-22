// @vitest-environment happy-dom
/**
 * DADOS FISCAIS (22/12), num DOM de verdade com o fetch falso:
 *  - StatusTiposNota: um cartão por tipo de nota com o estado, o texto, "Ver o que falta" e o atalho;
 *  - PassoAPassoCidade: sem código, pede o código; com 7 dígitos, lê /api/fiscal/cidade e mostra cada passo com o
 *    estado; "Atualizar" lê de novo; o erro do servidor (503: emissor desligado) aparece no lugar; trocar a versão
 *    (depois de salvar) refaz a leitura.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { statusNfe, statusNfse } from "@/lib/nfse/cidade";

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

describe("StatusTiposNota", () => {
  it("um cartão por tipo, com o estado, o que falta e o atalho", async () => {
    const { StatusTiposNota } = await import("@/components/fiscal/status-tipos-nota");
    const tipos = [
      statusNfse({ status: "ATIVO", pendencias: [], ambiente: "HOMOLOGACAO", href: "#emitente-nfse" }),
      statusNfe({ inscricaoEstadual: false, naturezas: 1, regras: 0, produtosSemNcm: 2, certificado: true, href: "/configuracoes/nfe-produto" }),
    ];
    await act(async () => { root.render(createElement(StatusTiposNota, { tipos })); });
    expect($$("[data-tipo-nota]").map((c) => [c.dataset.tipoNota, c.dataset.estado])).toEqual([["NFSE", "PRONTA"], ["NFE", "INCOMPLETA"]]);
    expect($("[data-tipo-nota=NFSE] [data-faltas-tipo]")).toBeNull();
    expect($("[data-tipo-nota=NFE] [data-faltas-tipo]")!.textContent).toContain("Regra fiscal (CFOP, CSOSN/CST, PIS e COFINS)");
    expect($("[data-tipo-nota=NFE] [data-faltas-tipo]")!.textContent).toContain("NCM em 2 produtos");
    expect($("[data-tipo-nota=NFSE] [data-configurar-tipo]")!.getAttribute("href")).toBe("#emitente-nfse");
    expect($("[data-tipo-nota=NFE] [data-configurar-tipo]")!.getAttribute("href")).toBe("/configuracoes/nfe-produto");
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
