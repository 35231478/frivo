// @vitest-environment happy-dom
/**
 * Decisões do Edione (17/12) na ficha do cliente (docs/varredura-16-12/operacional-2.md):
 *  - IN-10: o telefone, o celular e o e-mail do próprio cadastro aparecem em Dados (consulta) e se editam no formulário,
 *    com o formato conferido como nos outros cadastros; quem não edita o cliente não muda nada;
 *  - IN-11: um "Editar" só na ficha, o do cabeçalho (o do bloco Dados saiu);
 *  - IN-20: o cliente se inativa e se reativa (textos), e a aba "Atendimento" entrou no Histórico.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ sp: new URLSearchParams(), push: [] as string[] }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {}, confirmar: async () => false }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.sp, usePathname: () => "/",
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: () => {}, refresh: () => {}, back: () => {} }),
}));

let chamadas: { metodo: string; url: string; corpo?: any }[] = [];
let root: Root; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const $ = <T extends Element = HTMLElement>(sel: string, base: ParentNode = caixa) => base.querySelector(sel) as T | null;
const $$ = (sel: string, base: ParentNode = caixa) => [...base.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null | undefined) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); }
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await flush();
}
const campo = (nome: string) => $(`input[name="${nome}"]`) as HTMLInputElement | null;

async function montar(props: Record<string, unknown>, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ClienteForm } = await import("@/components/forms/cliente-form");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ClienteForm, props as any) })); });
  await flush();
}

beforeEach(() => {
  nav.sp = new URLSearchParams(); nav.push = []; chamadas = [];
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const metodo = (init?.method ?? "GET").toUpperCase();
    const url = String(u);
    chamadas.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const corpo = url.includes("/atendimentos") ? { atividades: [] } : url.includes("/historico") ? { eventos: [] } : metodo === "PUT" ? { id: "cl1" } : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const CLIENTE: any = {
  id: "cl1", nome: "Clínica Fictícia Ltda", nomeFantasia: "Clínica Fictícia", tipoPessoa: "JURIDICA", cpfCnpj: "11222333000181",
  ativo: true, statusFinanceiro: "ADIMPLENTE", logo: null, observacoes: null,
  telefone: "6233334444", celular: "62988887777", email: "recepcao@clinica.exemplo",
  unidades: [], anexos: [], contatosCliente: [], interacoes: [], _count: { contratos: 0 },
};

describe("IN-10: telefone, celular e e-mail do cadastro", () => {
  const naGeral = (c: string) => $(`[data-campo-cliente="${c}"]`) as HTMLInputElement | null;

  it("a Geral mostra os três no bloco Dados do cliente, formatados e editáveis ali, como no Field (linha 112)", async () => {
    await montar({ initialData: CLIENTE, consulta: true });
    expect(naGeral("telefone")!.value).toBe("(62) 3333-4444");
    expect(naGeral("celular")!.value).toBe("(62) 98888-7777");
    expect(naGeral("email")!.value).toBe("recepcao@clinica.exemplo");
    expect(naGeral("nome")!.value).toBe("Clínica Fictícia");
    expect(naGeral("cpfCnpj")!.value).toBe("11.222.333/0001-81");
    // sem mudança, nada para salvar
    expect($("[data-salvar-geral]")).toBeNull();
  });

  it("sem os dados, o campo vazio; número fora do padrão aparece como foi gravado", async () => {
    await montar({ initialData: { ...CLIENTE, telefone: "0800 123", celular: null, email: "" }, consulta: true });
    expect([naGeral("telefone")!.value, naGeral("celular")!.value, naGeral("email")!.value]).toEqual(["0800 123", "", ""]);
  });

  it("mudou: Cancelar volta como estava; Salvar manda só o que mudou, com o nome no fantasia (a razão social não muda)", async () => {
    await montar({ initialData: CLIENTE, consulta: true });
    await digitar(naGeral("nome"), "Clínica Nova");
    await clicar($$("button", $("[data-salvar-geral]")!).find((b) => txt(b) === "Cancelar"));
    expect(naGeral("nome")!.value).toBe("Clínica Fictícia");
    await digitar(naGeral("nome"), "Clínica Nova");
    await digitar(naGeral("telefone"), "(62) 3333-5555");
    await clicar($$("button", $("[data-salvar-geral]")!).find((b) => txt(b) === "Salvar"));
    expect(chamadas.filter((c) => c.metodo === "PATCH")).toEqual([{ metodo: "PATCH", url: "/api/clientes/cl1", corpo: { telefone: "(62) 3333-5555", nomeFantasia: "Clínica Nova" } }]);
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    expect($("[data-salvar-geral]")).toBeNull();
  });

  it("documento errado: a mensagem fica no campo e nada é enviado", async () => {
    await montar({ initialData: CLIENTE, consulta: true });
    await digitar(naGeral("cpfCnpj"), "11.222.333/0001-00");
    await clicar($$("button", $("[data-salvar-geral]")!).find((b) => txt(b) === "Salvar"));
    expect(txt($("[data-campos-geral] [data-erro-campo]"))).toContain("CNPJ");
    expect(chamadas.some((c) => c.metodo === "PATCH")).toBe(false);
  });

  it("sem a permissão de editar, os dados são texto, sem caixa de campo", async () => {
    await montar({ initialData: { ...CLIENTE, celular: null }, consulta: true }, montarPermissoes({ clientes: ["visualizar"] }));
    expect($("[data-texto-geral]")).toBeTruthy();
    expect(txt($('[data-campo-cliente="telefone"]'))).toBe("(62) 3333-4444");
    expect(txt($('[data-campo-cliente="celular"]'))).toBe("—");
    expect($("[data-campos-geral]")).toBeNull();
  });

  it("nome, documento e endereço aparecem uma vez só (linha 113)", async () => {
    const end = { numero: "10", complemento: null, bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: "74000000" };
    await montar({ initialData: { ...CLIENTE, endereco: "Rua A", ...end, unidades: [{ id: "u1", nome: "Matriz", principal: true, ativo: true, logradouro: "Rua A", ...end }] }, consulta: true });
    expect(txt(caixa)).not.toContain("11.222.333/0001-81");
    expect($('[data-ficha-secao="endereco"]')).toBeNull();
    expect(txt($("[data-subtitulo-cliente]"))).toBe("Clínica Fictícia Ltda · Goiânia/GO");
    expect(txt(caixa).split("Clínica Fictícia Ltda").length - 1).toBe(1);
  });

  it("a edição traz os três em Dados gerais, já preenchidos, e o salvar manda o que mudou", async () => {
    await montar({ initialData: CLIENTE });
    expect($('[data-aba="geral"]')!.getAttribute("aria-expanded")).toBe("true");
    const painel = $('[data-aba-painel="geral"] [data-contato-do-cadastro]')!;
    expect(painel).toBeTruthy();
    expect($$("label", painel).map(txt)).toEqual(["Telefone", "Celular", "E-mail"]);
    expect(campo("email")!.value).toBe("recepcao@clinica.exemplo");
    expect(campo("telefone")!.value.replace(/\D/g, "")).toBe("6233334444");
    expect(campo("celular")!.value.replace(/\D/g, "")).toBe("62988887777");
    await digitar(campo("email"), "contato@clinica.exemplo");
    await digitar(campo("celular"), "(62) 99999-0000");
    await clicar($("[data-salvar-cliente]"));
    const put = chamadas.find((c) => c.metodo === "PUT");
    expect(put?.url).toBe("/api/clientes/cl1");
    expect(put?.corpo).toMatchObject({ email: "contato@clinica.exemplo", celular: "(62) 99999-0000" });
    expect(put?.corpo.telefone.replace(/\D/g, "")).toBe("6233334444");
  });

  it("e-mail e telefone fora do formato ficam no campo e não salvam", async () => {
    await montar({ initialData: CLIENTE });
    await digitar(campo("email"), "recepcao@");
    await digitar(campo("telefone"), "3333");
    await clicar($("[data-salvar-cliente]"));
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    const erro = (nome: string) => txt($(`[data-campo-nome="${nome}"] [data-erro-campo]`));
    expect(erro("email")).toBe("E-mail inválido: confira o endereço.");
    expect(erro("telefone")).toBe("Telefone incompleto: informe o DDD e o número.");
  });

  it("quem não edita o cliente vê os campos travados", async () => {
    await montar({ initialData: CLIENTE }, montarPermissoes({ clientes: ["visualizar"] }));
    expect(campo("email")!.closest("fieldset")!.disabled).toBe(true);
    expect($("[data-salvar-cliente]")).toBeNull();
  });

  it("o cliente novo também tem os três campos", async () => {
    await montar({});
    expect(campo("telefone")).toBeTruthy();
    expect(campo("celular")).toBeTruthy();
    expect(campo("email")).toBeTruthy();
  });
});

describe("IN-11: um Editar só na ficha", () => {
  it("fica o do cabeçalho; o bloco Dados do cliente não tem Editar", async () => {
    await montar({ initialData: CLIENTE, consulta: true });
    const editar = $$("a").filter((a) => txt(a) === "Editar");
    expect(editar.length).toBe(1);
    expect(editar[0].hasAttribute("data-editar-cliente")).toBe(true);
    expect(editar[0].closest("[data-cabecalho-cliente]")).toBeTruthy();
    expect(editar[0].getAttribute("href")).toBe("/clientes/cl1/editar");
    expect($("[data-editar-dados-cliente]")).toBeNull();
    // os únicos links do bloco são os do telefone (ligar ou WhatsApp)
    expect($$("a", $("[data-dados-cliente-field]")!).every((a) => /^tel:|wa\.me|whatsapp/.test(a.getAttribute("href") ?? ""))).toBe(true);
  });

  it("sem permissão de editar, nenhum Editar", async () => {
    await montar({ initialData: CLIENTE, consulta: true }, montarPermissoes({ clientes: ["visualizar"] }));
    expect($$("a").filter((a) => txt(a) === "Editar").length).toBe(0);
  });
});

describe("IN-20: Inativo e a aba Histórico", () => {
  it("cliente inativo: o selo diz Inativo e o botão Reativar", async () => {
    await montar({ initialData: { ...CLIENTE, ativo: false }, consulta: true });
    expect(txt($('[data-sinal="inativo"]'))).toBe("Inativo");
    // Tela única (22/12): Reativar fica em Mais opções do cadastro aberto
    await clicar($("[data-mais-acoes-cliente]"));
    expect(txt(document.querySelector("[data-inativar-cliente]"))).toBe("Reativar");
    expect(txt(caixa)).not.toMatch(/rquiv/);
  });

  it("sem aba Atendimento; o Histórico abre nas atividades e tem as OS do cliente", async () => {
    await montar({ initialData: CLIENTE, consulta: true });
    expect($$("[data-abas-cliente] button").map(txt)).toEqual(["Geral", "Anexos0", "Histórico", "Portal", "Comunicação"]);
    await clicar($('[data-aba="historico"]'));
    expect(chamadas.some((c) => c.url === "/api/clientes/cl1/atendimentos")).toBe(true);
    expect(txt($("[data-aba-painel='historico']"))).toContain("Nenhuma atividade para este cliente.");
    await clicar($('[data-vista-historico="os"]'));
    expect(chamadas.some((c) => c.url.startsWith("/api/ordens?") && c.url.includes("clienteId=cl1"))).toBe(true);
  });

  it("?aba=atendimento (link antigo) abre o Histórico, também na edição; o Editar leva para a mesma aba", async () => {
    await montar({ initialData: CLIENTE, consulta: true, abaInicial: "atendimento" });
    expect($('[data-aba="historico"]')!.getAttribute("aria-selected")).toBe("true");
    expect($("[data-editar-cliente]")!.getAttribute("href")).toBe("/clientes/cl1/editar?aba=historico");
    await act(async () => root.unmount()); caixa.remove();
    await montar({ initialData: CLIENTE, abaInicial: "atendimento" });
    expect($('[data-aba="historico"]')!.getAttribute("aria-expanded")).toBe("true");
    expect($('[data-aba="atendimento"]')).toBeNull();
  });
});
