// @vitest-environment happy-dom
/** A troca do RT: as regras puras e a janela num DOM de verdade (o banco está em pmoc-troca-rt-pg). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { anterioresNoDocumento, artSugerida, detalheDaTroca, erroDoDia, lerTrocas, periodosDeRt, podeAprovarMes, rtDoMes, semMarcaDaTroca, type PlanoDaTroca, type RtDoPlano } from "@/lib/pmoc-troca-rt";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/pmoc", useSearchParams: () => new URLSearchParams() }));

const rt = (tecnicoId: string | null, nome: string, artNumero: string | null = null): RtDoPlano => ({ tecnicoId, nome, crea: "GO-1", registroUf: null, rnp: null, artId: null, artNumero });
const A = rt("a", "Ana", "1"), B = rt("b", "Bia", "2"), C = rt("c", "Caio", "3");
const linha = (desde: string, antes: RtDoPlano, depois: RtDoPlano, motivo = "") => ({ detalhes: detalheDaTroca({ desde, antes, depois, arquivoAnterior: null }, motivo) });

describe("troca do RT: regras", () => {
  it("o texto vai e volta pelo histórico; a marca não aparece; o motivo com colchete não engana; linha estranha é ignorada", () => {
    const l = linha("2026-07-01", A, B, "Saiu [rt:{}]");
    expect(lerTrocas([l, { detalhes: null }, { detalhes: "[rt:{\"desde\":\"x\"}]" }, { detalhes: "[rt:{quebrado}]" }])).toEqual([{ desde: "2026-07-01", antes: A, depois: B, arquivoAnterior: null }]);
    expect(semMarcaDaTroca(l.detalhes)).toBe("A partir de 01/07/2026: Bia · CREA GO-1 · ART nº 2\nAntes: Ana · CREA GO-1 · ART nº 1\nMotivo: Saiu [rt:{}]");
  });
  it("duas trocas: cada mês com o RT do último dia dele; os períodos; quem saiu dentro do mês vai citado", () => {
    const t = lerTrocas([linha("2026-05-15", A, B), linha("2026-09-01", B, C)]);
    expect(["2026-04", "2026-05", "2026-08", "2026-09", "2026-12"].map((m) => rtDoMes(t, C, m).nome)).toEqual(["Ana", "Bia", "Bia", "Caio", "Caio"]);
    expect(periodosDeRt(t, C, "2026-01-01", "2026-12-31").map((p) => [p.de, p.ate, p.rt.nome])).toEqual([["2026-01-01", "2026-05-14", "Ana"], ["2026-05-15", "2026-08-31", "Bia"], ["2026-09-01", "2026-12-31", "Caio"]]);
    expect(anterioresNoDocumento(t, C, "2026-05-01", "2026-05-31")).toEqual([{ rotulo: "Responsável até 14/05/2026", valor: "Ana · CREA GO-1 · ART nº 1" }]);
    expect(anterioresNoDocumento(t, C, "2026-09-01", "2026-09-30")).toEqual([]);
  });
  it("trocou errado e desfez no mesmo dia: vale o último, e os meses de antes ficam com o primeiro", () => {
    const t = lerTrocas([linha("2026-07-10", A, B), linha("2026-07-10", B, C)]);
    expect([rtDoMes(t, C, "2026-06").nome, rtDoMes(t, C, "2026-07").nome]).toEqual(["Ana", "Caio"]);
  });
  it("quem aprova o mês e a data que vale", () => {
    expect([podeAprovarMes("a", A, B, new Set(["a"])), podeAprovarMes("b", A, B, new Set(["a"])), podeAprovarMes("b", A, B, new Set()), podeAprovarMes("b", rt(null, "Digitado"), B, new Set()), podeAprovarMes(null, A, B, new Set())]).toEqual([true, false, true, true, false]);
    const p = { inicio: "2026-01-01", fim: "2026-12-31", hoje: "2026-08-10" };
    expect(erroDoDia("2026-08-10", p)).toBeNull();
    expect(erroDoDia("2025-12-31", p)).toContain("01/01/2026 a 31/12/2026");
    expect(erroDoDia("2026-03-01", { ...p, ultimaTroca: "2026-04-01" })).toContain("01/04/2026");
    expect(erroDoDia("2026-07-31", { ...p, ultimoAprovado: { mes: "2026-07", titulo: "Julho de 2026", por: "Ana" } })).toContain("Julho de 2026 já foi aprovado por Ana");
    expect(erroDoDia("2026-08-01", { ...p, ultimoAprovado: { mes: "2026-07", titulo: "Julho de 2026", por: "Ana" } })).toBeNull();
  });
  it("a ART sugerida é a que alcança o fim; senão, a que termina por último", () => {
    const a = (id: string, termino: string | null) => ({ id, numero: id, termino });
    expect([artSugerida([a("x", "2026-10-01"), a("y", "2026-12-31")], "2026-12-31")?.id, artSugerida([a("x", "2026-10-01"), a("y", "2026-11-01")], "2026-12-31")?.id, artSugerida([a("x", null)], "2026-12-31")?.id, artSugerida([], "2026-12-31")]).toEqual(["y", "y", "x", null]);
  });
});

describe("troca do RT: a janela", () => {
  let root: Root, caixa: HTMLDivElement, corpo: any, trocou: number, fechou: number, resultados: any[];
  const plano = (id: string, extra: Partial<PlanoDaTroca> = {}): PlanoDaTroca => ({ id, nome: `PMOC ${id}`, cliente: `Cliente ${id}`, local: "Sede", rascunho: false, rtChave: "a", rt: "Ana", inicio: "2026-01-01", fim: "2026-12-31", artes: [], ...extra });
  beforeEach(async () => {
    corpo = null; trocou = 0; fechou = 0; resultados = [];
    const planos = [plano("1", { artes: [{ id: "art1", numero: "B-1", termino: null, tecnicoId: "b" }, { id: "art0", numero: "A-1", termino: null, tecnicoId: "a" }] }), plano("2"), plano("3", { rascunho: true }), plano("4", { rtChave: "c", rt: "Caio" })];
    vi.stubGlobal("fetch", vi.fn(async (_u: any, init?: RequestInit) => {
      if (init?.method === "POST") corpo = JSON.parse(String(init.body));
      return new Response(JSON.stringify(init?.method === "POST" ? { resultados } : { rts: [{ id: "a", nome: "Ana", crea: "GO-1" }, { id: "b", nome: "Bia", crea: "GO-2" }], planos }), { status: 200 });
    }));
    const [{ TrocarRt }, { PermissoesProvider }] = await Promise.all([import("@/components/pmoc/trocar-rt"), import("@/components/providers/permissoes-provider")]);
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(TrocarRt, { onFechar: () => { fechou++; }, aoTrocar: () => { trocou++; } }) })); });
    await esperar();
  });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
  const $ = (s: string) => document.body.querySelector(s) as any;
  const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
  const por = async (s: string, v: string) => { const el = $(s), P = el.tagName === "SELECT" ? HTMLSelectElement : HTMLInputElement; await act(async () => { Object.getOwnPropertyDescriptor(P.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); }); await esperar(); };
  const clicar = async (s: string) => { await act(async () => { $(s).click(); }); await esperar(); };
  const botao = () => $("[data-confirmar-troca]").textContent.trim();

  it("abre com os planos de quem mais tem; a ART do novo já vem escolhida; sem ART o publicado fica de fora, o rascunho não", async () => {
    expect([...document.body.querySelectorAll("[data-plano-troca]")].map((e) => e.getAttribute("data-plano-troca"))).toEqual(["1", "2", "3"]);
    expect($("[data-confirmar-troca]").disabled).toBe(true);
    await por("[data-quem-entra]", "b");
    expect($("[data-plano-troca='1'] [data-art-do-novo]").value).toBe("art1");
    expect([botao(), $("[data-sem-art]").textContent]).toEqual(["Trocar em 2 planos", "1 plano sem a ART do novo responsável"]);
    await por("[data-plano-troca='2'] [data-art-numero]", "B-9");
    expect([botao(), $("[data-sem-art]")]).toEqual(["Trocar em 3 planos", null]);
    await clicar("[data-plano-troca='3'] input[type=checkbox]");
    resultados = [{ id: "1", ok: true }, { id: "2", ok: false, erro: "Outubro de 2026 já foi aprovado por Ana." }];
    await clicar("[data-confirmar-troca]");
    expect(corpo).toMatchObject({ tecnicoId: "b", planos: [{ id: "1", artId: "art1", artNumero: null }, { id: "2", artId: null, artNumero: "B-9" }] });
    expect([trocou, fechou, $("[data-falha-troca]").textContent, !!$("[data-plano-troca='1']")]).toEqual([1, 0, "Outubro de 2026 já foi aprovado por Ana.", false]);
    resultados = [{ id: "2", ok: true }]; await clicar("[data-confirmar-troca]");
    expect([trocou, fechou]).toEqual([2, 1]);
  });
});
