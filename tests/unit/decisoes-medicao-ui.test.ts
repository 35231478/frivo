// @vitest-environment happy-dom
/**
 * Decisões D7, D8 e D9 nas ações da ficha da medição, num DOM de verdade (happy-dom), API simulada.
 *
 *  - D7: aguardando aprovação, "Informar recebimento" fica indisponível e a tela diz por quê; depois da
 *    aprovação (e na fatura avulsa) o botão abre o painel de pagamento como antes;
 *  - D8: no rascunho, "Copiar link" só copia: nenhuma chamada ao servidor, o aviso diz que segue em rascunho;
 *    enviar para aprovação continua pelos botões de envio;
 *  - D9: o rascunho tem "Excluir" com confirmação (DELETE na rota); com conta ou nota o botão fica
 *    indisponível e a tela orienta a cancelar; o erro do servidor fica na tela; sem Financeiro › medições
 *    o botão não aparece.
 * Ajustes do Faturar o mês (ponto 4): o próximo passo é o botão e o resto fica no "Mais opções" (em portal); a montagem
 * já abre o menu, e as buscas olham a página inteira.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_PAGAMENTO_ANTES_DA_APROVACAO } from "@/lib/faturamento/fatura";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {} }) }));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][], confirmar: vi.fn(async (_o?: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
  confirmar: avisos.confirmar,
}));

let root: Root;
let caixa: HTMLDivElement;
let resposta: { status: number; corpo: unknown };
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const copiado = vi.fn(async (_t: string) => {});

beforeEach(() => {
  chamadas.length = 0; avisos.lista.length = 0;
  avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true);
  nav.refresh.mockClear(); nav.push.mockClear(); copiado.mockClear();
  resposta = { status: 200, corpo: { ok: true } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: String(init.method ?? "GET"), corpo: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.stubGlobal("navigator", { clipboard: { writeText: copiado } });
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(props: Record<string, unknown> = {}, permissoes: Permissoes = permissoesTotais()) {
  const { MedicaoAcoes } = await import("@/components/medicao/medicao-acoes");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const acoes = createElement(MedicaoAcoes, { medicaoId: "m1", numero: "MED-2026-0042", tokenPublico: "tok", status: "RASCUNHO", ...props } as any);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: acoes })); });
  await act(async () => {});
  // O "Mais opções" aberto: as ações fora do próximo passo ficam à vista
  const mais = document.querySelector<HTMLElement>("[data-mais-acoes]");
  if (mais) await act(async () => { mais.click(); });
}
const desmontar = () => { act(() => root.unmount()); caixa.remove(); };

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const indisponivel = (el: Element | null) => !!el?.hasAttribute("data-desabilitado");
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/* ───────── D7 ───────── */

describe("D7: pagamento só depois da aprovação", () => {
  it("aguardando aprovação: botão indisponível, com o motivo visível na tela", async () => {
    await montar({ status: "AGUARDANDO_APROVACAO" });
    expect($("[data-registrar-pagamento]")).toBeNull();
    const b = $<HTMLElement>("[data-pagamento-indisponivel]")!;
    expect(indisponivel(b)).toBe(true);
    expect(b.title).toBe(MSG_PAGAMENTO_ANTES_DA_APROVACAO);
    expect(txt($("[data-motivo-pagamento]"))).toBe(MSG_PAGAMENTO_ANTES_DA_APROVACAO);
    await clicar(b);
    expect(chamadas).toEqual([]);
    expect(txt(caixa)).not.toContain("Confirmar recebimento");
  });

  it("o rascunho nem oferece o pagamento", async () => {
    await montar({ status: "RASCUNHO" });
    expect($("[data-registrar-pagamento]")).toBeNull();
    expect($("[data-pagamento-indisponivel]")).toBeNull();
  });

  it("depois da aprovação (e na fatura avulsa) o pagamento abre e confirma como antes", async () => {
    for (const status of ["AGUARDANDO_PC", "PC_RECEBIDO", "NF_EMITIDA", "BOLETO_GERADO"]) {
      await montar({ status });
      expect($("[data-registrar-pagamento]"), status).not.toBeNull();
      expect($("[data-pagamento-indisponivel]"), status).toBeNull();
      expect($("[data-motivo-pagamento]"), status).toBeNull();
      desmontar();
    }
    await montar({ status: "PC_RECEBIDO", avulsa: true });
    await clicar($("[data-registrar-pagamento]"));
    const confirmar = [...caixa.querySelectorAll("button")].find((b) => txt(b).includes("Confirmar recebimento"))!;
    await clicar(confirmar);
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/medicoes/m1/acao", metodo: "POST", corpo: { acao: "REGISTRAR_PAGAMENTO" } });
    expect(avisos.lista.at(-1)).toEqual(["Pagamento registrado: fatura quitada.", "sucesso"]);
  });
});

/* ───────── D8 ───────── */

