// @vitest-environment happy-dom
/**
 * Acesso e contador, PR 2, as telas:
 *  - Perfis de acesso: a caixa "Exigir verificação em duas etapas" abre com o valor do perfil e vai no salvar;
 *  - Meu perfil › Segurança: exigida pelo perfil, não há "Desativar" (e a tela diz por quê);
 *  - Acesso do usuário: o administrador vê se está ligada e zera, com confirmação; desligada, sem o botão.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesVazias } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
const salvo = vi.hoisted(() => ({ corpo: null as any }));
vi.mock("@/components/cadastros/cadastro-padrao", () => ({
  salvarCadastro: vi.fn(async (_e: string, _id: string | null, corpo: any) => { salvo.corpo = JSON.parse(JSON.stringify(corpo)); return { ok: true, item: { id: "p1", ...corpo } }; }),
}));
const avisos = vi.hoisted(() => ({ confirmou: true, perguntas: [] as any[], toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  confirmar: vi.fn(async (o: any) => { avisos.perguntas.push(o); return avisos.confirmou; }),
  toast: vi.fn((t: string) => { avisos.toasts.push(t); }),
}));

let root: Root | null = null, caixa: HTMLDivElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount()); caixa?.remove(); root = null; caixa = null;
  salvo.corpo = null; avisos.perguntas = []; avisos.toasts = []; avisos.confirmou = true;
  vi.unstubAllGlobals();
});
const montar = async (el: ReturnType<typeof createElement>) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const botao = (texto: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.includes(texto)) ?? null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

describe("Perfis de acesso: exigir a verificação em duas etapas", () => {
  const abrir = async (exigirDoisFatores?: boolean) => {
    const { EditorPerfil } = await import("@/components/cadastros/editores/editor-perfil");
    const item = { id: "p1", nome: "Financeiro", tipo: "PERSONALIZADO", cor: "#8B5CF6", descricao: "", permissoes: permissoesVazias(), exigirDoisFatores };
    await montar(createElement(EditorPerfil, { item, aberto: true, onFechar: () => {}, onSalvo: () => {} } as any));
  };
  const caixaExigir = () => $<HTMLInputElement>("[data-exigir-2fa] input[type=checkbox]");

  it("abre desmarcada no perfil que não exige; marcar vai no salvar", async () => {
    await abrir(undefined);
    expect($("[data-exigir-2fa]")?.textContent).toContain("Exigir verificação em duas etapas");
    expect(caixaExigir()!.checked).toBe(false);
    await clicar(caixaExigir());
    await clicar(botao("Salvar"));
    expect(salvo.corpo.exigirDoisFatores).toBe(true);
  });

  it("abre marcada no perfil que exige; desmarcar vai no salvar", async () => {
    await abrir(true);
    expect(caixaExigir()!.checked).toBe(true);
    await clicar(caixaExigir());
    await clicar(botao("Salvar"));
    expect(salvo.corpo.exigirDoisFatores).toBe(false);
  });

  it("perfil novo do tipo Contador nasce exigindo (decisão de 22/12; dá para desmarcar); o Contador que já existe abre como está", async () => {
    const { EditorPerfil } = await import("@/components/cadastros/editores/editor-perfil");
    await montar(createElement(EditorPerfil, { item: null, aberto: true, onFechar: () => {}, onSalvo: () => {} } as any));
    expect(caixaExigir()!.checked).toBe(false);
    const tipo = $<HTMLSelectElement>("select")!;
    await act(async () => { tipo.value = "CONTADOR"; tipo.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(caixaExigir()!.checked).toBe(true);
    const nome = $<HTMLInputElement>("input:not([type=checkbox])")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(nome, "Contador externo");
      nome.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar(botao("Criar perfil"));
    expect(salvo.corpo).toMatchObject({ tipo: "CONTADOR", exigirDoisFatores: true });

    await act(async () => root?.unmount()); caixa?.remove();
    const item = { id: "p9", nome: "Contador", tipo: "CONTADOR", cor: "#8B5CF6", descricao: "", permissoes: permissoesVazias(), exigirDoisFatores: false };
    await montar(createElement(EditorPerfil, { item, aberto: true, onFechar: () => {}, onSalvo: () => {} } as any));
    expect(caixaExigir()!.checked).toBe(false);
  });
});

describe("Meu perfil › Segurança com o 2FA exigido", () => {
  const abrir = async (estado: Record<string, unknown>) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(estado), { status: 200 })));
    const { DoisFatores } = await import("@/components/perfil/dois-fatores");
    await montar(createElement(DoisFatores));
  };

  it("exigida: sem Desativar, com o aviso; ainda gera códigos novos", async () => {
    await abrir({ ativo: true, ativadoEm: "2027-01-10T12:00:00.000Z", codigosRestantes: 8, exigido: true });
    expect($("[data-desativar-2fa]")).toBeNull();
    expect($("[data-2fa-exigida]")?.textContent).toBe("Exigida pelo seu perfil de acesso.");
    expect($("[data-novos-codigos]")).toBeTruthy();
  });

  it("não exigida: Desativar continua", async () => {
    await abrir({ ativo: true, ativadoEm: "2027-01-10T12:00:00.000Z", codigosRestantes: 8, exigido: false });
    expect($("[data-desativar-2fa]")).toBeTruthy();
    expect($("[data-2fa-exigida]")).toBeNull();
  });
});

describe("Acesso do usuário: o administrador zera o 2FA", () => {
  const ESTADO = { email: "bruno@x.com", temLogin: true, acessoAtivo: true, role: "OPERADOR", situacao: "ATIVO", convite: null, podeConvidar: true };
  const chamadas: { url: string; corpo: any }[] = [];
  const abrir = async (doisFatores: Record<string, unknown>, resposta = { status: 200, corpo: { ...ESTADO, doisFatores: { ativo: false, ativadoEm: null, exigido: true } } as any }) => {
    chamadas.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url, corpo: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
    }));
    const { ModalAcessoUsuario } = await import("@/components/cadastros/editores/editor-usuario");
    await montar(createElement(ModalAcessoUsuario, {
      usuario: { id: "uB", nome: "Bruno Lima", email: "bruno@x.com" }, inicial: { ...ESTADO, doisFatores } as any, onFechar: () => {},
    }));
  };

  it("ligada: mostra desde quando; Zerar pergunta e manda zerar-2fa; a tela passa a desligada", async () => {
    await abrir({ ativo: true, ativadoEm: "2027-01-10T12:00:00.000Z", exigido: true });
    expect($("[data-2fa-usuario]")?.getAttribute("data-2fa-usuario")).toBe("ligada");
    expect($("[data-2fa-usuario]")?.textContent).toContain("Ligada desde");
    await clicar($("[data-zerar-2fa]"));
    expect(avisos.perguntas[0].titulo).toBe("Zerar a verificação em duas etapas");
    expect(avisos.perguntas[0].mensagem).toContain("Bruno entra de novo com a senha e liga a verificação no celular novo");
    expect(chamadas).toEqual([{ url: "/api/usuarios/uB/acesso", corpo: { acao: "zerar-2fa" } }]);
    expect($("[data-2fa-usuario]")?.getAttribute("data-2fa-usuario")).toBe("desligada");
    expect($("[data-2fa-usuario]")?.textContent).toContain("O perfil exige: liga no próximo acesso.");
    expect($("[data-zerar-2fa]")).toBeNull();
    expect(avisos.toasts).toContain("Verificação em duas etapas zerada.");
  });

  it("não confirmou: nada é enviado", async () => {
    avisos.confirmou = false;
    await abrir({ ativo: true, ativadoEm: "2027-01-10T12:00:00.000Z", exigido: false });
    await clicar($("[data-zerar-2fa]"));
    expect(chamadas).toEqual([]);
    expect($("[data-2fa-usuario]")?.getAttribute("data-2fa-usuario")).toBe("ligada");
  });

  it("a rota recusou: a mensagem dela aparece e a tela continua ligada", async () => {
    await abrir({ ativo: true, ativadoEm: "2027-01-10T12:00:00.000Z", exigido: false }, { status: 403, corpo: { erro: "Este usuário tem acessos além dos do usuário atual" } });
    await clicar($("[data-zerar-2fa]"));
    expect(avisos.toasts).toContain("Este usuário tem acessos além dos do usuário atual");
    expect($("[data-2fa-usuario]")?.getAttribute("data-2fa-usuario")).toBe("ligada");
  });

  it("desligada: sem o botão; mostra quem zerou e quando", async () => {
    await abrir({ ativo: false, ativadoEm: null, exigido: false, zerado: { em: "2027-01-12T15:00:00.000Z", por: "Ana Admin" } });
    expect($("[data-2fa-usuario]")?.textContent).toContain("Desligada.");
    expect($("[data-zerar-2fa]")).toBeNull();
    expect($("[data-2fa-zerada]")?.textContent).toBe("Zerada por Ana Admin em 12/01/2027.");
  });
});
