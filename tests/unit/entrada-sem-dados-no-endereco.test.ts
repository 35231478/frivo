/**
 * E-mail e senha nunca vão no endereço. Sem o JavaScript (ou antes de ele carregar) o navegador envia o formulário
 * sozinho; sem `method`, ele usa o get e põe cada campo na URL, que fica no histórico e nos registros do servidor.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(), usePathname: () => "/login",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));
vi.mock("@/app/(portal)/portal/actions", () => ({ portalLogin: vi.fn(), portalLogout: vi.fn() }));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const telas = (pasta: string) => readdirSync(path.join(RAIZ, pasta)).filter((f) => f.endsWith(".tsx")).map((f) => `${pasta}/${f}`);

describe("e-mail e senha fora do endereço", () => {
  it("a entrada e o Esqueci minha senha já saem do servidor com o envio por post", async () => {
    const { LoginForm } = await import("@/components/auth/login-form");
    const { EsqueciSenhaForm } = await import("@/components/auth/esqueci-senha-form");
    const { PortalEsqueciSenhaForm } = await import("@/components/portal/portal-esqueci-senha-form");
    for (const Tela of [LoginForm, EsqueciSenhaForm, PortalEsqueciSenhaForm] as React.ComponentType[]) {
      expect(renderToStaticMarkup(createElement(Tela))).toMatch(/<form[^>]* method="post"/);
    }
  });
  it("todo formulário de entrada e de senha, do sistema e do portal, envia por post ou por ação do servidor", () => {
    const arquivos = [...telas("components/auth"), ...telas("components/portal").filter((f) => /senha|login/.test(f))];
    const formularios = arquivos.flatMap((f) => ler(f).split("<form ").slice(1).map((t) => [f, t.split("\n")[0]]));
    expect(formularios.length).toBeGreaterThanOrEqual(10);
    expect(formularios.filter(([, t]) => !/method="post"|action=\{formAction\}/.test(t)).map(([f]) => f)).toEqual([]);
  });
  it("nenhuma tela monta um endereço de entrada com e-mail", () => {
    for (const f of [...telas("components/auth"), ...telas("components/portal")]) expect([f, /[?&](email|senha)=\$\{/.test(ler(f))]).toEqual([f, false]);
  });
});
