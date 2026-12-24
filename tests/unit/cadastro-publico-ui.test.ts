// @vitest-environment happy-dom
/**
 * Cadastro público da empresa, as telas num DOM de verdade (API simulada):
 *  - /teste-gratis: os planos com teste grátis, a Receita preenche pelo CNPJ, todos os erros de uma vez sem ir ao
 *    servidor, o envio leva o carimbo e o campo escondido, e a tela "Confira o e-mail" mostra o endereço mascarado;
 *  - o link do e-mail: criar a senha, entrar e ir para a Implantação; link vencido mostra o motivo e o caminho.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/teste-gratis", useSearchParams: () => nav.params,
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => createElement("a", { href, ...p }, children) }));
const auth = vi.hoisted(() => ({ signIn: vi.fn(async (_p: string, _o: any) => ({ error: null })) }));
vi.mock("next-auth/react", () => ({ signIn: auth.signIn }));

let root: Root | undefined;
let respostas: Record<string, { status: number; corpo: unknown }> = {};
let chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/cadastro-publico/cadastro-empresa"), import("@/components/cadastro-publico/confirmar-cadastro")]);
}, 120_000);
beforeEach(() => {
  chamadas = []; respostas = {}; nav.push.mockClear(); auth.signIn.mockClear(); nav.params = new URLSearchParams();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : undefined;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo });
    const r = respostas[`${metodo} ${String(url).split("?")[0]}`] ?? { status: 500, corpo: { erro: "sem resposta" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: any) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root!.render(el); });
  await esperar();
  return div;
}
async function clicar(el: Element | null) {
  expect(el).not.toBeNull();
  await act(async () => { (el as HTMLElement).click(); });
  await esperar();
}
async function digitar(el: Element | null, valor: string) {
  expect(el).not.toBeNull();
  const input = el as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
const campo = (div: Element, rotulo: string) => {
  const label = [...div.querySelectorAll("label")].find((l) => l.textContent?.replace(/\*/g, "").trim() === rotulo);
  const id = label?.getAttribute("for");
  return (id ? div.querySelector(`#${CSS.escape(id)}`) : label?.parentElement?.parentElement?.querySelector("input")) as HTMLInputElement | null;
};

const PLANOS = [
  { id: "pC", nome: "Completo", descricao: null, valorCentavos: 69700, diasTeste: 30, limiteTecnicos: 15, limiteUsuariosEscritorio: null, frivoIa: true, licitacoes: true },
];

