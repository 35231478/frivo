/**
 * NF-e de produto (PR6) — os dados fiscais do produto que ainda faltavam fora da tela do cadastro:
 *  - planilha de produtos: NCM, CEST, origem, unidade tributável e EAN (os da exportação do Conta Azul entram direto),
 *    normalizados pelo MESMO schema do cadastro; vazio não muda; sem a permissão Fiscal, preencher é erro na linha;
 *  - exportação com NCM e CEST formatados (a planilha volta sem mudar nada);
 *  - lista de produtos: filtro "Sem NCM" (?ncm=sem → ncm nulo); valor solto na URL não filtra.
 */
import { describe, expect, it } from "vitest";
import { CADASTROS, whereCadastro } from "@/lib/cadastros/registro";
import { analisar, linhasExportacao, type ContextoImportacao } from "@/lib/importacao/motor";
import { COLUNAS_FISCAIS_PRODUTO, IMPORTACOES, lerOrigemMercadoria } from "@/lib/importacao/entidades";

const ctx = (fiscal = true): ContextoImportacao => ({
  existentes: new Map(), refs: {}, podeAtualizar: true, permitido: (m, a) => fiscal || !(m === "financeiro" && a === "fiscal"),
});
const validar = (v: Record<string, unknown>, fiscal = true) => IMPORTACOES.produtos.validar(v as any, ctx(fiscal));

describe("planilha de produtos: dados fiscais", () => {
  it("colunas ncm, cest, origem, unidade_tributavel e ean antes do id_sistema, com os apelidos de outros sistemas", () => {
    const titulos = IMPORTACOES.produtos.colunas.map((c) => c.titulo);
    expect(titulos.slice(-6)).toEqual(["ncm", "cest", "origem", "unidade_tributavel", "ean", "id_sistema"]);
    expect(COLUNAS_FISCAIS_PRODUTO.find((c) => c.chave === "ncm")?.apelidos).toContain("ncm_sh");
    const a = analisar([["Nome", "NCM/SH", "Código CEST", "Origem da mercadoria", "GTIN"], ["Compressor rotativo", "8414.30.11", "21.064.00", "1 - Estrangeira", "7891234567895"]], IMPORTACOES.produtos, ctx());
    expect(a.resumo).toMatchObject({ total: 1, erros: 0 });
  });

  it("normaliza pelo schema do cadastro: NCM e CEST só dígitos, origem pelo número ou pelo nome, unidade em maiúsculas", () => {
    const r = validar({ nome: "Compressor rotativo", ncm: "8414.30.11", cest: "21.064.00", origem: "0 - Nacional", unidade_tributavel: "un", ean: "7891234567895" });
    expect(r).toMatchObject({ ok: true, dados: { ncm: "84143011", cest: "2106400", origemMercadoria: "0", unidadeTributavel: "UN", gtin: "7891234567895" } });
    expect(validar({ nome: "Filtro G4", origem: "Nacional" })).toMatchObject({ ok: true, dados: { origemMercadoria: "0" } });
    expect(validar({ nome: "Filtro G4", origem: 2 })).toMatchObject({ ok: true, dados: { origemMercadoria: "2" } });
  });

  it("valor inválido vira erro na linha (não grava lixo)", () => {
    const r = validar({ nome: "Filtro G4", ncm: "8414", origem: "9", ean: "123" });
    expect(r.ok).toBe(false);
    const erros = (r as { erros: string[] }).erros.join(" | ");
    expect(erros).toMatch(/origem: “9” não é uma origem da mercadoria/);
    expect(erros).toMatch(/NCM/);
  });

  it("vazio não muda o que está no cadastro", () => {
    const r = validar({ nome: "Filtro G4", ncm: "", cest: null, origem: "  " });
    expect(r.ok).toBe(true);
    const dados = (r as { dados: Record<string, unknown> }).dados;
    for (const k of ["ncm", "cest", "origemMercadoria", "unidadeTributavel", "gtin"]) expect(dados[k], k).toBeUndefined();
  });

  it("sem a permissão Fiscal: preencher dado fiscal é erro na linha; o resto da planilha passa", () => {
    const r = validar({ nome: "Compressor rotativo", ncm: "84143011" }, false);
    expect(r).toMatchObject({ ok: false, erros: [expect.stringMatching(/^NCM: exige a permissão/)] });
    expect(validar({ nome: "Compressor rotativo", valor_padrao: "10" }, false).ok).toBe(true);
  });

  it("lerOrigemMercadoria: '3', '3 – Nacional...', '3) ...' e o nome; texto solto é erro", () => {
    expect(lerOrigemMercadoria("3")).toEqual({ valor: "3" });
    expect(lerOrigemMercadoria("3 – Nacional, conteúdo de importação acima de 40%")).toEqual({ valor: "3" });
    expect(lerOrigemMercadoria("6) Estrangeira")).toEqual({ valor: "6" });
    expect(lerOrigemMercadoria("estrangeira — importacao direta")).toEqual({ valor: "1" });
    expect(lerOrigemMercadoria("")).toEqual({});
    expect(lerOrigemMercadoria("Importado").erro).toMatch(/de 0 a 8/);
    expect(lerOrigemMercadoria("12").erro).toBeTruthy();
  });

  it("exportação: NCM e CEST formatados, origem, unidade tributável e EAN; a planilha exportada volta igual", () => {
    const p = { id: "p1", codigo: 7, nome: "Compressor rotativo", unidade: "un", ncm: "84143011", cest: "2106400", origemMercadoria: "1", unidadeTributavel: "UN", gtin: "7891234567895" };
    const [cab, linha] = [IMPORTACOES.produtos.colunas.map((c) => c.titulo), linhasExportacao(IMPORTACOES.produtos, [p])[1]];
    const v = Object.fromEntries(cab.map((t, i) => [t, linha[i]]));
    expect(v).toMatchObject({ ncm: "8414.30.11", cest: "21.064.00", origem: "1", unidade_tributavel: "UN", ean: "7891234567895", id_sistema: "p1" });
    expect(validar(v)).toMatchObject({ ok: true, dados: { ncm: "84143011", cest: "2106400", origemMercadoria: "1" } });
  });
});

describe("lista de produtos: filtro Sem NCM", () => {
  it("?ncm=sem filtra os produtos sem NCM; outro valor na URL não filtra", () => {
    expect(CADASTROS.produtos.filtros?.find((f) => f.param === "ncm")).toMatchObject({ rotulo: "NCM", semValor: "Sem NCM" });
    expect(whereCadastro(CADASTROS.produtos, "e1", { ativo: "sim", filtros: { ncm: "sem" } })).toMatchObject({ empresaId: "e1", ncm: null, ativo: true });
    expect(whereCadastro(CADASTROS.produtos, "e1", { ativo: "sim", filtros: { ncm: "84143011" } })).not.toHaveProperty("ncm");
    expect(whereCadastro(CADASTROS.produtos, "e1", { ativo: "sim", filtros: {} })).not.toHaveProperty("ncm");
  });
  it("filtro de opções fixas sem semValor continua ignorando 'sem'", () => {
    const fixo = Object.values(CADASTROS).flatMap((d) => (d.filtros ?? []).filter((f) => f.opcoes && !f.semValor).map((f) => [d, f] as const))[0];
    if (!fixo) return;
    const [def, fl] = fixo;
    expect(whereCadastro(def, "e1", { ativo: "todos", filtros: { [fl.param]: "sem" } })).not.toHaveProperty(fl.campo);
  });
});
