// @vitest-environment happy-dom
/**
 * Cadastros como no Conta Azul (docs/varredura/diferencas-cadastros.csv), nas telas (DOM de verdade, API simulada):
 *  - produto em seções que abrem e fecham (Informações do produto, Estoque…), com as quantidades só para leitura;
 *  - todos os campos do registro estão no formulário, uma vez só; o cadastro rápido continua com os campos principais;
 *  - centro de custo com Código, Situação e "Salvar e criar outro";
 *  - Dados da empresa: Buscar dados do CNPJ, fundação, regime com Optante MEI, Cancelar desfaz e CNPJ travado com o motivo;
 *  - Novo usuário mostra o que o perfil libera, sem os módulos que a empresa desligou;
 *  - tabela de preço: regra em reais, com exemplo e corpo certos.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { CADASTROS } from "@/lib/cadastros/registro";
import { avisoTabelaNaoVale, precoPelaRegra, regraDaTabela, textoDaRegra } from "@/lib/precos/tabela-vigente";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/mapa-endereco", () => ({ MapaEndereco: () => null }));
vi.mock("@/hooks/use-auto-geocode", () => ({ useAutoGeocode: () => ({ problema: null, conhecer: () => {} }) }));

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const esperar = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string, d: ParentNode = document) => d.querySelector(s) as T | null;
const $$ = (s: string, d: ParentNode = document) => [...d.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string) => $$("button").filter((b) => txt(b) === t).at(-1) ?? null;
const mudar = async (el: Element | null | undefined, v: string) => {
  expect(el, "campo").toBeTruthy();
  const P = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(P.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
  await esperar();
};
async function montar(el: ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
beforeAll(async () => {
  for (const m of [() => import("@/components/providers/permissoes-provider"), () => import("@/components/cadastros/cadastro-padrao"),
    () => import("@/components/config/telas/produtos"), () => import("@/components/forms/configuracoes-client"),
    () => import("@/components/cadastros/editores/editor-tabela-preco")]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = respostas[`${metodo} ${String(url).split("?")[0]}`] ?? { status: 200, corpo: /cadastros\/[\w-]+$/.test(String(url)) ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("Seções do formulário", () => {
  it("nenhum campo se perde nem se repete, e o cadastro rápido segue com os campos principais", async () => {
    const { secoesDoFormulario } = await import("@/components/cadastros/cadastro-padrao");
    for (const def of Object.values(CADASTROS)) {
      const saiu = secoesDoFormulario(def.campos).flatMap((s) => s.campos.map((c) => c.key));
      expect([...saiu].sort(), def.entidade).toEqual(def.campos.map((c) => c.key).sort());
      expect(new Set(saiu).size, def.entidade).toBe(saiu.length);
    }
    expect(secoesDoFormulario(CADASTROS.produtos.campos).map((s) => s.titulo).slice(0, 5)).toEqual(["Informações do produto", "Variações", "Fotos", "Produtos do kit", "Estoque"]);
    const { camposRapidos } = await import("@/components/cadastros/seletor-cadastro");
    expect(camposRapidos(CADASTROS.produtos).map((c) => c.nome)).toEqual(expect.arrayContaining(["nome", "valorPadrao", "unidade"]));
  });

  it("produto: a seção Estoque mostra disponível, reservada, total e custo médio só para leitura", async () => {
    const { QuantidadesDoProduto } = await import("@/components/produtos/estoque-produto");
    respostas["GET /api/produtos/p1/quantidades"] = { status: 200, corpo: { disponivel: 7, reservado: 3, total: 10, unidade: "KG", controlaEstoque: true, custoMedio: 12.5 } };
    await montar(createElement(QuantidadesDoProduto, { produtoId: "p1" }));
    const t = txt($("[data-quantidades-produto]"));
    for (const x of ["Quantidade disponível7 KG", "Quantidade reservada3 KG", "Quantidade total10 KG", "Custo médio"]) expect(t).toContain(x);
    expect($$("[data-quantidades-produto] input")).toHaveLength(0);
  });

  it("a coluna escondida por padrão está no registro e a lista abre com Disponível", () => {
    const visiveis = CADASTROS.produtos.colunas.filter((c) => !c.oculta).map((c) => c.key);
    expect(visiveis).toContain("saldo"); expect(visiveis).not.toContain("estoqueMinimo");
    // A ordem do Conta Azul (linha 497): Produto, SKU, Formato, Valor e Estoque disponível; o custo médio, em Colunas
    expect(visiveis).toEqual(["nome", "codigo", "formato", "valorPadrao", "saldo"]);
    expect(CADASTROS["centros-custo"].colunas.map((c) => c.key).slice(0, 3)).toEqual(["codigo", "nome", "situacao"]);
    for (const e of ["centros-custo", "servicos", "produtos", "cargos", "categorias-produto"] as const) expect(CADASTROS[e].criarOutro, e).toBe(true);
  });
});

describe("Dados da empresa", () => {
  const EMP = { id: "e1", nome: "Clima Fictício Ltda", nomeFantasia: "Clima", cnpj: "11.222.333/0001-81", email: "e@x.com", telefone: "", endereco: "", numero: "", complemento: "", bairro: "", cidade: "", estado: "", cep: "", cnaePrincipal: null, dataFundacao: null };
  const abrir = async (props: object = {}, permissoes?: Permissoes) => {
    const { ConfiguracoesClient } = await import("@/components/forms/configuracoes-client");
    await montar(createElement(ConfiguracoesClient as any, { empresa: EMP, configuracao: {}, parte: "empresa", regimeTributario: "SIMPLES_NACIONAL", ...props }), permissoes);
  };
  const campo = (rotulo: string) => { const l = $$("label").find((x) => txt(x).replace(/\s*\*$/, "").startsWith(rotulo)); return l && document.getElementById(l.getAttribute("for") ?? "") as HTMLInputElement | null; };

  it("Buscar dados preenche os oficiais, não troca o telefone nem o e-mail já escritos, e nada grava antes do Salvar", async () => {
    respostas["GET /api/cnpj/11222333000181"] = { status: 200, corpo: { nome: "Clima Ficticio Engenharia Ltda", nomeFantasia: "Outra fantasia", cnae: "4322302", dataAbertura: "2010-05-20", telefone: "1133334444", email: "outro@x.com", endereco: "Rua Um", numero: "10", cidade: "Santos", estado: "SP", cep: "11000-000", bairro: "Centro" } };
    await abrir();
    await clicar($("[data-buscar-cnpj]"));
    expect(campo("Razão social")!.value).toBe("Clima Ficticio Engenharia Ltda");
    expect($$("input").map((i) => (i as HTMLInputElement).value)).toEqual(expect.arrayContaining(["Clima", "e@x.com", "4322-3/02", "Rua Um"]));
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    await clicar($("[data-cancelar-empresa]"));
    expect(campo("Razão social")!.value).toBe("Clima Fictício Ltda");
    await clicar($("[data-buscar-cnpj]")); await clicar($("[data-salvar-empresa]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toMatchObject({ dataFundacao: "2010-05-20", nomeFantasia: "Clima" });
  });

  it("Minha empresa vende: Produto mostra a inscrição estadual, Serviço a municipal; sem nenhum, não salva", async () => {
    await abrir();
    const vende = (k: string) => $(`[data-vende="${k}"]`);
    expect(campo("Inscrição estadual")).toBeTruthy(); expect($("[data-inscricao-municipal]")).toBeTruthy();
    await clicar(vende("vendeProduto"));
    expect(txt(document.body)).not.toContain("Inscrição estadual"); expect($("[data-inscricao-municipal]")).toBeTruthy();
    await clicar(vende("vendeServico"));
    await clicar($("[data-salvar-empresa]"));
    expect(txt(document.body)).toContain("Marque Produto, Serviço ou os dois."); expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    await clicar(vende("vendeServico"));
    await clicar($("[data-salvar-empresa]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toMatchObject({ vendeProduto: false, vendeServico: true });
  });

  it("consulta que falha avisa no CNPJ e não apaga nada", async () => {
    respostas["GET /api/cnpj/11222333000181"] = { status: 404, corpo: { erro: "CNPJ não encontrado." } };
    await abrir(); await clicar($("[data-buscar-cnpj]"));
    expect(txt(document.body)).toContain("CNPJ não encontrado."); expect(campo("Razão social")!.value).toBe("Clima Fictício Ltda");
  });

  it("com nota autorizada o CNPJ fica só leitura com o motivo", async () => {
    await abrir({ cnpjTravado: true });
    expect(campo("CNPJ")!.disabled).toBe(true); expect($("[data-cnpj-travado]")).toBeTruthy();
  });

  it("303: regime e Optante MEI na mesma tela; só vai no Salvar quando mudou", async () => {
    await abrir();
    const lista = () => $<HTMLSelectElement>("[data-regime-tributario] select")!, mei = () => $<HTMLInputElement>("[data-optante-mei]")!;
    const enviado = () => chamadas.filter((c) => c.metodo === "PUT").at(-1)!.corpo;
    expect([lista().value, mei().checked, [...lista().options].map((o) => o.value)]).toEqual(["SIMPLES_NACIONAL", false, ["SIMPLES_NACIONAL", "LUCRO_PRESUMIDO", "LUCRO_REAL"]]);
    await clicar($("[data-salvar-empresa]"));
    expect(enviado()).not.toHaveProperty("regimeTributario");
    // O MEI é do Simples: a lista continua em Simples Nacional e o que se grava é o mesmo valor dos Dados fiscais
    await clicar(mei());
    expect([lista().value, mei().checked]).toEqual(["SIMPLES_NACIONAL", true]);
    await clicar($("[data-salvar-empresa]"));
    expect(enviado().regimeTributario).toBe("MEI");
    await act(async () => { lista().value = "LUCRO_REAL"; lista().dispatchEvent(new Event("change", { bubbles: true })); });
    expect([lista().value, mei().checked, mei().disabled]).toEqual(["LUCRO_REAL", false, true]);
    await clicar($("[data-cancelar-empresa]"));
    expect([lista().value, mei().checked]).toEqual(["SIMPLES_NACIONAL", false]);
  });

  it("303: sem Financeiro › Fiscal ou com o módulo NFS-e desligado, o regime é só leitura", async () => {
    await abrir({ regimeTributario: "MEI" }, montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }));
    expect([$("[data-optante-mei]"), txt($("[data-regime-tributario]"))]).toEqual([null, "MEI (Microempreendedor Individual)"]);
    const [{ ConfiguracoesClient }, { ModulosProvider }] = await Promise.all([import("@/components/forms/configuracoes-client"), import("@/components/providers/modulos-provider")]);
    await act(async () => root.unmount()); caixa.remove();
    await montar(createElement(ModulosProvider, { desligados: ["fiscal"], children: createElement(ConfiguracoesClient as any, { empresa: EMP, configuracao: {}, parte: "empresa", regimeTributario: "SIMPLES_NACIONAL" }) } as any));
    expect([$("[data-optante-mei]"), txt($("[data-regime-tributario]"))]).toEqual([null, "Simples Nacional"]);
  });

  it("sem o Fiscal, Buscar dados não mexe no CNAE", async () => {
    respostas["GET /api/cnpj/11222333000181"] = { status: 200, corpo: { nome: "Nova Razão", cnae: "4322302" } };
    await abrir({}, montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }));
    await clicar($("[data-buscar-cnpj]"));
    expect($<HTMLInputElement>('[data-campo="cnae-principal"]')!.value).toBe("");
  });
});

describe("Permissões do perfil no Novo usuário", () => {
  it("mostra só as seções com algo liberado, sem caixa de marcar", async () => {
    const { PermissoesDoPerfil } = await import("@/components/cadastros/permissoes-do-perfil");
    await montar(createElement(PermissoesDoPerfil, { nome: "Atendimento", permissoes: montarPermissoes({ clientes: ["visualizar", "criar"] }) }));
    const t = txt($("[data-permissoes-do-perfil]"));
    expect(t).toContain("Permissões do perfil Atendimento"); expect(t).toContain("Clientes");
    expect($$("details")).toHaveLength(1); expect($$("input")).toHaveLength(0);
  });
  it("perfil sem nada diz que não libera tela", async () => {
    const { PermissoesDoPerfil } = await import("@/components/cadastros/permissoes-do-perfil");
    await montar(createElement(PermissoesDoPerfil, { nome: "Vazio", permissoes: montarPermissoes({}) }));
    expect(txt($("[data-permissoes-do-perfil]"))).toContain("não libera nenhuma tela");
  });
});

describe("Tabela de preço: regra em reais", () => {
  it("conta: soma ou subtrai reais, nunca negativo, e item sem preço continua sem preço", () => {
    expect(precoPelaRegra(100, 0, -10)).toBe(90); expect(precoPelaRegra(5, 0, -10)).toBe(0); expect(precoPelaRegra(0, 0, 10)).toBe(0);
    expect(precoPelaRegra(100, -20)).toBe(80);
    const r = regraDaTabela({ regraValor: "-10.00", regraPercentual: null, regraAplicaEm: "PRODUTOS" })!;
    expect(r).toMatchObject({ valor: -10, aplicaEm: "PRODUTOS" }); expect(textoDaRegra(r)).toContain("R$ 10,00 de desconto");
    expect(regraDaTabela({ regraPercentual: -20 })).toEqual({ percentual: -20, aplicaEm: "TODOS" });
    expect(avisoTabelaNaoVale).toBeTypeOf("function");
  });
  it("na tela: escolher Reais troca o rótulo, o exemplo e o corpo do POST", async () => {
    const { EditorTabelaPreco } = await import("@/components/cadastros/editores/editor-tabela-preco");
    respostas["POST /api/cadastros/tabelas-preco"] = { status: 201, corpo: { id: "t1", nome: "Atacado" } };
    await montar(createElement(EditorTabelaPreco as any, { aberto: true, item: null, onFechar: () => {}, onSalvo: () => {} }));
    await mudar($$("input").find((i) => (i as HTMLInputElement).placeholder.startsWith("Ex.: Contrato")), "Atacado");
    await mudar($("[data-regra-sentido]"), "DESCONTO"); await mudar($("[data-regra-unidade]"), "REAIS"); await mudar($("[data-regra-percentual]"), "10");
    expect(txt($("[data-regra-vigencia]"))).toContain("Desconto (R$)"); expect(txt($("[data-regra-vigencia]"))).toMatch(/90,00/);
    await clicar(botao("Salvar e ativar"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toMatchObject({ regraValor: -10, regraPercentual: null });
  });
});
