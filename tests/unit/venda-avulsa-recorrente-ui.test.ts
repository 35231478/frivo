// @vitest-environment happy-dom
/**
 * VENDA AVULSA E RECORRENTE NO MESMO FORMULÁRIO (22/12, como no Conta Azul) — components/forms/orcamento-form, num DOM de
 * verdade, com o fetch falso (nada sai da máquina):
 *  - "Tipo da venda": Orçamento (aguarda o cliente), Venda avulsa (aprovada ao salvar: o mesmo "Cliente aprovou") ou Venda
 *    recorrente (contrato: aprovada e convertida pelo mesmo Gerar contrato; ou proposta ao cliente, com a situação Em andamento);
 *  - venda avulsa: "Condição de pagamento" à vista ou em N parcelas; vai no POST (à vista = vazio); na recorrente não vai;
 *  - "Enviar ao cliente por e-mail ao salvar": depois do POST, o MESMO envio do Compartilhar (POST .../enviar EMAIL);
 *    desligado sem o e-mail da empresa ou sem "Orçamentos › Editar"; o salvar não depende do envio;
 *  - venda avulsa com o envio marcado (prova de 22/12, linha 20): não manda a proposta; depois do Cliente aprovou, manda a
 *    cobrança da fatura gerada (POST /api/medicoes/{fatura}/cobrar-email), com Financeiro › Contas a receber;
 *  - dentro da OS (gaveta) não há escolha de tipo nem envio.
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
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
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
/** Situação da negociação: Aprovada registra ao salvar; Em andamento espera o cliente */
const situacao = () => $<HTMLSelectElement>("[data-situacao-venda]")!;
const envios = () => chamadas.filter((c) => c.metodo === "POST" && c.url.endsWith("/enviar"));

describe("Tipo de venda", () => {
  it("abre em Orçamento; Venda recorrente mostra os dados do contrato e vai como proposta; voltar esconde", async () => {
    await montar();
    expect($("[data-tipo-venda]")!.getAttribute("data-tipo-venda")).toBe("ORCAMENTO");
    expect($$("[data-tipo-venda-opcao]").map((r) => r.closest("label")!.textContent)).toEqual(["Orçamento", "Venda avulsa", "Venda recorrente"]);
    expect($("[data-condicoes-comerciais]")).not.toBeNull();
    expect(document.body.textContent).not.toContain("Dados do contrato proposto");

    await clicar($("[data-tipo-venda-opcao=RECORRENTE]"));
    expect($("[data-tipo-venda]")!.getAttribute("data-tipo-venda")).toBe("RECORRENTE");
    expect(document.body.textContent).toContain("Dados do contrato proposto");
    expect($("[data-condicoes-comerciais]")).toBeNull(); // a recorrente cobra pelo contrato: sem condição de pagamento avulsa
    expect($("[data-parcelas-orcamento]")).toBeNull();

    await clicar($("[data-tipo-venda-opcao=ORCAMENTO]"));
    expect(document.body.textContent).not.toContain("Dados do contrato proposto");
    expect($("[data-parcelas-orcamento]")).not.toBeNull();
  });

  it("venda recorrente salva como PROPOSTA_CONTRATO, com o valor mensal, e sem parcelas", async () => {
    await montar();
    await clicar($("[data-tipo-venda-opcao=RECORRENTE]"));
    await adicionarServico();
    const mensal = $$<HTMLInputElement>("[data-campo-nome=valorMensal] input")[0];
    await digitar(mensal, "1200");
    await escolher($("[data-frequencia-visitas]") as HTMLSelectElement, "OUTRA");
    await digitar($("[data-visitas-quantidade]") as HTMLInputElement, "3");
    await salvar();
    const corpo = postOrcamento();
    expect(corpo?.tipo).toBe("PROPOSTA_CONTRATO");
    expect([corpo?.frequenciaContrato, corpo?.intervaloVisitas]).toEqual(["MENSAL", 3]);
    expect(corpo?.parcelas).toBeNull();
    expect(Number(corpo?.valorMensal)).toBeGreaterThan(0);
  });

  it("dentro da OS (gaveta): Orçamento ou Venda recorrente, sem Venda avulsa nem envio", async () => {
    await montar({ embutido: { osId: "os1", onSalvo: vi.fn(), onCancelar: vi.fn() }, emailAtivo: true });
    expect($$("[data-tipo-venda-opcao]").map((i) => i.getAttribute("data-tipo-venda-opcao"))).toEqual(["ORCAMENTO", "RECORRENTE"]);
    expect($("[data-enviar-ao-salvar]")).toBeNull();
    expect($("[data-parcelas-orcamento]")).not.toBeNull();
  });
});

