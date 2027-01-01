/** Importar receitas e despesas numa planilha só: as regras puras (o lado de cada linha, o que não existe e a leitura) */
import { describe, expect, it } from "vitest";
import { emissaoNoLugarDaCompetencia } from "@/lib/importacao/competencia-emissao";
import { analisar, type ContextoImportacao } from "@/lib/importacao/motor";
import {
  COLUNAS_LANCAMENTOS, COLUNAS_LIDAS_LANCAMENTOS, comNovos, defLancamentos, ehVirtual, erroDaPessoa, escolhidos, inexistentesDaPlanilha, leituraSugerida, lerCriar, pessoaDaLinha, tipoDaLinha, totaisDaPlanilha,
  type ContextosLancamentos, type Leitura,
} from "@/lib/importacao/lancamentos";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { loteDeContas } from "@/lib/importacao/lotes-regras";

const CNPJ_A = "11222333000181", CNPJ_X = "45723174000110";
const lado = (o: Partial<ContextoImportacao>): ContextoImportacao => ({ existentes: new Map(), refs: {}, mapas: {}, podeAtualizar: false, ...o });
const ctx = (): ContextosLancamentos => ({
  receitas: lado({
    refs: { categoria: [{ valor: "catR", rotulo: "Receitas de Serviços" }], centro_de_custo: [{ valor: "cc1", rotulo: "Obras" }], conta_de_recebimento: [{ valor: "cb1", rotulo: "Banco" }] },
    mapas: { clientes: new Map([[CNPJ_A, "cA"]]), nomesClientes: new Map([["cA", "Clínica Alfa"]]), clientesNome: new Map([["clinica alfa", CNPJ_A]]), clientesNomeAmbiguos: new Map([["posto dois", "2"]]) },
  }),
  despesas: lado({
    refs: { categoria: [{ valor: "catD", rotulo: "Combustível" }], centro_de_custo: [{ valor: "cc1", rotulo: "Obras" }], conta_de_pagamento: [{ valor: "cb1", rotulo: "Banco" }] },
    mapas: { fornecedoresDoc: new Map(), fornecedoresNome: new Map([["posto beta", "fB"]]), fornecedoresSemDoc: new Map([["posto beta", "fB"]]), nomesFornecedores: new Map([["fB", "Posto Beta"]]) },
  }),
});
const CAB = ["vencimento", "valor", "categoria", "descricao", "cliente_ou_fornecedor", "cnpj_cpf", "centro_de_custo", "conta_financeira"];
const tab = (...ls: (string | number)[][]) => [CAB, ...ls.map((l) => CAB.map((_, i) => l[i] ?? ""))];
const ler = (t: (string | number)[][], c = ctx(), leitura: Leitura = "SINAL", conta: string | null = "cb1") => analisar(t, defLancamentos(leitura, c, conta), lado({}));
const RECEITA = ["10/01/2027", "1.250,37", "Receitas de Serviços", "Manutenção", "Clínica Alfa"], DESPESA = ["15/01/2027", "-154,19", "Combustível", "Diesel", "Posto Beta"];

describe("o lado de cada linha", () => {
  it("positivo é receita, negativo é despesa; a planilha pode ser de um lado só", () => {
    expect(tipoDaLinha("1.250,00", "SINAL")).toBe("RECEITA");
    expect(tipoDaLinha("-154,00", "SINAL")).toBe("DESPESA");
    expect(tipoDaLinha(-3, "RECEITAS")).toBe("RECEITA");
    expect(tipoDaLinha(3, "DESPESAS")).toBe("DESPESA");
  });
  it("a planilha antiga de despesas, sem nenhum negativo, é lida como só despesas; com o sinal, pelo sinal", () => {
    expect(leituraSugerida(["fornecedor", "valor"], ["10,00", 5])).toBe("DESPESAS");
    expect(leituraSugerida(["fornecedor", "valor"], ["-10,00", 5])).toBe("SINAL");
    expect(leituraSugerida(["cliente_ou_fornecedor", "valor"], [10])).toBe("SINAL");
  });
  it("receita e despesa na mesma planilha, cada uma pela regra dela, com o total em centavos", () => {
    const a = ler(tab(RECEITA, DESPESA));
    expect(a.linhas.map((l) => [l.status, l.erros])).toEqual([["criar", []], ["criar", []]]);
    expect(a.linhas.map((l) => [l.dados!.tipo, l.dados!.valor, l.dados!.categoriaId])).toEqual([["RECEITA", 1250.37, "catR"], ["DESPESA", 154.19, "catD"]]);
    expect(totaisDaPlanilha(a.linhas)).toEqual({ RECEITA: { quantidade: 1, valor: 1250.37, baixados: 0 }, DESPESA: { quantidade: 1, valor: 154.19, baixados: 0 } });
  });
  it("quem não lança um lado vê a linha dele fora, com o motivo", () => {
    const a = ler(tab(RECEITA, DESPESA), { despesas: ctx().despesas });
    expect(a.linhas.map((l) => l.status)).toEqual(["erro", "criar"]);
    expect(a.linhas[0].erros).toEqual(["Seu perfil não lança contas a receber: esta linha fica de fora."]);
  });
  it("a conta da tela vale para a planilha inteira; a linha com a própria conta fica com a dela; a já paga sem conta nenhuma é erro com o nome da coluna", () => {
    const c = ctx(); for (const x of [c.receitas!, c.despesas!]) for (const k of ["conta_de_recebimento", "conta_de_pagamento"]) if (x.refs[k]) x.refs[k].push({ valor: "cb2", rotulo: "Caixa" });
    const a = ler(tab([...RECEITA, "", "", "Caixa"], DESPESA), c);
    expect(a.linhas.map((l) => l.dados!.contaBancariaId)).toEqual(["cb2", "cb1"]);
    const paga = [[...CAB, "data_da_baixa"], [...RECEITA, "", "", "", "05/01/2026"], [...DESPESA, "", "", "", "05/01/2026"]];
    for (const l of ler(paga, ctx(), "SINAL", null).linhas) expect(l.erros.join()).toMatch(/^conta_financeira: .*escolha a conta na tela/);
  });
});

