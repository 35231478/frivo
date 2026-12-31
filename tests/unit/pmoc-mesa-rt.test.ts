// @vitest-environment happy-dom
/** A mesa do RT: as regras puras e a tela num DOM de verdade (o banco está em pmoc-mesa-rt-pg). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { ACAO_DEVOLVEU, ACAO_REENVIOU, detalheDoMes, devolucoesDoPlano, lerDetalheDoMes, mesesDaMesa, resumoDoMes, situacaoDoMes, type LinhaDaMesa } from "@/lib/pmoc-mesa-rt";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const url = vi.hoisted(() => ({ busca: "" }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/pmoc/aprovar", useSearchParams: () => new URLSearchParams(url.busca) }));

describe("mesa do RT: regras", () => {
  it("o mês vai e volta pelo detalhe do histórico, nos doze meses; texto de outra forma não vira mês", () => {
    for (let m = 1; m <= 12; m++) { const mes = `2026-${String(m).padStart(2, "0")}`; expect(lerDetalheDoMes(detalheDoMes(mes, "motivo: com dois pontos"))).toEqual({ mes, texto: "motivo: com dois pontos" }); }
    expect(lerDetalheDoMes(detalheDoMes("2026-03", ""))).toEqual({ mes: "2026-03", texto: "" });
    expect([null, "", "De 01/01/2026 para 02/02/2026", "Janeiro"].map(lerDetalheDoMes)).toEqual([null, null, null, null]);
  });
  it("vale a última ação do mês: devolvido, reenviado e devolvido de novo; aprovar encerra", () => {
    const h = (acao: string, detalhes: string, min: number) => ({ acao, detalhes, criadoEm: new Date(Date.UTC(2026, 10, 5, 12, min)), usuario: { nome: "Paula" } });
    const linhas = [h(ACAO_DEVOLVEU, "Outubro de 2026: a", 1), h(ACAO_REENVIOU, "Outubro de 2026: b", 2), h(ACAO_DEVOLVEU, "Outubro de 2026: c", 3)];
    expect(devolucoesDoPlano(linhas.slice(0, 2)).get("2026-10")).toMatchObject({ devolvido: false, motivo: { texto: "a" }, resposta: { texto: "b" } });
    expect(devolucoesDoPlano(linhas).get("2026-10")).toMatchObject({ devolvido: true, motivo: { texto: "c" }, resposta: null });
    expect(devolucoesDoPlano([...linhas, h("Aprovou o mês", "Outubro de 2026: Aprovado no sistema por Paula.", 4)]).size).toBe(0);
  });
  it("situação, meses (12 últimos, só os encerrados) e o resumo pelo que o técnico escreveu", () => {
    expect([situacaoDoMes(true, false, undefined), situacaoDoMes(true, true, undefined), situacaoDoMes(false, false, undefined)]).toEqual(["APROVADO", "ALTERADO", "PARA_APROVAR"]);
    expect(mesesDaMesa(["2025-11", "2025-12", "2026-11", "2026-12"], "2026-12-24")).toEqual(["2025-12", "2026-11"]);
    const l = (eq: string, situacao: string, observacao: string | null = null) => ({ k: eq, eq, osId: "o", os: "OS-1", dia: "2026-10-10", situacao, tecnicoId: null, tecnico: null, observacao });
    expect(resumoDoMes({ v: 1, respostas: {}, ocorrencias: [], linhas: [l("A", "Realizada", "tudo certo"), l("B", "Não realizada: equipamento não atendido", "Sala trancada"), l("C", "Não realizada: equipamento não atendido", "Sala trancada"), l("D", "Atrasada")] }))
      .toEqual({ total: 4, realizadas: 1, ocorrencias: 0, motivos: ["2 não realizadas: Sala trancada", "1 atrasada"], faltas: ["OS-1, 2 equipamentos: Não realizada: Sala trancada", "OS-1, D: Atrasada"] });
    expect(resumoDoMes({ v: 1, respostas: {}, ocorrencias: [], linhas: [l("A", "Atrasada"), l("B", "Atrasada"), l("C", "Não realizada: OS cancelada", "Sem acesso.")] }).motivos).toEqual(["2 atrasadas", "1 não realizada: Sem acesso"]);
    expect(resumoDoMes(undefined)).toMatchObject({ total: 0, faltas: [] });
  });
});

const linha = (pmocId: string, mes: string, extra: Partial<LinhaDaMesa> = {}): LinhaDaMesa => ({
  id: `${pmocId}|${mes}`, pmocId, mes, plano: `PMOC ${pmocId}`, cliente: `Cliente ${pmocId}`, local: "Sede", situacao: "PARA_APROVAR", rtId: "rt1", rt: "Paula Rezende", souRt: true,
  aprovacao: null, alterado: null, devolucao: null, total: 2, realizadas: 2, faltas: [], motivos: [], ocorrencias: 0, ...extra,
});
const DEVOLVIDO = { situacao: "DEVOLVIDO", devolucao: { devolvido: true, motivo: { texto: "Falta a foto.", por: "Paula", em: "2026-11-05T12:00:00.000Z" }, resposta: null } } as Partial<LinhaDaMesa>;

describe("mesa do RT: tela", () => {
  let root: Root, caixa: HTMLDivElement, linhas: LinhaDaMesa[], pedidos: { url: string; metodo: string; corpo: any }[], recusa: string | null;
  beforeEach(() => {
    pedidos = []; recusa = null; url.busca = "";
    linhas = [linha("a", "2026-10"), linha("b", "2026-10", { realizadas: 1, faltas: ["OS-1, D: Atrasada"], motivos: ["1 atrasada"] }), linha("c", "2026-10", DEVOLVIDO), linha("a", "2026-09", { situacao: "ALTERADO", alterado: { titulo: "Alterado depois da aprovação em 05/11.", mudancas: ["OS-1: respostas do formulário alteradas"] } }), linha("b", "2026-09", { situacao: "APROVADO" })];
    vi.stubGlobal("fetch", vi.fn(async (e: RequestInfo | URL, init?: RequestInit) => {
      const u = String(e), metodo = init?.method ?? "GET";
      if (metodo !== "GET") pedidos.push({ url: u, metodo, corpo: JSON.parse(String(init!.body)) });
      const mal = recusa && u.includes(recusa);
      return new Response(JSON.stringify(u === "/api/pmocs/aprovacoes" ? { souRt: linhas.some((l) => l.souRt), linhas } : mal ? { erro: "Publique o plano antes de aprovar o mês." } : {}), { status: mal ? 400 : 200, headers: { "content-type": "application/json" } });
    }));
  });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
  const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
  const texto = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
  const ids = () => [...document.body.querySelectorAll("[data-mesa-linha]")].map((e) => e.getAttribute("data-mesa-linha"));
  const esperar = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
  const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); await esperar(); };
  const escrever = async (s: string, v: string) => { const el = $(s) as HTMLTextAreaElement; await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); }); await esperar(); };
  async function abrir(podeEditar = true) {
    const [{ MesaRt }, { PermissoesProvider }, { Avisos }] = await Promise.all([import("@/components/pmoc/mesa-rt"), import("@/components/providers/permissoes-provider"), import("@/components/ui/avisos")]);
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement("div", null, createElement(Avisos), createElement(MesaRt, { podeEditar })) })); });
    await esperar();
  }

  it("abre no último mês, só com as pendências; 'em outros meses' mostra o que mudou depois da aprovação", async () => {
    await abrir();
    expect(ids()).toEqual(["a|2026-10", "b|2026-10", "c|2026-10"]);
    expect(texto("[data-outros-meses]")).toBe("1 pendente em outros meses");
    await clicar("[data-outros-meses]");
    expect(ids()).toEqual(["a|2026-10", "b|2026-10", "c|2026-10", "a|2026-09"]);
    await clicar("[data-mesa-linha='a|2026-09']");
    expect(texto("[data-alterado-do-mes]")).toContain("respostas do formulário alteradas");
    expect(texto("[data-aprovar-o-mes]")).toBe("Aprovar de novo");
  });
  it("APROVAR VÁRIOS: o devolvido fica de fora, a janela mostra o que não foi feito e a falha de um não para os outros", async () => {
    await abrir();
    await clicar("[data-selecao-pagina]"); await clicar("[data-aprovar-marcados]");
    expect([...document.body.querySelectorAll("[data-vai-aprovar]")].map((e) => e.getAttribute("data-vai-aprovar"))).toEqual(["a|2026-10", "b|2026-10"]);
    expect(texto("[data-com-falta]")).toBe("1 mês tem manutenção não realizada");
    recusa = "/pmocs/a/";
    await clicar("[data-confirmar-aprovar]");
    expect(pedidos.map((p) => [p.url, p.corpo])).toEqual([["/api/pmocs/a/aprovacao", { mes: "2026-10" }], ["/api/pmocs/b/aprovacao", { mes: "2026-10" }]]);
    expect(texto("[data-falhas-aprovar]")).toBe("Cliente a Publique o plano antes de aprovar o mês.");
  });
  it("DEVOLVER pede o motivo antes de mandar", async () => {
    await abrir();
    await clicar("[data-mesa-linha='a|2026-10']"); await clicar("[data-devolver]");
    expect(($("[data-confirmar-devolucao]") as HTMLButtonElement).disabled).toBe(true);
    await escrever("[data-texto-devolucao]", "Falta a foto."); await clicar("[data-confirmar-devolucao]");
    expect(pedidos).toEqual([{ url: "/api/pmocs/a/devolucao", metodo: "POST", corpo: { mes: "2026-10", motivo: "Falta a foto." } }]);
  });
  it("ESCRITÓRIO: não aprova nem devolve; no devolvido, reenvia (só quem edita); o toque da Pendência já chega filtrado", async () => {
    linhas = linhas.map((l) => ({ ...l, souRt: false })); url.busca = "mes=todos&situacao=DEVOLVIDO";
    await abrir();
    expect(ids()).toEqual(["c|2026-10"]);
    expect($("[data-selecao-pagina]")).toBeNull();
    await clicar("[data-mesa-linha='c|2026-10']");
    expect([$("[data-aprovar-o-mes]"), $("[data-devolver]")]).toEqual([null, null]);
    expect(texto("[data-devolucao-do-mes]")).toContain("Falta a foto.");
    await clicar("[data-reenviar]"); await clicar("[data-confirmar-devolucao]");
    expect(pedidos).toEqual([{ url: "/api/pmocs/c/devolucao", metodo: "PUT", corpo: { mes: "2026-10", resposta: "" } }]);
  });
});
