/**
 * NFS-e no Padrão Nacional: o emitente com `nfse.config.nfseNacional` no PlugNotas recebe os códigos do serviço no
 * formato nacional — `codigo` = código de tributação nacional (6 dígitos, LC 116 + desdobramento) e `codigoTributacao`
 * = código municipal de 3 dígitos, só quando há. Sem o Padrão Nacional, a nota sai como antes.
 */
import { describe, expect, it } from "vitest";
import { codigosPadraoNacional } from "@/lib/nfse/servico";
import { corpoNotaPlugNotas, type TomadorEmissao } from "@/lib/nfse/nota";
import { emiteNoPadraoNacional } from "@/lib/nfse/plugnotas";

describe("códigos no formato do Padrão Nacional", () => {
  it.each([
    ["14.01", null, { codigo: "140101" }],
    ["14.01", "", { codigo: "140101" }],
    ["14.06", undefined, { codigo: "140601" }],
    ["7.02", null, { codigo: "070201" }],
    ["1401", null, { codigo: "140101" }],
  ])("LC 116 %j sem código municipal → desdobramento 01, sem codigoTributacao", (lc, municipal, esperado) => {
    expect(codigosPadraoNacional(lc, municipal)).toEqual(esperado);
  });

  it("código municipal de 6 dígitos no cadastro vale como o código nacional inteiro (outro desdobramento)", () => {
    expect(codigosPadraoNacional("14.01", "140102")).toEqual({ codigo: "140102" });
    expect(codigosPadraoNacional("14.01", "14.01.02")).toEqual({ codigo: "140102" });
  });

  it("código municipal de 3 dígitos vai como codigoTributacao (cTribMun)", () => {
    expect(codigosPadraoNacional("14.01", "001")).toEqual({ codigo: "140101", codigoTributacao: "001" });
  });

  it("código municipal em outro formato (ex.: 4 dígitos) não vai: o PlugNotas recusaria", () => {
    expect(codigosPadraoNacional("14.01", "1401")).toEqual({ codigo: "140101" });
  });
});

describe("o emitente emite pelo Padrão Nacional?", () => {
  it("lê nfse.config.nfseNacional do GET /empresa", () => {
    expect(emiteNoPadraoNacional({ nfse: { config: { nfseNacional: true } } })).toBe(true);
    expect(emiteNoPadraoNacional({ nfse: { config: { nfseNacional: false } } })).toBe(false);
    expect(emiteNoPadraoNacional({ nfse: { config: {} } })).toBe(false);
    expect(emiteNoPadraoNacional({ nfse: { config: { nfseNacional: "true" } } })).toBe(false);
    expect(emiteNoPadraoNacional({})).toBe(false);
    expect(emiteNoPadraoNacional(null)).toBe(false);
  });
});

describe("corpo da nota", () => {
  const tomador: TomadorEmissao = {
    id: "c1", nome: "Cliente", cpfCnpj: "11.222.333/0001-81", endereco: "Rua A", numero: "1", bairro: "Centro",
    cidade: "Goiânia", estado: "GO", cep: "74000-000", codigoCidade: "5208707",
  };
  const base = { id: "n1", prestadorCnpj: "12345678000190", tomador, discriminacao: "Serviço", valorServicos: 1000, valorDesconto: 0 };
  const iss = { tipoTributacao: 6 as const, exigibilidade: 1 as const, aliquota: 5, retido: false };
  const incidencia = { codigoCidadeIncidencia: "5220454", descricaoCidadeIncidencia: "Senador Canedo" };

  it("sem o Padrão Nacional: igual a antes (LC 116 no codigo, municipal ou o próprio LC no codigoTributacao)", () => {
    const servico = { codigo: "14.01", codigoTributacao: "140101", cnae: "4322302", ...incidencia, iss };
    expect(corpoNotaPlugNotas({ ...base, servico }).servico[0]).toEqual({ ...servico, discriminacao: "Serviço", valor: { servico: 1000 } });
    expect(corpoNotaPlugNotas({ ...base, servico, padraoNacional: false }).servico[0].codigo).toBe("14.01");
  });

  it("no Padrão Nacional: codigo com 6 dígitos e sem codigoTributacao; o resto do serviço não muda", () => {
    const servico = { codigo: "14.01", codigoTributacao: "14.01", cnae: "4322302", ...incidencia, iss };
    const s = corpoNotaPlugNotas({ ...base, servico, padraoNacional: true }).servico[0];
    expect(s).toEqual({ codigo: "140101", cnae: "4322302", ...incidencia, iss, discriminacao: "Serviço", valor: { servico: 1000 } });
    expect("codigoTributacao" in s).toBe(false);
  });

  it("no Padrão Nacional, com código municipal no cadastro: 6 dígitos viram o codigo; 3 dígitos vão no codigoTributacao", () => {
    const seis = corpoNotaPlugNotas({ ...base, servico: { codigo: "14.01", codigoTributacao: "140102", iss }, padraoNacional: true }).servico[0];
    expect([seis.codigo, "codigoTributacao" in seis]).toEqual(["140102", false]);
    const tres = corpoNotaPlugNotas({ ...base, servico: { codigo: "14.01", codigoTributacao: "001", iss }, padraoNacional: true }).servico[0];
    expect([tres.codigo, tres.codigoTributacao]).toEqual(["140101", "001"]);
  });
});