describe("a pessoa da linha", () => {
  it("nome, documento, ou o documento escrito na coluna do nome", () => {
    expect(pessoaDaLinha("Clínica", "11.222.333/0001-81")).toEqual({ nome: "Clínica", doc: CNPJ_A });
    expect(pessoaDaLinha("11.222.333/0001-81", null)).toEqual({ doc: CNPJ_A });
    expect(pessoaDaLinha("Clínica", "123")).toEqual({ nome: "Clínica", docInvalido: "123" });
  });
  it("a receita precisa do cliente; o nome repetido pede o documento; a despesa pode não ter fornecedor", () => {
    const sem = (l: string[]) => [...l.slice(0, 4), ""];
    expect(ler(tab(sem(RECEITA))).linhas[0].erros).toEqual(["cliente_ou_fornecedor: a receita precisa do cliente."]);
    expect(ler(tab([...RECEITA.slice(0, 4), "Posto Dois"])).linhas[0].erros).toEqual(["cliente_ou_fornecedor: há mais de um cliente com o nome “Posto Dois”. Preencha o cnpj_cpf."]);
    expect(ler(tab(sem(DESPESA))).linhas[0].status).toBe("criar");
  });
});

describe("o que a planilha cita e não existe", () => {
  const t = tab(
    ["10/01/2027", "100", "Instalações", "Split", "Mercado Novo", "", "Obra Sul"], ["11/01/2027", "200", "INSTALACOES", "Split 2", "Mercado Novo", CNPJ_X, "Obra Sul"],
    ["12/01/2027", "-30", "Instalações", "Mão de obra", "Zeca Frio"], ["13/01/2027", "50", "Receitas de Serviços", "Visita", "", "390.533.447-05"], DESPESA,
  );
  const faltam = inexistentesDaPlanilha(ler(t).linhas, "SINAL", ctx());
  it("cada nome uma vez, com quantas linhas usam; a categoria é de cada lado; o documento de uma linha vale para as outras do mesmo nome", () => {
    expect(faltam.categorias.map((c) => [c.tipo, c.nome, c.linhas])).toEqual([["RECEITA", "Instalações", 2], ["DESPESA", "Instalações", 1]]);
    expect(faltam.centros).toEqual([{ chave: "obra sul", nome: "Obra Sul", linhas: 2 }]);
    expect(faltam.pessoas.map((p) => [p.tipo, p.nome, p.documento, p.linhas])).toEqual([["RECEITA", null, "39053344705", 1], ["RECEITA", "Mercado Novo", CNPJ_X, 2], ["DESPESA", "Zeca Frio", null, 1]]);
  });
  it("marcados, contam como se existissem; desmarcados, a linha fica de fora", () => {
    const criar = { categorias: faltam.categorias.map((c) => c.chave), centros: ["obra sul"], pessoas: faltam.pessoas.map((p) => ({ chave: p.chave, nome: "Dona Lúcia" })) };
    const novos = escolhidos(faltam, criar);
    const a = ler(t, comNovos(ctx(), novos));
    expect(a.linhas.map((l) => l.erros)).toEqual([[], [], [], [], []]);
    expect([a.linhas[0].dados!.categoriaId, a.linhas[0].dados!.clienteId, a.linhas[2].dados!.fornecedorId].every(ehVirtual)).toBe(true);
    // A linha só com o nome e a linha com o documento são do mesmo cliente
    expect(a.linhas[0].dados!.clienteId).toBe(a.linhas[1].dados!.clienteId);
    const b = ler(t, comNovos(ctx(), escolhidos(faltam, { ...criar, centros: [] })));
    expect(b.linhas.map((l) => l.status)).toEqual(["erro", "erro", "criar", "criar", "criar"]);
  });
  it("o que falta para criar: o cliente precisa do CNPJ ou CPF; o fornecedor, só do nome", () => {
    expect(erroDaPessoa("RECEITA", "Ana", null)).toBe("Falta o CNPJ ou CPF.");
    expect(erroDaPessoa("RECEITA", "", CNPJ_A)).toBe("Falta o nome.");
    expect(erroDaPessoa("DESPESA", "Ana", null)).toBeNull();
    expect(escolhidos(faltam, { categorias: [], centros: [], pessoas: [{ chave: "RECEITA|39053344705" }] }).pessoas).toEqual([]);
  });
  it("o que vem torto da tela é ignorado", () => {
    expect(lerCriar("{")).toEqual({ categorias: [], centros: [], pessoas: [] });
    expect(lerCriar('{"categorias":[1,"a"],"pessoas":[{"chave":"x","nome":" Ana "},{"nome":"y"},null]}')).toEqual({ categorias: ["a"], centros: [], pessoas: [{ chave: "x", nome: "Ana" }] });
  });
});

