/**
 * O .xls (Excel 97-2003) e a página com o nome .xls: o formato em que o Conta Azul e outros sistemas exportam o
 * financeiro. A planilha de prova (tests/fixtures/planilha-antiga.xls) tem duas abas, acento, data, fórmula, sim e não
 * e textos que passam de um registro do arquivo para o outro.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ErroPlanilha, lerPlanilha, lerPlanilhaAbas } from "@/lib/folha/planilha";
import { ACEITA_PLANILHA } from "@/lib/folha/aceita";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { acharCabecalho, escolherAba, mapearCabecalho } from "@/lib/importacao/motor";

const XLS = readFileSync("tests/fixtures/planilha-antiga.xls");

describe(".xls (Excel 97-2003)", () => {
  it("lê todas as abas, com acento, data, centavos, fórmula, sim e não", () => {
    const abas = lerPlanilhaAbas(XLS, "Contas a receber.xls");
    expect(abas.map((a) => a.nome)).toEqual(["Contas à vista", "Segunda"]);
    const t = abas[0].tabela;
    expect(t).toHaveLength(161);
    expect(t[0]).toEqual(["Código", "Nome do cliente", "Data de vencimento", "Valor (R$)", "Dobro", "Pago", "Texto calculado"]);
    expect(t[1]).toEqual(["00001", "São João 1 — Refrigeração & Çia “7”", 46389, 1.37, 2.74, "não", "R00001"]);
    expect(t[3].slice(3)).toEqual([4.11, 8.22, "sim", "R00003"]);
    expect(abas[1].tabela).toEqual([["a", null, "c"], [], [null, 12.5, "fim"]]);
  });

  it("nenhum texto se perde nem se mistura na troca de registro", () => {
    const t = lerPlanilha(XLS, "a.xls");
    for (let i = 1; i <= 160; i++) {
      expect(t[i][0]).toBe(String(i).padStart(5, "0"));
      expect(t[i][1]).toBe(i % 2 ? `São João ${i} — Refrigeração & Çia “${i * 7}”` : `Cliente de nome comprido número ${i} ${"x".repeat(i % 60)}`);
      expect(t[i][3]).toBeCloseTo(i * 1.37, 6);
    }
  });

  it("vale pelo conteúdo: o .xls com o nome trocado também abre", () => {
    expect(lerPlanilha(XLS, "relatorio.xlsx")).toHaveLength(161);
  });

  it("o cabeçalho do relatório em .xls chega ao motor da importação", () => {
    const colunas = [...IMPORTACOES.receitas.colunas, ...(IMPORTACOES.receitas.colunasLidas ?? [])];
    const t = escolherAba(lerPlanilhaAbas(XLS, "a.xls"), IMPORTACOES.receitas);
    expect([...mapearCabecalho(t[acharCabecalho(t, colunas)], colunas).mapa.keys()]).toEqual(expect.arrayContaining(["cnpj_cpf", "vencimento"]));
  });

  it("arquivo quebrado, cortado ou com senha: mensagem clara, sem travar", () => {
    let s = 7;
    const sorteio = () => (s = (s * 1103515245 + 12345) & 0x7fffffff);
    const antes = Date.now();
    for (let k = 0; k < 200; k++) {
      const b = Buffer.from(XLS);
      for (let j = 0; j < 40; j++) b[k % 2 ? sorteio() % 4096 : sorteio() % b.length] = sorteio() & 255;
      b.set(XLS.subarray(0, 8));
      try { lerPlanilha(b.subarray(0, k % 5 ? b.length : 8 + (sorteio() % b.length)), "a.xls"); } catch (e) { expect(e).toBeInstanceOf(ErroPlanilha); }
    }
    expect(Date.now() - antes).toBeLessThan(10_000);
    expect(() => lerPlanilha(XLS.subarray(0, 40), "a.xls")).toThrow("Arquivo Excel inválido ou corrompido. Envie outro.");
    // O .xlsx com senha usa o mesmo disco: a entrada EncryptedPackage no lugar da pasta de trabalho
    const senha = Buffer.from(XLS), i = senha.indexOf(Buffer.from("Workbook\0", "utf16le"));
    senha.write("EncryptedPackage\0", i, "utf16le"); senha.writeUInt16LE(34, i + 64);
    expect(() => lerPlanilha(senha, "a.xlsx")).toThrow("A planilha tem senha. Retire a senha no Excel e envie de novo.");
  });
});

describe("a página com o nome .xls", () => {
  const pagina = (corpo: string) => `<html><head><meta charset="iso-8859-1"></head><body><table><tr><td colspan="3">Relat&oacute;rio</td></tr></table>${corpo}</body></html>`;
  const TABELA = "<table border=1><tr><th>Descri&ccedil;&atilde;o</th><th>Valor</th><th>N&ordm;</th></tr><tr><td>Manutenção<br>mensal</td><td>1.250,00</td><td>&nbsp;</td></tr><tr><td colspan='2'>Total</td><td>1</td></tr></table>";

  it("lê a maior tabela, com acento, linha quebrada e célula unida", () => {
    expect(lerPlanilha(Buffer.from(pagina(TABELA)), "contas.xls")).toEqual([["Descrição", "Valor", "Nº"], ["Manutenção\nmensal", "1.250,00", null], ["Total", null, "1"]]);
    expect(lerPlanilha(Buffer.from(pagina(TABELA), "latin1"), "contas.xls")[1][0]).toBe("Manutenção\nmensal");
  });
  it("sem linha nenhuma: diz que não há tabela", () => {
    expect(() => lerPlanilha(Buffer.from("<html><table></table></html>"), "contas.xls")).toThrow("O arquivo não tem nenhuma tabela. Exporte de novo ou envie em .xlsx.");
  });
  it("o CSV que só cita uma tag continua CSV", () => {
    expect(lerPlanilha(Buffer.from("nome;obs\nAna;usa <table> no texto\n"), "a.csv")[1]).toEqual(["Ana", "usa <table> no texto"]);
  });
});

it("a janela deixa escolher .csv, .xlsx e .xls", () => {
  expect(ACEITA_PLANILHA.split(",").slice(0, 3)).toEqual([".csv", ".xlsx", ".xls"]);
});
