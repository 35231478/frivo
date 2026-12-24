/** A planilha que o dono já tem (Nome, Whats, Endereço…) entra sem ligar coluna, e a janela fala o nome das colunas em português. */
import { describe, expect, it } from "vitest";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { mapearCabecalho } from "@/lib/importacao/motor";
import { mensagemDaLinha, nomeDaColuna } from "@/lib/importacao/nome-coluna";

const colunas = IMPORTACOES.clientes.colunas;
const lig = (cab: string[]) => { const { mapa, ignoradas } = mapearCabecalho(cab, colunas); return { ...Object.fromEntries([...mapa].map(([k, i]) => [k, cab[i]])), ignoradas }; };

describe("planilha própria de clientes", () => {
  it.each(["Whats", "WhatsApp", "Whats App", "Zap", "Cel", "Celular/WhatsApp"])("%s é o celular", (nome) => {
    expect(lig(["Nome", nome, "Endereço"])).toEqual({ nome: "Nome", celular: nome, endereco: "Endereço", ignoradas: [] });
  });
  it("Tel e Whats juntos: um é o telefone, o outro é o celular", () => {
    expect(lig(["Cliente", "Tel", "Whats"])).toMatchObject({ nome: "Cliente", telefone: "Tel", celular: "Whats" });
  });
  it("o nome lido na janela, em português, para todas as colunas de todas as planilhas; e o motor aceita o que ela mostra", () => {
    expect(["cnpj_cpf", "nome_fantasia", "endereco", "tabela_preco", "numero_serie"].map(nomeDaColuna)).toEqual(["CNPJ/CPF", "Nome fantasia", "Endereço", "Tabela de preços", "Número de série"]);
    for (const d of Object.values(IMPORTACOES)) for (const c of d.colunas) if (c.chave !== "id_sistema") expect(nomeDaColuna(c.titulo), c.titulo).not.toContain("_");
    const cab = colunas.filter((c) => c.chave !== "id_sistema" && c.chave !== "tabela_preco").map((c) => nomeDaColuna(c.titulo));
    expect(mapearCabecalho(cab, colunas).ignoradas).toEqual([]);
  });
  it.each([
    ["41988771006 / 41988770007", undefined, { celular: "41988771006", telefone: "41988770007" }],
    ["(41) 98877-1006 ou 98877-1007", "(41) 3333-1002", { celular: "(41) 98877-1006", telefone: "(41) 3333-1002", observacoes: "Outros telefones: 98877-1007" }],
    [undefined, "3333-1002; 98877-1003", { celular: "98877-1003", telefone: "3333-1002" }],
    [undefined, "3333-1002; 3333-1003", { celular: undefined, telefone: "3333-1002", observacoes: "Outros telefones: 3333-1003" }],
    ["41 98877-1006", undefined, { celular: "41 98877-1006", telefone: undefined }],
    ["(41) 3333-1002 r. 12/14", undefined, { celular: "(41) 3333-1002 r. 12/14" }],
  ])("dois telefones na mesma célula (%s) viram dois campos", (celular, telefone, esperado) => {
    const r = IMPORTACOES.clientes.validar({ nome: "Dona Célia", celular: celular ?? null, telefone: telefone ?? null }, { existentes: new Map(), refs: {} } as any);
    expect(r).toMatchObject({ ok: true, dados: esperado });
  });
  it("a mensagem de erro começa pelo nome da coluna; a que não é de coluna fica igual", () => {
    expect(mensagemDaLinha("cnpj_cpf: obrigatório.", colunas.map((c) => c.titulo))).toBe("CNPJ/CPF: obrigatório.");
    expect(mensagemDaLinha("Repete a linha 3 (mesmo CNPJ/CPF).", ["nome"])).toBe("Repete a linha 3 (mesmo CNPJ/CPF).");
  });
});
