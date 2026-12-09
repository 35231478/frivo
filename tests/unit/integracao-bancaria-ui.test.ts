// @vitest-environment happy-dom
/**
 * Tela de integração bancária (Configurações): um cartão por conta.
 *  - a conta do boleto: nome e banco, situação (Com erro com a causa), último aviso do banco;
 *  - segredos: "Salvo. Não é mostrado." e Trocar abre o campo; certificado: Enviar novos abre os arquivos;
 *  - Desligar pede confirmação e manda só { ativo: false }; quem só vê não tem Desligar, Salvar nem Trocar;
 *  - as outras contas: Inter sem o boleto ligado e banco sem integração;
 *  - "hoje, 10:42" / "ontem" no horário de Brasília.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));

const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

const GET = {
  ativo: true, ambiente: "PRODUCAO", clientId: "cid", contaCorrente: "12345678", pixChave: "",
  temClientSecret: true, temCertificado: true, temChavePrivada: true, temWebhookSecret: true,
  certificadoTexto: "Certificado vence em 12 dias (20/12/2026). Envie o novo antes.", certificadoTom: "atencao",
  contaBancariaId: "k1",
  situacao: { codigo: "ERRO", tom: "atrasado", texto: "Com erro", causa: "Falha ao obter token (401): credencial inválida" },
  ultimoAviso: { em: "2026-12-08T13:42:00.000Z", texto: "boleto pago CR-939" },
  ultimoErro: { em: "2026-12-08T14:00:00.000Z", texto: "Falha ao obter token (401): credencial inválida" },
  contas: [
    { id: "k1", nome: "Inter PJ", banco: "077 · Banco Inter", codigoBanco: "077" },
    { id: "k2", nome: "Inter reserva", banco: "077 · Banco Inter", codigoBanco: "077" },
    { id: "k3", nome: "Conta principal", banco: "001 · Banco do Brasil", codigoBanco: "001" },
  ],
};

let caixa: HTMLElement;
let root: Root;
let chamadas: { metodo: string; corpo: any }[];
const $ = (s: string) => caixa.querySelector(s) as HTMLElement | null;
/** Texto com um espaço entre os blocos (textContent cola "Client Secret" em "Salvo."). */
const txt = (s: string) => {
  const el = $(s);
  if (!el) return "";
  const partes: string[] = [];
  const andar = (n: Node) => { if (n.nodeType === 3) partes.push(n.textContent ?? ""); else { n.childNodes.forEach(andar); if (n.nodeType === 1 && !["SPAN", "STRONG", "EM", "B", "A", "CODE"].includes((n as Element).tagName)) partes.push(" "); } };
  andar(el);
  return partes.join("").replace(/\s+/g, " ").trim();
};

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  chamadas = [];
  vi.stubGlobal("fetch", vi.fn(async (_u: any, init?: any) => {
    const metodo = init?.method ?? "GET";
    chamadas.push({ metodo, corpo: init?.body ? JSON.parse(init.body) : undefined });
    return new Response(JSON.stringify(metodo === "GET" ? GET : { ok: true }), { status: 200, headers: { "content-type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T18:00:00.000Z"));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

async function abrir(permissoes: Permissoes = permissoesTotais()) {
  const { InterConfigClient } = await import("@/components/config/inter-config-client");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(InterConfigClient) })); });
  await flush();
}

