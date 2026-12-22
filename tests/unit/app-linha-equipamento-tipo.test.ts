import { describe, expect, it } from "vitest";
import { linhaDoEquipamento, textoCurto } from "@/lib/tecnico/equipamento-na-lista";

/**
 * Varredura do app (22/12): "Split Sala B01" na Sala B01, do tipo "Split Hi-Wall (parede)", aparecia como nome próprio
 * na linha ("Split Sala B01 · Split 12.000 · Midea"): o nome só repete a sala e o tipo curto ("Split"), que a linha
 * já diz. Sai; o nome que diz algo a mais continua.
 */
const info = (o: Record<string, unknown>) => ({
  id: "e1", titulo: "Split Sala B01", descricao: "Split Hi-Wall (parede) — 12.000 BTU/h", tipo: { id: "t1", nome: "Split Hi-Wall (parede)" },
  capacidade: "12.000 BTU/h", tag: null, local: null, marca: "MIDEA", setor: "Bloco B", ambiente: "Sala B01", ...o,
});

describe("a linha do equipamento não repete a sala e o tipo curto no nome", () => {
  it("'Split Sala B01' na Sala B01, tipo Split Hi-Wall (parede): sem nome; a linha é tipo · marca · QR", () => {
    const l = linhaDoEquipamento(info({}) as never);
    expect(l.nome).toBeNull();
    expect(textoCurto(l, "QR-2147")).toBe("Split 12.000 · Midea · QR-2147");
  });
  it("o nome que diz algo a mais continua", () => {
    expect(linhaDoEquipamento(info({ titulo: "Split da diretoria" }) as never).nome).toBe("Split da diretoria");
    expect(linhaDoEquipamento(info({ titulo: "Evaporadora 2" }) as never).nome).toBe("Evaporadora 2");
    expect(linhaDoEquipamento(info({ titulo: "Split Sala B01 (2)" }) as never).nome).toBe("Split Sala B01 (2)");
  });
});
