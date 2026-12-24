// @vitest-environment happy-dom
/**
 * O dinheiro que foi e voltou no extrato (PIX devolvido, pagamento estornado):
 *  - a regra: valor contrário, dia anterior ou igual, até 30 dias, nome que não desminta;
 *  - a tela: a linha diz o outro lado e "Arquivar os dois" arquiva o par; na dúvida (dois lançamentos iguais), não oferece.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { linhasComDevolucao, paresDeDevolucao } from "@/lib/financeiro/conciliacao-devolucao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras/c1", useSearchParams: () => new URLSearchParams(""),
}));

const L = (id: string, dia: string, valor: number, descricao: string) => ({ id, dia: `2027-02-${dia}`, valor, descricao, documento: null });
const PIX = L("pix", "17", 155, "PIX RECEBIDO LABORATORIO EXATO"), VOLTA = L("volta", "18", -155, "PIX DEVOLVIDO LABORATORIO EXATO");
const PAGO = L("pago", "19", -90, "PIX ENVIADO OFICINA DOIS IRMAOS"), ESTORNO = L("estorno", "20", 90, "ESTORNO PIX ENVIADO OFICINA DOIS IRMAOS");
const sem = (...ls: ReturnType<typeof L>[]) => [...linhasComDevolucao(ls)].sort();

describe("a regra", () => {
  it("liga a devolução ao recebimento e o estorno ao pagamento", () => {
    expect(sem(PIX, VOLTA, PAGO, ESTORNO)).toEqual(["estorno", "pago", "pix", "volta"]);
    const pares = paresDeDevolucao([PIX, VOLTA, PAGO, ESTORNO]);
    expect(pares.get("pix")).toEqual({ id: "volta", dia: "2027-02-18", volta: true });
    expect(pares.get("volta")).toEqual({ id: "pix", dia: "2027-02-17", volta: false });
    expect(pares.get("pago")?.id).toBe("estorno");
  });
  it("outro valor, dia posterior, outro nome ou mais de 30 dias: não é a mesma", () => {
    expect(sem(L("x", "17", 154, "PIX RECEBIDO LABORATORIO EXATO"), VOLTA)).toEqual(["volta"]);
    expect(sem(L("x", "19", 155, "PIX RECEBIDO LABORATORIO EXATO"), VOLTA)).toEqual(["volta"]);
    expect(sem(L("x", "17", 155, "PIX RECEBIDO PADARIA TRIGO"), VOLTA)).toEqual(["volta"]);
    expect(sem({ ...PIX, dia: "2027-01-10" }, VOLTA)).toEqual(["volta"]);
  });
  it("sem devolução no extrato, nada muda", () => {
    expect(sem(PIX, PAGO, L("t", "10", -49.9, "TARIFA PACOTE"))).toEqual([]);
    expect(paresDeDevolucao([PIX, PAGO]).size).toBe(0);
  });
  it("dois recebimentos iguais: nenhum entra sozinho e a tela não escolhe por ninguém", () => {
    const outro = { ...PIX, id: "pix2", dia: "2027-02-16" };
    expect(sem(PIX, outro, VOLTA)).toEqual(["pix", "pix2", "volta"]);
    expect(paresDeDevolucao([PIX, outro, VOLTA]).size).toBe(0);
    expect(paresDeDevolucao([PIX, VOLTA, { ...VOLTA, id: "volta2" }]).size).toBe(0);
  });
});

describe("a tela", () => {
  let root: Root, caixa: HTMLDivElement;
  const corpos: any[] = [];
  beforeEach(() => {
    corpos.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      if (init.method && init.method !== "GET") corpos.push([String(url), JSON.parse(String(init.body))]);
      return new Response(JSON.stringify(String(url).includes("cadastros") || String(url).includes("categorias") ? [] : { ok: true }), { headers: { "Content-Type": "application/json" } });
    }));
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
  const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  async function montar(linhas: ReturnType<typeof L>[], conciliar = true) {
    const { AbaPendentes } = await import("@/components/financeiro/conciliacao/aba-pendentes");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const p = permissoesTotais();
    p.financeiro.conciliar = conciliar;
    const conta = { id: "c1", nome: "Itaú", tipo: "CORRENTE", ativo: true };
    const aba = createElement(AbaPendentes, {
      conta, pares: linhas.map((linha) => ({ linha, par: null })), resumo: { todos: linhas.length, recebimentos: 1, pagamentos: 1 }, aviso: null, importou: true, hoje: "2027-03-12", contas: [conta],
    });
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: p, children: aba })); });
    await esperar();
  }

  it("mostra o outro lado nas duas linhas e arquiva as duas com um toque", async () => {
    await montar([PIX, VOLTA]);
    const nota = (id: string) => caixa.querySelector(`[data-par=${id}] [data-devolucao]`)?.textContent;
    expect(nota("pix")).toBe("Devolvido em 18/02/2027.Arquivar os dois");
    expect(nota("volta")).toBe("Devolução do lançamento de 17/02/2027.Arquivar os dois");
    await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-par=pix] [data-arquivar-dois]")!.click(); });
    await esperar();
    expect(corpos).toEqual([["/api/financeiro/conciliacao/itens", { acao: "arquivar", ids: ["pix", "volta"] }]]);
  }, 60_000);
  it("o Arquivar da linha segue arquivando só ela; quem só vê não arquiva", async () => {
    await montar([PIX, VOLTA]);
    await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-par=pix] [data-arquivar]")!.click(); });
    await esperar();
    expect(corpos[0][1].ids).toEqual(["pix"]);
    // A linha arquivada sai na hora; a releitura seguinte vale (aqui, ela veio de volta)
    await montar([PIX, VOLTA], false);
    await montar([PIX, VOLTA], false);
    expect(caixa.querySelector<HTMLButtonElement>("[data-arquivar-dois]")!.disabled).toBe(true);
  });
});
