// @vitest-environment happy-dom
/**
 * Pontas soltas do escritório (05/12), PR 2 — Configurações, num DOM de verdade (happy-dom), API simulada e dados
 * fictícios:
 *  - C4: Banco Inter, Modelos de e-mail e Formulários — falha na leitura mostra o ERRO com "Tentar de novo" (não a
 *    tela "não configurada"/"nenhum cadastrado"), e o Tentar de novo lê de novo;
 *  - C5: motivo de pausa novo nasce com "O técnico escreve o motivo" em Não (o padrão do cadastro);
 *  - C6: criar modelo de checklist refaz a página (o "Checklist obrigatório no app" enxerga o modelo novo);
 *  - C7: remover o vínculo de formulário pede confirmação ("Excluir vínculo"), e a recusa da API aparece;
 *    a chave "Obrigatório…" que falha também avisa;
 *  - C8: excluir o teto pede confirmação e a falha de rede avisa; o teto pode ser editado (PATCH).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
vi.mock("@/components/ui/avisos", async (o) => ({ ...(await o<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

type Resp = { status: number; corpo: unknown } | "rede";
let raiz: Root | null = null;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, Resp> = {};

beforeEach(async () => {
  chamadas.length = 0; respostas = {}; nav.refresh.mockClear();
  const avisos = await import("@/components/ui/avisos");
  vi.mocked(avisos.toast).mockClear();
  vi.mocked(avisos.confirmar).mockReset().mockImplementation(async () => true);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    // a regra mais específica (prefixo mais longo) vence
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && String(url).startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    if (r === "rede") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa);
});
afterEach(() => { act(() => raiz?.unmount()); raiz = null; caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  raiz = createRoot(caixa);
  await act(async () => { raiz!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (re: RegExp) => [...document.querySelectorAll("button")].find((b) => re.test(texto(b))) ?? null;
async function digitar(el: Element | null, v: string) {
  expect(el, "campo").toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const avisos = async () => vi.mocked((await import("@/components/ui/avisos")));

/* ───────── C4 ───────── */

