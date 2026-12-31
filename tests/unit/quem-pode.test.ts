/** QUEM PODE IR (lib/despacho/quem-pode): livre, apto e perto; distribuir sem dar duas no mesmo horário. */
import { describe, expect, it } from "vitest";
import { distribuir, quemPode, type Candidato, type VisitaACobrir } from "@/lib/despacho/quem-pode";

const local = (km: number) => ({ lat: -23.5 + km / 111, lng: -46.6 });
const c = (id: string, extra: Partial<Candidato> = {}): Candidato => ({ id, nome: id, tipos: ["prev"], ausente: null, visitas: [], posicao: null, ...extra });
const ocupado = (id: string, ini: number, fim: number, km = 0) => ({ id, inicioMin: ini, fimMin: fim, local: local(km), rotulo: `OS-${id}` });
const v = (id: string, inicioMin: number | null, km = 0): VisitaACobrir => ({ id, inicioMin, duracaoMin: 60, tipoOsId: "prev", local: local(km) });

describe("quem pode ir", () => {
  it("fora: sem competência e ausente; livre e perto primeiro; o ocupado por último, com o motivo", () => {
    const lista = quemPode(v("x", 600), [
      c("Longe", { posicao: local(20) }), c("Perto", { posicao: local(2) }), c("Ocupado", { posicao: local(1), visitas: [ocupado("9", 630, 700)] }),
      c("SemCurso", { tipos: [] }), c("Ferias", { ausente: "férias" }), c("SemLugar"),
    ]);
    expect(lista.map((q) => q.id)).toEqual(["Perto", "Longe", "SemLugar", "Ocupado"]);
    expect(lista[0].texto.replace(/\s/g, " ")).toBe("Livre, a 2,0 km");
    expect(lista[2].texto).toBe("Livre");
    expect(lista[3]).toMatchObject({ livre: false });
    expect(lista[3].texto).toContain("Ocupado: OS-9 às 10:30");
  });

  it("a distância conta da visita anterior; sem tempo de chegar, fica depois dos livres com folga", () => {
    const lista = quemPode(v("x", 600), [c("Vem", { posicao: local(0), visitas: [ocupado("1", 540, 595, 30)] }), c("Tranquilo", { posicao: local(35) })]);
    expect(lista.map((q) => q.id)).toEqual(["Tranquilo", "Vem"]);
    expect(lista[1].texto).toContain("deslocamento apertado");
    expect(lista[1].km).toBeCloseTo(30, 0);
  });

  it("distribuir: na ordem da hora, sem dar duas cruzadas à mesma pessoa; sem ninguém livre, null", () => {
    const d = distribuir([v("b", 630), v("a", 600), v("d", 645), v("c", 800)], [c("Perto", { posicao: local(1) }), c("Longe", { posicao: local(9) })]);
    expect(Object.fromEntries(d)).toEqual({ a: "Perto", b: "Longe", d: null, c: expect.stringMatching(/Perto|Longe/) });
  });

  it("preso em visita que passou do previsto: diz isso e fica depois de quem está livre", () => {
    const presa = { ...ocupado("7", 0, 595), alem: true };
    const lista = quemPode(v("x", 600), [c("Preso", { posicao: local(1), visitas: [presa] }), c("Livre", { posicao: local(9) })]);
    expect(lista.map((q) => q.id)).toEqual(["Livre", "Preso"]);
    expect(lista[1].texto).toContain("Livre depois da visita em andamento");
    expect(quemPode(v("x", 540), [c("Preso", { visitas: [presa] })])[0].texto).toContain("Ocupado: OS-7 em andamento");
  });

  it("visita em dupla: o colega que já está nela fica depois dos livres, mesmo mais perto; só ele livre, ele continua", () => {
    const dupla = c("Colega", { posicao: local(0), visitas: [ocupado("x", 600, 660)] });
    const lista = quemPode(v("x", 600), [dupla, c("Outro", { posicao: local(12) }), c("Cheio", { visitas: [ocupado("8", 600, 660)] })]);
    expect(lista.map((q) => q.id)).toEqual(["Outro", "Colega", "Cheio"]);
    expect(lista[1].texto).toMatch(/^Já na visita/);
    expect(distribuir([v("x", 600)], [dupla, c("Outro", { posicao: local(12) })]).get("x")).toBe("Outro");
    expect(distribuir([v("x", 600)], [dupla]).get("x")).toBe("Colega");
  });

  it("sem hora marcada: não ocupa hora e qualquer apto serve", () => {
    expect(quemPode(v("x", null), [c("A", { visitas: [ocupado("1", 480, 1080)] })])[0].livre).toBe(true);
  });
});
