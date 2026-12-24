/** "Quando vocês vêm?" (24/12): a visita no cabeçalho da ficha do cliente, sem trocar de aba. Regra pura. */
import { describe, expect, it } from "vitest";
import { visitasDoCabecalho, type VisitaDoCliente } from "@/lib/clientes/visitas-cabecalho";
import { sinaisDoCliente } from "@/lib/clientes/cabecalho";

const AGORA = new Date("2026-12-24T13:00:00Z"); // 10:00 em Brasília
const v = (osId: string, quando: string, extra: Partial<VisitaDoCliente> = {}): VisitaDoCliente =>
  ({ osId, numero: `OS-${osId}`, status: "AGENDADA", quando: new Date(`${quando}-03:00`).toISOString(), semHorario: false, tecnico: "Thiago Melo", ...extra });
const rotulos = (...l: VisitaDoCliente[]) => visitasDoCabecalho(l, AGORA).map((s) => s.rotulo);

describe("a visita no cabeçalho do cliente", () => {
  it("a próxima, com o dia, a hora e quem vai", () => {
    expect(rotulos(v("1", "2026-12-24T12:00:00"))).toEqual(["Próxima visita · hoje às 12:00 · Thiago Melo"]);
    expect(rotulos(v("1", "2026-12-28T08:30:00", { tecnico: null }))).toEqual(["Próxima visita · 28/12 às 08:30"]);
    expect(rotulos(v("1", "2027-01-04T00:00:00", { semHorario: true }))).toEqual(["Próxima visita · 04/01/2027 · Thiago Melo"]);
  });
  it("a visita de hoje que passou da hora ainda é a de hoje; atrasada é a de outro dia", () => {
    expect(rotulos(v("1", "2026-12-24T08:00:00"))).toEqual(["Próxima visita · hoje às 08:00 · Thiago Melo"]);
    expect(rotulos(v("1", "2026-12-23T23:30:00"), v("2", "2026-12-26T09:00:00"))).toEqual(["Visita atrasada · 23/12 às 23:30 · Thiago Melo", "Próxima visita · 26/12 às 09:00 · Thiago Melo"]);
  });
  it("em andamento vem no lugar da atrasada, sem a hora marcada", () => {
    expect(rotulos(v("1", "2026-12-23T09:00:00"), v("2", "2026-12-24T09:00:00", { status: "EM_ANDAMENTO" }))).toEqual(["Em andamento · Thiago Melo"]);
  });
  it("sem visita, nada; com visita, o sinal leva à OS", () => {
    expect(rotulos()).toEqual([]);
    const base = { clienteId: "c1", ativo: true, valorEmAtraso: 0, totalProximos30Dias: 0, contratosAtivos: 0 };
    const s = sinaisDoCliente({ ...base, visitas: [v("9", "2099-01-05T10:00:00")] });
    expect(s).toEqual([{ id: "proximaVisita", rotulo: "Próxima visita · 05/01/2099 às 10:00 · Thiago Melo", titulo: "Abrir a OS-9", href: "/ordens/9", tom: "acento" }]);
  });
});
