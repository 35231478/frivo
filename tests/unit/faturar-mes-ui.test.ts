// @vitest-environment happy-dom
/**
 * Faturar o mês, num DOM de verdade: tudo vem marcado; a etiqueta "Com aprovação" ao lado do cliente; a linha travada
 * vem desmarcada com o motivo; desmarcar muda os totais; a OS do contrato sai junto com o contrato; "Gerar faturas"
 * manda só o que está marcado e mostra o resumo (faturas, pendências, o que ficou de fora).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { AFaturar } from "@/lib/faturamento/faturar-mes";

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

async function montar() {
  const { FaturarMesView } = await import("@/components/financeiro/faturar-mes-view");
  await act(async () => root.render(createElement(FaturarMesView, { dados })));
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
