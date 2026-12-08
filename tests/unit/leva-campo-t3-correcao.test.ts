/**
 * Correção do T3 (defeito de campo 05/12): "Ler etiqueta ou QR", fotografando a etiqueta do fabricante, não achava um
 * equipamento cadastrado e vinculado à OS. O formato da OS real (dados FICTÍCIOS aqui): 15 equipamentos, 11 sem nº de
 * série, 8 iguais (ELGIN HEFI18B2FB, 18000 BTU/h). Regras PURAS — as mesmas no aparelho (sem sinal) e no servidor.
 */
import { describe, expect, it } from "vitest";
import { chaveComparacao, grafiaExistente, mesmaChave } from "@/lib/texto/comparar";
import { MSG_NAO_ENCONTRADO, candidatosPorDados, combinaComEtiqueta, podeGravarSerie, porEtiqueta, textoCandidatos } from "@/lib/tecnico/leitor-etiqueta";
import { subtituloCandidato } from "@/lib/tecnico/lista-unidade";
import { aplicar } from "@/lib/tecnico/offline/estado";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { operacaoSchema } from "@/lib/tecnico/sync";
import type { EquipamentoInfo, EquipamentoTela, ExecucaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const eq = (id: string, extra: Partial<EquipamentoInfo> = {}): EquipamentoInfo => ({
  id, titulo: `Eq ${id}`, descricao: "", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null, ...extra,
});
const un = (e: EquipamentoInfo) => ({ ...e, tipoEquipamentoId: null, qr: null });
const ELGIN = { marca: "ELGIN", modelo: "HEFI18B2FB", capacidade: "18000 BTU/h" };

/** A OS do defeito: 8 ELGIN iguais sem série (salas 1..8; a 2 e a 5 já atendidas), 3 outras sem série, 4 com série */
function cenario() {
  const daOs: { equipamento: EquipamentoInfo; feito: boolean }[] = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ equipamento: eq(`e${n}`, { ...ELGIN, ambiente: `Sala ${n}`, setor: "Bloco Administrativo" }), feito: n === 2 || n === 5 })),
    { equipamento: eq("e9", { marca: "Springer", modelo: "42MACA12S5", capacidade: "12000 BTU/h", ambiente: "Copa" }), feito: false },
    { equipamento: eq("e10", { marca: "LG", modelo: "S4-Q12JA3WF", capacidade: "12000 BTU/h", ambiente: "Recepção" }), feito: false },
    { equipamento: eq("e11", { marca: "Gree", modelo: "GWC09", capacidade: "9000 BTU/h", ambiente: "Arquivo" }), feito: false },
    { equipamento: eq("e12", { marca: "Carrier", modelo: "42LVCA18", numeroSerie: "CAR-0001", ambiente: "Diretoria" }), feito: false },
    { equipamento: eq("e13", { marca: "Carrier", modelo: "42LVCA18", numeroSerie: "CAR-0002", ambiente: "RH" }), feito: false },
    { equipamento: eq("e14", { marca: "Daikin", modelo: "FTKP12", numeroSerie: "DK-77", ambiente: "TI" }), feito: false },
    { equipamento: eq("e15", { marca: "Midea", modelo: "42AFCB", numeroSerie: "MD-99", ambiente: "Compras" }), feito: false },
  ];
  // Na localização, fora da OS: mais 2 ELGIN do mesmo modelo (grafia diferente) e um Consul
  const fora = [
    eq("l1", { marca: "Elgin", modelo: "HEFI-18B2FB", capacidade: "18000", ambiente: "Sala 20" }),
    eq("l2", { marca: "elgin", modelo: "hefi 18b2fb", capacidade: "18.000 BTU/h", ambiente: "Auditório" }),
    eq("l3", { marca: "Consul", modelo: "CBN12", capacidade: "12000 BTU/h", ambiente: "Portaria", numeroSerie: "CNS-1" }),
  ];
  const r = { equipamentosUnidade: [...daOs.map((e) => un(e.equipamento)), ...fora.map(un)] } as unknown as RetratoAtividade;
  return { r, daOs };
}

