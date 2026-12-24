// @vitest-environment happy-dom
/**
 * P9 do contas a pagar (docs/contas-pagar/p9-editar.md) num DOM de verdade:
 *  - o seletor de Fornecedor da despesa mostra os colaboradores num grupo próprio, no fim; escolher um manda tecnicoId
 *    (e nada de pedido de compra, que é do fornecedor);
 *  - Valor a confirmar: só dentro da repetição;
 *  - EDITAR no formulário comum: a mesma tela da Nova, aberta com a conta, sem parcelamento, sem Repetir e sem Salvar ▾;
 *    grava com PUT; o alcance na conta de uma repetição; a contraparte travada (nota, reembolso, comissão); a obra; o
 *    boleto conferido antes de enviar; a conta antiga sem competência ou categoria salva assim mesmo.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ContaDoEditar } from "@/components/financeiro/lancamento/editar-despesa";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

/** Linha digitável válida (o mesmo boleto fictício dos testes de estoque) */
const BOLETO = "10499898100000214032006561000100040099726390";

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/financeiro/lancamento/nova-despesa");
  await import("@/components/financeiro/lancamento/editar-despesa");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear(); avisos.toast.mockClear();
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
    "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
    "GET /api/cadastros/fornecedores": { status: 200, corpo: [{ id: "f1", nome: "Distribuidora Exemplo", ativo: true }] },
    // Fase 2: o campo único de fornecedor busca em todos os cadastros
    "GET /api/escolha-cadastro?papel=fornecedor": { status: 200, corpo: [{ valor: "f1", nome: "Distribuidora Exemplo", tipo: "Fornecedor", falta: false }] },
    "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Aluguel", cor: "#0E7490", ativo: true }] },
    "GET /api/pedidos-compra": { status: 200, corpo: [{ id: "pc1", numero: "PC-0007" }] },
    "GET /api/tecnicos": { status: 200, corpo: [{ id: "t1", nome: "Rafael Lima" }, { id: "t2", nome: "Ana Prado" }] },
    "GET /api/projetos": { status: 200, corpo: [{ id: "p1", rotulo: "OBR-7 — Sede (fictícia)" }, { id: "p2", rotulo: "OBR-8 — Loja (fictícia)" }] },
    "GET /api/contas-pagar/cp1/anexos": { status: 200, corpo: [] },
    "POST /api/contas-pagar": { status: 201, corpo: { id: "cp9", numero: "CP-9" } },
    "PUT /api/contas-pagar/": { status: 200, corpo: { numero: "CP-1" } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const selectComOpcao = (opcao: string) => $$("select").find((s) => [...(s as HTMLSelectElement).options].some((o) => o.value === opcao)) as HTMLSelectElement;
async function escolher(sel: HTMLSelectElement | undefined | null, v: string) {
  expect(sel).toBeTruthy();
  await act(async () => { sel!.value = v; sel!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function escolherNaBusca(campo: string, valor: string) {
  if (campo === "fornecedorId") { await abrirFornecedor(); await clicar(opcaoFornecedor(valor)); return; }
  await clicar($(`[data-campo-nome="${campo}"] [data-busca-select]`));
  await clicar($(`[data-opcao="${valor}"]`));
}
/** Fase 2: o fornecedor é o campo único (CampoCadastro): o escolhido é um botão; vazio, a busca abre no foco */
const campoFornecedor = () => $('[data-campo-nome="fornecedorId"] [data-campo-cadastro]');
async function abrirFornecedor() {
  const botao = campoFornecedor()?.querySelector("button[aria-haspopup]");
  if (botao) { await clicar(botao); return; }
  await act(async () => { (campoFornecedor()!.querySelector('input[role="combobox"]') as HTMLInputElement).focus(); });
  await esperar();
}
const opcaoFornecedor = (v: string) => $(`[data-opcao-cadastro="${v}"], [data-opcao-adicional="${v}"]`);
const valoresFornecedor = () => $$("[data-opcao-cadastro], [data-opcao-adicional]").map((o) => o.getAttribute("data-opcao-cadastro") ?? o.getAttribute("data-opcao-adicional"));
async function preencherBasico(valor = "900") {
  await digitar($('[data-campo-nome="descricao"] input'), "Pró-labore");
  await digitar($("[data-input-dinheiro]"), valor);
  await escolherNaBusca("categoriaId", "cat1");
}
const posts = () => chamadas.filter((c) => c.metodo === "POST");
const puts = () => chamadas.filter((c) => c.metodo === "PUT");

async function nova() {
  const { NovaDespesa } = await import("@/components/financeiro/lancamento/nova-despesa");
  await montar(createElement(NovaDespesa, { contaPadraoId: "cb1" }));
}

const CONTA: ContaDoEditar = {
  id: "cp1", numero: "CP-1", contraparteId: "f1", fornecedorTexto: null, fornecedorCnpj: null, colaborador: null,
  descricao: "Aluguel do galpão", valorTotal: 2500, valorPago: 0,
  dataVencimento: "2026-12-20", dataCompetencia: "2026-12-01", previsaoPagamento: null,
  formaPagamento: "PIX", contaBancariaId: "cb1", categoriaId: "cat1", centroCustoId: null, codigoReferencia: "ALG-12",
  observacao: null, linhaDigitavel: null, projetoId: null, rateio: [],
  recorrenciaId: null, recorrenciaSemFim: false, contraparteTravada: null, aceitaObra: false,
};
async function editar(extra: Partial<ContaDoEditar> = {}) {
  const { EditarDespesa } = await import("@/components/financeiro/lancamento/editar-despesa");
  await montar(createElement(EditarDespesa, { conta: { ...CONTA, ...extra } }));
}

describe("Nova despesa: o colaborador no seletor de fornecedor", () => {
  it("os colaboradores ficam num grupo próprio, no fim; escolher um manda tecnicoId e não busca pedido de compra", async () => {
    await nova();
    await abrirFornecedor();
    const opcoes = valoresFornecedor();
    expect(opcoes.slice(-2)).toEqual(["colaborador:t1", "colaborador:t2"]);
    expect(opcoes.indexOf("f1")).toBeLessThan(opcoes.indexOf("colaborador:t1"));
    expect($$('[data-campo-cadastro] [role="listbox"] p').map(txt)).toEqual(["Colaboradores"]);
    await clicar(opcaoFornecedor("colaborador:t1"));
    expect(txt(campoFornecedor())).toContain("Rafael Lima");
    expect(chamadas.some((c) => c.url.startsWith("/api/pedidos-compra"))).toBe(false);
    await preencherBasico();
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo).toMatchObject({ fornecedorId: null, tecnicoId: "t1", valorTotal: 900 });
  });

  it("com o fornecedor escolhido, vai o fornecedorId e o tecnicoId fica null", async () => {
    await nova();
    await escolherNaBusca("fornecedorId", "f1");
    await preencherBasico();
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo).toMatchObject({ fornecedorId: "f1", tecnicoId: null });
  });
});

describe("Nova despesa: Valor a confirmar", () => {
  it("só aparece dentro da repetição; marcado, vai valorEstimado na repetição", async () => {
    await nova();
    expect($("[data-valor-estimado]")).toBeNull();
    await clicar($('[data-chave-repetir] [role="switch"]'));
    const caixaEstimado = $<HTMLInputElement>("[data-valor-estimado] input")!;
    expect(caixaEstimado.checked).toBe(false);
    await clicar(caixaEstimado);
    await preencherBasico("320");
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo).toMatchObject({ valorEstimado: true, repeticao: { unidade: "MES" } });
  });

  it("sem repetição não vai valorEstimado", async () => {
    await nova();
    await preencherBasico();
    await clicar($("[data-salvar]"));
    expect(posts()[0].corpo).not.toHaveProperty("valorEstimado");
  });
});

describe("Editar despesa no formulário comum", () => {
  it("abre com a conta, sem parcelamento, sem Repetir e sem Salvar ▾; grava com PUT e avisa", async () => {
    await editar();
    // Como no Conta Azul, a descrição e a categoria aparecem como texto; o lápis abre o campo
    expect(txt($('[data-lapis-fechado="Descrição"]'))).toBe("Aluguel do galpão");
    await clicar($('[data-lapis="Descrição"]'));
    expect(($('[data-campo-nome="descricao"] input') as HTMLInputElement).value).toBe("Aluguel do galpão");
    expect(txt(campoFornecedor())).toContain("Distribuidora Exemplo");
    expect(($('[data-campo-nome="codigoReferencia"] input') as HTMLInputElement).value).toBe("ALG-12");
    expect($("[data-parcelamento]")).toBeNull();
    expect($("[data-chave-repetir]")).toBeNull();
    expect($("[data-salvar-mais]")).toBeNull();
    expect(txt($('[data-campo-nome="dataVencimento"]'))).toContain("Vencimento");

    await digitar($('[data-campo-nome="descricao"] input'), "Aluguel do galpão — dezembro");
    await clicar($("[data-salvar]"));
    expect(posts()).toHaveLength(0);
    const [put] = puts();
    expect(put.url).toBe("/api/contas-pagar/cp1");
    expect(put.corpo).toMatchObject({
      descricao: "Aluguel do galpão — dezembro", valorTotal: 2500, fornecedorId: "f1", tecnicoId: null, categoriaId: "cat1",
      dataCompetencia: "2026-12-01", dataVencimento: "2026-12-20", formaPagamento: "PIX", contaBancariaId: "cb1",
      codigoReferencia: "ALG-12", boleto: null, previsaoPagamento: null,
    });
    expect(put.corpo).not.toHaveProperty("parcelas");
    expect(put.corpo).not.toHaveProperty("repeticao");
    expect(put.corpo).not.toHaveProperty("escopo");
    expect(avisos.toast).toHaveBeenCalledWith("Conta CP-1 atualizada.");
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-pagar");
  });

  it("a previsão de pagamento e o boleto ficam abaixo da forma; o boleto com dígito errado não vai ao servidor", async () => {
    await editar();
    await digitar($('[data-campo-nome="previsaoPagamento"] input'), "18/12/2026");
    await digitar($('input[name="boleto"]'), BOLETO.slice(0, 43) + "9");
    await clicar($("[data-salvar]"));
    expect(puts()).toHaveLength(0);
    await digitar($('input[name="boleto"]'), BOLETO);
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo).toMatchObject({ boleto: BOLETO, previsaoPagamento: "2026-12-18" });
  });

  it("a chave Pix de quem recebe fica abaixo da forma; a chave que não existe não vai ao servidor", async () => {
    await editar({ chavePix: null });
    await digitar($('[data-campo-nome="chavePix"] input'), "123.456");
    await clicar($("[data-salvar]"));
    expect(puts()).toHaveLength(0);
    await digitar($('[data-campo-nome="chavePix"] input'), "contas@fornecedor.exemplo");
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo).toMatchObject({ chavePix: "contas@fornecedor.exemplo" });
  });

  it("a aba Anexo mostra os arquivos da conta (gravam na hora)", async () => {
    await editar();
    expect(chamadas.some((c) => c.url === "/api/contas-pagar/cp1/anexos")).toBe(true);
  });

  it("a conta com colaborador abre com ele escolhido; trocar para o fornecedor manda tecnicoId null", async () => {
    await editar({ contraparteId: "colaborador:t2", colaborador: { id: "t2", nome: "Ana Prado" } });
    expect(txt(campoFornecedor())).toContain("Ana Prado");
    await escolherNaBusca("fornecedorId", "f1");
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo).toMatchObject({ fornecedorId: "f1", tecnicoId: null });
  });

  it("o colaborador inativo da conta fica na lista, marcado", async () => {
    await editar({ contraparteId: "colaborador:t9", colaborador: { id: "t9", nome: "Bruno Sá" } });
    expect(txt(campoFornecedor())).toContain("Bruno Sá (inativo)");
  });

  it("a contraparte travada (a conta do reembolso): o seletor fica parado, o motivo aparece e ela não vai no corpo", async () => {
    await editar({
      contraparteId: "colaborador:t1", colaborador: { id: "t1", nome: "Rafael Lima" },
      contraparteTravada: "A conta de reembolso fica com o colaborador do reembolso.",
    });
    expect((campoFornecedor()!.querySelector("button[aria-haspopup]") as HTMLButtonElement).disabled).toBe(true);
    expect(txt($('[data-campo-nome="fornecedorId"]'))).toContain("A conta de reembolso fica com o colaborador do reembolso.");
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo).not.toHaveProperty("fornecedorId");
    expect(puts()[0].corpo).not.toHaveProperty("tecnicoId");
  });

  it("a conta antiga com o fornecedor em texto: o aviso aparece e, sem escolha, o fornecedor não vai no corpo", async () => {
    await editar({ contraparteId: "", fornecedorTexto: "Ferragens do Centro", fornecedorCnpj: "00.000.000/0001-00" });
    expect(txt($("[data-fornecedor-antigo]"))).toContain("Sem cadastro: escolha o fornecedor");
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo).not.toHaveProperty("fornecedorId");
    expect(puts()[0].corpo).not.toHaveProperty("tecnicoId");
  });

  it("a conta antiga sem competência e sem categoria salva assim mesmo (o que faltava não trava)", async () => {
    await editar({ dataCompetencia: null, categoriaId: null, dataVencimento: null });
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo).toMatchObject({ dataCompetencia: null, categoriaId: null, dataVencimento: null });
  });

  it("como no Conta Azul, Habilitar rateio fica ao lado da categoria; a ordem é a da receita", async () => {
    await editar({});
    const t = txt($("[data-bloco=informacoes]"));
    const lugares = ["Código", "ompetência", "Habilitar rateio", "Categoria", "Descrição", "Centro de custo", "Valor"].map((r) => t.indexOf(r));
    expect(lugares).not.toContain(-1);
    expect([...lugares].sort((x, y) => x - y)).toEqual(lugares);
  });

  it("a conta com rateio desligado no Editar manda rateio null (tira)", async () => {
    const rateio = [
      { categoriaId: "cat1", valor: 1500, percentual: 60, centros: [] },
      { categoriaId: "cat1", valor: 1000, percentual: 40, centros: [] },
    ];
    await editar({ rateio: rateio as never, categoriaId: "cat1" });
    const chave = $<HTMLInputElement>("[data-habilitar-rateio] input")!;
    expect(chave.checked).toBe(true);
    await clicar(chave);
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo.rateio).toBeNull();
  });

  it("a obra da conta vem marcada e vai no corpo; a recusa do servidor cai no campo", async () => {
    await editar({ aceitaObra: true, projetoId: "p2" });
    expect(chamadas.some((c) => c.url === "/api/projetos?incluir=p2")).toBe(true);
    const sel = $("[data-campo-obra-conta]") as HTMLSelectElement;
    expect(sel.value).toBe("p2");
    await escolher(sel, "p1");
    respostas["PUT /api/contas-pagar/"] = { status: 409, corpo: { erro: "A obra está inativa. Reative para alterar.", campos: { projetoId: "A obra está inativa. Reative para alterar." } } };
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo.projetoId).toBe("p1");
    expect($('[data-campo-nome="projetoId"]')!.hasAttribute("data-campo-com-erro")).toBe(true);
  });

  it("sem aceitar obra (nota, reembolso, colaborador ou sem Projetos), o campo não aparece e a obra não vai", async () => {
    await editar({ aceitaObra: false, projetoId: null });
    expect($("[data-campo-obra-conta]")).toBeNull();
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo).not.toHaveProperty("projetoId");
  });

  it("a conta de um mês fechado avisa ao abrir, com o caminho para reabrir (F5-4)", async () => {
    await editar({ mesFechado: "2026-11" });
    expect($("[data-aviso-mes-fechado]")?.textContent).toContain("Novembro de 2026 está fechado");
    expect($("[data-aviso-mes-fechado] a")?.getAttribute("href")).toBe("/financeiro/fechamento?mes=2026-11");
  });

  it("F5-5: a conta da despesa de campo mostra o valor parado, com o motivo; o resto continua editável", async () => {
    await editar({ valorTravado: "O valor vem da despesa de campo. Para mudar, desaprove a despesa na OS." });
    expect($$("input:disabled").map((i) => i.getAttribute("name") ?? i.id).length).toBe(1);
    expect(document.body.textContent).toContain("O valor vem da despesa de campo.");
    await clicar($("[data-salvar]"));
    expect(puts()).toHaveLength(1);
  });

  it("despesa paga: a orientação no alto, só categoria, competência e centro livres, e só eles vão no corpo", async () => {
    await editar({ paga: true, valorPago: 900 });
    expect(txt($("[data-aviso-paga]"))).toBe("Conta paga: só categoria, competência e centro de custo mudam. Para o resto, estorne o pagamento.");
    expect(!!$("#boleto")?.closest("fieldset[disabled]")).toBe(true);
    const travado = (el: Element | null) => (el ? !!el.closest("fieldset[disabled]") : "sem o campo");
    for (const campo of ["fornecedorId", "codigoReferencia", "descricao", "valor", "dataVencimento", "contaBancariaId", "previsaoPagamento"]) expect(travado($(`[data-campo-nome="${campo}"]`)), campo).toBe(true);
    for (const campo of ["categoriaId", "dataCompetencia"]) expect(travado($(`[data-campo-nome="${campo}"]`)), campo).toBe(false);
    expect($('fieldset [data-lapis="Categoria"]')).toBeNull();
    await digitar($('[data-campo-nome="dataCompetencia"] input'), "30/11/2026");
    await clicar($("[data-salvar]"));
    expect(puts()).toHaveLength(1);
    const { antes, ...corpo } = puts()[0].corpo;
    expect(Object.keys(corpo).sort()).toEqual(["categoriaId", "centroCustoId", "dataCompetencia"]);
    expect(corpo.dataCompetencia).toBe("2026-11-30");
    expect(antes.dataCompetencia).not.toBe("2026-11-30");
  });

  it("mês aberto: sem aviso", async () => {
    await editar();
    expect($("[data-aviso-mes-fechado]")).toBeNull();
  });
});

