/**
 * ISS por município (anotações 01/12, B) — as regras puras:
 *  - a chave da cidade não liga para acento/maiúscula; UF e cidade válidas;
 *  - o local de prestação é o primeiro endereço válido na ordem (OS → orçamento → contrato → cliente);
 *    o contrato só conta como um local quando todos os locais dele ficam na mesma cidade;
 *  - sem regra, o serviço fica como está (o padrão); com regra, ISS e retenções da cidade, alíquota federal do serviço;
 *  - a NFS-e separa os itens de cidades com regra própria e mantém a chave de sempre sem regra;
 *  - a retenção herdada segue a regra da cidade (a mesma conta do faturamento).
 */
import { describe, expect, it } from "vitest";
import {
  chaveMunicipio, localDePrestacao, localUnico, regraDoLocal, resumoRegra, servicoNoMunicipio, validarRegraIss, type RegraIssMunicipio,
} from "@/lib/fiscal/iss-municipio";
import { agruparNotas, type ItemEmissao } from "@/lib/nfse/nota";
import { retencoesDosServicos } from "@/lib/financeiro/retencoes";

const regra = (o: Partial<RegraIssMunicipio> = {}): RegraIssMunicipio => ({
  uf: "SP", cidade: "Campinas", aliquotaISS: 2, issRetido: true, retIr: false, retPis: false, retCofins: false, retCsll: false, retInss: false, ...o,
});
const servico = { id: "s1", nome: "Manutenção", codigoLc116: "14.01", aliquotaISS: 5, issRetido: false, retIr: true, aliquotaIR: 1.5, retCsll: false, aliquotaCSLL: 1 };

describe("cidade e local de prestação", () => {
  it("a chave ignora acento, maiúscula e espaço; UF e cidade inválidas = null", () => {
    expect(chaveMunicipio("São José dos Campos", "sp")).toBe("SP|sao jose dos campos");
    expect(chaveMunicipio("  SAO JOSE  DOS CAMPOS ", "SP")).toBe("SP|sao jose dos campos");
    expect(chaveMunicipio("", "SP")).toBeNull();
    expect(chaveMunicipio("Campinas", "São Paulo")).toBeNull();
    expect(chaveMunicipio("Campinas", null)).toBeNull();
  });

  it("o primeiro endereço válido na ordem; sem nenhum = null", () => {
    expect(localDePrestacao([null, { cidade: "Campinas", estado: "SP" }, { cidade: "Santos", estado: "SP" }]))
      .toEqual({ cidade: "Campinas", uf: "SP", chave: "SP|campinas" });
    expect(localDePrestacao([{ cidade: "Sem UF", estado: null }, { cidade: "Santos", estado: "sp" }])?.chave).toBe("SP|santos");
    expect(localDePrestacao([undefined, { cidade: null, estado: "SP" }])).toBeNull();
  });

  it("o contrato é um local só quando todos os locais ficam na mesma cidade", () => {
    expect(localUnico([{ cidade: "Campinas", estado: "SP" }, { cidade: "CAMPINAS", estado: "SP" }, { cidade: null, estado: null }])?.cidade).toBe("Campinas");
    expect(localUnico([{ cidade: "Campinas", estado: "SP" }, { cidade: "Santos", estado: "SP" }])).toBeNull();
    expect(localUnico([])).toBeNull();
  });

  it("a regra do local: na tabela = a regra; fora da tabela ou sem local = null", () => {
    const tabela = new Map([["SP|campinas", regra()]]);
    expect(regraDoLocal(tabela, localDePrestacao([{ cidade: "campinas", estado: "SP" }]))?.cidade).toBe("Campinas");
    expect(regraDoLocal(tabela, localDePrestacao([{ cidade: "Santos", estado: "SP" }]))).toBeNull();
    expect(regraDoLocal(tabela, null)).toBeNull();
  });
});

