/**
 * Impostos por cidade de prestação NO SERVIÇO (Frente F, item 7) — a ordem da regra, sem banco:
 * regra do serviço na cidade de incidência → cidade em ISS por município → cadastro do serviço. Alíquota vazia cai na de
 * baixo; o código municipal da cidade vai para a nota; "ISS devido no local" na regra do serviço vale só para ele e só lá;
 * as federais continuam as da cidade do local.
 */
import { describe, expect, it } from "vitest";
import {
  chaveMunicipio, incidenciaDoIss, resumoRegraServico, servicoNaIncidencia, validarRegraServico,
  type MunicipiosDaLinha, type RegraIssMunicipio, type RegraServicoBruta,
} from "@/lib/fiscal/iss-municipio";

const local = (cidade: string, uf = "GO") => ({ cidade, uf, chave: chaveMunicipio(cidade, uf)! });
const PRESTADOR = { ...local("Senador Canedo"), codigoIbge: "5220454" };
const GOIANIA = local("Goiânia");
const cidade = (c: { cidade: string; uf: string; chave: string }, r: Partial<RegraIssMunicipio> = {}): RegraIssMunicipio => ({
  ...c, aliquotaISS: null, issRetido: false, issDevidoNoLocal: false, retIr: false, retPis: false, retCofins: false, retCsll: false, retInss: false, ...r,
});
const doServico = (c: { cidade: string; uf: string; chave: string }, r: Partial<RegraServicoBruta> = {}): RegraServicoBruta => ({
  ...c, aliquotaISS: null, issRetido: false, issDevidoNoLocal: false, codigoMunicipal: null, ...r,
});
const linha = (m: Partial<MunicipiosDaLinha> = {}): MunicipiosDaLinha => ({ local: GOIANIA, prestador: PRESTADOR, regraLocal: null, regraPrestador: null, codigoIbgeLocal: "5208707", ...m });
const SERVICO = { aliquotaISS: 5, issRetido: false, issDevidoNoLocal: false, codigoMunicipal: "1401", retIr: true };