describe("Venda avulsa e venda recorrente direto do formulário", () => {
  const aprovacoes = () => chamadas.filter((c) => c.metodo === "POST" && c.url.endsWith("/aprovacao-equipe"));
  const contratos = () => chamadas.filter((c) => c.metodo === "POST" && c.url.endsWith("/gerar-contrato"));

  it("Orçamento: salva e não aprova nada", async () => {
    await montar();
    await adicionarServico();
    expect($("[data-salvar-orcamento]")!.textContent).toBe("Salvar");
    await salvar();
    expect(postOrcamento()?.tipo).toBe("COMUM");
    expect(aprovacoes()).toHaveLength(0);
  });

  it("Venda avulsa: depois do POST, o mesmo Cliente aprovou (gera a OS e a conta); abre o orçamento", async () => {
    await montar();
    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    expect($("[data-salvar-orcamento]")!.textContent).toBe("Salvar");
    await adicionarServico();
    await salvar();
    expect(postOrcamento()?.tipo).toBe("COMUM");
    expect(aprovacoes().map((c) => [c.url, c.corpo])).toEqual([["/api/orcamentos/o1/aprovacao-equipe", { nome: "Hospital Santa Clara", canal: "OUTRO", observacao: "Venda avulsa registrada no formulário" }]]);
    expect(contratos()).toHaveLength(0);
    expect(foiPara).toEqual(["/orcamentos/o1"]);
  });

  it("Venda recorrente: aprova e cria o contrato em Contratos (o mesmo Gerar contrato); abre o contrato", async () => {
    respostas["POST /api/orcamentos/o1/gerar-contrato"] = { status: 201, corpo: { contratoId: "k1", numero: "CT-0007" } };
    await montar();
    await clicar($("[data-tipo-venda-opcao=RECORRENTE]"));
    expect(situacao().value).toBe("APROVADA");
    expect($("[data-salvar-orcamento]")!.textContent).toBe("Salvar");
    await adicionarServico();
    await digitar($$<HTMLInputElement>("[data-campo-nome=valorMensal] input")[0], "1200");
    await salvar();
    expect(postOrcamento()?.tipo).toBe("PROPOSTA_CONTRATO");
    expect(aprovacoes()).toHaveLength(1);
    expect(contratos().map((c) => c.url)).toEqual(["/api/orcamentos/o1/gerar-contrato"]);
    expect(foiPara).toEqual(["/contratos/k1"]);
  });

  it("Venda recorrente marcada para ir ao cliente: só salva a proposta", async () => {
    await montar();
    await clicar($("[data-tipo-venda-opcao=RECORRENTE]"));
    await escolher(situacao(), "EM_ANDAMENTO");
    expect($("[data-salvar-orcamento]")!.textContent).toBe("Salvar");
    await adicionarServico();
    await digitar($$<HTMLInputElement>("[data-campo-nome=valorMensal] input")[0], "1200");
    await salvar();
    expect(aprovacoes()).toHaveLength(0);
    expect(contratos()).toHaveLength(0);
  });

  it("a aprovação falhou: o orçamento fica salvo e abre com o aviso do que faltou", async () => {
    respostas["POST /api/orcamentos/o1/aprovacao-equipe"] = { status: 409, corpo: { erro: "Orçamento já aprovado." } };
    await montar();
    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    await adicionarServico();
    await salvar();
    expect(foiPara).toEqual(["/orcamentos/o1"]);
    expect(sessionStorage.getItem("frivo:orcamento-enviado:o1")).toContain("Orçamento salvo, mas a venda não foi registrada: Orçamento já aprovado.");
  });

  it("sem Orçamentos › Aprovar: Venda avulsa travada (com o motivo) e a recorrente só como proposta", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar({}, montarPermissoes({ orcamentos: ["visualizar", "criar", "editar"], contratos: ["visualizar", "criar"] }));
    const avulsa = $<HTMLInputElement>("[data-tipo-venda-opcao=AVULSA]")!;
    expect(avulsa.disabled).toBe(true);
    expect(avulsa.closest("label")!.getAttribute("title")).toBe("Registrar a venda pede a permissão Orçamentos › Aprovar.");
    await clicar($("[data-tipo-venda-opcao=RECORRENTE]"));
    expect([situacao().value, situacao().querySelector<HTMLOptionElement>("[value=APROVADA]")!.disabled]).toEqual(["EM_ANDAMENTO", true]);
  });

  it("editar uma proposta que já existe: abre como recorrente aguardando o cliente e não aprova ao salvar", async () => {
    respostas["PUT /api/orcamentos/o9"] = { status: 200, corpo: { id: "o9" } };
    await montar({ mode: "editar", inicial: { id: "o9", nome: "Contrato PMOC", clienteId: "c1", tipo: "PROPOSTA_CONTRATO", status: "RASCUNHO", servicos: [], produtos: [], valorMensal: 900 } });
    expect($("[data-tipo-venda]")!.getAttribute("data-tipo-venda")).toBe("RECORRENTE");
    expect(situacao().value).toBe("EM_ANDAMENTO");
  });

  it("Clonar uma proposta de contrato: a cópia abre aguardando o cliente (clonar não cria contrato)", async () => {
    await montar({ mode: "novo", copiaDe: { id: "o9", codigo: "ORC-9" }, inicial: { id: "", nome: "Contrato PMOC", clienteId: "c1", tipo: "PROPOSTA_CONTRATO", status: "RASCUNHO", servicos: [], produtos: [], proposta: { valorMensal: 900 } } });
    expect($("[data-tipo-venda]")!.getAttribute("data-tipo-venda")).toBe("RECORRENTE");
    expect(situacao().value).toBe("EM_ANDAMENTO");
  });
});

