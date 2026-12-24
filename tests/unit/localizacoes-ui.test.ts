// @vitest-environment happy-dom
/** Clientes › Localizações na tela: a lista (colunas, QR Code, Excel e novo), o local aberto e o cadastro */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), url: "q=ma" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/localizacoes", useSearchParams: () => new URLSearchParams(nav.url),
}));
let root: Root;
let pedidos: { url: string; metodo: string; corpo: any }[] = [];
const cliente = { id: "c1", nome: "Padaria Ltda", nomeFantasia: "Padaria", ativo: true, endereco: null, numero: null, complemento: null, bairro: null, cidade: null, estado: null, cep: null, telefone: null };
const local = (o: object = {}) => ({
  id: "l1", empresaId: "e1", clienteId: "c1", nome: "Matriz", principal: true, ativo: true, cnpj: null, telefone: null, cep: null, logradouro: "Rua A", numero: "10", complemento: null, bairro: "Centro",
  cidade: "São Paulo", estado: "SP", ibge: null, latitude: null, longitude: null, observacoes: null, contatoResponsavelId: null, criadoEm: new Date("2026-01-05T12:00:00Z"), atualizadoEm: new Date("2026-01-06T12:00:00Z"), ...o,
});
const contatos = [{ id: "ct1", nome: "Rita", cargo: null, telefone: "1133330000", whatsapp: null, email: null, principal: true }];
const vinculos = [{ id: "equipamentos", titulo: "Equipamentos", total: 1, itens: [{ id: "eq1", titulo: "Split LG", detalhe: "Sala 2", href: "/equipamentos/eq1" }], hrefTodos: "/equipamentos?cliente=c1&unidade=l1" }];

beforeEach(() => {
  pedidos = []; nav.url = "q=ma"; nav.replace.mockClear(); nav.push.mockClear(); nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    pedidos.push({ url: String(u), metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    if (metodo === "PUT") return Response.json(local({ ...JSON.parse(String(init!.body)), id: "l1" }));
    if (String(u).includes("/alteracoes")) return Response.json({ registros: [{ id: "r1", acao: "ATUALIZADO", em: "2026-01-06T12:00:00Z", quem: "Ana", alteracoes: [{ campo: "nome", rotulo: "Nome", de: "Loja", para: "Matriz" }] }] });
    return Response.json([]);
  }));
  const caixa = document.createElement("div");
  document.body.replaceChildren(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); vi.unstubAllGlobals(); });
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const txt = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
const clicar = async (s: string) => { expect($(s), s).not.toBeNull(); await act(async () => $(s)!.click()); await esperar(); };
const montar = async (el: any) => {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais() } as any, el)); });
  await esperar();
};
const ficha = async (o: object = {}, l: object = {}) => {
  const { FichaLocalizacao } = await import("@/components/localizacoes/ficha-localizacao");
  await montar(createElement(FichaLocalizacao, { local: local(l), cliente, contatos, vinculos, anexos: [], podeEditar: true, verEtiquetas: true, ...o } as any));
};

