/**
 * Mudança de sistema (Conta Azul, Field Control e parecidos) — o motor e as regras das planilhas, sem banco:
 *  - o perfil da planilha de pessoas: quem é só fornecedor fica DE FORA dos clientes (não é erro, não vai para a
 *    planilha de erros); o documento de um fornecedor que não é cliente, sem perfil, é erro com a saída;
 *  - colunas com outros nomes: "Nome do fornecedor" e "CPF/CNPJ" juntos → o fornecedor vem pelo CNPJ; "Tipo de
 *    pessoa", "Nome do serviço", "CPF/CNPJ do cliente", "Valor de venda (R$)"; "Estoque" não vira estoque mínimo;
 *  - o código de produto do sistema anterior (P0001) vira código de origem, e o Frivo dá o número;
 *  - categorias (Transferência fica de fora), centros (inativo fica de fora) e contas com o saldo inicial;
 *  - a mensagem de opção inválida não despeja o plano inteiro; a conta já lançada fica de fora.
 */
import { describe, expect, it } from "vitest";
import { analisar, linhasErros, mapearCabecalho, MAX_OPCOES_NA_MENSAGEM, opcao, type ContextoImportacao } from "@/lib/importacao/motor";
import { IMPORTACOES, lerPerfil } from "@/lib/importacao/entidades";

const CNPJ_F = "11444777000161"; // fictício: o fornecedor
const CNPJ_C = "11222333000181"; // fictício: o cliente
const fmt = (d: string) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const ctx = (o: Partial<ContextoImportacao> = {}): ContextoImportacao => ({ existentes: new Map(), refs: {}, podeAtualizar: true, ...o });

describe("planilha de pessoas: o perfil decide quem é cliente e quem é fornecedor", () => {
  const cab = ["Nome", "CPF/CNPJ", "Tipo de pessoa", "Perfil"];
  const linhas = [cab, ["Gás Frio Distribuidora", fmt(CNPJ_F), "Jurídica", "Fornecedor"], ["Padaria Pão Quente", fmt(CNPJ_C), "Jurídica", "Cliente"], ["Elétrica Volt", "45.723.174/0001-10", "Jurídica", "Cliente e fornecedor"], ["Transportes Rápido", "", "Jurídica", "Transportadora"]];

  it("lerPerfil: os textos do Conta Azul e parecidos", () => {
    expect(["Cliente", "CLIENTES", "Fornecedor", "Cliente e fornecedor", "Fornecedor/Cliente", "Ambos", "Transportadora", "Funcionário", "xyz", ""].map((t) => lerPerfil(t)))
      .toEqual(["CLIENTE", "CLIENTE", "FORNECEDOR", "AMBOS", "AMBOS", "AMBOS", "OUTRO", "OUTRO", null, null]);
  });

  it("clientes: só fornecedor e transportadora ficam de fora (não é erro); cliente e 'cliente e fornecedor' entram", () => {
    const a = analisar(linhas, IMPORTACOES.clientes, ctx());
    expect(a.linhas.map((l) => `${l.linha}:${l.status}`)).toEqual(["2:fora", "3:criar", "4:criar", "5:fora"]);
    expect(a.linhas[0].erros).toEqual(["A coluna perfil diz Fornecedor: não entra como cliente. Importe a mesma planilha em Fornecedores."]);
    expect(a.resumo).toMatchObject({ total: 4, criar: 2, erros: 0, fora: 2 });
    expect(a.colunas?.ligadas).toMatchObject({ tipo_pessoa: "Tipo de pessoa", perfil: "Perfil" });
  });

  it("fornecedores: a mesma planilha; só cliente fica de fora", () => {
    const a = analisar(linhas, IMPORTACOES.fornecedores, ctx());
    expect(a.linhas.map((l) => `${l.linha}:${l.status}`)).toEqual(["2:criar", "3:fora", "4:criar", "5:fora"]);
    expect(a.linhas[1].erros).toEqual(["A coluna perfil diz Cliente: não entra como fornecedor."]);
  });

  it("sem perfil: o documento de um fornecedor que não é cliente é erro com a saída; a planilha de erros traz a coluna perfil", () => {
    const c = ctx({ mapas: { fornecedoresPorDoc: new Map([[CNPJ_F, "Gás Frio Distribuidora"]]) } });
    const a = analisar([["nome", "cnpj_cpf"], ["Gás Frio", fmt(CNPJ_F)], ["Padaria", fmt(CNPJ_C)]], IMPORTACOES.clientes, c);
    expect(a.linhas.map((l) => l.status)).toEqual(["erro", "criar"]);
    expect(a.linhas[0].erros).toEqual(["cnpj_cpf: é do fornecedor “Gás Frio Distribuidora”, que não é cliente. Se ele também é cliente, acrescente a coluna perfil com “Cliente e fornecedor”."]);
    const planilha = linhasErros(IMPORTACOES.clientes, a.linhas.filter((l) => l.status === "erro"));
    expect(planilha[0]).toContain("perfil");
    // Com o perfil "Cliente e fornecedor", entra
    const b = analisar([["nome", "cnpj_cpf", "perfil"], ["Gás Frio", fmt(CNPJ_F), "Cliente e fornecedor"]], IMPORTACOES.clientes, c);
    expect(b.linhas[0].status).toBe("criar");
  });

  it("o perfil não entra no modelo nem na exportação (o round-trip fica igual)", () => {
    expect(IMPORTACOES.clientes.colunas.map((c) => c.chave)).not.toContain("perfil");
    expect(IMPORTACOES.fornecedores.colunas.map((c) => c.chave)).not.toContain("perfil");
    // A planilha de erros sem perfil preenchido nem pedido também não ganha a coluna
    const a = analisar([["nome", "cnpj_cpf"], ["", fmt(CNPJ_C)]], IMPORTACOES.clientes, ctx());
    expect(linhasErros(IMPORTACOES.clientes, a.linhas)[0]).not.toContain("perfil");
  });
});