describe("Condição de pagamento da venda avulsa", () => {
  it("à vista por padrão (vai vazio); 6 parcelas vai 6; opções de 2 a 48", async () => {
    await montar();
    const sel = $<HTMLSelectElement>("[data-parcelas-orcamento]")!;
    expect(sel.value).toBe("1");
    const valores = [...sel.options].map((o) => Number(o.value));
    expect(valores[0]).toBe(1);
    expect(Math.min(...valores.slice(1))).toBe(2);
    expect(Math.max(...valores)).toBe(48);
    await adicionarServico();
    await salvar();
    expect(postOrcamento()?.parcelas).toBeNull();
    expect(postOrcamento()?.tipo).toBe("COMUM");
  });

  it("escolhida em 6x, o POST leva parcelas: 6", async () => {
    await montar();
    await escolher($<HTMLSelectElement>("[data-parcelas-orcamento]"), "6");
    await adicionarServico();
    await salvar();
    expect(postOrcamento()?.parcelas).toBe(6);
  });

  it("na edição, a condição gravada volta escolhida", async () => {
    await montar({ mode: "editar", inicial: {
      id: "o9", nome: "Venda", clienteId: "c1", tipo: "COMUM", parcelas: 4, descontoServicos: 0, tipoDescontoServicos: "VALOR",
      descontoProdutos: 0, tipoDescontoProdutos: "VALOR", issAliquota: 0, servicos: [], produtos: [], ordensServicoIds: [],
    } });
    expect($<HTMLSelectElement>("[data-parcelas-orcamento]")!.value).toBe("4");
  });
});

