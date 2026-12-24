// @vitest-environment happy-dom
/**
 * SALVAR UMA VEZ (components/ui/use-salvar-uma-vez): criar e depois mudar de página, com a REDE LENTA. A gravação demora,
 * a página seguinte também (aqui ela nunca chega: o router e o location são de mentira), e a pessoa clica de novo:
 *  - duas vezes no mesmo instante (antes de a tela redesenhar);
 *  - enquanto a gravação anda;
 *  - depois de gravado, com o formulário ainda na tela. Era aqui que saía o segundo cadastro igual.
 * Nas dez telas de verdade, sempre UMA gravação. E a que falhou deixa salvar de novo.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";
import { escolherNaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ idas: [] as string[], caminho: "/" }));
vi.mock("next/navigation", () => {
  const router = { push: (u: string) => { nav.idas.push(u); }, replace: (u: string) => { nav.idas.push(u); }, refresh: () => {}, back: () => {}, prefetch: () => {} };
  return { useRouter: () => router, usePathname: () => nav.caminho, useSearchParams: () => new URLSearchParams() };
});
vi.mock("@/hooks/use-auto-geocode", () => ({ useAutoGeocode: () => ({ problema: null, conhecer: () => {} }) }));

/** Quanto a gravação demora: tempo de sobra para clicar de novo no meio */
const LENTA = 60;
type Resposta = { status?: number; corpo: unknown };
let respostas: Record<string, Resposta>;
let gravacoes: string[];
let root: Root | null, caixa: HTMLDivElement | null;

beforeAll(async () => {
  await Promise.all([
    import("@/components/forms/orcamento-form"), import("@/app/(dashboard)/ordens/nova/page"), import("@/components/medicao/medicao-form"),
    import("@/components/financeiro/lancamento/form-lancamento"), import("@/components/compras/form-compra"), import("@/components/forms/cliente-form"),
    import("@/components/forms/equipamento-form"), import("@/components/pmoc/pmoc-editor"),
    import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider"),
  ]);
}, 240_000);

