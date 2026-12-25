// @vitest-environment happy-dom
/**
 * PMOC — Etapa 3 nas telas, num DOM de verdade (o servidor é um substituto que devolve o que o teste manda;
 * as regras e o banco estão em pmoc-documento, pmoc-avisos e pmoc-etapa3-pg):
 *  - "Baixar documento" e "Enviar ao cliente" (WhatsApp, e-mail, copiar link) no cabeçalho do plano;
 *  - o aviso de vencimento com "Ciente" (só para quem edita), na antecedência da empresa;
 *  - a aba "Histórico";
 *  - a ART: até 3 MB, foto reduzida antes de enviar;
 *  - o texto técnico padrão da empresa no plano novo;
 *  - "Configurações" do PMOC na lista; o bloco PMOC do dashboard.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as avisos from "@/components/ui/avisos";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { DESCRICAO_PADRAO_PMOC } from "@/lib/pmoc";
import type { PmocDados } from "@/components/pmoc/pmoc-editor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/pmoc/p1", useSearchParams: () => new URLSearchParams() }));
// A redução de imagem usa o canvas do navegador: aqui é um dublê que o teste controla
const reducao = vi.hoisted(() => ({ fn: null as any }));
vi.mock("@/lib/imagem-cliente", () => ({ reduzirImagem: (...a: unknown[]) => reducao.fn(...a) }));

const AGORA = new Date("2026-11-12T15:00:00.000Z"); // 12:00 em Brasília
const URL_P = "/api/pmocs/p1";

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;
let toast: ReturnType<typeof vi.spyOn>;
let aba: { closed: boolean; location: { href: string }; close: ReturnType<typeof vi.fn>; opener: unknown };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
  toast = vi.spyOn(avisos, "toast").mockImplementation(() => {});
  aba = { closed: false, location: { href: "" }, close: vi.fn(() => { aba.closed = true; }), opener: {} };
  vi.spyOn(window, "open").mockImplementation(() => aba as unknown as Window);
  reducao.fn = vi.fn(async () => ({ imagem: { dataUrl: "data:image/jpeg;base64,UkVEVVpJREE=", largura: 2200, altura: 1500, bytes: 400_000 } }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null = caixa) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (rotulo: string) => $$("button").find((b) => texto(b) === rotulo || b.getAttribute("aria-label") === rotulo);
async function digitar(seletor: string, valor: string) {
  const el = $(seletor) as HTMLInputElement | HTMLTextAreaElement; expect(el, seletor).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}
/** Plano publicado que expira em 12 dias (24/11/2026) */
const plano = (extra: Partial<PmocDados> = {}): PmocDados => ({
  id: "p1", nome: "PMOC 2026 — Hospital", descricao: "Texto", clienteId: "c1", unidadeId: "u1", dataInicio: "2025-11-25", dataExpiracao: "2026-11-24",
  status: "PUBLICADO", responsavelTecnicoId: null, rtNome: "Eng. Paula", rtCrea: "SP-1", artNumero: "123", artArquivoNome: null, artArquivoTipo: null, artArquivoTamanho: null, ativo: true,
  cliente: { id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara" }, unidade: { id: "u1", nome: "Matriz", cidade: "São Paulo", estado: "SP" },
  equipamentos: [], ...extra,
});
const DESTINO = { contato: "Maria Lima", whatsapp: "(11) 97777-1234", email: "maria@hospital.com.br" };
async function abrirEditor(props: Record<string, unknown> = {}, permissoes: Permissoes = permissoesTotais()) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ PmocEditor }, { PermissoesProvider }] = await Promise.all([import("@/components/pmoc/pmoc-editor"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(PmocEditor, { inicial: plano(), abaInicial: "identificacao", destino: DESTINO, ...props }), createElement(Avisos)) }));
}
const SO_VER = montarPermissoes({ pmoc: ["visualizar"] });
/** PMOC B-1: o menu "Mais" do cabeçalho (abre em portal, no <body>) e um item dele */
async function itemDoMais(id: string) {
  await clicar($("[data-menu-mais]"));
  return document.querySelector(`[data-item='${id}']`) as HTMLElement | null;
}
const envios = () => pedidos.filter((p) => p.url === `${URL_P}/enviar`);

