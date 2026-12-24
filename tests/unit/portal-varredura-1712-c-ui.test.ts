// @vitest-environment happy-dom
/**
 * Varredura do portal do cliente 17/12, grupo C (termos):
 *  - PC2-07: o detalhe do chamado mostra a URGÊNCIA nas palavras que o cliente escolheu (Normal, Urgente, Crítico),
 *    e não a prioridade interna da OS (Alta, Baixa);
 *  - PC2-08: a aba do navegador em Abrir chamado diz "Abrir chamado" (como o botão), e não "Novo Chamado";
 *  - PC2-09: a entrada do portal não diz "fornecidos pela empresa" (quem entra pelo convite criou a própria senha);
 *  - PC2-10: o link do convite abre "Criar sua senha" com o primeiro nome da pessoa; o de recuperação segue "Criar nova senha".
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { URGENCIA_INFO, urgenciaDaPrioridade } from "@/lib/portal/chamado-urgencia";

const nav = vi.hoisted(() => ({ sp: new URLSearchParams(), push: [] as string[] }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.sp, usePathname: () => "/portal",
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: () => {}, refresh: () => {} }),
}));

const fonte = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
let root: Root; let caixa: HTMLDivElement;
const texto = () => caixa.textContent ?? "";
async function montar(el: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
}

beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; nav.sp = new URLSearchParams("token=abc.def"); nav.push = []; });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); });

describe("PC2-07: urgência do chamado no detalhe", () => {
  it("a prioridade da OS volta para as três palavras do cliente", () => {
    const rotulo = (p: string | null) => URGENCIA_INFO[urgenciaDaPrioridade(p)].rotulo;
    expect(rotulo("CRITICO")).toBe("Crítico");
    expect(rotulo("ALTA")).toBe("Urgente");
    expect(rotulo("URGENTE")).toBe("Urgente");
    expect(rotulo("NORMAL")).toBe("Normal");
    expect(rotulo("BAIXA")).toBe("Normal");
    expect(rotulo(null)).toBe("Normal");
  });

  it("a página do chamado diz Urgência, e não Prioridade com o rótulo interno", () => {
    const pagina = fonte("app/(portal)/portal/(protegido)/chamados/[id]/page.tsx");
    expect(pagina).toMatch(/<dt[^>]*>Urgência<\/dt>/);
    expect(pagina).toContain("urgenciaDaPrioridade(os.prioridade)");
    expect(pagina).not.toContain("LABELS_PRIORIDADE");
    expect(pagina).not.toMatch(/<dt[^>]*>Prioridade<\/dt>/);
  });
});

describe("PC2-08 e PC2-09: títulos e textos da entrada", () => {
  it("a aba de Abrir chamado e o texto da entrada", () => {
    expect(fonte("app/(portal)/portal/(protegido)/chamados/novo/page.tsx")).toContain('title: "Portal · Abrir chamado"');
    const login = fonte("app/(portal)/portal/login/page.tsx");
    expect(login).not.toContain("fornecidos pela empresa");
    expect(login).toContain("Entre com o e-mail de acesso e a senha.");
  });
});

describe("PC2-10: convite e recuperação de senha", () => {
  it("o link do convite abre Criar sua senha, com o primeiro nome", async () => {
    const { PortalDefinirSenhaForm } = await import("@/components/portal/portal-definir-senha-form");
    await montar(createElement(PortalDefinirSenhaForm as React.FC<{ convite?: { nome: string } }>, { convite: { nome: "Vera Lúcia Prado" } }));
    expect(caixa.querySelector("[data-titulo-senha]")?.getAttribute("data-titulo-senha")).toBe("convite");
    expect(texto()).toContain("Criar a senha");
    expect(texto()).toContain("Primeiro acesso de Vera.");
    expect(texto()).toContain("Salvar senha");
    expect(texto()).not.toMatch(/nova senha/i);
  });

  it("o link de recuperação segue Criar nova senha", async () => {
    const { PortalDefinirSenhaForm } = await import("@/components/portal/portal-definir-senha-form");
    await montar(createElement(PortalDefinirSenhaForm));
    expect(caixa.querySelector("[data-titulo-senha]")?.getAttribute("data-titulo-senha")).toBe("recuperacao");
    expect(texto()).toContain("Criar nova senha");
    expect(texto()).toContain("Salvar nova senha");
    expect(texto()).not.toContain("Primeiro acesso");
  });

  it("a página do link passa o convite ao formulário só quando o token é de convite", () => {
    const pagina = fonte("app/(portal)/portal/definir-senha/page.tsx");
    expect(pagina).toContain("v?.ok && v.convite ? { nome: v.contato.nome } : undefined");
    expect(pagina).toContain("convite={convite}");
    // G5: o título vai pela prévia com a empresa (metadataDaEmpresa)
    expect(pagina).toContain('"Portal do cliente · Criar senha"');
    expect(pagina).toContain("metadataDaEmpresa(");
  });
});

describe("#607, item c: o convite vencido oferece outro, sem digitar o e-mail", () => {
  it("um toque pede o convite com o próprio link e mostra a confirmação; recusado, o motivo fica à vista", async () => {
    const { PortalDefinirSenhaForm } = await import("@/components/portal/portal-definir-senha-form");
    const pedidos: { url: string; corpo: unknown }[] = [];
    let resposta: { status: number; corpo: unknown } = { status: 409, corpo: { erro: "Este acesso não está liberado. Fale com quem enviou o convite." } };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      pedidos.push({ url, corpo: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "content-type": "application/json" } });
    }));
    await montar(createElement(PortalDefinirSenhaForm, { erroDoLink: "Este convite expirou (vale 72 horas).", podePedirConvite: true }));
    expect(texto()).toContain("Este convite expirou");
    expect(caixa.querySelector("input")).toBeNull();
    const botao = () => caixa.querySelector<HTMLButtonElement>("[data-pedir-convite]")!;
    await act(async () => { botao().click(); });
    expect(pedidos).toEqual([{ url: "/api/portal/definir-senha/novo-convite", corpo: { token: "abc.def" } }]);
    expect(caixa.querySelector("[role=alert]")!.textContent).toBe("Este acesso não está liberado. Fale com quem enviou o convite.");
    resposta = { status: 200, corpo: { ok: true, mensagem: "Novo convite enviado ao mesmo e-mail. O link vale 72 horas." } };
    await act(async () => { botao().click(); });
    expect(caixa.querySelector("[data-convite-pedido]")!.textContent).toContain("Novo convite enviado ao mesmo e-mail.");
    expect(botao()).toBeNull();
    vi.unstubAllGlobals();
  });
});