describe("correção T3: a comparação é UMA regra (maiúsculas, acentos, espaços e hífens não contam)", () => {
  it("Elgin × ELGIN; HEFI-18B2FB × hefi18b2fb × 'hefi 18b2fb'; vazio nunca é igual", () => {
    expect(chaveComparacao("Elgin")).toBe(chaveComparacao("ELGIN"));
    expect(mesmaChave("HEFI-18B2FB", "hefi18b2fb")).toBe(true);
    expect(mesmaChave("HEFI 18B2FB", "hefi-18b2fb")).toBe(true);
    expect(mesmaChave("Recepção", "RECEPCAO")).toBe(true);
    expect(mesmaChave("HEFI18B2FB", "HEFI09B2FB")).toBe(false);
    expect(mesmaChave("", "")).toBe(false);
    expect(mesmaChave(null, undefined)).toBe(false);
  });

  it("combina: marca diferente nunca; com modelo dos dois lados, o modelo; sem modelo, marca + capacidade", () => {
    const e = { marca: "ELGIN", modelo: "HEFI18B2FB", capacidade: "18000 BTU/h" };
    expect(combinaComEtiqueta(e, { marca: "Elgin", modelo: "hefi-18b2fb" })).toBe(true);
    expect(combinaComEtiqueta(e, { marca: "Midea", modelo: "HEFI18B2FB" })).toBe(false);
    expect(combinaComEtiqueta(e, { marca: "elgin", capacidade: "18.000 BTU/h" })).toBe(true);
    expect(combinaComEtiqueta(e, { marca: "elgin", capacidade: "12000 BTU/h" })).toBe(false);
    expect(combinaComEtiqueta(e, { marca: "elgin" })).toBe(false);
    expect(combinaComEtiqueta({ marca: "ELGIN", modelo: null, capacidade: "18000" }, { marca: "Elgin", modelo: "HEFI18B2FB", capacidade: "18000 BTU/h" })).toBe(true);
  });
});

describe("correção T3: a OS do defeito (15 equipamentos, 11 sem série, 8 ELGIN HEFI18B2FB 18000)", () => {
  const { r, daOs } = cenario();

  it("etiqueta SEM série: os 8 da OS (pendentes primeiro, depois pela sala) e os 2 da localização — nunca 'não encontrado'", () => {
    const res = porEtiqueta(r, daOs, { marca: "Elgin", modelo: "HEFI-18B2FB", capacidade_valor: "18000", capacidade_unidade: "BTU/h" });
    expect(res.tipo).toBe("candidatos");
    if (res.tipo !== "candidatos") return;
    expect(res.daOs.map((e) => e.id)).toEqual(["e1", "e3", "e4", "e6", "e7", "e8", "e2", "e5"]);
    expect(res.daLocalizacao.map((e) => e.id)).toEqual(["l2", "l1"]); // Auditório, Sala 20
    expect(res.serie).toBeNull();
    expect(textoCandidatos(res.daOs.length, "os")).toBe("8 equipamentos deste modelo nesta OS");
    expect(textoCandidatos(res.daLocalizacao.length, "localizacao")).toBe("2 equipamentos deste modelo nesta unidade, fora da OS");
    expect(textoCandidatos(1, "os")).toBe("1 equipamento deste modelo nesta OS");
  });

  it("série que NÃO bate: os mesmos candidatos, com a série guardada (para gravar no cadastro escolhido)", () => {
    const res = porEtiqueta(r, daOs, { marca: "ELGIN", modelo: "HEFI18B2FB", numero_serie: "2206HEFI00123" });
    expect(res).toMatchObject({ tipo: "candidatos", serie: "2206HEFI00123" });
    if (res.tipo === "candidatos") expect(res.daOs).toHaveLength(8);
  });

  it("sem modelo legível: marca + capacidade acham os mesmos", () => {
    const c = candidatosPorDados(r, daOs, { marca: "elgin", capacidade: "18000 BTU/h" });
    expect(c.daOs).toHaveLength(8);
    expect(c.daLocalizacao).toHaveLength(2);
  });

  it("a série que bate ganha: a do texto, ou a do código de barras da MESMA foto (sem sinal, só ela)", () => {
    expect(porEtiqueta(r, daOs, { marca: "Carrier", modelo: "42LVCA18", numero_serie: "car 0002" })).toMatchObject({ tipo: "naOs", equipamento: { id: "e13" } });
    // sem sinal: não há leitura do texto, só os códigos da foto
    expect(porEtiqueta(r, daOs, {}, ["DK-77"])).toMatchObject({ tipo: "naOs", equipamento: { id: "e14" }, serie: "DK-77" });
    expect(porEtiqueta(r, daOs, { numero_serie: "NAO-BATE" }, ["cns1"])).toMatchObject({ tipo: "daUnidade", equipamento: { id: "l3" }, serie: "cns1" });
    // sem série que bata e sem marca/modelo: não dá para dizer (a tela diz que a etiqueta não foi lida)
    expect(porEtiqueta(r, daOs, {}, ["999"])).toEqual({ tipo: "naoAchou", serie: "999" });
  });

  it("um candidato só abre direto: na OS, o equipamento; na localização, o 'Vincular a esta OS'", () => {
    expect(porEtiqueta(r, daOs, { marca: "SPRINGER", modelo: "42-MACA-12S5" })).toMatchObject({ tipo: "naOs", equipamento: { id: "e9" } });
    expect(porEtiqueta(r, daOs, { marca: "Consul", modelo: "cbn 12", numero_serie: "OUTRA" })).toMatchObject({ tipo: "daUnidade", equipamento: { id: "l3" }, via: "serie", serie: "OUTRA" });
  });

  it("'não encontrado' só quando NADA da localização combina", () => {
    expect(porEtiqueta(r, daOs, { marca: "Elgin", modelo: "HEFI09B2FB" })).toEqual({ tipo: "naoAchou", serie: null });
    expect(porEtiqueta(r, daOs, { marca: "Fujitsu", modelo: "ASBG12", numero_serie: "FJ-1" })).toEqual({ tipo: "naoAchou", serie: "FJ-1" });
    expect(MSG_NAO_ENCONTRADO).toBe("Nenhum equipamento desta unidade combina com a etiqueta.");
  });
});

