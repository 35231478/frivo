/**
 * 17/12, item 2 (correção do Edione): o município de incidência do ISS. Padrão: o do prestador (LC 116, art. 3º);
 * exceção marcada na cidade (ISS por município) ou no serviço: o local da prestação. A regra de ISS que vale é a da
 * cidade de incidência; as retenções federais seguem a cidade do local, como antes. A nota leva a incidência explícita
 * e o local da prestação como informação.
 */
import { describe, expect, it } from "vitest";
import {
  fraseIncidencia, incidenciaDoIss, resumoRegra, servicoNaIncidencia, validarRegraIss,
  type MunicipiosDaLinha, type RegraIssMunicipio,
} from "@/lib/fiscal/iss-municipio";
import { servicoPlugNotas } from "@/lib/nfse/servico";
import { agruparNotas, type ItemEmissao } from "@/lib/nfse/nota";

const canedo = { cidade: "Senador Canedo", uf: "GO", chave: "GO|senador canedo", codigoIbge: "5220454" };
const goiania = { cidade: "Goiânia", uf: "GO", chave: "GO|goiania" };
const regra = (r: Partial<RegraIssMunicipio> & Pick<RegraIssMunicipio, "cidade" | "uf">): RegraIssMunicipio => ({
  aliquotaISS: null, issRetido: false, issDevidoNoLocal: false, retIr: false, retPis: false, retCofins: false, retCsll: false, retInss: false, ...r,
});
const regraGoiania = regra({ cidade: "Goiânia", uf: "GO", codigoIbge: "5208707", aliquotaISS: 2.5, issRetido: true, retIr: true });
const regraCanedo = regra({ cidade: "Senador Canedo", uf: "GO", codigoIbge: "5220454", aliquotaISS: 5 });
const m = (o: Partial<MunicipiosDaLinha> = {}): MunicipiosDaLinha => ({ local: goiania, prestador: canedo, regraLocal: null, regraPrestador: null, codigoIbgeLocal: "5208707", ...o });
const manutencao = { nome: "Manutenção", codigoLc116: "14.01", aliquotaISS: 5, issRetido: false, issDevidoNoLocal: false, retIr: false };

describe("onde o ISS é devido", () => {
  it("Termofrio: OS feita em Goiânia, ISS devido em Senador Canedo (município do prestador)", () => {
    expect(incidenciaDoIss(manutencao, m())).toEqual({ tipo: "PRESTADOR", cidade: "Senador Canedo", uf: "GO", chave: canedo.chave, codigoIbge: "5220454" });
  });

  it("Goiânia na tabela, sem a exceção: continua Senador Canedo, e a alíquota/ISS retido de Goiânia não valem", () => {
    const s = servicoNaIncidencia(manutencao, m({ regraLocal: regraGoiania }));
    expect(s.incidencia?.cidade).toBe("Senador Canedo");
    expect(s.aliquotaISS).toBe(5);
    expect(s.issRetido).toBe(false);
    expect(s.municipioIss).toBeUndefined();
    // as retenções federais marcadas na cidade do local continuam valendo (como antes)
    expect(s.retIr).toBe(true);
    expect(s.localPrestacao).toBe("Goiânia/GO");
  });

  it("a regra do município do prestador (se cadastrada) é a que vale para o ISS", () => {
    const s = servicoNaIncidencia({ ...manutencao, aliquotaISS: 3 }, m({ regraLocal: regraGoiania, regraPrestador: regraCanedo }));
    expect([s.aliquotaISS, s.issRetido, s.municipioIss]).toEqual([5, false, "Senador Canedo/GO"]);
  });

  it("exceção marcada na cidade: ISS devido no local, com a regra dela", () => {
    const s = servicoNaIncidencia(manutencao, m({ regraLocal: { ...regraGoiania, issDevidoNoLocal: true } }));
    expect(s.incidencia).toMatchObject({ tipo: "LOCAL", cidade: "Goiânia", codigoIbge: "5208707", motivo: "cidade" });
    expect([s.aliquotaISS, s.issRetido, s.municipioIss]).toEqual([2.5, true, "Goiânia/GO"]);
  });

  it("exceção marcada no serviço (ex.: 7.02 obra): ISS devido no local, mesmo sem a cidade na tabela", () => {
    const s = servicoNaIncidencia({ ...manutencao, codigoLc116: "07.02", issDevidoNoLocal: true }, m());
    expect(s.incidencia).toMatchObject({ tipo: "LOCAL", cidade: "Goiânia", codigoIbge: "5208707", motivo: "servico" });
    expect(s.aliquotaISS).toBe(5);
  });

  it("local na mesma cidade do prestador: é o prestador; sem prestador conhecido, não há incidência (vale o serviço)", () => {
    expect(incidenciaDoIss({ issDevidoNoLocal: true }, m({ local: canedo }))?.tipo).toBe("PRESTADOR");
    expect(incidenciaDoIss(manutencao, m({ prestador: null }))).toBeNull();
    expect(incidenciaDoIss({ issDevidoNoLocal: true }, m({ local: null }))?.tipo).toBe("PRESTADOR");
  });

  it("frase da tela", () => {
    expect(fraseIncidencia({ tipo: "PRESTADOR", cidade: "Senador Canedo", uf: "GO" })).toBe("ISS devido em Senador Canedo/GO (município do prestador)");
    expect(fraseIncidencia({ tipo: "LOCAL", cidade: "Goiânia", uf: "GO", motivo: "servico" })).toBe("ISS devido em Goiânia/GO (local da prestação: exceção marcada no serviço)");
  });

  it("a tabela grava e mostra a exceção", () => {
    const v = validarRegraIss({ cidade: "Goiânia", uf: "GO", issDevidoNoLocal: true });
    expect(v.ok && v.dados.issDevidoNoLocal).toBe(true);
    const sem = validarRegraIss({ cidade: "Goiânia", uf: "GO" });
    expect(sem.ok && sem.dados.issDevidoNoLocal).toBe(false);
    expect(resumoRegra({ ...regraGoiania, issDevidoNoLocal: true })).toBe("ISS 2,5% retido · retém IR · ISS devido no local");
  });
});