describe("Editar a conta de uma despesa recorrente: o alcance", () => {
  const DA_REGRA: Partial<ContaDoEditar> = { recorrenciaId: "r1" };

  it("pergunta o alcance com a ajuda de cada opção e manda o escolhido; sem rateio na conta da regra", async () => {
    respostas["PUT /api/contas-pagar/"] = { status: 200, corpo: { numero: "CP-1", alcancadas: 4 } };
    await editar(DA_REGRA);
    expect($("[data-habilitar-rateio]")).toBeNull();
    expect($("[data-alcance-edicao]")).toBeTruthy();
    expect($$("[data-escopo]").length).toBe(2);
    expect(txt($("[data-escopo='ESTA']"))).toContain("Só esta ocorrência");
    expect(txt($("[data-escopo='ESTA_E_PROXIMAS']"))).toContain("As já pagas não mudam.");

    await digitar($("[data-input-dinheiro]"), "2700");
    await clicar($("[data-escopo='ESTA_E_PROXIMAS'] input"));
    await clicar($("[data-salvar]"));
    const [put] = puts();
    expect(put.corpo.escopo).toBe("ESTA_E_PROXIMAS");
    expect(put.corpo.valorTotal).toBe(2700);
    // o aviso conta quantas outras ocorrências foram junto (a resposta disse 4)
    expect(avisos.toast).toHaveBeenCalledWith("Conta CP-1 atualizada. A regra e 3 ocorrências em aberto acompanharam.");
  });

  it("'só esta' é o padrão: manda ESTA", async () => {
    await editar(DA_REGRA);
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo.escopo).toBe("ESTA");
    expect(avisos.toast).toHaveBeenCalledWith("Conta CP-1 atualizada.");
  });

  it("a regra antiga sem fim pede o término no 'esta e as próximas'; fora da faixa, não vai ao servidor", async () => {
    await editar({ ...DA_REGRA, recorrenciaSemFim: true });
    expect($("[data-pede-termino]")).toBeNull();
    await clicar($("[data-escopo='ESTA_E_PROXIMAS'] input"));
    await digitar($("[data-ocorrencias-fim]"), "0");
    await clicar($("[data-salvar]"));
    expect(puts()).toHaveLength(0);
    await digitar($("[data-ocorrencias-fim]"), "6");
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo).toMatchObject({ escopo: "ESTA_E_PROXIMAS", ocorrencias: 6 });
  });

  it("com pagamento registrado não há escolha: a tela explica e não manda escopo", async () => {
    await editar({ ...DA_REGRA, valorPago: 500 });
    expect($("[data-alcance-travado]")).toBeTruthy();
    expect($$("[data-escopo]")).toHaveLength(0);
    expect(txt($("[data-alcance-travado]"))).toContain("o ajuste vale só para este mês");
    await clicar($("[data-salvar]"));
    expect(puts()[0].corpo.escopo).toBeUndefined();
  });

  it("conta avulsa (sem regra) não ganha pergunta nenhuma", async () => {
    await editar();
    expect($("[data-alcance-edicao]")).toBeFalsy();
  });
});

