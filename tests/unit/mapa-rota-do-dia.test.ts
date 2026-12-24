/** A rota do dia: de onde a pessoa sai, a equipe, a hora marcada e o limite do link (lib/atividades/otimizador e lib/operacao/rota-do-dia) */
import { describe, expect, it } from "vitest";
import { linkMapa, marcadasForaDaOrdem, rotasDoDia, type VisitaDaRota } from "@/lib/atividades/otimizador";
import { rotaDoColaborador } from "@/lib/operacao/rota-do-dia";
import { htmlDaRotaImpressa } from "@/lib/atividades/rota-impressa";

const iso = (h: string) => new Date(`2026-12-24T${h}:00-03:00`).toISOString();
const v = (id: string, lng: number | null, h: string, x: Partial<VisitaDaRota> = {}): VisitaDaRota => ({ id, osId: id, identificador: id, cliente: "C", localizacao: null, agendada: iso(h), lat: lng === null ? null : 0, lng, colaboradorId: "t1", colaborador: "Ana", ...x });
const ids = (l: { id: string }[]) => l.map((p) => p.id);

describe("de onde sai", () => {
  it("a visita em andamento vem primeiro, mesmo com outra atrasada mais cedo", () => {
    const [r] = rotasDoDia([v("atrasada", 0.3, "10:00"), v("agora", 0, "13:00", { fase: "AGORA" }), v("perto", 0.1, "16:00")]);
    expect([ids(r.atual), ids(r.sugerida)]).toEqual([["agora", "atrasada", "perto"], ["agora", "perto", "atrasada"]]);
  });
  it("sem visita em andamento, sai da última feita: ela conta nos km e não vira parada", () => {
    const [r] = rotasDoDia([v("f1", 5, "08:00", { fase: "FEITA", feitaEm: iso("09:00") }), v("f2", 0, "07:00", { fase: "FEITA", feitaEm: iso("11:00") }), v("longe", 0.3, "14:00"), v("perto", 0.1, "15:00")]);
    expect([ids(r.feitas), ids(r.sugerida)]).toEqual([["f1", "f2"], ["perto", "longe"]]);
    expect([r.kmAtual, r.kmSugerida].map(Math.round)).toEqual([56, 33]);
    expect(new URL(r.mapa!).searchParams.get("origin")).toBe("0,0");
  });
  it("quem já fez tudo não tem ordem a sugerir", () => { expect(rotasDoDia([v("f", 0, "08:00", { fase: "FEITA" })])).toEqual([]); });
});

it("a hora marcada que a sugestão tira do lugar é avisada; a sem horário e a em andamento, não", () => {
  const [r] = rotasDoDia([v("a", 0, "08:00"), v("b", 0.3, "10:00"), v("c", 0.1, "16:00"), v("s", 0.2, "03:00", { semHorario: true })]);
  expect(ids(marcadasForaDaOrdem(r))).not.toContain("s");
  const [q] = rotasDoDia([v("a", 0, "08:00"), v("b", 0.3, "10:00"), v("c", 0.1, "16:00")]);
  expect([ids(q.sugerida), ids(marcadasForaDaOrdem(q))]).toEqual([["a", "c", "b"], ["c", "b"]]);
  expect(htmlDaRotaImpressa([r], "2026-12-24")).toContain("<strong>sem horário</strong>");
});

it("o link leva até 11 pontos e diz quantos ficaram de fora", () => {
  const [r] = rotasDoDia(Array.from({ length: 13 }, (_, i) => v(`p${i}`, i / 10, `0${i % 10}:00`)));
  expect([r.foraDoMapa, new URL(r.mapa!).searchParams.get("waypoints")!.split("|").length, linkMapa([{ lat: 0, lng: 0 }])]).toEqual([2, 9, null]);
});

it("no Mapa: a visita de equipe entra na rota de cada um; a cancelada sai", () => {
  const a = (id: string, tecnicoIds: string[], situacao: string, lng: number) => ({ id, osId: id, numero: id, cliente: "C", titulo: "", unidade: { nome: "U", lat: 0, lng }, tipoOs: null, responsavelId: tecnicoIds[0], tecnicoIds, inicio: iso("14:00"), semHorario: false, duracaoMin: 60, iniciadaEm: null, concluidaEm: null, deslocamento: null, situacao, movel: true }) as any;
  const dia = [a("1", ["t1", "t2"], "AGENDADA", 0), a("2", ["t1"], "CANCELADA", 1), a("3", ["t1"], "PAUSADA", 2)];
  expect(ids(rotaDoColaborador(dia, "t2")!.sugerida)).toEqual(["1"]);
  expect(ids(rotaDoColaborador(dia, "t1")!.sugerida)).toEqual(["3", "1"]);
  expect(rotaDoColaborador(dia, "t9")).toBeNull();
});