describe("D8: copiar o link do rascunho só copia", () => {
  it("nenhuma chamada ao servidor; o link vai para a área de transferência e o aviso diz que segue em rascunho", async () => {
    await montar({ status: "RASCUNHO" });
    await clicar($("[data-copiar-link-rascunho]"));
    expect(chamadas).toEqual([]);
    expect(copiado).toHaveBeenCalledWith(expect.stringContaining("/medicao/tok"));
    expect(avisos.lista).toEqual([["Link copiado. A fatura segue em rascunho.", "sucesso"]]);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("enviar para aprovação continua pela ação própria (ENVIAR)", async () => {
    resposta = { status: 200, corpo: { ok: true, mailtoUrl: "mailto:contas@hsc.com" } };
    await montar({ status: "RASCUNHO" });
    const href = Object.getOwnPropertyDescriptor(window, "location");
    try {
      Object.defineProperty(window, "location", { configurable: true, value: { origin: "http://localhost", href: "" } });
      await clicar($("[data-enviar-email]"));
    } finally {
      if (href) Object.defineProperty(window, "location", href);
    }
    expect(chamadas).toEqual([{ url: "/api/medicoes/m1/acao", metodo: "POST", corpo: { acao: "ENVIAR", canal: "email" } }]);
    expect(avisos.lista).toEqual([["Fatura enviada para aprovação.", "sucesso"]]);
  });
});

/* ───────── D9 ───────── */

describe("D9: excluir o rascunho", () => {
  it("pergunta antes e, confirmado, chama o DELETE e volta para a lista", async () => {
    await montar({ status: "RASCUNHO" });
    await clicar($("[data-excluir-medicao]"));
    const o = avisos.confirmar.mock.calls[0][0] as { titulo: string; mensagem: string; confirmarTexto: string; perigo?: boolean };
    expect(o.titulo).toBe("Excluir o rascunho MED-2026-0042?");
    expect(o.mensagem).toBe("A fatura e os itens dela são apagados. Nada mais muda.");
    expect([o.confirmarTexto, o.perigo]).toEqual(["Excluir", true]);
    expect(chamadas).toEqual([{ url: "/api/medicoes/m1", metodo: "DELETE", corpo: null }]);
    expect(avisos.lista).toEqual([["Rascunho excluído.", "sucesso"]]);
    expect(nav.push).toHaveBeenCalledWith("/financeiro/faturas");
  });

  it("recusar a confirmação não chama o servidor", async () => {
    avisos.confirmar.mockImplementation(async () => false);
    await montar({ status: "RASCUNHO" });
    await clicar($("[data-excluir-medicao]"));
    expect(chamadas).toEqual([]);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("com conta ou nota: botão indisponível e a tela orienta a cancelar", async () => {
    const motivo = "Esta medição já gerou conta a receber. Cancele em vez de excluir.";
    await montar({ status: "RASCUNHO", motivoNaoExcluir: motivo });
    const b = $<HTMLElement>("[data-excluir-medicao]")!;
    expect([indisponivel(b), b.title]).toEqual([true, motivo]);
    expect(txt($("[data-motivo-nao-excluir]"))).toBe(motivo);
    expect($("[data-cancelar-medicao]")).not.toBeNull(); // o caminho que a tela indica
    await clicar(b);
    expect(chamadas).toEqual([]);
  });

  it("a recusa do servidor fica na tela, sem toast e sem sair da ficha", async () => {
    resposta = { status: 409, corpo: { erro: "Esta medição já tem nota fiscal. Cancele em vez de excluir." } };
    await montar({ status: "RASCUNHO" });
    await clicar($("[data-excluir-medicao]"));
    expect(txt(caixa)).toContain("Esta medição já tem nota fiscal. Cancele em vez de excluir.");
    expect(avisos.lista).toEqual([]);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("FIN-45: o rascunho que se exclui mostra só Excluir (sem Cancelar ao lado); os botões de envio sem abreviação", async () => {
    await montar({ status: "RASCUNHO" });
    expect($("[data-excluir-medicao]")).not.toBeNull();
    expect($("[data-cancelar-medicao]")).toBeNull();
    expect(txt($("[data-enviar-email]"))).toBe("Enviar por e-mail");
    expect(txt($("[data-enviar-whatsapp]"))).toBe("Enviar por WhatsApp");
  });

  it("só no rascunho, e só para quem tem Financeiro › medições", async () => {
    for (const status of ["AGUARDANDO_APROVACAO", "PC_RECEBIDO", "PAGO", "CANCELADA"]) {
      await montar({ status });
      expect($("[data-excluir-medicao]"), status).toBeNull();
      desmontar();
    }
    await montar({ status: "RASCUNHO" }, montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    expect($("[data-excluir-medicao]")).toBeNull();
    expect($("[data-copiar-link-rascunho]")).toBeNull();
  });
});
