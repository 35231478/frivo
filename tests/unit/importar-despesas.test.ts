/**
 * Contas a pagar — Importar ▾ › Por planilha manualmente (como no Conta Azul): as regras puras da planilha de despesas,
 * no molde da de receitas (tests/unit/importar-receitas.test.ts).
 *  - colunas: descrição, valor (> 0, centavos), vencimento e categoria obrigatórios; o fornecedor é opcional (CNPJ/CPF
 *    ou nome de um fornecedor ativo), como na Nova despesa;
 *  - padrões: competência vazia = o vencimento; conta vazia = a conta padrão; paga sem conta = erro;
 *  - categoria de RECEITA recusada; a chave que impede lançar duas vezes; os motivos do desfazer.
 */
import { describe, expect, it } from "vitest";
import { analisar, linhasModelo, type ContextoImportacao } from "@/lib/importacao/motor";
import { ENTIDADES_DA_IMPLANTACAO, ENTIDADES_IMPORTACAO, IMPORTACOES, MODULO_DA_IMPORTACAO, PERMISSOES_IMPORTACAO } from "@/lib/importacao/entidades";
import { chavesDaContaLida } from "@/lib/importacao/ja-lancada";
import { CHAVE_DESPESA, chaveDespesa, motivosDaDespesaImportada, tipoDoFornecedor, URL_IMPORTAR_DESPESAS } from "@/lib/importacao/despesas";

const D = IMPORTACOES.despesas;
const CNPJ = "11222333000181";
const ctx = (o: Partial<ContextoImportacao> = {}, mapas: Record<string, Map<string, string>> = {}): ContextoImportacao => ({
  existentes: new Map(),
  podeAtualizar: true,
  refs: {
    categoria: [{ valor: "cat-mat", rotulo: "Materiais aplicados", aceitos: ["4.1"] }, { valor: "cat-com", rotulo: "Combustíveis", aceitos: [] }],
    centro_de_custo: [{ valor: "cc-1", rotulo: "Obras", aceitos: [] }],
    conta_de_pagamento: [{ valor: "cb-1", rotulo: "Banco Fictício", aceitos: [] }, { valor: "cb-2", rotulo: "Caixa", aceitos: [] }],
  },
  mapas: {
    fornecedoresDoc: new Map([[CNPJ, "f1"]]),
    fornecedoresNome: new Map([["clima rio ficticia", "f1"], ["posto beta", "f2"]]),
    fornecedoresNomeAmbiguos: new Map([["extintores", "2"]]),
    fornecedoresInativos: new Map([["antigo ltda", "Antigo Ltda"]]),
    nomesFornecedores: new Map([["f1", "Clima Rio (fictícia)"], ["f2", "Posto Beta"]]),
    padroes: new Map([["conta", "cb-1"]]),
    categoriasRecusadas: new Map([["receitas de servicos", "é uma categoria de receita."]]),
    ...mapas,
  },
  contas: { porId: new Map([["cp-9", { id: "cp-9", numero: "CP-0009", pessoa: "f1", descricao: "x", vencimento: "2027-01-10", valor: 1, aberto: 0, situacao: "baixada", comCodigo: false }]]), porChave: new Map(), parecidas: new Map(), tiradas: new Map(), semSaldoInicial: new Map() },
  ...o,
});
const COLS = D.colunas.map((c) => c.chave);
const BASE = { fornecedor: "11.222.333/0001-81", descricao: "Compra de gás refrigerante", valor: "687,14", vencimento: "01/12/2026", categoria: "Materiais aplicados" };
const linha = (o: Record<string, string | number | null> = {}, c = ctx()) => D.validar(Object.fromEntries(COLS.map((k) => [k, ({ ...BASE, ...o } as any)[k] ?? null])), c);
const erros = (r: ReturnType<typeof linha>) => (r.ok || r.fora ? [] : r.erros);
const fora = (r: ReturnType<typeof linha>) => (!r.ok && r.fora ? r.erros : []);

