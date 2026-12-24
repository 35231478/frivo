// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableIframePageLoading":true}}
/**
 * IMPORTAÇÕES — a tela da fila num DOM de verdade (auditoria de 23/12, linhas 252 a 259): a lista agrupada, os lançamentos
 * do arquivo aberto, Encontramos com Anexar, Buscar lançamento, Transformar em, o lote com a barra sempre à vista, as abas
 * Automações e Integrações, o filtro por tipo, o erro de leitura, os Descartados, o Lançado e quem só vê (sem botões).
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
// As categorias vêm do cadastro sozinhas: aqui, a lista pronta
vi.mock("@/components/cadastros/seletor-cadastro", async (original) => ({
  ...(await original<object>()), useCadastro: () => ({ itens: [{ id: "cat-sist", nome: "Sistemas" }, { id: "cat-gas", nome: "Gás" }], carregando: false }),
}));
// O formulário inteiro tem o teste dele (nova-despesa e importacoes-formulario-ui): aqui só interessa quando abre
const form = vi.hoisted(() => ({ props: null as any }));
vi.mock("@/components/financeiro/importacoes/formulario-documento", () => ({
  FormularioDocumento: (p: any) => { form.props = p; return createElement("div", { "data-form-aberto": p.d.id }, p.d.tipoLancamento); },
}));

const hoje = new Date().toISOString();
const item = (o: Partial<ItemFila> = {}): ItemFila => ({
  id: "d1", titulo: "NUVEMCONTA SISTEMAS LTDA", nome: "boleto-nuvem.pdf", criadoEm: hoje, origem: "UPLOAD", valor: 412.9,
  vencimento: "2026-12-16", lido: true, situacao: "PENDENTE", tipoLancamento: "DESPESA", ids: [o.id ?? "d1"], ...o,
});
const detalhe = (o: Partial<DetalheFila> = {}): DetalheFila => ({
  id: "d1", nome: "boleto-nuvem.pdf", tipo: "application/pdf", tamanho: 900, origem: "UPLOAD", remetente: null, criadoEm: hoje, situacao: "PENDENTE", tipoLancamento: "DESPESA", parte: 1,
  leitura: { origem: "ia", tipo: "BOLETO", fornecedorDocumento: "11444777000161", fornecedorNome: "NUVEMCONTA SISTEMAS LTDA", numeroDocumento: "88231", dataEmissao: "2026-12-13", valor: 412.9, vencimento: "2026-12-16" } as never,
  leituraErro: null, fornecedor: null, regra: { id: "r1", texto: "Nuvemconta Sistemas" },
  dados: { descricao: "Boleto 88231 · Nuvemconta", valor: 412.9, vencimento: "2026-12-16", categoriaId: "cat-sist" },
  completa: null, cliente: null, encontrados: [], anexado: false, gravadoPorRegra: null, duplicadas: [], avisos: [], conta: null, bloqueio: null, ...o,
});
const parecido = { id: "cp7", tipo: "DESPESA" as const, numero: "CP-0007", descricao: "Nuvemconta dezembro", nome: "Nuvemconta", valor: 412.9, emAberto: 412.9, vencimento: "2026-12-16", motivo: "valor" as const };
const tela = (o: Partial<TelaFila> = {}): TelaFila => ({
  aba: "pendentes", contagem: { pendentes: 2, lancados: 0, descartados: 0 },
  itens: [item(), item({ id: "d2", titulo: "cupom.png", nome: "cupom.png", valor: null, vencimento: null, lido: false })], selecionado: detalhe(),
  lancamentos: o.selecionado === null ? [] : [o.selecionado ?? detalhe()], filtro: null, ...o,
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

async function montar(t: TelaFila, podeLancar = true, mais: Record<string, unknown> = {}) {
  const { FilaImportacoes } = await import("@/components/financeiro/importacoes/fila-importacoes");
  await act(async () => { root.render(createElement(FilaImportacoes, { tela: t, podeLancar, podeReceber: true, abertoNoCelular: false, ...mais })); });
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
    const cartao = q("[data-lancamento-fila=d1]")!.textContent!;
    for (const t of ["Boleto 88231 · Nuvemconta", "412,90", "Nº 88231", "16/12/2026", "Sistemas"]) expect(cartao).toContain(t);
    expect(q("[data-criar-despesa]")!.textContent).toBe("Criar despesa");
  });

  it("Criar abre o formulário ao lado do arquivo, sem a lista; salvo, volta para a lista", async () => {
    await montar(tela());
    await clicar("[data-criar-despesa]");
    expect(q("[data-form-aberto=d1]")).not.toBeNull();
    expect(q("[data-previa-pdf]")).not.toBeNull();
    expect(q("[data-lista-fila]")!.className).toContain("lg:hidden");
    act(() => form.props.onVoltar());
    expect(q("[data-form-aberto]")).toBeNull();
    await clicar("[data-criar-despesa]");
    act(() => form.props.onCriada());
    expect(nav.push).toHaveBeenCalledWith("/financeiro/importacoes?aba=pendentes");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("Encontramos: Anexar manda o arquivo para a conta; com pagamento, abre a conta no pagamento", async () => {
    await montar(tela({ selecionado: detalhe({ encontrados: [parecido] }) }));
    expect(q("[data-encontramos]")!.textContent).toContain("Encontramos um lançamento parecido");
    expect(q("[data-encontrado=cp7]")!.textContent).toContain("CP-0007");
    respostas["POST /api/contas-pagar/importacoes/d1/anexar"] = { status: 409, corpo: { erro: "Este documento já foi lançado ou descartado. Atualize a página." } };
    await clicar("[data-anexar=cp7]");
    expect(chamadas).toEqual([`POST /api/contas-pagar/importacoes/d1/anexar {"contaId":"cp7","tipo":"DESPESA"}`]);
    expect(avisos.toast).toHaveBeenLastCalledWith("Este documento já foi lançado ou descartado. Atualize a página.", "erro");
    expect(nav.push).not.toHaveBeenCalled();
    respostas["POST /api/contas-pagar/importacoes/d1/anexar"] = { status: 200, corpo: { id: "d1", contaId: "cp7", numero: "CP-0007" } };
    await clicar("[data-anexar-editar=cp7]");
    expect(avisos.toast).toHaveBeenLastCalledWith("Arquivo anexado na conta CP-0007.");
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/contas-pagar?conta=cp7&painel=pagar");
    // Já paga: só anexar, sem informar pagamento
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela({ selecionado: detalhe({ encontrados: [{ ...parecido, emAberto: 0 }] }) }));
    expect(q("[data-anexar-editar]")).toBeNull();
    await clicar("[data-anexar=cp7]");
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/importacoes?aba=pendentes");
  });

  it("Encontramos com valor diferente: diz a diferença e anexa com o valor do boleto em um toque", async () => {
    await montar(tela({ selecionado: detalhe({ encontrados: [{ ...parecido, motivo: "diferente", diferenca: 3.5 }] }) }));
    expect(q("[data-valor-diferente]")!.textContent!.replace(/\s/g, " ")).toBe("O boleto tem R$ 3,50 a mais");
    expect(q("[data-anexar-editar]")).toBeNull();
    respostas["POST /api/contas-pagar/importacoes/d1/anexar"] = { status: 200, corpo: { id: "d1", contaId: "cp7", numero: "CP-0007", boleto: true, valor: 103.5 } };
    await clicar("[data-usar-valor=cp7]");
    expect(chamadas.at(-1)).toBe(`POST /api/contas-pagar/importacoes/d1/anexar {"contaId":"cp7","tipo":"DESPESA","usarValor":true}`);
    expect(avisos.toast.mock.lastCall![0].replace(/\s/g, " ")).toBe("Boleto na conta CP-0007, agora de R$ 103,50.");
  });

  it("Buscar lançamento: procura com o valor do documento e anexa o escolhido", async () => {
    await montar(tela());
    respostas["GET /api/contas-pagar/importacoes/buscar"] = { status: 200, corpo: { total: 1, lancamentos: [{ ...parecido, emAberto: 0 }] } };
    await clicar("[data-buscar]");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(chamadas[0]).toBe("GET /api/contas-pagar/importacoes/buscar?tipo=DESPESA&situacao=TODAS&valor=412.9");
    const achado = document.querySelector("[data-lancamento-encontrado=cp7]")!;
    expect(achado.textContent).toContain("Paga");
    respostas["POST /api/contas-pagar/importacoes/d1/anexar"] = { status: 200, corpo: { numero: "CP-0007" } };
    await act(async () => { (achado.querySelector("[data-anexar]") as HTMLElement).click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(chamadas.at(-1)).toBe(`POST /api/contas-pagar/importacoes/d1/anexar {"contaId":"cp7","tipo":"DESPESA"}`);
    expect(document.querySelector("[data-buscar-lancamento]")).toBeNull();
  });

  it("um arquivo com vários lançamentos: a lista conta, a barra marca e o lote cria, com aviso do que já existe", async () => {
    const tres = [detalhe(), detalhe({ id: "d1b", parte: 2, encontrados: [parecido] }), detalhe({ id: "d1c", parte: 3, situacao: "LANCADO", conta: { id: "cp1", numero: "CP-0042", tipo: "DESPESA" } })];
    await montar(tela({ itens: [item({ ids: ["d1", "d1b"], titulo: "fatura.pdf" })], lancamentos: tres }));
    expect(q("[data-varios-lancamentos]")!.textContent).toBe("2 lançamentos");
    expect(caixa.querySelectorAll("[data-lancamento-fila]")).toHaveLength(3);
    expect(q("[data-barra-lancamentos]")!.textContent).toContain("0 lançamentos selecionados");
    expect((q("[data-lancar-marcados]") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { (q("[data-barra-lancamentos] input") as HTMLInputElement).click(); });
    expect(q("[data-barra-lancamentos]")!.textContent).toContain("2 lançamentos selecionados");
    avisos.confirmar.mockResolvedValueOnce(false);
    await clicar("[data-lancar-marcados]");
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ mensagem: "Já existe conta parecida para 1 lançamento. Criar mesmo assim?" }));
    expect(chamadas).toEqual([]);
    respostas["POST /api/contas-pagar/importacoes/lote"] = { status: 200, corpo: { resultados: [{ id: "d1", ok: true }, { id: "d1b", ok: true }] } };
    await clicar("[data-lancar-marcados]");
    expect(chamadas).toEqual([`POST /api/contas-pagar/importacoes/lote {"acao":"lancar","ids":["d1","d1b"],"mesmoAssim":true}`]);
    // Marcar o arquivo na lista é marcar os lançamentos dele
    await act(async () => { (q("[data-item-fila=d1] input[type=checkbox]") as HTMLInputElement).click(); });
    respostas["POST /api/contas-pagar/importacoes/lote"] = { status: 200, corpo: { alterados: 2 } };
    await clicar("[data-lote-descartar]");
    expect(chamadas.at(-1)).toBe(`POST /api/contas-pagar/importacoes/lote {"acao":"descartar","ids":["d1","d1b"]}`);
  });

  it("vencimento num feriado ou fim de semana: diz até quando o boleto sai sem juros; no dia útil e na receita, nada", async () => {
    const dados = { descricao: "x", valor: 10, vencimento: "2026-12-25", categoriaId: null };
    await montar(tela({ selecionado: detalhe({ dados }) }));
    expect(document.body.textContent).toContain("25/12/2026. Feriado: Natal. Boleto sem juros até segunda, 28/12.");
    for (const o of [{ dados: { ...dados, vencimento: "2026-12-16" } }, { dados, tipoLancamento: "RECEITA" as const }]) {
      act(() => root.unmount()); root = createRoot(caixa);
      await montar(tela({ selecionado: detalhe(o) }));
      expect(document.body.textContent).not.toContain("sem juros");
    }
  });

  it("a página de cada lançamento: abre a prévia nela; com um lançamento só, não aparece", async () => {
    const na = (pagina: number, o = {}) => detalhe({ leitura: { ...detalhe().leitura!, pagina }, ...o });
    const dois = [na(1), na(4, { id: "d1b", parte: 2 })];
    await montar(tela({ lancamentos: dois }));
    expect([...caixa.querySelectorAll("[data-ver-pagina]")].map((x) => x.textContent)).toEqual(["Página 1", "Página 4"]);
    expect(q("[data-previa-pdf]")!.getAttribute("src")).toBe("/api/contas-pagar/importacoes/d1/arquivo");
    await clicar("[data-lancamento-fila=d1b] [data-ver-pagina]");
    expect(q("[data-previa-pdf]")!.getAttribute("src")).toBe("/api/contas-pagar/importacoes/d1/arquivo#page=4");
    // Com o formulário aberto, a prévia vai para a página do lançamento dele
    await clicar("[data-lancamento-fila=d1] [data-criar-despesa]");
    expect(q("[data-previa-pdf]")!.getAttribute("src")).toMatch(/#page=1$/);
    await montar(tela({ selecionado: na(1) }));
    expect(q("[data-ver-pagina]")).toBeNull();
  });

  it("Transformar em receita, no menu Ações; sem Contas a receber, a receita não cria nem anexa", async () => {
    await montar(tela());
    respostas["POST /api/contas-pagar/importacoes/lote"] = { status: 200, corpo: { alterados: 1 } };
    await clicar("[data-acoes-lancamento=d1]");
    await act(async () => { (document.querySelector("[data-item=transformar]") as HTMLElement).click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(chamadas).toEqual([`POST /api/contas-pagar/importacoes/lote {"acao":"transformar","ids":["d1"],"para":"RECEITA"}`]);
    expect(avisos.toast).toHaveBeenLastCalledWith("1 lançamento virou receita.");
    expect(nav.push).not.toHaveBeenCalled();
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela({ selecionado: detalhe({ tipoLancamento: "RECEITA", encontrados: [{ ...parecido, tipo: "RECEITA" }] }) }), true, { podeReceber: false });
    expect(q("[data-criar-despesa]")!.textContent).toBe("Criar receita");
    for (const sel of ["[data-criar-despesa]", "[data-buscar]", "[data-anexar=cp7]"]) expect((q(sel) as HTMLButtonElement).disabled, sel).toBe(true);
  });

  it("o que falta para criar aparece no cartão, e o formulário completa", async () => {
    await montar(tela({ selecionado: detalhe({ bloqueio: "Falta o valor.", dados: { descricao: "x", valor: null, vencimento: "2026-12-16", categoriaId: null } }) }));
    expect(q("[data-motivo-lancar]")!.textContent).toBe("Falta o valor. Complete no formulário.");
    expect(q("[data-valor-lancamento]")!.textContent).toBe("Sem valor");
    expect((q("[data-criar-despesa]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("as abas Automações e Integrações, e o filtro por tipo de documento", async () => {
    await montar(tela({ filtro: "BOLETO", itens: [], selecionado: null }));
    expect(q("[data-filtro-vazio]")).not.toBeNull();
    const filtro = q("[data-filtro-tipo]") as HTMLSelectElement;
    expect(filtro.value).toBe("BOLETO");
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(filtro, "NFSE"); filtro.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/importacoes?aba=pendentes&tipo=NFSE");
    expect(texto()).toContain("Automações");
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela({ itens: [], selecionado: null }), true, { ajuste: "integracoes", caixaEmail: null, whatsapp: true });
    expect(q("[data-email-indisponivel]")).not.toBeNull();
    expect(q("[data-integracao=whatsapp]")!.textContent).toContain("Mandar para Importações");
    expect(q("[data-lista-fila]")).toBeNull();
  });

  it("F8-1: na lista, Criar pergunta pelos que já têm conta parecida e só manda esses de novo", async () => {
    const LOTE = "POST /api/contas-pagar/importacoes/lote";
    await montar(tela());
    await act(async () => { (caixa.querySelector("[data-barra-lote] input[type=checkbox]") as HTMLInputElement).click(); });
    respostas[LOTE] = { status: 200, corpo: { resultados: [{ id: "d1", ok: true }, { id: "d2", ok: false, parecido: true, erro: "Já existe conta parecida." }] } };
    avisos.confirmar.mockResolvedValueOnce(false);
    await clicar("[data-lote-lancar]");
    expect(avisos.confirmar).toHaveBeenLastCalledWith(expect.objectContaining({ mensagem: "Já existe conta parecida para 1 lançamento. Criar mesmo assim?" }));
    expect(chamadas).toHaveLength(1);
    expect(avisos.toast).toHaveBeenLastCalledWith("1 conta criada. 1 ficou em Pendentes: Já existe conta parecida.", undefined);
    // Confirmado: só o parecido volta
    await act(async () => { (caixa.querySelector("[data-barra-lote] input[type=checkbox]") as HTMLInputElement).click(); });
    avisos.confirmar.mockResolvedValueOnce(true);
    await clicar("[data-lote-lancar]");
    expect(chamadas.at(-1)).toBe(`${LOTE} {"acao":"lancar","ids":["d2"],"mesmoAssim":true}`);
  });

  it("o lote: Criar despesas mostra o que ficou na fila; Descartar pede confirmação", async () => {
    await montar(tela());
    expect(q("[data-barra-lote]")!.textContent).toContain("0 registros selecionados");
    expect((q("[data-lote-lancar]") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { (caixa.querySelector("[data-barra-lote] input[type=checkbox]") as HTMLInputElement).click(); });
    expect(q("[data-barra-lote]")!.textContent).toContain("2 registros selecionados");
    respostas["POST /api/contas-pagar/importacoes/lote"] = { status: 200, corpo: { resultados: [{ id: "d1", ok: true }, { id: "d2", ok: false, erro: "Falta o valor." }] } };
    await clicar("[data-lote-lancar]");
    expect(chamadas).toEqual([`POST /api/contas-pagar/importacoes/lote {"acao":"lancar","ids":["d1","d2"]}`]);
    expect(avisos.toast).toHaveBeenLastCalledWith("1 conta criada. 1 ficou em Pendentes: Falta o valor.", undefined);
    await act(async () => { (q("[data-item-fila=d2] input[type=checkbox]") as HTMLInputElement).click(); });
    respostas["POST /api/contas-pagar/importacoes/lote"] = { status: 200, corpo: { alterados: 1 } };
    await clicar("[data-lote-descartar]");
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ confirmarTexto: "Descartar", perigo: true }));
    expect(chamadas.at(-1)).toBe(`POST /api/contas-pagar/importacoes/lote {"acao":"descartar","ids":["d2"]}`);
    expect(avisos.toast).toHaveBeenLastCalledWith("1 lançamento descartado.");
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
    expect(avisos.toast).toHaveBeenLastCalledWith("1 lançamento voltou para Pendentes.");

    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela({ aba: "lancados", itens: [item({ situacao: "LANCADO" })], selecionado: detalhe({ situacao: "LANCADO", conta: { id: "cp1", numero: "CP-0042", tipo: "DESPESA" }, gravadoPorRegra: "Nuvem" }) }));
    expect(q("[data-conta-lancada]")!.getAttribute("href")).toBe("/financeiro/contas-pagar?conta=cp1");
    expect(q("[data-gravado-por]")!.textContent).toBe("Criado pela regra Nuvem");
    expect(q("[data-barra-lote]")).toBeNull();
    expect(q("[data-criar-despesa]")).toBeNull();

    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(tela(), false);
    for (const sel of ["[data-enviar-documentos]", "[data-soltar-arquivos]", "[data-barra-lote]", "[data-criar-despesa]", "[data-descartar-documento]"]) expect(q(sel)).toBeNull();
    expect(q("[data-baixar-documento]")).not.toBeNull();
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
