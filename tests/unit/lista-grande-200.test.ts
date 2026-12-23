/**
 * Cliente com 12 locais e 200 equipamentos: as listas grandes vão em lotes de 25 e a "Sala 01", que existe em todas as
 * lojas, diz de qual loja é (app do colaborador, ficha da OS, anexos e portal). OS pequena ou de um local só não muda.
 */
import { describe, expect, it } from "vitest";
import { cortarGrupos, LOTE, quantosMostrar, textoDoLote, textoVerMais, variosLocais } from "@/lib/listagem/em-lotes";
import { cabecalhoDoBloco, destinoDoProximo, gruposPorBloco, linhaDoEquipamento, ordemNoApp, partesCurtas } from "@/lib/tecnico/equipamento-na-lista";
import { equipamentoBateBusca } from "@/lib/tecnico/abas-os";
import { cartoesDeAnexos, filtrarAnexos } from "@/lib/os/ficha/anexos-field";
import { agruparGaleria, type FotoGaleria } from "@/lib/os/galeria";
import { linhaDaVisita, type EquipamentoDaVisita } from "@/lib/os/ficha/atendimento";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";

const eq = (id: string, unidade: string | null, sala: string, setor: string | null = null) => ({
  equipamento: { id, titulo: sala, descricao: "Split Hi-Wall (parede) — 12.000 BTU/h", tag: null, local: sala, marca: "Marca QA", setor, ambiente: sala, unidade, capacidade: "12000", tipo: { id: "t", nome: "Split Hi-Wall (parede)" } },
}) as unknown as EquipamentoTela;
/** 200 equipamentos em 12 lojas, na ordem em que entraram: Sala 01 de cada loja, Sala 02 de cada loja… */
const LOJAS = Array.from({ length: 200 }, (_, i) => eq(`e${i}`, `Loja ${i % 12 + 1}`, `Sala ${String(Math.floor(i / 12) + 1).padStart(2, "0")}`));

describe("lotes", () => {
  it("mostra 25 por vez, até o total, e diz quantos faltam", () => {
    expect(LOTE).toBe(25);
    expect([1, 2, 8, 9].map((n) => quantosMostrar(200, n))).toEqual([25, 50, 200, 200]);
    expect(quantosMostrar(10, 1)).toBe(10);
    expect(quantosMostrar(200, 0)).toBe(25);
    expect(textoDoLote(25, 200)).toBe("Mostrando 25 de 200");
    expect([textoVerMais(25, 200), textoVerMais(175, 183)]).toEqual(["Ver mais 25", "Ver mais 8"]);
  });
  it("corta os grupos na ordem e guarda o total de cada um", () => {
    const g = cortarGrupos([{ n: "A", itens: [1, 2, 3] }, { n: "B", itens: [4, 5, 6] }, { n: "C", itens: [7] }], 5);
    expect(g).toEqual([{ n: "A", itens: [1, 2, 3], total: 3 }, { n: "B", itens: [4, 5], total: 3 }]);
  });
  it("sabe se há mais de um local", () => {
    expect(variosLocais(["Loja 1", "loja 1 ", "Loja 1"])).toBe(false);
    expect(variosLocais(["Loja 1", null])).toBe(true);
    expect(variosLocais([])).toBe(false);
  });
});

