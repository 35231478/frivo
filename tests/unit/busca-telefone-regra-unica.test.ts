/** Telefone na pesquisa: uma regra só para a lista de clientes, a pesquisa do topo e as listas de OS e de atividades. */
import { describe, expect, it } from "vitest";
import { combinaTelefone, telefoneBuscado } from "@/lib/clientes/busca-telefone";

const acha = (digitado: string, gravado: string) => { const b = telefoneBuscado(digitado); return !!b && combinaTelefone(gravado, b); };

describe("telefone na pesquisa: regra única", () => {
  it("com o DDD digitado, o cadastro sem DDD continua valendo e o de outro DDD não entra", () => {
    for (const q of ["(62) 90000-1234", "62900001234", "+55 62 90000-1234", "6200001234"]) {
      expect(acha(q, "90000-1234"), q).toBe(true);
      expect(acha(q, "0000-1234"), q).toBe(true);
      expect(acha(q, "(62) 90000-1234"), q).toBe(true);
      expect(acha(q, "(11) 0000-1234"), q).toBe(false);
    }
  });
});
