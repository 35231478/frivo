/**
 * Virada (ensaio de fevereiro): a planilha que o sistema anterior exporta entra como veio. Telefone comercial e celular,
 * CEP sem o zero, dois e-mails na célula, estado por extenso, linha copiada, acento quebrado, inativo e o saldo do estoque.
 */
import { describe, expect, it } from "vitest";
import { consertarAcento } from "@/lib/importacao/acento";
import { montarEtapas, type Contagens } from "@/lib/implantacao/etapas";
import { APELIDOS_TIPO_EQUIPAMENTO, IMPORTACOES } from "@/lib/importacao/entidades";
import { analisar, chaveNome, type ContextoImportacao } from "@/lib/importacao/motor";

const ZERO: Contagens = {
  dadosEmpresa: false, logo: false, tiposOs: 0, usuarios: 1, clientes: 0, unidades: 0, contatos: 0, equipamentos: 0, produtosEstoque: 0, produtosComSaldo: 0,
  colaboradores: 0, veiculos: 0, contratos: 0, pmocs: 0,
};
const ctx = (o: Partial<ContextoImportacao> = {}): ContextoImportacao => ({ existentes: new Map(), refs: {}, podeAtualizar: true, permitido: () => true, ...o });
const quebrar = (t: string) => new TextDecoder("windows-1252").decode(new TextEncoder().encode(t));
const CNPJ = "11.222.333/0001-81", CNPJ2 = "11.444.777/0001-61";
const CAB = ["Nome", "CPF/CNPJ", "E-mail", "Telefone comercial", "Telefone celular", "CEP", "Estado", "Observações", "Situação"];

describe("acento quebrado", () => {
  it("volta ao que era, e o texto certo não muda", () => {
    for (const t of ["Clínica São José", "ÁREA TÉCNICA À VENDA", "Órgão nº 3 – sala “B”", "ANTÔNIO ÍTALO"]) {
      expect(consertarAcento(quebrar(t))).toBe(t);
      expect(consertarAcento(t)).toBe(t);
    }
    // A aspa que fecha a palavra não é acento quebrado
    expect(consertarAcento("“MAÇ\u00C3\u201D verde")).toBe("“MAÇ\u00C3\u201D verde");
  });
});

describe("clientes e fornecedores", () => {
  const ler = (linhas: (string | number | null)[][], entidade: "clientes" | "fornecedores" = "clientes", c = ctx()) => analisar([CAB, ...linhas], IMPORTACOES[entidade], c);

  it("telefones, CEP numérico, estado por extenso e e-mails separados", () => {
    const a = ler([["Mercado Azul", CNPJ, "a@x.test; b@x.test", "(47) 3400-0000", "47 99000-0000", 4501000, "São Paulo", "Portaria 2", "Ativo"]]);
    expect(a.resumo).toMatchObject({ criar: 1, erros: 0 });
    expect(a.linhas[0].dados).toMatchObject({
      telefone: "(47) 3400-0000", celular: "47 99000-0000", cep: "04501-000", estado: "SP", email: "a@x.test", observacoes: "Portaria 2\nOutros e-mails: b@x.test",
    });
    expect(a.linhas[0].avisos).toEqual(["email: fica o primeiro. Nas observações: b@x.test."]);
    expect(a.colunasIgnoradas).toEqual([]);
  });
  it("sete dígitos fora de São Paulo continuam erro, e o e-mail inválido também", () => {
    const a = ler([["A", CNPJ, "a@x.test; b", null, null, 8920100, "Santa Catarina", null, null]]);
    expect(a.linhas[0].erros).toEqual(["email: “a@x.test; b” não é um e-mail válido.", "cep: “8920100” precisa ter 8 dígitos."]);
  });
  it("no cadastro que já existe, as observações não são trocadas pelos outros e-mails", () => {
    for (const e of ["clientes", "fornecedores"] as const) {
      const a = ler([["Mercado Azul", CNPJ, "a@x.test, b@x.test", null, null, null, null, null, "Inativo"]], e, ctx({ existentes: new Map([["doc:11222333000181", "c1"]]) }));
      expect(a.linhas[0].status).toBe("atualizar");
      expect(a.linhas[0].dados?.observacoes).toBeUndefined();
      expect(a.linhas[0].avisos).toEqual(["email: fica o primeiro. Fora do cadastro: b@x.test."]);
    }
  });
  it("a linha copiada fica de fora; o mesmo CNPJ com outros dados continua erro", () => {
    const l = ["Mercado Azul", CNPJ, null, null, null, null, null, null, null];
    const a = ler([l, l, ["Mercado Azul Filial", CNPJ, null, null, null, null, null, null, null], ["Padaria", CNPJ2, null, null, null, null, null, null, null]]);
    expect(a.linhas.map((x) => x.status)).toEqual(["criar", "fora", "erro", "criar"]);
    expect(a.linhas[1].erros).toEqual(["Igual à linha 2: entra uma vez só."]);
  });
  it("o acento quebrado entra corrigido e avisa; o ilegível só avisa; o inativo avisa", () => {
    const a = ler([[quebrar("Clínica São José"), CNPJ, null, null, null, null, null, null, null], ["Padaria Cl\uFFFDudia", CNPJ2, null, null, null, null, null, null, "Inativo"]]);
    expect(a.linhas[0].dados?.nome).toBe("Clínica São José");
    expect(a.linhas[0].avisos).toEqual(["Acento corrigido: “Clínica São José”. Confira."]);
    expect(a.linhas[1].avisos).toEqual(["Inativo no sistema anterior: entra ativo. Inative no cadastro ou retire a linha.", "Acento ilegível em “Padaria Cl\uFFFDudia”. Corrija na planilha."]);
  });
  it("o fornecedor traz o telefone comercial e o e-mail", () => {
    const a = ler([["Peças Sul", CNPJ, "a@x.test", "(47) 3400-0000", "47 99000-0000", null, null, null, null]], "fornecedores");
    expect(a.linhas[0].dados).toMatchObject({ telefone: "(47) 3400-0000", email: "a@x.test" });
  });
});