describe("PMOC › cabeçalho do plano: baixar e enviar", () => {
  it("'Baixar documento' é um link para o PDF gerado no servidor — também para quem só visualiza; no plano novo não existe", async () => {
    // PMOC B-1: "Baixar documento" fica no menu "Mais"; "Enviar ao cliente" é a ação principal do plano publicado
    await abrirEditor();
    const link = (await itemDoMais("baixar")) as HTMLAnchorElement;
    expect([texto(link), link.getAttribute("href")]).toEqual(["Baixar documento", "/api/pmocs/p1/documento"]);
    await abrirEditor({}, SO_VER);
    expect(await itemDoMais("baixar")).toBeTruthy();
    expect($("[data-item='enviar']")).toBeNull(); // enviar pede "editar"
    expect($("[data-enviar-cliente]")).toBeNull();
    expect(botao("Salvar")).toBeUndefined();
    await abrirEditor({ inicial: undefined });
    expect($("[data-menu-mais]")).toBeNull();
    expect($("[data-enviar-cliente]")).toBeNull();
  });

  it("quem só visualiza: 'Ver documento' mostra o plano ou o relatório do mês para ver e baixar, sem canal de envio", async () => {
    await abrirEditor({}, SO_VER);
    await clicar($("[data-ver-documentos]"));
    const links = () => [$("[data-ver-pdf]")!.getAttribute("href"), $("[data-baixar-pdf]")!.getAttribute("href")];
    expect(texto($("[role=dialog] h3"))).toBe("Documento do plano");
    expect(links()).toEqual(["/api/pmocs/p1/documento?inline=1", "/api/pmocs/p1/documento"]);
    const mes = $("[data-o-que-enviar]") as HTMLSelectElement;
    await act(async () => { mes.value = "2026-10"; mes.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(links()).toEqual(["/api/pmocs/p1/relatorio-mensal?mes=2026-10&inline=1", "/api/pmocs/p1/relatorio-mensal?mes=2026-10"]);
    expect($$("[data-canal]")).toHaveLength(0);
    expect(envios()).toHaveLength(0);
  });

  it("'Enviar ao cliente' mostra para quem vai e os três caminhos; nada é enviado só por abrir", async () => {
    await abrirEditor();
    await clicar($("[data-enviar-cliente]"));
    expect(texto($("[role=dialog] h3"))).toBe("Enviar ao cliente");
    expect(texto($("[data-destino-envio]"))).toBe("WhatsApp(11) 97777-1234 · Maria LimaE-mailmaria@hospital.com.br");
    expect($$("[data-modal-enviar] [data-canal]").map((b) => [b.getAttribute("data-canal"), texto(b)])).toEqual([["WHATSAPP", "Enviar por WhatsApp"], ["EMAIL", "Enviar por e-mail"], ["LINK", "Copiar link"]]);
    expect(envios()).toEqual([]);
    // cliente sem WhatsApp nem e-mail: a tela diz o que acontece em cada caso
    await abrirEditor({ destino: { contato: null, whatsapp: null, email: null } });
    await clicar($("[data-enviar-cliente]"));
    expect(texto($("[data-destino-envio]"))).toBe("WhatsAppSem número no cadastro: o contato é escolhido na conversa.E-mailSem e-mail no cadastro do cliente.");
  });

  it("plano em rascunho ou inativo: o diálogo diz por que não dá para enviar e não oferece os botões", async () => {
    // Rascunho: a ação principal é "Publicar"; "Enviar ao cliente" fica no menu "Mais"
    await abrirEditor({ inicial: plano({ status: "RASCUNHO" }) });
    expect($("[data-enviar-cliente]")).toBeNull();
    await clicar(await itemDoMais("enviar"));
    expect(texto($("[data-envio-bloqueado]"))).toBe("Publique o plano antes de enviar ao cliente.");
    expect($$("[data-canal]")).toEqual([]);
    await abrirEditor({ inicial: plano({ ativo: false }) });
    await clicar(await itemDoMais("enviar"));
    expect(texto($("[data-envio-bloqueado]"))).toBe("PMOC inativo: reative antes de enviar ao cliente.");
    expect(envios()).toEqual([]);
  });

  it("WhatsApp: a aba abre JÁ no clique (senão o navegador bloqueia), o servidor registra o envio e a aba vai para o wa.me", async () => {
    respostas[`POST ${URL_P}/enviar`] = { status: 200, corpo: { canal: "WHATSAPP", publicUrl: "https://app/relatorio/pmoc/tok", whatsappUrl: "https://wa.me/5511977771234?text=oi", para: "(11) 97777-1234" } };
    await abrirEditor();
    await clicar($("[data-enviar-cliente]"));
    await clicar($("[data-canal='WHATSAPP']"));
    expect(window.open).toHaveBeenCalledWith("", "_blank");
    expect(envios()).toEqual([{ url: `${URL_P}/enviar`, metodo: "POST", corpo: { canal: "WHATSAPP" } }]);
    expect(aba.location.href).toBe("https://wa.me/5511977771234?text=oi");
    expect(aba.opener).toBeNull(); // a aba do WhatsApp não enxerga o sistema
    expect(toast).toHaveBeenCalledWith("Conversa aberta com (11) 97777-1234.", "sucesso");
    expect($("[data-modal-enviar]")).toBeNull();
  });

  it("o servidor recusou (plano voltou para rascunho noutra aba): a aba aberta é fechada e o motivo aparece no diálogo", async () => {
    respostas[`POST ${URL_P}/enviar`] = { status: 409, corpo: { erro: "Publique o plano antes de enviar ao cliente." } };
    await abrirEditor();
    await clicar($("[data-enviar-cliente]"));
    await clicar($("[data-canal='WHATSAPP']"));
    expect(aba.close).toHaveBeenCalledTimes(1);
    expect(aba.location.href).toBe("");
    expect(texto($("[data-erro-envio]"))).toBe("Publique o plano antes de enviar ao cliente.");
    expect(toast).not.toHaveBeenCalled();
    expect($("[data-modal-enviar]")).toBeTruthy(); // continua aberto
  });

  it("e-mail: enviado pelo e-mail da empresa → avisa para quem foi; erro do envio → fica no diálogo", async () => {
    respostas[`POST ${URL_P}/enviar`] = { status: 200, corpo: { canal: "EMAIL", emailEnviado: true, para: "maria@hospital.com.br", publicUrl: "https://app/x" } };
    await abrirEditor();
    await clicar($("[data-enviar-cliente]"));
    await clicar($("[data-canal='EMAIL']"));
    expect(envios().at(-1)!.corpo).toEqual({ canal: "EMAIL" });
    expect(toast).toHaveBeenCalledWith("E-mail enviado para maria@hospital.com.br.");
    expect($("[data-modal-enviar]")).toBeNull();

    respostas[`POST ${URL_P}/enviar`] = { status: 200, corpo: { canal: "EMAIL", emailEnviado: false, erroEmail: "Domínio não verificado.", mailtoUrl: "mailto:x" } };
    await clicar($("[data-enviar-cliente]"));
    await clicar($("[data-canal='EMAIL']"));
    expect(texto($("[data-erro-envio]"))).toBe("Domínio não verificado.");
    respostas[`POST ${URL_P}/enviar`] = { status: 422, corpo: { erro: "O cliente não tem e-mail no cadastro. Cadastre o e-mail do contato principal ou envie por WhatsApp." } };
    await clicar($("[data-canal='EMAIL']"));
    expect(texto($("[data-erro-envio]"))).toContain("O cliente não tem e-mail no cadastro.");
  });

  it("copiar link: copia o link público e avisa; se o navegador não deixar copiar, mostra o link para copiar à mão", async () => {
    const copiar = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: copiar } });
    respostas[`POST ${URL_P}/enviar`] = { status: 200, corpo: { canal: "LINK", publicUrl: "https://app/relatorio/pmoc/tok" } };
    await abrirEditor();
    await clicar($("[data-enviar-cliente]"));
    await clicar($("[data-canal='LINK']"));
    expect(copiar).toHaveBeenCalledWith("https://app/relatorio/pmoc/tok");
    expect(toast).toHaveBeenCalledWith("Link copiado.");
    copiar.mockRejectedValueOnce(new Error("sem permissão"));
    await clicar($("[data-enviar-cliente]"));
    await clicar($("[data-canal='LINK']"));
    expect(texto($("[data-erro-envio]"))).toBe("Copie o link: https://app/relatorio/pmoc/tok");
  });
});

