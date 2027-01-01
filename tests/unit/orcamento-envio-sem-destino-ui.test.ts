// @vitest-environment happy-dom
/** Primeira hora: cliente sem e-mail ou celular. A janela Compartilhar pede o que falta ali, grava no cadastro e envia. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { AcoesEnvio } from "@/components/orcamento/acoes-envio";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams() }));

let root: Root;
let email = "", celular = "";
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const aba = { closed: false, location: { href: "" }, opener: null, close: vi.fn() };
beforeEach(() => {
  email = ""; celular = ""; chamadas.length = 0;
  vi.stubGlobal("open", vi.fn(() => aba));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const corpo = JSON.parse(String(init.body));
    chamadas.push({ url, metodo: String(init.method), corpo });
    const json = (d: object, status = 200) => new Response(JSON.stringify(d), { status });
    if (url === "/api/clientes/c1") {
      if (corpo.email && !corpo.email.includes("@")) return json({ erro: "E-mail inválido" }, 400);
      email = corpo.email ?? email; celular = corpo.celular ?? celular;
      return json({});
    }
    if (corpo.canal === "EMAIL") return email ? json({ emailEnviado: true, para: email }) : json({ erro: "Cliente sem e-mail. Preencha o e-mail no cadastro para enviar o orçamento.", falta: "EMAIL" }, 400);
    return celular ? json({ whatsappUrl: "https://wa.me/55" }) : json({ erro: "Cliente sem celular.", falta: "WHATSAPP" }, 400);
  }));
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (s: string) => { await act(async () => { $(s)!.click(); }); await esperar(); };
const escrever = (v: string) => act(async () => {
  const el = $("[data-campo-destino]")!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
async function montar(permissoes: unknown = permissoesTotais()) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoes as any,
    children: createElement(AcoesEnvio, { orcamentoId: "o1", clienteId: "c1", codigo: "ORC-1", tokenPublico: "tk", status: "RASCUNHO" }) })); });
}

it("e-mail: pede no lugar, grava no cadastro e envia; e-mail errado diz o motivo e não envia", async () => {
  await montar();
  await clicar("[data-enviar-email]");
  expect($("[data-falta-destino=EMAIL]")!.textContent).toContain("E-mail do cliente");
  await escrever("marta");
  await clicar("[data-salvar-e-enviar]");
  expect($("[data-feedback-envio]")!.textContent).toBe("E-mail inválido");
  expect(chamadas.filter((c) => c.url.endsWith("/enviar"))).toHaveLength(1);
  await escrever("marta@cliente.exemplo");
  await clicar("[data-salvar-e-enviar]");
  expect(chamadas.at(-2)).toEqual({ url: "/api/clientes/c1", metodo: "PATCH", corpo: { email: "marta@cliente.exemplo" } });
  expect($("[data-feedback-envio]")!.textContent).toBe("E-mail enviado para marta@cliente.exemplo.");
  expect($("[data-falta-destino]")).toBeNull();
});

it("WhatsApp: pede o celular e abre a conversa", async () => {
  await montar();
  await clicar("[data-enviar-whatsapp]");
  await escrever("41999990000");
  await clicar("[data-salvar-e-enviar]");
  expect(chamadas.at(-2)!.corpo).toEqual({ celular: "(41) 99999-0000" });
  expect(aba.location.href).toBe("https://wa.me/55");
});

it("quem não edita clientes lê o que falta, sem o campo", async () => {
  await montar(montarPermissoes({ orcamentos: ["visualizar", "editar"] }));
  await clicar("[data-enviar-email]");
  expect($("[data-falta-destino]")).toBeNull();
  expect($("[data-feedback-envio]")!.textContent).toContain("Preencha o e-mail no cadastro");
});
