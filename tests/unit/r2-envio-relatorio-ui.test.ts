// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableIframePageLoading":true}}
/**
 * Leva 05/12, PR R2: as telas do envio do relatório (DOM real, happy-dom, API simulada, dados fictícios):
 *  - Configurações › Envio do relatório: o modo (conferir é o padrão), o modelo com os campos automáticos e a prévia;
 *    salvar manda o que a tela mostra; sem o link não salva; sem permissão, só leitura;
 *  - aba Relatórios da OS: o registro dos envios (a quem, canal, quando, aberto, automático, falha) com "Reenviar";
 *    "Revisar e enviar" só na atividade concluída e só com a permissão; o modal com a prévia, os destinatários, a
 *    mensagem e o envio por e-mail e pelo WhatsApp do escritório; sem contato marcado, o caminho para a aba Comunicação.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { MENSAGEM_PADRAO } from "@/lib/relatorio-envio/regras";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: any) => createElement("a", { href, ...r }, children) }));

const T1 = "Ab3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1eF3hJ5kL7nP9r";
const link = (id: string) => `/relatorio/atividade/${id}?t=${T1}`;

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/os/os-relatorios"), import("@/components/config/envio-relatorio-client"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  chamadas.length = 0;
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? respostas[url] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function montar(el: any) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => caixa.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const comOrdens = (...acoes: string[]) => { const p = permissoesVazias(); (p as any).ordens = Object.fromEntries(acoes.map((a) => [a, true])); return p; };
const posts = () => chamadas.filter((c) => c.metodo !== "GET");

describe("Configurações › Envio do relatório", () => {
  async function tela(podeEditar = true, inicial = { modo: "CONFERIR" as const, mensagem: null }) {
    const { EnvioRelatorioClient } = await import("@/components/config/envio-relatorio-client");
    await montar(createElement(EnvioRelatorioClient, { inicial, podeEditar }));
  }
  const area = () => $("[data-mensagem-envio]") as HTMLTextAreaElement;
  async function digitar(valor: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => { setter.call(area(), valor); area().dispatchEvent(new Event("input", { bubbles: true })); });
  }

  it("conferir é o padrão; o modelo padrão com a prévia; os campos automáticos; salvar manda o modo e a mensagem", async () => {
    await tela();
    expect(($('[data-modo="CONFERIR"] input') as HTMLInputElement).checked).toBe(true);
    expect($('[data-modo="CONFERIR"]')!.textContent).toContain("(padrão)");
    await clicar($("[data-ver-variaveis]"));
    expect([...document.querySelectorAll("[data-variavel]")].map((l) => l.getAttribute("data-variavel"))).toEqual(["{{contato_nome}}", "{{servico}}", "{{quantidade_equipamentos}}", "{{localizacao}}", "{{numero_os}}", "{{link_relatorio}}", "{{empresa_nome}}"]);
    await clicar(document.querySelector('[data-inserir-variavel="{{servico}}"]'));
    expect(area().value.endsWith("{{link_relatorio}}{{servico}}")).toBe(true);
    await digitar(MENSAGEM_PADRAO);
    expect($("[data-previa-mensagem]")!.textContent).toContain("Olá, Mariana.");
    expect($("[data-previa-mensagem]")!.textContent).toContain("https://exemplo.com.br/r/aB3dE5fG7hJ9");
    await clicar($('[data-modo="AUTOMATICO"] input'));
    await digitar("Relatório da OS {{numero_os}}:\n{{link_relatorio}}");
    expect($("[data-previa-mensagem]")!.textContent).toBe("Relatório da OS 4471:\nhttps://exemplo.com.br/r/aB3dE5fG7hJ9");
    respostas["PUT /api/configuracoes/envio-relatorio"] = { status: 200, corpo: { modo: "AUTOMATICO", mensagem: "Relatório da OS {{numero_os}}:\n{{link_relatorio}}" } };
    await clicar($("[data-salvar-envio-relatorio]"));
    expect(posts()).toEqual([{ url: "/api/configuracoes/envio-relatorio", metodo: "PUT", corpo: { modo: "AUTOMATICO", mensagem: "Relatório da OS {{numero_os}}:\n{{link_relatorio}}", antes: { modo: "CONFERIR", mensagem: MENSAGEM_PADRAO } } }]);
  });

  it("sem o campo do link não salva e diz por quê; o erro do servidor aparece", async () => {
    await tela();
    await digitar("Olá, {{contato_nome}}.");
    await clicar($("[data-salvar-envio-relatorio]"));
    expect(posts()).toEqual([]);
    expect(caixa.textContent).toContain("A mensagem precisa do campo {{link_relatorio}}.");
    await digitar("{{link_relatorio}}");
    respostas["PUT /api/configuracoes/envio-relatorio"] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await clicar($("[data-salvar-envio-relatorio]"));
    expect($("[data-erro-envio-config]")!.textContent).toBe("Sem permissão para esta ação. Fale com o administrador.");
  });

  it("sem Configurações › gerenciar: só leitura, sem botão de salvar", async () => {
    await tela(false, { modo: "AUTOMATICO" as any, mensagem: null });
    expect(($("fieldset") as HTMLFieldSetElement).disabled).toBe(true);
    expect($("[data-salvar-envio-relatorio]")).toBeNull();
    expect($("[data-somente-leitura]")).not.toBeNull();
    expect(($('[data-modo="AUTOMATICO"] input') as HTMLInputElement).checked).toBe(true);
  });
});

describe("aba Relatórios da OS: envio ao cliente", () => {
  const ATIVIDADE = (id: string, status: string) => ({
    id, titulo: id === "a1" ? "Limpeza do split" : "Troca de filtro", status, quando: "20/10/2026, das 10:00 às 11:00", tempoMin: 60,
    tipoOsNome: null, tipoOsCor: null, tecnicoNome: "Bruno", resumo: "", fotos: 0, respostas: 2, linkRelatorio: link(id),
  });
  const ENVIO = (id: string, extra: Record<string, unknown>) => ({
    id, canal: "EMAIL", destinatario: "Jorge Lima", destino: "jorge@cliente.exemplo", situacao: "ENVIADO", erro: null, automatico: false,
    enviadoPor: "Ana Souza", em: "2026-11-20T15:00:00.000Z", abertoEm: null, aberturas: 0, linkAtivo: true, ...extra,
  });
  const CONFERENCIA = (destinatarios: unknown[]) => ({
    concluida: true, titulo: "Limpeza do split", clienteId: "c1", clienteNome: "Hospital Fictício", recebeEmail: true, emailAtivo: true,
    linkRelatorio: link("a1"), destinatarios, mensagem: "Olá, Jorge Lima.\nSegue o relatório.\nhttps://app.exemplo.com/r/…",
  });
  const JORGE = { contatoId: "kJ", nome: "Jorge Lima", email: "jorge@cliente.exemplo", whatsapp: "(11) 96666-5555", canais: ["EMAIL", "WHATSAPP"] };
  const RITA = { contatoId: "kR", nome: "Rita Alves", email: null, whatsapp: "(11) 94444-3333", canais: ["WHATSAPP"] };

  async function aba(permissoes: Permissoes, envios: unknown[] = []) {
    respostas["/api/ordens/os1/relatorios"] = { status: 200, corpo: {
      relatorios: [],
      resumo: { statusOs: "CONCLUIDA", totalAtividades: 2, totalTecnicos: 1, totalFotos: 0, totalEquipamentos: 1, periodo: "20/10/2026",
        atividades: [ATIVIDADE("a1", "CONCLUIDA"), ATIVIDADE("a2", "EM_ANDAMENTO")] },
    } };
    respostas["GET /api/ordens/os1/envio-relatorio"] = { status: 200, corpo: { modo: "CONFERIR", atividades: { a1: { envios, linkCurto: null } } } };
    const { OsRelatorios } = await import("@/components/os/os-relatorios");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(OsRelatorios, { osId: "os1" }) }));
  }

  it("o registro: a quem, canal, quando, aberto, automático e a falha com o motivo; link cancelado aparece", async () => {
    await aba(comOrdens("visualizar"), [
      ENVIO("v3", { canal: "WHATSAPP", destino: "(11) 94444-3333", destinatario: "Rita Alves" }),
      ENVIO("v2", { abertoEm: "2026-11-21T12:30:00.000Z", aberturas: 2, automatico: true, enviadoPor: null }),
      ENVIO("v1", { situacao: "FALHOU", erro: "Domínio não verificado", linkAtivo: false }),
    ]);
    const linhas = $$("[data-envio]").map((l) => l.textContent);
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toContain("Rita Alves · (11) 94444-3333");
    expect(linhas[0]).toContain("Mensagem pronta no WhatsApp, ainda não aberto");
    expect(linhas[1]).toContain("automático");
    expect($('[data-envio="v2"] [data-envio-aberto]')!.textContent).toMatch(/Aberto em 21\/11\/2026/);
    expect($('[data-envio="v1"] [data-envio-falhou]')!.textContent).toContain("Não enviado: Domínio não verificado");
    expect($('[data-envio="v1"] [data-link-cancelado]')).not.toBeNull();
    // só ver OS: sem reenviar e sem conferir
    expect($("[data-reenviar]")).toBeNull();
    expect($("[data-conferir-enviar]")).toBeNull();
    // atividade em andamento e sem envio: nada de envio
    expect($('[data-envio-relatorio="a2"]')).toBeNull();
  });

  it("'Revisar e enviar' só na concluída e só com a permissão; o modal mostra a prévia, quem recebe e a mensagem; envia por e-mail", async () => {
    await aba(comOrdens("visualizar", "editar"));
    expect($("[data-conferir-enviar]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await aba(comOrdens("visualizar", "enviarRelatorio"));
    expect($$("[data-conferir-enviar]")).toHaveLength(1);
    // parte 5c: "Conferir" ficou para a etapa antes de faturar; o relatório é "Revisar e enviar"
    expect($("[data-conferir-enviar]")!.textContent!.trim()).toBe("Revisar e enviar");
    expect($('[data-envio-relatorio="a1"] [data-sem-envio]')!.textContent).toBe("Ainda não enviado.");
    respostas["GET /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 200, corpo: CONFERENCIA([JORGE, RITA]) };
    await clicar($("[data-conferir-enviar]"));
    expect($("[data-previa-relatorio]")!.getAttribute("src")).toBe(link("a1"));
    expect($("[data-abrir-previa]")!.getAttribute("href")).toBe(link("a1"));
    expect($$("[data-destinatarios-email] [data-destinatario]").map((i) => [i.getAttribute("data-destinatario"), (i as HTMLInputElement).checked])).toEqual([["kJ", true]]);
    expect($$("[data-destinatarios-whatsapp] [data-enviar-whatsapp]").map((b) => b.getAttribute("data-enviar-whatsapp"))).toEqual(["kJ", "kR"]);
    expect($("[data-mensagem-conferir]")!.textContent).toBe("Olá, Jorge Lima.\nSegue o relatório.\nhttps://app.exemplo.com/r/…");
    respostas["POST /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 201, corpo: { envios: [
      { envioId: "v9", canal: "EMAIL", contatoId: "kJ", destinatario: "Jorge Lima", destino: "jorge@cliente.exemplo", situacao: "ENVIADO", erro: null, whatsappUrl: null, mensagem: null },
    ] } };
    respostas["GET /api/ordens/os1/envio-relatorio"] = { status: 200, corpo: { modo: "CONFERIR", atividades: { a1: { envios: [ENVIO("v9", {})], linkCurto: null } } } };
    await clicar($("[data-enviar-email]"));
    expect(posts()).toEqual([{ url: "/api/ordens/os1/atividades/a1/envio-relatorio", metodo: "POST", corpo: { canal: "EMAIL", contatoIds: ["kJ"] } }]);
    expect($("[data-resultados-envio]")!.textContent).toContain("Jorge Lima: e-mail enviado");
    expect($$("[data-envio]").map((l) => l.getAttribute("data-envio"))).toEqual(["v9"]); // o registro recarregou
  });

  it("WhatsApp: a janela abre no toque e vai para o wa.me com a mensagem; 'Copiar mensagem' deixa a mensagem à vista", async () => {
    const janela = { location: { href: "" }, closed: false, close: vi.fn(), opener: {} as unknown };
    const abrir = vi.spyOn(window, "open").mockReturnValue(janela as any);
    await aba(comOrdens("visualizar", "enviarRelatorio"));
    respostas["GET /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 200, corpo: CONFERENCIA([RITA]) };
    await clicar($("[data-conferir-enviar]"));
    expect($("[data-enviar-email]")).toBeNull(); // ninguém por e-mail
    const url = "https://wa.me/5511944443333?text=Ol%C3%A1";
    respostas["POST /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 201, corpo: { envios: [
      { envioId: "w1", canal: "WHATSAPP", contatoId: "kR", destinatario: "Rita Alves", destino: "(11) 94444-3333", situacao: "ENVIADO", erro: null, whatsappUrl: url, mensagem: "Olá, Rita Alves.\nhttps://app.exemplo.com/r/Ab12Cd34Ef56" },
    ] } };
    await clicar($('[data-enviar-whatsapp="kR"]'));
    expect(abrir).toHaveBeenCalledWith("", "_blank");
    expect(janela.location.href).toBe(url);
    expect(posts()[0].corpo).toEqual({ canal: "WHATSAPP", contatoIds: ["kR"] });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => { throw new Error("negado"); }) }, configurable: true });
    await clicar($('[data-copiar-mensagem="kR"]'));
    expect(($$("[data-mensagem-pronta]")[0] as HTMLTextAreaElement).value).toBe("Olá, Rita Alves.\nhttps://app.exemplo.com/r/Ab12Cd34Ef56");
  });

  it("sem contato marcado: diz isso e leva à aba Comunicação do cliente; e-mail da empresa desligado avisa e não deixa enviar por e-mail", async () => {
    await aba(comOrdens("visualizar", "enviarRelatorio"));
    respostas["GET /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 200, corpo: CONFERENCIA([]) };
    await clicar($("[data-conferir-enviar]"));
    expect($("[data-sem-destinatario]")!.textContent).toContain("Hospital Fictício não tem contato marcado, e-mail nem celular para receber relatório.");
    // sem Clientes › editar: a ficha (só leitura) e quem pode marcar
    expect($("[data-marcar-contato]")!.getAttribute("href")).toBe("/clientes/c1?aba=comunicacao");
    expect($("[data-sem-permissao-cliente]")).not.toBeNull();
    act(() => root.unmount()); caixa.remove();
    // ninguém marcado, com o e-mail do cadastro: dá para enviar, com o caminho para marcar o contato
    await aba(comOrdens("visualizar", "enviarRelatorio"));
    respostas["GET /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 200, corpo: CONFERENCIA([{ ...JORGE, contatoId: "CADASTRO", doCadastro: true }] as any) };
    await clicar($("[data-conferir-enviar]"));
    expect($("[data-destinatario-do-cadastro]")!.textContent).toBe("Dados do cadastro do cliente. Ver contatos");
    expect(($("[data-enviar-email]") as HTMLButtonElement).disabled).toBe(false);
    act(() => root.unmount()); caixa.remove();
    respostas["GET /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 200, corpo: CONFERENCIA([]) };

    // QA-23: quem edita clientes vai à aba Comunicação EM EDIÇÃO, noutra aba; "Já marquei, atualizar" relê quem recebe
    const p = comOrdens("visualizar", "enviarRelatorio"); (p as any).clientes = { visualizar: true, editar: true };
    await aba(p);
    await clicar($("[data-conferir-enviar]"));
    const marcar = $("[data-marcar-contato]")!;
    expect(marcar.getAttribute("href")).toBe("/clientes/c1/editar?aba=comunicacao");
    expect(marcar.getAttribute("target")).toBe("_blank");
    expect(marcar.textContent).toContain("Marcar contato do cliente");
    expect($("[data-sem-permissao-cliente]")).toBeNull();
    respostas["GET /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 200, corpo: CONFERENCIA([JORGE]) };
    await clicar($("[data-recarregar-destinatarios]"));
    expect($("[data-sem-destinatario]")).toBeNull();
    expect($$("[data-destinatarios-email] [data-destinatario]").map((i) => i.getAttribute("data-destinatario"))).toEqual(["kJ"]);
    act(() => root.unmount()); caixa.remove();
    await aba(comOrdens("visualizar", "enviarRelatorio"));
    respostas["GET /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 200, corpo: { ...CONFERENCIA([JORGE]), emailAtivo: false } };
    await clicar($("[data-conferir-enviar]"));
    expect($("[data-email-inativo]")).not.toBeNull();
    expect(($("[data-enviar-email]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Reenviar: pede o reenvio daquele envio e recarrega o registro", async () => {
    await aba(comOrdens("visualizar", "enviarRelatorio"), [ENVIO("v1", {})]);
    respostas["POST /api/ordens/os1/atividades/a1/envio-relatorio"] = { status: 201, corpo: { envios: [
      { envioId: "v2", canal: "EMAIL", contatoId: "kJ", destinatario: "Jorge Lima", destino: "jorge@cliente.exemplo", situacao: "ENVIADO", erro: null, whatsappUrl: null, mensagem: null },
    ] } };
    await clicar($('[data-reenviar="v1"]'));
    expect(posts()).toEqual([{ url: "/api/ordens/os1/atividades/a1/envio-relatorio", metodo: "POST", corpo: { reenviar: "v1" } }]);
    expect(chamadas.filter((c) => c.url === "/api/ordens/os1/envio-relatorio")).toHaveLength(2);
  });

  it("Cancelar link: confirma e chama a rota; sem confirmar, nada", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    await aba(comOrdens("visualizar", "enviarRelatorio"));
    await clicar($('[data-acoes-relatorio="a1"] [data-cancelar-link]'));
    expect(posts()).toEqual([]);
    confirmar.mockReturnValue(true);
    respostas["DELETE /api/ordens/os1/atividades/a1/link-relatorio"] = { status: 200, corpo: { link: `/relatorio/atividade/a1?t=${"N".repeat(43)}`, linkCurto: null } };
    await clicar($('[data-acoes-relatorio="a1"] [data-cancelar-link]'));
    expect(confirmar.mock.calls[1][0]).toMatch(/param de abrir/);
    expect(posts()).toEqual([{ url: "/api/ordens/os1/atividades/a1/link-relatorio", metodo: "DELETE", corpo: null }]);
    expect($('[data-acoes-relatorio="a1"] [role="status"]')!.textContent).toBe("Link cancelado. Não abre mais.");
    expect($('[data-acoes-relatorio="a1"] [data-ver-relatorio]')!.getAttribute("href")).toBe(`/relatorio/atividade/a1?t=${"N".repeat(43)}`);
  });
});