describe("PMOC › aviso de vencimento no plano", () => {
  const faixa = () => $("[data-aviso-vencimento]");

  it("a faixa tem o Renovar, que abre o diálogo; já renovado, diz qual é o plano da próxima vigência", async () => {
    respostas[`GET ${URL_P}/renovacao`] = { status: 404, corpo: { erro: "PMOC não encontrado." } };
    await abrirEditor();
    await clicar($("[data-renovar-faixa]"));
    expect($("[data-modal-renovar]")).toBeTruthy();
    await abrirEditor({ renovacao: { id: "p2", nome: "PMOC 2027 — Hospital" } });
    expect($("[data-renovar-faixa]")).toBeNull();
    expect(texto(faixa())).toBe("Expira em 12 dias (24/11/2026). Próxima vigência: PMOC 2027 — Hospital. Ciente");
    expect($("[data-renovado-para]")!.getAttribute("href")).toBe("/pmoc/p2");
    await abrirEditor({}, SO_VER);
    expect($("[data-renovar-faixa]")).toBeNull();
  });

  it("a ART vencida ou perto de vencer do plano em vigor aparece na ficha; no rascunho e sem ART do cadastro, não", async () => {
    const avisoArt = { artId: "a1", numero: "ART 102030", situacao: "VENCIDA" as const, dias: -84, termino: "2026-08-20" };
    await abrirEditor({ inicial: plano({ artId: "a1" }), avisoArt });
    expect(texto($("[data-aviso-art]"))).toBe("ART 102030 venceu há 84 dias (20/08/2026). O documento e o relatório mensal saem com este número.Abrir a ART");
    expect($("[data-abrir-art-faixa]")!.getAttribute("href")).toBe("/arts?art=a1");
    await abrirEditor({ inicial: plano({ artId: "a1", status: "RASCUNHO" }), avisoArt });
    expect($("[data-aviso-art]")).toBeNull();
    await abrirEditor({ inicial: plano({ artId: "a2" }), avisoArt }); // trocou a ART do plano: o aviso era da outra
    expect($("[data-aviso-art]")).toBeNull();
  });

  it("o cabeçalho diz os locais que o plano cobre", async () => {
    const eq = (id: string, unidadeId: string, nome: string, ativo = true) => ({ id: `v${id}`, equipamento: { id, nome: id, marca: "LG", modelo: "S4", patrimonio: null, tipo: "AR_CONDICIONADO_SPLIT", capacidade: null, setor: null, localizacao: null, ativo, unidadeId, unidade: { nome, clienteId: "c1" } } });
    const cab = () => texto($("[data-locais-plano]"));
    await abrirEditor();
    expect(cab()).toBe("Hospital Santa Clara · Matriz");
    await abrirEditor({ inicial: plano({ equipamentos: [eq("q1", "u1", "Matriz"), eq("q2", "u3", "Sul"), eq("q3", "u2", "Norte"), eq("q4", "u4", "Fechada", false)] }) });
    expect(cab()).toBe("Hospital Santa Clara · Matriz, Norte e Sul");
    await abrirEditor({ inicial: plano({ equipamentos: ["2", "3", "4", "5"].map((n) => eq(`q${n}`, `u${n}`, `Loja ${n}`)) }) });
    expect(cab()).toBe("Hospital Santa Clara · Matriz e mais 4 locais");
  });

  it("plano perto de expirar: a faixa diz quando e como renovar; 'Ciente' registra e a faixa some", async () => {
    respostas[`POST ${URL_P}/aviso`] = { status: 200, corpo: { ok: true, tipo: "VENCENDO" } };
    await abrirEditor();
    expect(faixa()!.getAttribute("data-aviso-vencimento")).toBe("VENCENDO");
    expect(texto(faixa())).toBe("Expira em 12 dias (24/11/2026). Use “Renovar” para criar o plano da próxima vigência, já com o cronograma. Renovar Ciente");
    expect(faixa()!.className).toContain("bg-atencao-claro");
    await clicar($("[data-ciente]"));
    expect(pedidos.filter((p) => p.url === `${URL_P}/aviso`)).toEqual([{ url: `${URL_P}/aviso`, metodo: "POST", corpo: undefined }]);
    expect(faixa()).toBeNull();
    expect(navegacao.refresh).toHaveBeenCalled(); // o sino relê
  });

  it("expirado: faixa em tom de atraso; quem só visualiza vê a faixa, sem o botão 'Ciente'", async () => {
    await abrirEditor({ inicial: plano({ dataExpiracao: "2026-11-09" }) });
    expect(faixa()!.getAttribute("data-aviso-vencimento")).toBe("EXPIRADO");
    expect(texto(faixa())).toContain("Expirou há 3 dias (09/11/2026).");
    expect(faixa()!.className).toContain("bg-atrasado-claro");
    await abrirEditor({}, SO_VER);
    expect(faixa()).toBeTruthy();
    expect($("[data-ciente]")).toBeNull();
    expect(pedidos.filter((p) => p.url.endsWith("/aviso"))).toEqual([]);
  });

  it("sem faixa: quem já deu ciência, plano longe de expirar, rascunho e inativo; a ciência do 'vencendo' não esconde o 'expirado'", async () => {
    await abrirEditor({ avisoCiente: "VENCENDO" });
    expect(faixa()).toBeNull();
    await abrirEditor({ inicial: plano({ dataExpiracao: "2027-06-30" }) });
    expect(faixa()).toBeNull();
    await abrirEditor({ inicial: plano({ status: "RASCUNHO" }) });
    expect(faixa()).toBeNull();
    await abrirEditor({ inicial: plano({ ativo: false }) });
    expect(faixa()).toBeNull();
    await abrirEditor({ inicial: plano({ dataExpiracao: "2026-11-09" }), avisoCiente: "VENCENDO" });
    expect(faixa()!.getAttribute("data-aviso-vencimento")).toBe("EXPIRADO");
  });

  it("a antecedência é a da empresa: com 10 dias, o plano que expira em 12 ainda não avisa (nem no selo)", async () => {
    await abrirEditor({ config: { diasAviso: 10, textoPadrao: null } });
    expect(faixa()).toBeNull();
    expect($("[data-status-pmoc]")!.getAttribute("data-tom")).toBe("ok");
    await abrirEditor({ config: { diasAviso: 12, textoPadrao: null } });
    expect(faixa()).toBeTruthy();
    expect([$("[data-status-pmoc]")!.getAttribute("data-tom"), texto($("[data-status-pmoc]"))]).toEqual(["atencao", "Vigente · vence em 12 dias"]);
  });

  it("o servidor recusou a ciência: a faixa continua e o motivo aparece", async () => {
    respostas[`POST ${URL_P}/aviso`] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await abrirEditor();
    await clicar($("[data-ciente]"));
    expect(faixa()).toBeTruthy();
    expect(texto($("[data-erro-pmoc]"))).toBe("Sem permissão para esta ação. Fale com o administrador.");
  });
});

