/**
 * Reforma tributária — os dois dados do Simples Nacional na NFS-e (NT 009, item 2.4), regras puras:
 *  - a chave NFSE_IBSCBS_SIMPLES: só "1" liga;
 *  - o que a nota leva: `prestador.regimeApuracaoIBSCBSSN` e `servico[].codigoAtividadeSN`, só junto do grupo IBS/CBS;
 *  - o que falta em Dados fiscais, e a atividade que não combina com o item da lista (Anexo VI, regras 457 a 459);
 *  - a recusa por um dos dois dados leva à seção certa.
 */
import { afterEach, describe, expect, it } from "vitest";
import { atividadeForaDoItem, envioSimplesLigado, simplesNaNota } from "@/lib/nfse/ibscbs";
import { corpoNotaPlugNotas, pendenciasSimplesIbsCbs, type TomadorEmissao } from "@/lib/nfse/nota";
import { classificacaoDoServico } from "@/lib/nfse/classificacao-ibscbs";
import { atalhosDoMotivo } from "@/lib/nfse/motivo";

const integral = classificacaoDoServico({}, { ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" })!;
const SN = { regimeTributario: "SIMPLES_NACIONAL", ibscbsRegimeRegular: false, codigoAtividadeSn: "7" };
const grupo = (codigoLc116 = "14.01", ibscbs: typeof integral | null = integral) => ({ chave: `g-${codigoLc116}`, rotulo: `Código ${codigoLc116}`, codigoLc116, ibscbs });
const textos = (...p: Parameters<typeof pendenciasSimplesIbsCbs>) => pendenciasSimplesIbsCbs(...p).map((x) => x.texto);

describe("chave do envio", () => {
  afterEach(() => { delete process.env.NFSE_IBSCBS_SIMPLES; });
  it("desligada por padrão; só \"1\" liga", () => {
    expect(envioSimplesLigado()).toBe(false);
    for (const v of ["", "0", "true", "sim", " 1"]) { process.env.NFSE_IBSCBS_SIMPLES = v; expect(envioSimplesLigado(), v).toBe(false); }
    process.env.NFSE_IBSCBS_SIMPLES = "1";
    expect(envioSimplesLigado()).toBe(true);
  });
});

describe("o que a nota leva", () => {
  const tomador: TomadorEmissao = {
    id: "c1", nome: "Cliente", cpfCnpj: "11.222.333/0001-81", endereco: "Rua A", numero: "1", bairro: "Centro",
    cidade: "Goiânia", estado: "GO", cep: "74000-000", codigoCidade: "5208707",
  };
  const iss = { tipoTributacao: 6 as const, exigibilidade: 1 as const, aliquota: 5, retido: false };
  const base = { id: "n1", prestadorCnpj: "12345678000190", tomador, discriminacao: "Serviço", valorServicos: 1000, valorDesconto: 0, servico: { codigo: "14.01", codigoTributacao: "14.01", iss } };
  const simples = { regimeApuracao: 1, atividade: "7" } as const;

  it("Não = 1 e Sim = 3; falta um dado ou é outro regime: nada", () => {
    expect(simplesNaNota("SIMPLES_NACIONAL", SN)).toEqual({ regimeApuracao: 1, atividade: "7" });
    expect(simplesNaNota("SIMPLES_NACIONAL", { ...SN, ibscbsRegimeRegular: true })).toEqual({ regimeApuracao: 3, atividade: "7" });
    expect(simplesNaNota("SIMPLES_NACIONAL", { ...SN, ibscbsRegimeRegular: null })).toBeNull();
    expect(simplesNaNota("SIMPLES_NACIONAL", { ...SN, codigoAtividadeSn: null })).toBeNull();
    for (const r of ["MEI", "LUCRO_PRESUMIDO", "LUCRO_REAL", null] as const) expect(simplesNaNota(r, SN), String(r)).toBeNull();
  });
  it("com o grupo IBS/CBS: só os dois campos entram, e o resto da nota não muda", () => {
    const antes = corpoNotaPlugNotas({ ...base, padraoNacional: true, ibscbs: integral });
    const corpo = corpoNotaPlugNotas({ ...base, padraoNacional: true, ibscbs: integral, simples });
    expect(corpo).toEqual({
      ...antes,
      prestador: { ...antes.prestador, regimeApuracaoIBSCBSSN: 1 },
      servico: [{ ...antes.servico[0], codigoAtividadeSN: "7" }],
    });
  });
  it("sem o grupo, ou fora do Padrão Nacional: a nota é idêntica à de antes", () => {
    const json = (o: object) => JSON.stringify(corpoNotaPlugNotas({ ...base, ...o }));
    expect(json({ padraoNacional: true, simples })).toBe(json({ padraoNacional: true }));
    expect(json({ padraoNacional: false, ibscbs: integral, simples })).toBe(json({ padraoNacional: false }));
    expect(json({ padraoNacional: true, ibscbs: integral, simples: null })).toBe(json({ padraoNacional: true, ibscbs: integral }));
  });
});

describe("o que falta em Dados fiscais", () => {
  it("uma mensagem só, com o que falta e o atalho para a seção", () => {
    const p = pendenciasSimplesIbsCbs([grupo("14.01"), grupo("7.02")], { regimeTributario: "SIMPLES_NACIONAL" });
    expect(p).toEqual([{
      area: "emitente", link: expect.stringMatching(/#ibscbs$/), rotuloLink: "Abrir Dados fiscais",
      texto: "Falta em Dados fiscais, para a NFS-e com IBS e CBS: Regime regular do IBS/CBS; Código da atividade do Simples Nacional.",
    }]);
    expect(textos([grupo()], { ...SN, codigoAtividadeSn: null })).toEqual(["Falta em Dados fiscais, para a NFS-e com IBS e CBS: Código da atividade do Simples Nacional."]);
  });
  it("tudo preenchido, nota sem o grupo ou outro regime: nada falta", () => {
    expect(textos([grupo()], SN)).toEqual([]);
    expect(textos([grupo("14.01", null)], { regimeTributario: "SIMPLES_NACIONAL" })).toEqual([]);
    for (const regimeTributario of ["MEI", "LUCRO_PRESUMIDO", "LUCRO_REAL", null]) expect(textos([grupo()], { regimeTributario })).toEqual([]);
  });
  it("atividade que não combina com o item da lista: diz qual nota e qual código", () => {
    expect(textos([grupo("14.01"), grupo("7.02")], SN)).toEqual(["Código 7.02: o item 7.02 pede o código da atividade 12 ou 13. Em Dados fiscais está o 7."]);
    expect(textos([grupo("14.01"), grupo("7.02")], { ...SN, codigoAtividadeSn: "12" })).toEqual(["Código 14.01: o código da atividade 12 só vale para o item 7.02 ou 7.05. Em Dados fiscais está o 12."]);
  });
  it.each([
    ["7", "14.01", true], ["9", "14.06", true], ["14", "7.10", true], ["90", "14.01", true],
    ["12", "7.02", true], ["13", "7.05", true], ["12", "07.02", true], ["7", "7.05", false], ["12", "7.10", false], ["12", "17.02", false],
    ["10", "16.01", true], ["7", "16.01", false], ["10", "14.01", false], ["11", "99.04", true], ["11", "14.01", false],
  ] as const)("atividade %s no item %s: combina = %s", (atividade, item, combina) => {
    expect(atividadeForaDoItem(atividade, item) === null).toBe(combina);
  });
});

describe("recusa por um dos dois dados", () => {
  const ctx = { podeConfigurar: true, podeEditarCliente: true, clienteId: "c1", servicoId: "s1" };
  it.each([
    "documento[0].servico[0].codigoAtividadeSN: Com versaoEsquema RTC009 o campo 'codigoAtividadeSN' (NT009 item 2.4) ainda não é aceito pelo ambiente nacional",
    "É obrigatório o preenchimento do código da atividade do Simples Nacional para o prestador de serviço optante do regime do Simples Nacional ou com sua opção pendente.",
    "É obrigatório o preenchimento do campo de regime de apuração tributária pelo Simples Nacional para IBS e CBS para o optante do Simples Nacional ME/EPP ou com opção Pendente.",
  ])("abre a seção dos dados do Simples: %s", (motivo) => {
    expect(atalhosDoMotivo(motivo, ctx)).toEqual([{ area: "simples", rotulo: "Abrir dados do Simples Nacional", href: "/financeiro/fiscal#ibscbs" }]);
  });
  it("a recusa pela classificação continua no padrão do IBS/CBS", () => {
    expect(atalhosDoMotivo("É obrigatório informar cIndOp quando houver indicação de tributação IBS/CBS", ctx).map((a) => a.area)).toContain("ibscbs");
  });
});