describe("a nota", () => {
  it("leva codigoCidadeIncidencia e descricaoCidadeIncidencia; sem incidência, nada (como antes)", () => {
    const s = servicoNaIncidencia(manutencao, m());
    expect(servicoPlugNotas(s, { valor: 100 })).toMatchObject({ codigoCidadeIncidencia: "5220454", descricaoCidadeIncidencia: "Senador Canedo", iss: { aliquota: 5, retido: false } });
    const semIncidencia = servicoPlugNotas(manutencao, { valor: 100 });
    expect("codigoCidadeIncidencia" in semIncidencia).toBe(false);
  });

  const item = (id: string, local: string, servico: ItemEmissao["servico"]): ItemEmissao =>
    ({ id, tipo: "SERVICO", descricao: `Preventiva ${id}`, quantidade: 1, valorTotal: 100, servico, local });
  const ctx = { medicaoNumero: "MED-1" };

  it("no prestador: locais diferentes saem na MESMA nota, com o local na discriminação; chave igual à de antes", () => {
    const s = (local: typeof goiania) => ({ id: "s1", ...servicoNaIncidencia(manutencao, m({ local, codigoIbgeLocal: null })) });
    const aparecida = { cidade: "Aparecida de Goiânia", uf: "GO", chave: "GO|aparecida de goiania" };
    const g = agruparNotas([item("a", "Goiânia/GO", s(goiania)), item("b", "Aparecida de Goiânia/GO", s(aparecida))], 0, { aliquotaPadrao: 5, cnaeEmpresa: null }, ctx);
    expect(g).toHaveLength(1);
    expect(g[0].incidencia?.cidade).toBe("Senador Canedo");
    expect(g[0].discriminacao).toContain("Local da prestação: Goiânia/GO, Aparecida de Goiânia/GO");
    const semIncidencia = agruparNotas([item("a", "Goiânia/GO", { id: "s1", ...manutencao })], 0, { aliquotaPadrao: 5, cnaeEmpresa: null }, ctx);
    expect(g[0].chave).toBe(semIncidencia[0].chave);
  });

  it("no local (exceção): uma nota por cidade de incidência", () => {
    const obra = { ...manutencao, codigoLc116: "07.02", issDevidoNoLocal: true };
    const aparecida = { cidade: "Aparecida de Goiânia", uf: "GO", chave: "GO|aparecida de goiania" };
    const s = (local: typeof goiania, ibge: string) => ({ id: "s2", ...servicoNaIncidencia(obra, m({ local, codigoIbgeLocal: ibge })) });
    const g = agruparNotas([item("a", "Goiânia/GO", s(goiania, "5208707")), item("b", "Aparecida de Goiânia/GO", s(aparecida, "5201405"))], 0, { aliquotaPadrao: 5, cnaeEmpresa: null }, ctx);
    expect(g.map((x) => [x.incidencia?.cidade, x.servico.codigoCidadeIncidencia])).toEqual([["Goiânia", "5208707"], ["Aparecida de Goiânia", "5201405"]]);
  });
});
