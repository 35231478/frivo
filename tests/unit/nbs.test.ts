/**
 * NBS na NFS-e (regras puras: lib/nfse/nbs, a tabela oficial e a montagem da nota em lib/nfse/nota):
 *  - a tabela é a do Anexo B (917 códigos com descrição) e todo código da correlação (Anexo VIII) existe nela;
 *  - vale a NBS do serviço; sem ela, a do item da LC 116; sem as duas, falta: a sugestão nunca entra sozinha;
 *  - envio DESLIGADO (o padrão): agrupamento, pendências e corpo da nota iguais, com ou sem NBS nos cadastros;
 *  - envio LIGADO: a NBS vai com o grupo do IBS/CBS, uma por nota; faltando (E0322) ou fora da tabela (E0316), pendência.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { LISTA_LC116 } from "@/lib/nfse/lc116";
import {
  descricaoNbs, foraDaCorrelacao, formatarNbs, GRUPO_TABELA, grupoSugestoes, hrefNbsPorItem, nbsDoServico, nbsNaNota, normalizarNbs, opcoesNbs, pendenciaNbs, type EnvioNbs,
} from "@/lib/nfse/nbs";
import { envioNbs, envioNbsLigado, nbsNaTabela, tabelaNbsTela } from "@/lib/nfse/nbs-server";
import { CORRELACAO_NBS, TABELA_NBS, VERSAO_CORRELACAO_NBS, VERSAO_NBS } from "@/lib/nfse/tabela-nbs";
import { agruparNotas, corpoNotaPlugNotas, pendenciasIbsCbs, type ItemEmissao, type TomadorEmissao } from "@/lib/nfse/nota";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { CADASTROS } from "@/lib/cadastros/registro";

const COMERCIAL = "120016000", DOMESTICO = "120018100", INSTALACAO = "101063200";
afterEach(() => vi.unstubAllEnvs());

describe("tabela oficial e correlação", () => {
  it("917 códigos de 9 dígitos, sem repetir, com descrição; versões do Anexo B e do Anexo VIII", () => {
    expect(TABELA_NBS).toHaveLength(917);
    expect(new Set(TABELA_NBS.map(([c]) => c)).size).toBe(917);
    expect(TABELA_NBS.every(([c, d]) => /^\d{9}$/.test(c) && d.length > 3)).toBe(true);
    // a linha 9.9999.99.99 do Anexo B não tem descrição: não identifica serviço nenhum e não vale aqui
    expect(nbsNaTabela("999999999")).toBe(false);
    expect([VERSAO_NBS, VERSAO_CORRELACAO_NBS]).toEqual([{ versao: "1.01", data: "2026-01-22" }, { versao: "1.02.00", data: "2026-10-26" }]);
  });
  it("a correlação cobre todos os itens da LC 116 e só aponta códigos da tabela", () => {
    expect(Object.keys(CORRELACAO_NBS).sort()).toEqual(LISTA_LC116.map((i) => i.codigo).sort());
    expect(Object.values(CORRELACAO_NBS).flat().every(nbsNaTabela)).toBe(true);
    expect(CORRELACAO_NBS["14.01"]).toContain(COMERCIAL);
    expect(CORRELACAO_NBS["14.06"]).toContain(INSTALACAO);
  });
});

describe("código", () => {
  it("aceita com e sem pontos; o resto não vale; mostra no formato oficial", () => {
    expect(["1.2001.60.00", " 120016000 ", "1.2001.60", "1.2001.60.0A", "", null, 120016000].map(normalizarNbs)).toEqual([COMERCIAL, COMERCIAL, null, null, null, null, null]);
    expect([formatarNbs(COMERCIAL), formatarNbs("12"), formatarNbs(null)]).toEqual(["1.2001.60.00", "12", ""]);
  });
  it("o cadastro grava os 9 dígitos, vazio = null, e recusa formato errado", () => {
    const { schemaEditar } = CADASTROS.servicos;
    expect(schemaEditar.parse({ codigoNbs: "1.2001.60.00" })).toEqual({ codigoNbs: COMERCIAL });
    expect(schemaEditar.parse({ codigoNbs: " " })).toEqual({ codigoNbs: null });
    expect("codigoNbs" in (schemaEditar.parse({ nome: "X" }) as object)).toBe(false);
    expect(schemaEditar.safeParse({ codigoNbs: "1.2001" }).success).toBe(false);
  });
});

describe("qual NBS vale", () => {
  it("a do serviço; sem ela, a do item; sem as duas, nenhuma (mesmo com sugestão na correlação)", () => {
    const porItem = { "14.01": COMERCIAL };
    expect(nbsDoServico({ codigoLc116: "14.01", codigoNbs: DOMESTICO }, porItem)).toEqual({ codigo: DOMESTICO, origem: "servico" });
    expect(nbsDoServico({ codigoLc116: "1401" }, porItem)).toEqual({ codigo: COMERCIAL, origem: "item" });
    expect(nbsDoServico({ codigoLc116: "14.06" }, porItem)).toBeNull();
    expect(nbsDoServico({ codigoLc116: null }, porItem)).toBeNull();
    expect(nbsDoServico({ codigoLc116: "14.01" }, {})).toBeNull();
  });
  it("pendência: falta o código, ou o código não está na tabela (aponta onde corrigir)", () => {
    const envio: EnvioNbs = { porItem: { "14.01": COMERCIAL, "14.06": "999999999" }, naTabela: nbsNaTabela };
    expect(pendenciaNbs(undefined)).toBeNull();
    expect(pendenciaNbs(nbsNaNota({ codigoLc116: "14.01" }, envio))).toBeNull();
    expect(pendenciaNbs(nbsNaNota({ codigoLc116: "07.02" }, envio))).toEqual({ texto: "falta a NBS do serviço, obrigatória na nota com IBS e CBS", noServico: false });
    expect(pendenciaNbs(nbsNaNota({ codigoLc116: "14.06" }, envio))).toEqual({ texto: "a NBS 9.9999.99.99 não está na tabela oficial", noServico: false });
    expect(pendenciaNbs(nbsNaNota({ codigoLc116: "14.01", codigoNbs: "888888888" }, envio))).toEqual({ texto: "a NBS 8.8888.88.88 não está na tabela oficial", noServico: true });
  });
});

describe("a busca da tela", () => {
  const t = tabelaNbsTela();
  it("sugestões do item primeiro, depois a tabela inteira, sem repetir código", () => {
    const o = opcoesNbs(t, "14.01"), n = CORRELACAO_NBS["14.01"].length;
    expect(o).toHaveLength(917);
    expect(new Set(o.map((x) => x.codigo)).size).toBe(917);
    expect(new Set(o.slice(0, n).map((x) => x.grupo))).toEqual(new Set([grupoSugestoes("14.01")]));
    expect(new Set(o.slice(n).map((x) => x.grupo))).toEqual(new Set([GRUPO_TABELA]));
    expect(opcoesNbs(t, null).every((x) => x.grupo === GRUPO_TABELA)).toBe(true);
    expect(opcoesNbs(null, "14.01")).toEqual([]);
  });
  it("avisa quando o código escolhido está fora da correlação do item; descreve o código", () => {
    expect(foraDaCorrelacao(t, "14.01", "1.2001.60.00")).toBe(false);
    expect(foraDaCorrelacao(t, "14.01", formatarNbs(INSTALACAO))).toBe(true);
    expect(foraDaCorrelacao(t, "", COMERCIAL)).toBe(false);
    expect(descricaoNbs(t, COMERCIAL)).toMatch(/manutenção e reparação de maquinários e equipamentos/i);
  });
});

describe("a chave NFSE_NBS", () => {
  it("só \"1\" liga; o padrão é desligado", () => {
    for (const [v, ligado] of [["", false], ["0", false], ["true", false], ["1", true]] as const) {
      vi.stubEnv("NFSE_NBS", v);
      expect([envioNbsLigado(), !!envioNbs({})]).toEqual([ligado, ligado]);
    }
  });
});

describe("a nota", () => {
  const servico = (id: string, extra: Record<string, unknown> = {}) => ({ id, nome: id, codigoLc116: "14.01", aliquotaISS: 5, ...extra });
  const item = (id: string, s: ReturnType<typeof servico>): ItemEmissao => ({ id, tipo: "SERVICO", descricao: `Item ${id}`, quantidade: 1, valorTotal: 100, servico: s });
  const EMPRESA = { ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" };
  const tomador: TomadorEmissao = { id: "c", nome: "Indústria Exemplo", cpfCnpj: "11222333000181", endereco: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: "74000000", codigoCidade: "5208707" };
  const montar = (itens: ItemEmissao[], nbs?: EnvioNbs | null, ibscbsPadrao: typeof EMPRESA | null = EMPRESA) =>
    agruparNotas(itens, 0, { aliquotaPadrao: 5, cnaeEmpresa: "4322302", ibscbsPadrao, nbs }, { medicaoNumero: "MED-1" });
  const corpo = (g: ReturnType<typeof montar>[number], padraoNacional = true) => corpoNotaPlugNotas({
    id: "n1", prestadorCnpj: "12345678000190", tomador, servico: g.servico, discriminacao: g.discriminacao, valorServicos: g.valorServicos, valorDesconto: g.valorDesconto, padraoNacional, ibscbs: g.ibscbs,
  });
  const LIGADO: EnvioNbs = { porItem: { "14.01": COMERCIAL }, naTabela: nbsNaTabela };
  const semNbs = [item("a", servico("s1")), item("b", servico("s2"))];
  const comNbs = [item("a", servico("s1", { codigoNbs: COMERCIAL })), item("b", servico("s2", { codigoNbs: DOMESTICO }))];

  it("desligado: chave, agrupamento, pendências e corpo iguais, com ou sem NBS no cadastro", () => {
    for (const nbs of [undefined, null]) {
      const antes = montar(semNbs), depois = montar(comNbs, nbs);
      expect(depois.map((g) => g.chave)).toEqual(antes.map((g) => g.chave));
      expect(JSON.stringify(corpo(depois[0]))).toBe(JSON.stringify(corpo(antes[0])));
      expect(JSON.stringify(corpo(depois[0]))).not.toMatch(/nbs/i);
      expect(pendenciasIbsCbs(depois)).toEqual([]);
    }
  });
  it("ligado: a NBS do item vai com o grupo do IBS/CBS, e só ela muda no corpo", () => {
    const [g] = montar(semNbs, LIGADO);
    const { servico: [s], ...resto } = corpo(g) as any, { servico: [s0], ...resto0 } = corpo(montar(semNbs)[0]) as any;
    expect(s).toEqual({ ...s0, codigoNbs: COMERCIAL });
    expect(resto).toEqual(resto0);
    expect(g.itens).toHaveLength(2);
  });
  it("ligado: serviços com NBS diferente saem em notas separadas (a nota tem um serviço só)", () => {
    const grupos = montar(comNbs, LIGADO);
    expect(grupos.map((g) => (corpo(g).servico[0] as any).codigoNbs)).toEqual([COMERCIAL, DOMESTICO]);
    // a própria igual à do item: a mesma nota
    expect(montar([item("a", servico("s1")), item("b", servico("s2", { codigoNbs: COMERCIAL }))], LIGADO)).toHaveLength(1);
  });
  it("ligado e sem NBS: pendência com o atalho para definir; a correlação não preenche nada", () => {
    const grupos = montar(semNbs, { ...LIGADO, porItem: {} });
    expect(grupos[0].ibscbs?.nbs).toEqual({ codigo: null, origem: null, naTabela: false });
    expect(pendenciasIbsCbs(grupos)).toEqual([{
      area: "servico", chave: grupos[0].chave, texto: "Código 14.01: falta a NBS do serviço, obrigatória na nota com IBS e CBS.", link: hrefNbsPorItem(), rotuloLink: "Definir NBS do item",
    }]);
    const fora = montar([item("a", servico("s1", { codigoNbs: "999999999" }))], LIGADO);
    expect(pendenciasIbsCbs(fora).map((p) => [p.texto, p.link])).toEqual([["Código 14.01: a NBS 9.9999.99.99 não está na tabela oficial.", hrefSecaoConfig("servicos")]]);
  });
  it("ligado, nota sem IBS/CBS (empresa sem classificação) ou fora do Padrão Nacional: igual à de antes", () => {
    const sem = montar(comNbs, LIGADO, null);
    expect(sem.map((g) => g.chave)).toEqual(montar(semNbs, null, null).map((g) => g.chave));
    expect(pendenciasIbsCbs(montar(semNbs, { ...LIGADO, porItem: {} }, null))).toEqual([]);
    expect(JSON.stringify(corpo(sem[0]))).toBe(JSON.stringify(corpo(montar(semNbs, null, null)[0])));
    expect(JSON.stringify(corpo(montar(semNbs, LIGADO)[0], false))).toBe(JSON.stringify(corpo(montar(semNbs)[0], false)));
  });
});
