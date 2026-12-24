// @vitest-environment happy-dom
/**
 * Varredura de profissionalização (operacional), grupo Colaboradores e equipes — a tela:
 *  - lista vazia sem filtro: o botão "Novo colaborador" no próprio vazio (quem gerencia); com filtro, "Limpar filtros";
 *  - ficha: os textos fixos foram para o (i) (veículo padrão, competências, acesso ao app, assinatura, pagamento);
 *  - competências: "Carregando…" até a lista chegar (antes dizia "nenhum tipo cadastrado");
 *  - inativo (colaborador e equipe): selo no cabeçalho, sem a faixa de explicação;
 *  - a ficha lê só os campos do formulário (banco, PIX, admissão, salário e GPS ficam fora);
 *  - as listas mandam a foto como endereço, nunca o base64; a lista e a ficha juntam as consultas.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { FORA_DA_FICHA, SELECT_FICHA_COLABORADOR } from "@/lib/colaborador/ficha";
import { DICA_CAMPO } from "@/lib/colaborador/funcao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/colaboradores", useSearchParams: () => new URLSearchParams(nav.busca),
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); },
}));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let liberarTipos: (() => void) | null = null;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/tipos-os") await new Promise<void>((r) => { liberarTipos = r; });
    const corpo = url === "/api/tipos-os" ? [{ id: "to1", nome: "Preventiva", cor: "#0EA5E9", ativo: true }] : [];
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; liberarTipos = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: [createElement("div", { key: "tela" }, el), createElement(Avisos, { key: "avisos" })] })); });
  await esperar();
}

const GERENCIA = montarPermissoes({ equipes: ["visualizar", "gerenciar"] });
async function listaVazia(filtros: Record<string, unknown> = {}, permissoes = GERENCIA) {
  const { ColaboradoresListaClient } = await import("@/app/(dashboard)/colaboradores/colaboradores-lista-client");
  const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
  const FILTROS = { q: "", status: "ativo", funcoes: [], cargo: "", equipe: "", aviso: "", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50, ...filtros };
  const RESUMO = { ativos: 0, inativos: 0, semEquipe: 0, ausentes: 0, docVencido: 0, docVencendo: 0 };
  await montar(createElement(SelecaoMassaProvider, { entidade: "colaboradores", idsPagina: [], total: 0, children: createElement(ColaboradoresListaClient, {
    itens: [], total: 0, filtros: FILTROS as any, opcoes: { funcoes: [], cargos: [], equipes: [] }, resumo: RESUMO,
  }) }), permissoes);
}

describe("24/12: nenhum item que o servidor recusa", () => {
  it("Exportar para o Excel some para quem não vê CPF, RG e documentos; Importar fica", async () => {
    await listaVazia();
    await clicar($("[data-mais-acoes-lista], [data-mais-acoes], button[aria-label^='Mais opções']"));
    expect($("[data-exportar-colaboradores]")).toBeTruthy();
    act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = "";
    await listaVazia({ semDadosPessoais: true });
    await clicar($("[data-mais-acoes-lista], [data-mais-acoes], button[aria-label^='Mais opções']"));
    expect($("[data-exportar-colaboradores]")).toBeNull();
    expect($("[data-importar='colaboradores']")).toBeTruthy();
  });
});

describe("lista vazia", () => {
  it("sem filtro, quem gerencia tem o botão 'Novo colaborador' no vazio, e ele abre o cadastro", async () => {
    await listaVazia();
    const b = $("[data-vazio-novo]");
    expect(txt(b)).toBe("Novo colaborador");
    expect(document.body.textContent).not.toContain("Cadastre o primeiro colaborador");
    await clicar(b);
    expect(document.querySelector("[role='dialog']")).toBeTruthy();
  });

  it("com filtro: 'Limpar filtros', sem o botão de cadastro", async () => {
    await listaVazia({ q: "zzz" });
    expect($("[data-vazio-novo]")).toBeNull();
    expect(document.body.textContent).toContain("Nenhum resultado para “zzz”.Limpar filtros");
  });

  it("quem só visualiza não vê o botão", async () => {
    await listaVazia({}, montarPermissoes({ equipes: ["visualizar"] }));
    expect($("[data-vazio-novo]")).toBeNull();
  });
});

describe("o alto da lista (cabeçalho padrão das listas)", () => {
  async function abrirLista(busca: string, filtros: Record<string, unknown> = {}, permissoes = GERENCIA) {
    nav.busca = busca; nav.replace.mockClear();
    const { ColaboradoresListaClient } = await import("@/app/(dashboard)/colaboradores/colaboradores-lista-client");
    const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
    const FILTROS = { q: "", status: "ativo", funcoes: [], cargo: "", equipe: "", aviso: "", ordem: "nome", dir: "asc", pagina: 1, porPagina: 50, ...filtros };
    const RESUMO = { ativos: 7, inativos: 0, demitidos: 2, semEquipe: 0, ausentes: 0, docVencido: 1, docVencendo: 0, semNotificacoes: 0 };
    await montar(createElement(SelecaoMassaProvider, { entidade: "colaboradores", idsPagina: [], total: 0, children: createElement(ColaboradoresListaClient, {
      itens: [], total: 7, filtros: FILTROS as any, resumo: RESUMO,
      opcoes: { funcoes: [{ value: "TECNICO_CAMPO", label: "Técnico de campo" }], cargos: [{ value: "c1", label: "Eletricista" }], equipes: [{ value: "e1", label: "Alfa" }] },
    }) }), permissoes);
  }
  afterEach(() => { nav.busca = ""; });

  it("uma linha: título, total, busca, Filtros, Mais opções e Novo colaborador; sem Atualizar", async () => {
    await abrirLista("");
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt($("h1", topo))).toBe("Colaboradores");
    expect(txt($("[data-total-lista]", topo))).toBe("7");
    expect($('[data-busca-lista] input[aria-label="Pesquisar colaborador"]', topo)).toBeTruthy();
    expect($("[data-abrir-filtros]", topo)).toBeTruthy();
    expect($("[data-novo-colaborador]", topo)).toBeTruthy();
    expect($("[data-atualizar-lista]")).toBeNull();
    expect($("[data-filtros-aplicados]")).toBeNull();
    await clicar($("[data-mais-acoes]", topo));
    expect([...document.querySelectorAll("[data-menu-acoes] [data-item]")].map((b) => b.getAttribute("data-item"))).toEqual(["importar", "exportar", "equipes"]);
    expect($<HTMLAnchorElement>("[data-menu-acoes] [data-exportar-colaboradores]")!.getAttribute("href")).toBe("/api/importacao/colaboradores/exportar");
    await clicar($('[data-menu-acoes] [data-item="importar"]'));
    // A gaveta só baixa quando abre
    await vi.waitFor(async () => {
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      expect($("[data-gaveta-importacao]")).toBeTruthy();
    }, { timeout: 30_000 });
  });

  it("quem só visualiza: o menu tem só Equipes, sem planilha e sem Novo", async () => {
    await abrirLista("", {}, montarPermissoes({ equipes: ["visualizar"] }));
    expect($("[data-novo-colaborador]")).toBeNull();
    await clicar($("[data-mais-acoes]"));
    expect([...document.querySelectorAll("[data-menu-acoes] [data-item]")].map((b) => b.getAttribute("data-item"))).toEqual(["equipes"]);
  });

  it("contadores só com contagem (Ativos sempre) e o clique filtra; Técnicos não é contador (EQ-09: só no filtro Função)", async () => {
    await abrirLista("");
    expect([...document.querySelectorAll("[data-contador]")].map((b) => b.getAttribute("data-contador"))).toEqual(["ativos", "demitidos", "doc_vencido"]);
    await clicar($('[data-contador="demitidos"]'));
    expect(nav.replace).toHaveBeenLastCalledWith("/colaboradores?status=demitido", expect.anything());
  });

  it("filtros aplicados viram etiquetas com X (o endereço antigo ?inativos=1 também)", async () => {
    await abrirLista("status=demitido&cargo=c1&aviso=doc_vencido", { status: "demitido", cargo: "c1", aviso: "doc_vencido" });
    expect([...document.querySelectorAll("[data-etiqueta-filtro]")].map((e) => txt(e))).toEqual(["Situação: Demitidos", "Cargo: Eletricista", "Avisos: Documento vencido"]);
    await clicar($('[data-tirar-etiqueta="cargo"]'));
    expect(nav.replace).toHaveBeenLastCalledWith("/colaboradores?status=demitido&aviso=doc_vencido", expect.anything());
    act(() => root?.unmount()); caixa?.remove();
    await abrirLista("inativos=1", { status: "todos" });
    expect(txt($('[data-etiqueta-filtro="status"]'))).toBe("Situação: Todos");
    await clicar($('[data-tirar-etiqueta="status"]'));
    expect(nav.replace).toHaveBeenLastCalledWith("/colaboradores", expect.anything());
  });
});

describe("ficha do colaborador", () => {
  const COLAB = {
    id: "t1", nome: "João Exemplo", cpf: "11144477735", telefone: "19999990000", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO",
    statusColaborador: "ATIVO", ativo: true, especialidades: [], competencias: [], jornadaFaixas: [], jornadaDias: [],
  };
  async function ficha() {
    const { ColaboradorForm } = await import("@/components/forms/colaborador-form");
    await montar(createElement(ColaboradorForm, { initialData: COLAB }), GERENCIA);
  }

  it("competências: 'Carregando…' até a lista chegar; depois, os tipos (nunca o falso 'nenhum tipo')", async () => {
    await ficha();
    await clicar($("[data-aba='competencias']"));
    expect(txt($("[data-competencias-carregando]"))).toBe("Carregando…");
    expect($("[data-competencias-vazio]")).toBeNull();
    await act(async () => { liberarTipos?.(); });
    await esperar();
    expect($("[data-competencias-carregando]")).toBeNull();
    expect($("[data-competencia='to1']")).toBeTruthy();
  });

  it("EQ-05: a aba Admissão salva sozinha: sem o Cancelar / Salvar alterações do cadastro", async () => {
    const { ColaboradorForm } = await import("@/components/forms/colaborador-form");
    await montar(createElement(ColaboradorForm, { initialData: COLAB, podeAdmissao: true }), GERENCIA);
    const rodape = () => [...document.querySelectorAll("button")].map((b) => txt(b)).filter((t) => t === "Salvar alterações" || t === "Cancelar");
    expect(rodape()).toEqual(["Cancelar", "Salvar alterações"]);
    await clicar($("[data-aba='admissao']"));
    expect(rodape()).toEqual([]);
  });

  it("os textos fixos foram para o (i)", async () => {
    await ficha();
    await clicar($("[data-aba='competencias']"));
    expect(document.body.textContent).not.toContain("Tipos de OS que este colaborador pode executar");
    const form = fonte("components/forms/colaborador-form.tsx");
    expect(form).toContain('dica="Tipos de OS que este colaborador executa. Só eles são sugeridos ao criar a OS."');
    // QA-57: a dica do veículo padrão vem de lib/veiculos/responsavel-padrao (explica a diferença do responsável do veículo)
    expect(form).toContain("dica={DICA_VEICULO_PADRAO}");
    expect(form).not.toContain("Opcional — puxado automaticamente");
    expect(form).toContain('<FormSection title="Acesso ao app" dica=');
    expect(fonte("components/forms/acesso-app-colaborador.tsx")).not.toContain("Dá a este colaborador um login");
    for (const arq of ["components/colaborador/assinatura-colaborador.tsx", "components/colaborador/dados-pagamento.tsx"]) {
      const src = fonte(arq);
      expect(src).toContain("<Dica rotulo=");
      expect(src).not.toMatch(/<p className="text-xs text-ink-muted mb-4">/);
    }
  });

  it("'Usa o app de campo' não fala mais da aba Campo (saiu de Equipes)", () => {
    expect(DICA_CAMPO).toBe("Aparece no mapa e entre quem executa a OS.");
  });
});

describe("o que a ficha lê e manda ao navegador", () => {
  it("o select da ficha não pede banco, PIX, admissão, salário, assinatura nem GPS", () => {
    for (const campo of FORA_DA_FICHA) expect(Object.keys(SELECT_FICHA_COLABORADOR), campo).not.toContain(campo);
    // e pede tudo o que o formulário usa
    const form = fonte("components/forms/colaborador-form.tsx");
    const usados = [...new Set([...form.matchAll(/initialData\??\.(\w+)/g)].map((m) => m[1]))];
    for (const campo of usados) expect(Object.keys(SELECT_FICHA_COLABORADOR), campo).toContain(campo);
  });

  it("a página da ficha usa o select (sem include do cadastro inteiro) e junta as consultas", () => {
    const src = fonte("app/(dashboard)/colaboradores/[id]/editar/page.tsx");
    expect(src).toContain("select: SELECT_FICHA_COLABORADOR");
    expect(src).not.toMatch(/include:\s*\{\s*competencias/);
    expect(src).not.toContain("...semSalario");
    // a detecção de "sem notificação" olha só este colaborador
    expect(src).toContain("colaboradoresSemNotificacao(empresaId, new Date(), colaborador.id)");
    expect(src).not.toMatch(/await temModulo\(/);
  });

  it("inativo: selo no cabeçalho, sem a faixa de explicação (colaborador e equipe)", () => {
    // (cadastros iguais ao Field) o topo do colaborador saiu para CabecalhoColaborador, com o mesmo selo
    const colab = fonte("app/(dashboard)/colaboradores/[id]/editar/page.tsx") + fonte("components/colaborador/cabecalho-colaborador.tsx");
    expect(colab).toContain('<StatusPill tom="previsto">Inativo</StatusPill>');
    expect(colab).not.toContain("não aparece nas listas nem nos seletores de técnico");
    const equipe = fonte("app/(dashboard)/equipes/[id]/editar/page.tsx");
    expect(equipe).toContain('<StatusPill tom="previsto">Inativa</StatusPill>');
    expect(equipe).not.toContain("não aparece na lista padrão");
  });

  it("as listas de colaboradores e de equipes mandam a foto como endereço", () => {
    const tecnicos = fonte("app/api/tecnicos/route.ts");
    expect(tecnicos).toContain("comFotoPorEndereco(tecnicos)");
    expect(tecnicos).not.toMatch(/crea: true, avatar: true/);
    const equipes = fonte("app/api/equipes/route.ts");
    expect(equipes).not.toMatch(/avatar: true/);
    expect(equipes).toContain("fotosDosColaboradores(");
  });

  it("anotação 07/12: sem o símbolo de coroa; o líder tem o selo de texto 'Líder'", () => {
    for (const arq of ["app/(dashboard)/colaboradores/colaboradores-lista-client.tsx", "components/equipes/montador-equipes.tsx"]) {
      expect(fonte(arq), arq).not.toContain("Crown");
    }
  });

  it("anotação 07/12: no quadro de equipes o nome não é cortado e há menu para mover sem arrastar", () => {
    const src = fonte("components/equipes/montador-equipes.tsx");
    expect(src).not.toMatch(/max-w-\[130px\] truncate/);
    expect(src).not.toMatch(/text-sm text-ink truncate">\{c\.nome\}/);
    expect(src).toContain("break-words");
    expect(src).toContain("Soltar em {e.nome}");
    expect(src).toContain("Soltar aqui exclui da equipe");
    expect(src).toContain("<MenuAcoes");
  });

  it("a lista de colaboradores roda em três rodadas (não cinco em fila)", () => {
    const src = fonte("app/(dashboard)/colaboradores/page.tsx");
    expect(src.match(/await Promise\.all\(/g)?.length).toBe(3);
    expect(src).not.toMatch(/const semNotif = await/);
  });
});
