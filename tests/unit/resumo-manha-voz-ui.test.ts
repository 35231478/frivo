// @vitest-environment happy-dom
/**
 * Frivo IA, Fase 9: a TELA. Dados fictícios; nenhuma mensagem sai (o fetch é falso).
 *  - a pergunta por voz na conversa: o microfone só aparece com o ditado do aparelho; ao parar de falar, a pergunta
 *    vai sozinha; a resposta é lida em voz alta (o começo) e dá para parar; a pergunta digitada não é lida;
 *  - Meu perfil › Preferências › Resumo da manhã: desligado por padrão, a prévia em até 8 linhas, o aviso do canal que
 *    a empresa não tem, o celular só no WhatsApp, e o Salvar manda a escolha.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { ResumoManha, avisoDoCanal } from "@/components/perfil/resumo-manha";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/** O reconhecimento de voz falso: o teste "fala" e "para" */
class ReconhecedorFalso {
  static ultimo: ReconhecedorFalso | null = null;
  lang = ""; interimResults = false; continuous = false;
  onresult: ((e: any) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: any) => void) | null = null;
  constructor() { ReconhecedorFalso.ultimo = this; }
  start() {}
  stop() { this.onend?.(); }
  falar(t: string) { this.onresult?.({ results: [[{ transcript: t }]] }); }
}
const falas: string[] = [];
class FalaFalsa { text: string; lang = ""; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } }

let caixa: HTMLDivElement; let root: Root;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostaPerfil: unknown;
beforeEach(() => {
  window.sessionStorage.clear();
  chamadas.length = 0; falas.length = 0; ReconhecedorFalso.ultimo = null;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: init.method ?? "GET", corpo: init.body ? JSON.parse(String(init.body)) : null });
    const corpo = url === "/api/perfil/resumo-manha"
      ? (init.method === "PUT" ? { ok: true, config: { ...JSON.parse(String(init.body)), ultimo: null } } : respostaPerfil)
      : { resposta: "**Hoje** há 3 OS atrasadas. A mais antiga é a OS-1003.", listas: [] };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => {
  act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = "";
  delete (window as any).SpeechRecognition; delete (window as any).webkitSpeechRecognition;
  delete (window as any).speechSynthesis; delete (window as any).SpeechSynthesisUtterance;
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

function ligarVoz({ fala = true } = {}) {
  (window as any).webkitSpeechRecognition = ReconhecedorFalso;
  if (fala) {
    (window as any).SpeechSynthesisUtterance = FalaFalsa;
    (window as any).speechSynthesis = { speak: (u: FalaFalsa) => { falas.push(u.text); }, cancel: vi.fn() };
  }
}
const pagina = () => createElement(ModulosProvider, { desligados: [], children:
  createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children:
    createElement(ConversaFrivoIA, { pagina: true, estado: { disponivel: true, ferramentas: [] }, sugestoes: [] }) }) });
async function conversa() {
  await act(async () => { root.render(pagina()); });
  await esperar();
}
const perguntas = () => chamadas.filter((c) => c.url === "/api/ia/chat").map((c) => c.corpo.pergunta);

