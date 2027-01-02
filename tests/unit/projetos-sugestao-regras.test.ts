/**
 * Projetos / obras (O-5, PR D) — a sugestão de contrato ou PMOC depois da entrega, regras puras: cada condição da
 * sugestão, o equipamento coberto por plano PMOC e por contrato de manutenção do local, a dispensa e a volta com
 * equipamento novo, o texto e os links da tela de criação; a capacidade instalada no local e o PMOC obrigatório por lei.
 * Dados fictícios.
 *   npx vitest run tests/unit/projetos-sugestao-regras
 */
import { describe, expect, it } from "vitest";
import {
  BTUH_POR_TR, capacidadeBtuh, capacidadeDoLocal, contratoCobre, descricaoContratoDaObra, DICA_PMOC_OBRIGATORIO, dispensaValendo, idsDaUrl, LIMITE_PMOC_OBRIGATORIO_BTUH,
  linkContrato, linkPmoc, localDoPmoc, obrigatoriedadePmoc, origemObraDaUrl, pmocCobre, pmocObrigatorioPorLei, ROTULO_PMOC_OBRIGATORIO, sugestaoDaEntrega,
  textoDispensa, textoSemCapacidade, textoSugestao, textoTotalLocal, type EntradaSugestao, type EquipamentoDaObra,
} from "@/lib/projetos/sugestao";
import { ACOES_HISTORICO, labelAcao } from "@/lib/projetos/regras";

const HOJE = "2027-03-15";
const eq = (id: string, extra: Partial<EquipamentoDaObra> = {}): EquipamentoDaObra => ({ id, unidadeId: "u1", ativo: true, criadoEm: "2027-03-01T12:00:00.000Z", pmocs: [], ...extra });
const entrada = (extra: Partial<EntradaSugestao> = {}): EntradaSugestao => ({
  situacao: "ENTREGUE", ativo: true, clienteId: "c1", equipamentos: [eq("e1"), eq("e2")], contratosPorLocal: {}, dispensadaEm: null, hoje: HOJE, ...extra,
});
const PMOC_VIGENTE = { ativo: true, clienteId: "c1", dataExpiracao: "2027-12-31" };
const CONTRATO_ATIVO = { status: "ATIVO", tipo: "MANUTENCAO_PREVENTIVA", dataFim: null };

describe("quando sugerir", () => {
  it("a obra entregue (ou encerrada), ativa, com equipamento sem cobertura: contrato e PMOC, com os ids", () => {
    expect(sugestaoDaEntrega(entrada())).toEqual({ contrato: true, pmoc: true, equipamentos: 2, semCobertura: ["e1", "e2"] });
    expect(sugestaoDaEntrega(entrada({ situacao: "ENCERRADO" }))).toMatchObject({ semCobertura: ["e1", "e2"] });
  });
  it("o PMOC é sempre sugerido junto; o motivo só vem da capacidade do local (obrigatoriedadePmoc)", () => {
    expect(sugestaoDaEntrega(entrada())!.pmoc).toBe(true);
    expect(sugestaoDaEntrega(entrada())).not.toHaveProperty("motivoPmoc");
  });
  it("antes da entrega, nada (em execução, pausada, cancelada)", () => {
    for (const s of ["EM_ORCAMENTO", "APROVADO", "EM_EXECUCAO", "PAUSADO", "CANCELADO"]) expect(sugestaoDaEntrega(entrada({ situacao: s })), s).toBeNull();
  });
  it("a obra inativa: nada", () => {
    expect(sugestaoDaEntrega(entrada({ ativo: false }))).toBeNull();
  });
  it("sem equipamento instalado, ou só inativos: nada; o inativo não conta no total", () => {
    expect(sugestaoDaEntrega(entrada({ equipamentos: [] }))).toBeNull();
    expect(sugestaoDaEntrega(entrada({ equipamentos: [eq("e1", { ativo: false })] }))).toBeNull();
    expect(sugestaoDaEntrega(entrada({ equipamentos: [eq("e1", { ativo: false }), eq("e2")] }))).toMatchObject({ equipamentos: 1, semCobertura: ["e2"] });
  });
  it("todos cobertos: nada; parte coberta: só os outros", () => {
    expect(sugestaoDaEntrega(entrada({ equipamentos: [eq("e1", { pmocs: [PMOC_VIGENTE] }), eq("e2", { pmocs: [PMOC_VIGENTE] })] }))).toBeNull();
    expect(sugestaoDaEntrega(entrada({ equipamentos: [eq("e1", { pmocs: [PMOC_VIGENTE] }), eq("e2")] }))).toEqual({ contrato: true, pmoc: true, equipamentos: 2, semCobertura: ["e2"] });
  });
});

