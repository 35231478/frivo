/**
 * PMOC — o LAUDO DA QUALIDADE DO AR no documento do plano (regra pura e PDF).
 *  - o último laudo de cada local: coleta, laboratório, validade, resultado e a situação na data de emissão;
 *  - local sem laudo diz "Nenhum laudo registrado"; sem locais (dado antigo), a seção não sai;
 *  - o PDF: a seção "7. Qualidade do ar interior", depois das ocorrências.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { textoDoPdf } from "./pmoc-pdf-util";
import type { EstadoCronograma } from "@/lib/pmoc-cronograma";
import { linhasDosLaudos, montarDocumento, type DadosDocumento, type LaudoDoDocumento } from "@/lib/pmoc-documento";
import { gerarPdfDocumento } from "@/lib/pmoc-documento-pdf";

const AGORA = new Date("2027-03-15T15:00:00.000Z"); // 15/03/2027 em Brasília
const laudo = (validade: string, extra: Partial<NonNullable<LaudoDoDocumento["laudo"]>> = {}) => ({
  dataColeta: "2026-12-10", laboratorio: "Lab Ar Puro (fictício)", validade, resultado: "CONFORME", observacao: null, ...extra,
});

describe("as linhas do laudo", () => {
  it("vigente, vencendo, vencido e sem laudo — a situação na data de emissão, com a antecedência da empresa", () => {
    const linhas = linhasDosLaudos({ geradoEm: AGORA, diasAvisoLaudo: 30, laudos: [
      { local: "Sede Centro", laudo: laudo("2027-06-10") },
      { local: "Anexo Norte", laudo: laudo("2027-03-25", { resultado: "NAO_CONFORME", observacao: "Fungos acima do limite na sala 2" }) },
      { local: "Galpão", laudo: laudo("2027-03-12", { dataColeta: "2026-09-12" }) },
      { local: "Loja", laudo: laudo("2027-03-15") },
      { local: "Depósito", laudo: null },
    ] });
    expect(linhas).toEqual([
      { local: "Sede Centro", coleta: "10/12/2026", laboratorio: "Lab Ar Puro (fictício)", validade: "10/06/2027", resultado: "Conforme", situacao: "Vigente · vence em 87 dias", observacao: "" },
      { local: "Anexo Norte", coleta: "10/12/2026", laboratorio: "Lab Ar Puro (fictício)", validade: "25/03/2027", resultado: "Não conforme", situacao: "Vencendo · vence em 10 dias", observacao: "Fungos acima do limite na sala 2" },
      { local: "Galpão", coleta: "12/09/2026", laboratorio: "Lab Ar Puro (fictício)", validade: "12/03/2027", resultado: "Conforme", situacao: "Vencido · venceu há 3 dias", observacao: "" },
      { local: "Loja", coleta: "10/12/2026", laboratorio: "Lab Ar Puro (fictício)", validade: "15/03/2027", resultado: "Conforme", situacao: "Vencendo · vence hoje", observacao: "" },
      { local: "Depósito", coleta: "—", laboratorio: "—", validade: "—", resultado: "—", situacao: "Nenhum laudo registrado", observacao: "" },
    ]);
  });

  it("a antecedência vem da empresa (sem ela, a padrão); sem a lista, nada", () => {
    expect(linhasDosLaudos({ geradoEm: AGORA, diasAvisoLaudo: 5, laudos: [{ local: "A", laudo: laudo("2027-03-25") }] })[0].situacao).toBe("Vigente · vence em 10 dias");
    expect(linhasDosLaudos({ geradoEm: AGORA, laudos: [{ local: "A", laudo: laudo("2027-04-10") }] })[0].situacao).toBe("Vencendo · vence em 26 dias"); // padrão: 30
    expect(linhasDosLaudos({ geradoEm: AGORA })).toEqual([]);
  });
});

function dados(laudos?: LaudoDoDocumento[]): DadosDocumento {
  const pmoc = { nome: "PMOC 2027 — Clínica (fictícia)", descricao: null, status: "PUBLICADO", ativo: true, dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", rtNome: "Eng. Paula (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-FICT", artArquivoNome: null };
  const estado: EstadoCronograma = { pmoc: { status: "PUBLICADO", ativo: true, dataInicio: pmoc.dataInicio, dataExpiracao: pmoc.dataExpiracao }, itens: [], tipos: [], equipamentos: [], execucoes: [] };
  return {
    empresa: { nome: "Ventura Climatização (fictícia)" }, cliente: { nome: "Clínica Boa Saúde (fictícia)", nomeFantasia: null, cpfCnpj: null }, unidade: { nome: "Sede Centro" },
    itens: [], atividades: [], geradoEm: AGORA, pmoc, estado, equipamentos: [], laudos, diasAvisoLaudo: 30,
  };
}

describe("o laudo no PDF do documento", () => {
  it("a seção 7, depois das ocorrências, com a tabela e a observação", async () => {
    const m = montarDocumento(dados([{ local: "Sede Centro", laudo: laudo("2027-06-10", { resultado: "NAO_CONFORME", observacao: "Fungos acima do limite" }) }, { local: "Anexo Norte", laudo: null }]));
    expect(m.laudos.map((l) => [l.local, l.resultado, l.situacao])).toEqual([["Sede Centro", "Não conforme", "Vigente · vence em 87 dias"], ["Anexo Norte", "—", "Nenhum laudo registrado"]]);
    const texto = await textoDoPdf((await gerarPdfDocumento(m)).bytes);
    for (const t of [
      "7. Qualidade do ar interior", "Resolução RE nº 09/2003 da Anvisa", "Local", "Coleta", "Laboratório", "Validade", "Resultado", "Situação",
      "Sede Centro", "10/12/2026", "Lab Ar Puro (fictício)", "Fungos acima do limite", "10/06/2027", "Não conforme", "Anexo Norte", "Nenhum laudo registrado",
    ]) expect(texto.replace(/\n/g, " "), t).toContain(t);
    expect(texto.indexOf("6. Ocorrências")).toBeLessThan(texto.indexOf("7. Qualidade do ar interior"));
    expect(texto.indexOf("7. Qualidade do ar interior")).toBeLessThan(texto.indexOf("Responsável pelo estabelecimento"));
  });

  it("sem a lista de locais (dado de antes), a seção não sai", async () => {
    const texto = await textoDoPdf((await gerarPdfDocumento(montarDocumento(dados()))).bytes);
    expect(texto).not.toContain("Qualidade do ar interior");
  });
});
