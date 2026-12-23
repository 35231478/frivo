// @vitest-environment happy-dom
/**
 * Faturar o mês, num DOM de verdade: tudo vem marcado; a etiqueta "Com aprovação" ao lado do cliente; a linha travada
 * vem desmarcada com o motivo; desmarcar muda os totais; a OS do contrato sai junto com o contrato; "Gerar faturas"
 * manda só o que está marcado e mostra o resumo (faturas, pendências, o que ficou de fora).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { abrirAFaturar, compactarAFaturar, type AFaturar } from "@/lib/faturamento/faturar-mes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh, push: () => {}, replace: () => {} }) }));
const avisos = vi.hoisted(() => ({ confirmar: vi.fn(async () => true), toast: vi.fn() }));
vi.mock("@/components/ui/avisos", () => avisos);

let root: Root;
let caixa: HTMLDivElement;
const corpos: any[] = [];
let resposta: any;

const dados: AFaturar = {
  competencia: { ano: 2026, mes: 11 },
  clientes: [
    {
      id: "c1", nome: "Hospital Central", comAprovacao: false, porContrato: false,
      linhas: [
        { chave: "contrato:ct", tipo: "contrato", id: "ct", titulo: "Contrato CT-7", detalhe: "Mensalidade 11/2026", valor: 1500, retencoes: 0, bloqueio: null, href: "/contratos/ct" },
        { chave: "os:a", tipo: "os", id: "a", titulo: "OS 101", detalhe: "Limpeza", valor: 300, retencoes: 0, bloqueio: null, href: "/ordens/a", dentroDe: "contrato:ct" },
        { chave: "os:b", tipo: "os", id: "b", titulo: "OS 102", detalhe: "Troca", valor: 200, retencoes: 0, bloqueio: null, href: "/ordens/b" },
      ],
    },
    {
      id: "c2", nome: "SESI Unidade 3", comAprovacao: true, porContrato: false,
      linhas: [
        { chave: "os:c", tipo: "os", id: "c", titulo: "OS 103", detalhe: "", valor: 700, retencoes: 14, bloqueio: null, href: "/ordens/c" },
        { chave: "os:d", tipo: "os", id: "d", titulo: "OS 104", detalhe: "", valor: 90, retencoes: 0, bloqueio: "Aguardando o pedido de compra do cliente.", href: "/ordens/d" },
      ],
    },
  ],
};

describe("os dados compactos que a página manda", () => {
  it("voltam iguais, com linha travada, OS dentro do contrato, retenção e endereço fora do padrão", () => {
    const d: AFaturar = structuredClone(dados);
    d.clientes[0].linhas.push({ chave: "os:z:2", tipo: "os", id: "z", titulo: "OS 9", detalhe: "", valor: 0, retencoes: 0, bloqueio: "", href: "/outra/z" });
    d.clientes.push({ id: "c3", nome: 'Aspas "e" ção', comAprovacao: true, porContrato: true, linhas: [] });
    expect(abrirAFaturar(compactarAFaturar(d))).toEqual(d);
  });
});

beforeAll(async () => { await import("@/components/financeiro/faturar-mes-view"); }, 120_000);
beforeEach(() => {
  corpos.length = 0;
  globalThis.fetch = vi.fn(async (_u: any, init?: RequestInit) => {
    corpos.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(JSON.stringify(resposta), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

async function montar(d: AFaturar = dados) {
  const { FaturarMesView } = await import("@/components/financeiro/faturar-mes-view");
  await act(async () => root.render(createElement(FaturarMesView, { dados: d })));
}
const caixaDa = (chave: string) => caixa.querySelector<HTMLInputElement>(`[data-linha-a-faturar="${chave}"] input[type=checkbox]`)!;
const texto = (sel: string) => caixa.querySelector(sel)!.textContent!.replace(/\s+/g, " ");

describe("Faturar o mês: A faturar", () => {
  it("tudo marcado; Com aprovação ao lado do cliente; a travada desmarcada com o motivo; totais", async () => {
    await montar();
    expect(texto("[data-competencia]")).toContain("novembro de 2026");
    expect(["contrato:ct", "os:a", "os:b", "os:c"].map((k) => caixaDa(k).checked)).toEqual([true, true, true, true]);
    expect(caixaDa("os:d")).toMatchObject({ checked: false, disabled: true });
    expect(caixa.querySelector('[data-cliente-a-faturar="c2"] [data-com-aprovacao]')!.textContent).toContain("Com aprovação");
    expect(caixa.querySelector('[data-cliente-a-faturar="c1"] [data-com-aprovacao]')).toBeNull();
    expect(caixa.querySelector('[data-linha-a-faturar="os:d"] [data-bloqueio]')).not.toBeNull();
    expect(texto("[data-contagem]")).toBe("2 clientes · 4 itens marcados");
    expect(texto("[data-total-bruto]")).toContain("2.700,00");
    expect(texto("[data-total-retencoes]")).toContain("14,00");
    expect(texto("[data-total-liquido]")).toContain("2.686,00");
  });

  it("desmarcar o contrato leva a OS dele junto; desmarcar o cliente inteiro zera o dele", async () => {
    await montar();
    await act(async () => { caixaDa("contrato:ct").click(); });
    expect(caixaDa("os:a")).toMatchObject({ checked: false, disabled: true });
    expect(texto('[data-cliente-a-faturar="c1"] [data-total-cliente]')).toContain("200,00");
    await act(async () => { caixa.querySelector<HTMLInputElement>('[data-cliente-a-faturar="c2"] [data-marcar-cliente]')!.click(); });
    expect(texto('[data-cliente-a-faturar="c2"] [data-resumo-cliente]')).toBe("Nada marcado: fica para o próximo faturamento");
    expect(texto("[data-contagem]")).toBe("1 cliente · 1 item marcado");
  });

  it("Gerar faturas manda só o marcado e mostra o resumo (pendência e o que ficou de fora)", async () => {
    resposta = {
      total: 2000,
      faturas: [{ id: "m1", numero: "MED-31", cliente: "Hospital Central", valor: 2000, caminho: "aprovada", nota: "nao", boleto: false, pendencias: ["Cadastre o certificado digital."] }],
      fora: [{ cliente: "SESI Unidade 3", item: "OS 104", motivo: "Aguardando o pedido de compra do cliente." }],
    };
    await montar();
    await act(async () => { caixa.querySelector<HTMLInputElement>('[data-cliente-a-faturar="c2"] [data-marcar-cliente]')!.click(); });
    await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-gerar-faturas]")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(avisos.confirmar).toHaveBeenCalled();
    expect(corpos).toEqual([{ competencia: "2026-11", clientes: [{ clienteId: "c1", chaves: ["contrato:ct", "os:a", "os:b"] }] }]);
    const resumo = document.querySelector("[data-resumo-faturar]")!;
    expect(resumo.textContent).toContain("1 fatura gerada");
    expect(resumo.querySelector('[data-fatura-gerada="m1"] a')!.getAttribute("href")).toBe("/financeiro/faturas/m1");
    expect(resumo.querySelector("[data-pendencia]")!.textContent).toBe("Cadastre o certificado digital.");
    expect(resumo.querySelector("[data-ficou-de-fora]")!.textContent).toContain("OS 104: Aguardando o pedido de compra do cliente.");
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-fechar-resumo]")!.click(); });
    expect(nav.refresh).toHaveBeenCalled();
  });
});

/** 120 clientes (o 7º com a OS travada): 50 por página, a marcação vale para todas as páginas */
const muitos: AFaturar = {
  competencia: { ano: 2026, mes: 11 },
  clientes: Array.from({ length: 120 }, (_, i) => ({
    id: `k${i + 1}`, nome: `Cliente ${i + 1}`, comAprovacao: false, porContrato: false,
    linhas: [{ chave: `os:${i + 1}`, tipo: "os" as const, id: `${i + 1}`, titulo: `OS ${i + 1}`, detalhe: "", valor: 100, retencoes: 0, bloqueio: i === 6 ? "Sem pedido." : null, href: `/ordens/${i + 1}` }],
  })),
};
const clientesNaTela = () => [...caixa.querySelectorAll("[data-cliente-a-faturar]")].map((e) => e.getAttribute("data-cliente-a-faturar"));
const clicar = async (sel: string) => { await act(async () => { caixa.querySelector<HTMLElement>(sel)!.click(); }); };

