/**
 * Leva de campo 05/12, T2 (fotos, checklist e abas por tipo de OS): as regras puras de cada item.
 */
import { describe, expect, it } from "vitest";
import { depoisDaFoto, textoFotos } from "@/components/tecnico/camera-sequencia";
import { etiquetaDaResposta } from "@/lib/tecnico/etapas-equipamento";

describe("T2 (9): o estado do item numa etiqueta discreta", () => {
  it("OK, Atenção e Não se aplica no tom do estado; sem resposta, nada", () => {
    expect(etiquetaDaResposta("OK")).toEqual({ rotulo: "OK", tom: "concluida" });
    expect(etiquetaDaResposta("ATENCAO")).toEqual({ rotulo: "Atenção", tom: "andamento" });
    expect(etiquetaDaResposta("NAO_SE_APLICA")).toEqual({ rotulo: "Não se aplica", tom: "a-fazer" });
    expect(etiquetaDaResposta(null)).toBeNull();
    expect(etiquetaDaResposta(undefined)).toBeNull();
  });
});

describe("T2 (5): câmera em sequência", () => {
  it("no passo de várias fotos a câmera fica; na foto pedida segue sozinha; a última pedida fecha", () => {
    const passos = [{ varias: false }, { varias: false }, { varias: true }];
    expect(depoisDaFoto(passos, 0)).toBe("segue");
    expect(depoisDaFoto(passos, 1)).toBe("segue");
    expect(depoisDaFoto(passos, 2)).toBe("fica");
    expect(depoisDaFoto([{ varias: true }], 0)).toBe("fica");
    expect(depoisDaFoto([{}], 0)).toBe("fecha");
    expect(depoisDaFoto([{}, { varias: false }], 1)).toBe("fecha");
  });
  it("a contagem do passo em texto", () => {
    expect(textoFotos(1)).toBe("1 foto");
    expect(textoFotos(4)).toBe("4 fotos");
  });
});
