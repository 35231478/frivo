// @vitest-environment happy-dom
/**
 * VENDA COERENTE, num DOM de verdade:
 *  - Faturar: À vista a 48×; no orçamento abre com as parcelas dele; na OS busca as do orçamento de origem;
 *  - topo do orçamento: Rascunho sem Reabrir; vencido reabre pela janela com a validade nova (PUT + PATCH);
 *  - seletor e campo único de cliente: enquanto a lista carrega, não dizem que não há cadastro;
 *  - etapas da fatura a 390: rótulo pequeno e data curta no celular.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: 0 }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => { nav.refresh++; }, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/components/faturamento/botao-faturar"),
    () => import("@/components/orcamento/painel-orcamento"),
    () => import("@/components/ui/select-cadastro-rapido"),
    () => import("@/components/faturamento/fatura-situacao"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  nav.refresh = 0; chamadas.length = 0; avisos.toast.mockClear(); avisos.confirmar.mockClear();
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}

describe("Faturar: as parcelas da venda", () => {
  const props = { fatura: null, valor: 2779, itens: 3, podeFaturar: true, podeVer: true };

  it("vai de À vista a 48×; no orçamento abre com as parcelas dele, sem buscar nada", async () => {
    const { BotaoFaturar } = await import("@/components/faturamento/botao-faturar");
    await montar(createElement(BotaoFaturar, { ...props, url: "/api/orcamentos/o1/faturar", origem: "orçamento", parcelasIniciais: 3 }));
    const sel = $<HTMLSelectElement>("[data-faturar-parcelas]")!;
    const opcoes = [...sel.options].map((o) => o.textContent);
    expect(opcoes[0]).toBe("À vista");
    expect(opcoes.at(-1)).toBe("Em 48×");
    expect(opcoes).toHaveLength(48);
    expect(sel.value).toBe("3");
    expect(chamadas.filter((c) => c.url.includes("condicao-pagamento"))).toEqual([]);
  });

  it("na OS, abre com as parcelas do orçamento que a gerou", async () => {
    respostas["GET /api/ordens/os1/condicao-pagamento"] = { status: 200, corpo: { parcelas: 3 } };
    const { BotaoFaturar } = await import("@/components/faturamento/botao-faturar");
    await montar(createElement(BotaoFaturar, { ...props, url: "/api/ordens/os1/faturar", origem: "OS" }));
    expect(chamadas.map((c) => c.url)).toContain("/api/ordens/os1/condicao-pagamento");
    expect($<HTMLSelectElement>("[data-faturar-parcelas]")!.value).toBe("3");
    await clicar($("[data-faturar]"));
    expect((avisos.confirmar.mock.calls[0][0] as any).mensagem).toMatch(/em 3 parcelas mensais/);
    expect(chamadas.find((c) => c.metodo === "POST")?.corpo).toEqual({ parcelamento: { quantidade: 3 } });
  });

  it("OS sem orçamento de origem (ou à vista): segue À vista", async () => {
    respostas["GET /api/ordens/os2/condicao-pagamento"] = { status: 200, corpo: { parcelas: 1 } };
    const { BotaoFaturar } = await import("@/components/faturamento/botao-faturar");
    await montar(createElement(BotaoFaturar, { ...props, url: "/api/ordens/os2/faturar", origem: "OS" }));
    expect($<HTMLSelectElement>("[data-faturar-parcelas]")!.value).toBe("1");
  });
});

describe("topo do orçamento: Reabrir", () => {
  async function painel(etapa: string) {
    const { PainelOrcamento } = await import("@/components/orcamento/painel-orcamento");
    await montar(createElement(PainelOrcamento as any, {
      topo: { id: "o1", codigo: "ORC-3", nome: "Instalação split", atualizadoEm: "22/12/2026 10:00", etapa, tokenPublico: "tk", podeEditar: etapa === "RASCUNHO" },
      aba: "geral", paineis: { geral: createElement("div", null, "geral") }, abas: [{ id: "geral" }], compartilhar: null,
    }));
  }

  it("Rascunho não mostra Reabrir (antes: desligado no topo)", async () => {
    await painel("RASCUNHO");
    expect($("[data-reabrir]")).toBeNull();
    expect($("[data-mais-acoes]")).toBeTruthy();
  });

  it("enviado reabre pela confirmação, sem pedir validade", async () => {
    await painel("ENVIADO");
    await clicar($("[data-reabrir]"));
    expect(avisos.confirmar).toHaveBeenCalledTimes(1);
    expect($("[data-reabrir-vencido]")).toBeNull();
    expect(chamadas.filter((c) => c.metodo !== "GET").map((c) => [c.metodo, c.url, c.corpo])).toEqual([["PUT", "/api/orcamentos/o1", { status: "RASCUNHO" }]]);
  });

  it("vencido pede a validade nova (sugerida pelo padrão) e reabre com ela", async () => {
    respostas["GET /api/orcamentos/o1/validade"] = { status: 200, corpo: { atual: "2026-12-20", sugerida: "2027-01-01" } };
    respostas["PATCH /api/orcamentos/o1/validade"] = { status: 200, corpo: { validadeEm: "2027-01-01T00:00:00.000Z" } };
    await painel("EXPIRADO");
    await clicar($("[data-reabrir]"));
    expect(avisos.confirmar).not.toHaveBeenCalled();
    const janela = $("[data-reabrir-vencido]")!;
    expect(janela).toBeTruthy();
    expect(janela.querySelector<HTMLInputElement>("input")!.value).toBe("01/01/2027");
    await clicar($("[data-confirmar-reabrir-vencido]"));
    expect(chamadas.filter((c) => c.metodo !== "GET").map((c) => [c.metodo, c.url, c.corpo])).toEqual([
      ["PUT", "/api/orcamentos/o1", { status: "RASCUNHO" }],
      ["PATCH", "/api/orcamentos/o1/validade", { validadeEm: "2027-01-01" }],
    ]);
    expect(avisos.toast).toHaveBeenCalledWith("Orçamento reaberto com a validade nova.");
    expect($("[data-reabrir-vencido]")).toBeNull();
    expect(nav.refresh).toBeGreaterThan(0);
  });

  it("vencido: a validade recusada fica na janela, com o motivo", async () => {
    respostas["GET /api/orcamentos/o1/validade"] = { status: 200, corpo: { atual: "2026-12-20", sugerida: "2027-01-01" } };
    respostas["PATCH /api/orcamentos/o1/validade"] = { status: 400, corpo: { erro: "A nova validade não pode ser antes de hoje." } };
    await painel("EXPIRADO");
    await clicar($("[data-reabrir]"));
    await clicar($("[data-confirmar-reabrir-vencido]"));
    expect($("[data-erro-reabrir]")?.textContent).toMatch(/A nova validade não pode ser antes de hoje\./);
  });
});

describe("contrato: cliente carregando", () => {
  it("o seletor carregando não mostra 'Nenhum cliente cadastrado · Cadastrar agora'", async () => {
    const { SelectCadastroRapido } = await import("@/components/ui/select-cadastro-rapido");
    const base = { value: "", onChange: () => {}, opcoes: [], entidade: { singular: "cliente", plural: "clientes" }, placeholder: "Selecione o cliente", campos: [], criar: async () => ({ value: "x", label: "x" }) };
    await montar(createElement(SelectCadastroRapido as any, { ...base, carregando: true }));
    expect($("[data-vazio-seletor]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Cadastrar agora/);
    act(() => root!.unmount()); caixa!.remove();
    await montar(createElement(SelectCadastroRapido as any, { ...base, carregando: false }));
    expect($("[data-vazio-seletor]")?.textContent).toBe("Nenhum cliente cadastrado");
  });

  // Cadastro único (#1447): quem carrega a lista é o campo único, o mesmo em todas as telas
  it.each(["cliente", "fornecedor"] as const)("campo único, papel %s: 'Carregando' até a lista chegar, nunca 'Nenhum cadastro'", async (papel) => {
    const { CampoCadastro } = await import("@/components/cadastros/campo-cadastro");
    let chegar!: (lista: unknown[]) => void;
    const lista = new Promise<unknown[]>((r) => { chegar = r; });
    const fetchDeAntes = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: any, init?: any) => (String(url).startsWith("/api/escolha-cadastro") ? { ok: true, json: () => lista } : fetchDeAntes(url, init)));
    try {
      await montar(createElement(CampoCadastro as any, { papel, value: "", onChange: () => {} }));
      const campo = $(`input[aria-label="Pesquisar ${papel}"]`) as unknown as HTMLInputElement;
      await act(async () => { campo.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })); });
      expect($("[data-clientes-vazio]")?.textContent).toBe("Carregando cadastros…");
      expect($(papel === "cliente" ? "[data-novo-cliente]" : "[data-novo-fornecedor]")).toBeNull();
      await act(async () => { chegar([]); await lista; await new Promise((r) => setTimeout(r, 0)); });
      expect($("[data-clientes-vazio]")?.textContent).toBe("Nenhum cadastro.");
    } finally { vi.stubGlobal("fetch", fetchDeAntes); }
  });

  it("o formulário do contrato usa o campo único", () => {
    const f = fs.readFileSync(path.resolve(__dirname, "../../components/forms/contrato-form.tsx"), "utf8");
    expect(f).toContain("<ClienteCombobox");
    expect(f).not.toContain('fetch("/api/clientes")');
  });
});

describe("etapas da fatura a 390", () => {
  it("no celular, uma etapa por linha (sem a linha entre as bolinhas); do sm para cima, lado a lado", async () => {
    const { LinhaDoTempo } = await import("@/components/faturamento/fatura-situacao");
    await montar(createElement(LinhaDoTempo, { passos: [
      { chave: "GERADA", rotulo: "Gerada", data: "2026-12-22T12:00:00.000Z", feito: true },
      { chave: "APROVADA", rotulo: "Aprovada", data: null, feito: false },
    ] as any }));
    const ol = document.querySelector("[data-linha-do-tempo]")!;
    expect(ol.className).toMatch(/\bflex-col\b/);
    expect(ol.className).toMatch(/\bsm:flex-row\b/);
    const li = ol.querySelector("[data-passo=GERADA]")!;
    expect(li.className).toMatch(/\bflex items-center\b/);
    expect(li.className).toMatch(/\bsm:block\b/);
    expect(li.querySelector("span.h-px")!.className).toMatch(/\bhidden sm:block\b/);
    const [rotulo, data] = [...li.querySelectorAll("p")];
    expect(rotulo.textContent).toBe("Gerada");
    expect(data.textContent).toBe("22/12/2026");
    expect(ol.querySelector("[data-passo=APROVADA] p:last-child")?.textContent).toBe("—");
  });
});