describe("Faturar o mês: em páginas, como as listas", () => {
  it("50 clientes por página; o topo mostra a quantidade e o total de TODOS; a página 3 tem os 20 últimos", async () => {
    await montar(muitos);
    expect(clientesNaTela()).toHaveLength(50);
    expect(clientesNaTela()[0]).toBe("k1");
    expect(texto("[data-tudo-a-faturar]")).toMatch(/^120 clientes · 119 itens · R\$\s11.900,00 a faturar$/);
    expect(texto("[data-faixa]")).toContain("1–50");
    expect(texto("[data-faixa]")).toContain("120");
    // o rodapé (o marcado) é de todas as páginas
    expect(texto("[data-contagem]")).toBe("119 clientes · 119 itens marcados");
    expect(texto("[data-selecao-todas]")).toContain("Todos os 120 clientes estão marcados.");
    await clicar('[data-pagina="3"]');
    expect(texto("[data-faixa]")).toContain("101–120");
    expect(clientesNaTela()).toEqual(Array.from({ length: 20 }, (_, i) => `k${101 + i}`));
  });

  it("a caixa do topo marca e desmarca só a página; 'Selecionar todos os 120' volta a marcar todas as páginas", async () => {
    await montar(muitos);
    await clicar("[data-marcar-pagina]");
    expect(texto("[data-contagem]")).toBe("70 clientes · 70 itens marcados");
    expect(caixaDa("os:1").checked).toBe(false);
    await clicar("[data-pagina-proxima]");
    expect(caixaDa("os:51").checked).toBe(true);
    expect(caixa.querySelector<HTMLInputElement>("[data-marcar-pagina]")!.checked).toBe(true);
    expect(texto("[data-selecao-todas]")).toContain("Os 50 clientes desta página estão marcados.");
    await clicar("[data-selecionar-todos]");
    expect(texto("[data-contagem]")).toBe("119 clientes · 119 itens marcados");
    await clicar("[data-desmarcar-todos]");
    expect(texto("[data-contagem]")).toBe("Nada marcado");
    expect(caixa.querySelector<HTMLButtonElement>("[data-gerar-faturas]")!.disabled).toBe(true);
  });

  it("Gerar faturas manda o marcado de TODAS as páginas, não só da que aparece", async () => {
    resposta = { total: 0, faturas: [], fora: [] };
    await montar(muitos);
    await clicar('[data-pagina="2"]');
    await act(async () => { caixaDa("os:60").click(); });
    await clicar("[data-gerar-faturas]");
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const enviados = corpos[0].clientes.map((c: any) => c.clienteId);
    expect(enviados).toHaveLength(118);
    expect(enviados).not.toContain("k7");
    expect(enviados).not.toContain("k60");
    expect(enviados).toContain("k1");
    expect(enviados).toContain("k120");
  });

  it("contagem com ponto de milhar: 1.248 clientes no topo e no rodapé", async () => {
    const mil: AFaturar = { ...muitos, clientes: Array.from({ length: 1248 }, (_, i) => ({ ...muitos.clientes[0], id: `m${i}`, linhas: [{ ...muitos.clientes[0].linhas[0], chave: `os:m${i}`, bloqueio: null }] })) };
    await montar(mil);
    expect(texto("[data-tudo-a-faturar]")).toContain("1.248 clientes · 1.248 itens");
    expect(texto("[data-contagem]")).toBe("1.248 clientes · 1.248 itens marcados");
    expect(clientesNaTela()).toHaveLength(50);
  });
});