describe("colunas com outros nomes", () => {
  it("contas a pagar: com 'Nome do fornecedor' antes de 'CPF/CNPJ', o fornecedor vem pelo CNPJ", () => {
    const { mapa } = mapearCabecalho(["Data de vencimento", "Valor (R$)", "Nome do fornecedor", "CPF/CNPJ", "Descrição"], IMPORTACOES.despesas.colunas);
    expect(mapa.get("fornecedor")).toBe(3);
  });
  it("com 'Razão Social' e 'Nome', vale a que vier antes (como sempre)", () => {
    expect(mapearCabecalho(["Razão Social", "Nome"], IMPORTACOES.clientes.colunas).mapa.get("nome")).toBe(0);
    expect(mapearCabecalho(["Nome", "Razão Social"], IMPORTACOES.clientes.colunas).mapa.get("nome")).toBe(0);
  });
  it("Field Control e Conta Azul: os nomes de coluna deles", () => {
    expect(mapearCabecalho(["Nome do fornecedor"], IMPORTACOES.fornecedores.colunas).mapa.get("nome")).toBe(0);
    expect(mapearCabecalho(["Nome do serviço", "Valor de venda (R$)"], IMPORTACOES.servicos.colunas).mapa).toEqual(new Map([["nome", 0], ["valor_padrao", 1]]));
    expect(mapearCabecalho(["CPF/CNPJ do cliente", "Tipo de equipamento"], IMPORTACOES.equipamentos.colunas).mapa).toEqual(new Map([["cnpj_cpf", 0], ["tipo", 1]]));
    expect(mapearCabecalho(["Número do contrato", "CPF/CNPJ do cliente", "Tipo de contrato", "Início da vigência", "Fim da vigência", "Dia de vencimento"], IMPORTACOES.contratos.colunas).mapa)
      .toEqual(new Map([["numero", 0], ["cnpj_cpf", 1], ["tipo", 2], ["data_inicio", 3], ["data_fim", 4], ["dia_vencimento", 5]]));
    // "Estoque" do Conta Azul é o saldo, não o estoque mínimo
    const p = mapearCabecalho(["Código", "Nome do produto", "Unidade de medida", "Valor de venda (R$)", "Estoque"], IMPORTACOES.produtos.colunas);
    expect(p.mapa.get("estoque_minimo")).toBeUndefined();
    expect(p.mapa.get("unidade")).toBe(2);
    expect(p.ignoradas).toEqual(["Estoque"]);
  });
});

