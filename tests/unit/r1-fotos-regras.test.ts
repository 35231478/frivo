import { describe, expect, it } from "vitest";
import { divisaoJusta, emLinhas, faixasDeFotos, legendaNaFaixa } from "@/lib/relatorio-os/fotos";
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

const foto = (n: string, momento: FotoRelatorio["momento"] = null, legenda = n): FotoRelatorio => ({ url: `data:image/jpeg;base64,${n}`, legenda, momento, ref: `fa:${n}` });

describe("faixas de fotos do relatório", () => {
  it("antes, depois e as demais, nessa ordem; só as que têm foto", () => {
    const f = faixasDeFotos([foto("d1", "DEPOIS"), foto("x1"), foto("a1", "ANTES"), foto("a2", "ANTES")]);
    expect(f.map((x) => [x.id, x.titulo, x.fotos.map((y) => y.ref)])).toEqual([
      ["antes", "Antes do serviço", ["fa:a1", "fa:a2"]],
      ["depois", "Depois do serviço", ["fa:d1"]],
      ["outras", "Outras fotos", ["fa:x1"]],
    ]);
  });

  it("sem antes nem depois, a faixa única se chama Fotos; sem foto, nenhuma faixa", () => {
    expect(faixasDeFotos([foto("x1"), foto("x2")]).map((x) => x.titulo)).toEqual(["Fotos"]);
    expect(faixasDeFotos([])).toEqual([]);
  });

  it("a legenda que só repete a faixa sai; a escrita por alguém fica", () => {
    expect(legendaNaFaixa(foto("a", "ANTES", "Antes do serviço"))).toBeNull();
    expect(legendaNaFaixa(foto("d", "DEPOIS", "Depois do serviço"))).toBeNull();
    expect(legendaNaFaixa(foto("a", "ANTES", "Filtro sujo"))).toBe("Filtro sujo");
    expect(legendaNaFaixa(foto("x", null, "Dreno"))).toBe("Dreno");
    expect(legendaNaFaixa(foto("x", null, "  "))).toBeNull();
  });

  it("linhas de n fotos", () => {
    expect(emLinhas([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
    expect(emLinhas([], 3)).toEqual([]);
  });
});

describe("divisão justa das fotos no teto", () => {
  // 11 equipamentos com 9 fotos cada (3 antes, 3 depois, 3 de item): o caso real da OS-4471
  const grupos = Array.from({ length: 11 }, (_, g) => [
    ...[0, 1, 2].map((i) => foto(`e${g}a${i}`, "ANTES")),
    ...[0, 1, 2].map((i) => foto(`e${g}i${i}`)),
    ...[0, 1, 2].map((i) => foto(`e${g}d${i}`, "DEPOIS")),
  ]);

  it("cabendo tudo, nada muda", () => {
    const r = divisaoJusta(grupos, 99);
    expect(r.foraDoPdf).toBe(0);
    expect(r.grupos).toBe(grupos);
  });

  it("teto baixo: todo equipamento leva antes e depois antes de qualquer outro ganhar a terceira", () => {
    const r = divisaoJusta(grupos, 22);
    expect(r.foraDoPdf).toBe(99 - 22);
    for (const g of r.grupos) {
      expect(g.map((f) => f.momento)).toEqual(["ANTES", "DEPOIS"]);
    }
  });

  it("o que sobra entra em rodízio, mantendo a ordem original dentro do equipamento", () => {
    const r = divisaoJusta(grupos, 33);
    expect(r.grupos.every((g) => g.length === 3)).toBe(true);
    expect(r.grupos[0].map((f) => f.ref)).toEqual(["fa:e0a0", "fa:e0a1", "fa:e0d0"]);
  });

  it("equipamento sem antes nem depois leva ao menos uma foto; teto zero não quebra", () => {
    const r = divisaoJusta([[foto("x1"), foto("x2")], [foto("a", "ANTES"), foto("d", "DEPOIS"), foto("y")]], 3);
    expect(r.grupos.map((g) => g.map((f) => f.ref))).toEqual([["fa:x1"], ["fa:a", "fa:d"]]);
    expect(r.foraDoPdf).toBe(2);
    expect(divisaoJusta(grupos, 0).foraDoPdf).toBe(99);
  });
});