describe("C4 — erro de leitura separado do vazio", () => {
  it("Integrações bancárias: GET 500 mostra o erro e nenhum cartão; Tentar de novo lê e mostra os bancos", async () => {
    respostas["GET /api/integracoes/bancos"] = { status: 500, corpo: { erro: "Falha ao ler a integração." } };
    const { IntegracoesBancarias } = await import("@/components/config/integracoes-bancarias");
    await montar(createElement(IntegracoesBancarias));
    expect(texto($("[data-erro-lista]"))).toContain("Falha ao ler a integração.");
    expect($("[data-integracoes-bancarias]")).toBeNull();
    respostas["GET /api/integracoes/bancos"] = { status: 200, corpo: { bancos: [{ id: "INTER", nome: "Banco Inter", compe: "077", disponivel: true, situacao: { codigo: "CONECTADO", texto: "Conectado", tom: "ok", motivo: null, alerta: null }, ambiente: "PRODUCAO", conta: null, ultimoAviso: null, webhookRegistradoEm: null }] } };
    await clicar($("[data-tentar-de-novo]"));
    expect($("[data-erro-lista]")).toBeNull();
    expect($("[data-configurar=INTER]")).toBeTruthy();
    expect(chamadas.filter((c) => c.metodo === "GET" && c.url === "/api/integracoes/bancos")).toHaveLength(2);
  });

  it("Integrações bancárias: sem conexão também é erro (não 'não configurado')", async () => {
    respostas["GET /api/integracoes/bancos"] = "rede";
    const { IntegracoesBancarias } = await import("@/components/config/integracoes-bancarias");
    await montar(createElement(IntegracoesBancarias));
    expect(texto($("[data-erro-lista]"))).toContain("Sem conexão");
    expect($("[data-integracoes-bancarias]")).toBeNull();
  });

  it("Modelos de e-mail: GET 403 mostra o erro, não 'Nenhum modelo próprio'; lista vazia de verdade mostra o vazio", async () => {
    respostas["GET /api/email/templates"] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    const { EmailTemplatesClient } = await import("@/components/config/email-templates-client");
    await montar(createElement(EmailTemplatesClient));
    expect(texto($("[data-erro-lista]"))).toContain("Sem permissão para ver os modelos de e-mail.O administrador da empresa libera o acesso em Configurações.");
    expect($("[data-sem-modelos]")).toBeNull();
    expect($("[data-tentar-de-novo]")).toBeNull(); // repetir não muda a permissão
    act(() => raiz!.unmount());
    respostas["GET /api/email/templates"] = { status: 200, corpo: [] };
    await montar(createElement(EmailTemplatesClient));
    expect($("[data-erro-lista]")).toBeNull();
    expect($("[data-sem-modelos]")).toBeTruthy();
  });

  it("Formulários: falha na lista mostra o erro, não 'Nenhum formulário cadastrado'; Tentar de novo traz a lista", async () => {
    respostas["GET /api/formularios"] = { status: 500, corpo: { erro: "Erro interno ao listar." } };
    respostas["GET /api/tipos-os"] = { status: 200, corpo: [] };
    const { TelaFormularios } = await import("@/components/config/telas/formularios");
    await montar(createElement(TelaFormularios));
    expect(texto($("[data-erro-lista]"))).toContain("Erro interno ao listar.");
    expect(texto(document.body)).not.toContain("Nenhum formulário cadastrado");
    respostas["GET /api/formularios"] = { status: 200, corpo: [{ id: "f1", nome: "Checklist fictício", tipoOsId: null, campos: [{ label: "Pressão", tipo: "TEXTO", obrigatorio: true, ordem: 1 }] }] };
    respostas["GET /api/formularios?inativos=1"] = { status: 200, corpo: [] };
    await clicar($("[data-tentar-de-novo]"));
    expect($("[data-erro-lista]")).toBeNull();
    expect($("[data-formulario='f1']")).toBeTruthy();
  });
});

/* ───────── C5 ───────── */

