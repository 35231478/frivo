// @vitest-environment happy-dom
/**
 * Faturar o mês (PR2), o detalhe da fatura num DOM de verdade (happy-dom), API simulada:
 *  - o próximo passo é o único botão em destaque (os outros viram secundários); sem `proximo`, as cores de sempre;
 *  - "Emitir nota" abre a emissão no quadro da NFS-e (o mesmo modal do "Emitir NFS-e"), quantas vezes for clicado;
 *  - a situação mostra a linha do tempo (feito e o que falta) e o que está dentro tem o link de cada item.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { conteudoDaFatura, linhaDoTempo } from "@/lib/faturamento/fatura-detalhe";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }) }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: () => {}, confirmar: async () => true,
}));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: string[] = [];

beforeEach(() => {
  chamadas.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    chamadas.push(url);
    // O quadro da NFS-e: pode emitir, nenhuma nota ainda; a prévia da emissão responde vazia
    const corpo = url.startsWith("/api/fiscal/notas") ? { medicaoId: "m1", podeEmitir: true, medicaoCancelada: false, notas: [], previa: null } : { ok: true };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(filhos: React.ReactNode) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: filhos })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const $ = <T extends Element = HTMLElement>(sel: string) => (caixa.querySelector(sel) ?? document.body.querySelector(sel)) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const destaque = (sel: string) => $(sel)!.className.includes("bg-acento") || $(sel)!.className.includes("bg-ok ");

async function acoes(props: Record<string, unknown>) {
  const { MedicaoAcoes } = await import("@/components/medicao/medicao-acoes");
  return createElement(MedicaoAcoes, { medicaoId: "m1", numero: "MED-21", tokenPublico: "tok", status: "PC_RECEBIDO", ...props } as any);
}

describe("próximo passo: um botão só em destaque", () => {
  it("nota a emitir: 'Emitir nota' em destaque abre a emissão da NFS-e; 'Registrar NF emitida' e 'Informar recebimento' secundários", async () => {
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(Fragment, null,
      await acoes({ proximo: "NOTA", emiteNota: true }),
      createElement("div", { id: "nfse" }, createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO" }))));
    expect(txt($("[data-proximo-emitir-nota]"))).toBe("Emitir nota");
    expect(destaque("[data-proximo-emitir-nota]")).toBe(true);
    expect(destaque("[data-registrar-nf]")).toBe(false);
    expect(destaque("[data-registrar-pagamento]")).toBe(false);

    await act(async () => { $("[data-proximo-emitir-nota]")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    // O mesmo modal do "Emitir NFS-e": abre e pede a prévia da emissão
    expect(txt(document.querySelector("[role=dialog]"))).toContain("Emitir NFS-e");
    expect(chamadas.some((u) => u.startsWith("/api/fiscal/notas") && u.includes("previa=1"))).toBe(true);
  });

  it("'Emitir nota' clicado antes de as notas carregarem: a emissão abre quando o quadro carrega", async () => {
    let liberar: () => void = () => {};
    const segura = new Promise<void>((r) => { liberar = r; });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      chamadas.push(url);
      if (url.startsWith("/api/fiscal/notas") && !url.includes("previa=1")) await segura;
      return new Response(JSON.stringify({ medicaoId: "m1", podeEmitir: true, medicaoCancelada: false, notas: [], previa: null }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const { NotasFiscais } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(Fragment, null,
      await acoes({ proximo: "NOTA", emiteNota: true }),
      createElement("div", { id: "nfse" }, createElement(NotasFiscais, { medicaoId: "m1", origem: "MEDICAO" }))));
    await act(async () => { $("[data-proximo-emitir-nota]")!.click(); });
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await act(async () => { liberar(); await new Promise((r) => setTimeout(r, 0)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(txt(document.querySelector("[role=dialog]"))).toContain("Emitir NFS-e");
  });

  it("sem NFS-e aqui: não há 'Emitir nota' e o registro da nota fica em destaque", async () => {
    await montar(await acoes({ proximo: "NOTA", emiteNota: false }));
    expect($("[data-proximo-emitir-nota]")).toBeNull();
    expect(destaque("[data-registrar-nf]")).toBe(true);
  });

  it("boleto gerado: 'Informar recebimento' é o passo; aguardando o cliente, a aprovação manual deixa de ser verde", async () => {
    await montar(await acoes({ status: "BOLETO_GERADO", proximo: "RECEBIMENTO" }));
    expect(destaque("[data-registrar-pagamento]")).toBe(true);
    act(() => root.unmount()); caixa.remove();
    await montar(await acoes({ status: "AGUARDANDO_APROVACAO", proximo: "AGUARDA_CLIENTE" }));
    expect(destaque("[data-aprovar-manual]")).toBe(false);
    act(() => root.unmount()); caixa.remove();
    // Sem o próximo passo (quem usa o componente fora do detalhe): as cores de sempre
    await montar(await acoes({ status: "AGUARDANDO_APROVACAO" }));
    expect(destaque("[data-aprovar-manual]")).toBe(true);
  });
});

describe("situação, linha do tempo e o que está dentro", () => {
  it("mostra a situação, os valores, os passos feitos e os links do que a fatura cobra", async () => {
    const { FaturaSituacao, FaturaConteudo } = await import("@/components/faturamento/fatura-situacao");
    const passos = linhaDoTempo({ status: "PC_RECEBIDO", criadoEm: "2026-12-08T12:00:00Z", dataEnvio: "2026-12-08T12:00:00Z", dataAprovacao: "2026-12-08T12:00:00Z" });
    const itens = conteudoDaFatura({ contas: [{ contrato: { id: "c1", numero: "CT-40" } }], itens: [{ ordemServico: { id: "o1", numero: "OS-1215" }, orcamento: null }] });
    await montar(createElement(Fragment, null,
      createElement(FaturaSituacao, { status: "PC_RECEBIDO", total: 1000, aReceber: 980, vencimento: "2026-12-20T12:00:00Z", cliente: { id: "cl1", nome: "Hotel Exemplo" }, passos, children: createElement("span", { "data-acoes": "" }) }),
      createElement(FaturaConteudo, { itens })));
    expect(txt($("[data-situacao-fatura]"))).toBe("Pedido recebido");
    expect(txt($("[data-total-fatura]"))).toContain("1.000,00");
    expect(txt($("[data-a-receber-fatura]"))).toContain("980,00");
    const feitos = [...caixa.querySelectorAll("[data-passo][data-feito]")].map((p) => p.getAttribute("data-passo"));
    expect(feitos).toEqual(["GERADA", "ENVIADA", "APROVADA"]);
    expect(caixa.querySelectorAll("[data-passo]").length).toBe(6);
    expect($("[data-fatura-situacao] [data-acoes]")).not.toBeNull();
    expect([...caixa.querySelectorAll("[data-item-conteudo]")].map((a) => [a.getAttribute("href"), txt(a)])).toEqual([
      ["/contratos/c1", "Contrato CT-40"], ["/ordens/o1", "OS-1215"],
    ]);
  });
});
