import { describe, expect, it } from "vitest";
import { rotuloIniciarPasso, rotuloPassoIniciado } from "@/lib/tecnico/camera-antes-depois";

/**
 * Varredura do app (22/12): o passo entre as fotos de antes e de depois dizia "Iniciar limpeza" em toda OS com tipo,
 * também na corretiva e na instalação (não há limpeza). "Limpeza" só nos tipos de limpeza (higienização, preventiva,
 * PMOC, pelo nome ou pelo modelo do relatório); nos demais, "Iniciar atendimento".
 */
describe("o passo diz limpeza só quando o serviço é de limpeza", () => {
  it.each([
    [{ nome: "Higienização" }],
    [{ nome: "Limpeza de dutos" }],
    [{ nome: "Manutenção preventiva" }],
    [{ nome: "PMOC mensal" }],
    [{ nome: "Serviço do contrato", modeloRelatorio: "HIGIENIZACAO" }],
  ])("%o: Iniciar limpeza / Limpeza iniciada", (tipo) => {
    expect(rotuloIniciarPasso(tipo)).toBe("Iniciar limpeza");
    expect(rotuloPassoIniciado(tipo)).toBe("Limpeza iniciada");
  });
  it.each([
    [{ nome: "Manutenção corretiva" }],
    [{ nome: "Instalação" }],
    [{ nome: "Cadastro de equipamentos" }],
    [{ nome: "Corretiva", modeloRelatorio: "CORRETIVA" }],
  ])("%o: Iniciar atendimento / Atendimento iniciado", (tipo) => {
    expect(rotuloIniciarPasso(tipo)).toBe("Iniciar atendimento");
    expect(rotuloPassoIniciado(tipo)).toBe("Atendimento iniciado");
  });
});
