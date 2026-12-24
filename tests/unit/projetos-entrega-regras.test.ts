/**
 * Projetos / obras (O-5, PR C) — as regras puras da entrega da obra: a garantia (a conta dos meses e o fim do mês), a
 * trava das pendências, o start-up de cada equipamento, as linhas do contrato que viram equipamentos, a validação do lote
 * e o token do termo. Dados fictícios.
 *   npx vitest run tests/unit/projetos-entrega-regras
 */
import { describe, expect, it } from "vitest";
import { dataBR } from "@/lib/projetos/regras";
import {
  textoSituacaoTermo,
  acaoPendenciaSchema, assinaturaTermoSchema, caminhoPublicoTermo, contarAbertas, equipamentosDaLinha, expandirLinhaContrato, garantiaDaObra, garantiaSchema,
  linhaVazia, MAX_LINHAS_LOTE, MSG_PENDENCIAS_ABERTAS, pendenciaSchema, pendenciaVencida, recebeGarantiaDaObra, repetirAbaixo, somarMeses, statusStartup,
  textoTrilhaPendencia, tokenTermoValido, travaDaEntrega, validarLinhas, type RegistroStartup,
} from "@/lib/projetos/entrega";

describe("a garantia da obra", () => {
  it("soma os meses ao dia da entrega", () => {
    expect(somarMeses("2027-03-15", 12)).toBe("2028-03-15");
    expect(somarMeses("2027-03-15", 1)).toBe("2027-04-15");
    expect(somarMeses("2027-11-10", 3)).toBe("2028-02-10");
    expect(somarMeses("2027-03-15", 24)).toBe("2029-03-15");
  });
  it("o dia que não existe no mês de chegada fica no último dia dele", () => {
    expect(somarMeses("2027-01-31", 1)).toBe("2027-02-28");
    expect(somarMeses("2028-01-31", 1)).toBe("2028-02-29");
    expect(somarMeses("2028-02-29", 12)).toBe("2029-02-28");
    expect(somarMeses("2027-08-31", 6)).toBe("2028-02-29");
    expect(somarMeses("2027-05-31", 1)).toBe("2027-06-30");
  });
  it("sem entrega ou sem meses, nenhuma garantia", () => {
    expect(garantiaDaObra("2027-03-15", 12)).toEqual({ inicio: "2027-03-15", ate: "2028-03-15" });
    expect(garantiaDaObra(null, 12)).toBeNull();
    expect(garantiaDaObra("2027-03-15", null)).toBeNull();
    expect(garantiaDaObra("2027-03-15", 0)).toBeNull();
  });
  it("só o equipamento sem garantia nenhuma recebe a da obra (a do fabricante fica)", () => {
    expect(recebeGarantiaDaObra({ garantiaInicio: null, garantiaAte: null })).toBe(true);
    expect(recebeGarantiaDaObra({ garantiaInicio: null, garantiaAte: new Date("2029-01-01") })).toBe(false);
    expect(recebeGarantiaDaObra({ garantiaInicio: new Date("2026-01-01"), garantiaAte: null })).toBe(false);
  });
  it("os meses: vazio é sem garantia; de 1 a 240, inteiros", () => {
    expect(garantiaSchema.parse({ garantiaMeses: "" })).toEqual({ garantiaMeses: null });
    expect(garantiaSchema.parse({ garantiaMeses: "12" })).toEqual({ garantiaMeses: 12 });
    for (const v of [0, 241, 1.5, "abc"]) expect(garantiaSchema.safeParse({ garantiaMeses: v }).success).toBe(false);
  });
});