beforeEach(() => {
  nav.idas = []; nav.caminho = "/"; gravacoes = []; respostas = {}; root = null; caixa = null;
  vi.spyOn(window.location, "assign").mockImplementation((u: string | URL) => { nav.idas.push(String(u)); });
  vi.spyOn(window.location, "replace").mockImplementation((u: string | URL) => { nav.idas.push(String(u)); });
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => {
    const url = String(u), metodo = String(init.method ?? "GET").toUpperCase();
    const chave = Object.keys(respostas).filter((k) => { const [m, p] = k.split(" "); return m === metodo && url.startsWith(p); }).sort((a, b) => b.length - a.length)[0];
    if (metodo !== "GET" && !url.startsWith("/api/preferencias")) { gravacoes.push(`${metodo} ${url}`); await new Promise((r) => setTimeout(r, LENTA)); }
    const r = chave ? respostas[chave] : { corpo: url.includes("tabela-preco") || url.includes("padrao-fornecedor") ? null : [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? (metodo === "POST" ? 201 : 200), headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = "";
});

const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const botao = (rotulo: string) => $$("button").find((b) => txt(b).includes(rotulo)) ?? null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
async function montar(el: ReactElement, url = "/") {
  window.history.replaceState(null, "", url);
  const [{ PermissoesProvider }, { ModulosProvider }] = await Promise.all([import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider")]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ModulosProvider as any, { desligados: [] }, createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })));
  });
  await esperar(20);
}
/** O envio como o navegador faz: o clique no botão, ou o Enter e o botão de fora do formulário (submit), sem olhar o `disabled` */
const acionar = (el: Element) => { if (el instanceof HTMLFormElement) el.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); else (el as HTMLElement).click(); };

const BASE_ORCAMENTO = {
  mode: "novo", clienteIdInicial: "c1", clientes: [{ id: "c1", nome: "Hospital Fictício Ltda", nomeFantasia: "Hospital Fictício" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }], catalogoProdutos: [], tecnicos: [], termoTemplates: [],
};
async function orcamento(venda: "ORCAMENTO" | "AVULSA") {
  respostas = { "POST /api/orcamentos": { corpo: { id: "o1" } }, "POST /api/orcamentos/o1/aprovacao-equipe": { corpo: { ok: true } } };
  const { OrcamentoForm } = await import("@/components/forms/orcamento-form");
  await montar(createElement(OrcamentoForm as any, BASE_ORCAMENTO));
  if (venda === "AVULSA") await clicar($("[data-tipo-venda-opcao=AVULSA]"));
  if (!$("[data-itens-da-venda]")) { const chave = $("[data-detalhar-itens] [role=switch]"); if (chave) await clicar(chave); }
  await digitar($("input[placeholder='Pesquisar serviço ou produto por nome ou código...']"), "Limpe");
  await esperar(250);
  await clicar(botao("Limpeza de split"));
  return () => $("form")!;
}
async function lancamento(tipo: "despesa" | "receita") {
  respostas = {
    "GET /api/cadastros/contas-bancarias": { corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] },
    "GET /api/cadastros/categorias-financeiras": { corpo: [{ id: "cat1", nome: "Categoria fictícia", cor: "#0E7490", ativo: true }] },
    "GET /api/escolha-cadastro": { corpo: [{ valor: "c1", nome: "Hospital Fictício", cpfCnpj: null, tipo: "Cliente", falta: false }] },
    "POST /api/contas-pagar": { corpo: { ok: true } }, "POST /api/contas-receber": { corpo: { ok: true } },
  };
  const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
  await montar(createElement(FormLancamento as any, { tipo, contaPadraoId: "cb1" }));
  if (tipo === "receita") {
    await digitar($('[data-campo-nome="clienteId"] input'), "Hosp");
    await clicar($('[data-opcao-cadastro="c1"]'));
  }
  await digitar($('[data-campo-nome="descricao"] input'), "Lançamento de teste");
  await digitar($("[data-input-dinheiro]"), "39,90");
  await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
  await clicar($('[data-opcao="cat1"]'));
  return () => $("[data-salvar]")!;
}

/** As telas do pedido: cada uma pronta para salvar, o que ela grava e para onde vai */
const TELAS: { nome: string; grava: string; vaiPara: string; preparar: () => Promise<() => Element> }[] = [
  { nome: "Novo orçamento", grava: "POST /api/orcamentos", vaiPara: "/orcamentos/o1", preparar: () => orcamento("ORCAMENTO") },
  { nome: "Nova venda", grava: "POST /api/orcamentos", vaiPara: "/orcamentos/o1", preparar: () => orcamento("AVULSA") },
  { nome: "Nova OS", grava: "POST /api/ordens", vaiPara: "/ordens/osNova", preparar: async () => {
    respostas = {
      "GET /api/clientes": { corpo: [{ id: "c1", nome: "Hospital Fictício" }] }, "GET /api/unidades": { corpo: [{ id: "un1", nome: "Matriz" }] },
      "GET /api/tecnicos": { corpo: [{ id: "t1", nome: "Técnico Fictício", competencias: [{ id: "tp1" }] }] },
      "GET /api/equipes": { corpo: [{ id: "eq1", nome: "Alfa", cor: null, liderId: "t1", membroIds: ["t1"] }] },
      "POST /api/ordens": { corpo: { id: "osNova" } },
    };
    const { default: NovaOrdemPage } = await import("@/app/(dashboard)/ordens/nova/page");
    await montar(createElement(NovaOrdemPage), "/ordens/nova?clienteId=c1&unidadeId=un1&tipoOsId=tp1&descricao=Atendimento");
    await clicar($("[data-seletor-equipe] button"));
    await clicar($('[data-opcao-equipe="eq1"]'));
    return () => $$("button").find((b) => txt(b).includes("Abrir ordem de serviço") || b.getAttribute("aria-busy") === "true")!;
  } },
  { nome: "Nova fatura", grava: "POST /api/medicoes", vaiPara: "/financeiro/faturas/m9", preparar: async () => {
    nav.caminho = "/financeiro/faturas/nova";
    respostas = {
      "GET /api/medicoes/mensalidade": { corpo: { linha: { descricao: "Contrato CT-45, mensalidade", valor: 1500, servicoId: null }, jaCobrado: null } },
      "GET /api/contratos": { corpo: [{ id: "ct45", numero: "CT-45", clienteId: "c1", status: "ATIVO" }] }, "POST /api/medicoes": { corpo: { id: "m9" } },
    };
    const { MedicaoForm } = await import("@/components/medicao/medicao-form");
    await montar(createElement(MedicaoForm as any, {
      mode: "novo", clientes: [{ id: "c1", nome: "Colégio Fictício", nomeFantasia: null }], catalogoServicos: [], catalogoProdutos: [],
      inicial: { clienteId: "c1", contratoId: "ct45", tipo: "MENSAL_FIXO", mes: 12, ano: 2026, descontoValor: 0, descontoPercent: 0, servicos: [], produtos: [] },
    }));
    return () => $("form")!;
  } },
  { nome: "Nova despesa", grava: "POST /api/contas-pagar", vaiPara: "/financeiro/contas-pagar", preparar: () => lancamento("despesa") },
  { nome: "Nova receita", grava: "POST /api/contas-receber", vaiPara: "/financeiro/contas-receber", preparar: () => lancamento("receita") },
  { nome: "Nova compra", grava: "POST /api/pedidos-compra", vaiPara: "/compras/pedidos", preparar: async () => {
    respostas = {
      "GET /api/cadastros/produtos": { corpo: [{ id: "p1", nome: "Filtro secador", unidade: "un", ativo: true }] },
      "GET /api/escolha-cadastro": { corpo: [{ valor: "f1", nome: "Fornecedor Fictício", cpfCnpj: null, tipo: "Fornecedor", falta: false }] },
      "GET /api/cadastros/categorias-financeiras": { corpo: [{ id: "catD", nome: "Materiais", tipo: "DESPESA", ativo: true }] },
      "GET /api/compras/sugestoes": { corpo: { itens: [] } }, "GET /api/compras/padrao-fornecedor": { corpo: { categoriaId: "catD", centroCustoId: null } },
      "POST /api/pedidos-compra": { corpo: { id: "pc9", avisos: [] } },
    };
    const { FormCompra } = await import("@/components/compras/form-compra");
    await montar(createElement(FormCompra as any, { temFinanceiro: true, podeLancar: true, movimentoInicial: "COMPRA" }));
    await digitar($('input[aria-label="Pesquisar fornecedor"]'), "Forn");
    await clicar($('[data-opcao-cadastro="f1"]'));
    await escolherNaBusca($("[data-item-compra='1'] [data-seletor-cadastro='produtos']"), "p1"); await esperar();
    await digitar($('[data-campo="quantidade"]'), "4");
    await digitar($('[data-campo="valorEstimado"]'), "25");
    return () => $("[data-salvar-pedido]")!;
  } },
  { nome: "Novo cliente", grava: "POST /api/clientes", vaiPara: "/clientes/novo1?criado=1", preparar: async () => {
    respostas = { "GET /api/configuracoes": { corpo: {} }, "POST /api/clientes": { corpo: { id: "novo1" } } };
    const { ClienteForm } = await import("@/components/forms/cliente-form");
    await montar(createElement(ClienteForm));
    await digitar($('input[name="cpfCnpj"]'), "11.222.333/0001-81");
    await digitar($('input[name="nomeFantasia"]'), "Clínica Fictícia");
    return () => $("[data-salvar-cliente]")!;
  } },
  { nome: "Novo equipamento", grava: "POST /api/equipamentos", vaiPara: "/equipamentos/eq1", preparar: async () => {
    respostas = { "POST /api/equipamentos": { corpo: { id: "eq1" } } };
    const { EquipamentoForm } = await import("@/components/forms/equipamento-form");
    await montar(createElement(EquipamentoForm, { unidadeIdFixo: "u1" }));
    await clicar($("[data-cadastro-novo] [role=combobox]"));
    await clicar($$("[role=option]").find((o) => txt(o).includes("Split Hi-Wall")));
    await digitar($('input[aria-label="Marca"]'), "Marca Fictícia");
    await digitar($('input[aria-label="Modelo"]'), "MF-12");
    const b = botao("Cadastrar equipamento")!;
    return () => b;
  } },
  { nome: "Novo PMOC", grava: "POST /api/pmocs", vaiPara: "/pmoc/pNovo?aba=equipamentos&criado=1", preparar: async () => {
    nav.caminho = "/pmoc/novo";
    respostas = {
      "GET /api/clientes": { corpo: [{ id: "c1", nome: "Condomínio Fictício", nomeFantasia: null, cpfCnpj: "11222333000181" }] },
      "GET /api/unidades": { corpo: [{ id: "u1", nome: "Torre A" }] }, "POST /api/pmocs": { corpo: { id: "pNovo" } },
    };
    const { PmocEditor } = await import("@/components/pmoc/pmoc-editor");
    await montar(createElement(PmocEditor as any, { daObra: { clienteId: "c1", unidadeId: "u1", equipamentoIds: [], numero: "OBR-7" } }));
    await digitar($("input[aria-label='Nome do PMOC']"), "PMOC 2027, Torre A (fictício)");
    const b = botao("Criar PMOC")!;
    return () => b;
  } },
];

describe("clique duplo com a rede lenta: uma gravação só", () => {
  it.each(TELAS)("$nome", async ({ grava, vaiPara, preparar }) => {
    const salvar = await preparar();
    const feitas = () => gravacoes.filter((g) => g === grava);
    expect(salvar(), "o botão de salvar").toBeTruthy();
    // Dois cliques no mesmo instante, e mais um com a gravação andando
    await act(async () => { const b = salvar(); acionar(b); acionar(b); });
    await act(async () => { await new Promise((r) => setTimeout(r, LENTA / 3)); acionar(salvar()); });
    await esperar(LENTA * 5);
    expect(feitas(), document.body.querySelector("[data-resumo-erros]")?.textContent ?? "").toEqual([grava]);
    expect(nav.idas).toContain(vaiPara);
    // Gravou, e a página seguinte ainda não chegou: o formulário continua na tela
    const idas = nav.idas.length;
    for (let i = 0; i < 2; i++) { await act(async () => { acionar(salvar()); }); await esperar(LENTA * 2); }
    expect(feitas()).toEqual([grava]);
    expect(nav.idas).toHaveLength(idas);
    // A seta com "salvar e outra" fica travada junto
    const seta = $<HTMLButtonElement>("[data-salvar-mais]");
    if (seta) expect(seta.disabled).toBe(true);
  });

  it.each(TELAS)("$nome: a gravação recusada deixa salvar de novo", async ({ grava, preparar }) => {
    const salvar = await preparar();
    const certa = respostas[grava];
    respostas[grava] = { status: 500, corpo: { erro: "Não foi possível salvar. Tente de novo." } };
    await act(async () => { acionar(salvar()); });
    await esperar(LENTA * 3);
    expect(gravacoes.filter((g) => g === grava)).toHaveLength(1);
    expect(nav.idas).toEqual([]);
    respostas[grava] = certa;
    await act(async () => { acionar(salvar()); });
    await esperar(LENTA * 3);
    expect(gravacoes.filter((g) => g === grava)).toHaveLength(2);
    expect(nav.idas.length).toBeGreaterThan(0);
  });
});

describe("a trava", () => {
  let uso: ReturnType<typeof useSalvarUmaVez>;
  function Tela() { uso = useSalvarUmaVez(); return createElement("button", { disabled: uso.salvando }, "Salvar"); }
  const travado = () => $<HTMLButtonElement>("button")!.disabled;

  it("fecha no primeiro clique, mesmo sem redesenhar; abre se falhou; depois de vaiSair não abre", async () => {
    await montar(createElement(Tela));
    act(() => { expect(uso.comecar()).toBe(true); expect(uso.comecar()).toBe(false); });
    expect(travado()).toBe(true);
    act(() => { expect(uso.terminar()).toBe(true); });
    expect(travado()).toBe(false);
    act(() => { uso.comecar(); uso.vaiSair(); expect(uso.terminar()).toBe(false); expect(uso.comecar()).toBe(false); });
    expect(travado()).toBe(true);
  });

  it("o Voltar do navegador que traz a página guardada na memória destrava; o carregamento comum não mexe", async () => {
    await montar(createElement(Tela));
    act(() => { uso.comecar(); uso.vaiSair(); });
    const aparecer = (persisted: boolean) => act(() => { window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted })); });
    aparecer(false);
    expect(travado()).toBe(true);
    aparecer(true);
    expect(travado()).toBe(false);
  });
});

