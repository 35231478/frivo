// @vitest-environment happy-dom
/**
 * A tela da Nova compra e o Receber num DOM de verdade: a ordem dos blocos, o total ao digitar, o que cada movimento
 * pede, o corpo enviado e o erro no campo; no detalhe, Editar leva à tela cheia e a natureza da operação aparece.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { PedidoTela } from "@/lib/compras/pedido";
import { chaveHojeBR } from "@/lib/fuso";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { escolherNaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const rota = vi.hoisted(() => ({ push: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (u: string) => rota.push.push(u), refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/compras/pedidos/novo", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toasts: [] as string[], perguntas: [] as any[] }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => { avisos.toasts.push(m); }, confirmar: async (p: unknown) => { avisos.perguntas.push(p); return true; } }));

let root: Root, caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }>;
beforeEach(() => {
  chamadas.length = 0; avisos.toasts = []; rota.push = [];
  respostas = {
    "GET /api/cadastros/produtos?ativo=todos": { status: 200, corpo: [{ id: "p1", nome: "Filtro secador", unidade: "un", ativo: true }] },
    "GET /api/escolha-cadastro?papel=fornecedor": { status: 200, corpo: [{ valor: "f1", nome: "Frigelar", cpfCnpj: null, tipo: "Fornecedor", falta: false }] },
    "GET /api/cadastros/categorias-financeiras?ativo=todos": { status: 200, corpo: [{ id: "catD", nome: "Materiais", tipo: "DESPESA", ativo: true }] },
    "GET /api/compras/compradores": { status: 200, corpo: [] },
    "GET /api/compras/sugestoes": { status: 200, corpo: { itens: [] } },
    "GET /api/compras/padrao-fornecedor?fornecedorId=f1": { status: 200, corpo: { categoriaId: "catD", centroCustoId: null } },
    "POST /api/pedidos-compra": { status: 201, corpo: { id: "pc9", avisos: [] } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: url.startsWith("/api/cadastros/") || url.endsWith("/anexos") ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { quem = { role: "ADMIN" }; act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
let quem: { role: string; permissoes?: Permissoes } = { role: "ADMIN" };
async function renderizar(el: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { ...quem, children: el })); }); await esperar();
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const texto = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (e: Element | null) => { expect(e).toBeTruthy(); await act(async () => { (e as HTMLElement).click(); }); await esperar(); };
async function digitar(e: Element | null, v: string) {
  expect(e).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(e, v); e!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function selecionar(e: Element | null, v: string) {
  expect(e).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(e, v); e!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const opcoes = () => [...$<HTMLSelectElement>("[data-tipo-movimento]")!.options].map((o) => o.textContent);
const abrir = async (p: Record<string, unknown> = {}) => {
  const { FormCompra } = await import("@/components/compras/form-compra");
  await renderizar(createElement(FormCompra, { temFinanceiro: true, podeLancar: true, movimentoInicial: "COMPRA", ...p } as any));
};
async function preencher() {
  await digitar($('input[aria-label="Pesquisar fornecedor"]'), "Frig");
  await clicar($('[data-opcao-cadastro="f1"]'));
  await escolherNaBusca($("[data-item-compra='1'] [data-seletor-cadastro='produtos']"), "p1"); await esperar();
  await digitar($('[data-campo="quantidade"]'), "4");
  await digitar($('[data-campo="valorEstimado"]'), "25");
}

describe("Nova compra", () => {
  it("sem acesso às contas financeiras (Almoxarife), a Conta de pagamento some, nada é pedido e a compra segue na padrão", async () => {
    quem = { role: "OPERADOR", permissoes: montarPermissoes({ compras: ["visualizar", "gerenciar", "lancarNotas"], estoque: ["visualizar", "gerenciar"] }) };
    await abrir();
    expect(texto($("[data-pagamento-compra]"))).toContain("Forma de pagamento");
    expect(texto($("[data-pagamento-compra]"))).not.toMatch(/Conta de pagamento|Sem permissão/);
    expect(chamadas.some((c) => c.url.includes("contas-bancarias"))).toBe(false);
  });

  it("a ordem do Conta Azul e as opções do Tipo de movimento", async () => {
    await abrir();
    expect($$("[data-bloco]").map((b) => b.dataset.bloco)).toEqual(["informacoes", "itens", "total", "pagamento", "documento-fiscal", "outras"]);
    expect(opcoes()).toEqual(["Cotação de compra", "Pedido recorrente", "Pedido de compra", "Compra", "Cancelada"]);
  });

  it("Repetir compra fecha a linha do código; ligado, os campos da repetição descem; Gerar financeiro fica ao lado do título", async () => {
    await abrir();
    const linha = $("[data-codigo-referencia]")!.closest(".grid")!;
    expect(linha.lastElementChild).toBe($("[data-repetir-compra]"));
    expect($("[data-repeticao-compra]")).toBeNull();
    await clicar($("[data-repetir-compra] [role=switch]"));
    expect(linha.nextElementSibling).toBe($("[data-repeticao-compra]"));
    expect($("[data-gerar-financeiro]")!.previousElementSibling!.id).toBe("titulo-pagamento-compra");
  });

  it("Cancelada ao criar: a compra inteira com o motivo, sem pagamento nem repetição (636)", async () => {
    await abrir({ movimentoInicial: "PEDIDO" });
    await selecionar($("[data-tipo-movimento]"), "CANCELADA");
    expect($$("[data-bloco]").map((b) => b.dataset.bloco)).toEqual(["informacoes", "itens", "total", "outras"]);
    expect($("[data-repetir-compra]")).toBeNull();
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
    for (const t of ["Informe o motivo.", "Escolha o fornecedor."]) expect(texto(document.body)).toContain(t);
    await preencher();
    await digitar($("[data-motivo-cancelamento]"), "Fornecedor sem estoque");
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toMatchObject({ movimento: "CANCELADA", motivoCancelamento: "Fornecedor sem estoque", fornecedorId: "f1", repetir: null, parcelas: [], notaCompraId: null });
    expect(avisos.toasts).toEqual(["Compra salva."]);
  });

  it("a nota na compra nova: os itens vêm dela, sem recebimento nem pagamento, e o id vai ao salvar (641)", async () => {
    respostas["GET /api/compras/notas-disponiveis?fornecedorId=f1"] = { status: 200, corpo: [{ id: "n1", numero: "75584", serie: "1", dataEmissao: "2026-12-01", valorTotal: 100, itens: [{ produtoId: "p1", descricao: "Filtro secador", quantidade: 4, unidade: "un", valorUnitario: 25 }] }] };
    await abrir();
    expect(texto($("[data-bloco='documento-fiscal']"))).toContain("Escolha o fornecedor para ver as notas.");
    await digitar($('input[aria-label="Pesquisar fornecedor"]'), "Frig");
    await clicar($('[data-opcao-cadastro="f1"]'));
    await clicar($("[data-vincular-nota]"));
    await clicar($("[data-nota-disponivel='n1'] button"));
    expect(texto($("[data-nota-escolhida='n1']"))).toContain("NF 75584");
    expect($("[data-bloco='pagamento']")).toBeNull();
    expect(texto(document.body)).not.toContain("Hora de recebimento");
    await clicar($("[data-salvar-pedido]"));
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post, texto($("[data-resumo-erros]"))).toBeTruthy();
    expect(post.corpo).toMatchObject({ movimento: "COMPRA", notaCompraId: "n1", itens: [{ produtoId: "p1", quantidade: 4, valorEstimado: 25 }] });
  });

  it("sem Gerenciar, não oferece Compra; sem o módulo Financeiro, não há categoria nem pagamento", async () => {
    await abrir({ podeLancar: false, temFinanceiro: false, movimentoInicial: "PEDIDO" });
    expect(opcoes()).not.toContain("Compra");
    expect($("[data-bloco='pagamento']")).toBeNull();
    expect(texto(document.body)).not.toContain("Categoria de despesa");
  });

  it("total da linha e da compra ao digitar; a categoria vem do fornecedor; Compra salva com o corpo certo", async () => {
    await abrir();
    await preencher();
    expect(texto($("[data-total-item]"))).toContain("R$ 100,00");
    await digitar($('[data-custo="frete"]'), "20");
    await digitar($('[data-custo="desconto"]'), "10");
    expect($("[data-total-compra]")!.dataset.totalCompra).toBe("110");
    await selecionar($("[data-condicao-pagamento]"), "2");
    expect(texto($("[data-editar-parcelas] summary"))).toBe("Editar parcelas (2)");
    await clicar($("[data-salvar-pedido]"));
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post, texto($("[data-resumo-erros]"))).toBeTruthy();
    expect(post.corpo).toMatchObject({ tipoCompra: "PRODUTO", movimento: "COMPRA", fornecedorId: "f1", categoriaId: "catD", dataCompra: chaveHojeBR(), dataRecebimento: chaveHojeBR(), frete: 20, desconto: 10, gerarFinanceiro: true, repetir: null });
    expect(post.corpo.itens).toEqual([{ id: null, produtoId: "p1", descricao: "Filtro secador", quantidade: 4, unidade: "un", valorEstimado: 25 }]);
    expect(post.corpo.parcelas.map((p: any) => p.valor)).toEqual([55, 55]);
    expect(avisos.toasts).toEqual(["Compra salva."]);
    expect(rota.push).toEqual(["/compras/pedidos"]);
  });

  it("desconto em R$ ou %, com o seletor antes do campo: o % acompanha os itens e vai em reais; acima de 100 não salva", async () => {
    await abrir();
    await preencher();
    const campo = $("[data-desconto-compra]")!;
    expect(texto(campo)).toBe("R$%");
    expect(campo.firstElementChild!.querySelector("[data-desconto-tipo]")).toBeTruthy();
    expect($("label[for='" + $('[data-custo="desconto"]')!.id + "']")?.textContent).toContain("Desconto");
    await clicar($('[data-desconto-tipo="%"]'));
    await digitar($('[data-custo="desconto"]'), "7,5");
    expect($("[data-total-compra]")!.dataset.totalCompra).toBe("92.5");
    expect(texto($("[data-resumo-compra]"))).toContain("Desconto (7,5%)− R$ 7,50");
    // Mudou a quantidade: o desconto acompanha
    await digitar($('[data-campo="quantidade"]'), "8");
    expect($("[data-total-compra]")!.dataset.totalCompra).toBe("185");
    await digitar($('[data-custo="desconto"]'), "120");
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
    expect(document.body.textContent).toContain("O desconto em % vai de 0 a 100.");
    await digitar($('[data-custo="desconto"]'), "7,5");
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toMatchObject({ desconto: 15 });
  });

  it("o que falta aparece no campo e nada é enviado; a Cotação não pede fornecedor", async () => {
    await abrir();
    await digitar($('[data-campo="descricao"]'), "Filtro");
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
    for (const t of ["Escolha o fornecedor.", "Escolha o produto do cadastro.", "Informe o valor.", "Escolha a categoria."]) expect(texto(document.body)).toContain(t);
    await selecionar($("[data-tipo-movimento]"), "COTACAO");
    expect($("[data-bloco='pagamento']")).toBeNull();
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toMatchObject({ movimento: "COTACAO", fornecedorId: null, parcelas: [] });
  });

  it("Pedido recorrente liga Repetir compra; serviço tira a coluna Produto", async () => {
    await abrir();
    await selecionar($("[data-tipo-movimento]"), "RECORRENTE");
    expect($("[data-repeticao-compra]")).toBeTruthy();
    expect(texto(document.body)).not.toContain("Hora de recebimento");
    await clicar($$('[data-tipo-compra] button')[1]);
    expect($("[data-seletor-cadastro='produtos']")).toBeNull();
  });

  it("o erro da rota vai para o campo", async () => {
    respostas["POST /api/pedidos-compra"] = { status: 400, corpo: { erro: "Confira os campos.", campos: { codigoReferencia: "Código de referência: no máximo 60 caracteres." } } };
    await abrir();
    await preencher();
    await clicar($("[data-salvar-pedido]"));
    expect(texto(document.body)).toContain("Código de referência: no máximo 60 caracteres.");
    expect(rota.push).toEqual([]);
  });
});

const PEDIDO: PedidoTela = {
  id: "pc1", numero: "PCI-2026-0002", status: "SOLICITADO", statusEm: "2026-10-27T12:00:00Z", criadoEm: "2026-10-27T12:00:00Z", prazoNecessario: "2026-11-05",
  observacao: null, motivo: "Reposição", tokenPublico: "tok1", versao: "v1", solicitante: { id: "u1", nome: "Ana" }, comprador: null,
  fornecedor: { id: "f1", nome: "Frigelar", email: null, telefone: null, ativo: true }, origem: { tipo: "AVULSO" } as PedidoTela["origem"],
  itens: [{ id: "i1", produtoId: "p1", produtoNome: "Filtro secador", descricao: "Filtro secador", quantidade: 4, unidade: "un", valorEstimado: 25, valorReal: null, recebido: 0 }],
  eventos: [], notas: [], recebimentos: [], podeEditar: true, podeEnviar: true, podeDesvincular: true, podeReceber: true,
  compra: {
    tipoCompra: "PRODUTO", movimento: "PEDIDO", dataCompra: "2026-10-27", codigoReferencia: "REF-1", categoria: { id: "catD", nome: "Materiais" }, centroCusto: null, conta: null,
    formaPagamento: "PIX", custos: { frete: 20, seguro: 0, impostos: 0, outrasDespesas: 0, desconto: 0 }, parcelas: [{ vencimento: "2026-11-10", valor: 60 }, { vencimento: "2026-12-10", valor: 60 }],
    gerarFinanceiro: true, totalItens: 100, total: 120, recorrencia: null, recebidaEm: null, podeAlterar: true, naoAlterar: null, anexos: [],
  },
};

describe("Detalhe e Receber", () => {
  it("no cartão, cada parcela vence na fatura dela (padrão Conta Azul)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
    const buscar = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => String(url).includes("/api/cadastros/contas-bancarias")
      ? new Response(JSON.stringify([{ id: "vs", nome: "Visa", ativo: true, tipo: "CARTAO_CREDITO", diaFechamento: 20, diaVencimento: 28 }]), { headers: { "Content-Type": "application/json" } })
      : buscar(url, init)));
    const { usePagamentoCompra, BlocoPagamento } = await import("@/components/compras/pagamento-compra");
    let p!: import("@/components/compras/pagamento-compra").PagamentoCompra;
    await renderizar(createElement(() => { p = usePagamentoCompra({ contaBancariaId: "vs", condicao: 3 }, 300, "2026-12-22"); return createElement(BlocoPagamento, { p }); }));
    expect(p.plano.map((x) => x.vencimento)).toEqual(["2027-01-28", "2027-02-28", "2027-03-28"]);
    expect(texto(document.body)).toContain("Fatura de jan/2027");
    await act(async () => { p.setPrimeiro("2027-01-10"); });
    expect(p.plano.map((x) => x.vencimento)).toEqual(["2027-01-10", "2027-02-10", "2027-03-10"]);
    vi.useRealTimers();
  });

  it("Editar leva à tela cheia; natureza da operação, total e pagamento previsto à vista", async () => {
    const { PedidoPainel } = await import("@/components/compras/pedido-painel");
    await renderizar(createElement(PedidoPainel, { inicial: PEDIDO }));
    expect($("[data-editar-pedido]")!.getAttribute("href")).toBe("/compras/pedidos/pc1/editar");
    expect(texto($("[data-natureza-operacao]"))).toBe("Natureza da operação: Atualiza o estoque: sim · Gera financeiro: sim");
    expect($("[data-total-compra]")!.dataset.totalCompra).toBe("120");
    expect(texto($("[data-parcelas-previstas]"))).toContain("10/11/2026 · R$ 60,00");
  });

  it("a edição abre com os dados gravados e manda a versão; Cancelada pede o motivo", async () => {
    await abrir({ pedido: PEDIDO });
    expect(opcoes()).toContain("Cancelada");
    expect($("[data-total-compra]")!.dataset.totalCompra).toBe("120");
    await clicar($("[data-salvar-pedido]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.corpo).toMatchObject({ versao: "v1", movimento: "PEDIDO", codigoReferencia: "REF-1", formaPagamento: "PIX", parcelas: PEDIDO.compra!.parcelas, itens: [{ id: "i1" }] });
  });

  it("compra com nota: o que veio dela fica à vista e travado; categoria, código e observação se editam (633)", async () => {
    const contas = [{ id: "cp1", numero: "CP-0010", vencimento: "2026-11-10", valor: 118, situacao: "A pagar" }];
    const daNotaLancada = { categoria: { id: "catD", nome: "Materiais" }, centroCusto: null, contas };
    const comNota = { ...PEDIDO, status: "CONCLUIDO", podeEditar: false, itens: [{ ...PEDIDO.itens[0], recebido: 4, valorPago: 27 }], notas: [{ notaId: "n1", numero: "20/1", emitente: "Frigelar", dataEmissao: "2026-10-28T12:00:00Z", automatico: false, itens: [] }],
      compra: { ...PEDIDO.compra!, movimento: "COMPRA", categoria: null, pelaNota: true, resumo: { totalItens: 108, custos: PEDIDO.compra!.custos, daNota: 10, total: 118 } } };
    await abrir({ pedido: comNota, daNotaLancada });
    expect($("[data-aviso-compra-com-nota]")).toBeTruthy();
    for (const s of ["[data-tipo-movimento]", "[data-campo='quantidade']", "[data-campo='valorEstimado']", "[data-campo='descricao']", "input[aria-label='Data da compra']"]) expect($(s)!.matches(":disabled, fieldset:disabled *"), s).toBe(true);
    expect($("[data-itens-travados]")).toBeTruthy();
    for (const s of ["[data-adicionar-item]", "[data-excluir-item]", "[data-custo]", "[data-bloco='pagamento']", "[data-vincular-nota]"]) expect($(s), s).toBeNull();
    expect($("[data-total-compra]")!.dataset.totalCompra).toBe("118");
    expect(texto($("[data-outros-da-nota]"))).toBe("Impostos, frete e desconto da nota+ R$ 10,00");
    expect(texto($("[data-conta-da-nota='cp1']"))).toBe("CP-0010 · vence 10/11/2026 · A pagarR$ 118,00");
    await digitar($("[data-codigo-referencia]"), "INT-9");
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toMatchObject({ versao: "v1", movimento: "COMPRA", codigoReferencia: "INT-9", categoriaId: "catD", itens: [{ id: "i1", quantidade: 4, valorEstimado: 25 }] });
  });

  it("Editar na nota sem pedido: a compra nasce ligada à nota, com o que veio dela travado (633)", async () => {
    const notaFixa = { id: "n9", numero: "88", serie: "1", dataEmissao: "2026-10-20", valorTotal: 60, fornecedorId: "f1", itens: [{ produtoId: "p1", descricao: "Filtro secador", quantidade: 2, unidade: "un", valorUnitario: 30 }] };
    await abrir({ notaFixa, daNotaLancada: { categoria: { id: "catD", nome: "Materiais" }, centroCusto: null, contas: [] } });
    expect($("[data-soltar-nota]")).toBeNull();
    expect($("[data-outros-da-nota]")).toBeNull();
    await digitar($("[data-codigo-referencia]"), "AV-1");
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toMatchObject({ movimento: "COMPRA", notaCompraId: "n9", classificarContas: true, fornecedorId: "f1", dataCompra: "2026-10-20", categoriaId: "catD", codigoReferencia: "AV-1", itens: [{ produtoId: "p1", quantidade: 2, valorEstimado: 30 }] });
  });

  it("o tipo travado mostra o motivo ao lado do campo (636)", async () => {
    const motivo = "Mercadoria já recebida: o tipo não muda. Para voltar atrás, use Devolver ou Excluir.";
    await abrir({ pedido: { ...PEDIDO, compra: { ...PEDIDO.compra!, travaMovimento: motivo } } });
    expect($<HTMLSelectElement>("[data-tipo-movimento]")!.disabled).toBe(true);
    expect(texto(document.body)).toContain(motivo);
  });

  it("compra cancelada: trocar o tipo reabre a compra inteira; sem trocar, não salva (636)", async () => {
    await abrir({ pedido: { ...PEDIDO, status: "CANCELADO", podeEditar: false, compra: { ...PEDIDO.compra!, movimento: "CANCELADA", soTipo: true, travaMovimento: null } } });
    expect($("[data-motivo-cancelamento]")).toBeNull();
    expect($$("[data-bloco]").map((b) => b.dataset.bloco)).toEqual(["informacoes"]);
    await clicar($("[data-salvar-pedido]"));
    expect(texto(document.body)).toContain("Escolha outro tipo de movimento.");
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    await selecionar($("[data-tipo-movimento]"), "COTACAO");
    expect($$("[data-bloco]").map((b) => b.dataset.bloco)).toContain("itens");
    await clicar($("[data-salvar-pedido]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toMatchObject({ movimento: "COTACAO", versao: "v1" });
  });

  it("compra já lançada: Vincular nota traz também a por lançar, e a pergunta diz o que sai e a diferença (641)", async () => {
    const { VincularNota } = await import("@/components/compras/vincular-nota");
    respostas["GET /api/pedidos-compra/pc1/notas-disponiveis"] = { status: 200, corpo: [{ id: "nA", numero: "40", serie: "1", dataEmissao: "2026-12-01", valorTotal: 120, sozinha: false }, { id: "nB", numero: "41", serie: "1", dataEmissao: "2026-12-01", valorTotal: 90, sozinha: true }] };
    respostas["POST /api/compras/notas/nB/vinculos"] = { status: 201, corpo: { criados: 1 } };
    await renderizar(createElement(VincularNota, { pedidoId: "pc1", valorCompra: 120 } as any));
    await clicar($("[data-vincular-nota]"));
    expect(texto($("[data-nota-disponivel='nA']"))).toContain("Por lançar");
    expect(texto($("[data-nota-disponivel='nB']"))).toContain("Lançada");
    await clicar($("[data-nota-disponivel='nB'] button"));
    const pergunta = avisos.perguntas.at(-1);
    expect([pergunta.titulo, pergunta.mensagem.replace(/\s+/g, " ")]).toEqual(["Vincular a NF 41?", "Esta nota já foi lançada sozinha: a entrada no estoque e as contas em aberto dela saem. Ficam as da compra. A nota é de R$ 90,00 e a compra, de R$ 120,00."]);
    expect(chamadas).toContainEqual(expect.objectContaining({ metodo: "POST", url: "/api/compras/notas/nB/vinculos", corpo: { pedidoId: "pc1" } }));
  });

  it("Receber já traz o combinado e manda data, categoria, forma e as parcelas; em parte, as parcelas se ajustam", async () => {
    respostas["POST /api/pedidos-compra/pc1/recebimentos"] = { status: 201, corpo: { valorTotal: 120, contas: [{}, {}], avisos: [] } };
    const { ReceberCompra } = await import("@/components/compras/receber-compra");
    const feito = vi.fn();
    await renderizar(createElement(ReceberCompra, { pedido: PEDIDO, aberto: true, onFechar: () => {}, onFeito: feito }));
    expect($("[data-total-receber]")!.dataset.totalReceber).toBe("120");
    await digitar($("[data-qtd-receber]"), "2");
    expect(texto($("[data-parcelas-previa]"))).toContain("R$ 35,00");
    await digitar($("[data-qtd-receber]"), "4");
    await clicar($("[data-confirmar-receber]"));
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post, texto($("[data-erro-receber]"))).toBeTruthy();
    expect(post.corpo).toMatchObject({ data: chaveHojeBR(), formaPagamento: "PIX", categoriaId: "catD", gerarFinanceiro: true, frete: 20, planoParcelas: PEDIDO.compra!.parcelas });
    expect(feito).toHaveBeenCalled();
  });

  it("Receber mais do que o pedido: avisa na linha, sem recusar, e manda a sobra", async () => {
    respostas["POST /api/pedidos-compra/pc1/recebimentos"] = { status: 201, corpo: { valorTotal: 145, contas: [{}, {}], avisos: [] } };
    const { ReceberCompra } = await import("@/components/compras/receber-compra");
    await renderizar(createElement(ReceberCompra, { pedido: PEDIDO, aberto: true, onFechar: () => {}, onFeito: () => {} }));
    expect($("[data-a-mais]")).toBeNull();
    await digitar($("[data-qtd-receber]"), "5");
    expect(texto($("[data-a-mais]"))).toBe("1 un a mais que o pedido");
    await clicar($("[data-confirmar-receber]"));
    const post = chamadas.filter((c) => c.metodo === "POST").at(-1)!;
    expect(post, texto($("[data-erro-receber]"))).toBeTruthy();
    expect(post.corpo.itens).toEqual([{ pedidoItemId: "i1", quantidade: 5, valorUnitario: 25, aMais: 1 }]);
  });
});
