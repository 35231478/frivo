/**
 * @vitest-environment happy-dom
 *
 * Lista de Clientes e fornecedores como no Conta Azul (auditoria, linhas 438 a 454 e 471 a 477): situação, filtros do
 * cadastro, ordem pelas colunas que aparecem, Vender na venda nova, exportar em três formatos, faixa e barra fixa.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { situacaoDoCadastro, whereClientes, whereFornecedoresAvulsos } from "@/lib/listas/filtros";
import { chaveDoAvulso, idDoAvulso, situacaoDaLista } from "@/lib/clientes/perfis";
import { ordenarPorColuna } from "@/lib/clientes/lista";
import { atalhosDaLinha } from "@/lib/clientes/cabecalho";
import { gerarXmlDaLista } from "@/lib/exportacao/xml";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { AcaoSelecao, BarraSelecao, rotuloSelecionados } from "@/components/listagem/barra-selecao";
import { TopoListaClientes } from "@/components/clientes/topo-lista-clientes";
import { ListaUrl } from "@/components/listagem/lista-url";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams(nav.busca) }));

let root: Root, caixa: HTMLDivElement;
const montar = async (no: React.ReactElement) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(no); });
};
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const botao = (t: string) => [...document.querySelectorAll("button")].find((b) => txt(b) === t);
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; localStorage.clear(); nav.busca = ""; nav.push.mockReset(); nav.replace.mockReset(); });

describe("situação e só fornecedor", () => {
  it("Ativo é o padrão; Inativo e Todos pela URL de sempre (?inativos=)", () => {
    expect([undefined, "1", "todos", "x"].map(situacaoDoCadastro)).toEqual([{ ativo: true }, { ativo: false }, {}, { ativo: true }]);
    expect([undefined, "1", "todos"].map((v) => situacaoDaLista(v))).toEqual(["ativo", "inativo", "todos"]);
  });
  it("só fornecedor: a mesma situação e busca, sempre da empresa; o endereço e os dados fiscais filtram os dois; o que só existe no cliente deixa de fora", () => {
    expect(whereFornecedoresAvulsos("e1", { inativos: "1" })).toEqual({ empresaId: "e1", clienteId: null, perfilFornecedor: true, ativo: false });
    expect(whereFornecedoresAvulsos("e1", { inativos: "todos" })).not.toHaveProperty("ativo");
    expect(JSON.stringify(whereFornecedoresAvulsos("e1", { busca: "11.222" }))).toContain('"documento":{"contains":"11222"}');
    for (const sp of [{ segmento: "SAUDE" }, { pessoa: "ESTRANGEIRA" }] as Record<string, string>[]) {
      expect(whereFornecedoresAvulsos("e1", sp)).toBeNull();
    }
    for (const [sp, campo] of [[{ cidade: "Campinas" }, "cidade"], [{ uf: "SP" }, "estado"], [{ ie: "1" }, "inscricaoEstadual"], [{ im: "1" }, "inscricaoMunicipal"], [{ codigo: "F" }, "codigo"]] as [Record<string, string>, string][]) {
      const w = whereFornecedoresAvulsos("e1", sp);
      expect(w).toMatchObject({ empresaId: "e1", clienteId: null });
      expect(JSON.stringify(w), campo).toContain(`"${campo}":`);
    }
  });
  it("a chave do só fornecedor na seleção vai e volta; a do cliente não é confundida", () => {
    expect(idDoAvulso(chaveDoAvulso("abc"))).toBe("abc");
    expect(idDoAvulso("abc")).toBeNull();
  });
});

describe("filtros do cadastro", () => {
  it("cidade e UF valem no mesmo endereço, do cadastro ou de um local ativo; valor inválido não filtra", () => {
    const e = whereClientes("e1", { cidade: "campinas", uf: "SP" }).where.AND;
    const lugar = { cidade: { equals: "campinas", mode: "insensitive" }, estado: { equals: "SP", mode: "insensitive" } };
    expect(e[0]).toEqual({ OR: [lugar, { unidades: { some: { ativo: true, ...lugar } } }] });
    expect(whereClientes("e1", { pessoa: "ROBO", cadastroDe: "ontem" }).where.AND).toHaveLength(1); // só o recorte da aba
  });
});

describe("ordem pelas colunas", () => {
  const l = [{ id: "a", email: "z@x.com", telefone: "(11) 98888-0000", ativo: true }, { id: "b", email: null, telefone: null, ativo: false }, { id: "c", email: "A@x.com", telefone: "1133330000", ativo: true }];
  const ids = (c: "email" | "telefone" | "situacao", d: "asc" | "desc") => ordenarPorColuna(l, c, d).map((x) => x.id).join("");
  it("sem o valor fica no fim nos dois sentidos; maiúscula e máscara não contam; empate mantém a ordem", () => {
    expect([ids("email", "asc"), ids("email", "desc")]).toEqual(["cab", "acb"]);
    expect([ids("telefone", "asc"), ids("telefone", "desc")]).toEqual(["cab", "acb"]);
    expect([ids("situacao", "asc"), ids("situacao", "desc")]).toEqual(["acb", "bac"]);
  });
});

describe("Vender", () => {
  const com = (ok: string[]) => atalhosDaLinha("c 1", true, (m) => ok.includes(m), () => true).map((a) => a.href);
  it("abre a venda nova com o cliente; quem só fatura e o cliente inativo não têm", () => {
    expect(com(["orcamentos", "financeiro"])).toEqual(["/orcamentos/novo?clienteId=c%201", "/orcamentos/novo?clienteId=c%201&venda=avulsa"]);
    expect(com(["financeiro"])).toEqual([]);
    expect(atalhosDaLinha("c1", false, () => true, () => true)).toEqual([]);
  });
});

describe("XML", () => {
  it("um elemento por coluna, sem o vazio e com os caracteres protegidos", () => {
    const x = gerarXmlDaLista("clientes", "cliente", ["nome", "1º contato"], [["Clima & <Cia>\u0001", ""], ["Ar Frio", "Ana"]]);
    expect(x).toContain("<cliente>\n    <nome>Clima &amp; &lt;Cia&gt;</nome>\n  </cliente>");
    const doc = new DOMParser().parseFromString(x.replace(/^<\?xml[^>]*>\s*/, ""), "text/xml");
    expect(doc.querySelectorAll("cliente")).toHaveLength(2);
    expect(gerarXmlDaLista("clientes", "cliente", ["nome"], [])).toContain("<clientes>\n</clientes>");
  });
});