describe("pergunta por voz na conversa da Frivo IA", () => {
  it("a página que vem pronta do servidor abre sem erro e ganha o microfone no navegador", async () => {
    // O servidor não conhece o reconhecimento de voz: o HTML sai sem o botão
    const html = renderToString(pagina());
    expect(html).not.toContain("data-perguntar-voz");
    ligarVoz();
    act(() => root.unmount());
    caixa.innerHTML = html;
    const erros: string[] = [];
    await act(async () => { root = hydrateRoot(caixa, pagina(), { onRecoverableError: (e) => { erros.push(String(e)); } }); });
    await esperar();
    expect(erros).toEqual([]);
    expect($("[data-perguntar-voz]")).toBeTruthy();
  });

  it("o campo da pergunta não corta a 390: texto de exemplo curto; a dica do Enter só na tela larga", async () => {
    const original = window.matchMedia;
    const comLargura = (larga: boolean) => { (window as any).matchMedia = (q: string) => ({ matches: larga && q.includes("min-width"), addEventListener: vi.fn(), removeEventListener: vi.fn() }); };
    try {
      comLargura(false);
      await conversa();
      expect(($("textarea") as HTMLTextAreaElement).placeholder).toBe("Pergunte algo…");
      act(() => root.unmount());
      caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
      comLargura(true);
      await conversa();
      expect(($("textarea") as HTMLTextAreaElement).placeholder).toBe("Pergunte algo… (Enter envia)");
    } finally {
      (window as any).matchMedia = original;
    }
  });

  it("sem o ditado do aparelho: nenhum microfone (o campo segue no teclado)", async () => {
    await conversa();
    expect($("[data-perguntar-voz]")).toBeNull();
  });

  it("fala, para, a pergunta vai sozinha e a resposta é lida em voz alta, sem marcação; dá para parar a leitura", async () => {
    ligarVoz();
    await conversa();
    const mic = $("[data-perguntar-voz]")!;
    expect(mic.getAttribute("aria-label")).toBe("Perguntar por voz");
    await clicar(mic);
    expect(ReconhecedorFalso.ultimo?.lang).toBe("pt-BR");
    expect(txt($("[data-voz-estado]"))).toBe("Ouvindo. Ao parar de falar, a pergunta é enviada.");
    await act(async () => { ReconhecedorFalso.ultimo!.falar("quantas OS estão atrasadas"); });
    expect($<HTMLTextAreaElement>("textarea")!.value).toBe("quantas OS estão atrasadas");
    await act(async () => { ReconhecedorFalso.ultimo!.stop(); });
    await esperar();
    expect(perguntas()).toEqual(["quantas OS estão atrasadas"]);
    expect(falas).toEqual(["Hoje há 3 OS atrasadas. A mais antiga é a OS-1003."]);
    const parar = $("[data-parar-leitura]")!;
    expect(parar.getAttribute("aria-label")).toBe("Parar a leitura");
    await clicar(parar);
    expect((window as any).speechSynthesis.cancel).toHaveBeenCalled();
    expect($("[data-parar-leitura]")).toBeNull();
    expect($("[data-perguntar-voz]")).not.toBeNull();
  });

  it("a pergunta digitada não é lida em voz alta", async () => {
    ligarVoz();
    await conversa();
    const campo = $<HTMLTextAreaElement>("textarea")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(campo, "quanto recebi ontem"); campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { campo.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await esperar();
    expect(perguntas()).toEqual(["quanto recebi ontem"]);
    expect(falas).toEqual([]);
  });

  it("ditado sem nada falado: nada é enviado", async () => {
    ligarVoz();
    await conversa();
    await clicar($("[data-perguntar-voz]"));
    await act(async () => { ReconhecedorFalso.ultimo!.stop(); });
    await esperar();
    expect(perguntas()).toEqual([]);
  });

  it("microfone bloqueado: o aviso diz o que fazer", async () => {
    ligarVoz();
    await conversa();
    await clicar($("[data-perguntar-voz]"));
    await act(async () => { ReconhecedorFalso.ultimo!.onerror?.({ error: "not-allowed" }); ReconhecedorFalso.ultimo!.onend?.(); });
    await esperar();
    expect(txt($("[data-voz-estado]"))).toBe("Libere o microfone para ditar.");
  });
});

describe("Meu perfil › Resumo da manhã", () => {
  const PREVIA = [
    "Resumo da manhã · Clima Fictícia · ter, 22/12",
    "Ontem: 5 OS concluídas, 3 OS abertas, R$ 4.280,50 recebidos.",
    "Hoje: 9 visitas com 4 técnicos.",
    "Dinheiro: R$ 12.450,00 vencidos.",
    "Risco: 2 OS atrasadas.",
    "1. Resolver a OS-1042 de Hotel Fictício, 6 dias atrasada.",
    "2. Cobrar Padaria Fictícia: R$ 3.200,00 vencidos há 20 dias.",
    "3. Renovar 1 contrato vencendo.",
  ];
  async function preferencias(extra: Record<string, unknown> = {}) {
    respostaPerfil = { pronto: true, disponivel: true, config: { ativo: false, canal: "email", hora: 7, telefone: null, ultimo: null }, previa: PREVIA, canais: { email: true, whatsapp: "sem_modelo" }, ...extra };
    await act(async () => { root.render(createElement(ResumoManha, { key: JSON.stringify(respostaPerfil), telefonePerfil: "11988887777" })); });
    await esperar();
  }

  it("desligado por padrão, com a prévia de hoje em até 8 linhas", async () => {
    await preferencias();
    expect($<HTMLInputElement>("[data-resumo-manha] input[type=checkbox], [data-resumo-manha] [role=switch]")).not.toBeNull();
    expect($<HTMLSelectElement>("[data-resumo-canal]")!.disabled).toBe(true);
    expect($$("[data-resumo-linha]").map(txt)).toEqual(PREVIA);
    expect($("[data-resumo-aviso]")).toBeNull();
  });

  it("ligado no WhatsApp: o celular aparece (o do perfil), o aviso do modelo que falta, e o Salvar manda a escolha", async () => {
    await preferencias({ config: { ativo: true, canal: "whatsapp", hora: 6, telefone: null, ultimo: { dia: "2026-12-21", situacao: "FALHOU", erro: "Falta o modelo" } } });
    expect($<HTMLInputElement>("[data-resumo-telefone]")!.value).toBe("11988887777");
    expect(txt($("[data-resumo-aviso]"))).toBe("Falta cadastrar o modelo resumo_da_manha, aprovado na Meta, em Configurações › WhatsApp.");
    expect(txt($("[data-resumo-ultimo]"))).toBe("Último: 21/12/2026, não saiu (Falta o modelo)");
    await clicar($("[data-resumo-salvar]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.corpo).toEqual({ ativo: true, canal: "whatsapp", hora: 6, telefone: "11988887777" });
  });

  it("indisponível: sem o SQL ou para quem não é gestor", async () => {
    await preferencias({ pronto: false, disponivel: false });
    expect(txt($("[data-resumo-indisponivel]"))).toBe("O resumo da manhã ainda não está disponível nesta empresa.");
    await preferencias({ pronto: true, disponivel: false });
    expect(txt($("[data-resumo-indisponivel]"))).toBe("O resumo da manhã é para gestores, com a Frivo IA ligada.");
  });

  it("o aviso de cada canal que a empresa não tem", () => {
    expect(avisoDoCanal("email", { email: false, whatsapp: "ok" })).toBe("O e-mail da empresa não está configurado. Ajuste em Configurações › E-mail.");
    expect(avisoDoCanal("whatsapp", { email: true, whatsapp: "sem_conta" })).toBe("O WhatsApp da empresa não está conectado. Ajuste em Configurações › WhatsApp.");
    expect(avisoDoCanal("whatsapp", { email: true, whatsapp: "ok" })).toBeNull();
  });
});