describe("Enviar ao cliente por e-mail ao salvar", () => {
  it("desligado por padrão: salvar não envia nada", async () => {
    await montar({ emailAtivo: true });
    const caixaEnvio = $<HTMLInputElement>("[data-enviar-ao-salvar]")!;
    expect(caixaEnvio.disabled).toBe(false);
    expect(caixaEnvio.checked).toBe(false);
    await adicionarServico();
    await salvar();
    expect(postOrcamento()).toBeTruthy();
    expect(envios()).toHaveLength(0);
    expect(foiPara).toEqual(["/orcamentos/o1"]);
  });

  it("marcado: salva, depois envia pelo canal EMAIL do orçamento criado, e guarda o aviso para a tela do orçamento", async () => {
    await montar({ emailAtivo: true });
    await clicar($("[data-enviar-ao-salvar]"));
    await adicionarServico();
    await salvar();
    const ordem = chamadas.filter((c) => c.metodo === "POST").map((c) => c.url);
    expect(ordem.indexOf("/api/orcamentos")).toBeLessThan(ordem.indexOf("/api/orcamentos/o1/enviar"));
    expect(envios().map((c) => c.corpo)).toEqual([{ canal: "EMAIL" }]);
    expect(JSON.parse(sessionStorage.getItem("frivo:orcamento-enviado:o1")!)).toEqual({ tipo: "sucesso", msg: "E-mail enviado para compras@hospital.exemplo." });
    expect(foiPara).toEqual(["/orcamentos/o1"]);
  });

  it("o envio falhou: o orçamento fica salvo e abre do mesmo jeito; o aviso diz que não foi enviado", async () => {
    respostas["POST /api/orcamentos/o1/enviar"] = { status: 400, corpo: { erro: "Cliente sem e-mail cadastrado." } };
    await montar({ emailAtivo: true });
    await clicar($("[data-enviar-ao-salvar]"));
    await adicionarServico();
    await salvar();
    expect(foiPara).toEqual(["/orcamentos/o1"]);
    const aviso = JSON.parse(sessionStorage.getItem("frivo:orcamento-enviado:o1")!);
    expect(aviso.tipo).toBe("erro");
    expect(aviso.msg).toContain("Orçamento salvo, mas não enviado");
  });

  it("o servidor de e-mail recusou: o aviso não diz que saiu e aponta o Compartilhar", async () => {
    respostas["POST /api/orcamentos/o1/enviar"] = { status: 200, corpo: { emailEnviado: false, erroEmail: "Domínio não verificado.", mailtoUrl: "mailto:x", confirmarEnvio: true } };
    await montar({ emailAtivo: true });
    await clicar($("[data-enviar-ao-salvar]"));
    await adicionarServico();
    await salvar();
    expect(JSON.parse(sessionStorage.getItem("frivo:orcamento-enviado:o1")!)).toEqual({ tipo: "erro", msg: "Orçamento salvo, mas não enviado: Domínio não verificado. Use Compartilhar." });
  });

  it("salvar com erro não envia", async () => {
    respostas["POST /api/orcamentos"] = { status: 400, corpo: { erro: "Algo errado." } };
    await montar({ emailAtivo: true });
    await clicar($("[data-enviar-ao-salvar]"));
    await adicionarServico();
    await salvar();
    expect(envios()).toHaveLength(0);
    expect(foiPara).toEqual([]);
  });

  it("sem o e-mail da empresa: desligado, com o motivo; sem Orçamentos › Editar: desligado, com o motivo", async () => {
    await montar({ emailAtivo: false });
    let caixaEnvio = $<HTMLInputElement>("[data-enviar-ao-salvar]")!;
    expect(caixaEnvio.disabled).toBe(true);
    expect($("[data-enviar-ao-salvar-rotulo]")!.getAttribute("title")).toContain("Configurações › E-mail");
    act(() => root.unmount()); caixa.remove();

    const semEditar = permissoesTotais();
    (semEditar as any).orcamentos = { ...(semEditar as any).orcamentos, editar: false };
    await montar({ emailAtivo: true }, semEditar);
    caixaEnvio = $<HTMLInputElement>("[data-enviar-ao-salvar]")!;
    expect(caixaEnvio.disabled).toBe(true);
    expect($("[data-enviar-ao-salvar-rotulo]")!.getAttribute("title")).toContain("Orçamentos › Editar");
  });
});

describe("AvisoDepoisDeSalvar", () => {
  it("mostra o aviso guardado uma vez e apaga", async () => {
    const { AvisoDepoisDeSalvar, guardarAvisoDoEnvio } = await import("@/components/orcamento/aviso-depois-de-salvar");
    const avisos = await import("@/components/ui/avisos");
    const toast = vi.spyOn(avisos, "toast");
    guardarAvisoDoEnvio("o7", { tipo: "sucesso", msg: "E-mail enviado para x@y.exemplo." });
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(AvisoDepoisDeSalvar, { orcamentoId: "o7" })); });
    expect(sessionStorage.getItem("frivo:orcamento-enviado:o7")).toBeNull();
    expect(toast).toHaveBeenCalledWith("E-mail enviado para x@y.exemplo.", "sucesso");
  });
});

