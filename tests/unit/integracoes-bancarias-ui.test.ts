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
    { id: "INTER", nome: "Banco Inter", compe: "077", disponivel: true, situacao: { codigo: "ERRO", texto: "Erro", tom: "atrasado", motivo: "Falha ao obter token (401)", alerta: null }, ambiente: "PRODUCAO", conta: { id: "k1", nome: "Inter PJ" }, ultimoAviso: "2026-12-08T13:42:00.000Z", webhookRegistradoEm: "2026-12-01T12:00:00.000Z", problemas: 3, emite: true },
    { id: "ITAU", nome: "Itaú", compe: "341", disponivel: true, emite: true, situacao: { codigo: "PENDENTE", texto: "Pendente", tom: "atencao", motivo: "Desligado", alerta: null }, ambiente: "SANDBOX", conta: { id: "k4", nome: "Itaú PJ" }, ultimoAviso: null, webhookRegistradoEm: null, problemas: 0 },
  ],
};
const ITAU = {
  emite: true, ativo: false, ambiente: "SANDBOX", clientId: "cid-itau", agencia: "1234", conta: "567890", carteira: "109", nossoNumeroProximo: 12, avisoRegistradoEm: null,
  temClientSecret: true, temCertificado: true, temChavePrivada: true,
  certificadoValidoAte: "2027-06-01T00:00:00.000Z", certificadoTom: "ok", contaBancariaId: "k4",
  situacaoBanco: { codigo: "PENDENTE", texto: "Pendente", tom: "atencao", motivo: "Desligado", alerta: null },
  contas: [{ id: "k4", nome: "Itaú PJ" }, { id: "k5", nome: "Itaú reserva" }],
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
    const corpo = metodo === "GET" ? (url.endsWith("/bancos") ? CARTOES : url.endsWith("/bancos/itau") ? ITAU : INTER) : { ok: true };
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
  it("um cartão por banco: situação com o motivo, ambiente, conta do Frivo e último aviso; Itaú desligado, com Testar", async () => {
    await abrir();
    expect(txt("[data-banco=INTER] [data-situacao]")).toBe("Erro");
    expect(txt("[data-banco=INTER] [data-motivo]")).toBe("Falha ao obter token (401)");
    expect(txt("[data-banco=INTER] [data-ambiente]")).toBe("Produção");
    expect(txt("[data-banco=INTER] [data-conta]")).toBe("Inter PJ");
    expect(txt("[data-banco=INTER] [data-ultimo-aviso]")).toBe("hoje, 10:42");
    // Itaú: configurável, sem emissão ainda (sem Testar conexão)
    expect(txt("[data-banco=ITAU] [data-situacao]")).toBe("Pendente");
    expect(txt("[data-banco=ITAU] [data-motivo]")).toBe("Desligado");
    expect(txt("[data-banco=ITAU] [data-conta]")).toBe("Itaú PJ");
    // Desligado (Pendente): sem Testar no cartão, como o Inter; a gaveta tem
    expect($("[data-testar=ITAU]")).toBeNull();
    expect(txt("[data-configurar=ITAU]")).toBe("Configurar");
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

describe("Integrações bancárias — o Itaú ligado", () => {
  it("o Testar conexão do cartão do Itaú vai à rota do Itaú (o do Inter, à do Inter)", async () => {
    const itau = CARTOES.bancos[1] as any;
    const antes = itau.situacao;
    itau.situacao = { codigo: "CONECTADO", texto: "Conectado", tom: "ok", motivo: null, alerta: null };
    try {
      await abrir();
      await clicar($("[data-testar=ITAU]"));
      expect(gravacoes().at(-1)).toMatchObject({ url: "/api/integracoes/bancos/itau", metodo: "POST" });
    } finally { itau.situacao = antes; }
  });
});

describe("Integrações bancárias — a gaveta do Itaú", () => {
  it("Configurar abre a gaveta do Itaú: segredo 'Salvo', beneficiário, nosso número, conta só do Itaú; Testar e Ligar do Itaú", async () => {
    await abrir();
    await clicar($("[data-configurar=ITAU]"));
    expect($("[data-gaveta-itau]")).toBeTruthy();
    expect($("[data-gaveta-inter]")).toBeNull();
    expect(txt("[data-gaveta-itau] [data-secret-salvo]")).toBe("Salvo");
    expect([$<HTMLInputElement>("[data-agencia]")!.value, $<HTMLInputElement>("[data-conta-banco]")!.value, $<HTMLInputElement>("[data-carteira]")!.value]).toEqual(["1234", "567890", "109"]);
    expect([...$<HTMLSelectElement>("[data-gaveta-itau] [data-conta-frivo]")!.options].map((o) => o.textContent)).toEqual(["Nenhuma", "Itaú PJ", "Itaú reserva"]);
    expect(txt("[data-gaveta-itau] [data-situacao-certificado]")).toBe("Válido até 01/06/2027");
    expect($("[data-ligar-inter], [data-desligar-inter], [data-testar-inter]")).toBeNull();
    expect($("[data-ligar-itau]")).toBeTruthy();
    expect($("[data-testar-itau]")).toBeTruthy();
    expect($<HTMLInputElement>("[data-nosso-numero]")!.value).toBe("12");
    expect(txt("[data-gaveta-itau] [data-aviso-sandbox]")).toBe("Modo teste");
    expect([...$<HTMLSelectElement>("[data-gaveta-itau] [data-ambiente]")!.options].map((o) => o.textContent)).toEqual(["Teste (o banco confere e não registra)", "Produção"]);
    // Desligado: o aviso de pagamento só aparece ligado em Produção
    expect($("[data-aviso-itau]")).toBeNull();
  });

  it("o passo a passo do certificado: curto, com os comandos do guia do Itaú para copiar", async () => {
    await abrir();
    await clicar($("[data-configurar=ITAU]"));
    expect($("[data-passos-certificado]")).toBeNull();
    await clicar($("[data-gaveta-itau] [data-enviar-certificado]"));
    expect($("[data-lista-passos]")).toBeNull();
    await clicar($("[data-abrir-passos]"));
    expect(document.querySelectorAll("[data-lista-passos] li")).toHaveLength(5);
    const cmds = [...document.querySelectorAll("[data-comando] code")].map((c) => c.textContent);
    expect(cmds[0]).toMatch(/^openssl req -new -subj "\/CN=SEU_CLIENT_ID\/OU=EMPRESA\/L=CIDADE\/ST=UF\/C=BR" .* -newkey rsa:2048 -keyout itau\.key$/);
    expect(cmds[1]).toContain("https://sts.itau.com.br/seguranca/v1/certificado/solicitacao");
    expect(cmds[1]).toContain("--data-binary @itau.csr");
  });

  it("gerar o certificado: o erro aparece junto do botão, o token digitado fica (também depois de Salvar) e o próximo passo acompanha", async () => {
    const antes = { ...ITAU };
    Object.assign(ITAU, { temCertificado: false, temChavePrivada: false, temClientSecret: false, certificadoValidoAte: null, certificadoTom: null, agencia: "", conta: "", contaBancariaId: null });
    let recusa = true;
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: any, init?: any) => {
      if (!String(u).endsWith("/certificado")) return base(u, init);
      if (recusa) return new Response(JSON.stringify({ erro: "O Itaú recusou o token temporário." }), { status: 502, headers: { "content-type": "application/json" } });
      Object.assign(ITAU, { temCertificado: true, temChavePrivada: true, temClientSecret: true, certificadoTom: "ok" });
      return base(u, init);
    }));
    try {
      await abrir();
      await clicar($("[data-configurar=ITAU]"));
      expect(txt("[data-proximo-passo]")).toBe("Próximo passo: Preencha o Client ID e o token temporário do mesmo e-mail do Itaú e gere o certificado.");
      await mudar("[data-token-temporario]", "TOKEN-TEMPORARIO");
      await clicar($("[data-gerar-certificado-itau]"));
      expect(txt("[data-erro-certificado]")).toBe("O Itaú recusou o token temporário.");
      expect($("[data-erro-certificado]")!.getAttribute("role")).toBe("alert");
      await mudar("[data-carteira]", "112");
      await clicar($("[data-salvar-itau]"));
      expect($<HTMLInputElement>("[data-token-temporario]")!.value).toBe("TOKEN-TEMPORARIO");
      recusa = false;
      await clicar($("[data-gerar-certificado-itau]"));
      expect($("[data-erro-certificado]")).toBeNull();
      expect(txt("[data-proximo-passo]")).toBe("Próximo passo: Certificado salvo. Preencha agência, conta com dígito e conta de recebimento e salve.");
    } finally { Object.assign(ITAU, antes); }
  });

  it("Ligar e Testar conexão vão à rota do Itaú; o resultado do teste aparece na gaveta", async () => {
    await abrir();
    await clicar($("[data-configurar=ITAU]"));
    await clicar($("[data-testar-itau]"));
    expect(gravacoes().at(-1)).toMatchObject({ url: "/api/integracoes/bancos/itau", metodo: "POST" });
    expect(txt("[data-resultado-teste]")).toBe("Conexão com o Itaú funcionando.");
    await clicar($("[data-ligar-itau]"));
    expect(gravacoes().at(-1)).toEqual({ url: "/api/integracoes/bancos/itau", metodo: "PUT", corpo: { ativo: true } });
  });

  it("Salvar só com mudança; beneficiário só com números; manda a conta escolhida e nenhum segredo não digitado", async () => {
    await abrir();
    await clicar($("[data-configurar=ITAU]"));
    expect($<HTMLButtonElement>("[data-salvar-itau]")!.disabled).toBe(true);
    await mudar("[data-agencia]", "12a-3.4");
    expect($<HTMLInputElement>("[data-agencia]")!.value).toBe("1234");
    await mudar("[data-carteira]", "112");
    await mudar("[data-gaveta-itau] [data-conta-frivo]", "k5");
    await clicar($("[data-salvar-itau]"));
    expect(gravacoes()).toEqual([{ url: "/api/integracoes/bancos/itau", metodo: "PUT",
      corpo: { ambiente: "SANDBOX", clientId: "cid-itau", agencia: "1234", conta: "567890", carteira: "112", contaBancariaId: "k5" } }]);
    // O nosso número só vai quando muda
    await mudar("[data-nosso-numero]", "1500x");
    await clicar($("[data-salvar-itau]"));
    expect(gravacoes().at(-1)!.corpo).toMatchObject({ nossoNumeroProximo: 1500 });
  });

  it("quem só vê: a gaveta do Itaú abre travada, sem Salvar nem Trocar", async () => {
    await abrir(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect(txt("[data-configurar=ITAU]")).toBe("Ver");
    await clicar($("[data-configurar=ITAU]"));
    expect($("[data-salvar-itau]")).toBeNull();
    expect($("[data-gaveta-itau] [data-trocar-secret]")).toBeNull();
    expect($<HTMLFieldSetElement>("[data-gaveta-itau] fieldset")!.disabled).toBe(true);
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
