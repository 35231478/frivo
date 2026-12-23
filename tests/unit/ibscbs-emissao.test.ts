/**
 * Reforma tributária — a classificação do IBS/CBS na emissão da NFS-e (regras puras, lib/nfse/nota.ts):
 *  - agruparNotas: cada nota leva a classificação dos seus itens (a do serviço; sem ela, a da empresa); classificações
 *    diferentes = notas separadas; sem classificação, a chave do grupo é a de sempre;
 *  - pendenciasIbsCbs: CST com tributação a declarar sem o cIndOp (E0860), com o link de onde corrigir;
 *  - corpoNotaPlugNotas: no Padrão Nacional com classificação, `versaoEsquema` RTC009 e `servico[].ibscbs`
 *    (finalidade 0, operação pessoal 0, cIndOp só quando o CST tem tributação, CST e cClassTrib em valores.tributacao);
 *    fora do Padrão Nacional ou sem classificação, a nota é a mesma de antes.
 */
import { describe, expect, it } from "vitest";
import {
  agruparNotas, corpoNotaPlugNotas, grupoIbsCbsPlugNotas, levaIbsCbs, pendenciasIbsCbs, pendenciasItens, VERSAO_ESQUEMA_IBSCBS,
  type ItemEmissao, type TomadorEmissao,
} from "@/lib/nfse/nota";
import { classificacaoDoServico, cstComTributacao, pendenciasClassificacao } from "@/lib/nfse/classificacao-ibscbs";
import { CSTS_IBSCBS } from "@/lib/nfse/tabelas-ibscbs";
import { hrefIbsCbsPadrao, hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

const servico = (id: string, extra: Record<string, unknown> = {}) => ({ id, nome: id, codigoLc116: "14.01", aliquotaISS: 5, ...extra });
const item = (id: string, s: ReturnType<typeof servico>, valorTotal = 100): ItemEmissao => ({ id, tipo: "SERVICO", descricao: `Item ${id}`, quantidade: 1, valorTotal, servico: s });
const ctx = { medicaoNumero: "MED-1" };
const EMPRESA = { ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" };
const opcoes = (ibscbsPadrao: any = EMPRESA) => ({ aliquotaPadrao: 5, cnaeEmpresa: "4322302", ibscbsPadrao });

describe("CST com tributação a declarar (ind_gIBSCBS da tabela oficial)", () => {
  it("400, 410, 800, 811 e 820 não têm; os outros têm", () => {
    expect(CSTS_IBSCBS.filter((c) => !c.grupoIbsCbs).map((c) => c.cst)).toEqual(["400", "410", "800", "811", "820"]);
    expect(cstComTributacao("000")).toBe(true);
    expect(cstComTributacao("410")).toBe(false);
    expect(cstComTributacao(null)).toBe(false);
  });
  it("sem tributação a declarar, o cIndOp não vai (E0859), nem o do serviço nem o da empresa; não falta nada", () => {
    const c = classificacaoDoServico({ ibscbsClassTrib: "410001", ibscbsIndOp: "050102" }, EMPRESA)!;
    expect(c).toEqual({ cst: "410", classTrib: "410001", indOp: null, comTributacao: false, origem: "servico" });
    expect(pendenciasClassificacao(c)).toEqual([]);
  });
  it("com tributação e sem cIndOp: falta o indicador (E0860)", () => {
    const c = classificacaoDoServico({}, { ibscbsClassTribPadrao: "000001" });
    expect(pendenciasClassificacao(c)).toEqual(["o indicador da operação do IBS/CBS (cIndOp)"]);
    expect(pendenciasClassificacao(null)).toEqual([]);
  });
});

describe("agruparNotas com a classificação do IBS/CBS", () => {
  it("sem classificação nenhuma: a chave do grupo é a de sempre e a nota vai sem o grupo", () => {
    const [g] = agruparNotas([item("a", servico("s1"))], 0, opcoes(null), ctx);
    expect(g.ibscbs).toBeNull();
    expect(JSON.parse(g.chave).some((x: unknown) => String(x).startsWith("ibscbs:"))).toBe(false);
    const [com] = agruparNotas([item("a", servico("s1"))], 0, opcoes(), ctx);
    expect(JSON.parse(com.chave).slice(0, -1)).toEqual(JSON.parse(g.chave));
  });
  it("serviços sem a sua usam o padrão da empresa e vão juntos na mesma nota", () => {
    const grupos = agruparNotas([item("a", servico("s1")), item("b", servico("s2"))], 0, opcoes(), ctx);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].ibscbs).toMatchObject({ cst: "000", classTrib: "000001", indOp: "050101", origem: "empresa" });
    expect(JSON.parse(grupos[0].chave).at(-1)).toBe("ibscbs:000001:050101");
  });
  it("classificação diferente = nota separada (a DPS do Padrão Nacional tem um serviço só)", () => {
    const grupos = agruparNotas([
      item("a", servico("s1")), item("b", servico("s2", { ibscbsIndOp: "050102" })), item("c", servico("s3", { ibscbsClassTrib: "410001" })),
    ], 0, opcoes(), ctx);
    expect(grupos.map((g) => [g.ibscbs?.classTrib, g.ibscbs?.indOp, g.itens.map(({ item: i }) => i.id)])).toEqual([
      ["000001", "050101", ["a"]], ["000001", "050102", ["b"]], ["410001", null, ["c"]],
    ]);
  });
  it("a classificação não cria pendência de item (ela só vale no Padrão Nacional, conferida no envio)", () => {
    expect(pendenciasItens([item("a", servico("s1"))], opcoes({ ibscbsClassTribPadrao: "000001" }))).toEqual([]);
  });
});

