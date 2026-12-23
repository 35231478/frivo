/**
 * NF-e de produto (PR1) — o que é puro: os dados fiscais do produto (NCM, CEST, EAN, unidade tributável), as
 * naturezas padrão, a regra fiscal que vale (prioridade, depois a mais específica) e o CFOP que acompanha o destino.
 * E o registro: os campos novos do produto e os dois cadastros (naturezas e regras) com a validação de cada um.
 */
import { describe, expect, it } from "vitest";
import {
  CODIGOS_CSOSN, NATUREZAS_PADRAO, cfopDoItem, cfopSaidaValido, finalidadeDaNatureza, formatarCest, formatarNcm, gtinValido,
  normalizarCest, normalizarGtin, normalizarNcm, normalizarNcmRegra, normalizarUnidadeTributavel, regraQueVale, tributacaoDoItem,
  type RegraFiscal,
} from "@/lib/nfe/fiscal-produto";
import { CADASTROS, CAMPOS_NFE_PRODUTO, GRUPO_NFE } from "@/lib/cadastros/registro";

const regra = (r: Partial<RegraFiscal> & { id: string }): RegraFiscal => ({
  nome: r.id, ativo: true, prioridade: 0, naturezaId: null, produtoId: null, ncm: null, cfop: null, csosn: "102",
  aliquotaCreditoSn: null, cstPis: "49", cstCofins: "49", ibscbsClassTrib: null, observacao: null, ...r,
});
const SPLIT = { id: "pSplit", nome: "Split 12.000 BTU/h (fictício)", ncm: "84151011" };
const CAPACITOR = { id: "pCap", nome: "Capacitor 35 µF (fictício)", ncm: "85322590" };
const VENDA = { id: "nVenda", nome: "Venda a contribuinte", cfopDentroEstado: "5102", cfopForaEstado: "6102" };
const NAO_CONTRIB = { id: "nNao", nome: "Venda a não contribuinte", cfopDentroEstado: "5102", cfopForaEstado: "6108" };

describe("dados fiscais do produto", () => {
  it("NCM: 8 dígitos, aceita com pontos; vazio = nada; errado = mensagem curta", () => {
    expect(normalizarNcm("8415.10.11")).toEqual({ valor: "84151011" });
    expect(normalizarNcm("")).toEqual({ valor: null });
    expect(normalizarNcm(null)).toEqual({ valor: null });
    expect(normalizarNcm("8415").erro).toMatch(/8 dígitos/);
    expect(formatarNcm("84151011")).toBe("8415.10.11");
  });

  it("NCM da regra: o começo, de 2 a 8 dígitos", () => {
    expect(normalizarNcmRegra("84")).toEqual({ valor: "84" });
    expect(normalizarNcmRegra("8415.10")).toEqual({ valor: "841510" });
    expect(normalizarNcmRegra("8").erro).toBeTruthy();
    expect(normalizarNcmRegra("841510110").erro).toBeTruthy();
  });

  it("CEST: 7 dígitos", () => {
    expect(normalizarCest("21.064.00")).toEqual({ valor: "2106400" });
    expect(formatarCest("2106400")).toBe("21.064.00");
    expect(normalizarCest("2106").erro).toMatch(/7 dígitos/);
  });

  it("EAN: confere o dígito verificador; SEM GTIN e vazio = nada", () => {
    expect(gtinValido("7891234567895")).toBe(true);
    expect(gtinValido("7891234567890")).toBe(false);
    expect(gtinValido("96385074")).toBe(true); // EAN-8
    expect(normalizarGtin("SEM GTIN")).toEqual({ valor: null });
    expect(normalizarGtin(" ")).toEqual({ valor: null });
    expect(normalizarGtin("789 1234 56789 5")).toEqual({ valor: "7891234567895" });
    expect(normalizarGtin("7891234567890").erro).toMatch(/EAN inválido/);
  });

  it("unidade tributável: maiúsculas, até 6 letras", () => {
    expect(normalizarUnidadeTributavel(" un ")).toEqual({ valor: "UN" });
    expect(normalizarUnidadeTributavel("CAIXA12").erro).toBeTruthy();
  });
});

