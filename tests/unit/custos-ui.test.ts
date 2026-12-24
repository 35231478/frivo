// @vitest-environment happy-dom
/**
 * A aba Custos do painel do dono do Frivo, num DOM de verdade (API simulada):
 *  - custo, receita, margem e a parte da mensalidade de cada empresa; quem passa do aviso tem a marca;
 *  - custo parcial diz "pelo menos" e a margem, "no máximo"; a IA sem cotação aparece em dólar; preço sem fonte aparece "A definir";
 *  - os itens da empresa abrem ao tocar na linha (conta da empresa e sem custo explicados);
 *  - editar um preço manda valor, moeda e fonte; o erro de campo aparece na janela;
 *  - sem o SQL, o aviso aparece; trocar o mês recarrega.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { PainelCustos } from "@/lib/custos/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: avisos.toast }));

let root: Root | undefined;
let respostas: { status: number; corpo: unknown }[] = [];
let chamadas: { url: string; metodo: string; corpo: any }[] = [];

const painel = (extra: Partial<PainelCustos> = {}): PainelCustos => ({
  mes: "2026-12", meses: ["2026-12", "2026-11"], faltaSql: false,
  config: { cotacaoDolar: null, limiteParte: 0.1 },
  precos: [
    { chave: "ia-entrada", nome: "IA: texto enviado", unidade: "por milhão de tokens", moeda: "USD", valor: 4, fonte: "Tabela de preços da Anthropic", dePartida: true, atualizadoEm: null },
    { chave: "nota-enviada", nome: "Nota fiscal enviada", unidade: "por nota", moeda: "BRL", valor: null, fonte: null, dePartida: true, atualizadoEm: null },
  ],
  linhas: [
    {
      empresaId: "eB", nome: "Frio Sul (fictícia)", ativa: true, rotulo: "Em teste", planoNome: "Completo", receita: 0, mensalidade: 697,
      custo: { linhas: [], totalReais: 80, parcial: false, totalDolares: 0 },
      margem: { receita: 0, custo: 80, margem: -80, margemPct: null, partePct: 80 / 697, aviso: true, parcial: false },
      itens: [{ item: "ia", quantidade: 120, reais: 80, dolares: 14.5 }],
      limiteIa: { usadoUsd: 41.2, limiteUsd: 50, proprio: false, pct: 82, fase: "aviso", volta: "01/01" },
    },
    {
      empresaId: "eA", nome: "Clima Norte (fictícia)", ativa: true, rotulo: "Em dia", planoNome: "Completo", receita: 697, mensalidade: 697,
      custo: { linhas: [], totalReais: 12.5, parcial: true, totalDolares: 3.2 },
      margem: { receita: 697, custo: 12.5, margem: 684.5, margemPct: 684.5 / 697, partePct: 12.5 / 697, aviso: false, parcial: true },
      itens: [
        { item: "ia", quantidade: 40, reais: null, dolares: 3.2, falta: "cotacao" },
        { item: "notas", quantidade: 30, reais: null, dolares: null, falta: "preco" },
        { item: "whatsapp", quantidade: 500, reais: null, dolares: null, fora: "empresa" },
        { item: "transcricao", quantidade: null, reais: null, dolares: null, fora: "gratis" },
        { item: "armazenamento", quantidade: 1.25, reais: 12.5, dolares: null },
      ],
      limiteIa: null,
    },
  ],
  totais: { custo: 92.5, receita: 697, margem: 604.5, parcial: true, dolares: 17.7, avisos: 1, precosADefinir: 1 },
  ...extra,
});

beforeAll(async () => { await import("@/components/assinatura/custos-dono"); }, 120_000);
beforeEach(() => {
  chamadas = []; respostas = [];
  avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url: String(url), metodo: String(init.method ?? "GET"), corpo: init.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas.shift() ?? { status: 200, corpo: painel() };
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

async function montar(inicial?: PainelCustos) {
  const { CustosDono } = await import("@/components/assinatura/custos-dono");
  const div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root!.render(createElement(CustosDono, { inicial })); });
  return div;
}
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const digitar = (el: HTMLInputElement, valor: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { setter.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
};

describe("aba Custos do painel do dono", () => {
  it("carrega sozinha e mostra custo, receita, margem e o aviso", async () => {
    const div = await montar();
    await esperar();
    expect(chamadas[0]).toMatchObject({ url: "/api/admin/assinaturas/custos", metodo: "GET" });
    expect(div.querySelector("[data-custo-total]")?.textContent).toMatch(/pelo menos\s*R\$\s*92,50/);
    // Preço a definir: a margem é parcial (no máximo), a parte da mensalidade é um piso (pelo menos)
    expect(div.querySelector("[data-margem-total]")?.getAttribute("data-parcial")).toBe("sim");
    expect(div.querySelector("[data-margem-total]")?.textContent).toMatch(/no máximo\s*R\$\s*604,50/);
    const a = div.querySelector('[data-linha-custo="eA"]')!;
    expect(a.querySelector("[data-margem-linha]")?.textContent).toMatch(/no máximo\s*R\$\s*684,50/);
    expect(a.querySelector("[data-parte-linha]")?.textContent).toMatch(/pelo menos\s*1,8%/);
    expect(div.querySelector('[data-linha-custo="eB"] [data-margem-linha]')?.getAttribute("data-parcial")).toBe("nao");
    expect(div.querySelector("[data-total-avisos]")?.textContent).toBe("1");
    const b = div.querySelector('[data-linha-custo="eB"]')!;
    expect(b.getAttribute("data-aviso")).toBe("sim");
    expect(b.querySelector("[data-pill-aviso]")?.textContent).toBe("Acima do aviso");
    expect(b.textContent).toContain("11,5%");
    expect(div.querySelector('[data-linha-custo="eA"]')!.getAttribute("data-aviso")).toBe("nao");
    expect(div.querySelector("[data-config-custos]")?.textContent).toMatch(/Dólar: a definir.*Aviso: acima de 10%/);
    expect(div.querySelector("[data-falta-sql]")).toBeNull();
  });

  it("os itens abrem na linha: dólar sem cotação, preço a definir, conta da empresa, sem custo", async () => {
    const div = await montar(painel());
    const linha = div.querySelector('[data-linha-custo="eA"]')!;
    expect(linha.querySelector("[data-itens-custo]")).toBeNull();
    act(() => (linha.querySelector("button") as HTMLButtonElement).click());
    const item = (k: string) => linha.querySelector(`[data-item-custo="${k}"]`)!.textContent;
    expect(item("ia")).toMatch(/Frivo IA.*40 usos.*US\$ 3,20.*sem cotação/);
    expect(item("notas")).toMatch(/30 notas.*Preço a definir/);
    expect(item("whatsapp")).toMatch(/500 mensagens.*Conta da empresa/);
    expect(item("transcricao")).toMatch(/Sem custo/);
    expect(item("armazenamento")).toMatch(/1,25 GB.*R\$\s*12,50/);
  });

  it("no celular, abrir a empresa de baixo traz o cabeçalho dela de volta para a tela", async () => {
    const rolou: string[] = [];
    const topoDe = (li: Element) => (li.getAttribute("data-linha-custo") === "eB" ? -285 : 400);
    const antes = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () { return { top: this.hasAttribute("data-linha-custo") ? topoDe(this) : 0 } as DOMRect; };
    Element.prototype.scrollIntoView = function (this: Element) { rolou.push(this.getAttribute("data-linha-custo") ?? "?"); };
    try {
      const div = await montar(painel());
      const abrir = (id: string) => act(() => (div.querySelector(`[data-linha-custo="${id}"] button`) as HTMLButtonElement).click());
      // A primeira está na tela: nada rola
      abrir("eA");
      expect(rolou).toEqual([]);
      // A de baixo: a de cima fecha, a lista sobe e o cabeçalho sairia da tela; ele volta
      abrir("eB");
      expect(div.querySelector('[data-linha-custo="eA"] [data-itens-custo]')).toBeNull();
      expect(rolou).toEqual(["eB"]);
      expect(div.querySelector('[data-linha-custo="eB"]')!.className).toContain("scroll-mt-20");
      // Fechar não rola
      abrir("eB");
      expect(rolou).toEqual(["eB"]);
    } finally {
      Element.prototype.getBoundingClientRect = antes;
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("valor em reais não se parte: o prefixo do cartão fica em linha própria", async () => {
    const div = await montar(painel());
    expect(div.querySelector("[data-margem-total] .block")?.textContent).toBe("no máximo");
    expect(div.querySelector("[data-custo-total] .block")?.textContent).toBe("pelo menos");
    expect(div.querySelector('[data-linha-custo="eA"] [data-margem-linha] .whitespace-nowrap')?.textContent).toMatch(/^R\$\s*684,50$/);
  });

  it("preço: A definir sem fonte; editar manda valor, moeda e fonte e mostra o erro do campo", async () => {
    const div = await montar(painel());
    expect(div.querySelector('[data-preco="nota-enviada"]')?.textContent).toMatch(/A definir.*Sem fonte/);
    expect(div.querySelector('[data-preco="ia-entrada"]')?.textContent).toMatch(/US\$ 4,00.*Anthropic/);
    expect(div.querySelector("[data-precos-a-definir]")?.textContent).toBe("1 a definir");

    act(() => (div.querySelector('[data-editar-preco="nota-enviada"]') as HTMLButtonElement).click());
    const janela = document.querySelector('[data-janela-preco="nota-enviada"]')!;
    digitar(janela.querySelector("[data-preco-valor]") as HTMLInputElement, "0,50");
    respostas = [{ status: 400, corpo: { erro: "Confira os campos destacados.", erros: { fonte: "Informe de onde veio o preço." } } }];
    await act(async () => { (janela.querySelector("[data-salvar-preco]") as HTMLButtonElement).click(); });
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/admin/assinaturas/custos/precos/nota-enviada", metodo: "PUT", corpo: { valor: "0,50", moeda: "BRL", fonte: "" } });
    expect(janela.textContent).toContain("Informe de onde veio o preço.");

    digitar(janela.querySelector("[data-preco-fonte]") as HTMLInputElement, "Contrato fictício, dez/2026");
    respostas = [{ status: 200, corpo: { ok: true } }, { status: 200, corpo: painel() }];
    await act(async () => { (janela.querySelector("[data-salvar-preco]") as HTMLButtonElement).click(); });
    await esperar();
    expect(chamadas.at(-2)?.corpo).toEqual({ valor: "0,50", moeda: "BRL", fonte: "Contrato fictício, dez/2026" });
    expect(avisos.toast).toHaveBeenCalledWith("Preço salvo.");
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/admin/assinaturas/custos?mes=2026-12", metodo: "GET" });
    expect(document.querySelector("[data-janela-preco]")).toBeNull();
  });

  it("cotação e aviso: a janela manda os dois", async () => {
    const div = await montar(painel());
    act(() => (div.querySelector("[data-editar-config]") as HTMLButtonElement).click());
    const janela = document.querySelector("[data-janela-config]")!;
    expect((janela.querySelector("[data-limite-pct]") as HTMLInputElement).value).toBe("10");
    digitar(janela.querySelector("[data-cotacao]") as HTMLInputElement, "5,42");
    respostas = [{ status: 200, corpo: { ok: true } }];
    await act(async () => { (janela.querySelector("[data-salvar-config]") as HTMLButtonElement).click(); });
    expect(chamadas.find((c) => c.metodo === "PUT")).toMatchObject({ url: "/api/admin/assinaturas/custos/config", corpo: { cotacaoDolar: "5,42", limitePct: "10" } });
  });

  it("sem o SQL: o aviso aparece; trocar o mês recarrega", async () => {
    const div = await montar(painel({ faltaSql: true }));
    expect(div.querySelector("[data-falta-sql]")?.textContent).toContain("Falta aplicar o SQL dos custos");
    const sel = div.querySelector("[data-mes-custos]") as HTMLSelectElement;
    respostas = [{ status: 200, corpo: painel({ mes: "2026-11" }) }];
    await act(async () => { sel.value = "2026-11"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/admin/assinaturas/custos?mes=2026-11" });
  });

  it("limite da Frivo IA: a marca na linha, o gasto contra o limite e a janela que muda", async () => {
    const div = await montar(painel());
    expect(div.querySelector('[data-linha-custo="eB"] [data-pill-limite-ia]')!.textContent).toBe("IA em 82%");
    expect(div.querySelector('[data-linha-custo="eA"] [data-pill-limite-ia]')).toBeNull();
    act(() => div.querySelector<HTMLButtonElement>('[data-linha-custo="eB"] > button')!.click());
    expect(div.querySelector('[data-limite-ia-empresa="eB"]')!.textContent!.replace(/\s/g, " ")).toContain("US$ 41,20 de US$ 50,00 · 82% · padrão");
    act(() => div.querySelector<HTMLButtonElement>("[data-editar-limite-ia]")!.click());
    digitar(document.querySelector<HTMLInputElement>("[data-limite-ia-valor]")!, "80");
    respostas = [{ status: 200, corpo: { ok: true } }];
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-salvar-limite-ia]")!.click(); });
    await esperar();
    expect(chamadas[0]).toEqual({ url: "/api/admin/assinaturas/custos/limite-ia/eB", metodo: "PUT", corpo: { valor: "80" } });
    expect(document.querySelector("[data-janela-limite-ia]")).toBeNull();
  });
});
