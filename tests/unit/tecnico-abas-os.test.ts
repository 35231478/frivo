/**
 * App do técnico — abas da OS: contadores, busca de equipamentos e o "Usei o previsto" (regras puras: lib/tecnico/abas-os).
 */
import { describe, expect, it } from "vitest";
import { contadoresDaOs, ehAbaOs, equipamentoBateBusca, previstosALancar, produtoDoPrevisto } from "@/lib/tecnico/abas-os";
import { chaveDoMaterial, type MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import type { MaterialTela } from "@/lib/tecnico/materiais";

describe("contadores das abas", () => {
  it("todas dizem quantos há (direção A: o \"N de M\" dos equipamentos fica na barra do topo da OS)", () => {
    expect(contadoresDaOs({ completos: 12, equipamentos: 40, materiais: 3, fotos: 0, extras: 1 })).toEqual({ equipamentos: "40", materiais: "3", fotos: "0", extras: "1" });
    expect(contadoresDaOs({ completos: 0, equipamentos: 0, materiais: 0, fotos: 0, extras: 0 }).equipamentos).toBe("0");
  });
  it("só as quatro abas valem (o que vier guardado de outra versão cai na primeira)", () => {
    expect(["equipamentos", "materiais", "fotos", "extras"].every(ehAbaOs)).toBe(true);
    expect(ehAbaOs("resumo")).toBe(false);
    expect(ehAbaOs(null)).toBe(false);
  });
});

describe("busca de equipamentos", () => {
  const e = { titulo: "Split Recepção", tag: "EQ-07", local: "Térreo", tipo: { nome: "Split hi-wall" }, fabricante: "Marca", numeroSerie: "SN123" };
  it("sem acento, sem caixa, por nome, TAG, local, tipo, fabricante e série", () => {
    for (const q of ["recepcao", "RECEPÇÃO", "eq-07", "terreo", "hi-wall", "marca", "sn123"]) expect(equipamentoBateBusca(e, q)).toBe(true);
    expect(equipamentoBateBusca(e, "consultório")).toBe(false);
  });
  it("várias palavras: todas precisam aparecer, em qualquer ordem; vazio mostra tudo", () => {
    expect(equipamentoBateBusca(e, "terreo split")).toBe(true);
    expect(equipamentoBateBusca(e, "terreo cozinha")).toBe(false);
    expect(equipamentoBateBusca(e, "   ")).toBe(true);
  });
});

describe("'Usei o previsto'", () => {
  const prev = (produtoId: string | null, descricao: string, unidade: string, quantidade: number): MaterialPrevisto => ({ chave: chaveDoMaterial(produtoId, descricao, unidade), descricao, unidade, quantidade });
  const lanc = (produtoId: string | null, descricao: string, unidade: string, quantidade: number): MaterialTela =>
    ({ id: null, clientId: `c-${descricao}`, produtoId, descricao, unidade, quantidade, equipamentoId: null, meu: true, criadoPor: null });
  const filtro = prev("p1", "Filtro 30x60", "un", 4);
  const gas = prev("p2", "Gás R-410A", "kg", 1);
  const fita = prev(null, "Fita isolante", "un", 2);

  it("lança só o que ainda não tem lançamento (mesmo produto e unidade; linha livre pela descrição)", () => {
    expect(previstosALancar([filtro, gas, fita], [])).toEqual([filtro, gas, fita]);
    expect(previstosALancar([filtro, gas, fita], [lanc("p1", "Filtro de ar (outro nome)", "un", 1), lanc(null, "fita  ISOLANTE", "un", 1)])).toEqual([gas]);
  });
  it("quantidade lançada diferente da prevista não é completada (a decisão é do técnico)", () => {
    expect(previstosALancar([filtro], [lanc("p1", "Filtro 30x60", "un", 2)])).toEqual([]);
  });
  it("sem previstos (opção da empresa desligada ou lista antiga): nada", () => {
    expect(previstosALancar(undefined, [])).toEqual([]);
    expect(previstosALancar([prev("p3", "Zero", "un", 0)], [])).toEqual([]);
  });
  it("o produto do catálogo sai da chave; linha livre vai sem produto", () => {
    expect(produtoDoPrevisto(filtro)).toBe("p1");
    expect(produtoDoPrevisto(fita)).toBeNull();
  });
});
