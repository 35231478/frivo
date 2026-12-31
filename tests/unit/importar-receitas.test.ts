/**
 * Contas a receber, PR 9 — Importar ▾ › Por planilha manualmente: as regras puras da planilha de receitas.
 *  - colunas: cliente (CNPJ/CPF já cadastrado), descrição, valor (> 0, centavos), vencimento e categoria obrigatórios;
 *  - padrões: competência vazia = o vencimento; conta vazia = a conta padrão; categoria vazia = erro (como na Nova
 *    receita); recebida sem conta = erro;
 *  - categoria/centro/conta pelo nome: ambígua e recusada (grupo, despesa, inativa) dizem o porquê;
 *  - a chave que impede lançar duas vezes (com código: cliente + código + vencimento; sem: cliente + descrição +
 *    vencimento + valor), a repetida na planilha e a que já existe;
 *  - os motivos de o desfazer deixar uma receita importada; o modelo diz que só cria, sem rateio/parcelamento.
 */
import { describe, expect, it } from "vitest";
import { analisar, linhasModelo, type ContextoImportacao } from "@/lib/importacao/motor";
import { ENTIDADES_DA_IMPLANTACAO, ENTIDADES_IMPORTACAO, IMPORTACOES, MODULO_DA_IMPORTACAO, PERMISSOES_IMPORTACAO } from "@/lib/importacao/entidades";
import {
  CHAVE_RECEITA, chaveReceita, lerValorReceita, motivosDaReceitaImportada, MSG_VALOR_NEGATIVO_RECEITA, URL_IMPORTAR_RECEITAS,
} from "@/lib/importacao/receitas";
import { chavesDaContaLida } from "@/lib/importacao/ja-lancada";

const R = IMPORTACOES.receitas;
const CNPJ = "11222333000181";
const CPF = "52998224725";
const ctx = (o: Partial<ContextoImportacao> = {}, mapas: Record<string, Map<string, string>> = {}): ContextoImportacao => ({
  existentes: new Map(),
  podeAtualizar: true,
  refs: {
    categoria: [{ valor: "cat-serv", rotulo: "Receitas de Serviços", aceitos: ["3.1", "3.1 Receitas de Serviços"] }, { valor: "cat-pecas", rotulo: "Venda de peças", aceitos: [] }],
    centro_de_custo: [{ valor: "cc-1", rotulo: "Obras", aceitos: [] }],
    conta_de_recebimento: [{ valor: "cb-1", rotulo: "Banco Fictício", aceitos: [] }, { valor: "cb-2", rotulo: "Caixa", aceitos: [] }],
  },
  mapas: {
    clientes: new Map([[CNPJ, "c1"], [CPF, "c2"]]),
    nomesClientes: new Map([["c1", "Clínica Alfa (fictícia)"], ["c2", "João Fictício"]]),
    padroes: new Map([["conta", "cb-1"]]),
    categoriasAmbiguas: new Map([["manutencao", "Use o código: 3.2 ou 3.3."]]),
    categoriasRecusadas: new Map([["aluguel", "é uma categoria de despesa."], ["receitas", "é um grupo: escolha uma categoria dentro dele."]]),
    contasRecusadas: new Map([["banco antigo", "está inativa."]]),
    ...mapas,
  },
  contas: { porId: new Map([["cr-9", { id: "cr-9", numero: "CR-0009", pessoa: "c1", descricao: "x", vencimento: "2027-01-10", valor: 1, aberto: 0, situacao: "baixada", comCodigo: false }]]), porChave: new Map(), parecidas: new Map(), tiradas: new Map(), semSaldoInicial: new Map() },
  ...o,
});
const COLS = R.colunas.map((c) => c.chave);
const BASE = { cnpj_cpf: "11.222.333/0001-81", descricao: "Manutenção preventiva de janeiro", valor: "1.250,00", vencimento: "10/01/2027", categoria: "Receitas de Serviços" };
const linha = (o: Record<string, string | number | null> = {}, c = ctx()) => R.validar(Object.fromEntries(COLS.map((k) => [k, ({ ...BASE, ...o } as any)[k] ?? null])), c);
const erros = (r: ReturnType<typeof linha>) => (r.ok || r.fora ? [] : r.erros);
const fora = (r: ReturnType<typeof linha>) => (!r.ok && r.fora ? r.erros : []);

