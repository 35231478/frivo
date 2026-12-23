// @vitest-environment happy-dom
/**
 * IMPORTAR ▾ › COM AJUDA DA IA (prova de 22/12, linha 61), num DOM de verdade.
 *  - Vários documentos de uma vez (até 10): cada um entra na lista e é lido pela rota do Ler documento (receita ou
 *    despesa), um de cada vez. Lido: o documento, o cliente (ou fornecedor), valor, vencimento e os avisos; não lido: o
 *    motivo. "Conferir e lançar" abre a Nova com o documento da fila; o Salvar marca "Lançado".
 *  - Mais de 10: os de fora são avisados e não são lidos.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { camposDaLeituraReceita, lerXmlReceita } from "@/lib/financeiro/documento-receita";
import { xmlNfseNacional } from "./helpers/nfse-nacional";
import { avisoExcesso, hrefNovaDaImportacao } from "@/lib/financeiro/importacao-ia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/financeiro" }));

const XML = xmlNfseNacional({ emitenteCnpj: "90341722000101", tomadorCnpj: "11222333000181", numero: "28801", valor: "4300.00", tpAmb: "1" });
const leitura = () => {
  const l = lerXmlReceita(XML);
  return { leitura: l, ...camposDaLeituraReceita(l), conferir: ["valor"], cliente: { id: "c1", nome: "Clínica Vitta", ativo: true },
    duplicadas: [{ id: "cr1", numero: "CR-10", descricao: "x", valor: 4300, vencimento: null, motivo: "nota" }], avisos: [] };
};

let root: Root;
let caixa: HTMLDivElement;
const lidos: string[] = [];
beforeAll(async () => { await import("@/components/financeiro/lancamento/importar-com-ia"); }, 120_000);
beforeEach(async () => {
  lidos.length = 0;
  (await import("@/components/financeiro/lancamento/fila-importacao")).limparFila();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const f = (init.body as FormData).get("arquivo") as File;
    lidos.push(`${url} ${f.name}`);
    const ok = f.name.endsWith(".xml");
    return new Response(JSON.stringify(ok ? leitura() : { erro: "Não consegui ler este documento. Tente outra foto ou preencha à mão." }),
      { status: ok ? 200 : 422, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function montar(tipo: "receita" | "despesa" = "receita") {
  const { ImportarComIa } = await import("@/components/financeiro/lancamento/importar-com-ia");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ImportarComIa, { tipo })); });
}
async function enviar(arquivos: File[]) {
  const input = document.querySelector("[data-arquivos-importacao]") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: arquivos, configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}

describe("Importar com ajuda da IA", () => {
  it("lê cada documento pela rota da receita; lido mostra cliente, valor e o aviso; não lido mostra o motivo", async () => {
    await montar();
    expect(txt($("[data-importacao-instrucao]"))).toBe("Envie os documentos das receitas: XML da nota, foto ou PDF. Até 10 por vez.");
    await enviar([new File([XML], "nfse-28801.xml", { type: "text/xml" }), new File(["%PDF-1.4"], "contrato.pdf", { type: "application/pdf" })]);
    expect(lidos).toEqual(["/api/contas-receber/ler-documento nfse-28801.xml", "/api/contas-receber/ler-documento contrato.pdf"]);
    const linhas = $$("[data-tabela-importacao] tbody tr");
    expect(linhas).toHaveLength(2);
    expect(txt(linhas[0])).toContain("NFS-e 28801");
    expect(txt(linhas[0])).toContain("Clínica Vitta");
    expect(txt(linhas[0])).toContain("4.300,00");
    expect(txt(linhas[0])).toContain("Esta nota já está em uma conta a receber.");
    expect(txt(linhas[0].querySelector("[data-situacao-importacao]"))).toBe("A conferir");
    const conferir = linhas[0].querySelector("[data-conferir-importacao]")!;
    expect(conferir.getAttribute("href")).toMatch(/^\/financeiro\/contas-receber\/nova\?importacao=/);
    expect(txt(linhas[1].querySelector("[data-erro-importacao]"))).toBe("Não consegui ler este documento. Tente outra foto ou preencha à mão.");
    expect(txt(linhas[1].querySelector("[data-situacao-importacao]"))).toBe("Não lido");
    expect(linhas[1].querySelector("[data-conferir-importacao]")).toBeNull();

    // O Salvar da Nova marca o documento como lançado (o Conferir some)
    const { marcarLancado, itemDaFila } = await import("@/components/financeiro/lancamento/fila-importacao");
    const id = decodeURIComponent(conferir.getAttribute("href")!.split("=")[1]);
    expect(itemDaFila(id)?.leitura).toBeTruthy();
    await act(async () => { marcarLancado(id); });
    expect(txt($$("[data-tabela-importacao] tbody tr")[0].querySelector("[data-situacao-importacao]"))).toBe("Lançado");
    expect($$("[data-tabela-importacao] tbody tr")[0].querySelector("[data-conferir-importacao]")).toBeNull();
    // Remover o não lido
    await act(async () => { ($$("[data-remover-importacao]")[0]).click(); });
    expect($$("[data-tabela-importacao] tbody tr")).toHaveLength(1);
  });

  it("despesa: a rota do contas a pagar; mais de 10 arquivos: os de fora são avisados e não são lidos", async () => {
    await montar("despesa");
    const muitos = Array.from({ length: 12 }, (_, i) => new File(["%PDF"], `doc-${i + 1}.pdf`, { type: "application/pdf" }));
    await enviar(muitos);
    expect(lidos).toHaveLength(10);
    expect(lidos[0]).toBe("/api/contas-pagar/ler-documento doc-1.pdf");
    expect(txt($("[data-aviso-excesso]"))).toBe("2 arquivos ficaram de fora: até 10 por vez.");
    expect(avisoExcesso(11)).toBe("1 arquivo ficou de fora: até 10 por vez.");
    expect(avisoExcesso(10)).toBeNull();
    expect(hrefNovaDaImportacao("despesa", "a b")).toBe("/financeiro/contas-pagar/nova?importacao=a%20b");
  });
});