describe("C5 — motivo de pausa novo com o padrão do cadastro", () => {
  it("“O técnico escreve o motivo” nasce desmarcado e o POST manda false", async () => {
    respostas["GET /api/cadastros/motivos-pausa"] = { status: 200, corpo: { itens: [], total: 0, pagina: 1, porPagina: 25, contagens: { ativos: 0, inativos: 0, todos: 0 } } };
    respostas["POST /api/cadastros/motivos-pausa"] = { status: 201, corpo: { id: "mp1", nome: "Cliente ausente", ativo: true } };
    const { CadastroPadrao } = await import("@/components/cadastros/cadastro-padrao");
    await montar(createElement(CadastroPadrao, { entidade: "motivos-pausa" }));
    await clicar($("[data-acao='novo-cadastro']"));
    const caixaTexto = $<HTMLInputElement>("[data-campo-booleano='pedeTexto']");
    expect(caixaTexto?.checked).toBe(false);
    await digitar($("[data-campo-nome='nome'] input"), "Cliente ausente");
    await clicar(botao(/^Salvar$/));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/cadastros/motivos-pausa");
    expect(post?.corpo.pedeTexto).toBe("false");
  });

  it("24/12: 'Retirado para a oficina' é só sugestão na empresa que já tem a lista; um toque acrescenta antes do 'Outro'", async () => {
    const lista = (nomes: string[]) => ({ status: 200, corpo: { itens: nomes.map((nome, i) => ({ id: `m${i}`, nome, tipo: "IMPEDIMENTO", pedeTexto: nome === "Outro", ordem: i + 1, ativo: true })), total: nomes.length, pagina: 1, porPagina: 25, contagens: { ativos: nomes.length, inativos: 0, todos: nomes.length } } });
    respostas["GET /api/cadastros/motivos-pausa"] = lista(["Chuva", "Falta de peça", "Outro"]);
    respostas["POST /api/cadastros/motivos-pausa"] = { status: 201, corpo: { id: "mo", nome: "Retirado para a oficina", ativo: true } };
    const { TelaMotivosPausa } = await import("@/components/config/telas/motivos-pausa");
    await montar(createElement(TelaMotivosPausa));
    expect(texto($("[data-sugestao-oficina]"))).toContain("Retirado para a oficina");
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false); // abrir a tela não grava nada
    expect(chamadas.some((c) => c.url === "/api/cadastros/motivos-pausa?ativo=todos&por=100")).toBe(true); // vê também os inativos
    await clicar($("[data-adicionar-oficina]"));
    const posts = chamadas.filter((c) => c.metodo === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].corpo).toEqual({ nome: "Retirado para a oficina", tipo: "IMPEDIMENTO", pedeTexto: "false", ordem: "2" });
    expect($("[data-sugestao-oficina]")).toBeNull();
  });

  it("24/12: com um motivo de oficina da empresa, a sugestão não aparece", async () => {
    respostas["GET /api/cadastros/motivos-pausa"] = { status: 200, corpo: { itens: [{ id: "m1", nome: "Levado à oficina", tipo: "IMPEDIMENTO", pedeTexto: false, ordem: 1, ativo: false }], total: 1, pagina: 1, porPagina: 25, contagens: { ativos: 0, inativos: 1, todos: 1 } } };
    const { TelaMotivosPausa } = await import("@/components/config/telas/motivos-pausa");
    await montar(createElement(TelaMotivosPausa));
    expect($("[data-sugestao-oficina]")).toBeNull();
  });

  it("produto novo continua nascendo com “Controla estoque” marcado (padrão Sim do schema)", async () => {
    respostas["GET /api/cadastros/produtos"] = { status: 200, corpo: { itens: [], total: 0, pagina: 1, porPagina: 25, contagens: { ativos: 0, inativos: 0, todos: 0 } } };
    const { CadastroPadrao } = await import("@/components/cadastros/cadastro-padrao");
    await montar(createElement(CadastroPadrao, { entidade: "produtos" }));
    await clicar($("[data-acao='novo-cadastro']"));
    expect($<HTMLInputElement>("[data-campo-booleano='controlaEstoque']")?.checked).toBe(true);
  });
});

/* ───────── C6 ───────── */