describe("as pendências da obra", () => {
  it("a trava: nenhuma aberta; resolvidas e justificadas não travam", () => {
    expect(travaDaEntrega([])).toBeNull();
    expect(travaDaEntrega([{ situacao: "RESOLVIDA" }, { situacao: "JUSTIFICADA" }])).toBeNull();
    expect(travaDaEntrega([{ situacao: "ABERTA" }, { situacao: "RESOLVIDA" }])).toBe("Resolva ou justifique a pendência aberta.");
    expect(travaDaEntrega([{ situacao: "ABERTA" }, { situacao: "ABERTA" }, { situacao: "JUSTIFICADA" }])).toBe("Resolva ou justifique as 2 pendências abertas.");
    expect(MSG_PENDENCIAS_ABERTAS(3)).toBe("Resolva ou justifique as 3 pendências abertas.");
    expect(contarAbertas([{ situacao: "ABERTA" }, { situacao: "ABERTA" }])).toBe(2);
  });
  it("vencida: o prazo passou e ainda está aberta", () => {
    expect(pendenciaVencida({ situacao: "ABERTA", prazo: "2027-03-01" }, "2027-03-02")).toBe(true);
    expect(pendenciaVencida({ situacao: "ABERTA", prazo: "2027-03-02" }, "2027-03-02")).toBe(false);
    expect(pendenciaVencida({ situacao: "RESOLVIDA", prazo: "2027-03-01" }, "2027-03-02")).toBe(false);
    expect(pendenciaVencida({ situacao: "ABERTA", prazo: null }, "2027-03-02")).toBe(false);
  });
  it("justificar pede o texto (no campo); a descrição é obrigatória; o prazo é uma data", () => {
    const j = acaoPendenciaSchema.safeParse({ acao: "JUSTIFICAR", justificativa: "  " });
    expect(j.success).toBe(false);
    expect(!j.success && j.error.issues.map((i) => [i.path.join("."), i.message])).toEqual([["justificativa", "Informe a justificativa."]]);
    expect(acaoPendenciaSchema.parse({ acao: "RESOLVER" })).toEqual({ acao: "RESOLVER", justificativa: null });
    expect(pendenciaSchema.safeParse({ descricao: "" }).success).toBe(false);
    expect(pendenciaSchema.safeParse({ descricao: "Rejunte da casa de máquinas", prazo: "2027-02-30" }).success).toBe(false);
    expect(pendenciaSchema.parse({ descricao: " Rejunte ", prazo: "2027-03-10", responsavelId: "" })).toEqual({ descricao: "Rejunte", prazo: "2027-03-10", responsavelId: null });
  });
  it("o texto da trilha", () => {
    expect(textoTrilhaPendencia("CRIOU", "Pintura do shaft", "prazo 10/03/2027")).toBe("Pendência aberta: Pintura do shaft (prazo 10/03/2027)");
    expect(textoTrilhaPendencia("JUSTIFICAR", "Pintura do shaft", "Pintura a cargo do cliente (fictício)")).toBe("Pendência justificada: Pintura do shaft — Justificativa: Pintura a cargo do cliente (fictício)");
    expect(textoTrilhaPendencia("REABRIR", "Pintura do shaft")).toBe("Pendência reaberta: Pintura do shaft");
  });
});

describe("o start-up de cada equipamento", () => {
  const r = (x: Partial<RegistroStartup>): RegistroStartup => ({ osNumero: "OS-1", osStatus: "AGENDADA", atividadeStatus: "AGENDADA", feito: false, concluidaEm: null, referencia: "2027-03-01T15:00:00.000Z", ...x });
  it("sem passagem nenhuma: sem start-up", () => {
    expect(statusStartup([])).toEqual({ estado: "SEM", texto: "Sem start-up", osNumero: null, data: null });
  });
  it("a atividade aberta: em andamento; a concluída com o equipamento atendido: concluído com a data e a OS", () => {
    expect(statusStartup([r({ osNumero: "OS-7" })]).texto).toBe("Em andamento");
    const c = statusStartup([r({ osNumero: "OS-7", osStatus: "CONCLUIDA", atividadeStatus: "CONCLUIDA", feito: true, concluidaEm: "2027-03-05T14:00:00.000Z", referencia: "2027-03-05T14:00:00.000Z" })]);
    expect(c).toEqual({ estado: "CONCLUIDO", texto: "Concluído em 05/03/2027 (OS-7)", osNumero: "OS-7", data: "2027-03-05" });
  });
  it("a cancelada e a concluída sem o equipamento atendido não contam; vale a mais recente", () => {
    expect(statusStartup([r({ osStatus: "CANCELADA" }), r({ atividadeStatus: "CANCELADA" })]).estado).toBe("SEM");
    expect(statusStartup([r({ atividadeStatus: "CONCLUIDA", feito: false })]).estado).toBe("SEM");
    const antiga = r({ osNumero: "OS-2", atividadeStatus: "CONCLUIDA", osStatus: "CONCLUIDA", feito: true, concluidaEm: "2027-02-01T12:00:00.000Z", referencia: "2027-02-01T12:00:00.000Z" });
    const nova = r({ osNumero: "OS-9", referencia: "2027-03-10T12:00:00.000Z" });
    expect(statusStartup([antiga, nova])).toMatchObject({ estado: "ANDAMENTO", osNumero: "OS-9" });
    expect(statusStartup([nova, { ...antiga, referencia: "2027-04-01T12:00:00.000Z", concluidaEm: "2027-04-01T12:00:00.000Z" }]).texto).toBe("Concluído em 01/04/2027 (OS-2)");
  });
  it("o dia é o de Brasília quando quem chama passa a conversão", () => {
    const c = statusStartup([r({ atividadeStatus: "CONCLUIDA", feito: true, concluidaEm: "2027-03-06T01:30:00.000Z", referencia: "2027-03-06T01:30:00.000Z" })], () => "2027-03-05");
    expect(c.texto).toBe("Concluído em 05/03/2027 (OS-1)");
  });
});

