// @vitest-environment happy-dom
/**
 * PADRONIZAÇÃO — LEVA 6A: as telas de CONTRATO montadas de verdade (DOM real, API simulada).
 *
 * PRIORIDADE Nº 1 — o que grava só aparece para quem pode:
 *  - "Novo contrato" na lista só com Contratos › criar;
 *  - a ficha do contrato abre em SOMENTE LEITURA para quem só tem Contratos › visualizar: sem
 *    Salvar, sem menu de status e com os campos desabilitados (o PUT exigiria Contratos › editar);
 *  - o relatório não gera mais OS: o detalhe leva aos planos de manutenção do contrato;
 *    quando o servidor recusa, a tela NÃO muda (nenhuma OS aparece) e o motivo vai no toast;
 *  - aplicar/adiar/dispensar reajuste só com Contratos › editar.
 *
 * PADRÃO: instrução no ⓘ do título (não em parágrafo), TabelaPro nas listas, toast da casa,
 * cadastro rápido + editar no contexto nos seletores do formulário.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
/** Os parâmetros da URL que a lista lê (os filtros aplicados) */
const PARAMS = vi.hoisted(() => ({ valor: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/contratos", useSearchParams: () => new URLSearchParams(PARAMS.valor),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast), confirmar: vi.fn(async () => true) };
});

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string | RegExp, dentro: ParentNode = document) =>
  [...dentro.querySelectorAll("button")].filter((b) => (typeof t === "string" ? txt(b) === t : t.test(txt(b)))).at(-1) ?? null;

async function montar(el: ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: [createElement(Avisos, { key: "avisos" }), createElement("div", { key: "tela" }, el)] }));
  });
  await esperar();
}
const toasts = async () => vi.mocked((await import("@/components/ui/avisos")).toast).mock.calls.map((c) => [c[0], c[1] ?? "sucesso"]);
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));
/** O texto do ⓘ do título (o painel que o botão de ajuda descreve) */
const dica = (rotulo: string) => {
  const b = $(`[data-dica][aria-label="Ajuda: ${rotulo}"]`);
  return b ? txt(document.getElementById(b.getAttribute("aria-describedby") ?? "")) : null;
};
const RECUSA = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };

beforeAll(async () => {
  // Avisos primeiro e sozinho: importar em paralelo cria duas cópias do módulo simulado
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/components/acoes-massa/selecao"),
    () => import("@/components/contratos/contratos-lista-client"),
    () => import("@/components/contratos/relatorio-contratos-client"),
    () => import("@/components/contratos/reajustes-view"),
    () => import("@/components/forms/contrato-form"),
    () => import("@/components/cadastro-rapido/definicoes"),
  ]) await m();
}, 180_000);

