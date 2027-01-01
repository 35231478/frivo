/**
 * A empresa que vem de outro sistema: a planilha entra como foi exportada. Rodapé de total, linha copiada, planilha de
 * erros enviada de volta, cabeçalhos de fora, unidade "mês", data só com mês e ano, "dia 20" e "indeterminado".
 *   npx vitest run tests/unit/planilha-de-outro-sistema
 */
import { describe, expect, it } from "vitest";
import { IMPORTACOES, mesEAno, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { analisar, type ContextoImportacao } from "@/lib/importacao/motor";
import { semColunaLigada } from "@/lib/importacao/nomes-de-fora";

const CNPJ = "11.222.333/0001-81", CNPJ2 = "11.444.777/0001-61";
const ctx = (o: Partial<ContextoImportacao> = {}): ContextoImportacao => ({
  existentes: new Map(), refs: {}, podeAtualizar: true, permitido: () => true,
  mapas: { clientes: new Map([["11222333000181", "c1"]]), clientesNome: new Map([["padaria exemplo", "11222333000181"]]), unidades: new Map([["c1|*principal", "u1"]]) }, ...o,
});
const ler = (e: EntidadeImportacao, t: (string | number | null)[][], o?: Partial<ContextoImportacao>) => analisar(t, IMPORTACOES[e], ctx(o));

describe("linhas que não são cadastro", () => {
  it.each(["Total", "Total geral:", "Total de clientes: 44", "Total: 44", "Total de 44 clientes", "Totais: R$ 1.250,00"])("%s fica de fora, sem erro", (t) => {
    const a = ler("clientes", [["Nome", "CNPJ"], ["Padaria Exemplo", CNPJ], [null, null], [t, t.includes(":") ? null : "44"]]);
    expect(a.resumo).toMatchObject({ criar: 1, erros: 0, fora: 1 });
  });
  it("a empresa que se chama Total não é rodapé", () => {
    expect(ler("clientes", [["Nome", "CNPJ"], ["Total Clean Ltda", CNPJ]]).linhas[0].status).toBe("criar");
    expect(ler("clientes", [["Nome", "CNPJ"], ["Total Clean Ltda", "123"]]).linhas[0].status).toBe("erro");
  });
  it("linha que só tem texto nas colunas que não entram", () => {
    const a = ler("servicos", [["Nome", "Categoria"], ["Limpeza", "Serviços"], [null, "Serviços"]]);
    expect(a.linhas.map((l) => l.status)).toEqual(["criar", "fora"]);
  });
});

describe("linha copiada duas vezes", () => {
  it("a planilha de erros enviada de volta não acusa a linha igual", () => {
    const cab = ["nome", "cnpj_cpf", "linha_original", "motivo_do_erro"];
    const a = ler("clientes", [cab, ["Padaria Exemplo", CNPJ, "2", ""], ["Padaria Exemplo", CNPJ, "9", "Igual à linha 2: entra uma vez só."]]);
    expect(a.linhas.map((l) => l.status)).toEqual(["criar", "fora"]);
  });
  it("estoque e colaboradores: a repetida igual fica de fora; com outro saldo, é erro", () => {
    const existentes = new Map([["nome:filtro g4", "p1"]]);
    const a = ler("estoque", [["Produto", "Saldo"], ["Filtro G4", 3], ["Filtro G4", 3], ["Filtro G4", 5]], { existentes });
    expect(a.linhas.map((l) => l.status)).toEqual(["atualizar", "fora", "erro"]);
    const c = ler("colaboradores", [["Funcionário", "CPF"], ["Davi Prado", "529.982.247-25"], ["Davi Prado", "529.982.247-25"], ["Davi P.", "529.982.247-25"]]);
    expect(c.linhas.map((l) => l.status)).toEqual(["criar", "fora", "erro"]);
    expect(c.linhas[2].erros[0]).toContain("mesmo CPF");
  });
});

describe("cabeçalhos e valores de fora", () => {
  it("Razão Social/Nome, Equipamento e Capacidade (BTUs) entram sem ligar coluna", () => {
    expect(ler("clientes", [["Razão Social/Nome", "CNPJ"], ["Padaria Exemplo", CNPJ2]]).colunas.ligadas).toMatchObject({ nome: "Razão Social/Nome" });
    const a = ler("equipamentos", [["Cliente", "Equipamento", "Marca", "Modelo", "Capacidade (BTUs)", "Instalado em"], [CNPJ, "Ar 01", "LG", "M1", 9000, "03/2020"]]);
    expect(a.linhas[0]).toMatchObject({ status: "criar", dados: { nome: "Ar 01", dataInstalacao: "2020-03-01" } });
    expect(a.linhas[0].dados!.capacidade).toMatch(/9\.000/);
    expect(a.linhas[0].avisos).toContain("Instalação em 03/2020, sem o dia: entra como 01/03/2020.");
    expect(a.colunasIgnoradas).toEqual([]);
  });
  it("sem a capacidade, a prévia diz que ela não entra", () => {
    expect(semColunaLigada(IMPORTACOES.equipamentos, { marca: "a", modelo: "b", numero_serie: "c", nome: "d" }, ["Potência"])).toEqual(["Capacidade"]);
  });
  it("só mês e ano: o mês que não existe segue como erro", () => {
    expect([mesEAno("03/2020"), mesEAno("3-2020"), mesEAno("13/2020"), mesEAno("15/03/2020")]).toEqual(["2020-03-01", "2020-03-01", undefined, undefined]);
  });
  it("serviço por mês ou por visita entra como Unidade, com aviso; outra unidade é erro", () => {
    const a = ler("servicos", [["Descrição do serviço", "Unidade"], ["Preventiva", "mês"], ["Vistoria", "Serviço"], ["Duto", "pallet"]]);
    expect(a.linhas.map((l) => l.status)).toEqual(["criar", "criar", "erro"]);
    expect(a.linhas[0]).toMatchObject({ dados: { unidade: "un" }, avisos: ["Unidade “mês” entra como Unidade (un)."] });
  });
  it("contrato: dia 20, término indeterminado e o nome do cliente na prévia", () => {
    const a = ler("contratos", [["Nº Contrato", "Cliente", "Tipo", "Objeto", "Início", "Término", "Dia de vencimento"], ["CT-1", "Padaria Exemplo", "Manutenção Preventiva", "Limpeza", "01/02/2026", "Indeterminado", "dia 20"]]);
    expect(a.linhas[0]).toMatchObject({ status: "criar", rotulo: "CT-1 — Padaria Exemplo", dados: { diaVencimento: 20, descricaoServicos: "Limpeza" } });
    expect(a.linhas[0].dados!.dataFim).toBeUndefined();
  });
  it("local: a prévia diz de qual cliente é", () => {
    expect(ler("unidades", [["Cliente", "Local"], ["Padaria Exemplo", "Matriz"]]).linhas[0].rotulo).toBe("Matriz — Padaria Exemplo");
  });
});