describe("naturezas padrão", () => {
  it("as seis do escopo, com CFOP de saída válido e devolução com finalidade 4", () => {
    expect(NATUREZAS_PADRAO.map((n) => n.nome)).toEqual([
      "Venda a contribuinte", "Venda a não contribuinte", "Venda a órgão público", "Remessa para conserto", "Remessa em garantia", "Devolução de compra",
    ]);
    for (const n of NATUREZAS_PADRAO) {
      expect(cfopSaidaValido(n.cfopDentroEstado), n.nome).toBe(true);
      expect(n.cfopDentroEstado.startsWith("5") && n.cfopForaEstado.startsWith("6"), n.nome).toBe(true);
    }
    expect(finalidadeDaNatureza("DEVOLUCAO")).toBe(4);
    expect(finalidadeDaNatureza("VENDA")).toBe(1);
    // órgão público e não contribuinte saem para consumidor final
    expect(NATUREZAS_PADRAO.filter((n) => n.consumidorFinal).map((n) => n.destinatario)).toEqual(["NAO_CONTRIBUINTE", "ORGAO_PUBLICO"]);
  });
});

describe("qual regra vale", () => {
  const geral = regra({ id: "geral", csosn: "102" });
  const cap84 = regra({ id: "capitulo84", ncm: "84", csosn: "500" });
  const pos8415 = regra({ id: "posicao8415", ncm: "8415", csosn: "101", aliquotaCreditoSn: 1.25 });
  const doSplit = regra({ id: "doSplit", produtoId: "pSplit", csosn: "900" });
  const inativa = regra({ id: "inativa", produtoId: "pSplit", prioridade: 99, ativo: false });

  it("sem prioridade: o produto ganha do NCM, o NCM mais longo ganha do mais curto, e tudo ganha da geral", () => {
    expect(regraQueVale([geral, cap84, pos8415, doSplit, inativa], SPLIT, "nVenda")?.id).toBe("doSplit");
    expect(regraQueVale([geral, cap84, pos8415], SPLIT, "nVenda")?.id).toBe("posicao8415");
    expect(regraQueVale([geral, cap84], SPLIT, "nVenda")?.id).toBe("capitulo84");
    expect(regraQueVale([geral, cap84, pos8415], CAPACITOR, "nVenda")?.id).toBe("geral");
  });

  it("a prioridade manda: a regra geral com prioridade maior vale mais que a do produto", () => {
    const geralForte = regra({ id: "geralForte", prioridade: 5 });
    expect(regraQueVale([doSplit, geralForte], SPLIT, "nVenda")?.id).toBe("geralForte");
  });

  it("a regra de uma natureza só vale nela; no empate, a da natureza ganha da de todas", () => {
    const soNao = regra({ id: "soNao", ncm: "8415", naturezaId: "nNao" });
    expect(regraQueVale([pos8415, soNao], SPLIT, "nNao")?.id).toBe("soNao");
    expect(regraQueVale([pos8415, soNao], SPLIT, "nVenda")?.id).toBe("posicao8415");
    expect(regraQueVale([soNao], SPLIT, "nVenda")).toBeNull();
  });

  it("o CFOP da regra acompanha o destino; sem ele, o da natureza", () => {
    expect(cfopDoItem(regra({ id: "st", cfop: "5405" }), VENDA, false)).toBe("6405");
    expect(cfopDoItem(regra({ id: "st", cfop: "6405" }), VENDA, true)).toBe("5405");
    expect(cfopDoItem(regra({ id: "x" }), NAO_CONTRIB, false)).toBe("6108");
    expect(cfopDoItem(null, VENDA, true)).toBe("5102");
  });

  it("o que a nota leva, ou o motivo com o lugar de corrigir", () => {
    const ok = tributacaoDoItem([pos8415], SPLIT, NAO_CONTRIB, false);
    expect(ok).toMatchObject({ ok: true, tributacao: { cfop: "6108", csosn: "101", aliquotaCreditoSn: 1.25, regra: { id: "posicao8415" } } });
    const semNcm = tributacaoDoItem([geral], { ...CAPACITOR, ncm: null }, VENDA, true);
    expect(semNcm).toMatchObject({ ok: false, corrigir: "produto" });
    const semRegra = tributacaoDoItem([pos8415], CAPACITOR, VENDA, true);
    expect(semRegra).toMatchObject({ ok: false, corrigir: "regra" });
    if (!semRegra.ok) expect(semRegra.motivo).toContain("8532.25.90");
  });
});