describe("o local aberto", () => {
  it("tem as cinco abas; o principal traz o aviso e não oferece inativar nem excluir", async () => {
    await ficha();
    expect([...document.querySelectorAll("[data-aba]")].map((b) => b.getAttribute("data-aba"))).toEqual(["geral", "vinculos", "atendimento", "anexos", "historico"]);
    expect($("[data-aviso-principal]")!.textContent).toContain("não pode ser inativado");
    expect([...document.querySelectorAll("button")].some((b) => /Inativar|Excluir/.test(b.textContent ?? ""))).toBe(false);
    expect($("[data-etiquetas-local]")!.getAttribute("href")).toContain("unidades=l1");
    expect($("[data-contatos-local]")).not.toBeNull();
  });
  it("o que não é principal pode ser inativado e tornado principal", async () => {
    await ficha({}, { principal: false });
    expect($("[data-aviso-principal]")).toBeNull();
    expect([...document.querySelectorAll("button")].some((b) => /Inativar/.test(b.textContent ?? ""))).toBe(true);
    await clicar("[data-tornar-principal]");
    expect(pedidos.find((p) => p.metodo === "PUT")).toMatchObject({ url: "/api/unidades/l1", corpo: { _marcarPrincipal: true } });
    expect(nav.refresh).toHaveBeenCalled();
  });
  it("Excluir fica no menu de opções, ao lado do fechar, e não solto na linha dos botões", async () => {
    await ficha({}, { principal: false });
    expect($("[data-excluir-local]")).toBeNull();
    await clicar("[data-opcoes-local]");
    expect($("[role=menu] [data-excluir-local]")!.textContent).toBe("Excluir");
    await clicar("[data-excluir-local]");
    expect(pedidos.some((p) => p.url === "/api/unidades/l1/excluir" && p.metodo === "GET")).toBe(true);
    expect($("[role=menu]")).toBeNull();
  });
  it("o principal não tem o menu; Anexos mostra o 0, como no Field", async () => {
    await ficha();
    expect($("[data-opcoes-local]")).toBeNull();
    expect($('[data-aba="anexos"]')!.textContent).toContain("0");
    expect($('[data-aba="atendimento"]')!.textContent).not.toContain("0");
  });
  it("Vínculos e Histórico; sem a tabela, Anexos avisa", async () => {
    await ficha({ anexos: null });
    await clicar('[data-aba="vinculos"]');
    expect($('[data-vinculo="equipamentos"] a[href="/equipamentos/eq1"]')!.textContent).toContain("Split LG");
    await clicar('[data-aba="historico"]');
    expect(txt()).toContain("Ana");
    await clicar('[data-aba="anexos"]');
    expect(txt()).toContain("ainda não disponíveis");
    // Trocar de aba não desmonta o formulário
    expect($("[data-formulario-local]")).not.toBeNull();
  });
  it("Nova OS sai do local com o cliente e o local; sem permissão, local inativo ou cliente inativo, não aparece", async () => {
    await ficha({ novaOs: true });
    expect($("[data-nova-os-local]")!.getAttribute("href")).toBe("/ordens/nova?clienteId=c1&unidadeId=l1");
    for (const [o, l] of [[{}, {}], [{ novaOs: true }, { ativo: false, principal: false }], [{ novaOs: true, cliente: { ...cliente, ativo: false } }, {}]] as const) {
      await ficha(o, l);
      expect($("[data-nova-os-local]")).toBeNull();
    }
  });
  it("só leitura: sem formulário, com os contatos em lista", async () => {
    await ficha({ podeEditar: false });
    expect($("[data-formulario-local]")).toBeNull();
    expect($("[data-contatos-local]")!.textContent).toContain("Rita");
  });
});

