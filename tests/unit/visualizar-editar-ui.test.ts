// @vitest-environment happy-dom
/**
 * Anotações 02/12 — "clique = ver, botão = editar", num DOM de verdade:
 *  - CadastroPadrao com `visualizarAoAbrir` (fornecedores, produtos): o clique na linha (e no título do cartão do
 *    celular) abre a VISUALIZAÇÃO só leitura; "Editar" nela só para quem pode editar e abre a edição de sempre; nada
 *    grava da visualização; os outros cadastros seguem abrindo a edição no clique;
 *  - a visualização do contrato: as abas (?aba= abre a certa), os documentos só para ver/baixar;
 *  - os links que levavam direto à edição do contrato agora levam à visualização (fonte).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (p: string) => fs.readFileSync(path.join(RAIZ, p), "utf8");

let root: Root | null = null;
let caixa: HTMLDivElement;
let gravacoes: { url: string; metodo: string }[];
let itens: Record<string, unknown>[];
beforeEach(() => {
  gravacoes = [];
  itens = [];
  try { window.localStorage.clear(); } catch { /* sem armazenamento */ }
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    if (metodo !== "GET") gravacoes.push({ url: String(url), metodo });
    const u = new URL(String(url), "http://localhost");
    const corpo = u.searchParams.get("sugestoes") === "1" ? { sugestoes: [] }
      : /^\/api\/cadastros\/[^/]+$/.test(u.pathname) && u.searchParams.has("pagina")
        ? { itens, total: itens.length, pagina: 1, porPagina: 50, contagens: { ativos: itens.length, inativos: 0, todos: itens.length } }
        : [];
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
});
afterEach(() => { act(() => root?.unmount()); root = null; caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
/** A gaveta aberta por cima (a que fecha fica montada 300 ms, na animação de saída) */
const dialogo = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1) ?? null;
const animacao = () => act(async () => { await new Promise((ok) => setTimeout(ok, 350)); });

const FORNECEDOR = { id: "f1", nome: "Distribuidora Fictícia", documento: "11222333000181", telefone: "(11) 3000-0000", email: "contato@ficticia.com.br", observacoes: "Entrega às terças.", ativo: true, _count: { contasPagar: 2 } };
const PRODUTO = { id: "p1", codigo: 7, nome: "Filtro secador", descricao: null, unidade: "un", unidadeUso: null, fatorUso: null, valorPadrao: 35, estoqueMinimo: 2, controlaEstoque: true, uso: "MATERIAL", ativo: true, categoriaProdutoId: "cat1", categoriaProduto: { id: "cat1", nome: "Peças", comportamento: null, ativo: true } };

async function abrirCadastro(entidade: string, permissoes: Permissoes, item: Record<string, unknown>) {
  itens = [item];
  // Fornecedores: a tela de verdade (com a célula do CNPJ formatado, que a visualização reaproveita)
  if (entidade === "fornecedores") {
    const { FornecedoresTela } = await import("@/components/cadastros/telas/fornecedores");
    await montar(createElement(FornecedoresTela), permissoes);
    return;
  }
  const { CadastroPadrao } = await import("@/components/cadastros/cadastro-padrao");
  await montar(createElement(CadastroPadrao, { entidade } as any), permissoes);
}

describe("CadastroPadrao — clique na linha abre a visualização (fornecedores e produtos)", () => {
  const EDITA_FORNECEDOR = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
  const SO_VE_FORNECEDOR = montarPermissoes({ financeiro: ["visualizar"] });

  it("fornecedor, quem edita: a linha abre a leitura com os dados formatados e Editar; Editar abre a gaveta de edição", async () => {
    await abrirCadastro("fornecedores", EDITA_FORNECEDOR, FORNECEDOR);
    await clicar($('tr[data-linha="f1"] [data-celula="nome"]'));
    const v = $('[data-visualizacao-cadastro="f1"]')!;
    expect(v).toBeTruthy();
    expect(v.querySelector('[data-valor-campo="documento"]')!.textContent).toBe("11.222.333/0001-81");
    expect(v.querySelector('[data-valor-campo="email"]')!.textContent).toBe("contato@ficticia.com.br");
    expect(v.querySelector('[data-valor-campo="observacoes"]')!.textContent).toBe("Entrega às terças.");
    // é leitura: nenhum campo de formulário, nada de Salvar
    expect(dialogo()!.querySelector("input, textarea, select")).toBeNull();
    expect([...dialogo()!.querySelectorAll("button")].some((b) => /Salvar/.test(b.textContent ?? ""))).toBe(false);
    await clicar($("[data-editar-da-visualizacao]"));
    await animacao();
    expect($("[data-visualizacao-cadastro]")).toBeNull();
    expect(dialogo()!.textContent).toContain("Editar Distribuidora Fictícia");
    expect(dialogo()!.querySelector("[data-form-cadastro]")).toBeTruthy();
    expect(gravacoes).toEqual([]);
  });

  it("fornecedor, quem só vê: a linha abre a leitura sem Editar; o lápis da linha não aparece", async () => {
    await abrirCadastro("fornecedores", SO_VE_FORNECEDOR, FORNECEDOR);
    expect($('tr[data-linha="f1"]')!.hasAttribute("data-abrir")).toBe(true);
    expect($('[aria-label="Editar Distribuidora Fictícia"]')).toBeNull();
    await clicar($('tr[data-linha="f1"] [data-celula="nome"]'));
    expect($('[data-visualizacao-cadastro="f1"]')).toBeTruthy();
    expect($("[data-editar-da-visualizacao]")).toBeNull();
    await clicar($("[data-fechar-visualizacao]"));
    await animacao();
    expect($("[data-visualizacao-cadastro]")).toBeNull();
  });

  it("a lista mostra o telefone com DDD formatado e o CNPJ inteiro (coluna de 168, não de 140)", async () => {
    await abrirCadastro("fornecedores", EDITA_FORNECEDOR, { ...FORNECEDOR, telefone: "62988887777", email: null });
    expect($('tr[data-linha="f1"] [data-celula="contato"]')!.textContent).toBe("(62) 98888-7777");
    expect($('tr[data-linha="f1"] [data-celula="documento"]')!.textContent).toBe("11.222.333/0001-81");
    expect($<HTMLElement>('col[data-col="documento"]')!.style.width).toBe("168px");
    // Outro formato (0800, +55…) fica como foi digitado
    act(() => root?.unmount()); root = null;
    await abrirCadastro("fornecedores", EDITA_FORNECEDOR, { ...FORNECEDOR, telefone: "0800 123 4567", email: null });
    expect($('tr[data-linha="f1"] [data-celula="contato"]')!.textContent).toBe("0800 123 4567");
  });

  it("o lápis da linha (o botão) continua indo direto à edição", async () => {
    await abrirCadastro("fornecedores", EDITA_FORNECEDOR, FORNECEDOR);
    await clicar($('tr[data-linha="f1"] [aria-label="Editar Distribuidora Fictícia"]'));
    expect($("[data-visualizacao-cadastro]")).toBeNull();
    expect(dialogo()!.textContent).toContain("Editar Distribuidora Fictícia");
  });

  it("no celular, o título do cartão abre a leitura", async () => {
    await abrirCadastro("fornecedores", SO_VE_FORNECEDOR, FORNECEDOR);
    await clicar($('[data-cartao="f1"] [data-ver-cadastro="f1"]'));
    expect($('[data-visualizacao-cadastro="f1"]')).toBeTruthy();
  });

  it("produto: opção pelo rótulo, R$, a categoria pelo nome, o booleano por extenso; com Configurações › gerenciar, abre para editar", async () => {
    await abrirCadastro("produtos", montarPermissoes({ configuracoes: ["visualizar"] }), PRODUTO);
    await clicar($('tr[data-linha="p1"] [data-celula="nome"]'));
    const v = $('[data-visualizacao-cadastro="p1"]')!;
    expect(v.querySelector('[data-valor-campo="unidadeUso"]')!.textContent).toBe("A mesma do estoque");
    expect(v.querySelector('[data-valor-campo="valorPadrao"]')!.textContent).toMatch(/R\$\s?35,00/);
    expect(v.querySelector('[data-valor-campo="categoriaProdutoId"]')!.textContent).toBe("Peças");
    expect(v.querySelector('[data-valor-campo="controlaEstoque"]')!.textContent).toContain("Sim");
    expect(v.querySelector('[data-valor-campo="descricao"]')!.textContent).toBe("—");
    expect($("[data-editar-da-visualizacao]")).toBeNull();
    act(() => root?.unmount()); root = null; document.body.innerHTML = ""; caixa = document.createElement("div"); document.body.appendChild(caixa);
    await abrirCadastro("produtos", montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }), PRODUTO);
    await clicar($('tr[data-linha="p1"] [data-celula="nome"]'));
    // Como no Conta Azul: quem pode editar já abre o cadastro para editar
    expect($("[data-visualizacao-cadastro]")).toBeNull();
    expect($("[data-form-cadastro]")).toBeTruthy();
  });

  it("os outros cadastros não mudaram: o clique na linha abre a edição (centro de custo)", async () => {
    await abrirCadastro("centros-custo", montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }), { id: "cc1", nome: "Frota", ativo: true });
    await clicar($('tr[data-linha="cc1"] [data-celula="nome"]'));
    expect($("[data-visualizacao-cadastro]")).toBeNull();
    expect(dialogo()!.textContent).toContain("Editar Frota");
  });

  it("o registro liga a visualização só em produtos, serviços e fornecedores", async () => {
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const ligados = Object.values(CADASTROS).filter((d) => d.visualizarAoAbrir).map((d) => d.entidade).sort();
    expect(ligados).toEqual(["fornecedores", "produtos", "servicos"]);
  });
});