describe("C6 — Checklists de veículo", () => {
  it("criar um modelo refaz a página (router.refresh) para o 'Checklist obrigatório no app' ver o novo", async () => {
    respostas["GET /api/checklist-templates"] = { status: 200, corpo: [] };
    respostas["POST /api/checklist-templates"] = { status: 201, corpo: { id: "ck1", nome: "Diário fictício", frequencia: "DIARIO", ativo: true, itens: [] } };
    const { ChecklistTemplatesClient } = await import("@/components/config/checklist-templates-client");
    await montar(createElement(ChecklistTemplatesClient));
    await clicar($("[data-novo-modelo]"));
    await digitar($("[data-nome-modelo]"), "Diário fictício");
    await digitar($("[aria-label='Categoria do item 1']"), "Motor");
    await digitar($("[aria-label='Descrição do item 1']"), "Nível do óleo");
    expect(nav.refresh).not.toHaveBeenCalled();
    await clicar($("[data-salvar-modelo]"));
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/checklist-templates")).toBe(true);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("se o servidor recusa, não refaz a página (nada mudou)", async () => {
    respostas["GET /api/checklist-templates"] = { status: 200, corpo: [] };
    respostas["POST /api/checklist-templates"] = { status: 400, corpo: { erro: "Nome repetido." } };
    const { ChecklistTemplatesClient } = await import("@/components/config/checklist-templates-client");
    await montar(createElement(ChecklistTemplatesClient));
    await clicar($("[data-novo-modelo]"));
    await digitar($("[data-nome-modelo]"), "Diário fictício");
    await digitar($("[aria-label='Categoria do item 1']"), "Motor");
    await digitar($("[aria-label='Descrição do item 1']"), "Nível do óleo");
    await clicar($("[data-salvar-modelo]"));
    expect(texto($("[data-form-modelo] [data-resumo-erros]"))).toBe("Nome repetido.");
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

/* ───────── C7 ───────── */

const VINCULO = {
  id: "v1", formularioTemplateId: "f1", tipoOsId: "to1", obrigatorioConcluir: false, obrigatorioImpedimento: false,
  formulario: { id: "f1", nome: "Checklist preventiva fictício", qtdPerguntas: 3 }, tipoOs: { id: "to1", nome: "Preventiva", cor: "#123456" },
};
async function abrirVinculos() {
  respostas["GET /api/formularios"] = { status: 200, corpo: [{ id: "f1", nome: "Checklist preventiva fictício", ativo: true, campos: [] }] };
  respostas["GET /api/tipos-os"] = { status: 200, corpo: [{ id: "to1", nome: "Preventiva", cor: "#123456", ativo: true }] };
  respostas["GET /api/tipos-equipamento/te1/formularios"] = { status: 200, corpo: [VINCULO] };
  const { EditorTipoEquipamento } = await import("@/components/cadastros/editores/editor-tipo-equipamento");
  await montar(createElement(EditorTipoEquipamento, { item: { id: "te1", nome: "Split fictício", ativo: true }, aberto: true, onFechar: () => {}, onSalvo: () => {} }));
  await clicar(botao(/^Formulários$/));
}

describe("C7 — Tipos de equipamento › aba Formulários", () => {
  it("o X diz “Excluir vínculo” (glossário: Excluir, nunca Remover); pede confirmação; cancelar não chama a API", async () => {
    await abrirVinculos();
    const x = $("[data-remover-vinculo]");
    expect(x?.getAttribute("title")).toBe("Excluir vínculo");
    (await avisos()).confirmar.mockImplementation(async () => false);
    await clicar(x);
    const conf = (await avisos()).confirmar.mock.calls[0][0] as any;
    expect(conf.titulo).toBe("Excluir vínculo?");
    expect(conf.perigo).toBe(true);
    expect(conf.mensagem).toContain("Checklist preventiva fictício");
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    expect(texto(document.body)).toContain("Checklist preventiva fictício");
  });

  it("confirmado e a API recusa: a mensagem aparece e o vínculo continua na lista", async () => {
    await abrirVinculos();
    respostas["DELETE /api/tipos-equipamento/te1/formularios/v1"] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await clicar($("[data-remover-vinculo]"));
    expect(chamadas.some((c) => c.metodo === "DELETE" && c.url === "/api/tipos-equipamento/te1/formularios/v1")).toBe(true);
    expect(texto($("[data-erro-vinculos]"))).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect($("[data-remover-vinculo]")).toBeTruthy();
  });

  it("confirmado e a API aceita: o vínculo sai e avisa", async () => {
    await abrirVinculos();
    respostas["DELETE /api/tipos-equipamento/te1/formularios/v1"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-remover-vinculo]"));
    expect($("[data-remover-vinculo]")).toBeNull();
    expect((await avisos()).toast).toHaveBeenCalledWith("Vínculo excluído.");
  });

  it("a chave “Obrigatório para concluir” que falha volta e mostra o erro (antes revertia calada)", async () => {
    await abrirVinculos();
    respostas["PUT /api/tipos-equipamento/te1/formularios/v1"] = "rede";
    const chave = $("button[title='Obrigatório para concluir a visita']");
    await clicar(chave);
    expect(texto($("[data-erro-vinculos]"))).toContain("Sem conexão");
    expect(chave!.className).not.toContain("bg-success-50");
  });
});

/* ───────── C8 ───────── */

const DADOS_COMISSOES = {
  regras: [],
  config: { quando: "RECEBIMENTO", liquidaImpostos: false, vencimento: { tipo: "DIA_UTIL", dia: 5 }, executorQuando: "CONCLUSAO_OS", retornoDias: 30, tiposRetorno: [], renovacaoGera: false },
  opcoes: { pessoas: [{ id: "uC", nome: "Carlos Fictício" }], cargos: [{ id: "cgAj", nome: "Ajudante" }], servicos: [], categorias: [], tiposOs: [] },
  tetos: [{ id: "t1", quemTipo: "CARGO", usuarioId: null, cargoId: "cgAj", valor: 900, ativo: true, nome: "Ajudante" }],
};
async function abrirTetos() {
  respostas["GET /api/comissoes"] = { status: 200, corpo: DADOS_COMISSOES };
  const { ComissoesClient } = await import("@/components/config/comissoes-client");
  await montar(createElement(ComissoesClient, { inicial: DADOS_COMISSOES as any }));
  await clicar($("[data-alterar-config]"));
}

describe("C8 — Comissões › Teto mensal", () => {
  it("excluir pede confirmação; cancelar não chama a API", async () => {
    await abrirTetos();
    (await avisos()).confirmar.mockImplementation(async () => false);
    await clicar($("[data-teto='t1'] [data-excluir-teto]"));
    const conf = (await avisos()).confirmar.mock.calls[0][0] as any;
    expect(conf.titulo).toBe("Excluir o teto?");
    expect(conf.perigo).toBe(true);
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
  });

  it("excluir sem conexão avisa o erro (antes ficava sem retorno)", async () => {
    await abrirTetos();
    respostas["DELETE /api/comissoes/tetos/t1"] = "rede";
    await clicar($("[data-teto='t1'] [data-excluir-teto]"));
    expect((await avisos()).toast).toHaveBeenCalledWith("Sem conexão: o teto não foi excluído. Tente de novo.", "erro");
  });

  it("excluir com recusa do servidor mostra o motivo", async () => {
    await abrirTetos();
    respostas["DELETE /api/comissoes/tetos/t1"] = { status: 404, corpo: { erro: "Teto não encontrado. Atualize a página." } };
    await clicar($("[data-teto='t1'] [data-excluir-teto]"));
    expect((await avisos()).toast).toHaveBeenCalledWith("Teto não encontrado. Atualize a página.", "erro");
  });

  it("editar o teto abre o formulário com os valores e grava pelo PATCH (mantém a situação)", async () => {
    await abrirTetos();
    respostas["PATCH /api/comissoes/tetos/t1"] = { status: 200, corpo: { id: "t1" } };
    await clicar($("[data-teto='t1'] [data-editar-teto]"));
    expect($<HTMLSelectElement>("[data-teto-quem]")!.value).toBe("CARGO");
    expect($<HTMLSelectElement>("[data-teto-cargo]")!.value).toBe("cgAj");
    expect($<HTMLInputElement>("[data-teto-valor]")!.value).toBe("900");
    expect(texto($("[data-salvar-teto]"))).toBe("Salvar teto");
    await digitar($("[data-teto-valor]"), "1200,50");
    await clicar($("[data-salvar-teto]"));
    const patch = chamadas.find((c) => c.metodo === "PATCH");
    expect(patch?.url).toBe("/api/comissoes/tetos/t1");
    expect(patch?.corpo).toEqual({ quemTipo: "CARGO", usuarioId: null, cargoId: "cgAj", valor: 1200.5, ativo: true });
    expect((await avisos()).toast).toHaveBeenCalledWith("Teto atualizado.");
    expect($("[data-form-teto]")).toBeNull();
  });

  it("criar continua pelo POST, sem id", async () => {
    await abrirTetos();
    respostas["POST /api/comissoes/tetos"] = { status: 201, corpo: { id: "t2" } };
    await clicar($("[data-novo-teto]"));
    expect(texto($("[data-salvar-teto]"))).toBe("Criar teto");
  });
});