describe("faixa e barra", () => {
  it("faixa: clicar escolhe a parte; a escolhida fica marcada", async () => {
    const escolher = vi.fn();
    await montar(createElement(FaixaQuantidade, { rotuloAcessivel: "Situação", ativa: "ativo", onEscolher: escolher, partes: [
      { id: "ativo", rotulo: "Ativo", q: 14, cor: "text-ink" }, { id: "inativo", rotulo: "Inativo", q: 1, cor: "text-ink" },
    ] }));
    expect([...caixa.querySelectorAll("[aria-pressed]")].map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    await clicar(caixa.querySelectorAll("[aria-pressed]")[1]);
    expect(escolher).toHaveBeenCalledWith("inativo");
  });
  it("barra: 0 registros selecionados, sem Limpar e com a ação apagada pelo motivo; com seleção, ativa", async () => {
    expect([0, 1, 1500].map((n) => rotuloSelecionados(n))).toEqual(["0 registros selecionados", "1 registro selecionado", "1.500 registros selecionados"]);
    const acao = vi.fn();
    await montar(createElement(BarraSelecao, { n: 0, onLimpar: () => {}, children: createElement(AcaoSelecao, { onClick: acao, motivo: "Selecione ao menos um.", children: "Inativar" }) }));
    expect(caixa.querySelector("[data-limpar-escolha]")).toBeNull();
    expect([(botao("Inativar") as HTMLButtonElement).disabled, botao("Inativar")!.title]).toEqual([true, "Selecione ao menos um."]);
    await act(async () => { root.render(createElement(BarraSelecao, { n: 2, onLimpar: () => {}, children: createElement(AcaoSelecao, { onClick: acao, children: "Inativar" }) })); });
    await clicar(botao("Inativar"));
    expect(acao).toHaveBeenCalledTimes(1);
    expect(caixa.querySelector("[data-limpar-escolha]")).toBeTruthy();
  });
});

describe("o alto da lista", () => {
  const abrir = async (busca = "", aba: "clientes" | "fornecedores" = "clientes", podeMapa?: boolean) => {
    nav.busca = busca;
    const topo = createElement(TopoListaClientes, { podeCriar: true, total: 3, aba, podeMapa, abas: [{ id: "todos", n: 5 }, { id: "clientes", n: 3 }, { id: "fornecedores", n: 2 }], situacoes: { ativo: 3, inativo: 1 }, lugares: { cidades: ["Campinas"], paises: ["Brasil"] } });
    await montar(createElement(PermissoesProvider, { permissoes: montarPermissoes({}), role: "ADMIN", children: createElement(ListaUrl, { chave: "clientes", paramBusca: "busca", qAtual: "", rota: "/clientes", children: topo }) } as never));
    await esperar();
  };
  const links = () => [...document.querySelectorAll("[data-exportar-cadastros]")].map((a) => a.getAttribute("href"));
  it("?importar=1 abre a importação por planilha e sai do endereço", async () => {
    window.history.replaceState(null, "", "/clientes?importar=1&perfil=todos");
    await abrir();
    await vi.waitFor(async () => { await esperar(); expect(document.querySelector("[data-importacao=clientes]")).toBeTruthy(); }, { timeout: 4000 });
    expect(window.location.search).toBe("?perfil=todos");
    act(() => root.unmount()); caixa.remove();
    await abrir();
    expect(document.querySelector("[data-importacao=clientes]")).toBeNull();
  });
  it("Exportar abre XLSX, CSV e XML; na aba Fornecedores, a planilha é a dos fornecedores", async () => {
    await abrir();
    await clicar(botao("Exportar"));
    expect([...new Set(links())]).toEqual(["/api/importacao/clientes/exportar", "/api/importacao/clientes/exportar?formato=csv", "/api/importacao/clientes/exportar?formato=xml"]);
    act(() => root.unmount()); caixa.remove();
    await abrir("perfil=fornecedores", "fornecedores");
    await clicar(botao("Exportar"));
    expect(links()[0]).toBe("/api/importacao/fornecedores/exportar");
  });
  it("Ver no mapa é de quem vê clientes: quem vê só fornecedores não tem o botão", async () => {
    await abrir();
    await clicar(botao("Mais opções"));
    expect(document.querySelector("[data-mapa-clientes]")).toBeTruthy();
    act(() => root.unmount()); caixa.remove();
    await abrir("perfil=fornecedores", "fornecedores", false);
    expect(document.querySelector("[data-mapa-clientes]")).toBeNull();
    expect(botao("Imprimir")).toBeTruthy();
  });
  it("as abas, a pesquisa e Mais filtros ficam dentro do painel, antes da faixa; o título do celular é curto", async () => {
    await abrir();
    const filtros = caixa.querySelector("[data-painel-lista]")!.firstElementChild!;
    for (const s of ["[data-abas-perfil]", "[data-busca-caixa]", "[data-mais-filtros]"]) expect(filtros.querySelector(s), s).toBeTruthy();
    expect(filtros.nextElementSibling!.matches("[data-faixa-quantidade]")).toBe(true);
    expect([...caixa.querySelectorAll("[data-aba-perfil]")].map((a) => txt(a).replace(/\d+$/, "").trim())).toEqual(["Todos", "Clientes", "Fornecedores"]);
    expect([...caixa.querySelectorAll("h1 > span")].map((s) => [txt(s), s.className])).toEqual([["Clientes e fornecedores", "max-sm:hidden"], ["Clientes", "sm:hidden"]]);
  });
  it("cada filtro do cadastro ligado vira etiqueta com o nome", async () => {
    await abrir("cidade=Campinas&pessoa=FISICA&cadastroDe=2027-01-05&ie=110");
    const t = txt(caixa.querySelector("[data-filtros-aplicados]"));
    for (const e of ["Cidade: Campinas", "Pessoa física", "Cadastro de 05/01/2027", "Inscrição estadual: 110"]) expect(t).toContain(e);
  });
});