describe("PMOC › aba Histórico", () => {
  const LINHAS = [
    { id: "h3", acao: "Documento enviado por WhatsApp", detalhes: "Maria Lima · (11) 97777-1234", criadoEm: "2026-11-12T14:30:00.000Z", usuario: "Ana Souza" },
    { id: "h2", acao: "Aviso: plano perto de expirar", detalhes: "O plano expira em 24/11/2026 (faltam 12 dias).", criadoEm: "2026-11-12T13:00:00.000Z", usuario: null },
    { id: "h1", acao: "Plano publicado", detalhes: null, criadoEm: "2025-11-25T12:00:00.000Z", usuario: "Ana Souza" },
  ];

  it("a aba existe no plano salvo e mostra a linha do tempo: o quê, o detalhe, quando (Brasília) e quem — ou 'automático'", async () => {
    respostas[`GET ${URL_P}/historico`] = { status: 200, corpo: { historico: LINHAS } };
    await abrirEditor();
    expect(pedidos.some((p) => p.url.endsWith("/historico"))).toBe(false); // só carrega quando a aba é aberta
    await clicar($("[role=tab][data-aba='historico']"));
    expect($$("[data-linha-historico]").map((l) => texto(l))).toEqual([
      "Documento enviado por WhatsAppMaria Lima · (11) 97777-123412/11/2026 às 11:30 · Ana Souza",
      "Aviso: plano perto de expirarO plano expira em 24/11/2026 (faltam 12 dias).12/11/2026 às 10:00 · automático",
      "Plano publicado25/11/2025 às 09:00 · Ana Souza",
    ]);
  });

  it("sem registro, com erro do servidor, e relê depois de uma ciência", async () => {
    respostas[`GET ${URL_P}/historico`] = { status: 200, corpo: { historico: [] } };
    respostas[`POST ${URL_P}/aviso`] = { status: 200, corpo: { ok: true, tipo: "VENCENDO" } };
    await abrirEditor();
    await clicar($("[role=tab][data-aba='historico']"));
    expect(texto($("[data-sem-historico]"))).toBe("Nenhum registro.");
    const leituras = () => pedidos.filter((p) => p.url === `${URL_P}/historico`).length;
    expect(leituras()).toBe(1);
    await clicar($("[data-ciente]"));
    expect(leituras()).toBe(2);
    respostas[`GET ${URL_P}/historico`] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await abrirEditor();
    await clicar($("[role=tab][data-aba='historico']"));
    expect(texto($("[data-erro-historico]"))).toBe("Sem permissão para ver o histórico.O administrador da empresa libera o acesso em Configurações.");
  });
});