describe("Visualização do contrato — abas e documentos", () => {
  it("as abas mostram um painel por vez; ?aba= abre a certa (inválida = a 1ª)", async () => {
    const { AbasVisualizacao } = await import("@/components/contratos/abas-visualizacao");
    const abas = [{ id: "contrato", label: "Contrato", conteudo: "A" }, { id: "planos", label: "Planos de manutenção", conteudo: "B" }];
    await montar(createElement(AbasVisualizacao, { abas, inicial: "planos" }), montarPermissoes({}));
    expect($('[data-painel-visualizacao="planos"]')!.hidden).toBe(false);
    expect($('[data-painel-visualizacao="contrato"]')!.hidden).toBe(true);
    await clicar($('[data-aba-visualizacao="contrato"]'));
    expect($('[data-painel-visualizacao="contrato"]')!.hidden).toBe(false);
    act(() => root?.unmount()); root = null;
    await montar(createElement(AbasVisualizacao, { abas, inicial: "xyz" }), montarPermissoes({}));
    expect($('[data-painel-visualizacao="contrato"]')!.hidden).toBe(false);
  });

  it("documentos na visualização: ver/baixar sim; anexar e excluir não", async () => {
    const { ContratoDocumentos } = await import("@/components/forms/contrato-documentos");
    const anexo = { id: "an1", nome: "assinado.pdf", tipo: "application/pdf", tamanho: 2048, categoria: "ASSINADO", criadoEm: "2026-11-01T12:00:00Z" };
    await montar(createElement(ContratoDocumentos, { contratoId: "ct1", anexosIniciais: [anexo], somenteLeitura: true }), montarPermissoes({}));
    expect($('[data-ver-anexo="an1"]')).toBeTruthy();
    expect($('[title="Excluir"]')).toBeNull();
    expect(caixa.textContent).not.toContain("Outros anexos");
    expect($('input[type="file"]')).toBeNull();
    act(() => root?.unmount()); root = null;
    await montar(createElement(ContratoDocumentos, { contratoId: "ct1", anexosIniciais: [anexo] }), montarPermissoes({}));
    expect($('[title="Excluir"]')).toBeTruthy();
    expect(caixa.textContent).toContain("Outros anexos");
  });
});