describe("produtos, serviços, estoque e equipamentos", () => {
  const CAB_P = ["Código (SKU)", "Nome", "Unidade de medida", "Valor de venda (R$)", "Custo médio (R$)", "Estoque disponível", "Estoque mínimo", "Código EAN", "Situação"];
  it("a mesma planilha de produtos serve ao cadastro e ao saldo, pelo SKU", () => {
    const linha = ["12", "Filtro G4", "UN", "50,00", 28.5, 7.5, 2, "7891234567895", "Ativo"];
    const p = analisar([CAB_P, linha], IMPORTACOES.produtos, ctx());
    expect(p.linhas[0].dados).toMatchObject({ sku: "12", gtin: "7891234567895" });
    // O 12 do SKU não é o código 12 do Frivo (outro produto)
    const e = analisar([CAB_P, linha], IMPORTACOES.estoque, ctx({ existentes: new Map([["sku:12", "p-certo"], ["cod:12", "p-errado"], ["nome:outro", "p-errado"]]) }));
    expect(e.linhas[0]).toMatchObject({ status: "atualizar", existenteId: "p-certo", dados: { quantidade: 7.5, custoUnitario: 28.5 } });
  });
  it("sem o SKU no cadastro, o saldo casa pelo nome", () => {
    const e = analisar([CAB_P, ["P9", "Filtro G4", "UN", null, null, 3, null, null, null]], IMPORTACOES.estoque, ctx({ existentes: new Map([["nome:filtro g4", "p1"]]) }));
    expect(e.linhas[0]).toMatchObject({ status: "atualizar", existenteId: "p1" });
  });
  it("os tipos do Field com “Split” na frente são os tipos do Frivo", () => {
    for (const [lido, tipo] of [["Split Cassete", "CASSETE"], ["Split K7", "CASSETE"], ["Split Piso Teto", "PISO_TETO"], ["Split Inverter", "AR_CONDICIONADO_SPLIT"]])
      expect(APELIDOS_TIPO_EQUIPAMENTO[tipo].map(chaveNome)).toContain(chaveNome(lido));
  });
  it("o código de barras que não confere fica de fora, e o produto entra", () => {
    const p = analisar([["Nome", "Código EAN"], ["Filtro", "7890000000001"]], IMPORTACOES.produtos, ctx());
    expect(p.linhas[0]).toMatchObject({ status: "criar", avisos: ["ean: “7890000000001” não é um código de barras válido e fica de fora."] });
    expect(p.linhas[0].dados?.gtin).toBeUndefined();
  });
  it("serviço: custo e código municipal", () => {
    const s = analisar([["Código", "Nome do serviço", "Custo (R$)", "Código do serviço municipal"], ["S01", "Preventiva", "10,00", "14.01"]], IMPORTACOES.servicos, ctx());
    expect(s.linhas[0].dados).toMatchObject({ valorCusto: 10, codigoMunicipal: "14.01" });
  });
  it("equipamento com Local e Ambiente: o Local é a unidade do cliente, e não some", () => {
    const c = ctx({ mapas: { clientes: new Map([["11222333000181", "c1"]]), unidades: new Map([["c1|*principal", "u0"], ["c1|unidade norte", "u1"]]) } });
    const cab = ["CPF/CNPJ do cliente", "Local", "Marca", "Modelo", "Ambiente", "Número de série"];
    const a = analisar([cab, [CNPJ, "Unidade Norte", "Alfa", "X1", "Recepção", "S1"], [CNPJ, "Unidade Sul", "Alfa", "X1", "Copa", "S2"], [CNPJ, null, null, "X1", "Copa", "S3"]], IMPORTACOES.equipamentos, c);
    expect(a.linhas[0].dados).toMatchObject({ unidadeId: "u1", localizacao: "Recepção" });
    expect(a.linhas[1].erros[0]).toContain("“Unidade Sul” não existe neste cliente");
    expect([a.linhas[2].erros, a.linhas[2].avisos]).toEqual([[], expect.arrayContaining(["Sem marca: completar na visita."])]);
  });
});

describe("Implantação: Financeiro do sistema anterior", () => {
  const conta = { contasFinanceiras: 1, contasComSaldo: 0, categorias: 133, centrosCusto: 0, fornecedores: 0, contasReceber: 0, contasPagar: 0 };
  const feita = (f: Partial<typeof conta>) => montarEtapas({ ...ZERO, financeiro: { ...conta, ...f } }, () => true).find((e) => e.id === "financeiro")!.feita;
  it("a conta Caixa zerada e o plano que nascem com a empresa não contam como feito", () => {
    expect(feita({})).toBe(false);
    expect(feita({ contasComSaldo: 1 })).toBe(true);
    expect(feita({ contasReceber: 3 })).toBe(true);
  });
});