describe("receitas: a entidade no motor", () => {
  it("entra na importação (módulo Financeiro, permissão de criar conta a receber), mas não na implantação", () => {
    expect(ENTIDADES_IMPORTACAO).toContain("receitas");
    expect(ENTIDADES_DA_IMPLANTACAO).not.toContain("receitas");
    expect(MODULO_DA_IMPORTACAO.receitas).toBe("financeiro");
    expect(PERMISSOES_IMPORTACAO.receitas.criar).toEqual([["financeiro", "contasReceber"]]);
    expect(URL_IMPORTAR_RECEITAS).toBe("/financeiro/contas-receber/importar");
  });

  it("colunas na ordem do modelo; obrigatórias: cliente, descrição, valor, vencimento e categoria", () => {
    expect(COLS).toEqual(["cnpj_cpf", "descricao", "valor", "vencimento", "data_de_competencia", "categoria", "centro_de_custo", "conta_de_recebimento", "forma_de_pagamento", "codigo_de_referencia", "nsu", "observacao", "data_do_recebimento", "contrato"]);
    expect(R.colunas.filter((c) => c.obrig).map((c) => c.chave)).toEqual(["cnpj_cpf", "descricao", "valor", "vencimento", "categoria"]);
  });

  it("o modelo diz que só cria (a que existe vira erro), sem rateio/parcelamento/repetição, e que nada grava antes da confirmação", () => {
    const m = linhasModelo(R, ctx().refs);
    expect(m.cabecalho[0]).toBe("cnpj_cpf");
    const txt = m.instrucoes.map((l) => l.join(" ")).join("\n");
    expect(txt).toMatch(/A planilha só lança receitas novas/);
    expect(txt).not.toMatch(/ATUALIZADAS/);
    expect(txt).toMatch(/sem rateio, parcelamento ou repetição/);
    expect(txt).toMatch(/não emite boleto nem envia e-mail/);
    expect(txt).toMatch(/Nada é gravado antes da sua confirmação/);
    expect(txt).toMatch(/a importação só cria\./);
    // As opções da planilha: forma de pagamento e as categorias de receita da empresa
    expect(m.instrucoes.find((l) => l[0] === "forma_de_pagamento")![3]).toMatch(/PIX/);
    expect(m.instrucoes.find((l) => l[0] === "categoria")![3]).toBe("Receitas de Serviços, Venda de peças");
  });
});

describe("receitas: valor", () => {
  const ler = (v: string | number | null) => { const e: string[] = []; return { v: lerValorReceita(v, e), e }; };
  it("reais com até duas casas, maior que zero; nunca vira zero", () => {
    expect(ler("1.250,00").v).toBe(1250);
    expect(ler("1250.5").v).toBe(1250.5);
    expect(ler(99.9).v).toBe(99.9);
    expect(ler(1234.5600000001).v).toBe(1234.56); // a célula numérica do Excel
    expect(ler(null).e).toEqual(["valor: obrigatório."]);
    expect(ler("abc").e).toEqual(["valor: “abc” não é um número. Escreva como 1250,00."]);
    expect(ler("10,555").e).toEqual(["valor: use no máximo duas casas decimais (centavos)."]);
    expect(ler("0").e).toEqual(["valor: precisa ser maior que zero."]);
    expect(ler("-5").e).toEqual([MSG_VALOR_NEGATIVO_RECEITA]); // o sinal de menos é a saída do Conta Azul
    expect(ler("10000000000").e[0]).toMatch(/acima do limite/);
  });
});