it("a planilha antiga entra sem mudar nada: as colunas das duas são apelidos desta", () => {
  const a = analisar([["fornecedor", "descricao", "valor", "vencimento", "categoria", "conta_de_pagamento"], ["Posto Beta", "Diesel", "50", "10/01/2027", "Combustível", "Banco"]], defLancamentos("DESPESAS", ctx()), lado({}));
  expect(a.linhas[0]).toMatchObject({ status: "criar", dados: { tipo: "DESPESA", fornecedorId: "fB", valor: 50 } });
  expect(a.colunasIgnoradas).toEqual([]);
  expect(new Set(COLUNAS_LANCAMENTOS.flatMap((c) => [c.titulo, ...(c.apelidos ?? [])])).size).toBe(COLUNAS_LANCAMENTOS.flatMap((c) => [c.titulo, ...(c.apelidos ?? [])]).length);
});
it("o cabeçalho que as planilhas de receitas e de despesas entendem também vale na planilha única", () => {
  const entende = new Set(COLUNAS_LIDAS_LANCAMENTOS.flatMap((c) => [c.titulo, ...(c.apelidos ?? [])]));
  for (const e of ["receitas", "despesas"] as const)
    expect([...IMPORTACOES[e].colunas, ...(IMPORTACOES[e].colunasLidas ?? [])].flatMap((c) => [c.titulo, ...(c.apelidos ?? [])]).filter((t) => !entende.has(t))).toEqual([]);
});
it("o desfazer do lote exclui (não apaga), como nas planilhas de um lado só", () => {
  expect([loteDeContas("lancamentos"), loteDeContas("receitas"), loteDeContas("produtos")]).toEqual([true, true, false]);
});

describe("sem coluna de competência, a emissão vale (coordenação, 01/01/2027)", () => {
  const cab = ["Emissão", "vencimento", "valor", "categoria", "descricao", "cliente_ou_fornecedor"];
  const linhas = [["28/12/2026", ...RECEITA], ["15/12/2026", ...DESPESA]];
  const dia = (d: unknown) => String(d).slice(0, 10);
  const competencias = (a: ReturnType<typeof ler>) => a.linhas.map((l) => dia(l.dados!.competencia));
  it("a receita e a despesa entram com a data da emissão; trocada na conferência, volta ao vencimento", () => {
    const a = ler([cab, ...linhas]);
    expect(competencias(a)).toEqual(["2026-12-28", "2026-12-15"]);
    expect(a.colunasIgnoradas).toEqual([]);
    expect(emissaoNoLugarDaCompetencia(a.colunas, COLUNAS_LANCAMENTOS)).toBe("Emissão");
    const b = analisar([cab, ...linhas], defLancamentos("SINAL", ctx(), "cb1"), lado({}), { ...a.colunas.ligadas, data_de_competencia: null });
    expect(competencias(b)).toEqual(["2027-01-10", "2027-01-15"]);
    expect(emissaoNoLugarDaCompetencia(b.colunas, COLUNAS_LANCAMENTOS)).toBe("Emissão");
  });
  it("com a coluna de competência, a emissão não entra, esteja antes ou depois dela", () => {
    for (const t of [[["Emissão", "Competência", ...cab.slice(1)], ["28/12/2026", "01/11/2026", ...RECEITA]], [["Data de competência", "Data de emissão", ...cab.slice(1)], ["01/11/2026", "28/12/2026", ...RECEITA]]]) {
      const a = ler(t);
      expect(competencias(a)).toEqual(["2026-11-01"]);
      expect(emissaoNoLugarDaCompetencia(a.colunas, COLUNAS_LANCAMENTOS)).toBeNull();
    }
  });
  it("sem nenhuma das duas, ou com a emissão vazia, vale o vencimento", () => {
    expect(competencias(ler([cab, ["", ...RECEITA]]))).toEqual(["2027-01-10"]);
    const a = ler(tab(RECEITA));
    expect(competencias(a)).toEqual(["2027-01-10"]);
    expect(emissaoNoLugarDaCompetencia(a.colunas, COLUNAS_LANCAMENTOS)).toBeNull();
  });
});
