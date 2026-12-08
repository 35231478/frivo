/**
 * Varredura de documentos (PR 7) — documento e relatório mensal do PMOC:
 *  - DOC-80: sem texto explicativo no corpo (ficam as legendas das siglas);
 *  - DOC-81: sem a linha "Situação" na capa; laudos vazios numa linha; a lista de atividades não deixa menos de
 *    3 itens no topo da folha seguinte;
 *  - DOC-82: "Registro" com "CREA GO-…";
 *  - DOC-84: o acumulado numa frase só; sem a frase do mês, sem a explicação da tabela; técnico e observação sem a data.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fraseAcumulado } from "@/lib/pmoc-relatorio-mensal";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("DOC-80/81: documento do PMOC", () => {
  it("o PDF não traz as frases que explicavam as tabelas", () => {
    const pdf = ler("lib/pmoc-documento-pdf.ts");
    for (const frase of ["Serviços previstos, a quem se aplicam", "Cumprido = manutenções realizadas", "A manutenção realizada abre o relatório completo", "As atividades são executadas e registradas"]) {
      expect(pdf, frase).not.toContain(frase);
    }
    expect(pdf).toContain("execuções previstas na vigência do plano.");
  });

  it("laudos: sem nenhum registrado, uma linha só; a lista de atividades fecha com pelo menos 3 itens", () => {
    const pdf = ler("lib/pmoc-documento-pdf.ts");
    expect(pdf).toContain('d.paragrafo("Nenhum laudo registrado."');
    expect(pdf).toMatch(/export const ITENS_NA_QUEBRA = 3;/);
    expect(pdf).toMatch(/i === inicioDoFim \? alturas\.slice\(i\)/);
  });
});

describe("DOC-84: relatório mensal do PMOC", () => {
  it("o acumulado numa frase, com o que falta quando falta", () => {
    expect(fraseAcumulado({ devidas: 16, realizadas: 16, percentual: 100, atrasadas: 0, naoRealizadas: 0 }, "30/11/2026")).toBe("Acumulado do plano até 30/11/2026: 16 de 16 (100%).");
    expect(fraseAcumulado({ devidas: 6, realizadas: 3, percentual: 50, atrasadas: 1, naoRealizadas: 2 }, "28/02/2027")).toBe("Acumulado do plano até 28/02/2027: 3 de 6 (50%); 1 atrasada e 2 não realizadas.");
    expect(fraseAcumulado({ devidas: 0, realizadas: 0, percentual: null, atrasadas: 0, naoRealizadas: 0 }, "15/12/2026")).toBe("Acumulado do plano até 15/12/2026: nenhuma manutenção venceu ainda.");
  });

  it("o PDF não repete os cartões nem explica a tabela; a coluna é 'Técnico e observação'", () => {
    const pdf = ler("lib/pmoc-relatorio-mensal-pdf.ts");
    expect(pdf).not.toContain("d.paragrafo(r.resumoMes");
    expect(pdf).not.toContain("Cada linha é um equipamento");
    expect(pdf).toContain('titulo: "Técnico e observação"');
  });
});