describe("produto com o código do sistema anterior", () => {
  it("P0001 vira código de origem (aviso) e reimportar acha o produto por ele; número que não existe continua erro", () => {
    const a = analisar([["codigo", "nome"], ["P0001", "Filtro de ar"], ["9999", "Outro"]], IMPORTACOES.produtos, ctx());
    expect(a.linhas[0]).toMatchObject({ status: "criar", avisos: ["codigo: “P0001” é do sistema anterior: fica como código de origem, e o Frivo dá o número."] });
    expect(a.linhas[1].status).toBe("erro");
    const b = analisar([["codigo", "nome"], ["P0001", "Filtro de ar G4"]], IMPORTACOES.produtos, ctx({ existentes: new Map([["orig:p0001", "prod-1"]]) }));
    expect(b.linhas[0]).toMatchObject({ status: "atualizar", existenteId: "prod-1" });
  });
});

describe("categorias, centros de custo e contas financeiras", () => {
  const plano = ctx({
    existentes: new Map([["cat:RECEITA|receitas de servicos", "c1"]]),
    mapas: { categoriasPorNome: new Map([["receitas de servicos", "RECEITA"], ["pecas", "DESPESA"]]), gruposCategoria: new Map([["RECEITA|receitas operacionais", "g1"]]) },
  });
  it("categorias: cria, atualiza a que existe, Transferência fica de fora, o mesmo nome do outro lado é erro, grupo novo é aviso", () => {
    const a = analisar([
      ["Tipo", "Categoria pai", "Nome da categoria"],
      ["Receita", "Receitas operacionais", "Contratos de manutenção"],
      ["Receita", "Receitas operacionais", "Receitas de Serviços"],
      ["Transferência", "", "Entre contas"],
      ["Receita", "", "Peças"],
      ["Despesa", "Custo dos serviços", "Gás refrigerante"],
    ], IMPORTACOES["categorias-financeiras"], plano);
    expect(a.linhas.map((l) => l.status)).toEqual(["criar", "atualizar", "fora", "erro", "criar"]);
    expect(a.linhas[2].erros[0]).toMatch(/^Transferência entre contas não é categoria no Frivo/);
    expect(a.linhas[4].avisos?.[0]).toMatch(/grupo “Custo dos serviços” não existe no plano de despesas/);
  });
  it("centros de custo: inativo no sistema anterior fica de fora; repetido é erro", () => {
    const a = analisar([["Centro de custo", "Ativo"], ["Manutenção", "Sim"], ["Antigo", "Não"], ["manutencao", "Sim"]], IMPORTACOES["centros-custo"], ctx());
    expect(a.linhas.map((l) => l.status)).toEqual(["criar", "fora", "erro"]);
  });
  it("contas financeiras: saldo e data brasileiros, banco pelo código; saldo sem data, data futura, texto no valor e duas padrão = erro", () => {
    const c = ctx({ mapas: { bancos: new Map([["041", "Banrisul"]]), bancosPorNome: new Map([["banrisul", "041"]]) } });
    const a = analisar([
      ["Nome da conta", "Banco", "Agência", "Conta", "Saldo inicial", "Data do saldo inicial", "Padrão"],
      ["Banrisul Movimento", "041", "1234", "56789-0", "12.345,67", "30/11/2026", "Sim"],
      ["Cartão Empresarial", "", "", "", "-1.500,00", "30/11/2026", "Não"],
      ["Sem data", "", "", "", "100,00", "", ""],
      ["Futura", "", "", "", "100,00", "31/12/2099", ""],
      ["Texto", "", "", "", "doze mil", "31/02/2026", ""],
      ["Outra padrão", "", "", "", "", "", "Sim"],
    ], IMPORTACOES["contas-bancarias"], c);
    expect(a.linhas.map((l) => l.status)).toEqual(["criar", "criar", "erro", "erro", "erro", "erro"]);
    expect(a.linhas[0].valores).toMatchObject({ banco: "041", saldo_inicial: "12.345,67" });
    expect(a.linhas[4].erros.join(" | ")).toBe("saldo_inicial: “doze mil” não é um número. Escreva como 1250,00. | data_do_saldo: “31/02/2026” não existe no calendário. Corrija a data (dd/mm/aaaa).");
  });
});

describe("mensagens e conta já lançada", () => {
  it("opção inválida: no máximo 12 opções na mensagem", () => {
    const ops = Array.from({ length: 40 }, (_, i) => ({ valor: `c${i}`, rotulo: `Categoria ${String(i).padStart(2, "0")}` }));
    const r = opcao("Vendas balcão", ops, "categoria");
    expect(r.erro).toMatch(/Opções válidas: Categoria 00, .*Categoria 11 e mais 28 \(veja todas no cadastro\)\.$/);
    expect(r.erro!.split(", ").length).toBe(MAX_OPCOES_NA_MENSAGEM);
  });
});