describe("despesas: a entidade no motor", () => {
  it("entra na importação (módulo Financeiro, a permissão da Nova despesa), mas não na implantação", () => {
    expect(ENTIDADES_IMPORTACAO).toContain("despesas");
    expect(ENTIDADES_DA_IMPLANTACAO).not.toContain("despesas");
    expect(MODULO_DA_IMPORTACAO.despesas).toBe("financeiro");
    expect(PERMISSOES_IMPORTACAO.despesas.criar).toEqual([["financeiro", "fluxoCaixa"]]);
    expect(URL_IMPORTAR_DESPESAS).toBe("/financeiro/contas-pagar/importar");
  });

  it("colunas na ordem do modelo; obrigatórias: descrição, valor, vencimento e categoria (o fornecedor é opcional)", () => {
    expect(COLS).toEqual(["fornecedor", "descricao", "valor", "vencimento", "data_de_competencia", "categoria", "centro_de_custo", "conta_de_pagamento", "forma_de_pagamento", "codigo_de_referencia", "observacao", "data_do_pagamento"]);
    expect(D.colunas.filter((c) => c.obrig).map((c) => c.chave)).toEqual(["descricao", "valor", "vencimento", "categoria"]);
  });

  it("o modelo diz que só cria, sem rateio/parcelamento/repetição", () => {
    const txt = linhasModelo(D, ctx().refs).instrucoes.map((l) => l.join(" ")).join("\n");
    expect(txt).toMatch(/A planilha só lança despesas novas/);
    expect(txt).not.toMatch(/ATUALIZADAS/);
    expect(txt).toMatch(/sem rateio, parcelamento ou repetição/);
    expect(txt).toMatch(/a importação só cria\./);
  });
});