describe("registro: produto, naturezas e regras", () => {
  const produtos = CADASTROS.produtos;
  const naturezas = CADASTROS["naturezas-operacao"];
  const regras = CADASTROS["regras-fiscais"];

  it("o produto ganha o grupo Dados fiscais (NF-e), com permissão de Fiscal para alterar", () => {
    const chaves = produtos.campos.filter((c) => c.grupo === GRUPO_NFE).map((c) => c.key);
    expect(chaves).toEqual(["ncm", "tipoItem", "cest", "origemMercadoria", "unidadeTributavel"]);
    // O EAN fica no primeiro bloco e não pede a permissão fiscal, como no Conta Azul
    expect(produtos.campos.find((c) => c.key === "gtin")).toMatchObject({ label: "Código EAN" });
    expect(produtos.campos.find((c) => c.key === "gtin")!.permissao).toBeUndefined();
    for (const c of CAMPOS_NFE_PRODUTO) expect(c.permissao, c.key).toEqual(["financeiro", "fiscal"]);
  });

  it("o produto grava os dados fiscais normalizados e recusa o que está errado", () => {
    const ok = produtos.schemaEditar.safeParse({ ncm: "8415.10.11", cest: "21.064.00", origemMercadoria: "0", unidadeTributavel: "un", gtin: "7891234567895" });
    expect(ok.success && ok.data).toEqual({ ncm: "84151011", cest: "2106400", origemMercadoria: "0", unidadeTributavel: "UN", gtin: "7891234567895" });
    expect(produtos.schemaEditar.safeParse({ ncm: "123" }).success).toBe(false);
    expect(produtos.schemaEditar.safeParse({ origemMercadoria: "9" }).success).toBe(false);
    expect(produtos.schemaEditar.safeParse({ gtin: "7891234567890" }).success).toBe(false);
    // criar sem nada fiscal = tudo vazio (o produto de sempre)
    const novo = produtos.schemaCriar.safeParse({ nome: "Fita aluminizada (fictícia)" });
    expect(novo.success && [novo.data.ncm, novo.data.gtin, novo.data.origemMercadoria]).toEqual([null, null, null]);
  });

  it("natureza: CFOP de saída nos dois campos; tipo fechado", () => {
    const ok = naturezas.schemaCriar.safeParse({ nome: "Venda de sucata", tipo: "VENDA", cfopDentroEstado: "5.102", cfopForaEstado: "6102" });
    expect(ok.success && ok.data.cfopDentroEstado).toBe("5102");
    expect(naturezas.schemaCriar.safeParse({ nome: "X", tipo: "VENDA", cfopDentroEstado: "1102", cfopForaEstado: "6102" }).success).toBe(false);
    expect(naturezas.schemaCriar.safeParse({ nome: "X", tipo: "BRINDE", cfopDentroEstado: "5102", cfopForaEstado: "6102" }).success).toBe(false);
  });

  it("regra: CSOSN da lista, padrões do Simples e o NCM pelo começo", () => {
    const ok = regras.schemaCriar.safeParse({ nome: "Ar-condicionado", ncm: "8415" });
    expect(ok.success && { csosn: ok.data.csosn, cstPis: ok.data.cstPis, cstCofins: ok.data.cstCofins, ncm: ok.data.ncm, prioridade: ok.data.prioridade })
      .toEqual({ csosn: "102", cstPis: "49", cstCofins: "49", ncm: "8415", prioridade: 0 });
    expect(regras.schemaCriar.safeParse({ nome: "X", csosn: "201" }).success).toBe(false);
    expect(regras.schemaCriar.safeParse({ nome: "X", cfop: "1102" }).success).toBe(false);
    expect(regras.schemaCriar.safeParse({ nome: "X", empresaId: "outra" }).success).toBe(false);
    expect(CODIGOS_CSOSN).toContain("500");
  });

  it("gravar naturezas e regras exige Financeiro › Fiscal; ler, qualquer usuário logado", () => {
    for (const def of [naturezas, regras]) {
      expect(def.permissoes.listar).toBeNull();
      for (const a of ["criar", "editar", "inativar", "reativar"] as const) expect(def.permissoes[a]).toEqual([["financeiro", "fiscal"]]);
    }
  });

  it("despoluição: rótulos, ajudas e opções abaixo de 110 caracteres, sem emoji nem exclamação", () => {
    const textos = [...CAMPOS_NFE_PRODUTO, ...naturezas.campos, ...regras.campos].flatMap((c) => [
      c.label, c.ajuda ?? "", c.placeholder ?? "", ...(c.opcoes ?? []).filter((o) => !/^\d{6}$/.test(o.value)).map((o) => o.label),
    ]);
    for (const t of textos) {
      expect(t.length, t).toBeLessThan(110);
      expect(t, t).not.toMatch(/!|\bvocê\b|\p{Extended_Pictographic}/u);
    }
  });
});
