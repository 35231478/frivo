// @vitest-environment happy-dom
/**
 * Acessos por local (#607, PR 3; PC2-16), a tela: Cliente › Portal.
 *  - o limite: "2 de 3 acessos em uso", o número com o padrão de exemplo; salvar manda o número (vazio = padrão);
 *  - cada contato mostra o papel e os locais;
 *  - salvar sem mexer nos locais não manda papel (o contato de hoje fica como está);
 *  - "Só alguns locais": escolhe os locais e o padrão; as permissões do Administrador ficam desligadas;
 *  - já há um Administrador: a tela pergunta o que acontece com ele e manda a escolha.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const ACESSOS = { limite: 3, limiteDaFicha: null, limitePadrao: 3, usados: 2, valendo: true, locais: [{ id: "uN", nome: "Unidade Norte" }, { id: "uS", nome: "Unidade Sul" }] };
const CONTATOS = [
  { id: "ct1", nome: "Carlos", email: "carlos@x.test", temAcesso: true, papelPortal: "ADMINISTRADOR", locaisPortal: [] },
  { id: "ct2", nome: "Rui", email: "rui@x.test", temAcesso: true, papelPortal: "LOCAL", locaisPortal: [{ unidadeId: "uS", padrao: true }] },
  { id: "ct3", nome: "Paula", email: "paula@x.test", temAcesso: true, papelPortal: null, locaisPortal: [] },
];

beforeEach(() => {
  pedidos = [];
  respostas = { "GET /api/clientes/cli1/contatos": { status: 200, corpo: CONTATOS }, "GET /api/clientes/cli1/portal-acessos": { status: 200, corpo: ACESSOS } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
});
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (s: string, de: ParentNode = caixa) => de.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null = caixa) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const linha = (nome: string) => [...caixa.querySelectorAll(".border.rounded-lg.p-3.space-y-2")].find((e) => texto(e).startsWith(nome)) as HTMLElement;
const abrir = async (nome: string) => clicar([...linha(nome).querySelectorAll("button")].find((b) => texto(b).includes("Gerenciar acesso ao portal")));
const ultimoPut = () => pedidos.filter((p) => p.metodo === "PUT").at(-1)!;

async function montar(consulta = false) {
  const { PortalContatos } = await import("@/components/forms/portal-contatos");
  await act(async () => { raiz.render(createElement(PortalContatos, { clienteId: "cli1", ativo: true, consulta, onGerenciar: () => {} })); });
  await esperar();
}

describe("Cliente › Portal: papel, locais e limite", () => {
  it("o limite e a linha de cada contato", async () => {
    await montar();
    expect(texto($("[data-acessos-em-uso]"))).toBe("2 de 3 acessos em uso");
    expect(($("[data-limite-input]") as HTMLInputElement).placeholder).toBe("Padrão: 3");
    expect([...caixa.querySelectorAll("[data-papel-portal]")].map((e) => texto(e))).toEqual([
      "Administrador · todos os locais", "Usuário de local · Unidade Sul", "Todos os locais",
    ]);
  });

  it("rede com 40 locais e um contato por local: a pesquisa acha a pessoa e o local, sem acento, e o marcado fica à vista", async () => {
    const locais = Array.from({ length: 40 }, (_, i) => ({ id: `u${i + 1}`, nome: i === 3 ? "Unidade Alto da Glória" : `Unidade ${String(i + 1).padStart(2, "0")}` }));
    respostas["GET /api/clientes/cli1/portal-acessos"].corpo = { ...ACESSOS, limite: 44, locais };
    respostas["GET /api/clientes/cli1/contatos"].corpo = locais.map((l, i) => ({ id: `r${i + 1}`, nome: `Pessoa ${String(i + 1).padStart(2, "0")}`, email: `p${i + 1}@x.test`, temAcesso: true, papelPortal: "LOCAL", locaisPortal: [{ unidadeId: l.id, padrao: true }] }));
    await montar();
    const digitar = async (el: HTMLElement | null, v: string) => { expect(el).toBeTruthy(); await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); }); };
    expect(caixa.querySelectorAll("[data-papel-portal]")).toHaveLength(40);
    await digitar($("[data-busca-contatos]"), "gloria");
    expect(caixa.querySelectorAll("[data-papel-portal]")).toHaveLength(1);
    await abrir("Pessoa 04");
    await digitar($("[data-busca-locais] input"), "unidade 10");
    expect(caixa.querySelectorAll("[data-escolha-locais] [data-local]")).toHaveLength(1);
    await clicar($('[data-local="u10"]'));
    expect(texto($("[data-locais-marcados]"))).toBe("Unidade Alto da Glória, Unidade 10");
    await digitar($("[data-busca-contatos]"), "ninguém");
    expect(texto()).toContain("Nenhum contato encontrado.");
  });

  it("na ficha em consulta, a pesquisa funciona e os acessos seguem desligados", async () => {
    respostas["GET /api/clientes/cli1/contatos"].corpo = Array.from({ length: 12 }, (_, i) => ({ id: `r${i + 1}`, nome: `Pessoa ${i + 1}`, email: `p${i + 1}@x.test`, temAcesso: true, papelPortal: "LOCAL", locaisPortal: [] }));
    await montar(true);
    expect($("[data-busca-contatos]")!.closest("fieldset")).toBeNull();
    const travas = [...caixa.querySelectorAll("fieldset")] as HTMLFieldSetElement[];
    expect(travas.map((f) => f.disabled)).toEqual([true, true]);
    for (const b of caixa.querySelectorAll("button, input:not([data-busca-contatos])")) expect(b.closest("fieldset"), b.outerHTML.slice(0, 80)).not.toBeNull();
  });

  it("com poucos contatos e locais, a aba é a de antes: sem pesquisa", async () => {
    await montar();
    await abrir("Rui");
    expect($("[data-busca-contatos]")).toBeNull();
    expect($("[data-busca-locais]")).toBeNull();
  });

  it("salvar o limite manda o número", async () => {
    await montar();
    const input = $("[data-limite-input]") as HTMLInputElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "5"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-salvar-limite]"));
    expect(pedidos.find((p) => p.metodo === "PATCH")).toMatchObject({ url: "/api/clientes/cli1/portal-acessos", corpo: { limite: 5 } });
  });

  it("salvar sem mexer nos locais não manda papel", async () => {
    await montar();
    await abrir("Paula");
    respostas["PUT /api/clientes/cli1/contatos/ct3/acesso-portal"] = { status: 200, corpo: { temAcesso: true } };
    await clicar($("[data-salvar-acesso]", linha("Paula")));
    expect(ultimoPut().corpo.papel).toBeUndefined();
    expect(ultimoPut().corpo.locais).toBeUndefined();
  });

  it("sem papel: nenhuma opção marcada, com a frase; Todos os locais faz dele o Administrador", async () => {
    await montar();
    await abrir("Paula");
    const l = linha("Paula");
    expect([($("[data-alcance=TODOS]", l) as HTMLInputElement).checked, ($("[data-alcance=ALGUNS]", l) as HTMLInputElement).checked]).toEqual([false, false]);
    expect(texto($("[data-sem-papel]", l))).toBe("Sem papel: vê todos os locais, como sempre foi. Escolha uma opção para usar os acessos por local.");
    await clicar($("[data-alcance=TODOS]", l));
    expect($("[data-sem-papel]", l)).toBeNull();
    respostas["PUT /api/clientes/cli1/contatos/ct3/acesso-portal"] = { status: 200, corpo: { temAcesso: true } };
    await clicar($("[data-salvar-acesso]", l));
    expect(ultimoPut().corpo).toMatchObject({ papel: "ADMINISTRADOR", locais: [] });
  });

  it("Só alguns locais: escolhe os locais e o padrão; as permissões do Administrador ficam desligadas", async () => {
    await montar();
    await abrir("Paula");
    const l = linha("Paula");
    await clicar($("[data-alcance=ALGUNS]", l));
    expect(texto($("[data-so-do-administrador]", l))).toContain("ficam só com o Administrador");
    await clicar($("[data-local=uN]", l));
    await clicar($("[data-local=uS]", l));
    expect($("[data-local-padrao]", l)).toBeTruthy();
    respostas["PUT /api/clientes/cli1/contatos/ct3/acesso-portal"] = { status: 200, corpo: { temAcesso: true } };
    await clicar($("[data-salvar-acesso]", l));
    expect(ultimoPut().corpo).toMatchObject({ papel: "LOCAL", locais: ["uN", "uS"], localPadrao: "uN" });
  });

  it("sem local escolhido, a tela pede um antes de mandar", async () => {
    await montar();
    await abrir("Paula");
    await clicar($("[data-alcance=ALGUNS]", linha("Paula")));
    await clicar($("[data-salvar-acesso]", linha("Paula")));
    expect(texto(linha("Paula"))).toContain("Escolha ao menos um local.");
    expect(pedidos.some((p) => p.metodo === "PUT")).toBe(false);
  });

  it("já há um Administrador: a tela pergunta o que acontece com ele e manda a escolha", async () => {
    await montar();
    await abrir("Rui");
    const l = linha("Rui");
    await clicar($("[data-alcance=TODOS]", l));
    respostas["PUT /api/clientes/cli1/contatos/ct2/acesso-portal"] = { status: 409, corpo: { erro: "Carlos é o Administrador deste cliente.", administradorAtual: { id: "ct1", nome: "Carlos" } } };
    await clicar($("[data-salvar-acesso]", l));
    expect(texto($("[data-trocar-administrador]", l))).toContain("Carlos é o Administrador deste cliente. Para Rui ser o Administrador, o que acontece com Carlos?");
    respostas["PUT /api/clientes/cli1/contatos/ct2/acesso-portal"] = { status: 200, corpo: { temAcesso: true } };
    await clicar($("[data-anterior=LOCAL]", l));
    expect(ultimoPut().corpo).toMatchObject({ papel: "ADMINISTRADOR", administradorAnterior: "LOCAL" });
    // a lista relê os contatos (o papel do Carlos mudou)
    expect(pedidos.filter((p) => p.url === "/api/clientes/cli1/contatos").length).toBe(2);
  });

  it("o histórico do acesso abre no toque, com quem fez e quando, e busca as linhas mais antigas", async () => {
    const H = "/api/clientes/cli1/portal-acessos/historico";
    const ev = (id: string, texto: string, quem: string) => ({ id, em: "2026-12-10T17:30:00.000Z", contato: "Rui", texto, detalhe: null, quem });
    respostas[`GET ${H}`] = { status: 200, corpo: { eventos: [ev("e2", "Acesso inativado", "por Carlos, pelo portal")], mais: true } };
    respostas[`GET ${H}?antes=e2`] = { status: 200, corpo: { eventos: [ev("e1", "Acesso liberado", "por Marina")], mais: false } };
    await montar();
    expect(pedidos.some((p) => p.url === H)).toBe(false);
    await clicar($("[data-historico-acesso] summary"));
    expect([...caixa.querySelectorAll("[data-evento-acesso]")].map((e) => texto(e))).toEqual(["Acesso inativado · Rui10/12/2026, 14:30 · por Carlos, pelo portal"]);
    // a ficha em consulta desliga os botões da aba (fieldset): o histórico é leitura e não usa nenhum
    expect($("[data-historico-acesso]")!.querySelector("button")).toBeNull();
    await clicar($("[data-historico-mais]"));
    expect(caixa.querySelectorAll("[data-evento-acesso]")).toHaveLength(2);
    expect($("[data-historico-mais]")).toBeNull();
  });
});