describe("pendenciasIbsCbs (no Padrão Nacional, antes de gravar e enviar)", () => {
  it("falta o cIndOp: aponta o serviço ou o padrão da empresa, de onde veio a classificação", () => {
    const grupos = agruparNotas([
      item("a", servico("s1")), item("b", servico("s2", { ibscbsClassTrib: "200001" })), item("c", servico("s3", { ibscbsClassTrib: "410001" })),
    ], 0, opcoes({ ibscbsClassTribPadrao: "000001" }), ctx);
    const p = pendenciasIbsCbs(grupos);
    expect(p.map((x) => [x.area, x.link, x.rotuloLink])).toEqual([
      ["emitente", hrefIbsCbsPadrao(), "Abrir Dados fiscais"],
      // #1275: o atalho abre a gaveta de Serviços em Configurações
      ["servico", hrefSecaoConfig("servicos"), "Abrir Serviços"],
    ]);
    expect(p[0].texto).toBe(`${grupos[0].rotulo}: falta o indicador da operação do IBS/CBS (cIndOp) na classificação padrão da empresa.`);
    expect(p[1].texto).toMatch(/falta o indicador da operação do IBS\/CBS \(cIndOp\) no cadastro do serviço\.$/);
  });
  it("tudo preenchido (ou sem classificação): nada falta", () => {
    expect(pendenciasIbsCbs(agruparNotas([item("a", servico("s1"))], 0, opcoes(), ctx))).toEqual([]);
    expect(pendenciasIbsCbs(agruparNotas([item("a", servico("s1"))], 0, opcoes(null), ctx))).toEqual([]);
  });
});

describe("corpo da nota no PlugNotas", () => {
  const tomador: TomadorEmissao = {
    id: "c1", nome: "Cliente", cpfCnpj: "11.222.333/0001-81", endereco: "Rua A", numero: "1", bairro: "Centro",
    cidade: "Goiânia", estado: "GO", cep: "74000-000", codigoCidade: "5208707",
  };
  const iss = { tipoTributacao: 6 as const, exigibilidade: 1 as const, aliquota: 5, retido: false };
  const base = { id: "n1", prestadorCnpj: "12345678000190", tomador, discriminacao: "Serviço", valorServicos: 1000, valorDesconto: 0, servico: { codigo: "14.01", codigoTributacao: "14.01", iss } };
  const integral = classificacaoDoServico({}, EMPRESA)!;

  it("Padrão Nacional com classificação: versaoEsquema RTC009 e o grupo ibscbs (o emissor só classifica)", () => {
    const corpo = corpoNotaPlugNotas({ ...base, padraoNacional: true, ibscbs: integral });
    expect(VERSAO_ESQUEMA_IBSCBS).toBe("RTC009");
    expect(corpo.versaoEsquema).toBe("RTC009");
    expect(corpo.servico[0].ibscbs).toEqual({ finalidadeNFSe: 0, operacaoPessoal: 0, codigoOperacao: "050101", valores: { tributacao: { cst: "000", cct: "000001" } } });
    // sem alíquota nem valor de IBS/CBS: quem calcula é a Sefin
    expect(JSON.stringify(corpo.servico[0].ibscbs)).not.toMatch(/aliquota|valorIbs|valorCbs|baseCalculo/);
    // o resto da nota não muda
    const { versaoEsquema: _v, ...semVersao } = corpo;
    const { ibscbs: _i, ...servicoSem } = corpo.servico[0];
    expect({ ...semVersao, servico: [servicoSem] }).toEqual(corpoNotaPlugNotas({ ...base, padraoNacional: true }));
  });
  it("CST sem tributação a declarar: sem o codigoOperacao (cIndOp)", () => {
    const imune = classificacaoDoServico({ ibscbsClassTrib: "410001" }, EMPRESA)!;
    expect(grupoIbsCbsPlugNotas(imune)).toEqual({ finalidadeNFSe: 0, operacaoPessoal: 0, valores: { tributacao: { cst: "410", cct: "410001" } } });
  });
  it("fora do Padrão Nacional, sem classificação ou com pendência: a nota é a mesma de antes (sem RTC009)", () => {
    const antes = corpoNotaPlugNotas({ ...base, padraoNacional: false });
    expect(corpoNotaPlugNotas({ ...base, padraoNacional: false, ibscbs: integral })).toEqual(antes);
    expect(corpoNotaPlugNotas({ ...base, ibscbs: integral })).toEqual(corpoNotaPlugNotas(base));
    const semIndOp = classificacaoDoServico({}, { ibscbsClassTribPadrao: "000001" })!;
    expect(levaIbsCbs({ padraoNacional: true, ibscbs: semIndOp })).toBe(false);
    const c = corpoNotaPlugNotas({ ...base, padraoNacional: true, ibscbs: semIndOp });
    expect(["versaoEsquema" in c, "ibscbs" in c.servico[0]]).toEqual([false, false]);
    expect("versaoEsquema" in corpoNotaPlugNotas({ ...base, padraoNacional: true, ibscbs: null })).toBe(false);
  });
});
