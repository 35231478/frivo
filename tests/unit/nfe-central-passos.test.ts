/**
 * NF-e de produto (PR7): as regras puras da aba NF-e conferida com a referência — os 3 passos da configuração e as
 * linhas da planilha (Ações › Exportar planilha).
 */
import { describe, expect, it } from "vitest";
import { passosConfigNfe, type DadosConfigNfe } from "@/lib/nfe/passos-config-nfe";
import { CABECALHO_PLANILHA_NFE, linhasPlanilhaNfe } from "@/lib/nfe/planilha-nfe";
import { rotuloSerieNf } from "@/lib/nfe/nota-nfe";

const AGORA = new Date("2026-12-22T12:00:00Z");
const PRONTA: DadosConfigNfe = {
  status: "ATIVO", cnpj: "12345678000190", regime: "SIMPLES_NACIONAL", uf: "sp", inscricaoEstadual: "110.042.490.114",
  serie: { serie: 1, proximoNumero: 251 }, certificadoValidoAte: new Date("2027-03-12T12:00:00Z"),
};
const ok = (d: Partial<DadosConfigNfe>) => passosConfigNfe({ ...PRONTA, ...d }, AGORA).map((p) => [p.id, p.ok, p.texto]);

describe("configuração em 3 passos", () => {
  it("pronta: o resumo de cada passo, com a UF em maiúsculas e a IE só com dígitos", () => {
    expect(ok({})).toEqual([
      ["empresa", true, "CNPJ 12.345.678/0001-90 · Simples Nacional · SP"],
      ["ie-numeracao", true, "IE 110042490114 · Série 001, próxima nota 251"],
      ["certificado", true, "A1 válido até 12/03/2027"],
    ]);
  });

  it("cada falta no seu passo, com o atalho da tela que resolve", () => {
    expect(ok({ regime: "LUCRO_PRESUMIDO" })[0]).toEqual(["empresa", false, "Nesta fase a NF-e sai só para o Simples Nacional."]);
    expect(ok({ regime: null })[0]).toEqual(["empresa", false, "Falta o regime tributário."]);
    expect(ok({ uf: "" })[0]).toEqual(["empresa", false, "Falta a UF do emitente."]);
    expect(ok({ regime: "MEI" })[0][1]).toBe(true);
    const semIe = passosConfigNfe({ ...PRONTA, inscricaoEstadual: "ISENTO" }, AGORA)[1];
    expect(semIe).toMatchObject({ ok: false, texto: "Falta a inscrição estadual.", link: "/configuracoes", rotuloLink: "Abrir Dados da empresa" });
    expect(passosConfigNfe({ ...PRONTA, serie: null }, AGORA)[1]).toMatchObject({ ok: false, link: "/configuracoes/nfe-produto" });
    expect(ok({ certificadoValidoAte: new Date("2026-12-01T12:00:00Z") })[2]).toEqual(["certificado", false, "O certificado venceu em 01/12/2026."]);
  });
});

describe("planilha da aba NF-e", () => {
  const nota = {
    serie: 1, numero: 250, autorizadaEm: "2026-12-10T15:00:00.000Z", criadoEm: "2026-12-10T14:00:00.000Z", destNome: "Escola Exemplo (fictícia)",
    destCpfCnpj: "11222333000181", tipo: "Saída" as const, naturezaNome: "Venda de mercadoria", statusLabel: "Emitida", valorTotal: 297.004,
    chave: "35261212345678000190550010000002501000002505", origem: { rotulo: "ORC-2410", link: "/orcamentos/o1" },
  };
  it("as colunas da lista e o valor como número (a planilha soma)", () => {
    const l = linhasPlanilhaNfe([nota]);
    expect(l[0]).toEqual([...CABECALHO_PLANILHA_NFE]);
    expect(l[1]).toEqual(["001", 250, "10/12/2026", "Escola Exemplo (fictícia)", "11.222.333/0001-81", "Saída", "Venda de mercadoria", "Emitida", 297, nota.chave, "ORC-2410"]);
  });
  it("cortada: a última linha avisa quantas ficaram de fora", () => {
    expect(linhasPlanilhaNfe([nota], 3).at(-1)).toEqual(["E mais 3 notas: escolha um período menor."]);
    expect(linhasPlanilhaNfe([], 1).at(-1)).toEqual(["E mais 1 nota: escolha um período menor."]);
  });
  it("Série - NF como na referência", () => {
    expect(rotuloSerieNf(1, 250)).toBe("001 - 250");
  });
});