describe("ordem da regra de ISS", () => {
  it("sem regra do serviço: como antes (a cidade de incidência, senão o cadastro)", () => {
    expect(servicoNaIncidencia(SERVICO, linha())).toMatchObject({ aliquotaISS: 5, issRetido: false, codigoMunicipal: "1401" });
    const comCidade = servicoNaIncidencia(SERVICO, linha({ regraPrestador: cidade(PRESTADOR, { aliquotaISS: 3, issRetido: true }) }));
    expect(comCidade).toMatchObject({ aliquotaISS: 3, issRetido: true, municipioIss: "Senador Canedo/GO" });
  });

  it("a regra do serviço no município de incidência vale por cima da cidade (alíquota, retido e código)", () => {
    const s = { ...SERVICO, municipios: [doServico(PRESTADOR, { aliquotaISS: "2.00", issRetido: true, codigoMunicipal: " 14.01.01 " })] };
    const r = servicoNaIncidencia(s, linha({ regraPrestador: cidade(PRESTADOR, { aliquotaISS: 3, issRetido: false }) }));
    expect(r).toMatchObject({ aliquotaISS: 2, issRetido: true, codigoMunicipal: "14.01.01", municipioIss: "Senador Canedo/GO" });
  });

  it("alíquota vazia na regra do serviço cai na cidade; sem a cidade, no cadastro; código vazio = o do serviço", () => {
    const s = { ...SERVICO, municipios: [doServico(PRESTADOR, { issRetido: true })] };
    expect(servicoNaIncidencia(s, linha({ regraPrestador: cidade(PRESTADOR, { aliquotaISS: 3 }) }))).toMatchObject({ aliquotaISS: 3, issRetido: true, codigoMunicipal: "1401" });
    expect(servicoNaIncidencia(s, linha())).toMatchObject({ aliquotaISS: 5, issRetido: true });
  });

  it("regra do serviço numa cidade que não é a de incidência não vale (o ISS é devido no prestador)", () => {
    const s = { ...SERVICO, municipios: [doServico(GOIANIA, { aliquotaISS: 2, issRetido: true, codigoMunicipal: "999" })] };
    expect(servicoNaIncidencia(s, linha())).toMatchObject({ aliquotaISS: 5, issRetido: false, codigoMunicipal: "1401" });
  });

  it("'ISS devido no local' na regra do serviço leva a incidência para o local, com a regra dele lá", () => {
    const s = { ...SERVICO, municipios: [doServico(GOIANIA, { aliquotaISS: 2.5, issDevidoNoLocal: true, codigoMunicipal: "07.02" })] };
    const inc = incidenciaDoIss(s, linha());
    expect(inc).toMatchObject({ tipo: "LOCAL", cidade: "Goiânia", motivo: "servico", codigoIbge: "5208707" });
    expect(servicoNaIncidencia(s, linha())).toMatchObject({ aliquotaISS: 2.5, codigoMunicipal: "07.02", municipioIss: "Goiânia/GO" });
    // outro serviço, sem a regra: continua no prestador
    expect(incidenciaDoIss(SERVICO, linha())).toMatchObject({ tipo: "PRESTADOR" });
  });

  it("as retenções federais continuam as da cidade do local", () => {
    const s = { ...SERVICO, municipios: [doServico(PRESTADOR, { aliquotaISS: 2 })] };
    const r = servicoNaIncidencia(s, linha({ regraLocal: cidade(GOIANIA, { retIr: false, retCsll: true }) }));
    expect(r).toMatchObject({ retIr: false, retCsll: true, aliquotaISS: 2 });
  });

  it("INSS por cidade no serviço: vale na cidade do local, por cima da cidade e do cadastro; vazio não muda nada", () => {
    const na = (retInss: boolean | null, onde = GOIANIA) => servicoNaIncidencia({ ...SERVICO, retInss: false, municipios: [doServico(onde, { retInss })] }, linha({ regraLocal: cidade(GOIANIA, { retInss: true }) }));
    expect([na(false).retInss, na(true).retInss, na(null).retInss, na(false, PRESTADOR).retInss]).toEqual([false, true, true, true]);
  });
});

describe("validação e resumo", () => {
  it("valida como a cidade e o código municipal; não leva as federais", () => {
    expect(validarRegraServico({ cidade: "Goiânia", uf: "XX" })).toEqual({ ok: false, erro: "Informe a UF (sigla do estado)." });
    expect(validarRegraServico({ cidade: "Goiânia", uf: "GO", codigoMunicipal: "14 01" })).toMatchObject({ ok: false });
    expect(validarRegraServico({ cidade: "Goiânia", uf: "GO", codigoMunicipal: "x".repeat(21) })).toMatchObject({ ok: false });
    const ok = validarRegraServico({ cidade: " Goiânia ", uf: "go", aliquotaISS: "2,5", issRetido: true, codigoMunicipal: " 14.01/A ", retIr: true });
    expect(ok).toEqual({ ok: true, dados: {
      cidade: "Goiânia", uf: "GO", chave: "GO|goiania", codigoIbge: null, aliquotaISS: 2.5, issRetido: true, issDevidoNoLocal: false, codigoMunicipal: "14.01/A", retInss: null, observacao: null,
    } });
  });

  it("resumo de uma linha", () => {
    const base = { uf: "GO", cidade: "Goiânia", chave: "GO|goiania", codigoMunicipal: null, issDevidoNoLocal: false };
    expect(resumoRegraServico({ ...base, aliquotaISS: 2.5, issRetido: true, codigoMunicipal: "14.01", issDevidoNoLocal: true })).toBe("ISS 2,5% retido · código 14.01 · ISS devido no local");
    expect(resumoRegraServico({ ...base, aliquotaISS: null, issRetido: false })).toBe("ISS da cidade ou do serviço");
    expect(resumoRegraServico({ ...base, aliquotaISS: 2, issRetido: false, retInss: true })).toBe("ISS 2% · retém INSS");
  });
});
