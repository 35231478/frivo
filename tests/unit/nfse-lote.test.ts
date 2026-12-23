/**
 * Frente F, item 2: NFS-e em lote. As regras puras (lib/nfse/lote) e o que a tela liga a elas.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { arquivoDaNota, legendaDoLote, nomeDoLote, resumoCsv, totaisDoLote, type NotaDoLote } from "@/lib/nfse/lote";

const ler = (f: string) => fs.readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const nota = (d: Partial<NotaDoLote>): NotaDoLote => ({
  id: "n1", numero: "2026000388", status: "CONCLUIDO", autorizadaEm: new Date("2026-11-28T15:00:00Z"), criadoEm: new Date("2026-11-28T14:00:00Z"),
  tomadorNome: "Colégio", tomadorCpfCnpj: "11222333000181", valorServicos: 680, issRetido: false, codigoVerificacao: "AB12", ...d,
});

describe("nomes", () => {
  it("o zip pelo período", () => {
    expect(nomeDoLote({ tipo: "mes", mes: "2026-11", dias: { de: "2026-11-01", ate: "2026-11-30" } })).toBe("notas-fiscais-2026-11.zip");
    expect(nomeDoLote({ tipo: "intervalo", mes: null, dias: { de: "2026-11-01", ate: "2026-11-15" } })).toBe("notas-fiscais-2026-11-01_a_2026-11-15.zip");
    expect(nomeDoLote({ tipo: "todos", mes: null, dias: null })).toBe("notas-fiscais-todo-o-periodo.zip");
  });
  it("o arquivo da nota: pasta do tipo e o número limpo; sem número, o id", () => {
    expect(arquivoDaNota({ id: "x", numero: "2026/0388" }, "pdf")).toBe("PDF/nfse-20260388.pdf");
    expect(arquivoDaNota({ id: "cuid1", numero: null }, "xml")).toBe("XML/nfse-cuid1.xml");
  });
});

describe("resumo.csv", () => {
  it("BOM, ponto e vírgula, data de Brasília, valor com vírgula, documento formatado e a situação", () => {
    const csv = resumoCsv([nota({}), nota({ id: "n2", numero: "2026000351", status: "CANCELADO", valorServicos: 420.5, issRetido: true })]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const linhas = csv.slice(1).trim().split("\r\n");
    expect(linhas[1]).toBe("2026000388;28/11/2026;Autorizada;Colégio;11.222.333/0001-81;680,00;Não;AB12;");
    expect(linhas[2]).toBe("2026000351;28/11/2026;Cancelada;Colégio;11.222.333/0001-81;420,50;Sim;AB12;");
  });
  it("o que não baixou vai na observação; texto com ponto e vírgula ou aspas fica entre aspas", () => {
    const csv = resumoCsv([nota({ tomadorNome: 'Clima "Total"; Filial' })], [{ notaId: "n1", tipo: "xml", motivo: "fora do ar" }]);
    expect(csv).toContain('"Clima ""Total""; Filial"');
    expect(csv).toContain(";XML não baixou: fora do ar\r\n");
  });
});

describe("totais", () => {
  it("conta autorizadas e canceladas; o valor é só das autorizadas, sem erro de centavo", () => {
    const t = totaisDoLote([{ status: "CONCLUIDO", valorServicos: 0.1 }, { status: "CONCLUIDO", valorServicos: 0.2 }, { status: "CANCELADO", valorServicos: 99 }]);
    expect(t).toEqual({ notas: 3, autorizadas: 2, canceladas: 1, valorAutorizado: 0.3 });
    expect(legendaDoLote(t)).toBe("3 notas (2 autorizadas, 1 cancelada)");
    expect(legendaDoLote(totaisDoLote([{ status: "CONCLUIDO", valorServicos: 1 }]))).toBe("1 nota (1 autorizada)");
  });
});

describe("tela", () => {
  it("Mais ações da central tem 'Baixar as NFS-e do período'; o envio ao contador não está aqui", () => {
    expect(ler("components/fiscal/notas-central.tsx")).toContain("<LoteNotas vazio=");
    const lote = ler("components/fiscal/lote-notas.tsx");
    expect(lote).toContain("Baixar as NFS-e do período");
    expect(lote).toContain("/api/fiscal/notas/lote?");
    expect(lote).not.toMatch(/enviar|contador@|\/lote\/enviar/i);
    // A configuração fiscal não abre em somente leitura: o atalho some para o contador
    expect(lote).toMatch(/\{!somenteLeitura && \(/);
  });
});