// Linha 735: a receita e a despesa abriam o Editar com blocos e botões em ordem diferente
describe("Editar no painel: a ordem é a da receita e do Conta Azul", () => {
  async function noPainel(extra: Partial<ContaDoEditar> = {}) {
    const { PainelDetalhe } = await import("@/components/financeiro/detalhe/painel-detalhe");
    const { EditarDespesa } = await import("@/components/financeiro/lancamento/editar-despesa");
    await montar(createElement(PainelDetalhe, { aberto: true, onFechar: () => {}, titulo: "Editar lançamento", children:
      createElement(EditarDespesa, { conta: { ...CONTA, ...extra }, noPainel: { onVoltar: () => {}, onSalvo: () => {}, informar: { rotulo: "Salvar e informar pagamento", motivo: null, onSalvo: () => {} } } }) }));
    return document.querySelector<HTMLElement>("[data-painel-detalhe]")!;
  }

  it("Voltar, Outras ações e Salvar ficam no rodapé preso do painel, um rodapé só", async () => {
    const p = await noPainel();
    expect(p.querySelectorAll("[data-rodape-detalhe]").length).toBe(1);
    expect([...p.querySelectorAll("[data-rodape-detalhe] button")].map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Voltar", "Outras ações", "Salvar"]);
    // os botões do formulário estão na faixa do painel, não num rodapé solto no miolo (a peça do #1841)
    expect(p.querySelector("[data-miolo-detalhe] [data-rodape-lancamento]")).toBeNull();
    // e o Salvar do rodapé grava
    await act(async () => { p.querySelector<HTMLElement>("[data-rodape-detalhe] [data-salvar]")!.click(); });
    await esperar();
    expect(chamadas.filter((c) => c.metodo === "PUT").length).toBe(1);
  });

  it("a Previsão fica ao lado do Vencimento, antes da forma e da conta", async () => {
    const p = await noPainel();
    const rotulos = [...p.querySelectorAll("[data-bloco=condicao] label")].map((l) => (l.textContent ?? "").replace("*", "").trim());
    expect(rotulos.slice(0, 4)).toEqual(["Vencimento", "Previsão de pagamento", "Forma de pagamento", "Conta de pagamento"]);
  });

  it("com rateio, a categoria e o centro de custo são um bloco próprio, entre as informações e a condição", async () => {
    const p = await noPainel({ rateio: [1, 2].map((n) => ({ categoriaId: `cat${n}`, valor: CONTA.valorTotal / 2, percentual: 50, centros: [] })) as ContaDoEditar["rateio"] });
    expect([...p.querySelectorAll("section[data-bloco] > h2")].map((h) => h.textContent)).toEqual(
      ["Informações do lançamento", "Informações de categoria e centro de custo", "Condição de pagamento"]);
  });
});
