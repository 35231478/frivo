// @vitest-environment happy-dom
/**
 * Modelos de e-mail em texto comum, como no Conta Azul (22/12/2026), num DOM de verdade: a lista com o tipo e a última
 * edição; o editor sem HTML à vista; a gaveta das variáveis do modelo, que insere no cursor; a prévia preenchida; Voltar
 * ao padrão; o teste para quem está logado; e o modelo em HTML que não passa para texto, mantido com o aviso. No
 * WhatsApp, o modelo aprovado pela Meta só pode ser visto.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { TEMPLATES_PADRAO } from "@/lib/email-templates";
import { variaveisDaGaveta, variaveisMalEscritas } from "@/lib/email-variaveis";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/configuracoes/email/templates", useSearchParams: () => new URLSearchParams(),
}));

const GERENCIA = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
const SO_VE = montarPermissoes({ configuracoes: ["visualizar"] });

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const esperar = (ms = 0) => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, ms)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el, "campo a preencher").toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { permissoes, role: "OPERADOR" } as any, el, createElement(Avisos))); });
  await esperar();
}

const padrao = (tipo: string) => TEMPLATES_PADRAO.find((t) => t.tipo === tipo)!;
const CRIADO = "2026-12-01T12:00:00.000Z";
const modelo = (id: string, tipo: string, extra: Record<string, unknown> = {}) => ({
  id, tipo, nome: padrao(tipo).nome, assunto: padrao(tipo).assunto, corpo: padrao(tipo).corpo, ativo: true, remetenteEmail: null, corpoAnterior: null, criadoEm: CRIADO, atualizadoEm: CRIADO, ...extra,
});
async function abrir(lista: unknown[], permissoes = GERENCIA) {
  respostas["GET /api/email/templates"] = { status: 200, corpo: lista };
  const { EmailTemplatesClient } = await import("@/components/config/email-templates-client");
  await montar(createElement(EmailTemplatesClient), permissoes);
}
const editar = (id: string) => clicar($(`[data-modelo-email="${id}"]`));
const corpoNaTela = () => $<HTMLTextAreaElement>("[data-corpo-modelo]")!;
const assuntoNaTela = () => $<HTMLInputElement>("[data-assunto-modelo]")!;
const previa = () => $("iframe")!.getAttribute("srcdoc")!;
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET");

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/config/email-templates-client");
  await import("@/components/config/whatsapp-modelos");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = { "GET /api/email/config": { status: 200, corpo: { remetente: "aviso@clima.com.br", nomeRemetente: "Clima" } } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("a lista", () => {
  it("cada modelo com o tipo e a última edição; o que ninguém editou diz isso", async () => {
    await abrir([modelo("b", "BOLETO_EMITIDO"), modelo("o", "ORCAMENTO_ENVIADO", { atualizadoEm: "2026-12-20T17:05:00.000Z", ativo: false })]);
    expect($$("[data-modelo-email]").map((e) => e.getAttribute("data-modelo-email"))).toEqual(["b", "o"]);
    expect($$("[data-tipo-modelo]").map(txt)).toEqual(["Cobrança", "Orçamento"]);
    expect($$("[data-ultima-edicao]").map(txt)).toEqual(["Sem edição", "20/12/2026 14:05"]);
    expect(txt($('[data-modelo-email="o"]'))).toContain("Inativo");
  });

  it("todo modelo de fábrica tem tipo", async () => {
    const { tipoDoModelo } = await import("@/lib/email-modelo");
    expect(TEMPLATES_PADRAO.filter((t) => tipoDoModelo(t.tipo) === "Outro").map((t) => t.tipo)).toEqual([]);
  });
});

describe("o editor em texto", () => {
  it("abre sem HTML à vista, com o contador; salvar sem mexer no corpo grava o mesmo HTML", async () => {
    await abrir([modelo("c", "COBRANCA_ATRASO")]);
    await editar("c");
    expect(corpoNaTela().value).toMatch(/^Olá, \{\{cliente_nome\}\}\.\n\nA cobrança de \{\{descricao\}\}/);
    expect(txt($("[data-editor-modelo]"))).not.toMatch(/HTML|<p>|<strong>/);
    expect(txt($("[data-contador]"))).toBe(`${corpoNaTela().value.length} / 1000`);
    await digitar(assuntoNaTela(), "Pagamento em aberto");
    respostas["PUT /api/email/templates/c"] = { status: 200, corpo: modelo("c", "COBRANCA_ATRASO", { assunto: "Pagamento em aberto" }) };
    await clicar($("[data-salvar-modelo-email]"));
    expect(gravacoes()[0].corpo).toEqual({ assunto: "Pagamento em aberto", corpo: padrao("COBRANCA_ATRASO").corpo, ativo: true, remetenteEmail: null });
    expect($("[data-editor-modelo]")).toBeNull();
  });

  it("editar um parágrafo guarda a formatação e as quebras de linha", async () => {
    await abrir([modelo("c", "CONFIRMACAO_PAGAMENTO")]);
    await editar("c");
    await digitar(corpoNaTela(), `${corpoNaTela().value.replace("Confirmamos o", "Registramos o")}\n\nObrigado,\nFinanceiro`);
    respostas["PUT /api/email/templates/c"] = { status: 200, corpo: modelo("c", "CONFIRMACAO_PAGAMENTO") };
    await clicar($("[data-salvar-modelo-email]"));
    expect(gravacoes()[0].corpo.corpo).toBe(`${padrao("CONFIRMACAO_PAGAMENTO").corpo.replace("Confirmamos o", "Registramos o")}<p>Obrigado,<br>Financeiro</p>`);
  });

  it("vazio ou acima do limite não salva, e diz por quê", async () => {
    await abrir([modelo("c", "COBRANCA_ATRASO")]);
    await editar("c");
    await digitar(assuntoNaTela(), " ");
    await digitar(corpoNaTela(), "a".repeat(1001));
    await clicar($("[data-salvar-modelo-email]"));
    expect(txt($("[data-editor-modelo]"))).toContain("Informe o assunto.");
    expect(txt($("[data-editor-modelo]"))).toContain("O corpo passa de 1000 caracteres.");
    expect(gravacoes()).toEqual([]);
  });

  it("a prévia: Para, Assunto e Corpo com o exemplo; acompanha o que se escreve, e o texto não vira marcação", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO")]);
    await editar("c");
    expect(txt($("[data-previa-para]"))).toBe("Para: joao.silva@exemplo.com.br");
    expect(txt($("[data-previa-de]"))).toBe("De: aviso@clima.com.br");
    expect(txt($("[data-previa-assunto]"))).toBe("Boleto de Manutenção preventiva — vencimento 10/07/2026 — Sua Empresa");
    expect(previa()).toContain("<strong>João Silva</strong>");
    expect(previa()).toContain("Baixar boleto");
    expect($("iframe")!.getAttribute("sandbox")).not.toContain("allow-scripts");
    await digitar(corpoNaTela(), "Valor <b>novo</b>: {{valor}}");
    expect(previa()).toContain("Valor &lt;b&gt;novo&lt;/b&gt;: R$ 1.250,00");
  });

  it("avisa a variável de outro modelo e a escrita errada", async () => {
    await abrir([modelo("c", "CONFIRMACAO_PAGAMENTO")]);
    await editar("c");
    await digitar(corpoNaTela(), "{{obra}} e {{nome-cliente}}");
    expect(txt($("[data-variaveis-sem-valor]"))).toContain("{{obra}}");
    expect(txt($("[data-variaveis-mal-escritas]"))).toContain("{{nome-cliente}}");
    expect(variaveisMalEscritas("{{ valor }} {{valor}} {{}}")).toEqual(["{{}}"]);
  });

  it("Excluir pergunta antes, avisa que o modelo inativo volta a sair e tira da lista; quem só vê não tem o botão", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO", { ativo: false }), modelo("d", "COBRANCA_ATRASO")]);
    await editar("c");
    await clicar($("[data-excluir-modelo-email]"));
    expect(txt($("[data-confirmacao]"))).toContain("o e-mail volta a ser enviado, com o texto padrão");
    expect(gravacoes()).toEqual([]);
    respostas["DELETE /api/email/templates/c"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-confirmar-sim]"));
    expect(gravacoes().map((g) => `${g.metodo} ${g.url}`)).toEqual(["DELETE /api/email/templates/c"]);
    expect($$("[data-modelo-email]").map((l) => l.getAttribute("data-modelo-email"))).toEqual(["d"]);
    expect($("[data-editor-modelo]")).toBeNull();
  });

  it("quem só vê: a gaveta abre para consulta, sem inserir", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO")], SO_VE);
    await editar("c");
    expect($("[data-excluir-modelo-email]")).toBeNull();
    await clicar($("[data-ver-variaveis]"));
    expect($$("[data-variavel]").length).toBeGreaterThan(5);
    expect($$("[data-inserir-variavel]")).toEqual([]);
  });
});

describe("as variáveis disponíveis", () => {
  it("só as do modelo, cada uma com o exemplo e a origem, sem código", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO")]);
    await editar("c");
    await clicar($("[data-ver-variaveis]"));
    const marcas = $$("[data-variavel]").map((l) => l.getAttribute("data-variavel"));
    expect(marcas).toEqual(expect.arrayContaining(["{{cliente_nome}}", "{{vencimento}}", "{{linha_digitavel}}", "{{empresa_nome}}"]));
    expect(marcas).not.toContain("{{obra}}");
    expect(txt($('[data-variavel="{{cliente_nome}}"]'))).toBe("{{cliente_nome}}João SilvaNome fantasia ou nome, no cadastro do cliente");
    for (const t of TEMPLATES_PADRAO) for (const v of variaveisDaGaveta(t.tipo)) {
      expect([t.tipo, v.marca, !!v.exemplo && !/[<>]/.test(v.exemplo) && v.exemplo !== "#", !!v.origem]).toEqual([t.tipo, v.marca, true, true]);
    }
  });

  it("sem tocar em campo nenhum, entra no fim do corpo (o foco automático no assunto não conta)", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO")]);
    await editar("c");
    await act(async () => { assuntoNaTela().focus(); assuntoNaTela().blur(); });
    await clicar($("[data-ver-variaveis]"));
    await clicar($('[data-inserir-variavel="{{cliente_nome}}"]'));
    expect(assuntoNaTela().value).toBe(padrao("BOLETO_EMITIDO").assunto);
    expect(corpoNaTela().value.endsWith("{{cliente_nome}}")).toBe(true);
  });

  it("clicar insere onde o cursor estava, no corpo ou no assunto, e a gaveta fecha", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO")]);
    await editar("c");
    await digitar(corpoNaTela(), "Vence em , sem falta");
    await act(async () => { corpoNaTela().focus(); corpoNaTela().setSelectionRange(9, 9); });
    await clicar($("[data-ver-variaveis]"));
    await clicar($('[data-inserir-variavel="{{vencimento}}"]'));
    expect(corpoNaTela().value).toBe("Vence em {{vencimento}}, sem falta");
    await esperar(60);
    expect($("[data-gaveta-variaveis]")).toBeNull();
    await digitar(assuntoNaTela(), "Boleto ");
    await act(async () => { assuntoNaTela().focus(); assuntoNaTela().setSelectionRange(7, 7); });
    await clicar($("[data-ver-variaveis]"));
    await clicar($('[data-inserir-variavel="{{valor}}"]'));
    expect(assuntoNaTela().value).toBe("Boleto {{valor}}");
  });
});

describe("Voltar ao padrão e o texto anterior", () => {
  it("põe o texto de fábrica no editor (vale ao salvar); já no padrão, o botão fica apagado", async () => {
    await abrir([modelo("c", "COBRANCA_ATRASO", { assunto: "Meu assunto", corpo: "<p>Meu texto</p>", remetenteEmail: "cobranca@clima.com.br" })]);
    await editar("c");
    await clicar($("[data-voltar-ao-padrao]"));
    expect(assuntoNaTela().value).toBe(padrao("COBRANCA_ATRASO").assunto);
    expect($<HTMLButtonElement>("[data-voltar-ao-padrao]")!.disabled).toBe(true);
    expect(gravacoes()).toEqual([]);
    respostas["PUT /api/email/templates/c"] = { status: 200, corpo: modelo("c", "COBRANCA_ATRASO", { corpoAnterior: "<p>Meu texto</p>" }) };
    await clicar($("[data-salvar-modelo-email]"));
    expect(gravacoes()[0].corpo).toEqual({ assunto: padrao("COBRANCA_ATRASO").assunto, corpo: padrao("COBRANCA_ATRASO").corpo, ativo: true, remetenteEmail: null });
    await editar("c");
    await clicar($("[data-recuperar-anterior]"));
    expect(corpoNaTela().value).toBe("Meu texto");
  });
});

describe("o remetente", () => {
  it("o da empresa é o padrão; o fixo só vale no domínio dela", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO")]);
    await editar("c");
    expect($<HTMLInputElement>("[data-remetente-padrao]")!.checked).toBe(true);
    expect(txt($("[data-remetente]"))).toContain("Hoje, aviso@clima.com.br.");
    await clicar($("[data-remetente-fixo]"));
    await clicar($("[data-salvar-modelo-email]"));
    expect(txt($("[data-remetente]"))).toContain("Informe o e-mail fixo.");
    await digitar($("[data-email-fixo]"), "ana@gmail.com");
    await clicar($("[data-salvar-modelo-email]"));
    expect(txt($("[data-remetente]"))).toContain("Use um e-mail de @clima.com.br");
    expect(gravacoes()).toEqual([]);
    await digitar($("[data-email-fixo]"), "cobranca@clima.com.br");
    expect(txt($("[data-previa-de]"))).toBe("De: cobranca@clima.com.br");
    respostas["PUT /api/email/templates/c"] = { status: 400, corpo: { erro: "Domínio recusado.", campo: "remetenteEmail" } };
    await clicar($("[data-salvar-modelo-email]"));
    expect(gravacoes()[0].corpo.remetenteEmail).toBe("cobranca@clima.com.br");
    expect(txt($("[data-remetente]"))).toContain("Domínio recusado.");
  });
});

describe("Enviar um teste para mim", () => {
  it("manda o que está na tela, sem salvar; o motivo da falha aparece", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO")]);
    await editar("c");
    await digitar(assuntoNaTela(), "Assunto novo");
    respostas["POST /api/email/templates/c/teste"] = { status: 200, corpo: { ok: true, para: "ana@clima.com.br" } };
    await clicar($("[data-enviar-teste]"));
    expect(gravacoes()).toEqual([{ url: "/api/email/templates/c/teste", metodo: "POST", corpo: { assunto: "Assunto novo", corpo: padrao("BOLETO_EMITIDO").corpo, remetenteEmail: null } }]);
    expect(txt(document.body)).toContain("Teste enviado para ana@clima.com.br.");
    respostas["POST /api/email/templates/c/teste"] = { status: 422, corpo: { erro: "E-mail não configurado ou inativo." } };
    await clicar($("[data-enviar-teste]"));
    expect(txt(document.body)).toContain("E-mail não configurado ou inativo.");
    expect($<HTMLButtonElement>("[data-enviar-teste]")!.disabled).toBe(false);
  });
});

describe("o modelo antigo em HTML", () => {
  const TABELA = '<table><tr><td>Total</td><td>{{valor}}</td></tr></table><p>Veja <a href="https://clima.com.br">o site</a></p>';

  it("com link e tabela: fica como está, avisa, e salvar o assunto não toca no corpo", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO", { corpo: TABELA })]);
    await editar("c");
    expect(corpoNaTela()).toBeNull();
    expect(txt($("[data-modelo-antigo]"))).toContain("Este modelo tem tabela e link, que o texto comum não mostra. Ele fica como está e continua saindo assim.");
    expect(previa()).toContain('<a href="https://clima.com.br">o site</a>');
    await digitar(assuntoNaTela(), "Outro");
    respostas["PUT /api/email/templates/c"] = { status: 200, corpo: modelo("c", "BOLETO_EMITIDO", { corpo: TABELA }) };
    await clicar($("[data-salvar-modelo-email]"));
    expect(gravacoes()[0].corpo).toMatchObject({ assunto: "Outro", corpo: TABELA });
  });

  it("passar para texto só com a confirmação, que diz o que sai", async () => {
    await abrir([modelo("c", "BOLETO_EMITIDO", { corpo: TABELA })]);
    await editar("c");
    await clicar($("[data-passar-para-texto]"));
    expect(txt($("[data-confirmacao]"))).toContain("Sai do modelo: tabela e link.");
    await clicar([...$("[data-confirmacao]")!.querySelectorAll("button")].find((b) => txt(b) === "Passar para texto"));
    await esperar(5);
    expect(corpoNaTela().value).toBe("Total {{valor}}\n\nVeja o site");
    expect(previa()).not.toContain("clima.com.br\"");
  });
});

describe("WhatsApp: o modelo aprovado pela Meta só pode ser visto", () => {
  const M = { id: "w1", nome: "retorno_atendimento", idioma: "pt_BR", categoria: "UTILITY", corpo: "Olá, {{1}}. A OS {{2}} foi registrada.", variaveis: 2, ativo: true, atualizadoEm: "2026-12-20T17:05:00.000Z" };
  it("Ver abre o texto, sem campo para editar; dá para inativar, e só a situação vai ao servidor", async () => {
    respostas["GET /api/configuracoes/whatsapp/modelos"] = { status: 200, corpo: { modelos: [M] } };
    const { WhatsappModelos } = await import("@/components/config/whatsapp-modelos");
    await montar(createElement(WhatsappModelos), GERENCIA);
    expect(txt($("[data-ver-modelo]"))).toBe("retorno_atendimento · pt_BROlá, {{1}}. A OS {{2}} foi registrada.Utilidade20/12/2026Ativo Ver");
    await clicar($("[data-ver-modelo]"));
    expect(txt($("[data-texto-aprovado]"))).toBe(M.corpo);
    expect(txt($("[data-previa-aprovado]"))).toBe("Olá, [variável 1]. A OS [variável 2] foi registrada.");
    expect($$("[data-modelo-aprovado] textarea, [data-modelo-aprovado] input[type=text]")).toEqual([]);
    respostas["PUT /api/configuracoes/whatsapp/modelos/w1"] = { status: 200, corpo: { ok: true, modelo: { ...M, ativo: false } } };
    await clicar($("[data-modelo-aprovado] [role=switch]") ?? $("[data-modelo-aprovado] input[type=checkbox]"));
    expect(gravacoes().map((g) => g.corpo)).toEqual([{ ativo: false }]);
    expect(txt($("[data-ver-modelo]"))).toContain("Inativo");
  });
});
