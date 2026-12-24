// @vitest-environment happy-dom
/**
 * Auditoria Conta Azul, linhas 309 e 312:
 *  - a lista de usuários são cartões juntos por perfil, com Tipo de usuário e Login;
 *  - as permissões se mudam dentro do usuário: o salvar cria o perfil só da pessoa, e o perfil dos outros não muda.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { planoDoPerfil } from "@/lib/perfis/perfil-da-pessoa";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", async (o) => ({ ...(await o<typeof import("@/components/ui/avisos")>()), toast: () => {}, confirmar: async () => true }));

const PERFIL = { id: "p1", nome: "Atendimento", tipo: "ADMINISTRATIVO", cor: "#123456", ativo: true, permissoes: montarPermissoes({ clientes: ["visualizar"] }), _count: { usuarios: 3, colaboradores: 0 } };
const u = (x: object) => ({ id: "x", nome: "X", email: "x@ficticio.test", role: "OPERADOR", ativo: true, ultimoAcesso: null, perfilAcessoId: null, perfilAcesso: null, ...x });
const USUARIOS = [
  u({ id: "u1", nome: "Ana", email: "ana@ficticio.test", role: "ADMIN", ultimoAcesso: "2026-12-01T12:00:00.000Z" }),
  u({ id: "u2", nome: "Bia", email: "bia@ficticio.test", perfilAcessoId: "p1", perfilAcesso: PERFIL }),
  u({ id: "u3", nome: "Caio", email: "caio@ficticio.test", perfilAcessoId: "p1", perfilAcesso: PERFIL }),
];
let root: Root; let caixa: HTMLDivElement;
let gravacoes: { url: string; metodo: string; corpo: any }[]; let recusarUsuario: boolean;
const todos = (s: string) => Array.from(document.body.querySelectorAll<HTMLElement>(s));
const espera = async (ms = 0) => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const clicar = async (el?: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => { el!.click(); }); await espera(); };

beforeEach(() => {
  gravacoes = []; recusarUsuario = false;
  globalThis.fetch = vi.fn(async (url: any, init: any) => {
    const metodo = init?.method ?? "GET", caminho = String(url);
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (metodo !== "GET") {
      const corpo = JSON.parse(init.body); gravacoes.push({ url: caminho, metodo, corpo });
      if (caminho.includes("/perfis-acesso")) return json({ ...corpo, id: "p9", ativo: true }, 201);
      return recusarUsuario ? json({ erro: "E-mail já usado.", campos: { email: "E-mail já usado." } }, 409) : json({ ...corpo, id: "u2", ativo: true });
    }
    if (caminho.includes("/perfis-acesso")) return json([PERFIL]);
    return json({ itens: USUARIOS, total: USUARIOS.length, pagina: 1, porPagina: 50, contagem: { ativos: 3, inativos: 0, todos: 3 } });
  }) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); });
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); }); await espera(5);
}
async function abrirEditor(item: any) {
  const { criarEditorUsuario } = await import("@/components/cadastros/editores/editor-usuario");
  await montar(createElement(criarEditorUsuario("u1"), { item, aberto: true, onFechar: () => {}, onSalvo: () => {} } as any));
}
const botao = (t: string) => todos("button").find((b) => b.textContent?.trim() === t);
const CRIAR = '[data-permissao="clientes.criar"]';

describe("Usuários em cartões por perfil", () => {
  it("um grupo por perfil, com Tipo de usuário e Login; quem não entrou aparece Pendente", async () => {
    const { UsuariosTela } = await import("@/components/cadastros/telas/usuarios");
    await montar(createElement(UsuariosTela, { usuarioAtualId: "u1" }));
    expect(todos("[data-grupo-de-cartoes]").map((g) => [g.dataset.grupoDeCartoes, g.querySelectorAll("li[data-linha]").length])).toEqual([["Administrador", 1], ["Atendimento", 2]]);
    const bia = todos('li[data-linha="u2"]')[0];
    expect(bia.textContent).toContain("Tipo de usuário"); expect(bia.textContent).toContain("Login");
    expect(bia.querySelector("[data-login-do-usuario]")!.textContent).toBe("bia@ficticio.test");
    expect(bia.querySelector("[data-usuario-pendente]")).toBeTruthy();
    expect(document.querySelector("table")).toBeNull();
  });
});

describe("Permissões dentro do usuário", () => {
  it("mudar uma permissão cria o perfil só da pessoa e grava nela", async () => {
    await abrirEditor(USUARIOS[1]);
    expect((todos(CRIAR)[0] as HTMLInputElement).checked).toBe(false);
    await clicar(todos(CRIAR)[0]);
    expect(todos("[data-aviso-perfil-proprio]")[0].textContent).toContain("O perfil Atendimento não muda");
    await clicar(botao("Salvar"));
    expect(gravacoes.map((g) => [g.metodo, g.url])).toEqual([["POST", "/api/cadastros/perfis-acesso"], ["PATCH", "/api/cadastros/usuarios/u2"]]);
    expect(gravacoes[0].corpo).toMatchObject({ nome: "Atendimento (Bia)", tipo: "ADMINISTRATIVO", cor: "#123456" });
    expect(gravacoes[0].corpo.permissoes.clientes).toMatchObject({ visualizar: true, criar: true });
    expect(gravacoes[1].corpo.perfilAcessoId).toBe("p9");
  });

  it("marcar e desmarcar volta ao que era: grava só o usuário", async () => {
    await abrirEditor(USUARIOS[1]);
    await clicar(todos(CRIAR)[0]); await clicar(todos(CRIAR)[0]);
    await clicar(botao("Salvar"));
    expect(gravacoes.map((g) => g.url)).toEqual(["/api/cadastros/usuarios/u2"]);
    expect(gravacoes[0].corpo.perfilAcessoId).toBe("p1");
  });

  it("o usuário foi recusado depois de o perfil nascer: a nova tentativa usa o mesmo perfil", async () => {
    await abrirEditor(USUARIOS[1]);
    await clicar(todos(CRIAR)[0]);
    recusarUsuario = true; await clicar(botao("Salvar"));
    recusarUsuario = false; await clicar(botao("Salvar"));
    expect(gravacoes.map((g) => [g.metodo, g.url.replace("/api/cadastros/", "")])).toEqual([["POST", "perfis-acesso"], ["PATCH", "usuarios/u2"], ["PATCH", "perfis-acesso/p9"], ["PATCH", "usuarios/u2"]]);
  });

  it("o próprio perfil não se edita aqui", async () => {
    await abrirEditor({ ...USUARIOS[1], id: "u1" });
    expect(todos("[data-permissao]")).toHaveLength(0);
  });

  it("perfil que já é só da pessoa é atualizado; compartilhado, padrão do sistema ou recém-escolhido vira outro", () => {
    const so = { ...PERFIL, _count: { usuarios: 1, colaboradores: 0 } };
    expect(planoDoPerfil(so, "Bia", true).id).toBe("p1");
    const outros: [typeof so & { padraoSistema?: boolean }, boolean][] = [[PERFIL, true], [{ ...so, padraoSistema: true }, true], [so, false], [{ ...so, _count: { usuarios: 1, colaboradores: 1 } }, true]];
    for (const [p, ja] of outros) expect(planoDoPerfil(p, "Bia", ja).id).toBeNull();
    expect(String(planoDoPerfil({ ...PERFIL, nome: "P".repeat(80) }, "N".repeat(120), false).novo.nome).length).toBeLessThanOrEqual(80);
  });
});
