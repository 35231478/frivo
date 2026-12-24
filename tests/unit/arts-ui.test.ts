// @vitest-environment happy-dom
/**
 * Anotações 01/12 (D): as telas da ART.
 *  - a tela de ARTs: a lista com a situação; tocar abre a gaveta (itens, onde é usada, histórico); `?art=` abre direto
 *    (o toque da Pendência); a configuração da renovação grava os dias e o e-mail do escritório;
 *  - o campo "ART" do contrato/PMOC/orçamento: escolhe do cadastro do cliente (um jeito só); sem cliente fica travado;
 *    o número digitado antes aparece como "digitado, sem cadastro"; escolher devolve o id e o número;
 *  - o link do RT (sem login): manda o formulário (multipart) e mostra o erro no campo ou o "recebida";
 *  - o menu tem ARTs (Clientes › Visualizar).
 * Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/arts", useSearchParams: () => new URLSearchParams(nav.busca),
}));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

const ITEM = { id: "i1", contratoId: "k1", contratoNumero: "CT-1", unidadeId: null, unidadeNome: null, contratante: null, inicio: null, termino: null, arquivoNome: null, encerrado: false, substituidoPorArtId: null, situacao: "VENCENDO", dias: 12 };
const ART = {
  id: "a1", clienteId: "c1", clienteNome: "Condomínio Aurora (fictício)", clientes: [{ id: "c1", nome: "Condomínio Aurora (fictício)" }], clientesResumo: "Condomínio Aurora (fictício)", numero: "SP-100", tipo: "INDIVIDUAL", responsavelTecnicoId: "t1", rtNome: "Eng. Fictício",
  registroRt: "CREA-SP 1", inicio: "2026-04-01", termino: "2027-03-22", valor: 1500, observacao: null, arquivoNome: "art.pdf", encerrada: false, substituidaPor: null,
  situacao: "VENCENDO", dias: 12, itens: [ITEM],
};
const ART2 = { ...ART, id: "a2", numero: "SP-200", situacao: "VIGENTE", dias: 200, rtNome: null, itens: [] };
const DETALHE = {
  ...ART, envios: [{ id: "v1", etapa: "AVISO", canal: "EMAIL", para: "rt@exemplo.com", cc: "escritorio@exemplo.com", ok: true, erro: null, itemId: null, criadoEm: "2027-03-01T12:00:00Z" }],
  pmocs: [{ id: "p1", nome: "Plano Torre A" }], orcamentos: [], anteriores: [], opcoes: { contratos: [{ id: "k1", numero: "CT-1" }], unidades: [] },
};
const OPCOES = [
  { id: "a1", numero: "SP-100", tipo: "INDIVIDUAL", termino: "2027-03-22", situacao: "VENCENDO", dias: 12, encerrada: false },
  { id: "a3", numero: "SP-300", tipo: "MULTIPLA", termino: null, situacao: "SEM_TERMINO", dias: null, encerrada: false },
];

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let resposta: (url: string, metodo: string) => { status?: number; corpo: unknown } | null = () => null;
beforeEach(() => {
  chamadas.length = 0; nav.busca = ""; nav.replace.mockReset();
  resposta = () => null;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    const b = init?.body;
    chamadas.push({ url, metodo, corpo: b instanceof FormData ? b : b ? JSON.parse(String(b)) : null });
    const r = resposta(url, metodo)
      ?? (url.startsWith("/api/arts?escolher=1") ? { corpo: OPCOES }
        : url.startsWith("/api/arts?") ? { corpo: [ART, ART2] }
          : url === "/api/arts/a1" ? { corpo: DETALHE }
            : url === "/api/arts/config" && metodo === "GET" ? { corpo: { renovacaoAuto: false, avisoDias: 30, lembreteDias: 7, emailEscritorio: null } }
              : { corpo: { ok: true } });
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, valor: string) {
  expect(el, "campo").toBeTruthy();
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar();
}

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: [createElement("div", { key: "tela" }, el), createElement(Avisos, { key: "avisos" })] })); });
  await esperar();
}

async function abrirTela(op: { podeEditar?: boolean } = {}) {
  const { ArtsTela } = await import("@/components/arts/arts-tela");
  await montar(createElement(ArtsTela, {
    clientes: [{ id: "c1", nome: "Condomínio Aurora (fictício)" }], rts: [{ id: "t1", nome: "Eng. Fictício", crea: "CREA-SP 1" }],
    podeCriar: true, podeEditar: op.podeEditar ?? true, podeExcluir: true,
  }));
}

describe("tela de ARTs", () => {
  it("lista com a situação (vencendo mostra os dias) e tocar abre a gaveta com itens, uso e histórico", async () => {
    await abrirTela();
    expect($$("[data-art]").map((b) => b.getAttribute("data-art"))).toEqual(["SP-100", "SP-200"]);
    expect(txt($('[data-art="SP-100"] [data-situacao]'))).toBe("vence em 12 dias");
    expect($('[data-art="SP-200"] [data-situacao]')?.getAttribute("data-situacao")).toBe("VIGENTE");

    await clicar($('[data-art="SP-100"]'));
    expect(nav.replace).toHaveBeenCalledWith("/arts?art=a1", { scroll: false });
    const gaveta = $("[data-gaveta-art]")!;
    expect(txt($("[data-item-art]", gaveta))).toContain("Contrato CT-1");
    expect(txt($("[data-uso-art]", gaveta))).toContain("PMOC Plano Torre A");
    expect(txt($('[data-envio-art="AVISO"]', gaveta))).toContain("rt@exemplo.com (cc escritorio@exemplo.com)");
    expect($("[data-arquivo-art]", gaveta)?.getAttribute("href")).toBe("/api/arts/a1/arquivo?inline=1");
  });

  it("?art=<id> (o toque da Pendência) abre a gaveta direto; ?cliente= filtra a lista", async () => {
    nav.busca = "art=a1&cliente=c1";
    await abrirTela();
    expect($("[data-gaveta-art]")).toBeTruthy();
    expect(chamadas.some((c) => c.url === "/api/arts/a1")).toBe(true);
    expect(chamadas.find((c) => c.url.startsWith("/api/arts?"))?.url).toBe("/api/arts?clienteId=c1");
  });

  it("a renovação: abre com a configuração e grava a chave, os dias e o e-mail do escritório", async () => {
    await abrirTela();
    // Renovação da ART fica no Mais opções
    await clicar($("[data-mais-acoes]"));
    await clicar($("[data-config-art]"));
    await digitar($("[data-campo-aviso-dias]"), "45");
    await digitar($("[data-campo-email-escritorio]"), "escritorio@exemplo.com");
    await clicar($("[data-salvar-config-art]"));
    const put = chamadas.find((c) => c.url === "/api/arts/config" && c.metodo === "PUT");
    expect(put?.corpo).toEqual({ renovacaoAuto: false, avisoDias: "45", lembreteDias: "7", emailEscritorio: "escritorio@exemplo.com",
      antes: { renovacaoAuto: false, avisoDias: 30, lembreteDias: 7, emailEscritorio: null } });
  });

  it("o alto é o cabeçalho padrão; Cliente e Encerradas vão para a URL e viram etiquetas", async () => {
    await abrirTela();
    expect(txt($("[data-cabecalho-lista] h1"))).toBe("ARTs");
    expect(txt($("[data-cabecalho-lista] [data-total-lista]"))).toBe("2");
    await clicar($("[data-abrir-filtros]"));
    await clicar($("[data-cartao-filtro='encerradas'] input[type=checkbox]"));
    expect(nav.replace).toHaveBeenLastCalledWith("/arts?encerradas=1", { scroll: false });
    act(() => root?.unmount()); caixa?.remove(); root = null; chamadas.length = 0;

    nav.busca = "cliente=c1&encerradas=1";
    await abrirTela();
    expect(chamadas.find((c) => c.url.startsWith("/api/arts?"))?.url).toBe("/api/arts?clienteId=c1&encerradas=1");
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Cliente: Condomínio Aurora (fictício)", "Com as encerradas"]);
    await clicar($("[data-tirar-etiqueta='cliente']"));
    expect(nav.replace).toHaveBeenLastCalledWith("/arts?encerradas=1", { scroll: false });
  });

  it("quem não edita não vê a configuração", async () => {
    await abrirTela({ podeEditar: false });
    expect($("[data-mais-acoes]")).toBeNull();
    expect($("[data-config-art]")).toBeNull();
    expect($("[data-nova-art]")).toBeTruthy();
  });
});

describe("campo ART (contrato, PMOC, orçamento)", () => {
  async function campo(props: Record<string, unknown>) {
    const { CampoArt } = await import("@/components/arts/campo-art");
    const onChange = vi.fn();
    await montar(createElement(CampoArt, { onChange, ...props } as any));
    return onChange;
  }

  it("sem cliente fica travado e não busca nada", async () => {
    await campo({ clienteId: null, artId: null });
    expect($<HTMLSelectElement>("[data-select-art]")!.disabled).toBe(true);
    expect(chamadas).toHaveLength(0);
  });

  it("lista as ARTs do cadastro do cliente; escolher devolve o id e o número; vazio é sem ART", async () => {
    const onChange = await campo({ clienteId: "c1", artId: null });
    expect(chamadas[0].url).toBe("/api/arts?escolher=1&clienteId=c1");
    const opcoes = $$("[data-select-art] option").map((o) => txt(o));
    expect(opcoes).toContain("SP-100 · Individual · vence em 12 dias");
    expect(opcoes).toContain("SP-300 · Múltipla · sem término");
    await digitar($("[data-select-art]"), "a3");
    expect(onChange).toHaveBeenLastCalledWith("a3", "SP-300");
    await digitar($("[data-select-art]"), "");
    expect(onChange).toHaveBeenLastCalledWith(null, null);
    expect($("a[href^='/arts?cliente=c1']")).toBeTruthy();
  });

  it("o número digitado antes do cadastro aparece como \"digitado, sem cadastro\" até escolher; com a ART escolhida, ela vem na busca", async () => {
    await campo({ clienteId: "c1", artId: null, numeroLegado: " SP-ANTIGA " });
    expect(txt($("[data-select-art] option[value='__legado__']"))).toBe("SP-ANTIGA (digitado, sem cadastro)");
    act(() => root?.unmount()); caixa?.remove(); root = null; chamadas.length = 0;
    await campo({ clienteId: "c1", artId: "a1", numeroLegado: "SP-ANTIGA" });
    expect(chamadas[0].url).toBe("/api/arts?escolher=1&clienteId=c1&incluir=a1");
    expect($("[data-select-art] option[value='__legado__']")).toBeNull();
    expect($<HTMLSelectElement>("[data-select-art]")!.value).toBe("a1");
  });

  it("\"Cadastrar ART\" abre o formulário com o cliente fixo", async () => {
    await campo({ clienteId: "c1", artId: null });
    await clicar($("[data-cadastrar-art]"));
    expect($("[data-form-art]")).toBeTruthy();
    expect($("[data-campo-cliente-art]")).toBeNull();
  });
});

describe("o link do RT (sem login)", () => {
  async function form() {
    const { RenovacaoArtPublica } = await import("@/components/arts/renovacao-publica");
    await montar(createElement(RenovacaoArtPublica, { token: "tok_123", validade: "15/04/2027" }));
  }

  it("manda o formulário (multipart) para o link e mostra o erro no campo", async () => {
    resposta = (url) => (url.startsWith("/api/publico/arts/") ? { status: 400, corpo: { erro: "Anexe o PDF da ART nova.", campos: { arquivo: "Anexe o PDF da ART nova." } } } : null);
    await form();
    expect(txt($("[data-form-renovacao]"))).toContain("O link vale até 15/04/2027 e serve uma vez.");
    await digitar($("[data-campo-numero]"), "SP-900");
    await clicar($("[data-enviar-renovacao]"));
    const post = chamadas.find((c) => c.metodo === "POST");
    expect(post?.url).toBe("/api/publico/arts/tok_123");
    expect((post?.corpo as FormData).get("numero")).toBe("SP-900");
    expect($$("[role=alert]").map((e) => txt(e))).toContain("Anexe o PDF da ART nova.");
  });

  it("recebida: agradece e diz que o escritório foi avisado", async () => {
    resposta = (url) => (url.startsWith("/api/publico/arts/") ? { status: 201, corpo: { numero: "SP-900" } } : null);
    await form();
    await clicar($("[data-enviar-renovacao]"));
    expect(txt($("[data-renovacao-recebida]"))).toBe("ART SP-900 recebida. O escritório já foi avisado.");
  });

  it("número que já vem com \u201cART\u201d não repete a palavra, e o aviso que não saiu não é dado como feito", async () => {
    resposta = (url) => (url.startsWith("/api/publico/arts/") ? { status: 201, corpo: { numero: "ART 1020270012345", avisado: false } } : null);
    await form();
    await clicar($("[data-enviar-renovacao]"));
    expect(txt($("[data-renovacao-recebida]"))).toBe("ART 1020270012345 recebida. O aviso ao escritório não saiu: informe a empresa.");
  });

  it("o mesmo erro aparece uma vez só", async () => {
    resposta = (url) => (url.startsWith("/api/publico/arts/") ? { status: 400, corpo: { erro: "Anexe o PDF da ART nova.", campos: { arquivo: "Anexe o PDF da ART nova." } } } : null);
    await form();
    await clicar($("[data-enviar-renovacao]"));
    expect($$("[role=alert]").filter((e) => txt(e) === "Anexe o PDF da ART nova.")).toHaveLength(1);
  });
});

describe("menu e rotas", () => {
  it("ARTs no menu (Clientes › Visualizar) e a rota no catálogo do módulo; o link público e o cron fora do login", () => {
    expect(fonte("components/layout/sidebar.tsx")).toMatch(/href: "\/arts", icone: Stamp, label: "ARTs", modulo: "clientes", acao: "visualizar"/);
    expect(fonte("lib/modulos/catalogo.ts")).toContain('"/arts"');
    const mw = fonte("middleware.ts");
    expect(mw).toContain('"/art/"');
    expect(mw).toContain('"/api/cron/arts"');
  });
});
