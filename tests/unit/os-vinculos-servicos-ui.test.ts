// @vitest-environment happy-dom
/**
 * OS igual ao Field, parte 4, num DOM de verdade (happy-dom), API simulada:
 *  - aba Vínculos: "Filtrar por: Todos os vínculos", "Adicionar vínculo" (busca a OS e liga), uma linha por vínculo
 *    com o ícone, o nome e o detalhe; só a OS ligada à mão se desfaz; sem editar, só olha;
 *  - abas Serviços e Produtos: "Serviços (n)" com "Adicionar serviço", só os itens do tipo, o total no rodapé e a
 *    lista vazia com o zero; o material de campo a conferir fica em Produtos.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let usos: unknown[] | "erro" = [];

beforeAll(async () => {
  for (const m of [() => import("@/components/os/ficha/vinculos-aba"), () => import("@/components/os/os-orcamento"), () => import("@/components/providers/permissoes-provider")]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  usos = [];
  avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/ordens/os1/vinculos" && metodo === "GET") return json({ ligadas: [{ vinculoId: "v1", id: "os9", numero: "OS-1180", status: "CONCLUIDA", titulo: "Atendimento anterior", cliente: null }] });
    if (url.startsWith("/api/ordens/os1/vinculos?buscar=")) return json({ opcoes: [{ id: "os9", numero: "OS-1180", status: "CONCLUIDA", titulo: null, cliente: null }, { id: "os7", numero: "OS-1201", status: "ABERTA", titulo: "Vazamento", cliente: "Hospital" }] });
    if (url === "/api/ordens/os1/vinculos" && metodo === "POST") return json({ ligada: { vinculoId: "v2", id: corpo.vinculadaId, numero: "OS-1201", status: "ABERTA", titulo: "Vazamento", cliente: "Hospital" } }, 201);
    if (url.startsWith("/api/ordens/os1/vinculos?vinculoId=") && metodo === "DELETE") return json({ ok: true });
    if (url === "/api/ordens/os1/orcamentos" && metodo === "GET") return json([{ id: "orc7", codigo: "ORC-0151", nome: "Troca do compressor", status: "ENVIADO", totalGeral: 1200 }]);
    if (url === "/api/ordens/os1/orcamentos" && metodo === "POST") return json({ ok: true });
    if (url === "/api/ordens/osV/vinculos") return json({ ligadas: [] });
    if (url === "/api/ordens/os1/materiais-campo") return usos === "erro" ? json({ erro: "falhou" }, 500) : json({ linhas: usos });
    if (url.startsWith("/api/cadastros/")) return json([]);
    return json({});
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function digitar(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}

const OS = { contrato: { id: "ct1", numero: "CT-0007" }, orcamentos: [{ orcamento: { id: "orc2", codigo: "ORC-0140", nome: "Adicional", status: "ENVIADO" } }] };

async function montarVinculos(podeEditar = true) {
  const { VinculosAba } = await import("@/components/os/ficha/vinculos-aba");
  const onContagem = vi.fn();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(VinculosAba, { osId: "os1", os: OS, podeEditar, onContagem }) })); });
  await esperar();
  return { onContagem };
}

describe("aba Vínculos (igual ao Field)", () => {
  it("lista o contrato, o orçamento e a OS ligada; filtra; liga outra OS pela busca e desfaz só a ligada à mão", async () => {
    const { onContagem } = await montarVinculos();
    expect($$("[data-vinculo]").map((v) => v.getAttribute("data-vinculo"))).toEqual(["contrato", "orcamento", "os"]);
    expect(txt($("[data-vinculo='os']"))).toContain("OS-1180");
    expect(txt($("[data-vinculo='os']"))).toContain("Ordem de serviço · Atendimento anterior · Concluída");
    expect(onContagem).toHaveBeenLastCalledWith(3);
    // "Filtrar por": Todos os vínculos e os tipos que aparecem
    expect($$("[data-filtro-vinculos] option").map((o) => o.textContent)).toEqual(["Todos os vínculos", "Contrato", "Orçamento", "Ordem de serviço"]);
    await escolher($("[data-filtro-vinculos]"), "contrato");
    expect($$("[data-vinculo]").map((v) => v.getAttribute("data-vinculo"))).toEqual(["contrato"]);
    await escolher($("[data-filtro-vinculos]"), "todos");
    // só a OS ligada à mão tem o botão de desfazer
    expect($$("[data-remover-vinculo]")).toHaveLength(1);
    // Adicionar vínculo: a busca não oferece a OS já ligada; escolher liga
    await clicar($("[data-adicionar-vinculo]"));
    await act(async () => { await digitar($("[data-buscar-os-vinculo] input"), "OS-12"); await new Promise((r) => setTimeout(r, 300)); });
    await esperar();
    expect($$("[data-opcao-os-vinculo]").map((o) => o.getAttribute("data-opcao-os-vinculo"))).toEqual(["OS-1201"]);
    await clicar($("[data-opcao-os-vinculo='OS-1201']"));
    expect(chamadas.find((c) => c.metodo === "POST")?.corpo).toEqual({ vinculadaId: "os7" });
    expect($$("[data-vinculo='os']")).toHaveLength(2);
    expect(onContagem).toHaveBeenLastCalledWith(4);
    // desfazer
    await clicar($$("[data-remover-vinculo]")[0]);
    expect(avisos.confirmar).toHaveBeenCalled();
    expect(chamadas.some((c) => c.metodo === "DELETE" && c.url === "/api/ordens/os1/vinculos?vinculoId=v1")).toBe(true);
    expect($$("[data-vinculo='os']")).toHaveLength(1);
  });
  it("Adicionar vínculo: escolhe o tipo; o orçamento do mesmo cliente entra pela rota dele", async () => {
    await montarVinculos();
    await clicar($("[data-adicionar-vinculo]"));
    expect($$("[data-tipo-vinculo]").map(txt)).toEqual(["Ordem de serviço", "Orçamento"]);
    await clicar($("[data-tipo-vinculo='orcamento']"));
    expect(txt($("[data-opcao-orcamento-vinculo='ORC-0151']"))).toContain("Troca do compressor · Enviado");
    await clicar($("[data-opcao-orcamento-vinculo='ORC-0151']"));
    expect(chamadas.find((c) => c.metodo === "POST")).toMatchObject({ url: "/api/ordens/os1/orcamentos", corpo: { orcamentoId: "orc7" } });
  });
  it("vazio: o ícone, a frase e o botão no meio (um botão só)", async () => {
    const { VinculosAba } = await import("@/components/os/ficha/vinculos-aba");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(VinculosAba, { osId: "osV", os: {}, podeEditar: true })); });
    await esperar();
    expect(txt($("[data-vinculos-vazio]"))).toContain("Nenhum vínculo nesta OS.");
    expect($$("[data-adicionar-vinculo]")).toHaveLength(1);
    expect($("[data-vinculos-vazio] [data-adicionar-vinculo]")).not.toBeNull();
  });
  it("sem editar: só olha (sem adicionar nem desfazer)", async () => {
    await montarVinculos(false);
    expect($$("[data-vinculo]")).toHaveLength(3);
    expect($("[data-adicionar-vinculo]")).toBeNull();
    expect($("[data-remover-vinculo]")).toBeNull();
  });
});

const ITENS = [
  { id: "s1", tipo: "SERVICO", descricao: "Limpeza do split", quantidade: 2, valorUnitario: 150, valorTotal: 300, executado: true },
  { id: "s2", tipo: "SERVICO", descricao: "Carga de gás", quantidade: 1, valorUnitario: 250, valorTotal: 250, executado: false },
  { id: "p1", tipo: "PRODUTO", descricao: "Capacitor 35uF", quantidade: 1, valorUnitario: 80, valorTotal: 80, executado: false },
];

async function montarItens(soTipo: "SERVICO" | "PRODUTO", itens: unknown[] = ITENS) {
  const { OsOrcamento } = await import("@/components/os/os-orcamento");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OsOrcamento as any, { osId: "os1", itens, clienteId: "c1", soTipo }) })); });
  await esperar();
}

describe("abas Serviços e Produtos (igual ao Field)", () => {
  it("Serviços: o título com o número, Adicionar serviço, só os serviços e o total deles no rodapé", async () => {
    await montarItens("SERVICO");
    expect(txt($("[data-titulo-itens]"))).toBe("Serviços (2)");
    expect($$("[data-item-os]").map((i) => i.getAttribute("data-item-os"))).toEqual(["s1", "s2"]);
    expect(txt($("[data-rodape-itens]"))).toMatch(/Valor total dos serviços: R\$\s550,00/);
    expect(txt($("[data-rodape-itens]"))).toMatch(/Executado: R\$\s300,00/);
    expect($("[data-total-os]")).toBeNull();
    await clicar($("[data-acao='adicionar-servico']"));
    expect(txt($("[data-novo-item]"))).toContain("Serviço do catálogo");
  });
  it("Produtos: só os produtos; vazio, o zero e a frase do Field", async () => {
    await montarItens("PRODUTO");
    expect(txt($("[data-titulo-itens]"))).toBe("Produtos (1)");
    // o nome do Field para o botão de Produtos
    expect(txt($("[data-cabecalho-itens] [data-acao=adicionar-produto]"))).toBe("Registrar uso do produto");
    expect($$("[data-item-os]").map((i) => i.getAttribute("data-item-os"))).toEqual(["p1"]);
    expect(txt($("[data-rodape-itens]"))).toMatch(/Valor total dos produtos: R\$\s80,00/);
    act(() => root.unmount()); caixa.remove();
    await montarItens("SERVICO", ITENS.filter((i) => i.tipo === "PRODUTO"));
    // vazio como no Field: sem o cabeçalho; o 0, a frase e o botão no centro
    expect($("[data-titulo-itens]")).toBeNull();
    expect(txt($("[data-itens-vazio]"))).toContain("0");
    expect(txt($("[data-itens-vazio]"))).toContain("Nenhum serviço adicionado.");
    expect(txt($("[data-itens-vazio] [data-acao=adicionar-servico]"))).toBe("Adicionar serviço");
    expect($("[data-rodape-itens]")).toBeNull();
  });

  const uso = (id: string, extra: Record<string, unknown> = {}) => ({ id, atividadeId: "a1", atividade: "Instalação", equipamento: "Split Sala 1", produtoId: null, descricao: "Evaporadora 12.000 BTU", unidade: "un", quantidade: 4,
    veiculo: null, daSeparacao: false, doCliente: false, criadoPor: "Rafael", criadoEm: "2026-12-20T13:00:00.000Z", corrigidoPor: null, corrigidoEm: null, removidoPor: null, removidoEm: null, ...extra });

  it("Produtos: o usado em campo aparece à parte, sem valor, e a aba não diz que está vazia", async () => {
    usos = [uso("u1"), uso("u2", { descricao: "Cabo PP", doCliente: true }), uso("u3", { descricao: "Estornado", removidoEm: "2026-12-21T10:00:00.000Z" })];
    await montarItens("PRODUTO", []);
    expect($("[data-vazio-da-aba]")!.hidden).toBe(true);
    expect(txt($("[data-titulo-itens]"))).toBe("Produtos (0)");
    expect(txt($("[data-sem-cobranca]"))).toBe("Nenhum produto na cobrança.");
    expect($("[data-cabecalho-itens] [data-acao=adicionar-produto]")).not.toBeNull();
    expect($$("[data-uso]").map((u) => u.getAttribute("data-uso"))).toEqual(["u1", "u2"]);
    expect(txt($("[data-uso=u1]"))).toContain("Evaporadora 12.000 BTU");
    expect(txt($("[data-uso=u1] [data-uso-quantidade]"))).toBe("4 un");
    expect(txt($("[data-uso=u2]"))).toContain("Material do cliente");
    expect(txt($("[data-usado-em-campo]"))).not.toContain("R$");
    expect($("[data-rodape-itens]")).toBeNull();
  });

  it("Produtos: o uso que virou item da cobrança fica marcado, e o total cobrado não muda", async () => {
    usos = [uso("u1"), uso("u2", { descricao: "Capacitor 35uF", quantidade: 1 })];
    await montarItens("PRODUTO", [{ ...ITENS[2], materialCampoId: "u2", conferirCampo: false }]);
    expect($("[data-uso=u1] [data-uso-cobrado]")).toBeNull();
    expect($("[data-uso=u2] [data-uso-cobrado]")).not.toBeNull();
    expect(txt($("[data-titulo-itens]"))).toBe("Produtos (1)");
    expect(txt($("[data-total-tipo]"))).toMatch(/R\$\s80,00/);
  });

  it("Produtos: sem uso, o vazio de sempre; com falha, o vazio e o aviso com Tentar de novo; Serviços nem consulta", async () => {
    await montarItens("PRODUTO", []);
    expect($("[data-vazio-da-aba]")!.hidden).toBe(false);
    expect(txt($("[data-itens-vazio]"))).toContain("Nenhum produto adicionado.");
    expect($("[data-usado-em-campo]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    usos = "erro";
    await montarItens("PRODUTO", []);
    expect($("[data-erro-usado-campo]")).not.toBeNull();
    act(() => root.unmount()); caixa.remove(); chamadas.length = 0;
    await montarItens("SERVICO");
    expect(chamadas.some((c) => c.url.includes("materiais-campo"))).toBe(false);
  });
});
