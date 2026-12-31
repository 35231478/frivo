// @vitest-environment happy-dom
/**
 * Frivo IA, "Abrir OS falando", num DOM de verdade: o cartão único da OS nova no chat.
 *  - traz os campos da tela (cliente, local, equipamentos, tipo, serviço, equipe, data, hora, prioridade) já preenchidos;
 *  - o aviso ao cliente começa desmarcado, só é liberado com data e permissão e volta a desmarcar quando a data muda;
 *  - o Confirmar é um só e manda o que está no cartão; faltando campo, nada é enviado e o erro aparece nele;
 *  - depois de gravar, mostra o que foi feito com o link da OS e o Desfazer; repetido, fecha com o link da que já existe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { instanteDoCartao } from "@/components/ia/formulario-abrir-os";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/ia", useSearchParams: () => new URLSearchParams() }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const FORMULARIO = {
  clienteId: "c1", unidadeId: "u1", contratoId: "", tipoOsId: "to1", equipamentos: [{ id: "q1", nome: "Split UTI — LG Dual Inverter", detalhe: "24.000 BTU/h · UTI" }],
  descricao: "split da uti sem fluido refrigerante", prioridade: "NORMAL", tecnicos: [{ id: "t1", nome: "Rafael Lima" }], responsavelId: "t1", equipeId: null, veiculoId: null,
  dia: "2099-12-16", hora: "08:00", avisarTecnico: true, podeAvisarCliente: true,
  avisos: [{ campo: "avisarCliente", texto: "Aviso ao cliente pedido: marque a caixa no cartão para enviar." }],
  nomes: { c1: "Santa Clara", u1: "Bloco A", to1: "Corretiva" },
};
const FEITO = { texto: "OS-1260 aberta.", href: "/ordens/os1", linhas: ["Cliente: Santa Clara", "Aviso ao cliente: não enviado"], desfazer: { token: "volta.selo", ate: Date.now() + 20 * 60_000, texto: "A OS-1260 fica cancelada." } };

let formulario: Record<string, unknown>;
let acao: { status: number; corpo: unknown };
let cadastros: () => Promise<unknown[]>;
let caixa: HTMLDivElement; let root: Root;
const acoes: any[] = [];
beforeEach(() => {
  window.sessionStorage.clear(); acoes.length = 0; formulario = FORMULARIO; cadastros = async () => []; acao = { status: 200, corpo: { feito: FEITO } };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/ia/acoes") { acoes.push(JSON.parse(String(init.body))); return json(acao.corpo, acao.status); }
    if (url.startsWith("/api/escolha-cadastro")) return json(await cadastros());
    if (url.startsWith("/api/tipos-os")) return json([{ id: "to1", nome: "Corretiva" }, { id: "to2", nome: "Preventiva" }]);
    if (url.startsWith("/api/unidades")) return json([{ id: "u1", nome: "Bloco A" }, { id: "u2", nome: "Bloco B" }]);
    if (url.startsWith("/api/clientes")) return json([{ id: "c1", nome: "Santa Clara", nomeFantasia: null }]);
    if (url.startsWith("/api/tecnicos")) return json([{ id: "t1", nome: "Rafael Lima", ativo: true, competencias: [{ id: "to1" }, { id: "to2" }] }]);
    if (url.startsWith("/api/ia") && init.method === "POST") {
      return json({ resposta: "Preparei: Nova OS. O cartão está abaixo para conferir e confirmar.", ferramentas: ["preparar_os"], listas: [],
        propostas: [{ tipo: "criar_os", titulo: "Nova OS", token: "selo.assinado", linhas: ["Cliente: Santa Clara"], avisos: ["Aviso ao cliente pedido: marque a caixa no cartão para enviar."], formulario }] });
    }
    return json([]);
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (sel: string) => { await act(async () => { $<HTMLElement>(sel)!.click(); }); await esperar(); };
const escrever = async (campo: HTMLElement, v: string, evento = "input") => {
  await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), "value")!.set!.call(campo, v); campo.dispatchEvent(new Event(evento, { bubbles: true })); });
  await esperar();
};
async function mostrar() {
  await act(async () => {
    root.render(createElement(ModulosProvider, { desligados: [], children: createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children:
      createElement(ConversaFrivoIA, { pagina: true, guardarEm: "frivo-ia:u1", estado: { disponivel: true, ferramentas: ["preparar_os"] }, sugestoes: [] }) }) }));
  });
  await esperar();
}
async function abrir() {
  await mostrar();
  await escrever($("textarea")!, "abre uma os para o santa clara no split da uti amanhã às 8h e avisa o cliente");
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await vi.waitFor(async () => { await esperar(); expect($("[data-formulario-os]")).not.toBeNull(); expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(false); }, { timeout: 5000 });
}
const servico = () => $<HTMLTextAreaElement>("[data-formulario-os] textarea")!;

describe("Chat da Frivo IA: o cartão da OS nova", () => {
  it("os campos vêm preenchidos, com um Confirmar só e o aviso ao cliente desmarcado", async () => {
    await abrir();
    const t = txt($("[data-formulario-os]"));
    for (const r of ["Cliente", "Local", "Tipo de OS", "Equipamentos atendidos", "Descreva o serviço ou problema", "Equipe ou colaboradores", "Data da visita", "Hora", "Prioridade", "Avisar o técnico no app", "Avisar o cliente por e-mail", "Split UTI — LG Dual Inverter", "Rafael Lima"]) expect(t).toContain(r);
    expect(servico().value).toBe("split da uti sem fluido refrigerante");
    expect(document.querySelectorAll("[data-confirmar-proposta]")).toHaveLength(1);
    expect([$<HTMLInputElement>("[data-avisar-tecnico]")!.checked, $<HTMLInputElement>("[data-avisar-cliente]")!.checked]).toEqual([true, false]);
    expect(acoes).toEqual([]);
  });

  it("o cliente achado aparece como valor do campo, mesmo com a lista de cadastros ainda carregando", async () => {
    cadastros = () => new Promise(() => {});
    await abrir();
    expect($("[data-campo-cadastro=cliente] input")).toBeNull();
    expect($("[data-campo-cadastro=cliente] button")!.getAttribute("aria-label")).toBe("Cliente: Santa Clara. Trocar");
  });

  it("trocou o cliente no cartão: a conversa reaberta mostra o novo como valor, antes de a lista chegar", async () => {
    cadastros = async () => [{ valor: "c1", nome: "Santa Clara", tipo: "Cliente", falta: false }, { valor: "c2", nome: "Padaria Pão Quente Ltda", nomeFantasia: "Padaria Pão Quente", tipo: "Cliente", falta: false }];
    await abrir();
    await clicar("[data-campo-cadastro=cliente] button");
    await clicar("[data-cliente-opcao=c2]");
    act(() => root.unmount()); root = createRoot(caixa);
    cadastros = () => new Promise(() => {});
    await mostrar();
    expect($("[data-campo-cadastro=cliente] button")!.getAttribute("aria-label")).toBe("Cliente: Padaria Pão Quente. Trocar");
  });

  it("Confirmar manda o que está no cartão, com o que a pessoa mudou, e mostra o que foi feito", async () => {
    await abrir();
    await escrever(servico(), "Trocar o compressor");
    await escrever($("[data-campo-prioridade]")!, "URGENTE", "change");
    await clicar("[data-equipamento-escolhido] button");
    await clicar("[data-avisar-tecnico]");
    await clicar("[data-avisar-cliente]");
    await clicar("[data-confirmar-proposta]");
    expect(acoes).toEqual([{ token: "selo.assinado", edicao: {
      clienteId: "c1", unidadeId: "u1", contratoId: null, equipamentoIds: [], descricao: "Trocar o compressor", prioridade: "URGENTE",
      execucao: expect.objectContaining({ tipoOsId: "to1", tecnicoIds: ["t1"], responsavelId: "t1", dataAgendada: "2099-12-16T11:00:00.000Z" }), avisarTecnico: false, avisarCliente: true,
    } }]);
    expect($("[data-formulario-os]")).toBeNull();
    const cartao = txt($("[data-proposta-ia]"));
    expect(cartao).toContain("OS-1260 aberta.");
    expect(cartao).toContain("Aviso ao cliente: não enviado");
    expect($('a[href="/ordens/os1"]')).not.toBeNull();
    expect($("[data-desfazer]")).not.toBeNull();
  });

  it("sem marcar a caixa, o Confirmar manda o aviso ao cliente como não", async () => {
    await abrir();
    await clicar("[data-confirmar-proposta]");
    expect(acoes[0].edicao).toMatchObject({ avisarCliente: false, avisarTecnico: true, equipamentoIds: ["q1"] });
  });

  it("falta campo: nada é enviado e o erro fica no campo", async () => {
    formulario = { ...FORMULARIO, tipoOsId: "", descricao: "", tecnicos: [], responsavelId: null, hora: "" };
    await abrir();
    await clicar("[data-confirmar-proposta]");
    expect(acoes).toEqual([]);
    const t = txt($("[data-proposta-ia]"));
    for (const e of ["Descreva o serviço ou problema.", "Informe a hora.", "Confira os campos marcados."]) expect(t).toContain(e);
  });

  it("aviso ao cliente: sem data ou sem permissão a caixa fica fechada, com o motivo", async () => {
    formulario = { ...FORMULARIO, dia: "", hora: "" };
    await abrir();
    expect([$<HTMLInputElement>("[data-avisar-cliente]")!.disabled, txt($("[data-sem-aviso-cliente]"))]).toEqual([true, "Informe a data e a hora para avisar o cliente."]);
    act(() => root.unmount()); root = createRoot(caixa); window.sessionStorage.clear();
    formulario = { ...FORMULARIO, podeAvisarCliente: false };
    await abrir();
    expect([$<HTMLInputElement>("[data-avisar-cliente]")!.disabled, txt($("[data-sem-aviso-cliente]"))]).toEqual([true, "O seu perfil não envia aviso ao cliente."]);
  });

  it("mudou a hora: a caixa do cliente volta a ficar desmarcada", async () => {
    await abrir();
    await clicar("[data-avisar-cliente]");
    expect($<HTMLInputElement>("[data-avisar-cliente]")!.checked).toBe(true);
    const hora = $<HTMLInputElement>('[data-formulario-os] input[aria-label="Hora"]')!;
    await escrever(hora, "09:30");
    await act(async () => { hora.dispatchEvent(new Event("focusout", { bubbles: true })); });
    await esperar();
    expect($<HTMLInputElement>("[data-avisar-cliente]")!.checked).toBe(false);
  });

  it("já confirmada: o cartão fecha com o link da OS que existe; erro do servidor deixa os campos como estavam", async () => {
    acao = { status: 400, corpo: { erro: "O local não é do cliente escolhido." } };
    await abrir();
    await escrever(servico(), "Trocar o compressor");
    await clicar("[data-confirmar-proposta]");
    expect(txt($("[data-proposta-ia]"))).toContain("O local não é do cliente escolhido.");
    expect(servico().value).toBe("Trocar o compressor");
    acao = { status: 409, corpo: { erro: "Esta proposta já foi confirmada.", href: "/ordens/os1" } };
    await clicar("[data-confirmar-proposta]");
    expect([$("[data-formulario-os]"), $("[data-confirmar-proposta]")]).toEqual([null, null]);
    expect($('a[href="/ordens/os1"]')).not.toBeNull();
  });

  it("dia e hora em Brasília; incompletos, sem data", () => {
    expect(instanteDoCartao("2026-12-16", "08:00")).toBe("2026-12-16T11:00:00.000Z");
    expect([instanteDoCartao("2026-12-16", ""), instanteDoCartao("", "08:00")]).toEqual(["", ""]);
  });
});