describe("coberto por plano PMOC", () => {
  it("ativo, do mesmo cliente e não expirado (o dia da expiração ainda vale); o rascunho conta", () => {
    expect(pmocCobre(PMOC_VIGENTE, "c1", HOJE)).toBe(true);
    expect(pmocCobre({ ...PMOC_VIGENTE, dataExpiracao: HOJE }, "c1", HOJE)).toBe(true);
    expect(pmocCobre({ ...PMOC_VIGENTE, dataExpiracao: "2027-03-14" }, "c1", HOJE)).toBe(false);
    expect(pmocCobre({ ...PMOC_VIGENTE, ativo: false }, "c1", HOJE)).toBe(false);
    expect(pmocCobre({ ...PMOC_VIGENTE, clienteId: "c2" }, "c1", HOJE)).toBe(false);
  });
  it("o expirado e o inativo não cobrem: a sugestão continua", () => {
    const e1 = eq("e1", { pmocs: [{ ...PMOC_VIGENTE, dataExpiracao: "2027-01-31" }, { ...PMOC_VIGENTE, ativo: false }] });
    expect(sugestaoDaEntrega(entrada({ equipamentos: [e1] }))).toMatchObject({ semCobertura: ["e1"] });
  });
});

describe("coberto por contrato de manutenção do local", () => {
  it("de manutenção (e assistência técnica), ativo, em renovação ou aguardando assinatura, sem fim antes de hoje", () => {
    expect(contratoCobre(CONTRATO_ATIVO, HOJE)).toBe(true);
    for (const tipo of ["MANUTENCAO_CORRETIVA", "MANUTENCAO_COMPLETA", "ASSISTENCIA_TECNICA"]) expect(contratoCobre({ ...CONTRATO_ATIVO, tipo }, HOJE), tipo).toBe(true);
    for (const status of ["EM_RENOVACAO", "AGUARDANDO_ASSINATURA"]) expect(contratoCobre({ ...CONTRATO_ATIVO, status }, HOJE), status).toBe(true);
    expect(contratoCobre({ ...CONTRATO_ATIVO, dataFim: HOJE }, HOJE)).toBe(true);
  });
  it("instalação e locação não cobrem; suspenso, encerrado, cancelado, vencido e o fim antes de hoje também não", () => {
    for (const tipo of ["INSTALACAO", "LOCACAO"]) expect(contratoCobre({ ...CONTRATO_ATIVO, tipo }, HOJE), tipo).toBe(false);
    for (const status of ["SUSPENSO", "ENCERRADO", "CANCELADO", "VENCIDO"]) expect(contratoCobre({ ...CONTRATO_ATIVO, status }, HOJE), status).toBe(false);
    expect(contratoCobre({ ...CONTRATO_ATIVO, dataFim: "2027-03-14" }, HOJE)).toBe(false);
  });
  it("o contrato vale para o local do equipamento: o do outro local não cobre", () => {
    const e = [eq("e1"), eq("e2", { unidadeId: "u2" })];
    expect(sugestaoDaEntrega(entrada({ equipamentos: e, contratosPorLocal: { u1: [CONTRATO_ATIVO] } }))).toMatchObject({ contrato: true, semCobertura: ["e2"] });
    expect(sugestaoDaEntrega(entrada({ equipamentos: e, contratosPorLocal: { u1: [CONTRATO_ATIVO], u2: [{ ...CONTRATO_ATIVO, status: "CANCELADO" }, CONTRATO_ATIVO] } }))).toBeNull();
  });
});

