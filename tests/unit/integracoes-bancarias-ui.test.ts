// @vitest-environment happy-dom
/**
 * Integrações bancárias (Configurações, PR 1 de docs/boletos): um cartão por banco e a gaveta do Inter.
 *  - o cartão: situação (Conectado/Pendente/Erro) com o motivo, ambiente, conta do Frivo, último aviso; Itaú "Em breve";
 *  - Configurar abre a gaveta; Testar conexão no cartão testa e relê;
 *  - a gaveta: segredo "Salvo" e Trocar; conta do Frivo só do Inter; Salvar só com mudança e sem segredo não digitado;
 *    Desligar pede confirmação e manda só { ativo: false }; aviso de pagamento registrado ou não;
 *  - quem só vê: "Ver", sem Testar, Salvar, Trocar, Gerar; campos travados;
 *  - nada de parágrafo explicativo na tela (a ajuda fica na Dica);
 *  - "hoje, 10:42" / "ontem" no horário de Brasília.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));

const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

const CARTOES = {
  bancos: [
    { id: "INTER", nome: "Banco Inter", compe: "077", disponivel: true, situacao: { codigo: "ERRO", texto: "Erro", tom: "atrasado", motivo: "Falha ao obter token (401)", alerta: null }, ambiente: "PRODUCAO", conta: { id: "k1", nome: "Inter PJ" }, ultimoAviso: "2026-12-08T13:42:00.000Z", webhookRegistradoEm: "2026-12-01T12:00:00.000Z", problemas: 3 },
    { id: "ITAU", nome: "Itaú", compe: "341", disponivel: false, situacao: null, ambiente: null, conta: null, ultimoAviso: null, webhookRegistradoEm: null, problemas: 0 },
  ],
};
const INTER = {
  ativo: true, ambiente: "PRODUCAO", clientId: "cid", contaCorrente: "12345678",
  temClientSecret: true, temCertificado: true, temChavePrivada: true, temWebhookSecret: true,
  certificadoValidoAte: "2026-12-20T00:00:00.000Z", certificadoTexto: "x", certificadoTom: "atencao",
  contaBancariaId: "k1", webhookRegistradoEm: null,
  situacaoBanco: { codigo: "ERRO", texto: "Erro", tom: "atrasado", motivo: "Falha ao obter token (401)", alerta: null },
  contas: [
    { id: "k1", nome: "Inter PJ", banco: "077 · Banco Inter", codigoBanco: "077" },
    { id: "k2", nome: "Inter reserva", banco: "077 · Banco Inter", codigoBanco: "077" },
    { id: "k3", nome: "Conta principal", banco: "001 · Banco do Brasil", codigoBanco: "001" },
  ],
};

let root: Root;
let caixa: HTMLDivElement;
let chamadas: { url: string; metodo: string; corpo?: any }[];
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const txt = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); };
const mudar = async (s: string, v: string) => {
  const el = $<HTMLInputElement | HTMLSelectElement>(s)!;
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
};

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  chamadas = [];
  vi.stubGlobal("fetch", vi.fn(async (u: any, init?: any) => {
    const metodo = init?.method ?? "GET";
    const url = String(u);
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(init.body) : undefined });
    const corpo = metodo === "GET" ? (url.endsWith("/bancos") ? CARTOES : INTER) : { ok: true };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T18:00:00.000Z"));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.useRealTimers(); vi.clearAllMocks(); });

async function abrir(permissoes: Permissoes = permissoesTotais()) {
  const { IntegracoesBancarias } = await import("@/components/config/integracoes-bancarias");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(IntegracoesBancarias) })); });
  await flush();
}
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET");

describe("Integrações bancárias — os cartões", () => {
  it("um cartão por banco: situação com o motivo, ambiente, conta do Frivo e último aviso; Itaú em breve, sem ações", async () => {
    await abrir();
    expect(txt("[data-banco=INTER] [data-situacao]")).toBe("Erro");
    expect(txt("[data-banco=INTER] [data-motivo]")).toBe("Falha ao obter token (401)");
    expect(txt("[data-banco=INTER] [data-ambiente]")).toBe("Produção");
    expect(txt("[data-banco=INTER] [data-conta]")).toBe("Inter PJ");
    expect(txt("[data-banco=INTER] [data-ultimo-aviso]")).toBe("hoje, 10:42");
    expect(txt("[data-banco=ITAU] [data-situacao]")).toBe("Em breve");
    expect($("[data-banco=ITAU] button")).toBeNull();
  });

  it("boletos com problema: o cartão conta e leva à lista de Contas a receber filtrada", async () => {
    await abrir();
    expect(txt("[data-banco=INTER] [data-problemas]")).toBe("3 boletos com problema");
    expect($<HTMLAnchorElement>("[data-banco=INTER] [data-problemas]")!.getAttribute("href")).toBe("/financeiro/contas-receber?boleto=problema&periodo=todos");
    expect($("[data-banco=ITAU] [data-problemas]")).toBeNull();
  });

  it("Testar conexão no cartão chama o teste e relê os cartões", async () => {
    await abrir();
    await clicar($("[data-testar=INTER]"));
    expect(gravacoes()).toEqual([{ url: "/api/integracoes/inter", metodo: "POST", corpo: undefined }]);
    expect(chamadas.filter((c) => c.url === "/api/integracoes/bancos")).toHaveLength(2);
    const { toast } = await import("@/components/ui/avisos");
    expect(toast).toHaveBeenCalledWith("Conexão com o banco funcionando.", "sucesso");
  });

  it("sem parágrafo explicativo na tela: a ajuda fica na Dica", async () => {
    await abrir();
    expect($("[data-integracoes-bancarias] p:not([data-motivo]):not([data-alerta])")?.textContent?.length ?? 0).toBeLessThan(40);
  });
});

describe("Integrações bancárias — a gaveta do Inter", () => {
  it("Configurar abre a gaveta: segredo 'Salvo' e Trocar; conta do Frivo só do Inter; aviso de pagamento não registrado", async () => {
    await abrir();
    await clicar($("[data-configurar=INTER]"));
    expect($("[data-gaveta-inter]")).toBeTruthy();
    expect(txt("[data-secret-salvo]")).toBe("Salvo");
    expect($("[data-client-secret]")).toBeNull();
    const opcoes = [...$<HTMLSelectElement>("[data-conta-frivo]")!.options].map((o) => o.textContent);
    expect(opcoes).toEqual(["Nenhuma", "Inter PJ", "Inter reserva"]);
    expect($("[data-aviso-registrado]")!.getAttribute("data-aviso-registrado")).toBe("gerado");
    expect(txt("[data-motivo-situacao]")).toBe("Falha ao obter token (401)");
    await clicar($("[data-trocar-secret]"));
    expect($("[data-client-secret]")).toBeTruthy();
  });

  it("Salvar só com mudança; manda a conta escolhida e nenhum segredo que não foi digitado", async () => {
    await abrir();
    await clicar($("[data-configurar=INTER]"));
    expect($<HTMLButtonElement>("[data-salvar-inter]")!.disabled).toBe(true);
    await mudar("[data-conta-frivo]", "k2");
    await clicar($("[data-salvar-inter]"));
    expect(gravacoes()).toEqual([{ url: "/api/integracoes/inter", metodo: "PUT", corpo: { ambiente: "PRODUCAO", clientId: "cid", contaCorrente: "12345678", contaBancariaId: "k2" } }]);
  });

  it("o navegador não preenche sozinho: conta e Client ID sem autocomplete; conta só com dígitos", async () => {
    await abrir();
    await clicar($("[data-configurar=INTER]"));
    expect($("[data-conta-corrente]")!.getAttribute("autocomplete")).toBe("off");
    expect($("[data-client-id]")!.getAttribute("autocomplete")).toBe("off");
    await mudar("[data-conta-corrente]", "12a.3-4");
    expect($<HTMLInputElement>("[data-conta-corrente]")!.value).toBe("1234");
  });

  it("Desligar pede confirmação e manda só { ativo: false }", async () => {
    await abrir();
    await clicar($("[data-configurar=INTER]"));
    await clicar($("[data-desligar-inter]"));
    const { confirmar } = await import("@/components/ui/avisos");
    expect(confirmar).toHaveBeenCalled();
    expect(gravacoes()).toEqual([{ url: "/api/integracoes/inter", metodo: "PUT", corpo: { ativo: false } }]);
  });

  it("quem só vê: 'Ver' abre a gaveta travada, sem Testar, Salvar, Trocar nem Gerar", async () => {
    await abrir(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect($("[data-testar=INTER]")).toBeNull();
    expect(txt("[data-configurar=INTER]")).toBe("Ver");
    await clicar($("[data-configurar=INTER]"));
    expect($("[data-salvar-inter]")).toBeNull();
    expect($("[data-testar-inter]")).toBeNull();
    expect($("[data-trocar-secret]")).toBeNull();
    expect($("[data-gerar-webhook]")).toBeNull();
    expect($<HTMLFieldSetElement>("[data-gaveta-inter] fieldset")!.disabled).toBe(true);
  });
});

describe("quando foi", () => {
  it("hoje, ontem e outro dia, no horário de Brasília", async () => {
    const { quandoFoi } = await import("@/components/config/bancos/quando-foi");
    const agora = new Date("2026-12-08T18:00:00.000Z");
    expect(quandoFoi("2026-12-08T13:42:00.000Z", agora)).toBe("hoje, 10:42");
    expect(quandoFoi("2026-12-08T02:30:00.000Z", agora)).toBe("ontem, 23:30");
    expect(quandoFoi("2026-12-02T12:10:00.000Z", agora)).toBe("02/12, 09:10");
  });
});
