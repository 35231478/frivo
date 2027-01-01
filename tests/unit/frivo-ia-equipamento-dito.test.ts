import { describe, expect, it } from "vitest";
import { nomeDito } from "@/lib/ia/cadastro-conjunto-server";
import { capacidadeDita, marcaDita, tipoDito } from "@/lib/ia/equipamento-dito";

describe("Frivo IA: o equipamento como se fala", () => {
  it("o tipo, com o apelido e o erro de digitação; o que não diz qual fica sem tipo", () => {
    const casos: Record<string, string | null> = {
      split: "AR_CONDICIONADO_SPLIT", slpit: "AR_CONDICIONADO_SPLIT", "split hi wall": "AR_CONDICIONADO_SPLIT", "ar de parede": "AR_CONDICIONADO_SPLIT", "split piso teto": "PISO_TETO", "piso-teto": "PISO_TETO", "piso tetto": "PISO_TETO",
      "split cassete": "CASSETE", k7: "CASSETE", casete: "CASSETE", "ar de janla": "AR_CONDICIONADO_JANELA", "câm. fria": "CAMARA_FRIA", "câmara frigorífica": "CAMARA_FRIA", "câmara climatizada": "CAMARA_CLIMATIZADA",
      freezer: "CONGELADOR_COMERCIAL", "geladeira industrial": "REFRIGERADOR_COMERCIAL", "ar central": "AR_CONDICIONADO_CENTRAL", chiler: "CHILLER", "fan coil": "FANCOIL", VRF: "VRF", AR_CONDICIONADO_JANELA: "AR_CONDICIONADO_JANELA",
      "ar condicionado": null, arzinho: null, "aparelho de ar": null, "ar embutido": null, "ar de teto": null, constructor: null,
    };
    for (const [dito, tipo] of Object.entries(casos)) expect(tipoDito(dito), dito).toBe(tipo);
  });

  it("a marca: a grafia da empresa primeiro, depois a de fábrica; sigla curta não se adivinha", () => {
    expect([marcaDita("eljin", ["ELGIN"]), marcaDita("lg", []), marcaDita("midae", []), marcaDita("fujistu", []), marcaDita("lgs", []), marcaDita("Frigomar", [])]).toEqual(["ELGIN", "LG", "Midea", "Fujitsu", null, null]);
  });

  it("o nome ditado ganha as iniciais; o digitado com maiúscula fica como veio", () => {
    expect(["pizzaria forno a lenha", "bloco a", "mercearia da praça", "ACME gelo", "r2 e filhos"].map(nomeDito)).toEqual(["Pizzaria Forno a Lenha", "Bloco A", "Mercearia da Praça", "ACME gelo", "R2 e Filhos"]);
  });

  it("a capacidade: milhar falado, abreviado e TR", () => {
    const casos: [string, string][] = [["12 mil btus", "12.000 BTU/h"], ["12k", "12.000 BTU/h"], ["12.000", "12.000 BTU/h"], ["12", "12.000 BTU/h"], ["30000 btsu", "30.000 BTU/h"], ["5 TR", "5 TR"], ["7,5 toneladas", "7,5 TR"], ["24mil btu", "24.000 BTU/h"], ["médio", "médio"]];
    for (const [dita, certa] of casos) expect(capacidadeDita(dita, "AR_CONDICIONADO_SPLIT"), dita).toBe(certa);
    // Chiller de "60" não é 60.000 BTU/h
    expect(capacidadeDita("60", "CHILLER")).toBe("60 BTU/h");
    expect(capacidadeDita(undefined, "CHILLER")).toBeNull();
  });
});
