// @vitest-environment happy-dom
/**
 * Regras da OS, tipos de OS e cadastros: cada opção da tela age. A parte de tela, num DOM de verdade:
 *  - a garantia do serviço vai no Salvar; vazia ou acima do limite, o erro aparece no campo e nada é enviado;
 *  - os prazos de aviso: grava o que está na tela, recusa fora do limite, some com o módulo e é só leitura sem a permissão;
 *  - os pesos do produto dizem que preenchem a NF-e;
 *  - o mínimo de fotos do tipo de OS (0 a 10) e o "Formulário avaliado" no construtor.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { permissoesTotais } from "@/lib/permissoes";
import { PADRAO_REGRAS_OS } from "@/lib/config/padroes";
import { CADASTROS } from "@/lib/cadastros/registro";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let raiz: Root | undefined;
let pedidos: { url: string; corpo: any }[] = [];
afterEach(() => { act(() => raiz?.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

async function montar(el: any, desligados: string[] = []) {
  pedidos = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method) pedidos.push({ url: String(url), corpo: JSON.parse(String(init.body ?? "{}")) });
    return new Response("{}", { status: 200 });
  }));
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  await act(async () => { raiz!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(ModulosProvider, { desligados, children: el }) })); });
  return caixa;
}
async function digitar(el: Element | null, v: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { set.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
}
const clicar = (el: Element | null) => act(async () => { (el as HTMLElement).click(); await new Promise((r) => setTimeout(r, 0)); });

describe("Garantia do serviço (dias)", () => {
  const abrir = async (dias = 90) => {
    const { ConfiguracoesClient } = await import("@/components/forms/configuracoes-client");
    const c = await montar(createElement(ConfiguracoesClient as any, { empresa: { nome: "Clima Teste" }, config: { ...PADRAO_REGRAS_OS, garantiaServicoDias: dias }, parte: "os" }));
    return { c, campo: c.querySelector("[data-cfg-garantia-servico] input") as HTMLInputElement, salvar: () => clicar(c.querySelector("[data-salvar-preferencias]")) };
  };
  it("vai no Salvar com as outras regras; 0 e o limite passam", async () => {
    const { c, campo, salvar } = await abrir();
    expect(c.textContent).toContain("Ao mudar, a garantia das OS já concluídas é recalculada.");
    for (const v of ["30", "0", "3650"]) { await digitar(campo, v); await salvar(); }
    expect(pedidos.map((p) => p.corpo.garantiaServicoDias)).toEqual([30, 0, 3650]);
    // `antes`: o valor que a tela leu, para o servidor ver se outra pessoa mudou
    expect(Object.keys(pedidos[0].corpo).filter((k) => k !== "antes").sort()).toEqual(Object.keys(PADRAO_REGRAS_OS).sort());
  });
  it("vazia ou acima do limite: erro no campo, nada enviado", async () => {
    const { c, campo, salvar } = await abrir();
    await digitar(campo, "3651"); await salvar();
    expect(c.textContent).toContain("No máximo 3650 dias.");
    await digitar(campo, ""); await salvar();
    expect(c.textContent).toContain("Informe os dias da garantia.");
    expect(pedidos).toEqual([]);
  });
});

describe("Prazos de aviso", () => {
  const abrir = async (podeEditar = true, desligados: string[] = []) => {
    const { PrazosAvisoClient } = await import("@/components/config/prazos-aviso-client");
    const c = await montar(createElement(PrazosAvisoClient, { inicial: { garantiaEquipamento: 60, foraDaFaixa: 7, garantiaObra: 90, veiculo: 15 }, podeEditar }), desligados);
    return { c, campo: (k: string) => c.querySelector(`[data-prazo-aviso=${k}]`) as HTMLInputElement | null, salvar: () => clicar(c.querySelector("[data-salvar-prazos-aviso]")) };
  };
  it("grava os quatro, cada um na sua rota; Voltar ao padrão preenche 30", async () => {
    const { c, campo, salvar } = await abrir();
    await digitar(campo("garantiaEquipamento"), "0"); await digitar(campo("veiculo"), "365"); await salvar();
    expect(pedidos).toEqual([
      { url: "/api/configuracoes/prazos-aviso", corpo: { garantiaEquipamento: 0, foraDaFaixa: 7, garantiaObra: 90 } },
      { url: "/api/configuracoes/veiculos", corpo: { avisoDias: 365 } },
    ]);
    await clicar(c.querySelector("[data-voltar-ao-padrao]"));
    expect(["garantiaEquipamento", "foraDaFaixa", "garantiaObra", "veiculo"].map((k) => campo(k)!.value)).toEqual(["30", "30", "30", "30"]);
  });
  it("fora do limite: erro em cada campo, nada enviado", async () => {
    const { c, campo, salvar } = await abrir();
    await digitar(campo("garantiaEquipamento"), "366"); await digitar(campo("foraDaFaixa"), "0"); await digitar(campo("garantiaObra"), ""); await digitar(campo("veiculo"), "-1"); await salvar();
    for (const t of ["No máximo 365 dias.", "No mínimo 1 dia.", "Informe os dias.", "Os dias não podem ser negativos."]) expect(c.textContent).toContain(t);
    expect(pedidos).toEqual([]);
  });
  it("módulo desligado: o campo some e não é gravado; sem gerenciar, só leitura", async () => {
    const a = await abrir(true, ["veiculos", "projetos"]);
    expect([a.campo("veiculo"), a.campo("garantiaObra")]).toEqual([null, null]);
    await a.salvar();
    expect(pedidos).toEqual([{ url: "/api/configuracoes/prazos-aviso", corpo: { garantiaEquipamento: 60, foraDaFaixa: 7 } }]);
    act(() => raiz?.unmount());
    const b = await abrir(false);
    expect(b.c.querySelector("fieldset")!.disabled).toBe(true);
    expect(b.c.querySelector("[data-salvar-prazos-aviso]")).toBeNull();
  });
});

describe("cadastros", () => {
  const chaves = (e: "produtos" | "servicos" | "tipos-os") => CADASTROS[e].campos.map((c) => c.key);
  it("os pesos do produto dizem que preenchem a NF-e", () => {
    for (const k of ["pesoLiquidoKg", "pesoBrutoKg"]) expect(CADASTROS.produtos.campos.find((c) => c.key === k)!.ajuda, k).toContain("Preenche o peso da NF-e");
  });
  it("mínimo de fotos do tipo de OS: 0 e 10 passam, 11 não", () => {
    for (const k of ["fotosAntesMinimo", "fotosDepoisMinimo"]) {
      expect(chaves("tipos-os")).toContain(k);
      for (const [v, ok] of [["0", true], ["10", true], ["11", false], ["-1", false]] as const) expect([k, v, CADASTROS["tipos-os"].schemaEditar.safeParse({ [k]: v }).success]).toEqual([k, v, ok]);
    }
  });
});

describe("Formulário avaliado no construtor", () => {
  it("ligado mostra os pontos de cada opção; desligado não, mesmo com pontos gravados", async () => {
    const { ConstrutorPerguntas } = await import("@/components/config/formularios/construtor");
    const perguntas = [{ _k: "k1", label: "Estado do filtro", tipo: "SELECAO_UNICA", obrigatorio: false, ordem: 0, opcoes: ["Limpo", "Sujo"], pontos: { Limpo: 10 }, condicoes: [] }];
    const pontos = async (avaliado: boolean) => {
      const c = await montar(createElement(ConstrutorPerguntas as any, { perguntas, onChange: () => {}, somenteLeitura: false, nomeFormulario: "Visita", avaliado }));
      const n = c.querySelectorAll("[data-pontos-opcao]").length; const opcoes = [...c.querySelectorAll<HTMLInputElement>("[data-opcao-escolha]")].map((i) => i.value);
      act(() => raiz?.unmount());
      return { n, opcoes };
    };
    const lig = await pontos(true), des = await pontos(false);
    expect([lig.opcoes, des.opcoes]).toEqual([["Limpo", "Sujo"], ["Limpo", "Sujo"]]);
    expect(lig.n).toBe(2);
    expect(des.n).toBe(0);
  });
});
