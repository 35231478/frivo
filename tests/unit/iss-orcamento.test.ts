/**
 * 17/12, item 4: a alíquota de ISS do orçamento pela regra de incidência (lib/orcamentos/iss-orcamento.ts).
 * O caso da Termofrio: prestador em Senador Canedo/GO (5%), serviço feito em Goiânia → ISS devido em Senador Canedo.
 */
import { describe, expect, it } from "vitest";
import { issDoOrcamento, type RegraIssOrcamento } from "@/lib/orcamentos/iss-orcamento";
import type { RegraIssMunicipio } from "@/lib/fiscal/iss-municipio";

const cidade = (nome: string, aliquotaISS: number | null, r: Partial<RegraIssMunicipio> = {}): RegraIssMunicipio => ({
  uf: "GO", cidade: nome, aliquotaISS, issRetido: false, issDevidoNoLocal: false,
  retIr: false, retPis: false, retCofins: false, retCsll: false, retInss: false, ...r,
});
const SENADOR_CANEDO = { cidade: "Senador Canedo", uf: "GO", chave: "GO|senador canedo" };
const regra = (cidades: RegraIssMunicipio[], r: Partial<RegraIssOrcamento> = {}): RegraIssOrcamento => ({
  aliquotaEmpresa: 2, prestador: SENADOR_CANEDO, cidades, ...r,
});
const GOIANIA = { cidade: "Goiânia", estado: "GO" };

describe("ISS do orçamento pela regra da cidade", () => {
  it("Termofrio: local em Goiânia (que tem 2,5% na tabela) → 5% de Senador Canedo, o município do prestador", () => {
    const r = issDoOrcamento(regra([cidade("Senador Canedo", 5), cidade("Goiânia", 2.5)]), [GOIANIA]);
    expect(r).toEqual({
      aliquota: 5,
      incidencia: { tipo: "PRESTADOR", cidade: "Senador Canedo", uf: "GO", motivo: null },
      frase: "ISS devido em Senador Canedo/GO (município do prestador)",
    });
  });

  it("Goiânia marcada 'ISS devido no local' → a alíquota de Goiânia", () => {
    const r = issDoOrcamento(regra([cidade("Senador Canedo", 5), cidade("goiania", 2.5, { issDevidoNoLocal: true })]), [GOIANIA]);
    expect(r.aliquota).toBe(2.5);
    expect(r.incidencia).toMatchObject({ tipo: "LOCAL", cidade: "Goiânia", motivo: "cidade" });
    expect(r.frase).toBe("ISS devido em Goiânia/GO (local da prestação: exceção marcada na cidade)");
  });

  it("o local é a unidade do 'Para:'; sem cidade nela, a cidade do cliente", () => {
    const cidades = [cidade("Senador Canedo", 5), cidade("Anápolis", 3, { issDevidoNoLocal: true })];
    expect(issDoOrcamento(regra(cidades), [{ cidade: "Anápolis", estado: "GO" }, GOIANIA]).aliquota).toBe(3);
    expect(issDoOrcamento(regra(cidades), [{ cidade: null, estado: null }, { cidade: "Anápolis", estado: "GO" }]).aliquota).toBe(3);
    expect(issDoOrcamento(regra(cidades), [null, GOIANIA]).aliquota).toBe(5);
  });

  it("serviço feito na própria cidade do prestador: a regra dela, mesmo marcada no local", () => {
    const r = issDoOrcamento(regra([cidade("Senador Canedo", 5, { issDevidoNoLocal: true })]), [{ cidade: "Senador Canedo", estado: "GO" }]);
    expect(r).toMatchObject({ aliquota: 5, incidencia: { tipo: "PRESTADOR" } });
  });

  it("cidade sem alíquota (ou fora da tabela): a alíquota da empresa", () => {
    expect(issDoOrcamento(regra([cidade("Senador Canedo", null)]), [GOIANIA]).aliquota).toBe(2);
    expect(issDoOrcamento(regra([cidade("Goiânia", 2.5)]), [GOIANIA]).aliquota).toBe(2); // Senador Canedo não está
  });

  it("sem tabela de cidades ou sem município do prestador: a alíquota da empresa, como antes", () => {
    expect(issDoOrcamento(regra([], { prestador: null }), [GOIANIA])).toEqual({ aliquota: 2, incidencia: null, frase: null });
    expect(issDoOrcamento(regra([cidade("Goiânia", 2.5)], { prestador: null }), [GOIANIA]))
      .toEqual({ aliquota: 2, incidencia: null, frase: null });
    // A exceção "devido no local" não depende do prestador (igual à nota)
    expect(issDoOrcamento(regra([cidade("Goiânia", 2.5, { issDevidoNoLocal: true })], { prestador: null }), [GOIANIA]).aliquota).toBe(2.5);
  });
});