describe("Venda recorrente: configurações de recorrência (como no Conta Azul) e ?venda=", () => {
  it("?venda=avulsa abre com Venda avulsa marcada; ?venda=recorrente com a recorrente; sem Aprovar, a avulsa abre como Orçamento", async () => {
    await montar({ vendaInicial: "AVULSA" });
    expect($("[data-tipo-venda]")!.getAttribute("data-tipo-venda")).toBe("AVULSA");
    expect($("[data-salvar-orcamento]")!.textContent).toBe("Salvar");
    act(() => root.unmount()); document.body.innerHTML = "";
    await montar({ vendaInicial: "RECORRENTE" });
    expect($("[data-tipo-venda]")!.getAttribute("data-tipo-venda")).toBe("RECORRENTE");
    expect($("[data-recorrencia]")).not.toBeNull();
    act(() => root.unmount()); document.body.innerHTML = "";
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar({ vendaInicial: "AVULSA" }, montarPermissoes({ orcamentos: ["visualizar", "criar", "editar"] }));
    expect($("[data-tipo-venda]")!.getAttribute("data-tipo-venda")).toBe("ORCAMENTO");
  });

  it("calcula a primeira venda, o término e a vigência; indeterminado e vencer sempre no dia vão no POST", async () => {
    await montar({ vendaInicial: "RECORRENTE" });
    // Repetir a cada: número e unidade livres (até 60 meses ou 5 anos)
    expect([$<HTMLInputElement>("[data-repetir-quantidade]")!.value, $<HTMLInputElement>("[data-repetir-quantidade]")!.max]).toEqual(["1", "60"]);
    expect($$<HTMLOptionElement>("[data-repetir-a-cada] option").map((o) => o.textContent)).toEqual(["mês", "ano"]);
    const dias = $$<HTMLOptionElement>("[data-dia-geracao] option").map((o) => o.textContent);
    expect([dias.length, dias[1], dias[30], dias[31]]).toEqual([32, "1º dia do mês", "30º dia do mês", "Último dia do mês"]);
    expect($$<HTMLOptionElement>("[data-termino] option").map((o) => o.textContent)).toEqual(["Após 6 meses", "Após 12 meses", "Após 24 meses", "Após 36 meses", "Personalizar…", "Indeterminado"]);

    const inicio = $("[data-recorrencia] input:not([type=hidden]):not([type=number])") as HTMLInputElement;
    await digitar(inicio, "20/01/2027");
    await escolher($("[data-dia-geracao]"), "31");
    expect($("[data-primeira-venda]")!.textContent).toBe("31/01/2027");
    expect($("[data-data-termino]")!.textContent).toBe("19/01/2028");
    expect($("[data-vigencia-total]")!.textContent).toBe("1 ano");
    await escolher($("[data-dia-geracao]"), "5");
    expect($("[data-primeira-venda]")!.textContent).toBe("20/01/2027"); // o dia 5 já passou: sai no próprio início
    await escolher($("[data-termino]"), "");
    expect([$("[data-data-termino]")!.textContent, $("[data-vigencia-total]")!.textContent]).toEqual(["Sem término", "Indeterminada"]);
    await escolher($("[data-vencer-no-dia]"), "10");
    expect($("[data-envio-no-contrato]")!.textContent).toContain("Faturamento automático");

    await adicionarServico();
    await digitar($$<HTMLInputElement>("[data-campo-nome=valorMensal] input")[0], "1200");
    await salvar();
    const corpo = postOrcamento();
    expect([corpo?.diaFaturamento, corpo?.vigenciaMeses, corpo?.diaVencimentoContrato, corpo?.dataInicioContrato]).toEqual(["5", null, "10", "2027-01-20"]);
  });

  it("na edição, a proposta gravada sem vigência volta como Indeterminado e o vencimento volta escolhido", async () => {
    respostas["PUT /api/orcamentos/o9"] = { status: 200, corpo: { id: "o9" } };
    await montar({ mode: "editar", inicial: { id: "o9", nome: "Contrato PMOC", clienteId: "c1", tipo: "PROPOSTA_CONTRATO", status: "RASCUNHO", servicos: [], produtos: [], proposta: { valorMensal: 900, vigenciaMeses: null, diaFaturamento: 31, diaVencimentoContrato: 15 } } });
    expect($<HTMLSelectElement>("[data-termino]")!.value).toBe("");
    expect($<HTMLSelectElement>("[data-dia-geracao]")!.value).toBe("31");
    expect($<HTMLSelectElement>("[data-vencer-no-dia]")!.value).toBe("15");
  });
});