describe("despesas: a linha", () => {
  it("linha completa: os dados da Nova despesa; competência vazia = vencimento; conta vazia = a padrão", () => {
    const r = linha({ forma_de_pagamento: "pix", codigo_de_referencia: " nfe 98477 ", observacao: "Parcela 2/3" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dados).toEqual({
      fornecedorId: "f1", descricao: "Compra de gás refrigerante", valor: 687.14, vencimento: "2026-12-01", competencia: "2026-12-01",
      categoriaId: "cat-mat", centroCustoId: undefined, contaBancariaId: "cb-1", formaPagamento: "PIX", codigoReferencia: "nfe 98477",
      observacao: "Parcela 2/3", dataPagamento: undefined,
    });
    expect(r.rotulo.replace(/\s/g, " ")).toBe("Compra de gás refrigerante — Clima Rio (fictícia) · R$ 687,14 · vence 01/12/2026");
    expect(r.chaves).toEqual(["dref:f1|NFE 98477|2026-12-01"]);
  });

  it("fornecedor pelo nome (sem acento e maiúsculas) ou vazio; paga com data", () => {
    expect(linha({ fornecedor: "POSTO BETA" }).ok && (linha({ fornecedor: "POSTO BETA" }) as any).dados.fornecedorId).toBe("f2");
    const sem = linha({ fornecedor: null, data_do_pagamento: "02/12/2026", conta_de_pagamento: "caixa", categoria: "4.1" });
    expect(sem.ok && sem.dados).toMatchObject({ fornecedorId: undefined, dataPagamento: "2026-12-02", contaBancariaId: "cb-2", categoriaId: "cat-mat" });
    expect(sem.ok && sem.chaves).toEqual(["desp:-|compra de gas refrigerante|2026-12-01|68714"]);
  });

  it("obrigatórias vazias, fornecedor que não existe, ambíguo ou inativo e categoria de receita viram erro", () => {
    expect(erros(linha({ descricao: null, valor: null, vencimento: null, categoria: null }))).toEqual([
      "descricao: obrigatória.", "valor: obrigatório.", "vencimento: obrigatório.", "categoria: obrigatória (como na Nova despesa).",
    ]);
    expect(erros(linha({ fornecedor: "45.723.174/0001-10" }))).toEqual(["fornecedor: nenhum fornecedor com o CNPJ 45.723.174/0001-10 nesta empresa. Cadastre o fornecedor antes (ou deixe vazio)."]);
    expect(erros(linha({ fornecedor: "Extintores" }))[0]).toMatch(/^fornecedor: há mais de um fornecedor com o nome “Extintores”/);
    expect(erros(linha({ fornecedor: "Antigo LTDA" }))).toEqual(["fornecedor: “Antigo LTDA” está inativo. Reative em Cadastros › Fornecedores ou deixe vazio."]);
    expect(erros(linha({ categoria: "Receitas de Serviços" }))).toEqual(["categoria: “Receitas de Serviços” é uma categoria de receita."]);
  });

  it("sem conta padrão: paga sem conta = erro", () => {
    const semPadrao = ctx({}, { padroes: new Map() });
    expect(erros(linha({ data_do_pagamento: "02/12/2026" }, semPadrao))[0]).toMatch(/^conta_de_pagamento: a despesa já paga precisa da conta/);
    expect(linha({ data_do_pagamento: "02/12/2026" }).ok).toBe(true);
  });
});

describe("despesas: a chave (não lança duas vezes)", () => {
  it("o tipo do fornecedor: 11 ou 14 dígitos é documento; o resto é nome", () => {
    expect(tipoDoFornecedor("11.222.333/0001-81")).toEqual({ doc: CNPJ });
    expect(tipoDoFornecedor("529.982.247-25")).toEqual({ doc: "52998224725" });
    expect(tipoDoFornecedor("Posto 24h")).toEqual({ nome: "posto 24h" });
  });

  it("com código: fornecedor + código + vencimento; sem: fornecedor + descrição + vencimento + valor; sem fornecedor, '-'", () => {
    const b = { fornecedorId: "f1", descricao: "Combustível", vencimento: "2026-12-01", valor: 5000 };
    expect(chaveDespesa({ ...b, codigoReferencia: "nf  1" })).toBe("dref:f1|NF 1|2026-12-01");
    expect(chaveDespesa(b)).toBe("desp:f1|combustivel|2026-12-01|500000");
    expect(chaveDespesa({ ...b, fornecedorId: null })).toBe("desp:-|combustivel|2026-12-01|500000");
    const conta = { id: "1", numero: "CP-1", pessoa: "f1", descricao: "Combustível", vencimento: "2026-12-01", vencimentoOriginal: null, valor: 5000, aberto: 0, situacao: "baixada" as const };
    expect(chavesDaContaLida({ ...conta, codigoReferencia: "x" }, CHAVE_DESPESA)).toEqual(["dref:f1|X|2026-12-01", "desp:f1|combustivel|2026-12-01|500000"]);
  });

  it("a que já existe fica de fora na prévia com o número da conta; a repetida na planilha entra com aviso na 2ª (D-71)", () => {
    const existentes = new Map([["desp:f1|compra de gas refrigerante|2026-12-01|68714", "cp-9"]]);
    expect(fora(linha({}, ctx({ existentes })))).toEqual(["Já lançada: CP-0009 (mesmo fornecedor, descrição, vencimento e valor). A planilha só lança despesas novas: para mudar essa, use Editar na lista."]);
    const cab = ["fornecedor", "descricao", "valor", "vencimento", "categoria"];
    const a = analisar([cab, ["", "Tarifa", "10", "05/12/2026", "Combustíveis"], ["", "TARIFA", "10,00", "2026-12-05", "Combustíveis"]], D, ctx());
    expect(a.resumo).toMatchObject({ total: 2, criar: 2, atualizar: 0, erros: 0, avisos: 1 });
    expect(a.linhas.map((l) => l.avisos ?? [])).toEqual([[], ["Igual à linha 2: entra também. Se é repetição, apague esta linha."]]);
  });
});

describe("despesas: a planilha modelo do Conta Azul", () => {
  // As colunas do modelo de lançamentos do CA (ajuda.contaazul.com, "Lançamentos financeiros: como preencher a planilha
  // modelo?"), na ordem do artigo; a saída vem com o sinal de menos
  const CAB_CA = ["Data de Competência", "Data de Vencimento", "Data de Pagamento", "Valor", "Categoria", "Descrição", "Cliente/Fornecedor", "CNPJ/CPF Cliente/Fornecedor", "Centro de custo", "Observações"];

  it("a planilha do CA entra sem renomear colunas: o sinal de menos some, o CNPJ acha o fornecedor e a data de pagamento paga", () => {
    const a = analisar([CAB_CA, ["01/12/2026", "05/12/2026", "05/12/2026", "-154,00", "Combustíveis", "Abastecimento da van", "Clima Rio", "11.222.333/0001-81", "Obras", "Nota 88"]], D, ctx());
    expect(a.linhas[0].erros).toEqual([]);
    expect(a.resumo).toMatchObject({ total: 1, criar: 1, erros: 0 });
    const r = linha({ valor: "-154,00", data_do_pagamento: "05/12/2026" });
    expect(r.ok && r.dados).toMatchObject({ valor: 154, fornecedorId: "f1", dataPagamento: "2026-12-05", contaBancariaId: "cb-1" });
  });

  it("como no CA, a data de pagamento não pode ser futura", () => {
    expect(erros(linha({ data_do_pagamento: "31/12/2099" }))).toEqual(["data_do_pagamento: não pode ser uma data futura (o que ainda não foi pago fica sem esta data)."]);
  });
});

describe("despesas: desfazer", () => {
  it("sem movimento = pode sair; com movimento diz o porquê", () => {
    const ok = { status: "PENDENTE", pagamentosDeFora: 0 };
    expect(motivosDaDespesaImportada(ok)).toEqual([]);
    expect(motivosDaDespesaImportada({ ...ok, status: "PAGO_TOTAL" })).toEqual([]); // o pagamento da própria planilha não conta
    expect(motivosDaDespesaImportada({ ...ok, pagamentosDeFora: 1 })).toEqual(["pagamentos depois da importação: 1"]);
    expect(motivosDaDespesaImportada({ ...ok, agendadoEm: new Date() })).toEqual(["pagamento agendado"]);
    expect(motivosDaDespesaImportada({ ...ok, linhaDigitavel: "1".repeat(47) })).toEqual(["boleto informado"]);
    expect(motivosDaDespesaImportada({ ...ok, status: "CANCELADO" })).toEqual(["cancelada depois da importação"]);
  });
});