describe("a lista", () => {
  const linha = { id: "l1", nome: "Matriz", principal: true, ativo: true, clienteId: "c1", cliente: "Padaria", endereco: "Rua A, 10", cidade: "São Paulo/SP", contato: null, telefone: null, equipamentos: 2, documento: "11.222.333/0001-81", criadoEm: "2026-01-05T12:00:00Z" };
  const opcoes = { clientes: [{ value: "c1", label: "Padaria" }, { value: "c2", label: "Hotel" }], cidades: [{ value: "São Paulo", label: "São Paulo" }] };
  const lista = async (pode: object, o: object = {}) => {
    const { LocalizacoesLista } = await import("@/components/localizacoes/localizacoes-lista");
    await montar(createElement(LocalizacoesLista, { linhas: [linha], opcoes, total: 1, pagina: 1, porPagina: 25, totalPaginas: 1, q: "ma", verEquipamentos: true, pode, ...o } as any));
  };
  it("Nome, CPF/CNPJ, Cliente e Criado em; a linha abre o local; QR Code, Excel e Nova localização", async () => {
    await lista({ exportar: true, etiquetas: true, novo: true });
    const colunas = [...document.querySelectorAll("thead th")].map((t) => t.textContent?.trim()).filter(Boolean);
    expect(colunas.filter((c) => c !== "Selecionar a página").slice(0, 4)).toEqual(["Nome", "CPF/CNPJ", "Cliente", "Criado em"]);
    expect($('a[href="/localizacoes/l1"]')).not.toBeNull();
    expect(txt()).toContain("11.222.333/0001-81");
    expect($("[data-nova-localizacao]")!.getAttribute("href")).toBe("/localizacoes/nova");
    await clicar("[data-mais-acoes]");
    expect($("[data-etiquetas]")!.getAttribute("href")).toBe("/qrcodes/imprimir?unidades=l1&de=/localizacoes");
    expect($("[data-exportar]")!.getAttribute("href")).toBe("/api/unidades/exportar?q=ma");
  });
  it("filtra por cliente e por cidade, com mais de uma escolha, e diz o nome do que está ligado", async () => {
    nav.url = "cliente=c1&cidade=São Paulo";
    await lista({ exportar: false, etiquetas: false, novo: false });
    expect(txt()).toContain("Cliente: Padaria");
    expect(txt()).toContain("Cidade: São Paulo");
    await clicar("[data-abrir-filtros]");
    await act(async () => { [...document.querySelectorAll<HTMLElement>("[data-escolha]")].find((e) => e.getAttribute("data-escolha") === "c2")!.click(); });
    await esperar();
    expect(decodeURIComponent(String(nav.replace.mock.calls.at(-1)![0]))).toContain("cliente=c1,c2");
  });
  it("vazia por causa do filtro não diz que não há localização cadastrada", async () => {
    nav.url = "cidade=Recife";
    await lista({ exportar: false, etiquetas: false, novo: true }, { linhas: [], total: 0, q: "" });
    expect($("[data-lista-vazia]")).not.toBeNull();
    expect(txt()).not.toContain("Nenhuma localização cadastrada");
  });
  it("no celular, o cartão mostra quantos equipamentos há no local, para quem vê Equipamentos", async () => {
    await lista({ exportar: false, etiquetas: false, novo: false });
    expect($("[data-equipamentos-cartao]")!.textContent).toBe("2 equipamentos");
    await lista({ exportar: false, etiquetas: false, novo: false }, { verEquipamentos: false });
    expect($("[data-equipamentos-cartao]")).toBeNull();
  });
  it("sem as permissões, só a lista", async () => {
    await lista({ exportar: false, etiquetas: false, novo: false });
    expect($("[data-nova-localizacao]")).toBeNull();
    expect($("[data-mais-acoes]")).toBeNull();
  });
});

describe("a lista: ordem, símbolo do cliente e lápis", () => {
  const lista = async (novo: boolean) => {
    const { LocalizacoesLista } = await import("@/components/localizacoes/localizacoes-lista");
    const linha = { id: "l1", nome: "Matriz", principal: true, ativo: true, clienteId: "c1", cliente: "Padaria", clienteLogo: "/api/clientes/c1/logo?v=1", endereco: null, cidade: null, contato: null, telefone: null, equipamentos: 0, documento: null, criadoEm: "2026-01-05T12:00:00Z" };
    await montar(createElement(LocalizacoesLista, { linhas: [linha], opcoes: { clientes: [], cidades: [] }, total: 1, pagina: 1, porPagina: 25, q: "", verEquipamentos: true, pode: { exportar: true, etiquetas: true, novo } } as any));
  };
  it("abre das mais novas para as mais antigas, com a logo do cliente e o lápis de quem edita", async () => {
    await lista(true);
    expect([...document.querySelectorAll("thead th[aria-sort]")].filter((t) => t.getAttribute("aria-sort") !== "none").map((t) => [t.textContent?.trim(), t.getAttribute("aria-sort")])).toEqual([["Criado em", "descending"]]);
    expect($('td a[href="/clientes/c1"] img')!.getAttribute("src")).toBe("/api/clientes/c1/logo?v=1");
    expect($('[data-editar-local="l1"]')!.getAttribute("href")).toBe("/localizacoes/l1");
  });
  it("quem não edita não vê o lápis", async () => {
    await lista(false);
    expect($("[data-editar-local]")).toBeNull();
  });
});