describe("Links: clicar num contrato abre a visualização (a edição é só pelo botão Editar)", () => {
  it("nenhum link de tela leva direto a /contratos/<id>/editar, fora o próprio botão Editar e o 'Salvar e continuar' do criado", () => {
    expect(fonte("app/(dashboard)/orcamentos/[id]/page.tsx")).toContain("href={`/contratos/${orcamento.contratoGerado.id}`}");
    expect(fonte("components/orcamento/converter-contrato.tsx")).toContain("href={`/contratos/${sucesso.contratoId}`}");
    expect(fonte("components/contratos/relatorio-contratos-client.tsx")).toContain("href={`/contratos/${i.contratoId}?aba=planos`}");
    expect(fonte("app/(dashboard)/contratos/[id]/page.tsx")).not.toMatch(/redirect\(`\/contratos\/\$\{id\}\/editar`\)/);
    const form = fonte("components/forms/contrato-form.tsx");
    expect(form).toContain("router.push(id ? `/contratos/${id}` : \"/contratos\")");
    expect(form).toContain("const voltarHref = isEditing ? `/contratos/${initialData!.id}` : \"/contratos\"");
    // a varredura: quem aponta para /contratos/<id>/editar
    const arquivos = (dir: string): string[] => fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? arquivos(path.join(dir, d.name)) : /\.(tsx?|ts)$/.test(d.name) ? [path.join(dir, d.name)] : []);
    const comEditar = ["app", "components", "lib"].flatMap(arquivos).filter((f) => /\/contratos\/\$\{[^}]+\}\/editar/.test(fonte(f))).sort();
    // Frente F, item 4: o "Atualizar" do menu de ações da linha (como no CA) é a ação de editar, como o botão Editar;
    // o clique na linha e no número continua abrindo a visualização (o teste abaixo)
    expect(comEditar).toEqual(["components/contratos/contrato-visualizacao.tsx", "components/forms/contrato-form.tsx", "lib/contratos/acoes-linha.ts"]);
  });

  it("os outros caminhos já abriam a visualização: lista, busca global, histórico do cliente, financeiro, reajustes", () => {
    expect(fonte("components/contratos/contratos-lista-client.tsx")).toContain("href: `/contratos/${ct.id}`");
    expect(fonte("lib/listas/sugestoes.ts")).toContain("href: `/contratos/${c.id}`");
    expect(fonte("lib/clientes/historico-server.ts")).toContain("href: `/contratos/${c.id}`");
    expect(fonte("lib/financeiro/conta-receber-gestao.ts")).toContain("export const hrefContrato = (id: string) => `/contratos/${id}`");
    expect(fonte("components/contratos/reajustes-view.tsx")).toContain("href={`/contratos/${l.contratoId}`}");
  });
});
