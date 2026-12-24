// @vitest-environment happy-dom
/**
 * Acesso e contador, PR 4, a regra pura e a tela de Configurações › Contador:
 *  - a situação (ativo, pendente, expirado, revogado), as ações de cada linha e o limite de 2;
 *  - a tela: a lista com o detalhe de cada um, convidar (erro no campo, o aviso do convite enviado e o link quando o
 *    e-mail não sai), o limite cheio desliga o botão, reenviar e revogar (com confirmação; cancelar não revoga).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  LIMITE_CONTADORES, acoesDoContador, ocupaVaga, situacaoDoContador, situacaoDoLimite,
} from "@/lib/contador/acessos";
import type { ContadorTela } from "@/lib/contador/acessos-server";

vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ confirmou: true, perguntas: [] as any[], toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  confirmar: vi.fn(async (o: any) => { avisos.perguntas.push(o); return avisos.confirmou; }),
  toast: vi.fn((t: string) => { avisos.toasts.push(t); }),
}));

describe("a regra pura", () => {
  it("situação do contador a partir da situação do convite", () => {
    expect(situacaoDoContador({ situacao: "ATIVO" })).toBe("ATIVO");
    expect(situacaoDoContador({ situacao: "CONVITE_ENVIADO" })).toBe("PENDENTE");
    expect(situacaoDoContador({ situacao: "CONVITE_EXPIRADO" })).toBe("EXPIRADO");
    expect(situacaoDoContador({ situacao: "BLOQUEADO" })).toBe("REVOGADO");
    expect(situacaoDoContador({ situacao: "SEM_ACESSO" })).toBe("REVOGADO");
  });

  it("limite: 2 por empresa; ocupa vaga o login ativo", () => {
    expect(LIMITE_CONTADORES).toBe(2);
    expect(situacaoDoLimite(1)).toEqual({ limite: 2, usados: 1, cheio: false });
    expect(situacaoDoLimite(2)).toEqual({ limite: 2, usados: 2, cheio: true });
    expect(ocupaVaga({ ativo: true })).toBe(true);
    expect(ocupaVaga({ ativo: false })).toBe(false);
  });

  it("ações: reenviar só para quem ainda não criou a senha; revogar enquanto tem acesso", () => {
    expect(acoesDoContador({ situacao: "PENDENTE", podeConvidar: true })).toEqual({ reenviar: true, revogar: true });
    expect(acoesDoContador({ situacao: "EXPIRADO", podeConvidar: true })).toEqual({ reenviar: true, revogar: true });
    expect(acoesDoContador({ situacao: "ATIVO", podeConvidar: false })).toEqual({ reenviar: false, revogar: true });
    expect(acoesDoContador({ situacao: "PENDENTE", podeConvidar: false })).toEqual({ reenviar: false, revogar: true });
    expect(acoesDoContador({ situacao: "REVOGADO", podeConvidar: true })).toEqual({ reenviar: false, revogar: false });
  });
});

let root: Root | null = null, caixa: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount()); caixa?.remove(); root = null; caixa = null;
  avisos.perguntas = []; avisos.toasts = []; avisos.confirmou = true;
  vi.unstubAllGlobals();
});
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const montar = async (el: ReturnType<typeof createElement>) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
};
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const $$ = (s: string) => [...document.body.querySelectorAll<HTMLElement>(s)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
}
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });

const RENATA: ContadorTela = {
  id: "c1", nome: "Renata Lima", email: "renata@contabil.exemplo", situacao: "ATIVO", convite: null, podeConvidar: false, ultimoAcesso: "2027-06-20T12:00:00.000Z",
};
const JOAO: ContadorTela = {
  id: "c2", nome: "João Souza", email: "joao@contabil.exemplo", situacao: "PENDENTE", podeConvidar: true, ultimoAcesso: null,
  convite: { enviadoEm: "2027-06-26T13:00:00.000Z", enviadoPor: "Marina", expiraEm: "2027-06-29T13:00:00.000Z", emailEnviado: true },
};

async function tela(contadores: ContadorTela[], exigeDoisFatores = true) {
  const { AcessosContador } = await import("@/components/contador/acessos-contador");
  await montar(createElement(AcessosContador, { inicial: contadores, limiteInicial: situacaoDoLimite(contadores.length), empresaNome: "Clima Total", exigeDoisFatores }));
}

describe("Configurações › Contador", () => {
  it("diz que o contador liga a verificação em duas etapas só quando o perfil exige", async () => {
    await tela([]);
    expect($("[data-contador-2fa]")?.textContent).toBe("No primeiro acesso, ele também liga a verificação em duas etapas (código do celular).");
    await act(async () => root?.unmount()); caixa?.remove();
    await tela([], false);
    expect($("[data-contador-2fa]")).toBeNull();
  });

  it("vazia: o convite à mão e 0 de 2", async () => {
    await tela([]);
    expect($("[data-contadores-vazio]")?.textContent).toContain("Nenhum contador com acesso");
    expect($("[data-contadores-uso]")?.textContent).toContain("0 de 2");
    expect($<HTMLButtonElement>("[data-convidar-contador]")?.disabled).toBe(false);
  });

  it("a lista: situação, detalhe e as ações de cada um; com 2, o convite fica desligado e a tela diz por quê", async () => {
    await tela([JOAO, RENATA]);
    const [j, r] = $$("[data-contador]");
    expect(j.querySelector("[data-contador-situacao]")?.textContent).toBe("Convite pendente");
    expect(j.querySelector("[data-contador-detalhe]")?.textContent).toContain("por Marina");
    expect(j.querySelector("[data-reenviar-contador]")).toBeTruthy();
    expect(r.querySelector("[data-contador-situacao]")?.textContent).toBe("Ativo");
    expect(r.querySelector("[data-contador-detalhe]")?.textContent).toContain("Último acesso em 20/06/2027");
    expect(r.querySelector("[data-reenviar-contador]")).toBeNull();
    expect(r.querySelector("[data-revogar-contador]")).toBeTruthy();
    expect($("[data-contadores-uso]")?.textContent).toContain("2 de 2");
    expect($<HTMLButtonElement>("[data-convidar-contador]")?.disabled).toBe(true);
    expect($("[data-contadores-cheio]")?.textContent).toContain("Revogue um");
  });

  it("convidar: confere os campos na tela; o erro do servidor vai para o campo; enviado, o aviso e a linha nova", async () => {
    const pedidos: any[] = [];
    let resposta: Response = json({ erro: "Este e-mail já é login de outro usuário do Frivo. Use outro e-mail.", campos: { email: "Este e-mail já é login de outro usuário do Frivo. Use outro e-mail." } }, 409);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => { pedidos.push({ url, corpo: JSON.parse(init.body) }); return resposta; }));
    await tela([RENATA]);
    await clicar($("[data-convidar-contador]"));
    await clicar($("[data-enviar-convite-contador]"));
    expect(pedidos).toHaveLength(0);
    expect($("[data-form-contador]")?.textContent).toContain("Informe o nome do contador.");

    await digitar($<HTMLInputElement>("#nome"), "João Souza");
    await digitar($<HTMLInputElement>("#email"), "joao@contabil.exemplo");
    await clicar($("[data-enviar-convite-contador]"));
    expect(pedidos[0]).toEqual({ url: "/api/contadores", corpo: { nome: "João Souza", email: "joao@contabil.exemplo" } });
    expect($("[data-form-contador]")?.textContent).toContain("já é login de outro usuário");

    resposta = json({ contador: JOAO, link: "https://frivo.exemplo/definir-senha?token=abc", expiraEm: JOAO.convite!.expiraEm, emailEnviado: true, reativado: false, limite: situacaoDoLimite(2) }, 201);
    await clicar($("[data-enviar-convite-contador]"));
    expect($("[data-form-contador]")).toBeNull();
    expect($("[data-aviso-convite-contador]")?.textContent).toContain("Convite enviado para joao@contabil.exemplo");
    expect($$("[data-contador]").map((e) => e.dataset.contador)).toEqual(["c2", "c1"]);
    expect($("[data-contadores-uso]")?.textContent).toContain("2 de 2");
  });

  it("o e-mail não saiu: o aviso diz e oferece copiar o link e mandar pelo WhatsApp (sem senha)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ contador: JOAO, link: "https://frivo.exemplo/definir-senha?token=abc", expiraEm: JOAO.convite!.expiraEm, emailEnviado: false, erroEmail: "E-mail da empresa não configurado." })));
    await tela([JOAO]);
    await clicar($("[data-reenviar-contador]"));
    expect($("[data-aviso-convite-contador]")?.textContent).toContain("O e-mail não saiu (E-mail da empresa não configurado). Copie");
    expect($("[data-copiar-link-contador]")).toBeTruthy();
    const wa = $<HTMLAnchorElement>("[data-whatsapp-contador]")!.href;
    expect(decodeURIComponent(wa)).toContain("token=abc");
    expect(decodeURIComponent(wa).toLowerCase()).not.toContain("sua senha é");
  });

  it("revogar: pergunta antes; cancelar não chama o servidor; confirmar tira da lista e libera a vaga", async () => {
    const pedidos: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => { pedidos.push({ url, corpo: JSON.parse(init.body) }); return json({ revogado: "c1", limite: situacaoDoLimite(1) }); }));
    await tela([JOAO, RENATA]);
    avisos.confirmou = false;
    await clicar($('[data-contador="c1"] [data-revogar-contador]'));
    expect(avisos.perguntas[0]).toMatchObject({ perigo: true, confirmarTexto: "Revogar acesso" });
    expect(avisos.perguntas[0].mensagem).toContain("Renata Lima perde o acesso na hora");
    expect(pedidos).toHaveLength(0);

    avisos.confirmou = true;
    await clicar($('[data-contador="c1"] [data-revogar-contador]'));
    expect(pedidos).toEqual([{ url: "/api/contadores/c1", corpo: { acao: "revogar" } }]);
    expect($$("[data-contador]").map((e) => e.dataset.contador)).toEqual(["c2"]);
    expect($("[data-contadores-uso]")?.textContent).toContain("1 de 2");
    expect($<HTMLButtonElement>("[data-convidar-contador]")?.disabled).toBe(false);
    expect(avisos.toasts).toContain("Acesso de Renata Lima revogado.");
  });

  it("o erro do servidor numa linha aparece nela", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ erro: "Muitos convites para esta pessoa em pouco tempo. Tente de novo em 30 min." }, 429)));
    await tela([JOAO]);
    await clicar($("[data-reenviar-contador]"));
    expect($('[data-contador="c2"] [data-contador-erro]')?.textContent).toContain("Muitos convites");
  });
});
