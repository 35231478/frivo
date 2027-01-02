// @vitest-environment happy-dom
/**
 * NOVA VENDA NO FORMULÁRIO (23/12, comparada com o Conta Azul) — num DOM de verdade, com o fetch falso:
 *  - o título muda com o tipo; a venda tem situação, número, data, classificação, pagamento, observações e informações
 *    fiscais, e não tem validade; o orçamento continua sem nada disso (e manda tudo vazio);
 *  - Em andamento só grava: não aprova, não gera OS nem cobrança; editar uma venda nunca abre aprovando;
 *  - parcelas editadas uma a uma vão como estão; a soma errada trava o salvar;
 *  - Trocar vendedor só com a permissão; recorrência com Término em Personalizar.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const rota = vi.hoisted(() => ({ replace: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: (u: string) => { rota.replace.push(u); }, back: vi.fn() }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const foiPara: string[] = [];

const BASE = {
  clientes: [{ id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara", email: "compras@hospital.exemplo" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [], tecnicos: [], termoTemplates: [],
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  chamadas.length = 0; foiPara.length = 0; rota.replace.length = 0;
  sessionStorage.clear();
  respostas = {
    "GET /api/clientes/c1/tabela-preco": { status: 200, corpo: null },
    "POST /api/orcamentos": { status: 201, corpo: { id: "o1" } },
    "POST /api/orcamentos/o1/enviar": { status: 200, corpo: { emailEnviado: true, para: "compras@hospital.exemplo" } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.spyOn(window.location, "assign").mockImplementation((u: string | URL) => { foiPara.push(String(u)); });
  vi.spyOn(window.location, "replace").mockImplementation((u: string | URL) => { foiPara.push(String(u)); });
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

async function montar(props: Record<string, unknown> = {}, permissoes = permissoesTotais()) {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(OrcamentoForm as any, { mode: "novo", clienteIdInicial: "c1", ...BASE, ...props }) }));
  });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
async function escolher(el: HTMLSelectElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
async function adicionarServico() {
  // A venda nova abre só com descrição e valor: os itens aparecem ao ligar Detalhar itens
  if (!$("[data-itens-da-venda]")) await clicar($("[data-detalhar-itens] [role=switch]"));
  await digitar($("input[placeholder='Pesquisar serviço ou produto por nome ou código...']"), "Limpe");
  await clicar($$("button").find((b) => b.textContent?.includes("Limpeza de split")));
}
const salvar = async () => { await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await esperar(); await esperar(); };
const postOrcamento = () => chamadas.find((c) => c.metodo === "POST" && c.url === "/api/orcamentos")?.corpo;
const envios = () => chamadas.filter((c) => c.metodo === "POST" && c.url.endsWith("/enviar"));

const VENDA = { codigo: "ORC-2027-0010", vendedorId: "u1", vendedores: [{ id: "u1", nome: "Marina Lopes" }, { id: "u2", nome: "Caio Prado" }], podeTrocar: true };
const titulo = () => $("[role=dialog]")!.getAttribute("aria-labelledby")!.split(" ").map((id) => document.getElementById(id)?.textContent).join(" ");
const campos = () => $$("[data-form-secao] label, details label").map((l) => l.textContent!.replace("*", "").trim());
const aprovacoes = () => chamadas.filter((c) => c.metodo === "POST" && c.url.endsWith("/aprovacao-equipe"));
const avulsa = async (p: Record<string, unknown> = {}) => { await montar({ venda: VENDA, ...p }); await clicar($("[data-tipo-venda-opcao=AVULSA]")); };

describe("a tela muda com o tipo", () => {
  it("Orçamento → Venda avulsa → Venda recorrente: título, campos e volta", async () => {
    await montar({ venda: VENDA });
    expect(titulo()).toContain("Novo orçamento");
    expect(campos().some((c) => c.startsWith("Validade"))).toBe(true);
    expect($<HTMLSelectElement>("[data-situacao-venda]")!.value).toBe("EM_ANDAMENTO");
    expect($("[data-vendedor-venda]")).not.toBeNull();
    // Categoria, centro de custo e vendedor, nesta ordem; as Informações fiscais já abertas
    expect(campos().filter((c) => /^(Categoria financeira|Centro de custo|Vendedor)/.test(c)).map((c) => c.split(" ")[0])).toEqual(["Categoria", "Centro", "Vendedor"]);
    expect($<HTMLDetailsElement>("[data-bloco-recolhido=informacoes-fiscais]")!.open).toBe(true);
    // A ordem do Conta Azul: tipo, situação, número, cliente e data
    expect(campos().slice(0, 7).filter((c) => /^(Situação|Número|Cliente|Data)/.test(c)).map((c) => c.split(" ")[0])).toEqual(["Situação", "Número", "Cliente", "Data"]);

    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    expect(titulo()).toContain("Nova venda");
    for (const s of ["[data-situacao-venda]", "[data-numero-venda]", "[data-campo-nome=categoriaId]", "[data-campo-nome=centroCustoId]", "[data-pagamento-venda]", "[data-bloco-recolhido=observacoes-pagamento]", "[data-bloco-recolhido=informacoes-fiscais]"]) expect($(s), s).not.toBeNull();
    expect($<HTMLInputElement>("[data-numero-venda]")!.value).toBe("ORC-2027-0010");
    expect($<HTMLSelectElement>("[data-situacao-venda]")!.value).toBe("APROVADA");
    expect(campos().some((c) => c.startsWith("Validade"))).toBe(false);
    expect(document.body.textContent).toContain("Total da venda");

    await clicar($("[data-tipo-venda-opcao=RECORRENTE]"));
    expect(titulo()).toContain("Nova venda recorrente");
    expect($("[data-campo-nome=categoriaId]")).not.toBeNull();
    expect($("[data-parcelas-orcamento]")).toBeNull();

    await clicar($("[data-tipo-venda-opcao=ORCAMENTO]"));
    expect(titulo()).toContain("Novo orçamento");
    expect($<HTMLSelectElement>("[data-situacao-venda]")!.value).toBe("EM_ANDAMENTO");
    expect($("[data-pagamento-venda]")).not.toBeNull();
  });

  it("à vista mostra 100% e o valor na linha do pagamento; na recorrente, não", async () => {
    await montar({ venda: VENDA });
    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    expect($<HTMLInputElement>("[data-percentual-a-vista]")!.value).toBe("100,00");
    expect($<HTMLInputElement>("[data-valor-a-vista]")!.disabled).toBe(true);
    await clicar($("[data-tipo-venda-opcao=RECORRENTE]"));
    expect($("[data-percentual-a-vista]")).toBeNull();
  });

  it("a categoria padrão da empresa já vem no registro novo e vai no salvar", async () => {
    await montar({ venda: { ...VENDA, categoriaPadrao: { id: "cat-padrao", nome: "Serviços avulsos" } } });
    await adicionarServico();
    await salvar();
    expect(postOrcamento().categoriaId).toBe("cat-padrao");
  });

  it("orçamento sem mexer em nada: sem data da venda, sem vencimento e sem número no corpo", async () => {
    await montar({ venda: VENDA });
    await adicionarServico();
    await salvar();
    expect(postOrcamento()).toMatchObject({ dataVenda: null, parcelasPlano: null, categoriaId: null, contaBancariaId: null, observacaoPagamento: null });
    expect(postOrcamento()).not.toHaveProperty("vendedorId");
    expect(postOrcamento()).not.toHaveProperty("codigo");
    expect(aprovacoes()).toHaveLength(0);
  });

  it("as observações internas ficam embaixo, recolhidas, depois dos itens; preenchidas, abrem; dentro da OS, nas Informações", async () => {
    await montar({ venda: VENDA });
    const bloco = () => $<HTMLDetailsElement>("[data-bloco-recolhido=observacoes-internas]");
    expect(bloco()!.open).toBe(false);
    const busca = $("input[placeholder='Pesquisar serviço ou produto por nome ou código...']")!;
    expect(busca.compareDocumentPosition(bloco()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($$("[data-observacoes-internas]")).toHaveLength(1);
    act(() => root?.unmount()); document.body.innerHTML = "";
    await montar({ embutido: { osId: "os1", onSalvo: vi.fn(), onCancelar: vi.fn() } });
    expect(bloco()).toBeNull();
    expect($$("[data-observacoes-internas]")).toHaveLength(1);
  });

  it("dentro da OS não há campo de venda nem chave dela no corpo; o pagamento é o mesmo bloco", async () => {
    await montar({ embutido: { osId: "os1", onSalvo: vi.fn(), onCancelar: vi.fn() } });
    await adicionarServico();
    await salvar();
    const corpo = chamadas.find((c) => c.metodo === "POST" && c.corpo?.clienteId)?.corpo;
    expect(corpo).toBeTruthy();
    expect(corpo).not.toHaveProperty("dataVenda");
    expect($("[data-situacao-venda]")).toBeNull();
    expect($("[data-pagamento-venda]")).toBeTruthy();
  });
});

describe("salvar a venda", () => {
  it("Aprovada: grava data, vencimento e forma, sem validade, e registra a aprovação", async () => {
    await avulsa();
    await adicionarServico();
    await escolher($<HTMLSelectElement>("[data-forma-venda]"), "PIX");
    await salvar();
    const corpo = postOrcamento();
    expect(corpo.dataVenda).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(corpo.validadeEm).toBeNull();
    expect(corpo.formaPagamento).toBe("PIX");
    expect(corpo.parcelasPlano).toEqual([{ vencimento: corpo.dataVenda, valor: 500 }]);
    expect(aprovacoes()).toHaveLength(1);
  });

  it("Em andamento: só grava; nada de OS nem cobrança", async () => {
    await avulsa();
    await escolher($<HTMLSelectElement>("[data-situacao-venda]"), "EM_ANDAMENTO");
    await adicionarServico();
    await salvar();
    expect(postOrcamento().dataVenda).toBeTruthy();
    expect(aprovacoes()).toHaveLength(0);
  });

  it("sem a permissão de aprovar, a Venda avulsa continua travada", async () => {
    const p = permissoesTotais() as any;
    p.orcamentos.aprovar = false;
    await montar({ venda: VENDA }, p);
    expect($<HTMLInputElement>("[data-tipo-venda-opcao=AVULSA]")!.disabled).toBe(true);
  });

  it("parcelas: a entrada digitada redivide o resto; a última vai como está e a soma errada trava", async () => {
    await avulsa();
    await adicionarServico();
    await escolher($<HTMLSelectElement>("[data-parcelas-orcamento]"), "2");
    expect($("[data-parcelas-da-venda]")!.getAttribute("data-parcelas-da-venda")).toBe("2");
    await clicar($("[data-editar-parcelas]"));
    const valores = () => $$<HTMLInputElement>("[data-parcelas-da-venda] input").filter((i) => /valor/i.test(i.getAttribute("aria-label") ?? ""));
    expect(valores()).toHaveLength(2);
    await digitar(valores()[0], "300");
    expect(Number(valores()[1].value.replace(",", "."))).toBe(200);
    await digitar(valores()[1], "150");
    await salvar();
    expect(postOrcamento()).toBeUndefined();
    await digitar(valores()[1], "200");
    await salvar();
    expect(postOrcamento().parcelasPlano.map((p: any) => p.valor)).toEqual([300, 200]);
    expect(postOrcamento().parcelas).toBe(2);
  });

  it("conta de recebimento: só para quem vê o Financeiro", async () => {
    const semFinanceiro = { ...permissoesTotais(), financeiro: {}, configuracoes: {} } as any;
    await montar({ venda: VENDA }, semFinanceiro);
    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    expect($("[data-pagamento-venda]")).not.toBeNull();
    expect($("[data-campo-nome=contaBancariaId]")).toBeNull();
    expect(chamadas.some((c) => c.url.includes("contas-bancarias"))).toBe(false);
    act(() => root.unmount()); caixa.remove();
    await avulsa();
    expect($("[data-campo-nome=contaBancariaId]")).not.toBeNull();
  });

  it("vendedor: outro vai no corpo; sem a permissão, o campo fica travado", async () => {
    await avulsa();
    await escolher($<HTMLSelectElement>("[data-vendedor-venda]"), "u2");
    await adicionarServico();
    await salvar();
    expect(postOrcamento().vendedorId).toBe("u2");
    act(() => root.unmount()); caixa.remove();
    await avulsa({ venda: { ...VENDA, podeTrocar: false } });
    expect($<HTMLSelectElement>("[data-vendedor-venda]")!.disabled).toBe(true);
  });
});

describe("venda sem detalhar itens", () => {
  const simples = async (d: string, v: string) => { await digitar($("[data-descricao-simples]"), d); await digitar($("[data-valor-simples]"), v); };
  it("abre só com descrição e valor; vira um serviço livre", async () => {
    await montar({ venda: VENDA, vendaInicial: "AVULSA" });
    expect($("[data-itens-da-venda]")).toBeNull();
    expect($("[data-detalhar-itens]")!.getAttribute("data-detalhar-itens")).toBe("0");
    await salvar();
    expect(postOrcamento()).toBeUndefined();
    expect(document.body.textContent).toContain("Informe a descrição.");
    await simples("Conserto de compressor", "850,5");
    await salvar();
    expect(postOrcamento()).toMatchObject({ produtos: [], servicos: [{ catalogoId: null, descricao: "Conserto de compressor", quantidade: 1, valorUnitario: 850.5, valorTotal: 850.5 }] });
    expect(postOrcamento().parcelasPlano[0].valor).toBe(850.5);
    expect(aprovacoes()).toHaveLength(1);
  });
  it("Nova venda de produto: a linha é de produto, e trocar o tipo leva a linha junto", async () => {
    await montar({ venda: VENDA, vendaInicial: "AVULSA", itemInicial: "PRODUTO" });
    await simples("Controle remoto", "120");
    await escolher($<HTMLSelectElement>("[data-tipo-simples]"), "SERVICO");
    await escolher($<HTMLSelectElement>("[data-tipo-simples]"), "PRODUTO");
    await salvar();
    expect(postOrcamento()).toMatchObject({ servicos: [], produtos: [{ descricao: "Controle remoto", valorUnitario: 120 }] });
  });
  it("com item do cadastro, Detalhar itens não desliga; no orçamento não há a chave", async () => {
    await avulsa();
    await adicionarServico();
    expect($<HTMLButtonElement>("[data-detalhar-itens] [role=switch]")!.disabled).toBe(true);
    await clicar($("[data-tipo-venda-opcao=ORCAMENTO]"));
    expect($("[data-detalhar-itens]")).toBeNull();
    expect($("[data-itens-da-venda]")).not.toBeNull();
  });
});

describe("Conta Azul: forma por parcela, natureza, cliente, data e nota", () => {
  it("cada parcela com a sua forma, e a forma fica quando o vencimento muda", async () => {
    await avulsa();
    await adicionarServico();
    await escolher($<HTMLSelectElement>("[data-parcelas-orcamento]"), "2");
    await clicar($("[data-editar-parcelas]"));
    await escolher($<HTMLSelectElement>("[data-forma-parcela='1']"), "PIX");
    await digitar($("[data-campo-nome=parcelasPlano] input"), "10/02/2027");
    await salvar();
    expect(postOrcamento().parcelasPlano).toEqual([{ vencimento: "2027-02-10", valor: 250, forma: "PIX" }, { vencimento: "2027-03-10", valor: 250, forma: null }]);
  });
  it("natureza: vem a do perfil do cliente (só com produto) e vai no corpo quando é outra", async () => {
    respostas["GET /api/orcamentos/destinatario"] = { status: 200, corpo: { unidades: [], contatos: [], cliente: { cidade: null, estado: null, inadimplente: true, perfilNfe: "CONTRIBUINTE" } } };
    const naturezas = [{ id: "n1", nome: "Venda a consumidor", tipo: "VENDA", destinatario: "NAO_CONTRIBUINTE" }, { id: "n2", nome: "Venda a contribuinte", tipo: "VENDA", destinatario: "CONTRIBUINTE" }];
    await montar({ venda: { ...VENDA, naturezas }, vendaInicial: "AVULSA", itemInicial: "PRODUTO" });
    expect($("[data-inadimplente]")).not.toBeNull();
    expect($("[data-atalho-do-cliente] a")!.getAttribute("href")).toBe("/clientes/c1");
    expect($("[data-natureza-venda]")).toBeNull();
    await digitar($("[data-descricao-simples]"), "Controle"); await digitar($("[data-valor-simples]"), "100");
    expect($<HTMLSelectElement>("[data-natureza-venda]")!.value).toBe("n2");
    await escolher($<HTMLSelectElement>("[data-natureza-venda]"), "n1");
    await salvar();
    expect(postOrcamento().naturezaId).toBe("n1");
  });
  it("orçamento: a data vai no corpo", async () => {
    await montar({ venda: VENDA });
    await digitar($("[data-campo-nome=dataOrcamento] input"), "05/01/2027");
    await adicionarServico();
    await salvar();
    expect(postOrcamento()).toMatchObject({ dataOrcamento: "2027-01-05", dataVenda: null });
  });
  it("Salvar e emitir nota fiscal: registra a venda e abre a Cobrança com a emissão", async () => {
    await avulsa();
    await adicionarServico();
    await clicar($("[data-salvar-e-emitir]"));
    await esperar();
    expect(aprovacoes()).toHaveLength(1);
    expect(foiPara.concat(rota.replace).some((u) => u.includes("/orcamentos/o1?aba=cobranca&emitir=nfse"))).toBe(true);
  });
  it("em andamento ou sem permissão fiscal, o botão não aparece", async () => {
    await avulsa();
    await escolher($<HTMLSelectElement>("[data-situacao-venda]"), "EM_ANDAMENTO");
    expect($("[data-salvar-e-emitir]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    const p = permissoesTotais() as any; p.financeiro.fiscal = false; p.financeiro.emitirNfe = false;
    await montar({ venda: VENDA }, p); await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    expect($("[data-salvar-e-emitir]")).toBeNull();
  });
});

describe("lote 2: número, itens, desconto, frete e rodapé", () => {
  const PRODUTOS = [{ id: "p1", nome: "Capacitor", descricao: null, unidade: "UN", valorPadrao: 100 }];
  const adicionarProduto = async () => {
    await digitar($("input[placeholder='Pesquisar serviço ou produto por nome ou código...']"), "Capac");
    await clicar($("[data-opcao-catalogo=p1]"));
  };
  const valor = (d: string) => $(`[data-valor=${d}]`)!.textContent;

  it("orçamento Aprovado: salvar registra a aprovação; trocar o tipo volta a situação dele", async () => {
    await montar({ venda: VENDA });
    await escolher($<HTMLSelectElement>("[data-situacao-venda]"), "APROVADA");
    await adicionarServico();
    await salvar();
    expect(postOrcamento()).toMatchObject({ dataVenda: null });
    expect(postOrcamento().parcelasPlano).toHaveLength(1);
    expect(aprovacoes()[0].corpo.observacao).toBe("Aprovação registrada no formulário");
    await clicar($("[data-tipo-venda-opcao=AVULSA]")); await clicar($("[data-tipo-venda-opcao=ORCAMENTO]"));
    expect($<HTMLSelectElement>("[data-situacao-venda]")!.value).toBe("EM_ANDAMENTO");
  });
  it("orçamento em andamento: o vencimento é opcional; escolhido, vai no corpo", async () => {
    await montar({ venda: VENDA });
    await adicionarServico();
    await digitar($("[data-campo-nome=parcelasPlano] input"), "10/03/2027");
    await salvar();
    expect(postOrcamento().parcelasPlano).toEqual([{ vencimento: "2027-03-10", valor: 500 }]);
  });
  it("número trocado vai no corpo; o repetido volta no campo", async () => {
    respostas["POST /api/orcamentos"] = { status: 409, corpo: { erro: "O número ORC-7 já está em uso.", campos: { codigo: "O número ORC-7 já está em uso." } } };
    await avulsa();
    await adicionarServico();
    await digitar($("[data-numero-venda]"), "ORC-7");
    await salvar();
    expect(postOrcamento().codigo).toBe("ORC-7");
    expect($("[data-campo-nome=codigo] [data-erro-campo]")?.textContent ?? $("[data-campo-nome=codigo]")!.textContent).toContain("já está em uso");
  });
  it("uma tabela só: serviço e produto na mesma lista, separados no corpo; a linha em branco escolhe o tipo", async () => {
    await montar({ venda: VENDA, catalogoProdutos: PRODUTOS });
    expect($$("[data-itens-da-venda] [role=table]")).toHaveLength(1);
    await adicionarProduto(); await adicionarServico();
    expect($$("[data-item-linha]").map((l) => l.getAttribute("data-grupo"))).toEqual(["SERVICO", "PRODUTO"]);
    await clicar($$("button").find((b) => b.textContent?.includes("Linha em branco")));
    await digitar($$<HTMLInputElement>("[data-item-linha][data-grupo=SERVICO] [aria-label='Descrição do item']")[1], "Suporte");
    await escolher($$<HTMLSelectElement>("select[data-grupo-item]")[0], "PRODUTO");
    await salvar();
    expect(postOrcamento().servicos.map((l: any) => l.descricao)).toEqual(["Limpeza de split"]);
    expect(postOrcamento().produtos.map((l: any) => l.descricao)).toEqual(["Suporte", "Capacitor"]);
  });
  it("um desconto só: em R$ é repartido entre serviços e produtos; o frete entra no total", async () => {
    await montar({ venda: VENDA, catalogoProdutos: PRODUTOS });
    await adicionarServico();
    expect($("[data-frete]")).toBeNull();
    await adicionarProduto();
    await digitar($("[data-desconto-valor]"), "60");
    await digitar($("[data-frete]"), "40");
    expect([valor("itens"), valor("desconto"), valor("frete")].map((v) => v!.replace(/[^\d,.]/g, ""))).toEqual(["600,00", "60,00", "40,00"]);
    expect(valor("total-geral")).toContain("580,00");
    await salvar();
    expect(postOrcamento()).toMatchObject({ descontoServicos: 50, tipoDescontoServicos: "VALOR", descontoProdutos: 10, tipoDescontoProdutos: "VALOR", frete: 40 });
  });
  it("registro antigo com um desconto em cada grupo: abrir e salvar não muda; outro desconto vale para os dois", async () => {
    respostas["PUT /api/orcamentos/o9"] = { status: 200, corpo: { id: "o9" } };
    const abrir = () => montar({ mode: "editar", venda: VENDA, inicial: { id: "o9", nome: "X", clienteId: "c1", tipo: "COMUM", issAliquota: 0, ordensServicoIds: [], descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 5, tipoDescontoProdutos: "VALOR",
      servicos: [{ id: "a", descricao: "Limpeza", quantidade: 1, valorUnitario: 500, valorTotal: 500 }], produtos: [{ id: "b", descricao: "Filtro", quantidade: 1, valorUnitario: 100, valorTotal: 100 }] } });
    await abrir();
    expect($("[data-descontos-diferentes]")).not.toBeNull();
    await salvar();
    const put = () => chamadas.filter((c) => c.metodo === "PUT").at(-1)!.corpo;
    expect(put()).toMatchObject({ descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 5, tipoDescontoProdutos: "VALOR" });
    // Salvo, a tela sai: a segunda mudança é numa abertura nova
    act(() => root.unmount()); caixa.remove(); await abrir();
    await clicar($("[data-desconto-tipo=PERCENTUAL]"));
    await digitar($("[data-desconto-valor]"), "20");
    await salvar();
    expect(put()).toMatchObject({ descontoServicos: 20, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 20, tipoDescontoProdutos: "PERCENTUAL" });
  });
  it("rodapé: Cancelar antes do Salvar, e a seta com outra venda e imprimir", async () => {
    respostas["POST /api/orcamentos"] = { status: 201, corpo: { id: "o1", tokenPublico: "tok1" } };
    await avulsa();
    const textos = $$("[data-rodape-orcamento] button").map((b) => b.textContent!.trim()).filter(Boolean);
    expect([textos[0], textos.includes("Salvar")]).toEqual(["Cancelar", true]);
    await adicionarServico();
    await clicar($("[data-salvar-mais]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"))).toEqual(["salvar-emitir", "salvar-outra", "salvar-imprimir"]);
    await clicar($("[data-item=salvar-imprimir]")); await esperar();
    expect(foiPara.at(-1)).toBe("/orcamento/tok1/imprimir");
    act(() => root.unmount()); caixa.remove(); await avulsa(); await adicionarServico();
    await clicar($("[data-salvar-mais]")); await clicar($("[data-item=salvar-outra]")); await esperar();
    expect(foiPara.at(-1)).toBe("/orcamentos/novo?venda=avulsa");
  });
});

describe("Criar venda e venda aprovada", () => {
  const INICIAL = { id: "o9", codigo: "ORC-9", nome: "Manutenção", clienteId: "c1", tipo: "COMUM", produtos: [], ordensServicoIds: [], descontoServicos: 0, descontoProdutos: 0, issAliquota: 0,
    dataOrcamento: "2026-11-01", servicos: [{ servicoId: "s1", catalogoId: "s1", descricao: "Limpeza de split", quantidade: 1, valorUnitario: 500, valorTotal: 500, unidade: "UN" }] };
  beforeEach(() => { respostas["PUT /api/orcamentos/o9"] = { status: 200, corpo: { id: "o9", vendaEditada: { aviso: null, fatura: null } } }; });
  const put = () => chamadas.find((c) => c.metodo === "PUT")?.corpo;

  it("rascunho: abre como venda aprovada de hoje, e salvar registra a aprovação", async () => {
    await montar({ mode: "editar", venda: VENDA, criarVenda: true, inicial: INICIAL });
    expect(titulo()).toContain("Nova venda ORC-9");
    expect($$<HTMLInputElement>("[data-tipo-venda-opcao]").filter((o) => !o.disabled).map((o) => o.dataset.tipoVendaOpcao)).toEqual(["AVULSA"]);
    expect($<HTMLSelectElement>("[data-situacao-venda]")!.value).toBe("APROVADA");
    await salvar();
    expect(put().dataVenda).not.toBe("2026-11-01");
    expect(put().dataVenda).toMatch(/^\d{4}-/);
    expect(aprovacoes()).toHaveLength(1);
  });
  it("aprovada: salvar só manda o PUT (o servidor refaz a cobrança); itens travados avisam o motivo", async () => {
    await montar({ mode: "editar", venda: VENDA, aprovada: { travaItens: "A OS 12 já começou: os itens não mudam." }, inicial: { ...INICIAL, dataVenda: "2026-11-01" } });
    expect($<HTMLSelectElement>("[data-situacao-venda]")!.disabled).toBe(true);
    expect($("[data-itens-travados]")!.textContent).toContain("A OS 12 já começou");
    expect($<HTMLFieldSetElement>("[data-itens-da-venda]")!.disabled).toBe(true);
    await salvar();
    expect(put()).toMatchObject({ dataVenda: "2026-11-01" });
    expect(aprovacoes()).toHaveLength(0);
    expect(foiPara).toContain("/orcamentos/o9");
  });
});

describe("editar uma venda em andamento", () => {
  it("abre como venda, com os dados dela, e salvar não aprova", async () => {
    await montar({ mode: "editar", venda: VENDA, inicial: {
      id: "o9", codigo: "ORC-2027-0009", nome: "Venda de filtros", clienteId: "c1", tipo: "COMUM", servicos: [{ servicoId: "s1", descricao: "Limpeza de split", quantidade: 1, valorUnitario: 500, valorTotal: 500, unidade: "UN" }], produtos: [],
      parcelas: 2, dataVenda: "2026-12-20", parcelasPlano: [{ vencimento: "2027-01-05", valor: 100 }, { vencimento: "2027-03-05", valor: 400 }], observacaoPagamento: "Pagar na entrega", formaPagamento: "PIX",
    } });
    expect(titulo()).toContain("Editar venda ORC-2027-0009");
    expect($<HTMLSelectElement>("[data-situacao-venda]")!.value).toBe("EM_ANDAMENTO");
    expect($<HTMLDetailsElement>("[data-bloco-recolhido=observacoes-pagamento]")!.open).toBe(true);
    await salvar();
    const put = chamadas.find((c) => c.metodo === "PUT")?.corpo;
    expect(put).toMatchObject({ dataVenda: "2026-12-20", parcelas: 2, parcelasPlano: [{ vencimento: "2027-01-05", valor: 100 }, { vencimento: "2027-03-05", valor: 400 }], observacaoPagamento: "Pagar na entrega" });
    expect(aprovacoes()).toHaveLength(0);
  });
});

describe("recorrente", () => {
  it("Término em Personalizar: as ocorrências viram a vigência; a frequência recalcula", async () => {
    await montar({ venda: VENDA });
    await clicar($("[data-tipo-venda-opcao=RECORRENTE]"));
    await escolher($<HTMLSelectElement>("[data-termino]"), "PERSONALIZAR");
    await digitar($("[data-ocorrencias]"), "9");
    await digitar($("[data-repetir-quantidade]"), "2");
    expect($<HTMLInputElement>("[data-ocorrencias]")!.value).toBe("9");
    await adicionarServico();
    await digitar($$<HTMLInputElement>("[data-campo-nome=valorMensal] input")[0], "1200");
    await salvar();
    expect(Number(postOrcamento().vigenciaMeses)).toBe(18);
    expect(Number(postOrcamento().valorMensal)).toBe(1200);
    expect(postOrcamento().dataVenda).toBeNull();
  });
});

describe("entrada no orçamento (01/01)", () => {
  const entrada = () => $("[data-entrada]");
  const abrir = async (p: Record<string, unknown> = {}) => { await montar({ venda: VENDA, ...p }); await adicionarServico(); };

  it("recolhida: sem pedir, a tela e o que se grava são os de sempre", async () => {
    await abrir();
    expect(entrada()).toBeNull();
    expect($$("[data-pagamento-venda] label").map((l) => l.textContent!.replace("*", "").trim())).toEqual(["Forma de pagamento", "Conta de recebimento", "Percentual (%)", "Valor (R$)", "Condição de pagamento", "Vencimento"]);
    await salvar();
    expect(postOrcamento().parcelasPlano).toBeNull();
  });

  it("30% e o resto em 3: o plano vai com a entrada e o saldo; remover volta ao de antes", async () => {
    await abrir();
    await clicar($("[data-por-entrada]"));
    await salvar();
    expect(postOrcamento()).toBeUndefined();
    expect(entrada()!.textContent).toContain("Informe o percentual da entrada.");
    await digitar($("[data-entrada] [data-desconto-valor]"), "30");
    expect(entrada()!.textContent).toContain("150,00");
    await digitar($("[data-campo-nome=dataEntrada] input"), "10/01/2027");
    await escolher($<HTMLSelectElement>("[data-parcelas-orcamento]"), "3");
    await salvar();
    expect(postOrcamento().parcelasPlano).toEqual([
      { vencimento: "2027-01-10", valor: 150, entrada: { tipo: "PERCENTUAL", valor: 30 } },
      { vencimento: "2027-02-09", valor: 116.68 }, { vencimento: "2027-03-09", valor: 116.66 }, { vencimento: "2027-04-09", valor: 116.66 },
    ]);
  });

  it("remover a entrada volta ao que era", async () => {
    await abrir();
    await clicar($("[data-por-entrada]"));
    await digitar($("[data-entrada] [data-desconto-valor]"), "30");
    await clicar($("[data-tirar-entrada]"));
    expect(entrada()).toBeNull();
    await salvar();
    expect(postOrcamento().parcelasPlano).toBeNull();
  });

  it("cada vencimento e valor se ajusta; o valor digitado na linha da entrada vira o combinado", async () => {
    await abrir();
    await clicar($("[data-por-entrada]"));
    await clicar($("[data-entrada] [data-desconto-tipo=VALOR]"));
    await digitar($("[data-entrada] [data-desconto-valor]"), "200");
    await digitar($("[data-campo-nome=dataEntrada] input"), "10/01/2027");
    await escolher($<HTMLSelectElement>("[data-parcelas-orcamento]"), "2");
    await clicar($("[data-editar-parcelas]"));
    const campo = (rotulo: string) => {
      const el = $(`[data-tabela-parcelas] [aria-label="${rotulo}"]`);
      return el instanceof HTMLInputElement ? el : el!.querySelector("input");
    };
    await digitar(campo("Vencimento da parcela 3"), "25/03/2027");
    await digitar(campo("Valor da parcela 1"), "250,00");
    await salvar();
    expect(postOrcamento().parcelasPlano).toEqual([
      { vencimento: "2027-01-10", valor: 250, entrada: { tipo: "VALOR", valor: 250 } },
      { vencimento: "2027-02-09", valor: 125 }, { vencimento: "2027-03-25", valor: 125 },
    ]);
  });

  it("maior que o total não salva", async () => {
    await abrir();
    await clicar($("[data-por-entrada]"));
    await clicar($("[data-entrada] [data-desconto-tipo=VALOR]"));
    await digitar($("[data-entrada] [data-desconto-valor]"), "500");
    await salvar();
    expect(postOrcamento()).toBeUndefined();
    expect(entrada()!.textContent).toContain("A entrada precisa ser menor que o total.");
  });
});

describe("editar um orçamento com entrada", () => {
  it("abre com a entrada e as parcelas do saldo, e salvar não muda nada", async () => {
    const plano = [{ vencimento: "2027-01-10", valor: 150, forma: "PIX", entrada: { tipo: "PERCENTUAL", valor: 30 } }, { vencimento: "2027-02-20", valor: 200 }, { vencimento: "2027-03-20", valor: 150 }];
    await montar({ mode: "editar", venda: VENDA, inicial: {
      id: "o9", codigo: "ORC-2027-0009", nome: "Limpeza", clienteId: "c1", tipo: "COMUM", servicos: [{ servicoId: "s1", descricao: "Limpeza de split", quantidade: 1, valorUnitario: 500, valorTotal: 500, unidade: "UN" }], produtos: [],
      parcelas: 2, dataOrcamento: "2027-01-02", parcelasPlano: plano,
    } });
    expect($<HTMLInputElement>("[data-entrada] [data-desconto-valor]")!.value).toBe("30");
    expect($<HTMLSelectElement>("[data-parcelas-orcamento]")!.value).toBe("2");
    await salvar();
    expect(chamadas.find((c) => c.metodo === "PUT")?.corpo.parcelasPlano).toEqual(plano);
  });
});
