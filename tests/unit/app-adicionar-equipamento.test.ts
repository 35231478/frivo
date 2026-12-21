import { describe, expect, it } from "vitest";
import { contarNomeRepetido, descDoLocal, msgNomeRepetido, proximoNomeNumerado, sugerirNomeDiferente } from "@/lib/tecnico/adicionar-equipamento";

describe("app-06: próximo nome da sequência", () => {
  it("sobe o ÚLTIMO número, com os mesmos zeros à esquerda", () => {
    expect(proximoNomeNumerado("Contêiner 02 fundo")).toBe("Contêiner 03 fundo");
    expect(proximoNomeNumerado("Sala 01")).toBe("Sala 02");
    expect(proximoNomeNumerado("Sala 9")).toBe("Sala 10");
    expect(proximoNomeNumerado("Bloco 2 Sala 09")).toBe("Bloco 2 Sala 10");
    expect(proximoNomeNumerado("  Sala 99 ")).toBe("Sala 100");
  });
  it("sem número: null", () => {
    expect(proximoNomeNumerado("Recepção")).toBeNull();
    expect(proximoNomeNumerado("")).toBeNull();
  });
});

describe("app-06: nome repetido no mesmo local", () => {
  const local = [
    { ambiente: "Contêiner 02 fundo", setor: "Pátio" }, { ambiente: "Contêiner 02 Fundo", setor: "pátio" },
    { ambiente: "Contêiner 03 fundo", setor: "Pátio" }, { ambiente: "Recepção", setor: null }, { ambiente: "Contêiner 02 fundo", setor: "Térreo" },
  ];
  it("conta a mesma sala no mesmo setor (maiúscula, acento e espaço à parte); sala vazia nunca repete", () => {
    expect(contarNomeRepetido("conteiner 02 fundo", "Patio", local)).toBe(2);
    expect(contarNomeRepetido("Contêiner 02 fundo", "Térreo", local)).toBe(1);
    expect(contarNomeRepetido("Recepção", "", local)).toBe(1);
    expect(contarNomeRepetido("Recepção", "Pátio", local)).toBe(0);
    expect(contarNomeRepetido("", "Pátio", local)).toBe(0);
  });
  it("sugere o primeiro número livre; sem número, o nome com ' 2'", () => {
    expect(sugerirNomeDiferente("Contêiner 02 fundo", "Pátio", local)).toBe("Contêiner 04 fundo");
    expect(sugerirNomeDiferente("Contêiner 02 fundo", "Térreo", local)).toBe("Contêiner 03 fundo");
    expect(sugerirNomeDiferente("Recepção", "", local)).toBe("Recepção 2");
    expect(sugerirNomeDiferente("Recepção", "", [...local, { ambiente: "Recepção 2", setor: "" }])).toBe("Recepção 3");
  });
  it("textos", () => {
    expect(msgNomeRepetido(" Sala 1 ", 1)).toBe('Já existe um equipamento com a sala "Sala 1" neste local. Diferencie para não confundir no relatório.');
    expect(msgNomeRepetido("Sala 1", 3)).toMatch(/^Já existem 3 equipamentos/);
    expect([descDoLocal(0), descDoLocal(1), descDoLocal(4)]).toEqual(["Nenhum outro equipamento neste local.", "1 equipamento ainda fora desta atividade.", "4 equipamentos ainda fora desta atividade."]);
  });
});