describe("receitas: a linha", () => {
  it("linha completa: os dados da Nova receita; competência vazia = vencimento; conta vazia = a padrão", () => {
    const r = linha({ forma_de_pagamento: "pix", codigo_de_referencia: " ped-4521 ", observacao: "Contrato antigo" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dados).toEqual({
      clienteId: "c1", descricao: "Manutenção preventiva de janeiro", valor: 1250, vencimento: "2027-01-10", competencia: "2027-01-10",
      categoriaId: "cat-serv", centroCustoId: undefined, contaBancariaId: "cb-1", formaPagamento: "PIX", codigoReferencia: "ped-4521",
      nsu: undefined, observacao: "Contrato antigo", dataRecebimento: undefined,
    });
    expect(r.rotulo.replace(/\s/g, " ")).toBe("Manutenção preventiva de janeiro — Clínica Alfa (fictícia) · R$ 1.250,00 · vence 10/01/2027");
    expect(r.chaves).toEqual(["ref:c1|PED-4521|2027-01-10"]);
  });

  it("competência, centro, conta e categoria pelo código; recebida com data", () => {
    const r = linha({ cnpj_cpf: "529.982.247-25", data_de_competencia: "01/12/2026", categoria: "3.1", centro_de_custo: "obras", conta_de_recebimento: "CAIXA", data_do_recebimento: "05/12/2026", forma_de_pagamento: "transferência bancária" });
    expect(r.ok && r.dados).toMatchObject({ clienteId: "c2", competencia: "2026-12-01", categoriaId: "cat-serv", centroCustoId: "cc-1", contaBancariaId: "cb-2", dataRecebimento: "2026-12-05", formaPagamento: "TRANSFERENCIA" });
  });

  it("obrigatórias vazias e valores inválidos viram erro na linha", () => {
    expect(erros(linha({ cnpj_cpf: null, descricao: null, valor: null, vencimento: null, categoria: null }))).toEqual([
      "cnpj_cpf: obrigatório.", "descricao: obrigatória.", "valor: obrigatório.", "vencimento: obrigatório.", "categoria: obrigatória (como na Nova receita).",
    ]);
    expect(erros(linha({ vencimento: "31/02/2027" }))[0]).toMatch(/^vencimento:/);
    expect(erros(linha({ forma_de_pagamento: "fiado" }))[0]).toMatch(/^forma_de_pagamento “fiado” não existe/);
    expect(erros(linha({ descricao: "x".repeat(501) }))).toEqual(["descricao: no máximo 500 caracteres."]);
    expect(erros(linha({ codigo_de_referencia: "x".repeat(61) }))).toEqual(["codigo_de_referencia: no máximo 60 caracteres."]);
  });

  it("cliente que não está nesta empresa (nem de outra) = erro: cadastre antes", () => {
    expect(erros(linha({ cnpj_cpf: "45.723.174/0001-10" }))).toEqual(["cnpj_cpf: nenhum cliente com o CNPJ 45.723.174/0001-10 nesta empresa. Cadastre o cliente antes."]);
  });

  it("categoria, centro e conta pelo nome: inexistente, ambígua e recusada dizem o porquê", () => {
    expect(erros(linha({ categoria: "Aluguel" }))).toEqual(["categoria: “Aluguel” é uma categoria de despesa."]);
    expect(erros(linha({ categoria: "Receitas" }))).toEqual(["categoria: “Receitas” é um grupo: escolha uma categoria dentro dele."]);
    expect(erros(linha({ categoria: "Manutenção" }))).toEqual(["categoria: há mais de uma com o nome “Manutenção”. Use o código: 3.2 ou 3.3."]);
    expect(erros(linha({ categoria: "Inexistente" }))[0]).toMatch(/^categoria “Inexistente” não existe/);
    expect(erros(linha({ conta_de_recebimento: "Banco antigo" }))).toEqual(["conta_de_recebimento: “Banco antigo” está inativa."]);
    expect(erros(linha({ centro_de_custo: "Sem nome" }))[0]).toMatch(/^centro_de_custo “Sem nome” não existe/);
  });

  it("sem conta padrão: a conta fica vazia; recebida sem conta = erro", () => {
    const semPadrao = ctx({}, { padroes: new Map() });
    const r = linha({}, semPadrao);
    expect(r.ok && r.dados.contaBancariaId).toBeUndefined();
    expect(erros(linha({ data_do_recebimento: "05/12/2026" }, semPadrao))[0]).toMatch(/^conta_de_recebimento: a receita já recebida precisa da conta/);
    // Com a padrão, a recebida usa a padrão
    expect(linha({ data_do_recebimento: "05/12/2026" }).ok).toBe(true);
  });
});

describe("receitas: a chave (não lança duas vezes)", () => {
  it("com código: cliente + código (sem maiúsculas/espaços) + vencimento; sem código: cliente + descrição + vencimento + valor", () => {
    const b = { clienteId: "c1", descricao: "Manutenção Preventiva", vencimento: "2027-01-10", valor: 1250 };
    expect(chaveReceita({ ...b, codigoReferencia: "  ped  4521 " })).toBe("ref:c1|PED 4521|2027-01-10");
    expect(chaveReceita(b)).toBe("rec:c1|manutencao preventiva|2027-01-10|125000");
    expect(chaveReceita({ ...b, descricao: "MANUTENÇÃO preventiva" })).toBe(chaveReceita(b));
    expect(chaveReceita({ ...b, valor: 1250.01 })).not.toBe(chaveReceita(b));
    expect(chaveReceita({ ...b, vencimento: "2027-02-10" })).not.toBe(chaveReceita(b));
    // Duas parcelas do mesmo pedido (vencimentos diferentes) entram
    expect(chaveReceita({ ...b, codigoReferencia: "P1" })).not.toBe(chaveReceita({ ...b, codigoReferencia: "P1", vencimento: "2027-02-10" }));
  });

  it("a conta que já existe tem a chave sem código sempre e a com código quando tem; vale também o vencimento original", () => {
    const c = { id: "1", numero: "CR-1", pessoa: "c1", descricao: "Visita", valor: 300, aberto: 300, codigoReferencia: null, vencimento: "2027-03-05", vencimentoOriginal: null, situacao: "aberta" as const };
    expect(chavesDaContaLida(c, CHAVE_RECEITA)).toEqual(["rec:c1|visita|2027-03-05|30000"]);
    expect(chavesDaContaLida({ ...c, codigoReferencia: "os-77" }, CHAVE_RECEITA)).toEqual(["ref:c1|OS-77|2027-03-05", "rec:c1|visita|2027-03-05|30000"]);
    expect(chavesDaContaLida({ ...c, vencimento: "2027-04-01", vencimentoOriginal: "2027-03-05" }, CHAVE_RECEITA)).toContain("rec:c1|visita|2027-03-05|30000");
  });

  it("a que já existe fica de fora na prévia (não atualiza) com o número da conta; a de outro cliente não", () => {
    const existentes = new Map([["rec:c1|manutencao preventiva de janeiro|2027-01-10|125000", "cr-9"]]);
    expect(fora(linha({}, ctx({ existentes })))).toEqual(["Já lançada: CR-0009 (mesmo cliente, descrição, vencimento e valor). A planilha só lança receitas novas: para mudar essa, use Editar na lista."]);
    expect(linha({ cnpj_cpf: CPF }, ctx({ existentes })).ok).toBe(true);
    const comCodigo = new Map([["ref:c1|PED-1|2027-01-10", "cr-9"]]);
    expect(fora(linha({ codigo_de_referencia: "ped-1", descricao: "Outra descrição" }, ctx({ existentes: comCodigo })))[0]).toMatch(/^Já lançada: CR-0009 \(mesmo cliente, código de referência e vencimento\)/);
  });

  it("na planilha: a repetida entra com aviso na 2ª (D-71); todas entram para criar (nunca atualizar)", () => {
    const cab = ["cnpj_cpf", "descricao", "valor", "vencimento", "categoria"];
    const a = analisar([
      cab,
      [CNPJ, "Visita técnica", "300", "05/03/2027", "Receitas de Serviços"],
      [CNPJ, "VISITA TÉCNICA", "300,00", "2027-03-05", "Receitas de Serviços"],
      [CNPJ, "Visita técnica", "300", "05/04/2027", "Receitas de Serviços"],
    ], R, ctx());
    expect(a.resumo).toMatchObject({ total: 3, criar: 3, atualizar: 0, erros: 0, avisos: 1 });
    expect(a.linhas.map((l) => l.avisos ?? [])).toEqual([[], ["Igual à linha 2: entra também. Se é repetição, apague esta linha."], []]);
  });
});

describe("receitas: a planilha modelo do Conta Azul", () => {
  // As colunas do modelo de lançamentos do CA (ajuda.contaazul.com), na ordem do artigo
  const CAB_CA = ["Data de Competência", "Data de Vencimento", "Data de Pagamento", "Valor", "Categoria", "Descrição", "Cliente/Fornecedor", "CNPJ/CPF Cliente/Fornecedor", "Centro de custo", "Observações"];

  it("a planilha do CA entra sem renomear colunas: o CNPJ acha o cliente e a data de pagamento vira o recebimento", () => {
    const a = analisar([CAB_CA, ["01/12/2026", "05/12/2026", "05/12/2026", "1.250,00", "Receitas de Serviços", "Manutenção de dezembro", "Hospital", "11.222.333/0001-81", "", "Contrato 12"]], R, ctx());
    expect(a.linhas[0].erros).toEqual([]);
    expect(a.resumo).toMatchObject({ total: 1, criar: 1, erros: 0 });
  });

  it("a linha com o sinal de menos é uma saída: vai para as despesas; e a data do recebimento não pode ser futura", () => {
    expect(erros(linha({ valor: "-154,00" }))).toEqual(["valor: o sinal de menos marca uma saída (como na planilha do Conta Azul): importe essa linha nas despesas."]);
    expect(erros(linha({ data_do_recebimento: "31/12/2099" }))).toEqual(["data_do_recebimento: não pode ser uma data futura (o que ainda não foi pago fica sem esta data)."]);
  });
});

describe("receitas: desfazer", () => {
  const ok = { status: "A_RECEBER", recebimentosDeFora: 0 };
  it("sem movimento = pode sair; com movimento diz o porquê", () => {
    expect(motivosDaReceitaImportada(ok)).toEqual([]);
    expect(motivosDaReceitaImportada({ ...ok, status: "RECEBIDO" })).toEqual([]); // o recebimento da própria planilha não conta
    expect(motivosDaReceitaImportada({ ...ok, recebimentosDeFora: 2 })).toEqual(["recebimentos depois da importação: 2"]);
    expect(motivosDaReceitaImportada({ ...ok, boletoId: "b1" })).toEqual(["boleto emitido"]);
    expect(motivosDaReceitaImportada({ ...ok, status: "PERDA", perdaEm: new Date() })).toEqual(["marcada como perda"]);
    expect(motivosDaReceitaImportada({ ...ok, status: "RENEGOCIADO", renegociadaEmId: "r1" })).toEqual(["renegociada"]);
    expect(motivosDaReceitaImportada({ ...ok, status: "CANCELADO" })).toEqual(["cancelada depois da importação"]);
  });
});
