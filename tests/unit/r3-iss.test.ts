/**
 * Teste de campo 05/12, R3 (4): ISS pela cidade do local atendido. Partes puras: a ordem dos degraus com o local dos
 * equipamentos e as cidades de prestação de cada nota (o que a tela "Emitir NFS-e" mostra).
 */
import { describe, expect, it } from "vitest";
import { localDePrestacao, localUnico } from "@/lib/fiscal/iss-municipio";
import { locaisDoGrupo } from "@/lib/nfse/nota";

const canedo = { cidade: "Senador Canedo", estado: "GO" };
const aparecida = { cidade: "Aparecida de Goiânia", estado: "GO" };
const goiania = { cidade: "Goiânia", estado: "GO" };

describe("local de prestação com os equipamentos da OS", () => {
  it("equipamentos todos numa cidade: vale antes do cliente", () => {
    expect(localDePrestacao([null, localUnico([canedo, canedo]), null, null, goiania])?.cidade).toBe("Senador Canedo");
  });
  it("equipamentos em duas cidades: não decide (cai no cliente)", () => {
    expect(localDePrestacao([null, localUnico([canedo, aparecida]), null, null, goiania])?.cidade).toBe("Goiânia");
  });
  it("o local escolhido na OS vem antes dos equipamentos", () => {
    expect(localDePrestacao([goiania, localUnico([canedo]), null, null, goiania])?.cidade).toBe("Goiânia");
  });
});

describe("cidades de prestação de cada nota", () => {
  it("sem repetir, na ordem dos itens; item sem local não entra", () => {
    const g = { itens: [{ item: { local: "Senador Canedo/GO" } }, { item: { local: null } }, { item: { local: "Senador Canedo/GO" } }, { item: { local: "Goiânia/GO" } }] };
    expect(locaisDoGrupo(g)).toEqual(["Senador Canedo/GO", "Goiânia/GO"]);
    expect(locaisDoGrupo({ itens: [] })).toEqual([]);
  });
});