describe("PMOC › ART e texto técnico", () => {
  async function escolher(arquivo: File) {
    const input = $("input[aria-label='Arquivo da ART']") as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [arquivo] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
  }
  const arquivo = (nome: string, tipo: string, tamanho = 1000) => new File([new Uint8Array(tamanho)], nome, { type: tipo });

  // Anotações 01/12 (ARTs): o plano não recebe mais o arquivo da ART — ele fica no cadastro de ARTs do cliente (um
  // jeito só). O anexo antigo do plano continua aparecendo e pode ser excluído.
  it("a ART vem do cadastro: o plano não tem upload; o número digitado antes aparece como 'digitado, sem cadastro'", async () => {
    await abrirEditor();
    expect($("input[aria-label='Arquivo da ART']")).toBeNull();
    expect(texto($("[data-select-art] option[value='__legado__']"))).toBe("123 (digitado, sem cadastro)");
    expect($("[data-art-sem-cadastro]")).toBeTruthy();
  });

  it("anexo antigo do plano: aparece, Excluir manda removerArt ao salvar; com ART do cadastro, o arquivo mostrado é o do cadastro", async () => {
    respostas[`PUT ${URL_P}`] = { status: 200, corpo: plano({ status: "RASCUNHO" }) };
    await abrirEditor({ inicial: plano({ status: "RASCUNHO", artArquivoNome: "ART antiga.pdf", artArquivoTipo: "application/pdf", artArquivoTamanho: 1000 }) });
    expect(texto($("[data-art-arquivo]"))).toContain("ART antiga.pdf");
    await clicar($("button[aria-label='Excluir arquivo da ART']"));
    expect($("[data-art-arquivo]")).toBeNull();
    await clicar(botao("Salvar"));
    const put = pedidos.find((p) => p.metodo === "PUT")!.corpo;
    expect(put).toMatchObject({ removerArt: true });
    expect(put).not.toHaveProperty("artArquivo");
    await abrirEditor({ inicial: plano({ artId: "a1", art: { tipo: "INDIVIDUAL", clienteId: "c1", arquivoNome: "ART do cadastro.pdf", itens: [] } }) });
    expect(texto($("[data-art-do-cadastro]"))).toContain("ART do cadastro.pdf");
    expect($("[data-art-arquivo]")).toBeNull();
  });

  it("plano NOVO nasce com o texto técnico padrão DA EMPRESA (ou o do sistema, se ela não tiver o seu); 'Restaurar' volta para ele", async () => {
    const campo = () => ($("textarea[aria-label='Descrição']") as HTMLTextAreaElement).value;
    await abrirEditor({ inicial: undefined });
    expect(campo()).toBe(DESCRICAO_PADRAO_PMOC);
    await abrirEditor({ inicial: undefined, config: { diasAviso: 30, textoPadrao: "Texto técnico da Clima Total." } });
    expect(campo()).toBe("Texto técnico da Clima Total.");
    expect($("[data-restaurar-descricao]")).toBeNull();
    await digitar("textarea[aria-label='Descrição']", "Texto mexido.");
    await clicar($("[data-restaurar-descricao]"));
    expect(campo()).toBe("Texto técnico da Clima Total.");
    // plano que já existe mantém o texto dele
    await abrirEditor({ config: { diasAviso: 30, textoPadrao: "Texto técnico da Clima Total." } });
    expect(campo()).toBe("Texto");
  });
});

