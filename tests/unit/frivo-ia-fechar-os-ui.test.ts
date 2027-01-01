// @vitest-environment happy-dom
/**
 * Frivo IA, "Fechar a OS falando": o cartão na conversa. Um Confirmar para todos os passos; o que falta aparece no passo;
 * nada sai sem o clique; depois, cada passo diz se saiu.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/frivo-ia", useSearchParams: () => new URLSearchParams() }));
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
import { chaveHojeBR } from "@/lib/fuso";
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const p = (passo: string, precisa: string[], x = {}) => ({ passo, situacao: "pronto", marcado: true, linhas: [], falta: [], precisa, ...x });
const FECHAMENTO = {
  os: { numero: "OS-1284", cliente: "Restaurante Sabor da Terra" },
  passos: [
    p("materiais", []), p("concluir", [], { linhas: ["Visita de Rafael Lima, 30/12"] }), p("faturar", ["concluir"]), p("boleto", ["faturar"], { linhas: ["Banco: Inter"] }),
    p("nota", ["faturar"], { situacao: "falta", marcado: false, falta: ["Falta o e-mail do tomador."], resolver: { rotulo: "Abrir o cliente", href: "/clientes/c1" } }), p("relatorio", ["concluir"]),
  ],
  materiais: [{ chave: "p1", nome: "Tubo de cobre 1/4", unidade: "m", quantidade: 2, detalhe: "Entra na OS", valorUnitario: 45 }],
  valorBase: 550, vencimento: chaveHojeBR(10), contatos: [{ id: "k1", nome: "Marta Dias", destino: "marta@cliente.exemplo", marcado: true }],
};
let caixa: HTMLDivElement; let root: Root; let resposta: { status: number; corpo: unknown }; let fechamento: unknown; let formularios: { status: number; corpo: unknown };
const acoes: any[] = [];
beforeEach(() => {
  window.sessionStorage.clear(); acoes.length = 0; fechamento = FECHAMENTO; formularios = { status: 200, corpo: { formularios: [] } };
  resposta = { status: 200, corpo: { feito: { texto: "OS-1284: 1 passo feito.", href: "/ordens/os1", passos: [{ passo: "concluir", situacao: "feito", texto: "OS concluída." }] } } };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/ia/acoes") { acoes.push(JSON.parse(String(init.body))); return json(resposta.corpo, resposta.status); }
    if (url.startsWith("/api/ia") && init.method === "POST") {
      return json({ resposta: "O cartão está abaixo para conferir.", ferramentas: [], listas: [], propostas: [{ tipo: "fechar_os", titulo: "Concluir a OS-1284", token: "selo.assinado", linhas: ["OS: OS-1284"], avisos: [], fechamento }] });
    }
    if (url === "/api/ordens/os1/formularios") return json(formularios.corpo, formularios.status);
    return json([]);
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (sel: string) => { await act(async () => { $<HTMLElement>(sel)!.click(); }); await esperar(); };
const escrever = async (campo: HTMLElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), "value")!.set!.call(campo, v); campo.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const mostrar = async () => {
  await act(async () => { root.render(createElement(ModulosProvider, { desligados: [], children: createElement(ConversaFrivoIA, { pagina: true, guardarEm: "frivo-ia:u1", estado: { disponivel: true, ferramentas: [] }, sugestoes: [] }) })); });
  await esperar();
};
async function abrir() {
  await mostrar();
  await escrever($("textarea")!, "fecha a os do sabor da terra, usei 2 m de tubo, manda o relatório e o boleto para o dia 10");
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await vi.waitFor(async () => { await esperar(); expect($("[data-formulario-fechar]")).not.toBeNull(); }, { timeout: 5000 });
}
const passo = (x: string) => $(`[data-passo-fechar=${x}]`)!;
const caixaDe = (x: string) => $<HTMLInputElement>(`[data-passo-fechar=${x}] input[type=checkbox]`)!;

describe("Chat da Frivo IA: o cartão de fechar a OS", () => {
  it("um cartão com todos os passos, um Confirmar só, e o que falta no próprio passo", async () => {
    await abrir();
    expect([...document.querySelectorAll("[data-passo-fechar]")].map((x) => x.getAttribute("data-passo-fechar"))).toEqual(["materiais", "concluir", "faturar", "nota", "boleto", "relatorio"]);
    expect(document.querySelectorAll("[data-confirmar-proposta]")).toHaveLength(1);
    expect(txt(passo("faturar"))).toContain("R$ 640,00");
    expect(txt(passo("nota"))).toContain("Falta o e-mail do tomador.");
    expect($("[data-passo-fechar=nota] [data-resolver-passo]")!.getAttribute("href")).toBe("/clientes/c1");
    expect(caixaDe("nota").disabled).toBe(true);
    expect(txt(caixa)).toContain("Sem Desfazer: cada passo se corrige na tela dele.");
    expect(acoes).toEqual([]);
  });

  it("Confirmar manda só as escolhas: os passos marcados e o que a pessoa mudou", async () => {
    await abrir();
    await escrever($("[data-material-fechar=p1] input")!, "2,5");
    expect(txt($("[data-valor-fatura]"))).toBe("R$ 662,50");
    await act(async () => { caixaDe("boleto").click(); });
    await clicar("[data-confirmar-proposta]");
    expect(acoes).toEqual([{ token: "selo.assinado", fechamento: { passos: ["materiais", "concluir", "faturar", "relatorio"], materiais: [{ chave: "p1", quantidade: 2.5 }], vencimento: FECHAMENTO.vencimento, parcelas: 1, cobranca: null, contatoIds: ["k1"] } }]);
    expect($("[data-formulario-fechar]")).toBeNull();
    expect(txt($("[data-passo-feito=concluir]"))).toBe("Concluir a OSOS concluída.");
  });

  const COBRANCA = { dataCompetencia: chaveHojeBR(), categoriaId: "k1", formaPagamento: null, contaBancariaId: "b1" };
  const escolher = (sel: string, v: string) => act(async () => { const s = $<HTMLSelectElement>(sel)!; s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); });

  it("parcelamento e forma de pagamento escolhidos no cartão vão no Confirmar", async () => {
    fechamento = { ...FECHAMENTO, cobranca: COBRANCA };
    await abrir();
    await escolher("[data-parcelamento]", "4");
    await escolher("[data-forma-fechar]", "PIX");
    expect(txt(passo("faturar"))).toContain("1º vencimento");
    expect(txt($("[data-plano-fechar]"))).toContain("4 parcelas de R$ 160,00. Última em");
    await clicar("[data-confirmar-proposta]");
    expect(acoes[0].fechamento).toMatchObject({ parcelas: 4, cobranca: { ...COBRANCA, formaPagamento: "PIX" } });
  });

  it("aviso do que foi dito de dois jeitos: aparece em destaque no passo e não impede o Confirmar", async () => {
    fechamento = { ...FECHAMENTO, cobranca: COBRANCA, passos: FECHAMENTO.passos.map((x) => (x.passo === "faturar" ? { ...x, avisos: ["A frase traz mais de um parcelamento. Escolha um."] } : x)) };
    await abrir();
    expect(txt($("[data-passo-fechar=faturar] [data-aviso-passo]"))).toBe("A frase traz mais de um parcelamento. Escolha um.");
    expect($("[data-aviso-passo]")!.className).toContain("text-atencao-texto");
    await clicar("[data-confirmar-proposta]");
    expect(acoes).toHaveLength(1);
  });

  it("boleto sem nota: o aviso no passo diz o líquido, que acompanha o material, e não impede o Confirmar", async () => {
    fechamento = { ...FECHAMENTO, retido: 27.5, passos: FECHAMENTO.passos.map((x) => (x.passo === "boleto" ? { ...x, avisos: ["A nota ainda não foi emitida."] } : x)) };
    await abrir();
    const avisos = () => [...document.querySelectorAll("[data-passo-fechar=boleto] [data-aviso-passo]")].map(txt);
    // 550,00 + 2 × 45,00 - 27,50
    expect(avisos()).toEqual(["A nota ainda não foi emitida.", "O boleto sai pelo líquido: R$ 612,50."]);
    await escrever($("[data-material-fechar=p1] input")!, "3");
    expect(avisos()[1]).toBe("O boleto sai pelo líquido: R$ 657,50.");
    await clicar("[data-confirmar-proposta]");
    expect(acoes[0].fechamento.passos).toContain("boleto");
  });

  it("sem categoria, o aviso fica no passo e nada é enviado", async () => {
    fechamento = { ...FECHAMENTO, cobranca: { ...COBRANCA, categoriaId: "" } };
    await abrir();
    expect(txt(passo("faturar"))).toContain("Informe a categoria.");
    await clicar("[data-confirmar-proposta]");
    expect(acoes).toEqual([]);
  });

  it("as respostas do formulário abrem no cartão e não vão no Confirmar; sem carregar, o aviso leva à aba", async () => {
    fechamento = { ...FECHAMENTO, os: { ...FECHAMENTO.os, id: "os1" } };
    const pergunta = (id: string, texto: string, resposta: string | null, x = {}) => ({ id, texto, resposta, opcoes: null, observacao: null, fotos: [], alerta: false, arquivo: null, ...x });
    const f = (chave: string, x = {}) => ({ chave, nome: "Atendimento", situacao: "EM_ANDAMENTO", arquivado: false, perguntas: [pergunta("a", "Dreno testado", "Sim"), pergunta("b", "Escondida", "x", { oculta: true }), pergunta("c", "Causa", null)], ...x });
    formularios.corpo = { formularios: [f("fat:v1:f1"), f("fat:v1:f2", { arquivado: true })] };
    await abrir(); await esperar();
    expect(document.querySelectorAll("[data-formulario-da-os]")).toHaveLength(1);
    expect(txt($("[data-formulario-da-os]"))).toBe("AtendimentoEm andamento · Respostas (2)");
    await clicar("[data-formulario-da-os] button");
    expect(txt($("[data-respostas-fechar]"))).toBe("1. Dreno testadoSim2. CausaSem resposta");
    await clicar("[data-confirmar-proposta]");
    expect(JSON.stringify(acoes)).not.toContain("Dreno");
  });
  it("formulário que não carrega não impede o cartão", async () => {
    fechamento = { ...FECHAMENTO, os: { ...FECHAMENTO.os, id: "os1" } }; formularios = { status: 403, corpo: { erro: "x" } };
    await abrir(); await esperar();
    expect(txt($("[data-formularios-erro]"))).toBe("Os formulários não carregaram. Abrir formulários");
    expect($("[data-abrir-formularios]")!.getAttribute("href")).toBe("/ordens/os1?aba=formularios");
    expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(false);
  });

  it("campo em branco num passo marcado: o aviso fica no passo e nada é enviado", async () => {
    await abrir();
    await escrever($("[data-material-fechar=p1] input")!, "");
    expect(txt(passo("materiais"))).toContain("Informe a quantidade de Tubo de cobre 1/4.");
    await clicar("[data-confirmar-proposta]");
    expect(acoes).toEqual([]);
    expect(txt($("[data-erro-proposta]"))).toBe("Complete ou desmarque o passo com aviso.");
  });

  it("tudo desmarcado: o Confirmar não se aciona", async () => {
    await abrir();
    for (const x of ["materiais", "concluir"]) await act(async () => { caixaDe(x).click(); });
    expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(true);
  });

  it("um passo que não saiu: o cartão diz o que foi feito, o que faltou e onde continuar", async () => {
    resposta.corpo = { feito: { texto: "OS-1284: 1 passo feito, 1 não saiu.", href: "/ordens/os1", passos: [{ passo: "concluir", situacao: "feito", texto: "OS concluída." }, { passo: "boleto", situacao: "faltou", texto: "O banco não respondeu.", href: "/financeiro/contas-receber" }] } };
    await abrir();
    await clicar("[data-confirmar-proposta]");
    expect(txt($("[data-passo-feito=boleto]"))).toBe("Emitir boleto · Não saiuO banco não respondeu.Abrir");
    expect($("[data-proposta-feita]")!.className).toContain("text-atencao-texto");
    expect($("[data-confirmar-proposta]")).toBeNull();
  });

  it("a conversa reaberta guarda o que foi desmarcado", async () => {
    await abrir();
    await act(async () => { caixaDe("relatorio").click(); }); await esperar();
    act(() => root.unmount()); root = createRoot(caixa);
    await mostrar();
    await vi.waitFor(async () => { await esperar(); expect(caixaDe("relatorio").checked).toBe(false); });
    expect(caixaDe("boleto").checked).toBe(true);
  });
});
