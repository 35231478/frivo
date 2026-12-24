// @vitest-environment happy-dom
/**
 * TROCAR O CLIENTE E O LOCAL em "Editar a OS" (24/12), num DOM de verdade, API simulada:
 *  - o cliente e o local são campos; trocado o cliente, o local e o contrato do antigo saem, o único local já vem e a
 *    tela diz antes de salvar o que sai junto; o Salvar manda só o que mudou;
 *  - quando não dá para trocar, o motivo aparece antes de salvar; voltar ao cliente certo traz tudo de volta;
 *  - na Agenda (sem `trocaCliente`) e em leitura, nada disso se edita.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: nav.refresh, replace: () => {}, back: () => {} }), usePathname: () => "/ordens/a1", useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

const OS = {
  id: "a1", numero: "OS-0147", chamadoNumero: null, status: "AGENDADA", prioridade: "NORMAL", responsavelId: null, responsavel: null, previsaoConclusao: null,
  prazoExecucao: null, descricao: "Split pingando", observacoes: "", clienteId: "c1", cliente: { id: "c1", nome: "Mercado Errado" },
  unidadeId: "u1", unidade: { id: "u1", nome: "Loja Centro", cidade: "Goiânia", estado: "GO" }, contratoId: "k1", contrato: { id: "k1", numero: "CT-1" },
};
const cliente = (valor: string, nome: string) => ({ valor, nome, nomeFantasia: null, tipo: "Cliente", falta: false });

let root: Root, caixa: HTMLDivElement;
/** A mesma gaveta, com a OS que chegou do servidor */
let remontar: (os: object) => Promise<unknown>;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeAll(async () => { await Promise.all([import("@/components/os/central/editar-os"), import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider")]); }, 120_000);
beforeEach(() => {
  chamadas.length = 0; nav.refresh.mockReset();
  respostas = {
    "GET /api/escolha-cadastro": { status: 200, corpo: [cliente("c1", "Mercado Errado"), cliente("c2", "Clínica Certa")] },
    "GET /api/unidades?clienteId=c1": { status: 200, corpo: [{ id: "u1", nome: "Loja Centro" }, { id: "u1b", nome: "Loja Sul" }] },
    "GET /api/unidades?clienteId=c2": { status: 200, corpo: [{ id: "u2", nome: "Edifício Certo" }] },
    "GET /api/ordens/a1/trocar-cliente": { status: 200, corpo: { motivo: null, equipamentos: 2, linkEnviado: true } },
    "GET /api/contratos/atendimento": { status: 200, corpo: { modo: "travado", contratoId: "k2", opcoes: [{ id: "k2", numero: "CT-2" }] } },
    "PUT /api/ordens/a1": { status: 200, corpo: { id: "a1", clienteId: "c2" } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? respostas[`${metodo} ${String(url).split("?")[0]}`] ?? { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento para clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function montar(props: Record<string, unknown> = {}, os: object = OS) {
  const [{ EditarOs }, { PermissoesProvider }, { ModulosProvider }] = await Promise.all([
    import("@/components/os/central/editar-os"), import("@/components/providers/permissoes-provider"), import("@/components/providers/modulos-provider"),
  ]);
  const onAtualizado = vi.fn();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const gaveta = (os: object) => createElement(EditarOs, { os, aberto: true, onFechar: () => {}, onAtualizado, trocaCliente: true, ...props } as any);
  remontar = (o) => act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(ModulosProvider as any, { desligados: [], children: gaveta(o) }) })); });
  await remontar(os);
  await esperar();
  return { onAtualizado };
}
const campo = (nome: string) => $(`[data-campo-nome="${nome}"]`);
async function escolherCliente(nome: string) {
  await clicar(campo("clienteId")!.querySelector("button[aria-haspopup=listbox]"));
  await clicar([...document.querySelectorAll("[data-cliente-opcao]")].find((o) => txt(o).includes(nome)));
}

describe("Editar a OS: a OS se atualiza com a gaveta aberta", () => {
  it("o campo intocado acompanha o que está gravado, o digitado fica e segue conferido contra o que a pessoa viu", async () => {
    await montar();
    const area = () => document.querySelector<HTMLTextAreaElement>('[data-campo-nome="descricao"] textarea, textarea[name="descricao"]') ?? [...document.querySelectorAll("textarea")].find((t) => t.value.startsWith("Split"))!;
    const alvo = area();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(alvo, "Split pingando na recepção");
      alvo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await remontar({ ...OS, prioridade: "URGENTE", descricao: "Split parado" });
    expect(alvo.isConnected).toBe(true);
    expect(alvo.value).toBe("Split pingando na recepção");
    respostas["PUT /api/ordens/a1"] = { status: 200, corpo: { id: "a1" } };
    await clicar([...document.querySelectorAll("button")].find((b) => txt(b) === "Salvar"));
    const { corpo } = chamadas.find((c) => c.metodo === "PUT")!;
    expect(corpo).not.toHaveProperty("prioridade");
    expect(corpo.descricao).toBe("Split pingando na recepção");
    expect(corpo.antes).toMatchObject({ descricao: "Split pingando", prioridade: "URGENTE" });
  });
});

describe("Editar a OS: cliente e local", () => {
  it("trocar o cliente: o único local já vem, o contrato segue o cliente novo, a tela diz o que sai e o Salvar manda só o que mudou", async () => {
    const { onAtualizado } = await montar();
    expect($("[data-equipamentos-os]")).not.toBeNull();
    expect(txt(campo("clienteId"))).toContain("Mercado Errado");
    expect(txt(campo("unidadeId"))).toContain("Loja Centro");
    expect($("[data-contrato-da-troca]")).toBeNull(); // nada mudou: o contrato não entra em jogo
    await escolherCliente("Clínica Certa");
    expect(txt(campo("unidadeId"))).toContain("Edifício Certo");
    expect($<HTMLSelectElement>("[data-contrato-da-troca]")!.value).toBe("k2");
    expect(txt($("[data-troca-aviso]"))).toBe("Saem da OS: 2 equipamentos do cliente anterior. O link já enviado deixa de abrir.");
    expect($("[data-equipamentos-os]")).toBeNull(); // o aparelho que vai sair não fica na tela do cliente novo
    await clicar($("[data-salvar-os]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.corpo).toMatchObject({ clienteId: "c2", unidadeId: "u2", contratoId: "k2", antes: { clienteId: "c1", unidadeId: "u1", contratoId: "k1" } });
    expect(put.corpo).not.toHaveProperty("descricao");
    expect(onAtualizado).toHaveBeenCalled();
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("quando não dá: o motivo aparece antes de salvar; voltar ao cliente certo traz o local e o contrato de volta", async () => {
    respostas["GET /api/ordens/a1/trocar-cliente"].corpo = { motivo: "Esta OS tem visita concluída. Para outro cliente, cancele esta OS e use Clonar OS.", equipamentos: 0, linkEnviado: false };
    await montar();
    await escolherCliente("Clínica Certa");
    expect(txt($("[data-troca-recusada]"))).toContain("Esta OS tem visita concluída.");
    expect($("[data-troca-aviso]")).toBeNull();
    await escolherCliente("Mercado Errado");
    expect($("[data-troca-recusada]")).toBeNull();
    expect($("[data-equipamentos-os]")).not.toBeNull();
    expect(txt(campo("unidadeId"))).toContain("Loja Centro");
    await clicar($("[data-salvar-os]"));
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false); // nada mudou
  });

  it("o servidor recusa: o erro cai no campo Cliente", async () => {
    respostas["PUT /api/ordens/a1"] = { status: 409, corpo: { erro: "Esta OS tem visita concluída.", campos: { clienteId: "Esta OS tem visita concluída." } } };
    await montar();
    await escolherCliente("Clínica Certa");
    await clicar($("[data-salvar-os]"));
    expect(txt(campo("clienteId")!.querySelector("[data-erro-campo]"))).toBe("Esta OS tem visita concluída.");
  });

  it("OS aberta sem local: o campo vem vazio com os locais do cliente", async () => {
    await montar({}, { ...OS, unidadeId: null, unidade: null });
    await clicar(campo("unidadeId")!.querySelector("[role=combobox]"));
    await clicar([...document.querySelectorAll("[role=option]")].find((o) => txt(o).includes("Loja Sul")));
    await clicar($("[data-salvar-os]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toMatchObject({ unidadeId: "u1b", antes: { unidadeId: "" } });
  });

  it("na Agenda (sem trocaCliente) o cliente e o local seguem só para ler; em leitura, os campos ficam travados", async () => {
    await montar({ trocaCliente: false });
    expect($("[data-cliente-os]")?.querySelector("button, [role=combobox]") ?? null).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar({ somenteLeitura: true });
    expect(campo("clienteId")?.querySelector("button:not([disabled])[aria-haspopup]") ?? null).toBeNull();
  });
});