describe("app do colaborador: OS em várias lojas", () => {
  it("agrupa por loja, em ordem natural, e termina uma antes de passar à outra", () => {
    const g = gruposPorBloco(LOJAS);
    expect(g.map((x) => x.local)).toEqual(Array.from({ length: 12 }, (_, i) => `Loja ${i + 1}`));
    expect(g.reduce((n, x) => n + x.itens.length, 0)).toBe(200);
    expect(ordemNoApp(LOJAS).slice(0, 17).every((e) => e.equipamento.unidade === "Loja 1")).toBe(true);
    expect(cabecalhoDoBloco(g[0].bloco, 3, 17, g[0].local)).toBe("Loja 1 · 3 de 17");
    expect(cabecalhoDoBloco("Bloco A", 0, 4, "Loja 2")).toBe("Loja 2 · Bloco A · 0 de 4");
  });
  it("com blocos, cada loja tem os seus e o sem bloco fica no fim da loja", () => {
    const g = gruposPorBloco([eq("a", "Loja 2", "S1"), eq("b", "Loja 1", "S1"), eq("c", "Loja 1", "S2", "Bloco B"), eq("d", "Loja 2", "S2", "Bloco B")]);
    expect(g.map((x) => [x.local, x.bloco])).toEqual([["Loja 1", "Bloco B"], ["Loja 1", null], ["Loja 2", "Bloco B"], ["Loja 2", null]]);
  });
  it("o próximo diz a loja, e a pesquisa acha pela loja", () => {
    const d = destinoDoProximo({ equipamentos: LOJAS }, "e3");
    expect(partesCurtas(d!.linha)[0]).toEqual(["unidade", "Loja 4"]);
    expect(equipamentoBateBusca(LOJAS[3].equipamento, "loja 4 sala 01")).toBe(true);
    expect(equipamentoBateBusca(LOJAS[4].equipamento, "loja 4")).toBe(false);
  });
  it("filtrada até sobrar uma loja, a lista continua dizendo qual", () => {
    const g = gruposPorBloco(LOJAS.filter((e) => e.equipamento.unidade === "Loja 3"), { comLocal: true });
    expect(g.map((x) => x.local)).toEqual(["Loja 3"]);
  });
  it("OS de um local só não muda", () => {
    const uma = [eq("a", "Matriz", "Sala 2"), eq("b", "Matriz", "Sala 1", "Bloco A")];
    expect(gruposPorBloco(uma)).toEqual([{ bloco: "Bloco A", itens: [uma[1]] }, { bloco: null, itens: [uma[0]] }]);
    expect(linhaDoEquipamento(uma[0].equipamento).unidade).toBeUndefined();
  });
});

describe("ficha da OS", () => {
  const visita = { vinculoId: "v", feito: false, observacao: null, completo: false, itens: [], respostas: {}, fotos: [], faltas: [], equipamento: LOJAS[3].equipamento } as unknown as EquipamentoDaVisita;
  it("o atendimento e o formulário dizem a loja só quando há mais de uma", () => {
    expect(linhaDaVisita(visita, null, true).linha).toMatch(/^Loja 4 · Split 12\.000/);
    expect(linhaDaVisita(visita).linha).toMatch(/^Split 12\.000/);
  });

  const foto = (id: string, equipamentoId: string | null) => ({ chave: `EXECUCAO:${id}`, id, origem: "EXECUCAO", src: "", baixar: "", legenda: "Antes do serviço", equipamentoId, atividade: null, item: null, momento: "ANTES", enviadoPor: null, enviadoEm: "2026-12-23T10:00:00Z" }) as FotoGaleria;
  const galeria = {
    equipamentos: [{ id: "a", titulo: "Sala 01", detalhe: "Marca QA", unidade: "Loja 1" }, { id: "b", titulo: "Sala 01", detalhe: "Marca QA", unidade: "Loja 2" }],
    fotos: [foto("1", "a"), foto("2", "b"), foto("3", null)], documentos: [],
  };
  it("cada foto dos anexos diz de que equipamento é, e a pesquisa acha por ele", () => {
    const c = cartoesDeAnexos(galeria, null);
    expect(c.map((x) => x.equipamento)).toEqual(["Sala 01 · Loja 1", "Sala 01 · Loja 2", null]);
    expect(filtrarAnexos(c, "loja 2 sala").map((x) => x.chave)).toEqual(["EXECUCAO:2"]);
    expect(filtrarAnexos(c, "")).toHaveLength(3);
  });
  it("a seção de fotos diz a loja", () => {
    expect(agruparGaleria(galeria).map((s) => s.detalhe)).toEqual(["Loja 1 · Marca QA", "Loja 2 · Marca QA", "Fotos que não são de um equipamento específico"]);
  });
});