describe("a dispensa ('Agora não')", () => {
  it("esconde o cartão; equipamento cadastrado depois traz de volta; o de antes não", () => {
    expect(sugestaoDaEntrega(entrada({ dispensadaEm: "2027-03-10T12:00:00.000Z" }))).toBeNull();
    const novo = eq("e3", { criadoEm: "2027-03-11T09:00:00.000Z" });
    expect(sugestaoDaEntrega(entrada({ dispensadaEm: "2027-03-10T12:00:00.000Z", equipamentos: [eq("e1"), novo] }))).toMatchObject({ semCobertura: ["e1", "e3"] });
    expect(dispensaValendo("2027-03-10T12:00:00.000Z", [{ criadoEm: "2027-03-10T12:00:00.000Z" }])).toBe(true);
    expect(dispensaValendo("2027-03-10T12:00:00.000Z", [{ criadoEm: "2027-03-10T12:00:00.001Z" }])).toBe(false);
    expect(dispensaValendo(null, [{ criadoEm: "2027-03-10T12:00:00.000Z" }])).toBe(false);
  });
  it("o texto da trilha começa por 'Dispensou'; o rótulo da ação na trilha", () => {
    expect(textoDispensa(1)).toBe("Dispensou a sugestão de contrato de manutenção ou plano PMOC (1 equipamento sem cobertura).");
    expect(textoDispensa(3)).toBe("Dispensou a sugestão de contrato de manutenção ou plano PMOC (3 equipamentos sem cobertura).");
    expect(ACOES_HISTORICO.SUGESTAO).toBe("Sugestão de contrato ou PMOC");
    expect(labelAcao("SUGESTAO")).toBe("Sugestão de contrato ou PMOC");
  });
});

describe("o texto e os links", () => {
  it("o texto pelo que falta e pela parte coberta", () => {
    expect(textoSugestao({ contrato: true, pmoc: true, equipamentos: 3, semCobertura: ["a", "b", "c"] })).toBe("3 equipamentos instalados sem contrato de manutenção nem plano PMOC");
    expect(textoSugestao({ contrato: true, pmoc: false, equipamentos: 1, semCobertura: ["a"] })).toBe("1 equipamento instalado sem contrato de manutenção");
    expect(textoSugestao({ contrato: false, pmoc: true, equipamentos: 5, semCobertura: ["a", "b"] })).toBe("2 de 5 equipamentos instalados sem plano PMOC");
  });
  it("os links da tela de criação; a lista da URL só com ids; a obra de origem com o formato do número", () => {
    expect(linkContrato({ clienteId: "c1", unidadeIds: ["u1", "u2"], numero: "OBR-7" })).toBe("/contratos/novo?clienteId=c1&unidadeIds=u1,u2&origemObra=OBR-7");
    expect(linkPmoc({ clienteId: "c1", unidadeId: "u1", equipamentoIds: ["a", "b"], numero: "OBR-7" })).toBe("/pmoc/novo?clienteId=c1&unidadeId=u1&equipamentoIds=a,b&origemObra=OBR-7");
    expect(idsDaUrl("a, b,,a,<x>,c")).toEqual(["a", "b", "c"]);
    expect(idsDaUrl(null)).toEqual([]);
    expect(origemObraDaUrl("OBR-2027-0012")).toBe("OBR-2027-0012");
    expect(origemObraDaUrl("<script>")).toBeNull();
    expect(descricaoContratoDaObra("OBR-7")).toBe("Manutenção dos equipamentos da obra OBR-7");
  });
});

