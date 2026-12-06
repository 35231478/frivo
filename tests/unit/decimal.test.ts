/**
 * lib/decimal — o jeito único de tirar o Decimal do Prisma dos dados que uma página entrega a um componente cliente.
 *  - semDecimal: troca todo Decimal por número em qualquer profundidade (listas, objetos, null), sem mexer no original;
 *    Date continua Date, string/boolean/null/undefined ficam iguais, e o que não é objeto simples passa intacto;
 *  - o resultado atravessa: JSON de ida e volta igual (com as datas em texto) e nenhum Decimal sobra;
 *  - decimalParaNumero: um valor só (Decimal, número, texto ou vazio).
 *   npx vitest run tests/unit/decimal
 */
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { decimalParaNumero, ehDecimal, semDecimal, type SemDecimal } from "@/lib/decimal";
import { datasEmTexto, decimaisEm } from "./helpers/fronteira-cliente";

const dec = (v: string | number) => new Prisma.Decimal(v);

describe("lib/decimal", () => {
  it("troca Decimal por número em qualquer profundidade e não muda o original", () => {
    const quando = new Date("2026-12-06T12:00:00.000Z");
    const item = {
      id: "it1", descricao: "Manutenção", quantidade: dec("3.00"), valorUnitario: dec("180.00"), valorTotal: dec("540.00"), valorBase: null as Prisma.Decimal | null,
      criadoEm: quando, ativo: true, observacao: undefined as string | undefined,
      materiais: [{ quantidade: dec("2.500"), custoUnit: dec("12.3456"), separadoPor: { nome: "Ana" } }],
      medicao: { contasReceber: [{ valor: dec("530.00"), parcelas: [] as unknown[] }] },
    };
    const copia = semDecimal(item);
    expect(copia).toEqual({
      id: "it1", descricao: "Manutenção", quantidade: 3, valorUnitario: 180, valorTotal: 540, valorBase: null,
      criadoEm: quando, ativo: true, observacao: undefined,
      materiais: [{ quantidade: 2.5, custoUnit: 12.3456, separadoPor: { nome: "Ana" } }],
      medicao: { contasReceber: [{ valor: 530, parcelas: [] }] },
    });
    expect(copia.criadoEm).toBe(quando);
    expect(ehDecimal(item.quantidade)).toBe(true);
    expect(ehDecimal(item.materiais[0].custoUnit)).toBe(true);
    // o tipo acompanha: number onde era Decimal (sem cast)
    const n: number = copia.materiais[0].quantidade;
    const talvez: number | null = copia.valorBase;
    expect([n, talvez]).toEqual([2.5, null]);
  });

  it("o resultado atravessa a fronteira: nenhum Decimal e o JSON de ida e volta igual", () => {
    const dados = { lista: [{ v: dec("0.1") }, { v: dec("-1234567.89") }], total: dec("1e3"), em: new Date("2026-01-02T03:04:05.000Z") };
    expect(decimaisEm(dados)).toEqual(["dados.lista[0].v: Decimal (0.1)", "dados.lista[1].v: Decimal (-1234567.89)", "dados.total: Decimal (1000)"]);
    const limpo = semDecimal(dados);
    expect(decimaisEm(limpo)).toEqual([]);
    expect(JSON.parse(JSON.stringify(limpo))).toEqual(datasEmTexto(limpo));
    expect(limpo).toMatchObject({ lista: [{ v: 0.1 }, { v: -1234567.89 }], total: 1000 });
    // Sem o helper, o JSON transforma o Decimal em texto — a tela receberia "540" e não 540
    expect(JSON.parse(JSON.stringify({ v: dec("540.00") }))).toEqual({ v: "540" });
  });

  it("valores soltos, listas e o que não é objeto simples", () => {
    expect(semDecimal(dec("7.25"))).toBe(7.25);
    expect(semDecimal([dec(1), null, "x", 2])).toEqual([1, null, "x", 2]);
    expect(semDecimal(null)).toBeNull();
    expect(semDecimal("texto")).toBe("texto");
    const mapa = new Map([["a", dec(1)]]);
    expect(semDecimal({ mapa }).mapa).toBe(mapa); // não é objeto simples: passa como está
    const semProto = Object.assign(Object.create(null), { v: dec("2.5") });
    expect(semDecimal(semProto)).toEqual({ v: 2.5 });
  });

  it("decimalParaNumero: Decimal, número, texto e vazio", () => {
    expect(decimalParaNumero(dec("12.3456"))).toBe(12.3456);
    expect(decimalParaNumero(5)).toBe(5);
    expect(decimalParaNumero("9.90")).toBe(9.9);
    expect(decimalParaNumero(null)).toBeNull();
    expect(decimalParaNumero(undefined)).toBeNull();
  });

  it("o tipo SemDecimal: Decimal vira number, o resto fica (Date, string, opcionais e listas)", () => {
    type Linha = { q: Prisma.Decimal; c: Prisma.Decimal | null; d: Date; s: string; l: { v: Prisma.Decimal }[] };
    const l: SemDecimal<Linha> = { q: 1, c: null, d: new Date(0), s: "x", l: [{ v: 2 }] };
    expect(l.l[0].v).toBe(2);
  });
});
