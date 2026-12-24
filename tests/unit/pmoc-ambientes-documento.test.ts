/**
 * PMOC — a RELAÇÃO DOS AMBIENTES CLIMATIZADOS no documento do plano (modelo e PDF):
 *  - a tabela: ambiente (com o setor), TAGs dos equipamentos cobertos, capacidade instalada, área, ocupantes e carga;
 *  - a linha do total (área e ocupantes); a nota "* Área estimada." só quando alguma área foi estimada;
 *  - a seção "3." vem depois dos equipamentos e as seguintes andam um número; sem ambiente, a seção não sai
 *    e a numeração fica como era;
 *  - muitos ambientes: a tabela continua nas folhas seguintes com o cabeçalho repetido.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { paginasDe, textoDoPdf } from "./pmoc-pdf-util";
import type { EstadoCronograma } from "@/lib/pmoc-cronograma";
import { montarAmbientes, montarDocumento, type DadosDocumento, type EquipamentoDoDocumento } from "@/lib/pmoc-documento";
import { gerarPdfDocumento } from "@/lib/pmoc-documento-pdf";
import type { AmbienteDados } from "@/lib/pmoc-ambientes";

const AGORA = new Date("2027-03-15T15:00:00.000Z");
const eq = (id: string, patrimonio: string, setor: string | null, localizacao: string | null, capacidade: string | null, ativo = true): EquipamentoDoDocumento => ({
  id, ativo, patrimonio, nome: `Split ${patrimonio}`, marca: "LG", modelo: "S4", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: null, tipoNome: "Split",
  capacidade, setor, localizacao, unidadeId: "u1", unidadeNome: "Sede",
});
const amb = (id: string, nome: string, setor = "", extra: Partial<AmbienteDados> = {}): AmbienteDados => ({
  id, nome, setor, areaM2: null, areaEstimada: false, ocupantesFixos: null, ocupantesFlutuantes: null, atividade: null, cargaTermicaBtuh: null, ...extra,
});
const EQUIPAMENTOS = [
  eq("q1", "AC-01", "Bloco A", "Recepção", "12.000 BTU/h"), eq("q2", "AC-02", "BLOCO A", "recepcao", "9000"),
  eq("q3", "AC-03", null, "Auditório", "5 TR"), eq("q4", "AC-04", null, "Auditório", "grande"),
  eq("q5", "AC-05", null, "Auditório", "60000", false), // inativo: não conta
];
const AMBIENTES = [
  amb("a1", "Recepção", "Bloco A", { areaM2: 42.5, ocupantesFixos: 3, ocupantesFlutuantes: 20, cargaTermicaBtuh: 20000 }),
  amb("a2", "Auditório", "", { areaM2: 120, areaEstimada: true, ocupantesFixos: 1, ocupantesFlutuantes: 80, cargaTermicaBtuh: 72000 }),
  amb("a3", "Depósito", "Bloco A"),
];

function dados(ambientes?: AmbienteDados[], equipamentos = EQUIPAMENTOS): DadosDocumento {
  const pmoc = { nome: "PMOC 2027 — Clínica (fictícia)", descricao: null, status: "PUBLICADO", ativo: true, dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", rtNome: "Eng. Paula (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-FICT", artArquivoNome: null };
  const estado: EstadoCronograma = { pmoc: { status: "PUBLICADO", ativo: true, dataInicio: pmoc.dataInicio, dataExpiracao: pmoc.dataExpiracao }, itens: [], tipos: [], equipamentos: [], execucoes: [] };
  return {
    empresa: { nome: "Ventura Climatização (fictícia)" }, cliente: { nome: "Clínica Boa Saúde (fictícia)", nomeFantasia: null, cpfCnpj: null }, unidade: { nome: "Sede" },
    itens: [], atividades: [], geradoEm: AGORA, pmoc, estado, equipamentos, ambientes,
  };
}

describe("o modelo dos ambientes", () => {
  it("as linhas em ordem de setor e nome, os equipamentos cobertos e a capacidade; o total com a marca da estimada", () => {
    const a = montarAmbientes(AMBIENTES, EQUIPAMENTOS.filter((e) => e.ativo))!;
    expect(a.linhas).toEqual([
      { ambiente: "Auditório", equipamentos: "AC-03, AC-04", capacidade: "60.000\n1 não somado", area: "120*", fixos: "1", flutuantes: "80", carga: "72.000" },
      { ambiente: "Depósito\nBloco A", equipamentos: "—", capacidade: "—", area: "—", fixos: "—", flutuantes: "—", carga: "—" },
      { ambiente: "Recepção\nBloco A", equipamentos: "AC-01, AC-02", capacidade: "21.000", area: "42,5", fixos: "3", flutuantes: "20", carga: "20.000" },
    ]);
    expect(a.total).toEqual({ area: "162,5*", fixos: "4", flutuantes: "100" });
    expect(a.estimada).toBe(true);
    expect(montarAmbientes([], EQUIPAMENTOS)).toBeNull();
    expect(montarAmbientes(undefined, EQUIPAMENTOS)).toBeNull();
  });

  it("fiscalização: a atividade do ambiente desce abaixo do setor (Portaria 3.523, Anexo I)", () => {
    const a = montarAmbientes([amb("a1", "Recepção", "Bloco A", { atividade: "Atendimento ao público" }), amb("a2", "Sala 2", "", { atividade: "Consultório" })], EQUIPAMENTOS.filter((e) => e.ativo))!;
    expect(a.linhas.map((l) => l.ambiente)).toEqual(["Sala 2\nConsultório", "Recepção\nBloco A\nAtendimento ao público"]);
  });

  it("plano de mais de um local: o ambiente vai com o local dos equipamentos dele, em ordem de local", () => {
    const equipamentos = [{ ...EQUIPAMENTOS[0], id: "x1", patrimonio: "AC-90", setor: null, localizacao: "Copa", unidadeNome: "Matriz" }, { ...EQUIPAMENTOS[0], id: "x2", patrimonio: "AC-91", setor: null, localizacao: "Sala 9", unidadeNome: "Anexo" }];
    const a = montarAmbientes([amb("a1", "Copa", ""), amb("a2", "Sala 9", ""), amb("a3", "Vazio", "")], equipamentos)!;
    expect(a.linhas.map((l) => [l.local, l.ambiente, l.equipamentos])).toEqual([["Anexo", "Sala 9", "AC-91"], ["Matriz", "Copa", "AC-90"], ["Sem equipamento no plano", "Vazio", "—"]]);
    expect(montarAmbientes([amb("a1", "Copa", "")], [equipamentos[0]])!.linhas[0].local).toBeUndefined();
  });

  it("o documento usa só os equipamentos ativos do plano", () => {
    const m = montarDocumento(dados(AMBIENTES));
    expect(m.ambientes!.linhas[0].equipamentos).toBe("AC-03, AC-04");
    expect(montarDocumento(dados()).ambientes).toBeNull();
  });
});

describe("os ambientes no PDF do documento", () => {
  it("a seção 3, depois dos equipamentos, com a tabela, o total e a nota da área estimada; as seções seguintes andam um número", async () => {
    const pdf = await gerarPdfDocumento(montarDocumento(dados(AMBIENTES)));
    const texto = await textoDoPdf(pdf.bytes);
    for (const t of [
      "3. Relação dos ambientes climatizados", "Ambiente", "Equipamentos", "Capacidade instalada (BTU/h)", "Área (m²)", "Ocupantes fixos", "Ocupantes flutuantes",
      "Carga térmica", "Recepção", "Bloco A", "AC-01, AC-02", "21.000", "42,5", "Auditório", "AC-03, AC-04", "60.000", "1 não somado", "120*", "72.000",
      "Total", "162,5*", "100", "* Área estimada.", "4. Cronograma de manutenção", "5. Planejado × executado", "6. Planejamento das atividades", "7. Ocorrências",
    ]) expect(texto.replace(/\n/g, " "), t).toContain(t);
    expect(texto.indexOf("2. Equipamentos cobertos")).toBeLessThan(texto.indexOf("3. Relação dos ambientes climatizados"));
    expect(texto.indexOf("3. Relação dos ambientes climatizados")).toBeLessThan(texto.indexOf("4. Cronograma de manutenção"));
    expect(texto).not.toContain("3. Cronograma de manutenção");
  });

  it("sem área estimada, sem a nota (e sem asterisco)", async () => {
    const texto = await textoDoPdf((await gerarPdfDocumento(montarDocumento(dados([AMBIENTES[0], AMBIENTES[2]])))).bytes);
    expect(texto).toContain("3. Relação dos ambientes climatizados");
    expect(texto).toContain("42,5");
    expect(texto).not.toContain("Área estimada");
    expect(texto).not.toContain("*");
  });

  it("sem ambiente, a seção não sai e a numeração fica como era", async () => {
    const texto = await textoDoPdf((await gerarPdfDocumento(montarDocumento(dados([])))).bytes);
    expect(texto).not.toContain("Relação dos ambientes climatizados");
    expect(texto).not.toContain("Área estimada");
    for (const t of ["2. Equipamentos cobertos", "3. Cronograma de manutenção", "4. Planejado × executado", "5. Planejamento das atividades", "6. Ocorrências"]) expect(texto, t).toContain(t);
  });

  it("muitos ambientes: a tabela passa para a folha seguinte com o cabeçalho de novo, sem folha vazia", async () => {
    const muitos = Array.from({ length: 70 }, (_, i) => amb(`m${i}`, `Sala ${String(i + 1).padStart(2, "0")}`, "Bloco B", { areaM2: 10, ocupantesFixos: 1, ocupantesFlutuantes: 2 }));
    const pdf = await gerarPdfDocumento(montarDocumento(dados(muitos)));
    const texto = await textoDoPdf(pdf.bytes);
    expect(texto.split("\n").filter((l) => l === "flutuantes").length).toBeGreaterThanOrEqual(2);
    expect(texto).toContain("Sala 70");
    expect(texto).toContain("700"); // a área total
    expect(texto).toContain("140"); // os flutuantes
    // O documento inteiro em pé
    expect((await paginasDe(pdf.bytes)).every(([w, h]) => w < h)).toBe(true);
  });
});