describe("as linhas do contrato viram equipamentos sugeridos", () => {
  const item = { id: "i1", descricao: "Split hi-wall 12.000 BTU/h (fictício)", unidade: "un", quantidade: 3 };
  it("a quantidade inteira vira tantas linhas, com a descrição à vista", () => {
    const l = expandirLinhaContrato(item);
    expect(l).toHaveLength(3);
    expect(l[0]).toEqual(linhaVazia({ itemId: "i1", descricaoItem: "Split hi-wall 12.000 BTU/h (fictício)" }));
    expect(equipamentosDaLinha(2.5)).toBe(2);
    expect(equipamentosDaLinha(0.5)).toBe(0);
    expect(expandirLinhaContrato({ ...item, quantidade: 0.4 })).toEqual([]);
  });
  it("respeita o limite do lote", () => {
    expect(expandirLinhaContrato({ ...item, quantidade: 500 })).toHaveLength(MAX_LINHAS_LOTE);
    expect(expandirLinhaContrato({ ...item, quantidade: 5 }, MAX_LINHAS_LOTE - 2)).toHaveLength(2);
  });
  it("repetir para as linhas abaixo: tipo, marca, modelo e capacidade; série e TAG não", () => {
    const base = expandirLinhaContrato(item).map((l, i) => ({ ...l, numeroSerie: `S${i}` }));
    base[0] = { ...base[0], tipoEquipamentoId: "t1", marca: "Marca (fictícia)", modelo: "M-12", capacidade: "12.000 BTU/h", patrimonio: "TAG-1" };
    const r = repetirAbaixo(base, 0);
    expect(r.map((l) => [l.marca, l.modelo, l.capacidade, l.tipoEquipamentoId, l.numeroSerie, l.patrimonio])).toEqual([
      ["Marca (fictícia)", "M-12", "12.000 BTU/h", "t1", "S0", "TAG-1"], ["Marca (fictícia)", "M-12", "12.000 BTU/h", "t1", "S1", ""], ["Marca (fictícia)", "M-12", "12.000 BTU/h", "t1", "S2", ""],
    ]);
  });
  it("repetir não passa para outro item do contrato; o mesmo item em outra linha do contrato recebe", () => {
    const base = [
      ...expandirLinhaContrato({ ...item, quantidade: 2 }), ...expandirLinhaContrato({ id: "i2", descricao: "Condensadora 28 HP (fictícia)", unidade: "un", quantidade: 1 }),
      ...expandirLinhaContrato({ ...item, id: "aditivo", quantidade: 1 }),
    ];
    base[0] = { ...base[0], tipoEquipamentoId: "t1", marca: "Marca (fictícia)", modelo: "M-12" };
    expect(repetirAbaixo(base, 0).map((l) => l.modelo)).toEqual(["M-12", "M-12", "", "M-12"]);
    // As linhas avulsas (sem item) repetem entre si
    expect(repetirAbaixo([linhaVazia({ modelo: "A" }), linhaVazia()], 0).map((l) => l.modelo)).toEqual(["A", "A"]);
  });
  it("cada linha com as regras do cadastro: o erro vai para o campo da linha", () => {
    const { ok, campos } = validarLinhas([
      { tipoEquipamentoId: "t1", marca: "Marca (fictícia)", modelo: "M-12" },
      { tipoEquipamentoId: "", marca: " ", modelo: "M-12" },
      { tipoEquipamentoId: "t1", marca: "Marca (fictícia)", modelo: "" },
    ]);
    expect(ok).toHaveLength(1);
    expect(campos).toEqual({ "linha:1.tipoEquipamentoId": "Escolha o tipo.", "linha:1.marca": "Marca é obrigatória", "linha:2.modelo": "Modelo é obrigatório" });
  });
});

describe("o termo de entrega", () => {
  it("o token: 24 bytes em base64url (32 caracteres); o link", () => {
    expect(tokenTermoValido("A".repeat(32))).toBe(true);
    expect(tokenTermoValido("abc_DEF-0123456789abcdefghijklmn")).toBe(true);
    for (const t of ["A".repeat(31), "A".repeat(33), `${"A".repeat(31)}=`, `${"A".repeat(31)}/`, "", null, 42]) expect(tokenTermoValido(t)).toBe(false);
    expect(caminhoPublicoTermo("abc")).toBe("/obra/termo/abc");
  });
  it("a assinatura pede o nome e o quadro; o documento é opcional", () => {
    const r = assinaturaTermoSchema.safeParse({ nome: "Jo", assinaturaUrl: "x" });
    expect(!r.success && r.error.issues.map((i) => i.path[0])).toEqual(["nome", "assinaturaUrl"]);
    expect(assinaturaTermoSchema.parse({ nome: "Síndico Aurora (fictício)", documento: "", assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAA" }))
      .toEqual({ nome: "Síndico Aurora (fictício)", documento: null, assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAA" });
  });
  it("P6-2: assinado ou enviado à noite aparece no dia de Brasília; o dia civil não muda", () => {
    const t = { situacao: "ASSINADO", nome: "Síndico Aurora (fictício)", assinadoEm: "2027-02-13T01:30:00.000Z", enviadoEm: "2027-02-12T01:30:00.000Z", documentoId: null };
    expect(textoSituacaoTermo(t)).toBe("Assinado por Síndico Aurora (fictício) em 12/02/2027.");
    expect(textoSituacaoTermo({ ...t, situacao: "PENDENTE" })).toBe("Enviado em 11/02/2027, aguardando a assinatura do cliente.");
    expect([dataBR("2027-02-13"), dataBR(new Date("2027-02-13T00:00:00Z")), dataBR(null)]).toEqual(["13/02/2027", "13/02/2027", "—"]);
  });
});
