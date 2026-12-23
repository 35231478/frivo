// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableIframePageLoading":true}}
/**
 * IMPORTAÇÕES — a tela da fila num DOM de verdade: a lista agrupada, o documento aberto com o lançamento a confirmar,
 * Criar despesa (o que vai ao servidor e a recusa na tela), o lote (Criar lançamentos e Descartar com confirmação), o erro
 * de leitura com Ler de novo, os Descartados com Restaurar, o Lançado com o link da conta e quem só vê (sem botões).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { DetalheFila, ItemFila, TelaFila } from "@/lib/importacoes/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/importacoes", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));
// O seletor de categoria busca o cadastro sozinho: aqui, um select simples
vi.mock("@/components/financeiro/seletor-categoria", () => ({
  SeletorCategoria: ({ valor, onChange, disabled }: { valor: string | null; onChange: (v: string) => void; disabled?: boolean }) =>
    createElement("select", { "data-categoria": "", value: valor ?? "", disabled, onChange: (e: any) => onChange(e.target.value) },
      createElement("option", { value: "" }, "Sem categoria"), createElement("option", { value: "cat-sist" }, "Sistemas"), createElement("option", { value: "cat-gas" }, "Gás")),
}));

const hoje = new Date().toISOString();
const item = (o: Partial<ItemFila> = {}): ItemFila => ({
  id: "d1", titulo: "NUVEMCONTA SISTEMAS LTDA", nome: "boleto-nuvem.pdf", criadoEm: hoje, origem: "UPLOAD", tipoDocumento: "BOLETO", valor: 412.9,
  vencimento: "2026-12-16", lido: true, situacao: "PENDENTE", lancamentos: 1, pendentes: 1, lado: "DESPESA", ...o,
});
const detalhe = (o: Partial<DetalheFila> = {}): DetalheFila => ({
  id: "d1", nome: "boleto-nuvem.pdf", tipo: "application/pdf", tamanho: 900, origem: "UPLOAD", remetente: null, criadoEm: hoje, situacao: "PENDENTE",
  leitura: { origem: "ia", tipo: "BOLETO", fornecedorDocumento: "11444777000161", fornecedorNome: "NUVEMCONTA SISTEMAS LTDA", numeroDocumento: "88231", dataEmissao: "2026-12-13", valor: 412.9, vencimento: "2026-12-16" } as never,
  lancamentos: [{ id: null, lado: "DESPESA", pagina: null, situacao: "PENDENTE", titulo: "NUVEMCONTA SISTEMAS LTDA", numero: "88231", valor: 412.9, vencimento: "2026-12-16", conta: null }],
  lancamentoId: null, lado: "DESPESA", pagina: null, contraparte: { nome: "NUVEMCONTA SISTEMAS LTDA", documento: "11444777000161" },
  documento: { numero: "88231", emissao: "2026-12-13" }, receitasDuplicadas: [],
  leituraErro: null, fornecedor: null, regra: { id: "r1", texto: "Nuvemconta Sistemas" }, categoriaDe: "regra",
  padroes: { competencia: "2026-12-13", centroCustoId: null, contaBancariaId: null },
  dados: { descricao: "Boleto 88231 · Nuvemconta", valor: 412.9, vencimento: "2026-12-16", categoriaId: "cat-sist" },
  duplicadas: [], avisos: [], conta: null, bloqueio: null, ...o,
});
const tela = (o: Partial<TelaFila> = {}): TelaFila => ({
  aba: "pendentes", contagem: { pendentes: 2, lancados: 0, descartados: 0 },
  itens: [item(), item({ id: "d2", titulo: "cupom.png", nome: "cupom.png", tipoDocumento: null, valor: null, vencimento: null, lido: false })], selecionado: detalhe(), ...o,
});

let caixa: HTMLDivElement;
let root: Root;
const chamadas: string[] = [];
let respostas: Record<string, { status: number; corpo: unknown }> = {};
beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  chamadas.length = 0;
  respostas = {};
  avisos.toast.mockClear(); avisos.confirmar.mockClear(); nav.refresh.mockClear(); nav.push.mockClear();
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const chave = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
    chamadas.push(`${init?.method ?? "GET"} ${url}${typeof init?.body === "string" ? ` ${init.body}` : ""}`);
    const r = respostas[chave] ?? { status: 500, corpo: { erro: "sem resposta" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

async function montar(t: TelaFila, podeLancar = true, podeReceita = podeLancar) {
  const { FilaImportacoes } = await import("@/components/financeiro/importacoes/fila-importacoes");
  await act(async () => { root.render(createElement(FilaImportacoes, { tela: t, podeLancar, podeReceita, abertoNoCelular: false })); });
}
const q = (sel: string) => caixa.querySelector(sel) as HTMLElement | null;
const clicar = (sel: string) => act(async () => { q(sel)!.click(); await new Promise((r) => setTimeout(r, 0)); });
const texto = () => caixa.textContent ?? "";

describe("a tela da fila de importações", () => {
  it("a lista agrupada, o arquivo no centro e o lançamento a confirmar com a regra", async () => {
    await montar(tela());
    expect(q("[data-lista-fila]")!.textContent).toContain("Hoje");
    expect([...caixa.querySelectorAll("[data-item-fila]")].map((e) => e.getAttribute("data-item-fila"))).toEqual(["d1", "d2"]);
    expect(q("[data-item-fila=d2]")!.textContent).toContain("Preencher à mão");
    expect(q("[data-previa-pdf]")!.getAttribute("src")).toBe("/api/contas-pagar/importacoes/d1/arquivo");
    expect(q("[data-baixar-documento]")!.getAttribute("href")).toBe("/api/contas-pagar/importacoes/d1/arquivo?baixar=1");
    expect(q("[data-regra-aplicada]")!.textContent).toContain("Nuvemconta Sistemas");
    expect(q("[data-fornecedor-lido]")!.textContent).toContain("novo no cadastro");
    expect((q("[data-campo-descricao]") as HTMLInputElement).value).toBe("Boleto 88231 · Nuvemconta");
    expect((q("[data-categoria]") as HTMLSelectElement).value).toBe("cat-sist");
    expect((q("[data-criar-despesa]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("Criar despesa: manda o que está na tela; a recusa do servidor aparece; o certo volta para a lista", async () => {
    await montar(tela());
    respostas["POST /api/contas-pagar/importacoes/d1/lancar"] = { status: 409, corpo: { erro: "Este documento já virou conta a pagar." } };
    await clicar("[data-criar-despesa]");
    expect(chamadas).toEqual([`POST /api/contas-pagar/importacoes/d1/lancar {"descricao":"Boleto 88231 · Nuvemconta","valor":412.9,"vencimento":"2026-12-16","categoriaId":"cat-sist"}`]);
    expect(avisos.toast).toHaveBeenLastCalledWith("Este documento já virou conta a pagar.", "erro");
    expect(nav.push).not.toHaveBeenCalled();
    respostas["POST /api/contas-pagar/importacoes/d1/lancar"] = { status: 201, corpo: { contaId: "cp1", numero: "CP-0042" } };
    await clicar("[data-criar-despesa]");
    expect(avisos.toast).toHaveBeenLastCalledWith("Conta CP-0042 criada, com o arquivo anexado.");
    expect(nav.push).toHaveBeenCalledWith("/financeiro/importacoes?aba=pendentes");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("sem valor: o botão fica desligado com o motivo; possível duplicada pede confirmação", async () => {
    await montar(tela({ selecionado: detalhe({ dados: { descricao: "x", valor: null, vencimento: "2026-12-16", categoriaId: null } }) }));
    expect((q("[data-criar-despesa]") as HTMLButtonElement).disabled).toBe(true);
    expect(q("[data-motivo-lancar]")!.textContent).toBe("Falta o valor.");
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela({ selecionado: detalhe({ duplicadas: [{ tipo: "conta", id: "cp7", numero: "CP-0007", descricao: "x", vencimento: null, valor: 412.9, motivo: "valor" }] }) }));
    expect(q("[data-duplicada]")!.textContent).toBe("A conta CP-0007 tem o mesmo fornecedor e o mesmo valor.");
    avisos.confirmar.mockResolvedValueOnce(false);
    await clicar("[data-criar-despesa]");
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ mensagem: "A conta CP-0007 tem o mesmo fornecedor e o mesmo valor. Criar a despesa mesmo assim?" }));
    expect(chamadas).toEqual([]);
  });

  it("o lote: Criar lançamentos mostra o que ficou na fila; Descartar pede confirmação", async () => {
    await montar(tela());
    expect((q("[data-lote-lancar]") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { (caixa.querySelector("[data-barra-lote] input[type=checkbox]") as HTMLInputElement).click(); });
    expect(q("[data-barra-lote]")!.textContent).toContain("2 marcados");
    respostas["POST /api/contas-pagar/importacoes/lote"] = { status: 200, corpo: { resultados: [{ id: "d1", ok: true }, { id: "d2", ok: false, erro: "Falta o valor." }] } };
    await clicar("[data-lote-lancar]");
    expect(chamadas).toEqual([`POST /api/contas-pagar/importacoes/lote {"acao":"lancar","ids":["d1","d2"]}`]);
    expect(avisos.toast).toHaveBeenLastCalledWith("1 conta a pagar criada. 1 ficou na fila: Falta o valor.", undefined);
    await act(async () => { (q("[data-item-fila=d2] input[type=checkbox]") as HTMLInputElement).click(); });
    respostas["POST /api/contas-pagar/importacoes/lote"] = { status: 200, corpo: { alterados: 1 } };
    await clicar("[data-lote-descartar]");
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ confirmarTexto: "Descartar", perigo: true }));
    expect(chamadas.at(-1)).toBe(`POST /api/contas-pagar/importacoes/lote {"acao":"descartar","ids":["d2"]}`);
    expect(avisos.toast).toHaveBeenLastCalledWith("1 documento descartado.");
  });

  it("filtra por tipo de documento; o lote marca só o que está à vista", async () => {
    await montar(tela());
    const filtro = q("[data-filtro-tipo]") as HTMLSelectElement;
    expect([...filtro.options].map((o) => o.textContent)).toEqual(["Todos os tipos", "Boleto", "Não lidos"]);
    await act(async () => { filtro.value = "BOLETO"; filtro.dispatchEvent(new Event("change", { bubbles: true })); });
    expect([...caixa.querySelectorAll("[data-item-fila]")].map((e) => e.getAttribute("data-item-fila"))).toEqual(["d1"]);
    await act(async () => { (caixa.querySelector("[data-barra-lote] input[type=checkbox]") as HTMLInputElement).click(); });
    expect(q("[data-barra-lote]")!.textContent).toContain("1 marcado");
  });

  it("categoria sugerida diz de onde veio; Mais campos só manda o que foi trocado", async () => {
    await montar(tela());
    expect(q("[data-categoria-sugerida]")!.textContent).toBe("Sugerida pela regra de automação.");
    await clicar("[data-mais-campos]");
    const forma = q("[data-campo-forma]") as HTMLSelectElement;
    await act(async () => { forma.value = "PIX"; forma.dispatchEvent(new Event("change", { bubbles: true })); });
    respostas["POST /api/contas-pagar/importacoes/d1/lancar"] = { status: 201, corpo: { contaId: "cp1", numero: "CP-0042" } };
    await clicar("[data-criar-despesa]");
    expect(chamadas.find((c) => c.includes("/lancar"))).toContain('"categoriaId":"cat-sist","formaPagamento":"PIX"}');
  });

  it("Anexar a uma conta: a parecida aparece primeiro e o documento sai da lista", async () => {
    await montar(tela());
    respostas["GET /api/contas-pagar/importacoes/d1/conta"] = { status: 200, corpo: { contas: [{ id: "cp9", numero: "CP-0009", descricao: "Sistema", fornecedor: "Nuvemconta", valor: 412.9, vencimento: "2026-12-16", paga: false, parecida: true }] } };
    await clicar("[data-anexar-em-conta]");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(document.querySelector("[data-conta-para-anexar=cp9]")!.getAttribute("data-parecida")).toBe("true");
    respostas["POST /api/contas-pagar/importacoes/d1/conta"] = { status: 200, corpo: { contaId: "cp9", numero: "CP-0009" } };
    await act(async () => { (document.querySelector("[data-anexar-aqui]") as HTMLElement).click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(chamadas.at(-1)).toBe('POST /api/contas-pagar/importacoes/d1/conta {"contaId":"cp9"}');
    expect(avisos.toast).toHaveBeenLastCalledWith("Arquivo anexado à conta CP-0009.");
    expect(nav.push).toHaveBeenCalledWith("/financeiro/importacoes?aba=pendentes");
  });

  it("o erro de leitura com Ler de novo", async () => {
    await montar(tela({ selecionado: detalhe({ leitura: null, leituraErro: "Não consegui ler este documento.", regra: null, dados: { descricao: "", valor: null, vencimento: null, categoriaId: null } }) }));
    expect(q("[data-erro-leitura]")!.textContent).toContain("Não consegui ler este documento.");
    respostas["POST /api/contas-pagar/importacoes/d1/ler"] = { status: 200, corpo: { lido: true, erro: null } };
    await clicar("[data-ler-de-novo]");
    expect(chamadas).toEqual(["POST /api/contas-pagar/importacoes/d1/ler"]);
    expect(avisos.toast).toHaveBeenLastCalledWith("Documento lido. Confira os campos.", undefined);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("Descartados: Restaurar; Lançados: o link da conta, sem lote; quem só vê não tem botões", async () => {
    const desc = { aba: "descartados" as const, itens: [item({ situacao: "DESCARTADO" })], selecionado: detalhe({ situacao: "DESCARTADO" }) };
    await montar(tela(desc));
    expect(q("[data-criar-despesa]")).toBeNull();
    respostas["POST /api/contas-pagar/importacoes/lote"] = { status: 200, corpo: { alterados: 1 } };
    await clicar("[data-restaurar-documento]");
    expect(chamadas).toEqual([`POST /api/contas-pagar/importacoes/lote {"acao":"restaurar","ids":["d1"]}`]);
    expect(avisos.toast).toHaveBeenLastCalledWith("Documento voltou para Pendentes.");

    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela({ aba: "lancados", itens: [item({ situacao: "LANCADO" })], selecionado: detalhe({ situacao: "LANCADO", conta: { id: "cp1", numero: "CP-0042", lado: "DESPESA" } }) }));
    expect(q("[data-conta-lancada]")!.getAttribute("href")).toBe("/financeiro/contas-pagar/cp1");
    expect(q("[data-barra-lote]")).toBeNull();
    expect((q("[data-campo-descricao]") as HTMLInputElement).disabled).toBe(true);

    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela(), false);
    for (const sel of ["[data-enviar-documentos]", "[data-soltar-arquivos]", "[data-barra-lote]", "[data-criar-despesa]", "[data-descartar-documento]"]) expect(q(sel)).toBeNull();
    expect(q("[data-baixar-documento]")).not.toBeNull();
  });

  it("Transformar em receita: o pedido vai com o lançamento; a receita pede o cliente e não anexa a conta a pagar", async () => {
    await montar(tela());
    respostas["POST /api/contas-pagar/importacoes/d1/lancamentos"] = { status: 200, corpo: { alterados: 1 } };
    await clicar("[data-transformar]");
    expect(chamadas).toEqual([`POST /api/contas-pagar/importacoes/d1/lancamentos {"acao":"transformar","lado":"RECEITA","ids":[]}`]);
    expect(avisos.toast).toHaveBeenLastCalledWith("O lançamento virou receita.");
    expect(nav.refresh).toHaveBeenCalled();
    // A tela que volta do servidor, já no lado da receita
    const receita = { lado: "RECEITA" as const, lancamentoId: "l1", regra: null, contraparte: { nome: "Condomínio Vista Verde", documento: null }, dados: { ...detalhe().dados, clienteId: null } };
    await montar(tela({ selecionado: detalhe(receita) }));
    expect(q("[data-confirmar-lancamento]")!.getAttribute("data-confirmar-lancamento")).toBe("RECEITA");
    expect(q("[data-transformar]")!.textContent).toBe("Transformar em despesa");
    expect(q("[data-motivo-lancar]")!.textContent).toBe("Falta o cliente.");
    expect(q("[data-anexar-em-conta]")).toBeNull();
    expect(q("[data-criar-despesa]")!.textContent).toBe("Criar receita");
    // Com o cliente achado: manda o cliente e o lançamento
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela({ selecionado: detalhe({ ...receita, dados: { ...detalhe().dados, clienteId: "c1" } }) }));
    respostas["POST /api/contas-pagar/importacoes/d1/lancar"] = { status: 201, corpo: { contaId: "cr1", numero: "CR-0008" } };
    await clicar("[data-criar-despesa]");
    expect(chamadas.at(-1)).toBe(`POST /api/contas-pagar/importacoes/d1/lancar {"descricao":"Boleto 88231 · Nuvemconta","valor":412.9,"vencimento":"2026-12-16","categoriaId":"cat-sist","clienteId":"c1","lancamentoId":"l1"}`);
    // Sem permissão de contas a receber: nem transforma nem cria
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela(), true, false);
    expect(q("[data-transformar]")).toBeNull();
  });

  it("um PDF com cinco notas: a lista com a página de cada uma, a prévia na página, as marcadas em lote", async () => {
    const lanc = (n: number, o: object = {}) => ({ id: `l${n}`, lado: "DESPESA" as const, pagina: n, situacao: "PENDENTE" as const, titulo: `Fornecedor ${n}`, numero: String(100 + n), valor: 10 * n, vencimento: "2027-01-10", conta: null, ...o });
    const cinco = [lanc(1, { situacao: "LANCADO", conta: { id: "cp1", numero: "CP-0001", lado: "DESPESA" } }), lanc(2), lanc(3), lanc(4, { lado: "RECEITA" }), lanc(5)];
    await montar(tela({ itens: [item({ titulo: "notas.pdf", lancamentos: 5, pendentes: 4, lado: null, valor: null })], selecionado: detalhe({ lancamentos: cinco, lancamentoId: "l3", pagina: 3 }) }));
    expect(q("[data-qtd-lancamentos]")!.textContent).toBe("5 lançamentos, 4 pendentes");
    expect(q("[data-previa-pdf]")!.getAttribute("src")).toBe("/api/contas-pagar/importacoes/d1/arquivo#page=3");
    expect([...caixa.querySelectorAll("[data-lancamento]")].map((e) => e.textContent!.match(/Página \d/)?.[0])).toEqual([1, 2, 3, 4, 5].map((n) => `Página ${n}`));
    expect(q("[data-lancamento=l1]")!.textContent).toContain("CP-0001");
    expect(q("[data-lancamento=l1] input")).toBeNull();
    expect(q("[data-lancamento=l2] a")!.getAttribute("href")).toBe("/financeiro/importacoes?aba=pendentes&doc=d1&item=l2");
    for (const id of ["l2", "l5"]) await act(async () => { (q(`[data-lancamento=${id}] input`) as HTMLInputElement).click(); });
    expect(q("[data-barra-lancamentos]")!.textContent).toContain("2 selecionados");
    respostas["POST /api/contas-pagar/importacoes/d1/lancamentos"] = { status: 200, corpo: { alterados: 2 } };
    await clicar("[data-transformar-em]");
    await act(async () => { (document.querySelector("[data-item=em-receita]") as HTMLElement).click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(chamadas.at(-1)).toBe(`POST /api/contas-pagar/importacoes/d1/lancamentos {"acao":"transformar","lado":"RECEITA","ids":["l2","l5"]}`);
    expect(avisos.toast).toHaveBeenLastCalledWith("2 lançamentos viraram receita.");
    // Todos os pendentes viram contas: volta para a fila
    await act(async () => { (q("[data-barra-lancamentos] input") as HTMLInputElement).click(); });
    respostas["POST /api/contas-pagar/importacoes/d1/lancamentos"] = { status: 200, corpo: { resultados: [{ ok: true, lado: "DESPESA" }, { ok: true, lado: "DESPESA" }, { ok: true, lado: "RECEITA" }, { ok: true, lado: "DESPESA" }] } };
    await clicar("[data-criar-lancamentos]");
    expect(chamadas.at(-1)).toBe(`POST /api/contas-pagar/importacoes/d1/lancamentos {"acao":"lancar","ids":["l2","l3","l4","l5"]}`);
    expect(avisos.toast).toHaveBeenLastCalledWith("3 contas a pagar criadas e 1 conta a receber criada.", undefined);
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/importacoes?aba=pendentes");
  });

  it("Parcelar, ratear ou repetir: abre o formulário completo com o que a pessoa trocou na fila", async () => {
    await montar(tela({ selecionado: detalhe({ lancamentoId: "l1" }) }));
    await clicar("[data-mais-campos]");
    const forma = q("[data-campo-forma]") as HTMLSelectElement;
    await act(async () => { forma.value = "PIX"; forma.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar("[data-formulario-completo]");
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/contas-pagar/nova?importado=d1&lancamento=l1");
    const { comOsDadosDaFila } = await import("@/components/financeiro/lancamento/importado");
    const sugestao = { descricao: "Boleto 88231", valor: 412.9, vencimento: "2026-12-16", categoriaId: "cat-sist", centroCustoId: "cc1", clienteId: null };
    const imp = { documentoId: "d1", lancamentoId: "l1", nome: "boleto-nuvem.pdf", pagina: null, despesa: null, receita: null, outrosPendentes: false, categoriaDe: "regra" as const, sugestao };
    expect(comOsDadosDaFila(null, imp).campos).toMatchObject({ descricao: "Boleto 88231 · Nuvemconta", valor: 412.9, forma: "PIX", categoriaId: "cat-sist", centroCustoId: "cc1" });
    // Outro lançamento não pega o que foi trocado neste
    expect(comOsDadosDaFila(null, { ...imp, lancamentoId: "l2" }).campos).toMatchObject({ descricao: "Boleto 88231" });
    // As parcelas do documento só valem com o valor dele
    const lido = { campos: { valor: 500, vencimento: "2026-12-16" }, destaques: { valor: "lido" as const }, parcelas: [{ vencimento: "2026-12-16", valor: 250 }, { vencimento: "2027-01-16", valor: 250 }] };
    expect(comOsDadosDaFila(lido, imp)).toMatchObject({ parcelas: undefined, campos: { valor: 412.9 } });
    expect(comOsDadosDaFila(lido, { ...imp, lancamentoId: "l2", sugestao: { ...sugestao, valor: 500 } }).parcelas).toHaveLength(2);
  });

  it("a fila vazia convida a enviar; quem só vê, só o texto", async () => {
    await montar(tela({ contagem: { pendentes: 0, lancados: 3, descartados: 0 }, itens: [], selecionado: null }));
    expect(texto()).toContain("Nenhum documento pendente.");
    expect(q("[data-soltar-arquivos]")).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela({ itens: [], selecionado: null }), false);
    expect(q("[data-soltar-arquivos]")).toBeNull();
  });
});
