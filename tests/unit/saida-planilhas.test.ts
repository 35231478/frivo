/** O que sai em planilha (docs/varredura/VARREDURA-SAIDAS.md): o arquivo aberto no Excel mostra o que o Frivo mostra. */
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { conjuntoCsv, dinheiro, documentoCsv } from "@/lib/exportacao/arquivos";
import { gerarCsv } from "@/lib/folha/planilha";
import { linhasDoCsv } from "@/lib/relatorios/tabela";
import { tabelaInadimplentes } from "@/lib/financeiro/inadimplentes";
import { folhaDeEtiquetas, linhasDoTexto } from "@/lib/qrcode-folha";

const ler = (p: string) => readFileSync(p, "utf8");

describe("planilhas exportadas", () => {
  it("dinheiro sai com os centavos e sem o resto da conta em binário", () => {
    expect(dinheiro(400)).toBe("400,00");
    expect(dinheiro(1033.4)).toBe("1033,40");
    expect(dinheiro(0.1 + 0.2)).toBe("0,30");
    expect(dinheiro(-4200)).toBe("-4200,00");
    expect(dinheiro(-0)).toBe("0,00");
  });

  it("CNPJ e CPF levam a pontuação, e a parcela não vira data", () => {
    expect(documentoCsv("11222333000181")).toBe("11.222.333/0001-81");
    expect(documentoCsv("01234567890")).toBe("012.345.678-90");
    expect(documentoCsv(null)).toBe("");
    expect(conjuntoCsv("2/3")).toBe("2 de 3");
    expect(conjuntoCsv("7")).toBe("7");
    expect(conjuntoCsv(null)).toBe("");
  });

  it("nenhuma exportação escreve dinheiro com String(v)", () => {
    const rotas = execSync("git ls-files app/api | grep -E '(export|exportar)/route.ts$'").toString().trim().split("\n");
    expect(rotas.length).toBeGreaterThan(8);
    for (const r of rotas) expect(ler(r), r).not.toMatch(/String\((Number\()?v( \?\? 0\))?\)\.replace\("\.", ","\)/);
  });

  it("as ações em massa exportam o rótulo, nunca o código interno", () => {
    const f = ler("lib/acoes-massa/server.ts");
    expect(f).not.toMatch(/, r\.(tipo|status|periodicidade|statusColaborador),/);
    expect(f).not.toMatch(/, r(\.cliente)?\.cpfCnpj,/);
  });

  it("nome que começa com = não vira fórmula nos inadimplentes", () => {
    const csv = gerarCsv(linhasDoCsv(tabelaInadimplentes([{ nome: "=SOMA(A1)", parcelas: [{ numero: "CR-1", descricao: "Serviço; \"extra\"", vencimento: "2026-12-01", dias: 21, faixa: "ate30", saldo: 10 }] }] as unknown as Parameters<typeof tabelaInadimplentes>[0], [], "2026-12-11")));
    expect(csv).toContain("'=SOMA(A1);CR-1;\"Serviço; \"\"extra\"\"\";01/12/2026;21;");
  });
});

describe("folha de etiquetas", () => {
  const base = { layout: "centro" as const, linhasDeTexto: 7 };
  it("o tamanho escolhido manda: o que não cabe diminui a quantidade, nunca o QR", () => {
    expect(folhaDeEtiquetas({ ...base, cm: 10, colunas: 3, porPagina: 9 })).toEqual({ colunas: 1, porFolha: 2, cabeOPedido: false });
    expect(folhaDeEtiquetas({ ...base, cm: 5, colunas: 4, porPagina: 24 }).colunas).toBe(3);
  });
  it("cabendo, a folha leva o que foi pedido", () => {
    expect(folhaDeEtiquetas({ ...base, cm: 5, colunas: 3, porPagina: 9 })).toEqual({ colunas: 3, porFolha: 9, cabeOPedido: true });
    expect(folhaDeEtiquetas({ ...base, cm: 5, colunas: 1, porPagina: 1 }).porFolha).toBe(1);
  });
  it("a logo e o nome em duas linhas entram na conta da altura", () => {
    const pedido = { ...base, cm: 5, colunas: 3, porPagina: 9, linhasDeTexto: 9 };
    expect([folhaDeEtiquetas(pedido).porFolha, folhaDeEtiquetas({ ...pedido, logo: true }).porFolha]).toEqual([9, 6]);
    expect([linhasDoTexto("", 5, 9), linhasDoTexto("Polar", 5, 9), linhasDoTexto("Nome bem comprido ".repeat(12), 5, 9)]).toEqual([0, 1, 2]);
  });
});
