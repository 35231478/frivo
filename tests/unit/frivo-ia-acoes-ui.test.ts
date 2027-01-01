// @vitest-environment happy-dom
/**
 * Frivo IA, Fase 5, num DOM de verdade: o CARTÃO da proposta no chat (nível 2).
 *  - a proposta vem do servidor (nunca do texto do modelo) e aparece com as linhas, os avisos, Confirmar e Cancelar;
 *  - nada é gravado antes do Confirmar; o Confirmar manda só o selo para /api/ia/acoes e mostra o que foi feito;
 *  - Cancelar não chama o servidor; erro do servidor volta no cartão, que continua com os botões;
 *  - sem conexão, o Confirmar espera a conexão voltar (o cartão avisa e não trava a conversa);
 *  - proposta vencida ou já confirmada fecha o cartão com o motivo; o desfecho volta no histórico e na conversa guardada;
 *  - sem cara de IA nos textos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { ModulosProvider } from "@/components/providers/modulos-provider";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const PROPOSTA = {
  tipo: "criar_os", titulo: "Nova OS", token: "selo.assinado",
  linhas: ["Cliente: Padaria Pão Quente", "Local: Loja Centro", "Serviço: Ar da loja pingando", "Quem executa: Rafael Souza", "Quando: 23/12 às 10:00", "Prioridade: Normal"],
  avisos: ["Rafael Souza já tem 1 visita em 23/12: 08:00."],
};

let proposta: Record<string, unknown> = PROPOSTA;
let caixa: HTMLDivElement; let root: Root;
let acao: { status: number; corpo: unknown } | "falha";
const chamadas: { url: string; corpo: any }[] = [];
beforeEach(() => {
  window.sessionStorage.clear();
  chamadas.length = 0;
  proposta = PROPOSTA;
  acao = { status: 200, corpo: { feito: { texto: "OS-1260 aberta.", href: "/ordens/os1" } } };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, corpo: init.body ? JSON.parse(String(init.body)) : null });
    if (url === "/api/ia/acoes") {
      if (acao === "falha") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(acao.corpo), { status: acao.status, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ resposta: "Preparei a OS abaixo. Confira e confirme.", ferramentas: ["preparar_os"], listas: [], propostas: [proposta] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => {
  act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = "";
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar() {
  await act(async () => {
    root.render(createElement(ModulosProvider, { desligados: [], children:
      createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children:
        createElement(ConversaFrivoIA, { pagina: true, guardarEm: "frivo-ia:u1", estado: { disponivel: true, ferramentas: ["preparar_os"] }, sugestoes: [] }) }) }));
  });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function perguntar(p = "Abre uma OS para a Padaria, ar pingando, com o Rafael amanhã às 10h") {
  const campo = $<HTMLTextAreaElement>("textarea")!;
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(campo, p);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { $<HTMLFormElement>("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await esperar();
}
const clicar = async (sel: string) => { await act(async () => { $<HTMLButtonElement>(sel)!.click(); }); await esperar(); };

describe("Chat da Frivo IA: proposta com confirmação na tela", () => {
  it("despesa da OS: com a foto obrigatória, o Confirmar espera o cupom e manda a foto junto do selo", async () => {
    proposta = { ...PROPOSTA, tipo: "despesa_os", titulo: "Despesa da OS", linhas: ["OS: OS-1260", "Valor: R$ 45,00"], avisos: [], comprovante: "obrigatorio" };
    await montar();
    await perguntar("Lança 45 de estacionamento na OS-1260");
    expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(true);
    expect(txt($("[data-proposta-ia]"))).toContain("Anexar foto do cupom (obrigatória)");
    const campo = $<HTMLInputElement>("[data-anexar-comprovante]")!;
    const foto = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])], "cupom.png", { type: "image/png" });
    Object.defineProperty(campo, "files", { value: [foto], configurable: true });
    await act(async () => { campo.dispatchEvent(new Event("change", { bubbles: true })); });
    await vi.waitFor(() => expect($("[data-comprovante-anexado]")).not.toBeNull());
    expect(txt($("[data-comprovante-anexado]"))).toContain("cupom.png");
    await clicar("[data-confirmar-proposta]");
    const envio = chamadas.find((c) => c.url === "/api/ia/acoes")!;
    expect(envio.corpo).toEqual({ token: "selo.assinado", comprovante: expect.stringMatching(/^data:image\/png;base64,/) });
    // A foto não fica na conversa guardada
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain("base64");
  });

  it("extrato: o cartão pede o OFX, recusa outro arquivo e manda o do banco com o nome", async () => {
    proposta = { ...PROPOSTA, tipo: "importar_extrato", titulo: "Importar extrato", linhas: ["Conta: Itaú movimento"], avisos: [], comprovante: "obrigatorio", arquivo: "ofx" };
    await montar();
    await perguntar("importa o extrato do Itaú");
    expect(txt($("[data-proposta-ia]"))).toContain("Escolher arquivo OFX");
    const campo = $<HTMLInputElement>("[data-anexar-comprovante]")!;
    expect(campo.accept).toBe(".ofx");
    const escolher = async (nome: string) => {
      Object.defineProperty(campo, "files", { value: [new File(["OFXHEADER:100"], nome)], configurable: true });
      await act(async () => { campo.dispatchEvent(new Event("change", { bubbles: true })); });
      await esperar();
    };
    await escolher("extrato.pdf");
    expect(txt($("[data-proposta-ia]"))).toContain("Escolha o arquivo OFX do banco.");
    expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(true);
    await escolher("itau.ofx");
    await vi.waitFor(() => expect($("[data-comprovante-anexado]")).not.toBeNull());
    await clicar("[data-confirmar-proposta]");
    expect(chamadas.find((c) => c.url === "/api/ia/acoes")!.corpo).toEqual({ token: "selo.assinado", comprovante: `data:application/x-ofx;base64,${btoa("OFXHEADER:100")}`, arquivoNome: "itau.ofx" });
  });

  it("comprovante da conta: aceita PDF ou imagem", async () => {
    proposta = { ...PROPOSTA, tipo: "anexar_pagar", titulo: "Anexar comprovante", linhas: ["Conta: CP-12, Enel"], avisos: [], comprovante: "obrigatorio", arquivo: "documento" };
    await montar();
    await perguntar("anexa esse comprovante na conta da Enel");
    expect(txt($("[data-proposta-ia]"))).toContain("Anexar comprovante");
    expect($<HTMLInputElement>("[data-anexar-comprovante]")!.accept).toBe("image/*,application/pdf");
    expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(true);
  });

  it("com a foto opcional, confirma sem ela", async () => {
    proposta = { ...PROPOSTA, tipo: "despesa_os", titulo: "Despesa da OS", comprovante: "opcional" };
    await montar();
    await perguntar("Lança 45 de estacionamento na OS-1260");
    expect(txt($("[data-proposta-ia]"))).not.toContain("obrigatória");
    await clicar("[data-confirmar-proposta]");
    expect(chamadas.find((c) => c.url === "/api/ia/acoes")!.corpo).toEqual({ token: "selo.assinado" });
  });

  it("o cartão com as linhas e o aviso; Confirmar manda só o selo e mostra o que foi feito", async () => {
    await montar();
    await perguntar();
    const cartao = $("[data-proposta-ia='criar_os']")!;
    expect(txt(cartao)).toContain("Nova OS");
    expect(txt(cartao)).toContain("Quem executa: Rafael Souza");
    expect(txt($("[data-aviso-proposta]"))).toBe("Rafael Souza já tem 1 visita em 23/12: 08:00.");
    expect(txt(cartao)).toContain("Nada é gravado antes do Confirmar.");
    expect(chamadas.filter((c) => c.url === "/api/ia/acoes")).toHaveLength(0);

    await clicar("[data-confirmar-proposta]");
    const feita = chamadas.filter((c) => c.url === "/api/ia/acoes");
    expect(feita).toEqual([{ url: "/api/ia/acoes", corpo: { token: "selo.assinado" } }]);
    expect(txt($("[data-proposta-feita] [data-feito-texto]"))).toBe("OS-1260 aberta.");
    expect($<HTMLAnchorElement>("[data-abrir-feito]")!.getAttribute("href")).toBe("/ordens/os1");
    expect($("[data-confirmar-proposta]")).toBeNull();

    // O desfecho vai no histórico da próxima pergunta (sem o selo) e fica na conversa guardada
    await perguntar("E agora?");
    const historico = chamadas.filter((c) => c.url === "/api/ia/chat").at(-1)!.corpo.historico;
    expect(historico[1].texto).toContain("[Nova OS: confirmado na tela. OS-1260 aberta.]");
    expect(JSON.stringify(historico)).not.toContain("selo.assinado");
    const guardada = JSON.parse(window.sessionStorage.getItem("frivo-ia:u1")!);
    expect(guardada[1].propostas[0].desfecho).toEqual({ situacao: "feita", feito: { texto: "OS-1260 aberta.", href: "/ordens/os1" } });
  });

  describe("o que muda e o Desfazer", () => {
    const VENCIMENTO = { ...PROPOSTA, tipo: "vencimento_pagar", titulo: "Alterar vencimento", linhas: ["Conta: CP-12, Enel", "Vencimento: 22/12/2026 (antes: 15/12/2026)"], avisos: [] };
    const FEITO = { texto: "Vencimento da CP-12 alterado para 22/12/2026.", href: "/financeiro/contas-pagar?conta=p2" };
    const comVolta = (ate = Date.now() + 30 * 60_000) => ({ status: 200, corpo: { feito: { ...FEITO, desfazer: { token: "selo.da.volta", texto: "A CP-12 volta ao vencimento 15/12/2026.", ate } } } });
    const acoes = () => chamadas.filter((c) => c.url === "/api/ia/acoes").map((c) => c.corpo);
    async function confirmada() {
      proposta = VENCIMENTO;
      await montar();
      await perguntar("Muda o vencimento da Enel para dia 22");
      await clicar("[data-confirmar-proposta]");
    }

    it("mostra o valor de antes riscado e o novo ao lado; a linha que não muda fica como era", async () => {
      proposta = VENCIMENTO;
      await montar();
      await perguntar("Muda o vencimento da Enel para dia 22");
      const m = $("[data-mudanca]")!;
      expect(txt(m)).toBe("Vencimento: 15/12/202622/12/2026");
      expect(txt(m.querySelector(".line-through"))).toBe("15/12/2026");
      expect(m.querySelector("svg")!.getAttribute("aria-label")).toBe("para");
      expect(caixa.querySelectorAll("[data-mudanca]")).toHaveLength(1);
      expect(txt($("[data-proposta-ia]"))).toContain("Conta: CP-12, Enel");
      expect($("[data-sem-desfazer]")).toBeNull();
    });

    it("sem volta: o cartão avisa antes do Confirmar, e nenhum Desfazer aparece depois", async () => {
      proposta = { ...PROPOSTA, tipo: "enviar_boleto", titulo: "Enviar boleto por e-mail" };
      await montar();
      await perguntar("Manda o boleto");
      expect(txt($("[data-sem-desfazer]"))).toBe("Sem Desfazer: e-mail enviado não volta.");
      await clicar("[data-confirmar-proposta]");
      expect($("[data-desfazer]")).toBeNull();
    });

    it("Desfazer pede confirmação com a frase do que volta, manda só o selo dele e fica no histórico", async () => {
      acao = comVolta();
      await confirmada();
      expect(acoes()).toHaveLength(1);
      await clicar("[data-desfazer]");
      expect(txt($("[data-confirma-desfazer]"))).toContain("A CP-12 volta ao vencimento 15/12/2026.");
      expect(acoes()).toHaveLength(1);
      acao = { status: 200, corpo: { feito: { texto: "CP-12 de volta ao vencimento 15/12/2026.", href: FEITO.href } } };
      await clicar("[data-confirmar-desfazer]");
      expect(acoes()).toEqual([{ token: "selo.assinado" }, { token: "selo.da.volta" }]);
      expect(txt($("[data-desfeito]"))).toBe("CP-12 de volta ao vencimento 15/12/2026.");
      expect($("[data-desfazer]")).toBeNull();
      await perguntar("E agora?");
      const historico = chamadas.filter((c) => c.url === "/api/ia/chat").at(-1)!.corpo.historico;
      expect(historico[1].texto).toContain("[Alterar vencimento: confirmado na tela. Vencimento da CP-12 alterado para 22/12/2026. Depois, desfeito: CP-12 de volta ao vencimento 15/12/2026.]");
      expect(JSON.stringify(historico)).not.toContain("selo.da.volta");
    });

    it("Manter fecha sem chamar o servidor; o botão continua lá", async () => {
      acao = comVolta();
      await confirmada();
      await clicar("[data-desfazer]");
      await act(async () => { [...caixa.querySelectorAll<HTMLButtonElement>("[data-confirma-desfazer] button")].find((b) => txt(b) === "Manter")!.click(); });
      expect($("[data-confirma-desfazer]")).toBeNull();
      expect($("[data-desfazer]")).not.toBeNull();
      expect(acoes()).toHaveLength(1);
    });

    it("o registro mudou depois: o motivo aparece e o botão sai; a queda da conexão deixa tentar de novo", async () => {
      acao = comVolta();
      await confirmada();
      await clicar("[data-desfazer]");
      acao = "falha";
      await clicar("[data-confirmar-desfazer]");
      expect(txt($("[data-erro-desfazer]"))).toContain("Sem conexão.");
      expect($("[data-confirmar-desfazer]")).not.toBeNull();
      acao = { status: 409, corpo: { erro: "O registro mudou depois da confirmação. Confira na tela antes de desfazer." } };
      await clicar("[data-confirmar-desfazer]");
      expect(txt($("[data-erro-desfazer]"))).toContain("O registro mudou depois");
      expect($("[data-confirmar-desfazer]")).toBeNull();
      expect($("[data-desfazer]")).toBeNull();
      expect(txt($("[data-feito-texto]"))).toBe(FEITO.texto);
    });

    it("passou do prazo: o botão não aparece", async () => {
      acao = comVolta(Date.now() - 1000);
      await confirmada();
      expect(txt($("[data-feito-texto]"))).toBe(FEITO.texto);
      expect($("[data-desfazer]")).toBeNull();
    });
  });

  describe("a caixa de avisar o cliente", () => {
    const VISITA = { ...PROPOSTA, tipo: "agendar_visita", titulo: "Agendar visita", avisos: [], linhas: ["OS: OS-301, Santa Clara", "Quando: 18/12 às 09:00 (antes: 16/12 às 09:00)"] };
    const enviado = () => chamadas.find((c) => c.url === "/api/ia/acoes")!.corpo;
    it("começa desmarcada, com o destinatário à vista, e o Confirmar não pede o aviso", async () => {
      proposta = { ...VISITA, caixa: { rotulo: "Avisar o cliente por e-mail", detalhe: "contato@santaclara.exemplo" } };
      await montar(); await perguntar("passa a Santa Clara pra sexta");
      expect($<HTMLInputElement>("[data-avisar-cliente]")!.checked).toBe(false);
      expect(txt($("[data-caixa-do-cartao]"))).toBe("Avisar o cliente por e-mailPara: contato@santaclara.exemplo");
      await clicar("[data-confirmar-proposta]");
      expect(enviado()).toEqual({ token: "selo.assinado" });
    });
    it("marcada, vai junto do selo", async () => {
      proposta = { ...VISITA, caixa: { rotulo: "Avisar o cliente por e-mail", detalhe: "contato@santaclara.exemplo" } };
      await montar(); await perguntar("passa a Santa Clara pra sexta");
      await clicar("[data-avisar-cliente]"); await clicar("[data-confirmar-proposta]");
      expect(enviado()).toEqual({ token: "selo.assinado", caixa: true });
    });
    it("sem como enviar: a caixa fica travada, com o motivo", async () => {
      proposta = { ...VISITA, caixa: { rotulo: "Avisar o cliente por e-mail", motivo: "O cliente não tem e-mail no cadastro." } };
      await montar(); await perguntar("passa a Santa Clara pra sexta");
      expect($<HTMLInputElement>("[data-avisar-cliente]")!.disabled).toBe(true);
      expect(txt($("[data-caixa-do-cartao]"))).toContain("O cliente não tem e-mail no cadastro.");
    });
  });

  it("Cancelar não chama o servidor", async () => {
    await montar();
    await perguntar();
    await clicar("[data-cancelar-proposta]");
    expect(txt($("[data-proposta-cancelada]"))).toBe("Cancelado. Nada foi gravado.");
    expect(chamadas.filter((c) => c.url === "/api/ia/acoes")).toHaveLength(0);
  });

  it("erro do servidor volta no cartão, que continua com o Confirmar", async () => {
    acao = { status: 400, corpo: { erro: "Um ou mais técnicos são inválidos ou estão inativos." } };
    await montar();
    await perguntar();
    await clicar("[data-confirmar-proposta]");
    expect(txt($("[data-erro-proposta]"))).toBe("Um ou mais técnicos são inválidos ou estão inativos.");
    expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(false);
  });

  it("sem conexão: o cartão avisa e o Confirmar espera a conexão voltar; a queda no meio do envio não trava", async () => {
    await montar();
    await perguntar();
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    expect(txt($("[data-proposta-offline]"))).toBe("Sem conexão. Confirme quando a conexão voltar.");
    expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(true);
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect($("[data-proposta-offline]")).toBeNull();
    acao = "falha";
    await clicar("[data-confirmar-proposta]");
    expect(txt($("[data-erro-proposta]"))).toBe("Sem conexão. Confirme quando a conexão voltar.");
    expect($<HTMLButtonElement>("[data-confirmar-proposta]")!.disabled).toBe(false);
    expect($<HTMLTextAreaElement>("textarea")!.disabled).toBe(false);
  });

  it("vencida ou já confirmada: o cartão fecha com o motivo", async () => {
    acao = { status: 410, corpo: { erro: "Esta proposta venceu. Peça de novo no chat para conferir os dados atuais.", vencida: true } };
    await montar();
    await perguntar();
    await clicar("[data-confirmar-proposta]");
    expect(txt($("[data-proposta-encerrada]"))).toBe("Esta proposta venceu. Peça de novo no chat para conferir os dados atuais.");
    expect($("[data-confirmar-proposta]")).toBeNull();
  });

  it("proposta torta na resposta não vira cartão (sem selo, sem linhas)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ resposta: "Feito.", listas: [], propostas: [{ tipo: "criar_os", titulo: "Nova OS", linhas: ["x"] }, { tipo: "apagar_tudo", titulo: "x", linhas: ["x"], avisos: [], token: "a.b" }] }), { status: 200 })));
    await montar();
    await perguntar();
    expect($("[data-proposta-ia]")).toBeNull();
  });

  it("sem cara de IA nos textos do cartão", async () => {
    await montar();
    await perguntar();
    const t = txt($("[data-proposta-ia]"));
    expect(t).not.toMatch(/você|Olá|Vamos|Clique aqui|!/);
  });
});