describe("/teste-gratis: o formulário do cadastro", () => {
  it("o plano com o preço e os dias grátis; enviar vazio marca todos os erros e não vai ao servidor", async () => {
    const { CadastroEmpresa } = await import("@/components/cadastro-publico/cadastro-empresa");
    const div = await montar(createElement(CadastroEmpresa, { planos: PLANOS, carimbo: "123.abc" }));
    const plano = div.querySelector('[data-plano="Completo"]')!;
    expect(plano.getAttribute("aria-checked")).toBe("true");
    expect(plano.textContent).toContain("30 dias grátis, sem cartão");
    expect(plano.textContent).toContain("Técnicos: até 15");
    expect(plano.textContent).toContain("Usuários de escritório: sem limite");
    expect(plano.textContent).toContain("Frivo IA");
    await clicar(div.querySelector("[data-comecar-teste]"));
    expect(chamadas).toHaveLength(0);
    const texto = div.textContent!;
    for (const m of ["CNPJ inválido.", "Informe a razão social.", "E-mail da empresa inválido.", "Informe o nome do responsável.", "E-mail de acesso inválido.", "Aceite os termos de uso e a política de privacidade."]) {
      expect(texto).toContain(m);
    }
  });

  it("Consultar o CNPJ preenche razão social, nome fantasia, e-mail e telefone; CNPJ de quem já usa mostra o motivo no campo", async () => {
    const { CadastroEmpresa } = await import("@/components/cadastro-publico/cadastro-empresa");
    const div = await montar(createElement(CadastroEmpresa, { planos: PLANOS, carimbo: "123.abc" }));
    respostas["GET /api/publico/cadastro/cnpj/11222333000181"] = { status: 200, corpo: { nome: "Clima Bom Ltda", nomeFantasia: "Clima Bom", email: "CONTATO@CB.EXEMPLO", telefone: "(62) 3333-4444" } };
    await digitar(div.querySelector("[data-campo-cnpj]"), "11222333000181");
    expect((div.querySelector("[data-campo-cnpj]") as HTMLInputElement).value).toBe("11.222.333/0001-81");
    await clicar(div.querySelector("[data-consultar-cnpj]"));
    expect(campo(div, "Razão social")?.value).toBe("Clima Bom Ltda");
    expect(campo(div, "Nome fantasia")?.value).toBe("Clima Bom");
    expect(campo(div, "E-mail da empresa")?.value).toBe("contato@cb.exemplo");
    expect(campo(div, "Telefone")?.value).toBe("(62) 3333-4444");

    respostas["GET /api/publico/cadastro/cnpj/90000021000108"] = { status: 409, corpo: { erro: "Esta empresa já usa o Frivo. Peça o acesso ao administrador dela." } };
    await digitar(div.querySelector("[data-campo-cnpj]"), "90000021000108");
    await clicar(div.querySelector("[data-consultar-cnpj]"));
    expect(div.textContent).toContain("Esta empresa já usa o Frivo. Peça o acesso ao administrador dela.");
  });

  it("enviar: leva o plano, o aceite, o carimbo e o campo escondido; depois, Confira o e-mail com o endereço mascarado", async () => {
    const { CadastroEmpresa } = await import("@/components/cadastro-publico/cadastro-empresa");
    const div = await montar(createElement(CadastroEmpresa, { planos: PLANOS, carimbo: "123.abc", cupomInicial: "FUNDADOR" }));
    expect((div.querySelector("[data-campo-cupom]") as HTMLInputElement).value).toBe("FUNDADOR");
    await digitar(div.querySelector("[data-campo-cnpj]"), "11.222.333/0001-81");
    await digitar(campo(div, "Razão social"), "Clima Bom Ltda");
    await digitar(campo(div, "E-mail da empresa"), "contato@cb.exemplo");
    await digitar(campo(div, "Nome"), "Renata Souza");
    await digitar(div.querySelector("[data-campo-email-acesso]"), "renata@cb.exemplo");
    await clicar(div.querySelector("[data-aceite] input"));
    respostas["POST /api/publico/cadastro"] = { status: 200, corpo: { ok: true } };
    await clicar(div.querySelector("[data-comecar-teste]"));
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post.corpo).toMatchObject({ cnpj: "11.222.333/0001-81", planoId: "pC", aceite: true, carimbo: "123.abc", site: null, cupom: "FUNDADOR", nome: "Renata Souza", email: "renata@cb.exemplo" });
    const ok = div.querySelector("[data-cadastro-enviado]")!;
    expect(ok.textContent).toContain("Confira o e-mail");
    // No celular o aviso entra no lugar de um formulário comprido: vem para a tela
    expect(document.activeElement).toBe(ok);
    expect(ok.textContent).toContain("re••••@cb.exemplo");
    expect(ok.textContent).not.toContain("renata@cb.exemplo");
    expect(div.querySelector("[data-link-de-teste]")).toBeNull();
  });

  it("erro do servidor vai para o campo (CNPJ de quem já usa, limite de pedidos)", async () => {
    const { CadastroEmpresa } = await import("@/components/cadastro-publico/cadastro-empresa");
    const div = await montar(createElement(CadastroEmpresa, { planos: PLANOS, carimbo: "123.abc" }));
    await digitar(div.querySelector("[data-campo-cnpj]"), "11.222.333/0001-81");
    await digitar(campo(div, "Razão social"), "Clima Bom Ltda");
    await digitar(campo(div, "E-mail da empresa"), "contato@cb.exemplo");
    await digitar(campo(div, "Nome"), "Renata Souza");
    await digitar(div.querySelector("[data-campo-email-acesso]"), "renata@cb.exemplo");
    await clicar(div.querySelector("[data-aceite] input"));
    respostas["POST /api/publico/cadastro"] = { status: 429, corpo: { erro: "Muitos pedidos em pouco tempo. Tente de novo em 40 min." } };
    await clicar(div.querySelector("[data-comecar-teste]"));
    expect(div.textContent).toContain("Muitos pedidos em pouco tempo. Tente de novo em 40 min.");
    expect(div.querySelector("[data-cadastro-enviado]")).toBeNull();
  });
});

describe("o link do e-mail: criar a senha e entrar", () => {
  it("mostra a empresa e o plano; criar a senha entra e vai para a Implantação", async () => {
    nav.params = new URLSearchParams({ token: "t".repeat(43) });
    respostas["GET /api/publico/cadastro/confirmar"] = { status: 200, corpo: { nome: "Renata Souza", email: "renata@cb.exemplo", empresa: "Clima Bom", plano: "Completo", diasTeste: 30 } };
    respostas["POST /api/publico/cadastro/confirmar"] = { status: 200, corpo: { ok: true, email: "renata@cb.exemplo", destino: "/configuracoes?aba=conta&secao=implantacao" } };
    const { ConfirmarCadastro } = await import("@/components/cadastro-publico/confirmar-cadastro");
    const div = await montar(createElement(ConfirmarCadastro));
    expect(div.textContent).toContain("Acesso de renata@cb.exemplo à Clima Bom. Teste grátis do plano Completo por 30 dias.");
    const [senha, confirmar] = [...div.querySelectorAll('input[type="password"]')];
    await digitar(senha, "SenhaBoa123");
    await digitar(confirmar, "SenhaBoa123");
    await clicar(div.querySelector("[data-criar-senha]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toEqual({ token: "t".repeat(43), senha: "SenhaBoa123", confirmar: "SenhaBoa123" });
    expect(auth.signIn).toHaveBeenCalledWith("credentials", expect.objectContaining({ email: "renata@cb.exemplo", senha: "SenhaBoa123" }));
    expect(nav.push).toHaveBeenCalledWith("/configuracoes?aba=conta&secao=implantacao");
  });

  it("link vencido: o motivo e os caminhos (fazer o cadastro, entrar)", async () => {
    nav.params = new URLSearchParams({ token: "t".repeat(43) });
    respostas["GET /api/publico/cadastro/confirmar"] = { status: 410, corpo: { erro: "O link venceu. Faça o cadastro de novo para receber outro." } };
    const { ConfirmarCadastro } = await import("@/components/cadastro-publico/confirmar-cadastro");
    const div = await montar(createElement(ConfirmarCadastro));
    const r = div.querySelector("[data-link-recusado]")!;
    expect(r.textContent).toContain("O link venceu. Faça o cadastro de novo para receber outro.");
    expect([...r.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/teste-gratis", "/login"]);
  });
});