describe("correção T3: 'Gravar a série no cadastro' — só no campo vazio, pela fila", () => {
  it("oferece só com série lida e cadastro sem série; nunca a série da externa do mesmo cadastro", () => {
    expect(podeGravarSerie({ numeroSerie: null }, "2206HEFI00123")).toBe(true);
    expect(podeGravarSerie({ numeroSerie: "  " }, "2206HEFI00123")).toBe(true);
    expect(podeGravarSerie({ numeroSerie: "JA-TEM" }, "2206HEFI00123")).toBe(false);
    expect(podeGravarSerie({ numeroSerie: null }, " ")).toBe(false);
    expect(podeGravarSerie({ numeroSerie: null, externa: { numeroSerie: "EXT-1" } }, "ext 1")).toBe(false);
  });

  it("a operação: série obrigatória, até 80, formato estrito; não trava a atividade se recusada", () => {
    const base = { id: "7d1f6a52-3b0c-4c8e-9f3a-1b2c3d4e5f60", atividadeId: "a1", tipo: "gravarSerie", equipamentoId: "e1" };
    expect(operacaoSchema.safeParse({ ...base, dados: { numeroSerie: " 2206HEFI00123 " } })).toMatchObject({ success: true, data: { dados: { numeroSerie: "2206HEFI00123" } } });
    expect(operacaoSchema.safeParse({ ...base, dados: { numeroSerie: "  " } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, dados: { numeroSerie: "x".repeat(81) } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, dados: { numeroSerie: "A1", outro: 1 } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, equipamentoId: undefined, dados: { numeroSerie: "A1" } }).success).toBe(false);
    expect(NAO_TRAVAM.has("gravarSerie")).toBe(true);
  });

  it("sem sinal, a tela já mostra a série — só no cadastro vazio (o que tem série fica como está)", () => {
    const tela = (e: EquipamentoInfo) => ({ equipamento: e, feito: false } as unknown as EquipamentoTela);
    const x = { equipamentos: [tela(eq("v", { numeroSerie: null })), tela(eq("c", { numeroSerie: "ORIGINAL" }))] } as unknown as ExecucaoTela;
    const op = (equipamentoId: string) => ({ id: "op", atividadeId: "a1", tipo: "gravarSerie", equipamentoId, dados: { numeroSerie: "NOVA-9" } }) as unknown as OperacaoFila;
    const r = {} as RetratoAtividade;
    expect(aplicar(r, x, op("v")).equipamentos.map((e) => e.equipamento.numeroSerie)).toEqual(["NOVA-9", "ORIGINAL"]);
    expect(aplicar(r, x, op("c")).equipamentos.map((e) => e.equipamento.numeroSerie)).toEqual([null, "ORIGINAL"]);
  });
});

describe("correção T3 (prints): o subtítulo do candidato só traz o que diferencia", () => {
  it("setor (ou o local que não repete a sala) e TAG; nunca tipo, marca ou modelo", () => {
    const base = eq("x", { ...ELGIN, tipo: { id: "t", nome: "Split" }, ambiente: "Sala 1", local: "Sala 1" });
    expect(subtituloCandidato({ ...base, setor: "Bloco Administrativo", tag: "AC-03" })).toBe("Bloco Administrativo · TAG AC-03");
    expect(subtituloCandidato({ ...base, setor: null, tag: null })).toBe("");
    expect(subtituloCandidato({ ...base, setor: null, local: "Térreo · Copa", ambiente: null })).toBe("");
    expect(subtituloCandidato({ ...base, setor: " ", local: "Anexo", tag: " AC-9 " })).toBe("Anexo · TAG AC-9");
  });
});

describe("correção T3: setor/ambiente — a grafia que a localização já tem", () => {
  it("igual sem maiúscula, acento ou espaço → a existente; diferente → o digitado (aparado); vazio → null", () => {
    const setores = ["Bloco Administrativo", "Térreo"];
    expect(grafiaExistente("Bloco administrativo", setores)).toBe("Bloco Administrativo");
    expect(grafiaExistente("  bloco   ADMINISTRATIVO ", setores)).toBe("Bloco Administrativo");
    expect(grafiaExistente("terreo", setores)).toBe("Térreo");
    expect(grafiaExistente(" Bloco  B ", setores)).toBe("Bloco B");
    expect(grafiaExistente("  ", setores)).toBeNull();
    expect(grafiaExistente(undefined, setores)).toBeNull();
    expect(grafiaExistente("Sala 1", [null, "", "  "])).toBe("Sala 1");
  });
});
