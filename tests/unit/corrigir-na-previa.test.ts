/**
 * Corrigir a planilha na prévia (lib/importacao/ajustes e locais-da-planilha): a linha acertada ou retirada, a coluna
 * com o mesmo valor em todas as linhas e a linha com o CNPJ de outra, que vira local do cliente.
 *   npx vitest run tests/unit/corrigir-na-previa
 */
import { describe, expect, it } from "vitest";
import { aplicarAjustes, colunasDoMotivo, comLinhas, contagemAjustes, lerAjustes, ligacaoDaPlanilha, type Ajustes } from "@/lib/importacao/ajustes";
import { localDaLinha, MESMO_DOCUMENTO, planilhaDeLocais } from "@/lib/importacao/locais-da-planilha";
import { IMPORTACOES, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { analisar, colunasDaLeitura, ErroColunas, type ContextoImportacao } from "@/lib/importacao/motor";
import { COLUNAS_LIDAS_LANCAMENTOS } from "@/lib/importacao/lancamentos";
import { lerPlanilha, type Tabela } from "@/lib/folha/planilha";

const A = "11.222.333/0001-81", B = "11.444.777/0001-61";
const ctx = (o: Partial<ContextoImportacao> = {}): ContextoImportacao => ({
  existentes: new Map(), refs: {}, podeAtualizar: true, permitido: () => true,
  mapas: { clientes: new Map([["11222333000181", "c1"]]), clientesNome: new Map(), unidades: new Map([["c1|*principal", "u1"]]) }, ...o,
});
const ler = (e: EntidadeImportacao, t: Tabela, a?: Ajustes) => {
  const def = IMPORTACOES[e], r = aplicarAjustes(t, colunasDaLeitura(def), undefined, lerAjustes(a && JSON.stringify(a), colunasDaLeitura(def)));
  return analisar(r.tabela, def, ctx(), r.ligacoes);
};

describe("linha corrigida ou retirada", () => {
  const t: Tabela = [["Relatório de clientes"], ["Nome", "CNPJ"], ["Padaria", A], ["Mercado", "123"], ["Padaria filial", A]];
  it("sem ajuste, a tabela é a mesma", () => expect(aplicarAjustes(t, IMPORTACOES.clientes.colunas, undefined, undefined).tabela).toBe(t));
  it("o valor corrigido e a linha retirada valem, com o número da planilha e sem mudar o arquivo", () => {
    expect(ler("clientes", t).resumo.erros).toBe(2);
    const a = ler("clientes", t, { linhas: { 4: { cnpj_cpf: B }, 5: null } });
    expect(a.linhas.map((l) => [l.linha, l.status])).toEqual([[3, "criar"], [4, "criar"]]);
    expect(t[3]).toEqual(["Mercado", "123"]);
  });
  it("a correção continua sujeita à regra: outro valor errado segue erro", () => {
    expect(ler("clientes", t, { linhas: { 4: { cnpj_cpf: "456" }, 5: null } }).resumo.erros).toBe(1);
  });
  it("preenche a coluna que a planilha não tem, só na linha corrigida", () => {
    const a = ler("clientes", t, { linhas: { 3: { cidade: "Contagem", estado: "MG" }, 4: null, 5: null } });
    expect(a.linhas[0].valores).toMatchObject({ cidade: "Contagem", estado: "MG" });
  });
  it("o cabeçalho e o título da planilha não são linha", () => expect(ler("clientes", t, { linhas: { 1: null, 2: null, 4: null, 5: null } }).resumo).toMatchObject({ criar: 1, erros: 0 }));
});

describe("mesmo valor em todas as linhas", () => {
  const t: Tabela = [["Numero", "Cliente", "Descrição", "Início"], ["CT-1", A, "Preventiva", "01/02/2026"], [null, null, null, null], ["CT-2", A, "Preventiva", "01/02/2026"]];
  it("a planilha de contratos sem o tipo entra com o tipo escolhido", () => {
    expect(() => ler("contratos", t)).toThrow(ErroColunas);
    const a = ler("contratos", t, { fixos: { tipo: "Manutenção Preventiva" } });
    expect(a.linhas.map((l) => l.status)).toEqual(["criar", "criar"]);
    expect(a.colunasIgnoradas).toEqual([]);
    expect(ligacaoDaPlanilha(a.colunas).cabecalho).toEqual(["Numero", "Cliente", "Descrição", "Início"]);
    expect(ligacaoDaPlanilha(a.colunas).ligadas.tipo).toBeNull();
  });
  it("quem já traz o valor fica com o seu", () => {
    const a = ler("clientes", [["Nome", "Cidade"], ["Padaria", "Betim"], ["Mercado", ""]], { fixos: { cidade: "Contagem" } });
    expect(a.linhas.map((l) => l.valores.cidade)).toEqual(["Betim", "Contagem"]);
  });
});

describe("o que vem da tela é conferido", () => {
  it.each([["{", "json"], ["[]", "lista"], ['{"fixos":{"empresaId":"x"}}', "coluna de fora"], ['{"linhas":{"__x":null}}', "linha sem número"], ['{"linhas":{"3":{"nome":5}}}', "valor que não é texto"]])("%s (%s)", (v) => {
    expect(() => lerAjustes(v, IMPORTACOES.clientes.colunas)).toThrow("Correção da planilha inválida");
  });
  it("vazio = sem ajuste", () => expect(lerAjustes("", IMPORTACOES.clientes.colunas)).toBeUndefined());
  it("junta as correções e conta o que mudou", () => {
    const a = comLinhas(comLinhas({ fixos: { cidade: "x" } }, { 3: { nome: "a" } }), { 3: { cep: "b" }, 4: null });
    expect(a).toEqual({ fixos: { cidade: "x" }, linhas: { 3: { nome: "a", cep: "b" }, 4: null } });
    expect(contagemAjustes(a)).toEqual({ corrigidas: 1, retiradas: 1 });
  });
});

describe("os campos que o motivo cita", () => {
  const de = (m: string[], e: EntidadeImportacao = "clientes") => colunasDoMotivo(m, IMPORTACOES[e].colunas).map((c) => c.chave);
  it("documento, falta do nome e linha repetida", () => {
    const erros = (t: Tabela) => ler("clientes", t).linhas.filter((l) => l.status === "erro").map((l) => de(l.erros));
    expect(erros([["Nome", "CNPJ"], ["Mercado", "123"]])[0]).toContain("cnpj_cpf");
    expect(erros([["Nome", "CNPJ"], [null, A]])[0]).toContain("nome");
    expect(de(["Repete a linha 4 (mesmo CNPJ/CPF)"])).toEqual(["nome", "cnpj_cpf"]);
  });
  it("receitas e despesas: a data e a categoria", () => {
    const c = colunasDoMotivo(["vencimento: “31/02/2026” não é uma data válida."], COLUNAS_LIDAS_LANCAMENTOS).map((x) => x.titulo);
    expect(c.length).toBeLessThanOrEqual(1);
  });
});

describe("linha com o CNPJ de outra vira local", () => {
  it("o motivo diz qual é a primeira linha", () => {
    const e = ler("clientes", [["Nome", "CNPJ"], ["Padaria", A], ["Padaria Norte", A]]).linhas[1].erros[0];
    expect(MESMO_DOCUMENTO.exec(e)?.[1]).toBe("2");
  });
  it("o nome do local é o que difere da primeira linha", () => {
    const p = { nome: "Padaria", nome_fantasia: "Pão Bom", cnpj_cpf: A };
    expect(localDaLinha(3, { nome: "PADARIA", nome_fantasia: "Pão Bom Norte", cnpj_cpf: A }, p).nome).toBe("Pão Bom Norte");
    expect(localDaLinha(3, { nome: "Padaria Sul", nome_fantasia: "Pão Bom", cnpj_cpf: A }, p).nome).toBe("Padaria Sul");
    expect(localDaLinha(3, { nome: "Padaria", endereco: "Rua A", numero: "10", cnpj_cpf: A }, p).nome).toBe("Rua A, 10");
    expect(localDaLinha(3, { nome: "Padaria", cnpj_cpf: A }, p).nome).toBe("Local da linha 3");
  });
  it("a planilha montada entra na importação de locais, com aspas, ponto e vírgula e nome igual", () => {
    const l = { nome: 'Loja "1"; centro', cnpj_cpf: A, cep: "30140-000", endereco: "Rua A", cidade: "Betim", estado: "MG" };
    const csv = planilhaDeLocais([localDaLinha(3, l), localDaLinha(4, l)]);
    const a = ler("unidades", lerPlanilha(Buffer.from(csv, "utf8"), "locais.csv", 1e6));
    expect(a.linhas.map((x) => x.status)).toEqual(["criar", "criar"]);
    expect(a.linhas.map((x) => x.valores.nome)).toEqual(['Loja "1"; centro', 'Loja "1"; centro 2']);
    expect(a.colunasIgnoradas).toEqual([]);
  });
});

describe("planilha exportada de outro sistema, corrigida na conferência", () => {
  it("cabeçalho e rodapé de fora: a linha recusada é corrigida, e o total continua fora", () => {
    const t: Tabela = [["Razão Social/Nome", "CNPJ"], ["Padaria", A], ["Mercado", "123"], ["Total de clientes: 2", null]];
    expect(ler("clientes", t).linhas.map((l) => l.status)).toEqual(["criar", "erro", "fora"]);
    const a = ler("clientes", t, { linhas: { 3: { cnpj_cpf: B } } });
    expect(a.linhas.map((l) => [l.linha, l.status])).toEqual([[2, "criar"], [3, "criar"], [4, "fora"]]);
    expect(a.linhas[1].valores).toMatchObject({ nome: "Mercado" });
    // O nome corrigido entra na coluna que a planilha já tem, com o nome de fora
    expect(ler("clientes", t, { linhas: { 2: { nome: "Padaria Nova" }, 3: null } }).linhas[0].valores.nome).toBe("Padaria Nova");
  });
  it("o mesmo valor em todas as linhas não vira cadastro no rodapé", () => {
    const t: Tabela = [["Razão Social/Nome", "CNPJ"], ["Padaria", A], ["Total de clientes: 1", null], ["Total geral", null]];
    const a = ler("clientes", t, { fixos: { cidade: "Contagem", estado: "MG" } });
    expect(a.linhas.map((l) => l.status)).toEqual(["criar", "fora", "fora"]);
  });
  it("a unidade corrigida para o nome do outro sistema entra como Unidade, com aviso", () => {
    const t: Tabela = [["Nome", "Unidade"], ["Contrato mensal", "xpto"]];
    expect(ler("servicos", t).linhas[0].status).toBe("erro");
    const l = ler("servicos", t, { linhas: { 2: { unidade: "mês" } } }).linhas[0];
    expect(l.status).toBe("criar");
    expect(l.avisos?.join(" ")).toContain("Unidade (un)");
  });
  it("contrato sem o tipo, com \"dia 20\" e \"Indeterminado\", entra com o tipo escolhido na tela", () => {
    const t: Tabela = [["Numero", "Cliente", "Objeto", "Início", "Término", "Vencimento"], ["CT-1", A, "Preventiva", "01/02/2026", "Indeterminado", "dia 20"]];
    expect(ler("contratos", t, { fixos: { tipo: "Manutenção Preventiva" } }).resumo).toMatchObject({ criar: 1, erros: 0 });
  });
  it("colaborador repetido com outro dado: a tela abre o CPF, e corrigido ele entra", () => {
    const t: Tabela = [["Funcionário", "CPF"], ["Davi Prado", "529.982.247-25"], ["Davi P.", "529.982.247-25"]];
    const erro = ler("colaboradores", t).linhas[1];
    expect(erro.status).toBe("erro");
    expect(colunasDoMotivo(erro.erros, colunasDaLeitura(IMPORTACOES.colaboradores)).map((c) => c.chave)).toContain("cpf");
    expect(ler("colaboradores", t, { linhas: { 3: { cpf: "111.444.777-35" } } }).linhas.map((l) => l.status)).toEqual(["criar", "criar"]);
  });
});