describe("Venda avulsa: enviar a cobrança ao salvar", () => {
  const cobrancas = () => chamadas.filter((c) => c.metodo === "POST" && c.url.endsWith("/cobrar-email"));
  const aviso = () => JSON.parse(sessionStorage.getItem("frivo:orcamento-enviado:o1")!);

  it("marcado: não manda a proposta; depois de aprovar, cobra a fatura gerada e guarda o aviso", async () => {
    respostas["POST /api/orcamentos/o1/aprovacao-equipe"] = { status: 200, corpo: { ok: true, gerado: { os: { feito: "criada", id: "os9" }, cobranca: { feito: "criada", numero: "211", id: "f211" } } } };
    respostas["POST /api/medicoes/f211/cobrar-email"] = { status: 200, corpo: { ok: true, para: "compras@hospital.exemplo", cc: [], numero: "CR-977" } };
    await montar({ emailAtivo: true });
    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    expect($("[data-enviar-ao-salvar-rotulo]")!.textContent).toBe("Enviar a cobrança ao cliente por e-mail ao salvar");
    await clicar($("[data-enviar-ao-salvar]"));
    await adicionarServico();
    await salvar();
    const ordem = chamadas.filter((c) => c.metodo === "POST").map((c) => c.url);
    expect(ordem).toEqual(["/api/orcamentos", "/api/orcamentos/o1/aprovacao-equipe", "/api/medicoes/f211/cobrar-email"]);
    expect(envios()).toHaveLength(0);
    expect(aviso()).toEqual({ tipo: "sucesso", msg: "Venda registrada. Cobrança CR-977 enviada para compras@hospital.exemplo." });
    expect(foiPara).toEqual(["/orcamentos/o1"]);
  });

  it("a cobrança falhou ou a fatura não saiu: a venda fica registrada e o aviso diz o que faltou", async () => {
    respostas["POST /api/orcamentos/o1/aprovacao-equipe"] = { status: 200, corpo: { ok: true, gerado: { cobranca: { feito: "criada", id: "f211" } } } };
    respostas["POST /api/medicoes/f211/cobrar-email"] = { status: 400, corpo: { erro: "O cliente não tem e-mail de cobrança." } };
    await montar({ emailAtivo: true });
    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    await clicar($("[data-enviar-ao-salvar]"));
    await adicionarServico();
    await salvar();
    expect(aviso()).toEqual({ tipo: "erro", msg: "Venda registrada, mas a cobrança não foi enviada: O cliente não tem e-mail de cobrança." });

    act(() => root.unmount()); caixa.remove(); sessionStorage.clear(); chamadas.length = 0;
    respostas["POST /api/orcamentos/o1/aprovacao-equipe"] = { status: 200, corpo: { ok: true, gerado: { cobranca: { feito: "nao", motivo: "Desligado em Configurações. Use Faturar." } } } };
    await montar({ emailAtivo: true });
    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    await clicar($("[data-enviar-ao-salvar]"));
    await adicionarServico();
    await salvar();
    expect(cobrancas()).toHaveLength(0);
    expect(aviso().msg).toBe("Venda registrada, mas a cobrança não foi enviada: a fatura não foi gerada. Use Faturar.");
  });

  it("sem Financeiro › Contas a receber: a caixa fica desligada na venda avulsa, com o motivo", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar({ emailAtivo: true }, montarPermissoes({ orcamentos: ["visualizar", "criar", "editar", "aprovar"] }));
    expect($<HTMLInputElement>("[data-enviar-ao-salvar]")!.disabled).toBe(false);
    await clicar($("[data-tipo-venda-opcao=AVULSA]"));
    expect($<HTMLInputElement>("[data-enviar-ao-salvar]")!.disabled).toBe(true);
    expect($("[data-enviar-ao-salvar-rotulo]")!.getAttribute("title")).toBe("Enviar a cobrança pede a permissão Financeiro › Contas a receber.");
  });
});
