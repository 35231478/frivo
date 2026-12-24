// @vitest-environment happy-dom
/**
 * As telas de E-mail e comunicação:
 *  - aba Comunicação do cliente: as seis chaves de e-mail e os e-mails em cópia aparecem com o valor gravado, vão no
 *    salvar como estão na tela, e na consulta (ou sem Clientes › editar) ficam em leitura;
 *  - E-mails automáticos: sem envio, avisa que a recuperação de senha e os convites também não saem.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {} }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(), usePathname: () => "/",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

let root: Root | null = null; let caixa: HTMLDivElement;
let gravou: any = null, config: any = {};
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); };
async function montar(filho: any) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: filho })); });
  await flush();
}
beforeEach(() => {
  gravou = null;
  globalThis.fetch = vi.fn(async (u: any, o?: any) => {
    if (o?.method === "PUT" && /\/api\/clientes\/cl1$/.test(String(u))) gravou = JSON.parse(o.body);
    return new Response(JSON.stringify(String(u).includes("/api/email/config") ? config : o?.method === "PUT" ? { id: "cl1" } : []), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); root = null; caixa?.remove(); });

const CLIENTE: any = {
  id: "cl1", nome: "Hospital Fictício Ltda", nomeFantasia: "Hospital Fictício", tipoPessoa: "JURIDICA", cpfCnpj: "11.222.333/0001-81", ativo: true, statusFinanceiro: "ADIMPLENTE",
  logo: null, unidades: [], anexos: [], contatosCliente: [], interacoes: [], _count: { contratos: 0 },
  emailReceberBoletos: true, emailReceberLembretes: true, emailReceberConfirmacoes: false, emailReceberOrcamentos: true, emailReceberOs: true, emailReceberRelatorios: true,
  emailsCopia: ["sindico@x.test"],
};
const ROTULOS = ["Boletos", "Lembretes de cobrança", "Confirmação de pagamento", "Orçamentos", "Avisos de OS", "Relatórios e faturas"];
const bloco = () => caixa.querySelector("[data-emails-do-cliente]")!;
const chave = (rotulo: string) => [...bloco().querySelectorAll('[role="switch"]')].find((b) => document.getElementById(b.getAttribute("aria-labelledby")!)?.textContent === rotulo) as HTMLButtonElement;

describe("aba Comunicação: os e-mails que o cliente recebe", () => {
  const abrir = async (props: any = {}) => {
    const { ClienteForm } = await import("@/components/forms/cliente-form");
    await montar(createElement(ClienteForm, { initialData: CLIENTE, ...props }));
  };

  it("mostra o que está gravado e salva o que ficou na tela, nos dois sentidos", async () => {
    await abrir();
    expect(ROTULOS.map((r) => chave(r).getAttribute("aria-checked"))).toEqual(["true", "true", "false", "true", "true", "true"]);
    expect(bloco().textContent).toContain("sindico@x.test");
    await clicar(chave("Boletos"));
    await clicar(chave("Confirmação de pagamento"));
    await act(async () => { caixa.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await flush();
    expect(gravou).toMatchObject({ emailReceberBoletos: false, emailReceberConfirmacoes: true, emailReceberLembretes: true, emailReceberOrcamentos: true, emailReceberOs: true, emailReceberRelatorios: true, emailsCopia: ["sindico@x.test"] });
  });

  it("na consulta, só leitura", async () => {
    await abrir({ consulta: true, abaInicial: "comunicacao" });
    expect(chave("Confirmação de pagamento").getAttribute("aria-checked")).toBe("false");
    for (const r of ROTULOS) expect(chave(r).disabled).toBe(true);
    expect((bloco() as HTMLFieldSetElement).disabled).toBe(true);
  });
});

describe("E-mails automáticos", () => {
  it("avisa quando o e-mail está parado, e só então", async () => {
    const { EmailConfigClient } = await import("@/components/config/email-config-client");
    for (const [c, parado] of [[{ ativo: true, temApiKey: true }, false], [{ ativo: false, temApiKey: true }, true], [{ ativo: true, temApiKey: false }, true]] as const) {
      config = c;
      await montar(createElement(EmailConfigClient));
      expect(!!caixa.querySelector("[data-email-inativo]")).toBe(parado);
      await act(async () => root!.unmount()); caixa.remove();
    }
    await montar(createElement("i"));
  });
});