/**
 * Tela nova que cria e abre o criado usa a mesma peça. As de fora, com o motivo.
 */
describe("quem cria e abre a página do criado passa pela trava", () => {
  const FORA: Record<string, string> = {
    "components/financeiro/agendador-relatorios.tsx": "não cria: abre um agendamento que já existe",
    "components/linha-do-tempo/linha-do-tempo.tsx": "não cria: abre a OS da atividade",
    "components/estoque/contagem/conferencia.tsx": "não cria: grava e conclui o mesmo inventário",
    "components/compras/recorrente-na-lista.tsx": "não é formulário: menu da linha, com confirmação a cada vez, e o servidor pergunta se repetiu",
    "components/projetos/projeto-gaveta.tsx": "a gaveta fecha assim que a obra é gravada",
    "components/portal/chamado-form.tsx": "o portal só libera o enviar quando a gravação falha",
  };
  const arquivos = ["app", "components"].flatMap((p) => (readdirSync(p, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx")).map((f) => join(p, f)));
  it("sem exceção nova", () => {
    const sem = arquivos.filter((f) => {
      const s = readFileSync(f, "utf8");
      return /method:[^,\n]*"POST"/.test(s) && /(router\.(push|replace)|abrirFichaCriada|location\.(assign|replace))\([^;\n]*\$\{\w+\??\.\w*[iI]d\b/.test(s) && !s.includes("useSalvarUmaVez");
    });
    expect(sem.filter((f) => !(f in FORA))).toEqual([]);
  });
});