beforeEach(async () => {
  chamadas.length = 0; respostas = {}; nav.refresh.mockClear(); nav.push.mockClear(); nav.replace.mockClear();
  vi.mocked((await import("@/components/ui/avisos")).toast).mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" && init.body ? JSON.parse(init.body) : null;
    chamadas.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? respostas[`${metodo} ${url.split("?")[0]}`] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

/* ═════════ /contratos — a lista ═════════ */

const contrato = (extra: Record<string, unknown> = {}) => ({
  id: "ct1", numero: "CT-18", cliente: "Hospital Santa Clara", clienteLogo: null, periodicidade: "MENSAL",
  valorMensal: 1200, dataInicio: "2025-01-10T00:00:00.000Z", dataFim: "2026-01-10T00:00:00.000Z",
  status: "ATIVO", vencido: false, vencendo: false, proximaOs: null, ...extra,
});
async function abrirLista(permissoes: Permissoes, contratos = [contrato()]) {
  const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
  const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
  // a página embrulha a lista no provedor da seleção em massa — o teste monta a tela inteira
  await montar(createElement(SelecaoMassaProvider, {
    entidade: "contratos", idsPagina: contratos.map((c) => c.id), total: contratos.length,
    children: createElement(ContratosListaClient, {
      contratos: contratos as any, total: contratos.length, pagina: 1, porPagina: 25, somaMensalFiltrada: 1200, somaAnualFiltrada: 14400,
      resumo: { ativos: 1, valorMensalTotal: 1200, valorAnualTotal: 14400, vencendo: 0, vencidos: 0, diasAviso: 60 }, opcoesClientes: [],
    }),
  }), permissoes);
}

describe("Leva 6A — /contratos: lista no padrão e permissão no botão", () => {
  it("com Contratos › criar o botão aparece; sem a permissão, não há caminho para o formulário", async () => {
    await abrirLista(montarPermissoes({ contratos: ["visualizar", "criar"] }));
    expect($("[data-novo-contrato]")).toBeTruthy();
    act(() => root.unmount()); caixa.remove();

    await abrirLista(montarPermissoes({ contratos: ["visualizar"] }));
    expect($("[data-novo-contrato]")).toBeNull();
    // e o resto da tela continua: a lista e o relatório (no Mais opções) seguem acessíveis
    expect($("[data-tabela-contratos]")).toBeTruthy();
    await clicar($("[data-mais-acoes]"));
    expect($("[data-ir-relatorio]")!.getAttribute("href")).toBe("/contratos/relatorio");
    // os Reajustes a aplicar são de quem edita contrato (a página recusa o resto): sem editar, o atalho não aparece
    expect($("[data-ir-reajustes]")).toBeNull();
  });

  it("o alto é o cabeçalho padrão: título, total, busca, Filtrar, Imprimir, Mais opções (Relatório e Reajustes) e Novo contrato", async () => {
    await abrirLista(permissoesTotais());
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toContain("Contratos");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("1");
    const linha = $("[data-linha-pesquisa]")!; // embaixo do título, como no Conta Azul
    expect(txt(linha.querySelector("[data-busca-caixa] > span"))).toBe("Pesquisar");
    expect(linha.className).toContain("max-sm:[&_[data-busca-caixa]>span:first-child]:sr-only"); // no celular, só para o leitor de tela
    expect(linha.querySelector("input")).toBeTruthy();
    expect(linha.querySelector("[data-botao-lupa]")).toBeTruthy();
    expect(topo.querySelector("[data-novo-contrato]")!.getAttribute("href")).toBe("/contratos/novo");
    // os cartões de resumo saíram do alto; o botão dos filtros leva o nome do Conta Azul (23/12)
    expect($("[data-card-resumo]")).toBeNull();
    expect(txt(linha.querySelector("[data-abrir-filtros]"))).toContain("Filtrar");
    expect(topo.querySelector('[data-botao-topo="imprimir"]')).toBeTruthy();
    await clicar(topo.querySelector("[data-mais-acoes]"));
    expect($('[data-item="imprimir"]')).toBeTruthy(); // o menu do celular leva os botões do topo
    expect($("[data-ir-relatorio]")!.getAttribute("href")).toBe("/contratos/relatorio");
    expect($("[data-ir-reajustes]")!.getAttribute("href")).toBe("/contratos/reajustes");
  });

  it("os filtros moram no painel Filtros, com os mesmos parâmetros, e o aplicado vira etiqueta", async () => {
    PARAMS.valor = "status=VENCIDO&frequencia=TRIMESTRAL&valorMin=500&vigenciaInicio=2026-01-01&cancelados=1";
    try {
      await abrirLista(permissoesTotais());
      const etiquetas = $$("[data-etiqueta-filtro]").map((e) => txt(e));
      expect(etiquetas).toEqual(expect.arrayContaining([
        expect.stringContaining("Situação: Vencido"), expect.stringContaining("Frequência: Trimestral"),
        expect.stringContaining("Data de início: a partir de 01/01/2026"), expect.stringContaining("Valor: a partir de R$"),
        expect.stringContaining("Com os cancelados"),
      ]));
      await clicar($("[data-abrir-filtros]"));
      for (const id of ["status", "frequencia", "cliente", "servico", "forma", "ultimoReajuste", "aniversario", "vigencia", "valor", "cancelados"]) expect($(`[data-cartao-filtro='${id}']`), id).toBeTruthy();
      expect([...document.querySelectorAll("[data-cartao-filtro='status'] option")].map((o) => (o as HTMLOptionElement).value))
        .toEqual(["", "TODOS", "ATIVO", "AGUARDANDO_ASSINATURA", "SUSPENSO", "EM_RENOVACAO", "ENCERRADO", "CANCELADO", "VENCENDO", "VENCIDO"]);
      // CO-20: a frequência oferece só o que o formulário do contrato aceita (sem Semanal e Quinzenal); Outra junta os intervalos sem nome, como a cada 5 meses
      expect([...document.querySelectorAll("[data-cartao-filtro='frequencia'] option")].map((o) => (o as HTMLOptionElement).value))
        .toEqual(["", "MENSAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL", "OUTRA"]);
      // tirar a etiqueta tira o filtro da URL (e só ele)
      nav.replace.mockClear();
      await clicar($("[data-tirar-etiqueta='status']"));
      expect(String(nav.replace.mock.calls[0][0])).not.toContain("status=");
      expect(String(nav.replace.mock.calls[0][0])).toContain("frequencia=TRIMESTRAL");
    } finally { PARAMS.valor = ""; }
  });

  it("os quatro quadros do Conta Azul (Encerrados, Próximos do término, Ativos, Todos), com a quantidade ao lado do nome; o clique liga a situação", async () => {
    await abrirLista(permissoesTotais());
    expect($$("[data-card]").map((c) => c.getAttribute("data-card"))).toEqual(["encerrados", "vencendo", "ativos", "todos"]);
    const ativos = $("[data-card='ativos']")!;
    expect(txt(ativos)).toContain("Ativos (1)");
    expect(txt(ativos)).toContain("1.200,00");
    // sem situação na URL, a lista abre em Ativos
    expect(ativos.getAttribute("aria-pressed")).toBe("true");
    nav.replace.mockClear();
    await clicar($("[data-card='todos']"));
    expect(String(nav.replace.mock.calls[0][0])).toContain("status=TODOS");
  });

  it("a tabela é a TabelaPro (colunas escolhíveis) e os totais ficam na faixa de cima", async () => {
    await abrirLista(permissoesTotais());
    expect($("[data-tabela-contratos]")).toBeTruthy();
    expect($("[data-colunas-menu]"), "o botão Colunas da TabelaPro").toBeTruthy();
    expect($("[data-contrato='ct1']")).toBeTruthy();

    expect($("thead [data-colunas-menu]")).toBeTruthy(); // o ⊕ no fim do cabeçalho, como no Conta Azul
    const faixa = txt($("[data-somas-filtradas]"));
    expect(faixa).toContain("1 filtrado");
    expect(faixa).toContain("/mês");
    expect(faixa).toContain("/ano");

    // esconder uma coluna pelo menu é preferência do usuário (vai para a rota de preferências)
    await clicar($("[data-colunas-menu]"));
    await clicar($("[data-coluna-opcao='ano']"));
    // a chave da preferência é a da tela: trocá-la faria o usuário perder o ajuste que já tinha
    expect(chamadas.some((c) => c.url.split("?")[0] === "/api/preferencias/tabela:contratos")).toBe(true);
  });

  it("a instrução da tela fica no ⓘ do título, não num parágrafo acima da lista", async () => {
    await abrirLista(permissoesTotais());
    const ajuda = dica("Contratos");
    expect(ajuda).toContain("O valor é o de cada cobrança");
    // CO-12: a ajuda ficou curta; os Reajustes a aplicar estão no Mais opções
    expect($("h1")!.textContent).toContain("Contratos");
  });

  it("lista vazia: o cabeçalho da tabela e a barra da seleção continuam, com a mensagem no lugar das linhas", async () => {
    await abrirLista(permissoesTotais(), []);
    expect(txt($("[data-tabela-contratos] [data-lista-vazia]"))).toContain("Nenhum contrato nesta situação.");
    expect($("[data-tabela-contratos] th[data-coluna='numero']")).toBeTruthy();
  });

  it("no celular há um cartão por contrato (a tabela é só do desktop)", async () => {
    await abrirLista(permissoesTotais());
    expect($("[data-cartoes]")).toBeTruthy();
    expect($("[data-cartao='ct1']")).toBeTruthy();
    expect($("[data-cartoes]")!.className).toContain("md:hidden");
  });

  it("a soma do que a lista mostra fala português: 1 filtrado, 2 filtrados", async () => {
    await abrirLista(permissoesTotais(), [contrato(), contrato({ id: "ct2", numero: "CT-19" })]);
    expect(txt($("[data-somas-filtradas]"))).toContain("2 filtrados");
    expect(txt($("[data-total-lista]"))).toBe("2");
    act(() => root.unmount()); caixa.remove();
    await abrirLista(permissoesTotais());
    expect(txt($("[data-somas-filtradas]"))).toContain("1 filtrado");
    expect(txt($("[data-somas-filtradas]"))).not.toContain("1 filtrados");
  });
});

/* ═════════ /contratos/relatorio — "Gerar OS" ═════════ */

const itemRelatorio = (extra: Record<string, unknown> = {}) => ({
  contratoId: "ct1", numero: "CT-18", cliente: "Hospital Santa Clara", clienteId: "c1", periodicidade: "MENSAL",
  valorMensal: 1200, statusMes: "PENDENTE" as const, progresso: 0, dataAgendada: "2026-03-10T00:00:00.000Z",
  os: null, ultimaManutencao: null, ...extra,
});
async function abrirRelatorio(permissoes: Permissoes, itens = [itemRelatorio()]) {
  const { RelatorioContratosClient } = await import("@/components/contratos/relatorio-contratos-client");
  await montar(createElement(RelatorioContratosClient, { mes: 3, ano: 2026, itens: itens as any, tecnicos: [], clientes: [] }), permissoes);
  await clicar(botao(/CT-18/)); // abre o contrato (o botão "Gerar OS" vive no detalhe)
}

describe("Leva 6A — /contratos/relatorio: a OS do mês vem do plano de manutenção", () => {
  it("o detalhe sem OS não gera mais OS: leva aos planos de manutenção do contrato (anotação do dono, 30/11)", async () => {
    await abrirRelatorio(montarPermissoes({ ordens: ["criar"], contratos: ["editar"] }));
    expect($("[data-gerar-os='ct1']")).toBeNull();
    // Anotações 02/12: abre a VISUALIZAÇÃO do contrato na aba dos planos (clique = ver)
    expect($("[data-planos-do-contrato-link='ct1']")?.getAttribute("href")).toBe("/contratos/ct1?aba=planos");
    expect(gravacoes()).toEqual([]);
  });

  it("a instrução do relatório fica no ⓘ do título", async () => {
    await abrirRelatorio(permissoesTotais());
    expect(dica("Relatório de manutenções")).toContain("uma linha por contrato".replace("u", "U"));
  });
});

/* ═════════ /contratos/reajustes — decidir só com Contratos › editar ═════════ */

const linhaReajuste = (extra: Record<string, unknown> = {}) => ({
  contratoId: "ct1", numero: "CT-18", cliente: "Hospital Santa Clara", situacao: "PENDENTE" as const,
  aniversario: { ano: 2026, mes: 3 }, percentual: 5, valorAtual: 1200, valorNovo: 1260, adiadoAte: null,
  indice: "PERCENTUAL_FIXO", semRegra: false, falta: null, aplicavel: true, valeDesde: { ano: 2026, mes: 3 }, jaCobradas: [], carta: null, aceite: null, exigeAceite: false, ...extra,
});
async function abrirReajustes(permissoes: Permissoes, linhas = [linhaReajuste()]) {
  const { ReajustesView } = await import("@/components/contratos/reajustes-view");
  await montar(createElement(ReajustesView, { linhas: linhas as any }), permissoes);
}

describe("Leva 6A — /contratos/reajustes: a decisão é de quem edita contrato", () => {
  it("com Contratos › editar: aplicar, adiar e dispensar na linha", async () => {
    await abrirReajustes(montarPermissoes({ contratos: ["visualizar", "editar"] }));
    expect($("[data-aplicar='ct1']")).toBeTruthy();
    expect($("[data-adiar='ct1']")).toBeTruthy();
    expect($("[data-dispensar='ct1']")).toBeTruthy();
    expect($("[data-sem-permissao='ct1']")).toBeNull();
  });

  it("sem a permissão: nenhum botão de decisão, e a tela diz de quem é a decisão", async () => {
    await abrirReajustes(montarPermissoes({ contratos: ["visualizar"] }));
    expect($("[data-aplicar='ct1']")).toBeNull();
    expect($("[data-adiar='ct1']")).toBeNull();
    expect($("[data-dispensar='ct1']")).toBeNull();
    expect(txt($("[data-sem-permissao='ct1']"))).toBe("Só quem edita contratos decide");
    // continua sendo informação útil: o de-para do valor segue na linha
    expect(txt($("[data-valor-novo]"))).toContain("1.260");
  });

  it("aplicar confirma antes e manda o valor esperado (ninguém reajusta por engano)", async () => {
    respostas["POST /api/contratos/ct1/reajuste"] = { status: 200, corpo: { texto: "Reajuste aplicado." } };
    await abrirReajustes(montarPermissoes({ contratos: ["editar"] }));
    await clicar($("[data-aplicar='ct1']"));
    const { confirmar } = await import("@/components/ui/avisos");
    expect(vi.mocked(confirmar)).toHaveBeenCalled();
    expect(gravacoes()).toEqual([{ url: "/api/contratos/ct1/reajuste", metodo: "POST", corpo: { ano: 2026, acao: "APLICAR", valorEsperado: 1200, valorNovoEsperado: 1260 } }]);
    expect(await toasts()).toEqual([["Reajuste aplicado.", "sucesso"]]);
  });

  it("o servidor recusou: toast de erro e a linha fica como estava", async () => {
    respostas["POST /api/contratos/ct1/reajuste"] = RECUSA;
    await abrirReajustes(montarPermissoes({ contratos: ["editar"] }));
    await clicar($("[data-adiar='ct1']"));
    expect(await toasts()).toEqual([["Sem permissão para esta ação. Fale com o administrador.", "erro"]]);
    expect(txt($("[data-situacao]"))).toBe("Para aplicar");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("a lista é a TabelaPro, com cartões no celular", async () => {
    await abrirReajustes(permissoesTotais());
    expect($("[data-reajustes-lista]")).toBeTruthy();
    expect($("[data-colunas-menu]")).toBeTruthy();
    expect($$("[data-linha-reajuste='ct1']").length, "linha da tabela + cartão do celular").toBe(2);
  });

  it("'vem chegando' ainda longe não oferece Aplicar: diz a partir de quando", async () => {
    await abrirReajustes(permissoesTotais(), [linhaReajuste({ situacao: "EM_BREVE", aplicavel: false })]);
    expect($("[data-aplicar='ct1']")).toBeNull();
    expect(txt($("[data-linha-reajuste='ct1']"))).toContain("Aplica a partir de");
  });
});

/* ═════════ a ficha do contrato: somente leitura × edição ═════════ */

const contratoFicha = (extra: Record<string, unknown> = {}) => ({
  id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-18", tipo: "MANUTENCAO", status: "ATIVO",
  periodicidade: "MENSAL", valorMensal: 1200, valorTotal: 14400, dataInicio: new Date("2025-01-10"),
  dataFim: new Date("2026-01-10"), responsavelTecnicoId: "rt1", unidades: [], anexos: [], reajustes: [],
  historicoStatus: [], recorrenciasLocais: [], ...extra,
});
async function abrirFicha(permissoes: Permissoes) {
  const { ContratoForm } = await import("@/components/forms/contrato-form");
  await montar(createElement(ContratoForm, { initialData: contratoFicha() as any }), permissoes);
}

describe("Leva 6A — a edição do contrato (quem só visualiza abre a visualização: Anotações 02/12)", () => {
  it("o formulário é de edição: Salvar, campos que respondem, o status como informação (muda na visualização)", async () => {
    await abrirFicha(permissoesTotais());
    expect(botao("Salvar")).toBeTruthy();
    // o status muda pela visualização (ação, como o inativar do cliente): aqui é só a pílula
    expect($("[title='Mudar situação do contrato']")).toBeNull();
    expect($("[data-status-contrato='ATIVO']")).toBeTruthy();
    expect($("[data-somente-leitura]")).toBeNull();
    expect($("fieldset[disabled]")).toBeNull();
    // Contratos (itens, 15/12): o valor da cobrança é derivado dos itens (só leitura); o contrato de antes abre com o item único
    expect($("[data-valor-cobranca]")!.textContent!.replace(/\u00a0/g, " ")).toBe("R$ 1.200,00");
    expect($$("[data-itens-contrato] [data-item-linha]")).toHaveLength(1);
    // Cancelar volta para a visualização do contrato
    await clicar(botao("Cancelar"));
    expect(nav.push).toHaveBeenCalledWith("/contratos/ct1", { scroll: false });
  });

  it("o cliente escolhido pode ser editado no contexto (sem sair do contrato)", async () => {
    // Cadastro único, fase 2: o cliente é o campo único (busca em todos os cadastros); o lápis fica ao lado dele
    respostas["GET /api/escolha-cadastro"] = { status: 200, corpo: [{ valor: "c1", nome: "Hospital Santa Clara", cpfCnpj: "1", tipo: "Cliente", falta: false }] };
    await abrirFicha(permissoesTotais());
    const painel = $("[data-informacoes-contrato]")!;
    const lapis = $("[data-editar-no-contexto]", painel);
    expect(lapis, "o seletor de cliente vem com o lápis").toBeTruthy();
    expect(lapis!.getAttribute("aria-label")).toBe("Editar o cliente selecionado");

    // abre o painel de edição e lê os valores do cadastro do cliente (sem sair da ficha)
    respostas["GET /api/clientes/c1"] = { status: 200, corpo: { id: "c1", telefone: "(11) 3000-0000", celular: "", email: "contato@sc.com" } };
    await clicar(lapis);
    expect(chamadas.some((c) => c.url === "/api/clientes/c1" && c.metodo === "GET")).toBe(true);
    expect(nav.push, "nada de mandar a pessoa para outra tela").not.toHaveBeenCalled();
  });

  it("o responsável técnico é cadastro rápido com edição no contexto: o select nativo saiu", async () => {
    respostas["GET /api/tecnicos?tipo=RESPONSAVEL_TECNICO"] = { status: 200, corpo: [{ id: "rt1", nome: "Eng. Marina Alves", crea: "5012345-D/SP" }] };
    await abrirFicha(permissoesTotais());
    const painel = $("[data-bloco-recolhido='atendimento']")!;
    expect($$("select", painel).some((s) => s.getAttribute("name") === "responsavelTecnicoId"), "não há mais select nativo de RT").toBe(false);
    expect($("[data-select-com-edicao]", painel), "o RT vem com o lápis de editar no contexto").toBeTruthy();
    expect($("[data-editar-no-contexto]", painel)!.getAttribute("aria-label")).toBe("Editar o responsável técnico selecionado");
    expect(txt(painel)).toContain("Responsável técnico");
    await clicar($("[data-select-com-edicao] button", painel));
    expect(txt(painel)).toContain("CREA 5012345-D/SP");
    expect(botao(/Novo responsável técnico/, painel), "cadastrar sem sair do contrato").toBeTruthy();
  });
});