describe("Integração bancária — a tela", () => {
  it("o cartão da conta do boleto: nome, banco, situação com a causa e o último aviso do banco", async () => {
    await abrir();
    expect(txt("[data-inter-config] header p")).toBe("Inter PJ · 077 · Banco Inter");
    expect($("[data-situacao-integracao]")?.dataset.situacaoIntegracao).toBe("ERRO");
    expect(txt("[data-situacao-integracao]")).toBe("Com erro");
    expect(txt("[data-causa-erro]")).toBe("Causa: Falha ao obter token (401): credencial inválida");
    expect(txt("[data-ultimo-aviso]")).toBe("Último aviso do banco: hoje, 10:42 (boleto pago CR-939)");
    expect(txt("[data-situacao-certificado]")).toBe("Certificado vence em 12 dias (20/12/2026). Envie o novo antes.");
  });

  it("segredo nunca volta: 'Salvo. Não é mostrado.' e Trocar abre o campo; salvar sem digitar não manda segredo", async () => {
    await abrir();
    expect(txt("[data-linha-secret]")).toBe("Client Secret Salvo. Não é mostrado. Trocar");
    expect($("[data-linha-secret] input")).toBeNull();
    await act(async () => { $("[data-trocar-secret]")!.click(); });
    expect($("[data-linha-secret] input[type=password]")).not.toBeNull();
    expect($("[data-linha-certificado] input[type=file]")).toBeNull();
    await act(async () => { $("[data-enviar-certificado]")!.click(); });
    expect(caixa.querySelectorAll("[data-linha-certificado] input[type=file]")).toHaveLength(2);
    await act(async () => { $("[data-salvar-inter]")!.click(); });
    await flush();
    expect(chamadas.find((c) => c.metodo === "PUT")?.corpo).toEqual({ ativo: true, ambiente: "PRODUCAO", clientId: "cid", contaCorrente: "12345678" });
  });

  it("o navegador não preenche sozinho: conta, Client ID e Client Secret sem autocomplete e com nome neutro; conta só com dígitos", async () => {
    await abrir();
    await act(async () => { $("[data-trocar-secret]")!.click(); });
    const conta = $("[data-conta-corrente]") as HTMLInputElement;
    const segredo = $("[data-linha-secret] input[type=password]") as HTMLInputElement;
    expect([conta.getAttribute("autocomplete"), conta.getAttribute("name"), conta.getAttribute("inputmode")]).toEqual(["off", "banco-numero-conta", "numeric"]);
    expect([segredo.getAttribute("autocomplete"), segredo.getAttribute("name")]).toEqual(["new-password", "banco-segredo-aplicacao"]);
    for (const el of caixa.querySelectorAll("input")) {
      expect(el.getAttribute("name") ?? "").not.toMatch(/email|user|login|senha|password/i);
      expect(el.getAttribute("type")).not.toBe("email");
    }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(conta, "fulano@empresa.com 12.34-5"); conta.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(conta.value).toBe("12345");
  });

  it("Desligar pede confirmação e manda só { ativo: false }", async () => {
    await abrir();
    const { confirmar } = await import("@/components/ui/avisos");
    await act(async () => { $("[data-desligar-inter]")!.click(); });
    await flush();
    expect(vi.mocked(confirmar)).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Desligar a integração?", perigo: true }));
    expect(chamadas.filter((c) => c.metodo === "PUT").map((c) => c.corpo)).toEqual([{ ativo: false }]);
  });

  it("quem só vê: sem Desligar, Salvar, Testar, Trocar nem Gerar; campos travados", async () => {
    await abrir(montarPermissoes({ configuracoes: ["visualizar"] }));
    for (const s of ["[data-desligar-inter]", "[data-salvar-inter]", "[data-testar-inter]", "[data-trocar-secret]", "[data-enviar-certificado]", "[data-gerar-webhook]"]) expect($(s), s).toBeNull();
    expect(($("[data-inter-config] fieldset") as HTMLFieldSetElement).disabled).toBe(true);
    expect(txt("[data-linha-secret]")).toBe("Client Secret Salvo. Não é mostrado.");
  });

  it("as outras contas: Inter sem o boleto ligado e banco sem integração; a nota das permissões", async () => {
    await abrir();
    expect(txt("[data-conta-sem-integracao='k2']")).toBe("Inter reserva · 077 · Banco Inter Não emite boleto. Para o boleto cair nesta conta, ligue “Emite boleto” nela em Contas bancárias. Desligada");
    expect(txt("[data-conta-sem-integracao='k3']")).toBe("Conta principal · 001 · Banco do Brasil Sem integração. Este banco ainda não emite boleto pelo sistema. Desligada");
    expect($("[data-conta-sem-integracao='k1']")).toBeNull();
    expect(txt("[data-nota-integracao]")).toMatch(/Quem configura o banco \(Configurações › Gerenciar\) não é quem emite boleto \(Financeiro › Contas a receber\)/);
  });

  it("quando foi: hoje, ontem e outro dia, no horário de Brasília", async () => {
    const { quandoFoi } = await import("@/components/config/inter-config-client");
    const agora = new Date("2026-12-08T18:00:00.000Z");
    expect(quandoFoi("2026-12-08T13:42:00.000Z", agora)).toBe("hoje, 10:42");
    expect(quandoFoi("2026-12-08T02:30:00.000Z", agora)).toBe("ontem, 23:30");
    expect(quandoFoi("2026-12-02T12:10:00.000Z", agora)).toBe("02/12, 09:10");
  });
});
