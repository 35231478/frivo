// @vitest-environment happy-dom
/**
 * PMOC › aba Acompanhamento, no padrão do Field: os números (a conta pura) e a tela (cada número abre a lista filtrada;
 * o plano valendo abre nela, o rascunho abre na Identificação).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { acompanhamentoDoPlano } from "@/lib/pmoc-acompanhamento";
import { situacaoDaVisita } from "@/lib/pmoc-cumprimento";
import type { ExecucaoExistente } from "@/lib/pmoc-cronograma";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/pmoc/p1", useSearchParams: () => new URLSearchParams() }));

const HOJE = "2026-06-15", VIGENCIA = { dataInicio: "2026-01-01", dataExpiracao: "2026-12-31" };
const exec = (os: string | null, equipamento: string, dia: string, status = "AGENDADA", feito = status === "CONCLUIDA"): ExecucaoExistente => ({
  id: `${os}-${equipamento}`, cronogramaId: "i1", equipamentoId: equipamento, periodo: dia.slice(0, 7), dataPrevista: `${dia}T15:00:00.000Z`,
  os: os ? { id: os, numero: os, status, atividadeId: null, atividadeStatus: null, dataAgendada: `${dia}T15:00:00.000Z`, equipamentoIds: feito ? [equipamento] : [], feitos: [] } : null,
} as ExecucaoExistente);

describe("Acompanhamento: a conta", () => {
  it("a visita conta uma vez, com quantos equipamentos tiver; a cancelada não conta; o dia de hoje ainda não atrasou", () => {
    const a = acompanhamentoDoPlano([
      exec("o1", "q1", "2026-05-10", "CONCLUIDA"), exec("o1", "q2", "2026-05-10", "CONCLUIDA"),
      exec("o2", "q1", "2026-06-10"), exec("o3", "q1", HOJE), exec("o4", "q1", "2026-07-10"),
      exec("o5", "q1", "2026-06-01", "EM_ANDAMENTO"), exec("o6", "q1", "2026-04-10", "CANCELADA"), exec(null, "q1", "2026-03-10"),
    ], VIGENCIA, [{ situacao: "ABERTA" }, { situacao: "EM_ANDAMENTO" }, { situacao: "RESOLVIDA" }], HOJE);
    expect(a.visitas).toEqual({ total: 5, CONCLUIDA: 1, ATRASADA: 1, POR_VIR: 2, EM_ANDAMENTO: 1 });
    expect(a.ocorrencias).toEqual({ total: 3, resolvidas: 1 });
    expect(a.cumprimento.realizadas).toBe(2); // o cumprido conta equipamento por equipamento, como no documento
  });

  it("a OS que ainda não começou só atrasa depois do dia; a que começou está em andamento", () => {
    expect(["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"].map((s) => situacaoDaVisita(s, "2026-06-14", HOJE))).toEqual(["ATRASADA", "ATRASADA", "ATRASADA"]);
    expect(situacaoDaVisita("AGENDADA", HOJE, HOJE)).toBe("POR_VIR");
    expect(situacaoDaVisita("PAUSADA", "2026-06-01", HOJE)).toBe("EM_ANDAMENTO");
  });
});

let root: Root, caixa: HTMLDivElement, corpo: unknown, status: number;
beforeEach(() => {
  status = 200;
  corpo = { visitas: { total: 40, CONCLUIDA: 38, ATRASADA: 2, POR_VIR: 0, EM_ANDAMENTO: 0 }, ocorrencias: { total: 3, resolvidas: 1 }, cumprimento: { devidas: 484, realizadas: 464, atrasadas: 20, naoRealizadas: 0, previstas: 0, percentual: 95 } };
  vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => (String(u).endsWith("/acompanhamento") ? new Response(JSON.stringify(corpo), { status }) : new Response("[]"))));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const texto = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const montar = async (e: React.ReactElement) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(e); });
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); });
};
const painel = async (onAbrir = vi.fn()) => {
  const { PmocAcompanhamento } = await import("@/components/pmoc/pmoc-acompanhamento");
  await montar(createElement(PmocAcompanhamento, { pmocId: "p1", ...VIGENCIA, onAbrir }));
  return onAbrir;
};

describe("Acompanhamento: a tela", () => {
  it("o progresso, os números e o cumprido; o número abre a lista filtrada e o zero não abre nada", async () => {
    const abrir = await painel();
    expect(texto($("[data-progresso]"))).toBe("95%");
    expect(texto($("[data-progresso-geral]"))).toContain("38 de 40 visitas concluídas");
    expect(texto($("[data-cumprido]"))).toContain("464 de 484 manutenções devidas realizadas (95%); 20 atrasadas.");
    for (const n of ["VISITAS", "ATRASADA", "RESOLVIDAS"]) await act(async () => { $(`[data-numero='${n}']`)!.click(); });
    expect(abrir.mock.calls.map((c) => c[0])).toEqual([{ aba: "cronograma", filtro: "" }, { aba: "cronograma", filtro: "ATRASADA" }, { aba: "ocorrencias", filtro: "RESOLVIDA" }]);
    expect(($("[data-numero='POR_VIR']") as HTMLButtonElement).disabled).toBe(true);
  });

  it("sem visita gerada, diz isso no lugar do percentual; o erro do servidor aparece com a saída", async () => {
    corpo = { ...(corpo as object), visitas: { total: 0, CONCLUIDA: 0, ATRASADA: 0, POR_VIR: 0, EM_ANDAMENTO: 0 } };
    await painel();
    expect(texto($("[data-sem-visitas]"))).toBe("O cronograma ainda não gerou visitas.");
    act(() => root.unmount()); caixa.remove();
    status = 404; corpo = { erro: "PMOC não encontrado. Atualize a página." };
    await painel();
    expect(texto($("[data-erro-acompanhamento]"))).toContain("PMOC não encontrado.");
  });

  it("a ficha: o plano valendo abre no Acompanhamento, o rascunho na Identificação, e o endereço com aba manda", async () => {
    const [{ PmocEditor }, { PermissoesProvider }] = await Promise.all([import("@/components/pmoc/pmoc-editor"), import("@/components/providers/permissoes-provider")]);
    const plano = (extra = {}) => ({ id: "p1", nome: "PMOC", descricao: null, clienteId: "c1", unidadeId: "u1", ...VIGENCIA, status: "PUBLICADO", ativo: true, cliente: { id: "c1", nome: "Hospital", nomeFantasia: null }, unidade: { id: "u1", nome: "Matriz", cidade: null, estado: null }, equipamentos: [], ...extra });
    const aberta = async (props: object) => {
      if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
      await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(PmocEditor, props as any) }));
      return $("[role=tab][aria-selected='true']")?.getAttribute("data-aba");
    };
    expect(await aberta({ inicial: plano() })).toBe("acompanhamento");
    expect(await aberta({ inicial: plano({ status: "RASCUNHO" }) })).toBe("identificacao");
    expect(await aberta({ inicial: plano(), abaInicial: "identificacao" })).toBe("identificacao");
    expect(await aberta({})).toBe("identificacao");
    expect($("[data-aba='acompanhamento']")).toBeNull();
  }, 20000);
});
