/**
 * Leva de campo 05/12, T2 (fotos, checklist e abas por tipo de OS): as regras puras de cada item.
 */
import { describe, expect, it } from "vitest";
import { depoisDaFoto, textoFotos } from "@/components/tecnico/camera-sequencia";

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
