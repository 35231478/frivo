// @vitest-environment happy-dom
/**
 * Notas de compra numa lista só (linhas 660 a 664): a nota que chegou da SEFAZ e a importada na mesma tabela, com PDF e
 * XML na linha e o botão Ações; o aviso das que ficaram sem lançar antes do mês; e a janela Gerar compra, com a
 * Categoria, o Gerar financeiro e o lançar na hora quando todos os itens já têm produto.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => {
  const rt = { push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} };
  return { useRouter: () => rt, usePathname: () => "/estoque/notas", useSearchParams: () => new URLSearchParams(nav.qs) };
});
const avisos = vi.hoisted(() => ({ aceita: true, perguntas: [] as any[], toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()), toast: (m: string) => { avisos.toasts.push(m); }, confirmar: async (o: any) => { avisos.perguntas.push(o); return avisos.aceita; },
}));

let root: Root, caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }> = {};
beforeEach(() => {
  chamadas.length = 0; respostas = {}; avisos.aceita = true; avisos.perguntas = []; avisos.toasts = []; nav.qs = ""; localStorage.clear();
  nav.push.mockClear(); nav.replace.mockClear(); nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: url.includes("preferencias") ? { valor: null } : [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

const NOTA = { id: "n1", numero: "4521", serie: "1", chave: "35261011222333000181550010000045211000045217", emissao: "2026-12-15T13:30:00.000Z", entrada: null, fornecedor: "Polo Norte",
  cnpj: "11222333000181", itens: 3, valorTotal: 1749.3, valores: { produtos: 1749.3, frete: 0, desconto: 0, icms: 0, icmsSt: 0, ipi: 0 }, pedido: null, lancadoPor: null, status: "IMPORTADA" };
const RECEBIDA = { id: "r1", dataEmissao: "2026-12-18T12:00:00.000Z", emitenteNome: "Refrigas", emitenteCnpj: "33444555000162", serie: "2", numero: "906", valor: 290, valorLiquido: null,
  situacao: "A_INFORMAR", situacaoLabel: "A informar", cancelada: false, descricao: null, tipo: "NFE", temXml: true, temPdf: true,
  manifestacao: { atual: "CIENCIA", situacao: "REGISTRADA", resposta: null, bloqueio: null }, conta: null, compra: null, bloqueioCompra: null, parecidas: [] };
const MES = { tipo: "mes", mes: "2026-12", de: null, ate: null, rotulo: "Dezembro de 2026" };

async function montar(props: Record<string, unknown> = {}) {
  const [{ ListaUrl }, { NotasLista }] = await Promise.all([import("@/components/listagem/lista-url"), import("@/components/compras/notas-lista")]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "notas-compra", paramBusca: "q", qAtual: "", lembrarFiltros: false, children: createElement(NotasLista, {
      linhas: [{ origem: "recebida", id: "r1", nota: null, recebida: RECEBIDA }, { origem: "compra", id: "n1", nota: NOTA, recebida: null }], tipo: "NFE", porTipo: { NFE: 2, NFSE: 4 },
      comRecebidas: true, poderes: { lancar: true, manifestar: true, gerarCompra: true }, periodo: MES, doFinanceiro: false, vazio: null, paginacao: null, ...props } as any) } as any));
  });
  await esperar();
}
const linha = (id: string) => $(`tr[data-linha="${id}"]`)!;
const abrirGerar = () => clicar(linha("r1").querySelector("[data-gerar-na-linha]"));
const URL_COMPRA = "/api/fiscal/recebidas/r1/compra";

describe("Notas de compra: uma lista só", () => {
  it("as duas origens na mesma tabela: Série - NF, situação, PDF e XML na linha e o botão Ações", async () => {
    await montar();
    expect([...document.querySelectorAll("thead th")].map((t) => t.getAttribute("data-coluna"))).toEqual(["emissao", "fornecedor", "nf", "valor", "situacao", "arquivo", "acoes"]);
    expect(txt(linha("r1").querySelector("[data-situacao]"))).toBe("A informar");
    expect(txt(linha("n1").querySelector("[data-situacao]"))).toBe("Importada");
    expect(linha("r1").querySelector("[data-pdf-linha]")!.getAttribute("href")).toBe("/api/fiscal/recebidas/r1/arquivo?tipo=pdf");
    expect(linha("n1").querySelector("[data-pdf-linha]")!.getAttribute("href")).toBe("/api/compras/notas/n1/danfe");
    expect(linha("n1").querySelector("[data-xml-linha]")!.getAttribute("href")).toBe("/api/compras/notas/n1/xml");
    expect(txt(linha("n1").querySelector("[data-celula='acoes'] button"))).toBe("Ações");
    await clicar(linha("n1").querySelector("[data-celula='acoes'] button"));
    expect(txt($("[data-item='abrir']"))).toBe("Conferir e lançar");
  });

  it("nota por lançar: Gerar e Vincular à vista na linha, fora do menu; a bloqueada mostra o motivo no menu", async () => {
    const nomes = (id: string) => [...linha(id).querySelectorAll("[data-celula='acoes'] button")].map(txt);
    await montar();
    expect([nomes("r1"), nomes("n1")]).toEqual([["Gerar", "Vincular", "Ações"], ["Ações"]]);
    await clicar([...linha("r1").querySelectorAll("[data-celula='acoes'] button")].at(-1)!);
    expect([$("[data-gerar-compra]"), $("[data-vincular-conta]")]).toEqual([null, null]);
    act(() => root.unmount()); caixa.remove();

    await montar({ linhas: [{ origem: "recebida", id: "r1", nota: null, recebida: { ...RECEBIDA, bloqueioCompra: "O XML completo ainda não chegou da SEFAZ." } }] });
    expect(nomes("r1")).toEqual(["Vincular", "Ações"]);
    await clicar([...linha("r1").querySelectorAll("[data-celula='acoes'] button")].at(-1)!);
    expect($("[data-gerar-compra]")?.getAttribute("title")).toBe("O XML completo ainda não chegou da SEFAZ.");
  });

  it("nota sem o arquivo: travessão no lugar de um link que falharia", async () => {
    await montar({ linhas: [{ origem: "compra", id: "n1", nota: { ...NOTA, valores: null }, recebida: null }] });
    expect(txt(linha("n1").querySelector("[data-celula='arquivo']"))).toBe("—");
  });

  it("sem o fiscal, não há abas; com notas de antes sem lançar, o aviso abre todas elas", async () => {
    await montar({ comRecebidas: false, pendentesAntes: 3 });
    expect(txt(document.body)).not.toContain("NFS-e");
    expect(txt($("[data-pendentes-antes]"))).toBe("3 notas de períodos anteriores sem lançar. Ver notas");
    await clicar($("[data-pendentes-antes] button"));
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toContain("situacao=PENDENTES");
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toContain("periodo=todos");
  });

  it("Gerar compra: a categoria do fornecedor já vem; desligar o financeiro vai junto; nota por conferir abre a nota", async () => {
    respostas[`GET ${URL_COMPRA}`] = { status: 200, corpo: { categoriaId: "cat1" } };
    respostas[`POST ${URL_COMPRA}`] = { status: 201, corpo: { notaCompraId: "nc9", nova: true, pronta: false } };
    await montar();
    await abrirGerar();
    expect($("[data-janela-gerar-compra]")).not.toBeNull();
    await clicar($("[data-gerar-financeiro] [role='switch']"));
    await clicar($("[data-confirmar-gerar-compra]"));
    expect(chamadas.find((c) => c.metodo === "POST")).toEqual({ url: URL_COMPRA, metodo: "POST", corpo: { categoriaId: "cat1", gerarFinanceiro: false } });
    expect(avisos.perguntas).toEqual([]);
    expect(nav.push).toHaveBeenCalledWith("/estoque/notas/nc9");
  });

  it("todos os itens com produto: oferece lançar na hora; quem prefere conferir vai para a nota", async () => {
    respostas[`POST ${URL_COMPRA}`] = { status: 201, corpo: { notaCompraId: "nc9", nova: true, pronta: true } };
    respostas["POST /api/compras/notas/nc9/lancar"] = { status: 201, corpo: {} };
    await montar();
    await abrirGerar();
    await clicar($("[data-confirmar-gerar-compra]"));
    expect(avisos.perguntas[0].titulo).toBe("Lançar a nota agora?");
    expect(chamadas.some((c) => c.url.endsWith("/nc9/lancar"))).toBe(true);
    expect([avisos.toasts, nav.push.mock.calls.length]).toEqual([["Nota lançada."], 0]);

    act(() => root.unmount()); caixa.remove(); chamadas.length = 0; avisos.aceita = false;
    await montar();
    await abrirGerar();
    await clicar($("[data-confirmar-gerar-compra]"));
    expect(chamadas.some((c) => c.url.endsWith("/lancar"))).toBe(false);
    expect(nav.push).toHaveBeenCalledWith("/estoque/notas/nc9");
  });

  it("a recusa do servidor fica na janela", async () => {
    respostas[`POST ${URL_COMPRA}`] = { status: 409, corpo: { erro: "Esta nota já tem nota de compra." } };
    await montar();
    await abrirGerar();
    await clicar($("[data-confirmar-gerar-compra]"));
    expect(txt($("[data-janela-gerar-compra] [role='alert']"))).toBe("Esta nota já tem nota de compra.");
  });
});