describe("a capacidade do local e o PMOC obrigatório por lei", () => {
  it("as constantes: 1 TR = 12.000 BTU/h; o limite é 60.000 BTU/h (5 TR); o selo e a dica", () => {
    expect(BTUH_POR_TR).toBe(12_000);
    expect(LIMITE_PMOC_OBRIGATORIO_BTUH).toBe(60_000);
    expect(LIMITE_PMOC_OBRIGATORIO_BTUH).toBe(5 * BTUH_POR_TR);
    expect(ROTULO_PMOC_OBRIGATORIO).toBe("Obrigatório por lei");
    expect(DICA_PMOC_OBRIGATORIO).toBe("Lei 13.589/2018 e Portaria 3.523/1998: sistemas a partir de 60.000 BTU/h precisam de PMOC.");
  });
  it("a leitura do texto livre: BTU/h, BTU, Btus, TR (com vírgula), o número sem unidade é BTU/h", () => {
    expect(capacidadeBtuh("12.000 BTU/h")).toBe(12_000);
    expect(capacidadeBtuh("12000 btu")).toBe(12_000);
    expect(capacidadeBtuh("18.000 Btus")).toBe(18_000);
    expect(capacidadeBtuh("9000BTU/H")).toBe(9_000);
    expect(capacidadeBtuh("5 TR")).toBe(5 * BTUH_POR_TR);
    expect(capacidadeBtuh("7,5 TR")).toBe(90_000);
    expect(capacidadeBtuh("7.5 tr")).toBe(90_000);
    expect(capacidadeBtuh("60000")).toBe(60_000);
    expect(capacidadeBtuh(" 1.234,5 BTU ")).toBe(1_235);
  });
  it("outra unidade, ilegível, vazio ou zero: sem capacidade", () => {
    for (const t of ["3 kW", "10.000 kcal/h", "grande", "12 mil BTU", "", "   ", null, undefined, "0", "0 TR"]) expect(capacidadeBtuh(t), String(t)).toBeNull();
  });
  it("a soma do local: só as legíveis; as outras contam como sem capacidade", () => {
    expect(capacidadeDoLocal(["12.000 BTU/h", "5 TR", "3 kW", null, ""])).toEqual({ capacidadeBtuh: 72_000, semCapacidade: 3 });
    expect(capacidadeDoLocal([])).toEqual({ capacidadeBtuh: 0, semCapacidade: 0 });
  });
  it("o limite: exatamente 60.000 BTU/h é obrigatório; 59.999 não", () => {
    expect(pmocObrigatorioPorLei(LIMITE_PMOC_OBRIGATORIO_BTUH)).toBe(true);
    expect(pmocObrigatorioPorLei(LIMITE_PMOC_OBRIGATORIO_BTUH - 1)).toBe(false);
    expect(obrigatoriedadePmoc(capacidadeDoLocal(["5 TR"]))).toEqual({ pmocObrigatorio: true, capacidadeBtuh: 60_000, semCapacidade: 0, motivoPmoc: DICA_PMOC_OBRIGATORIO });
    expect(obrigatoriedadePmoc(capacidadeDoLocal(["48.000 BTU/h", "11999", "3 kW"]))).toEqual({ pmocObrigatorio: false, capacidadeBtuh: 59_999, semCapacidade: 1 });
  });
  it("os textos do cartão", () => {
    expect(textoTotalLocal(72_000)).toBe("Total no local: 72.000 BTU/h");
    expect(textoSemCapacidade(1)).toBe("1 equipamento sem capacidade em BTU/h ou TR");
    expect(textoSemCapacidade(3)).toBe("3 equipamentos sem capacidade em BTU/h ou TR");
  });
  it("o local do PMOC: o da obra (ou o de mais equipamentos sem cobertura); outro local só se ele atinge o limite e esse não", () => {
    const sem = [{ unidadeId: "u1" }, { unidadeId: "u2" }, { unidadeId: "u2" }, { unidadeId: "u3" }];
    const cap = (u1: number, u2: number, u3: number) => ({ u1: { capacidadeBtuh: u1, semCapacidade: 0 }, u2: { capacidadeBtuh: u2, semCapacidade: 0 }, u3: { capacidadeBtuh: u3, semCapacidade: 0 } });
    expect(localDoPmoc({ unidadeIdObra: "u1", semCobertura: sem, capacidadePorLocal: cap(0, 0, 0) })).toBe("u1");
    expect(localDoPmoc({ unidadeIdObra: null, semCobertura: sem, capacidadePorLocal: cap(0, 0, 0) })).toBe("u2");
    expect(localDoPmoc({ unidadeIdObra: "uFora", semCobertura: sem, capacidadePorLocal: {} })).toBe("u2");
    expect(localDoPmoc({ unidadeIdObra: "u1", semCobertura: sem, capacidadePorLocal: cap(60_000, 90_000, 0) })).toBe("u1");
    expect(localDoPmoc({ unidadeIdObra: "u1", semCobertura: sem, capacidadePorLocal: cap(59_999, 60_000, 72_000) })).toBe("u3");
    expect(localDoPmoc({ unidadeIdObra: "u1", semCobertura: sem, capacidadePorLocal: cap(59_999, 59_999, 0) })).toBe("u1");
  });
});