describe("o serviço no município", () => {
  it("sem regra: o próprio serviço (o padrão, como sempre)", () => {
    expect(servicoNoMunicipio(servico, null)).toBe(servico);
  });

  it("com regra: ISS e retenções da cidade; a alíquota federal continua a do serviço; o resto não muda", () => {
    const s = servicoNoMunicipio(servico, regra({ retCsll: true }));
    expect(s).toMatchObject({ aliquotaISS: 2, issRetido: true, retIr: false, retCsll: true, aliquotaIR: 1.5, aliquotaCSLL: 1, codigoLc116: "14.01", municipioIss: "Campinas/SP" });
    // ISS vazio na cidade = o do serviço
    expect(servicoNoMunicipio(servico, regra({ aliquotaISS: null })).aliquotaISS).toBe(5);
    // serviço sem alíquota e cidade sem alíquota: vazio (a emissão usa a da empresa, como já era)
    expect(servicoNoMunicipio({ ...servico, aliquotaISS: null }, regra({ aliquotaISS: null })).aliquotaISS).toBeNull();
  });

  it("retenção herdada: a regra da cidade vale na conta do faturamento", () => {
    const linhas = (r: RegraIssMunicipio | null) => [{ tipo: "SERVICO", valorTotal: 1000, servico: servicoNoMunicipio(servico, r) }];
    expect(retencoesDosServicos(linhas(null), 3).retencoes).toMatchObject({ iss: null, ir: 1.5 });
    expect(retencoesDosServicos(linhas(regra()), 3).retencoes).toMatchObject({ iss: 2, ir: null });
    // cidade sem alíquota de ISS e serviço sem alíquota: o ISS retido usa a da empresa
    expect(retencoesDosServicos([{ tipo: "SERVICO", valorTotal: 1000, servico: servicoNoMunicipio({ ...servico, aliquotaISS: null }, regra({ aliquotaISS: null })) }], 3).retencoes.iss).toBe(3);
  });
});

describe("NFS-e: uma nota por cidade com regra própria", () => {
  const item = (id: string, r: RegraIssMunicipio | null): ItemEmissao => ({
    id, tipo: "SERVICO", descricao: id, quantidade: 1, valorTotal: 100, servico: servicoNoMunicipio({ ...servico }, r),
  });
  const ctx = { medicaoNumero: "MED-1" };
  const opcoes = { aliquotaPadrao: 3, cnaeEmpresa: null };

  it("sem regra a chave é a de sempre (as notas gravadas guardam a chave do grupo)", () => {
    const [g] = agruparNotas([item("a", null)], 0, opcoes, ctx);
    expect(g.chave).toBe(JSON.stringify(["14.01", "14.01", null, 6, 1, 5, false]));
    expect(g.municipio).toBeNull();
    expect(g.rotulo).toBe("Código 14.01");
  });

  it("itens de cidades com regra própria saem em notas separadas, com a alíquota e a retenção da cidade", () => {
    const grupos = agruparNotas([item("a", null), item("b", regra()), item("c", regra({ cidade: "Santos", aliquotaISS: 2 }))], 0, opcoes, ctx);
    expect(grupos).toHaveLength(3);
    const campinas = grupos.find((g) => g.municipio === "Campinas/SP")!;
    expect(campinas).toMatchObject({ aliquota: 2, retido: true });
    expect(campinas.servico.iss).toMatchObject({ aliquota: 2, retido: true });
    expect(campinas.rotulo).toContain("ISS de Campinas/SP");
    expect(grupos.find((g) => g.municipio === "Santos/SP")!.itens.map((i) => i.item.id)).toEqual(["c"]);
  });
});

describe("cadastro da cidade", () => {
  it("valida cidade, UF, alíquota e IBGE; arredonda a alíquota; só true marca", () => {
    expect(validarRegraIss({ cidade: "", uf: "SP" })).toEqual({ ok: false, erro: "Informe a cidade." });
    expect(validarRegraIss({ cidade: "Campinas", uf: "XX" })).toMatchObject({ ok: false });
    expect(validarRegraIss({ cidade: "Campinas", uf: "SP", aliquotaISS: "120" })).toMatchObject({ ok: false, erro: "Alíquota de ISS deve estar entre 0 e 100%." });
    expect(validarRegraIss({ cidade: "Campinas", uf: "SP", aliquotaISS: "abc" })).toMatchObject({ ok: false });
    expect(validarRegraIss({ cidade: "Campinas", uf: "SP", codigoIbge: "123" })).toMatchObject({ ok: false });
    const v = validarRegraIss({ cidade: "  São   Paulo ", uf: "sp", aliquotaISS: "2,555", issRetido: true, retIr: "true", retCsll: true, codigoIbge: "3550308" });
    expect(v).toEqual({
      ok: true,
      dados: {
        cidade: "São Paulo", uf: "SP", chave: "SP|sao paulo", codigoIbge: "3550308", observacao: null, aliquotaISS: 2.56, issRetido: true, issDevidoNoLocal: false,
        retIr: false, retPis: false, retCofins: false, retCsll: true, retInss: false,
      },
    });
    expect(validarRegraIss({ cidade: "Campinas", uf: "SP", aliquotaISS: "" })).toMatchObject({ ok: true, dados: { aliquotaISS: null } });
  });

  it("resumo de uma linha", () => {
    expect(resumoRegra(regra({ retIr: true, retCsll: true }))).toBe("ISS 2% retido · retém IR, CSLL");
    expect(resumoRegra(regra({ aliquotaISS: null, issRetido: false }))).toBe("ISS do serviço · sem retenção federal");
    expect(resumoRegra(regra({ aliquotaISS: 2.5, issRetido: false }))).toBe("ISS 2,5% · sem retenção federal");
  });
});