describe("PMOC › Configurações (na lista)", () => {
  async function abrirConfig() {
    const { PmocConfigBotao } = await import("@/components/pmoc/pmoc-config-botao");
    await montar(createElement(PmocConfigBotao));
    await clicar($("[data-config-pmoc]"));
  }
  const dias = () => ($("input[aria-label='Dias de antecedência do aviso']") as HTMLInputElement).value;
  const txt = () => ($("textarea[aria-label='Texto técnico padrão']") as HTMLTextAreaElement).value;

  it("abre com o que está gravado; sem texto próprio, mostra o do sistema (pronto para ajustar)", async () => {
    respostas["GET /api/pmocs/configuracao"] = { status: 200, corpo: { diasAviso: 30, textoPadrao: null, textoDoSistema: "Texto do sistema." } };
    await abrirConfig();
    expect(texto($("[role=dialog] h3"))).toBe("Configurações do PMOC");
    expect([dias(), txt()]).toEqual(["30", "Texto do sistema."]);
    expect($("[data-restaurar-texto]")).toBeNull();
    respostas["GET /api/pmocs/configuracao"] = { status: 200, corpo: { diasAviso: 45, textoPadrao: "Texto da empresa.", textoDoSistema: "Texto do sistema." } };
    await abrirConfig();
    expect([dias(), txt()]).toEqual(["45", "Texto da empresa."]);
    await clicar($("[data-restaurar-texto]"));
    expect(txt()).toBe("Texto do sistema.");
  });

  it("salvar manda a antecedência e o texto; o erro do servidor aparece no diálogo; salvo, avisa e relê a lista", async () => {
    respostas["GET /api/pmocs/configuracao"] = { status: 200, corpo: { diasAviso: 30, textoPadrao: null, textoDoSistema: "Texto do sistema." } };
    respostas["PUT /api/pmocs/configuracao"] = { status: 400, corpo: { erro: "A antecedência vai de 1 a 365 dias." } };
    await abrirConfig();
    await digitar("input[aria-label='Dias de antecedência do aviso']", "400");
    await clicar($("[data-salvar-config]"));
    expect(texto($("[data-erro-config]"))).toBe("A antecedência vai de 1 a 365 dias.");
    expect(toast).not.toHaveBeenCalled();
    respostas["PUT /api/pmocs/configuracao"] = { status: 200, corpo: { diasAviso: 45, textoPadrao: "Novo texto." } };
    await digitar("input[aria-label='Dias de antecedência do aviso']", "45");
    await digitar("textarea[aria-label='Texto técnico padrão']", "Novo texto.");
    await clicar($("[data-salvar-config]"));
    expect(pedidos.filter((p) => p.metodo === "PUT").at(-1)).toEqual({ url: "/api/pmocs/configuracao", metodo: "PUT", corpo: { diasAviso: 45, diasAvisoLaudo: 30, textoPadrao: "Novo texto.", antes: { diasAviso: 30, diasAvisoLaudo: 30, textoPadrao: "Texto do sistema." } } }); // PMOC PR C: a antecedência do laudo vai junto
    expect(toast).toHaveBeenCalledWith("Configurações do PMOC salvas.");
    expect(navegacao.refresh).toHaveBeenCalled();
    expect($("[data-form-config-pmoc]")).toBeNull();
    // campo de dias vazio não vira 0 escondido: vai inválido e o servidor recusa
    await clicar($("[data-config-pmoc]"));
    await digitar("input[aria-label='Dias de antecedência do aviso']", "");
    await clicar($("[data-salvar-config]"));
    expect(pedidos.filter((p) => p.metodo === "PUT").at(-1)!.corpo.diasAviso).toBeNull(); // NaN em JSON
  });
});

// Visão geral (18/12): o bloco PMOC saiu do painel; os planos que vencem entram em "Vence nos próximos dias"
describe("Dashboard › PMOC em Vence nos próximos dias", () => {
  it("a seção existe para quem vê só o PMOC; sem nenhuma das fontes, some", async () => {
    const { blocosPermitidos } = await import("@/lib/dashboard/blocos");
    const ids = (p: Permissoes) => blocosPermitidos("operacional", p, "OPERADOR").map((b) => b.id);
    expect(ids(SO_VER)).toEqual(["vencimentos"]);
    expect(ids(montarPermissoes({ ordens: ["visualizar"] }))).not.toContain("vencimentos");
    expect(ids(permissoesTotais())).toContain("vencimentos");
  });
});
