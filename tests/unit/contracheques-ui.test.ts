// @vitest-environment happy-dom
/**
 * Importar contracheques, num DOM de verdade: enviar o PDF já mostra a conferência; o que está só no arquivo pede o
 * colaborador; a página que não fecha pede a marca; cada escolha confere de novo; Importar manda o total conferido.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { PaginaDaPrevia, PreviaContracheques } from "@/lib/folha/contracheque/previa";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/" }));
const avisos = vi.hoisted(() => ({ confirmar: vi.fn(async () => true), toast: vi.fn() }));
vi.mock("@/components/ui/avisos", () => avisos);

const pagina = (p: Partial<PaginaDaPrevia>): PaginaDaPrevia => ({
  chave: "0:1", pagina: 1, codigo: "12", nome: "ANA PRADO", cargo: null, colaboradorId: "a", parecidos: ["a"], entra: true, pulada: false, problemas: [], aceitaMesmoAssim: false, recusa: null,
  liquido: 2800, frivo: 3000, somam: [{ nome: "Assiduidade", valor: 150 }], adiantamento: 500, aPagar: 2450, diferencas: ["Salário: diferente"], ...p,
});
const PREVIA: PreviaContracheques = {
  competencia: "2026-11", pessoas: [{ id: "c", nome: "Caio Neves" }, { id: "b", nome: "Bia Reis" }, { id: "a", nome: "Ana Prado" }],
  paginas: [pagina({}), pagina({ chave: "0:2", pagina: 2, codigo: "7", nome: "B REIS", colaboradorId: null, parecidos: ["b"], entra: false, frivo: null, somam: [], adiantamento: 0, aPagar: null, diferencas: [] }),
    pagina({ chave: "0:3", pagina: 3, colaboradorId: "c", entra: false, problemas: ["Vencimentos menos descontos não dá o líquido."], aceitaMesmoAssim: true, aPagar: null })],
  soNoFrivo: [{ id: "b", nome: "Bia Reis", valor: 2000 }], anteriores: [], semContracheque: [], guias: [{ nome: "FGTS", antes: 400, depois: 416 }],
  resumo: { entram: 1, perguntas: 1, naoFecham: 1, total: 2450 },
};
let root: Root, caixa: HTMLDivElement;
const pedidos: { etapa: string; pedido: any; arquivos: number }[] = [];
let responder: () => [number, unknown];
const aoFeito = vi.fn();
beforeAll(async () => { await import("@/components/folha/importar-contracheques"); }, 120_000);
beforeEach(async () => {
  pedidos.length = 0; vi.clearAllMocks(); responder = () => [200, { previa: PREVIA }];
  globalThis.fetch = vi.fn(async (_u: any, init?: RequestInit) => {
    const fd = init!.body as FormData;
    pedidos.push({ etapa: String(fd.get("etapa")), pedido: JSON.parse(String(fd.get("pedido"))), arquivos: fd.getAll("arquivo").length });
    const [status, corpo] = responder();
    return new Response(JSON.stringify(corpo), { status });
  }) as any;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const { ImportarContracheques } = await import("@/components/folha/importar-contracheques");
  await act(async () => root.render(createElement(ImportarContracheques, { competencia: "2026-11", aoFechar: () => {}, aoFeito })));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

const el = (s: string) => document.querySelector<any>(s);
const enviar = async (nome = "folha.pdf") => {
  const campo = el('[data-campo="arquivo"]');
  Object.defineProperty(campo, "files", { configurable: true, value: [new File(["x"], nome)] });
  await act(async () => { campo.dispatchEvent(new Event("change", { bubbles: true })); });
};
const clicar = async (s: string) => { await act(async () => { el(s).click(); }); };

describe("importar os contracheques", () => {
  it("enviar já mostra a conferência, com os valores lado a lado e as três seções", async () => {
    await enviar();
    expect(pedidos).toEqual([{ etapa: "previa", pedido: { competencia: "2026-11", escolhas: {}, manterAnteriores: true }, arquivos: 1 }]);
    expect([...document.querySelectorAll("[data-secao]")].map((s) => s.getAttribute("data-secao"))).toEqual(["so-no-arquivo", "colaboradores", "sem-contracheque", "guias"]);
    const ana = el('[data-contracheque="0:1"]').textContent.replace(/\s/g, " ");
    for (const t of ["Ana Prado", "código 12", "R$ 2.800,00", "R$ 3.000,00", "R$ 2.450,00", "+ Assiduidade R$ 150,00", "− Adiantamento de salário R$ 500,00", "Salário: diferente"]) expect(ana).toContain(t);
    expect(el("[data-resumo-contracheques]").textContent).toContain("2 ficam de fora");
    expect(el("[data-confirmar-contracheques]").textContent).toContain("Importar 1 contracheque");
  });

  it("na dúvida, o parecido vem primeiro; escolher e marcar a página que não fecha conferem de novo", async () => {
    await enviar();
    const lista = el('[data-contracheque="0:2"] [data-colaborador]');
    expect([...lista.options].map((o: any) => o.textContent)).toEqual(["Escolha o colaborador", "Bia Reis", "Não importar", "Caio Neves", "Ana Prado"]);
    await act(async () => { lista.value = "b"; lista.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar('[data-contracheque="0:3"] [data-mesmo-assim]');
    expect(pedidos.at(-1)!.pedido.escolhas).toEqual({ "0:2": { colaboradorId: "b", mesmoAssim: false }, "0:3": { mesmoAssim: true } });
  });

  it("Importar manda o total conferido e volta para a folha", async () => {
    await enviar();
    responder = () => [201, { importados: 1, total: 2450 }];
    await clicar("[data-confirmar-contracheques]");
    expect(pedidos.at(-1)).toMatchObject({ etapa: "confirmar", pedido: { total: 2450 } });
    expect(avisos.toast.mock.calls[0][0].replace(/\s/g, " ")).toBe("1 contracheque importado: R$ 2.450,00 a pagar.");
    expect(aoFeito).toHaveBeenCalledOnce();
  });

  it("a recusa do servidor fica na tela, e o que não é PDF nem é enviado", async () => {
    responder = () => [422, { erro: "O arquivo é de outubro de 2026. Esta é a folha de novembro de 2026." }];
    await enviar();
    expect(el("[data-erro-contracheques]").textContent).toContain("O arquivo é de outubro de 2026.");
    expect(el("[data-confirmar-contracheques]")).toBeNull();
    await enviar("folha.xlsx");
    expect(el("[data-erro-contracheques]").textContent).toContain("Envie o arquivo em PDF.");
    expect(pedidos).toHaveLength(1);
  });
});
