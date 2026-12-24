/**
 * PMOC C4 — o RELATÓRIO MENSAL do plano para o cliente (regras puras e o PDF).
 *  - os meses que têm relatório (do início do plano até o mês atual, ou até a expiração), o mês válido e os rótulos;
 *  - o modelo: os números do mês (a mesma regra do planejado × executado), quem atendeu e quando, a observação do
 *    técnico, as ocorrências do mês e as abertas de antes, as pendências de meses anteriores, a vigência encerrada;
 *  - o PDF: o rosto com os números, as manutenções do mês, as ocorrências e as pendências;
 *  - a mensagem, o histórico e o caminho público do envio.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { textoDoPdf } from "./pmoc-pdf-util";
import type { EstadoCronograma, ExecucaoExistente, ItemCronograma, OsDaExecucao } from "@/lib/pmoc-cronograma";
import type { DadosDocumento, EquipamentoDoDocumento, OcorrenciaDoDocumento } from "@/lib/pmoc-documento";
import {
  competenciaValida, fimDoMes, fraseDoMes, mesesDoRelatorio, montarRelatorioMensal, nomeArquivoRelatorio, rotuloCompetencia, tituloCompetencia,
} from "@/lib/pmoc-relatorio-mensal";
import { gerarPdfRelatorioMensal } from "@/lib/pmoc-relatorio-mensal-pdf";
import { acaoEnvio, caminhoPublicoRelatorio, envioSchema, mensagemRelatorioMensal } from "@/lib/pmoc-avisos";

const AGORA = new Date("2027-03-15T15:00:00.000Z"); // 15/03/2027, 12:00 em Brasília
const VIGENCIA = { dataInicio: "2026-11-12", dataExpiracao: "2027-11-11" };

describe("os meses do relatório", () => {
  it("do início do plano até o mês atual, do mais novo para o mais antigo; depois de expirar, até a expiração", () => {
    expect(mesesDoRelatorio(VIGENCIA, "2027-03-15")).toEqual(["2027-03", "2027-02", "2027-01", "2026-12", "2026-11"]);
    expect(mesesDoRelatorio(VIGENCIA, "2028-05-01")[0]).toBe("2027-11");
    expect(mesesDoRelatorio(VIGENCIA, "2026-10-30")).toEqual([]); // ainda não começou
  });
  it("o mês válido: formato, dentro da vigência e já começado", () => {
    expect(competenciaValida("2027-01", VIGENCIA, "2027-03-15")).toBe(true);
    expect(["2027-04", "2026-10", "2027-1", "2027-13", "x", null, 202701].map((m) => competenciaValida(m, VIGENCIA, "2027-03-15"))).toEqual([false, false, false, false, false, false, false]);
  });
  it("os rótulos e o último dia do mês", () => {
    expect([rotuloCompetencia("2026-11"), tituloCompetencia("2027-03")]).toEqual(["novembro de 2026", "Março de 2027"]);
    expect([fimDoMes("2027-02"), fimDoMes("2028-02"), fimDoMes("2026-11"), fimDoMes("2026-12")]).toEqual(["2027-02-28", "2028-02-29", "2026-11-30", "2026-12-31"]);
    expect(nomeArquivoRelatorio("PMOC 2027 — Clínica", "2027-02")).toBe("PMOC 2027 — Clínica - relatorio 2027-02.pdf");
    expect(nomeArquivoRelatorio("Clínica/Sede", "2027-02")).toBe("PMOC Clínica Sede - relatorio 2027-02.pdf");
  });
});

/* ───────── exemplos ───────── */
const os = (id: string, extra: Partial<OsDaExecucao> = {}): OsDaExecucao => ({
  id, numero: `OS-${id}`, status: "AGENDADA", atividadeId: `a-${id}`, atividadeStatus: "AGENDADA", dataAgendada: null, equipamentoIds: ["q1", "q2"], feitos: [], ...extra,
});
const ex = (equipamentoId: string, periodo: string, o: OsDaExecucao | null, extra: Partial<ExecucaoExistente> = {}): ExecucaoExistente => ({
  id: `x-${equipamentoId}-${periodo}`, cronogramaId: "iLeve", equipamentoId, periodo, dataPrevista: `${periodo}-25T15:00:00.000Z`, os: o, ...extra,
});
const equip = (id: string, extra: Partial<EquipamentoDoDocumento> = {}): EquipamentoDoDocumento => ({
  id, ativo: true, patrimonio: `AC-00${id.slice(1)}`, nome: `Split ${id}`, marca: "LG", modelo: "S4", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teSplit",
  tipoNome: "Split", capacidade: "48000", setor: null, localizacao: null, unidadeId: "u1", unidadeNome: "Sede Centro", ...extra,
});
const LEVE: ItemCronograma = { id: "iLeve", ativo: true, tipoEquipamentoId: null, equipamentoId: null, tipoOsId: "toLeve", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER", criadoEm: "2026-11-01T12:00:00.000Z" };
const oc = (data: string, descricao: string, extra: Partial<OcorrenciaDoDocumento> = {}): OcorrenciaDoDocumento => ({
  data, criadoEm: `${data}T12:00:00.000Z`, equipamento: { patrimonio: "AC-001", nome: "Split q1", marca: "LG", modelo: "S4" }, descricao, gravidade: "MEDIA", situacao: "ABERTA", resolvidaEm: null, resolucao: null, ...extra,
});
function dados(execucoes: ExecucaoExistente[], extra: { ocorrencias?: OcorrenciaDoDocumento[]; pmoc?: Partial<DadosDocumento["pmoc"]>; geradoEm?: Date } = {}): DadosDocumento {
  const equipamentos = [equip("q1"), equip("q2", { nome: "Split consultório" })];
  const pmoc = { nome: "PMOC 2027 — Clínica (fictícia)", descricao: null, status: "PUBLICADO", ativo: true, ...VIGENCIA, rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT", artArquivoNome: null, ...extra.pmoc };
  const estado: EstadoCronograma = {
    pmoc: { status: pmoc.status, ativo: pmoc.ativo, dataInicio: pmoc.dataInicio, dataExpiracao: pmoc.dataExpiracao },
    itens: [LEVE], tipos: [{ id: "teSplit", chaveEnum: "AR_CONDICIONADO_SPLIT" }],
    equipamentos: equipamentos.map((e) => ({ id: e.id, ativo: e.ativo, unidadeId: e.unidadeId, tipoEquipamentoId: e.tipoEquipamentoId, tipo: e.tipo })),
    execucoes,
  };
  return {
    empresa: { nome: "Ventura Climatização (fictícia)", cnpj: "04252011000110", endereco: "Goiânia/GO" },
    cliente: { nome: "Clínica Boa Saúde (fictícia)", nomeFantasia: null, cpfCnpj: "11222333000181" }, unidade: { nome: "Sede Centro", cidade: "Goiânia", estado: "GO" },
    itens: [{ id: "iLeve", tipoOsNome: "Manutenção Preventiva", tipoEquipamentoNome: null, equipamentoRotulo: null }], atividades: [],
    geradoEm: extra.geradoEm ?? AGORA, pmoc, estado, equipamentos, ocorrencias: extra.ocorrencias ?? [],
  };
}
// dez: q1 feita, q2 esquecida (OS aberta); jan: cancelada; fev: q1 e q2 feitas, a OS concluída; mar: ainda vem
const EXECUCOES = [
  ex("q1", "2026-12", os("d", { feitos: ["q1"], numero: "OS-12" })), ex("q2", "2026-12", os("d", { feitos: ["q1"], numero: "OS-12" })),
  ex("q1", "2027-01", os("j", { status: "CANCELADA", numero: "OS-13" })), ex("q2", "2027-01", os("j", { status: "CANCELADA", numero: "OS-13" })),
  ex("q1", "2027-02", os("f", { status: "CONCLUIDA", feitos: ["q1", "q2"], numero: "OS-14" })), ex("q2", "2027-02", os("f", { status: "CONCLUIDA", feitos: ["q1", "q2"], numero: "OS-14" })),
  ex("q1", "2027-03", os("m", { numero: "OS-15" })), ex("q2", "2027-03", os("m", { numero: "OS-15" })),
];
const ATENDIMENTOS = [
  { osId: "f", equipamentoId: "q1", feitoEm: "2027-02-25T13:30:00.000Z", tecnico: "Rita Campos (fictícia)", observacao: "Filtro trocado; dreno desobstruído." },
  { osId: "f", equipamentoId: "q2", feitoEm: "2027-02-26T02:30:00.000Z", tecnico: "Rita Campos (fictícia)", observacao: null }, // 23h30 de 25/02 em Brasília
  { osId: "d", equipamentoId: "q2", feitoEm: null, tecnico: null, observacao: "Sala trancada, cliente pediu para voltar." },
];

describe("o modelo do relatório", () => {
  it("fevereiro: tudo feito — quem atendeu, quando (no dia do Brasil) e a observação; o acumulado diz o que falta de antes", () => {
    const r = montarRelatorioMensal(dados(EXECUCOES), "2027-02", ATENDIMENTOS);
    expect([r.mesTitulo, r.numeros]).toEqual(["Fevereiro de 2027", { previstas: 2, realizadas: 2, atrasadas: 0, naoRealizadas: 0, aVencer: 0, percentual: "100%" }]);
    expect(r.resumoMes).toBe("Em fevereiro de 2027, 2 manutenções no cronograma: 2 realizadas (100% das que já venceram).");
    // DOC-84: o acumulado numa frase só; na tabela, quem atendeu e a observação, sem repetir a data
    expect(r.resumoAcumulado).toBe("Acumulado do plano até 28/02/2027: 3 de 6 (50%); 1 atrasada e 2 não realizadas.");
    expect(r.manutencoes).toEqual([
      { data: "25/02/2027", equipamento: "AC-001 · Split q1", servico: "Manutenção Preventiva", os: "OS-14", osHref: null, situacao: "Realizada", atendimento: "Rita Campos (fictícia). Filtro trocado; dreno desobstruído." },
      { data: "25/02/2027", equipamento: "AC-002 · Split consultório", servico: "Manutenção Preventiva", os: "OS-14", osHref: null, situacao: "Realizada", atendimento: "Rita Campos (fictícia)" },
    ]);
    expect(r.pendenciasAnteriores).toEqual([
      { data: "25/12/2026", equipamento: "AC-002 · Split consultório", servico: "Manutenção Preventiva", os: "OS-12", osHref: null, situacao: "Atrasada" },
      { data: "25/01/2027", equipamento: "AC-001 · Split q1", servico: "Manutenção Preventiva", os: "OS-13", osHref: null, situacao: "Não realizada: OS cancelada" },
      { data: "25/01/2027", equipamento: "AC-002 · Split consultório", servico: "Manutenção Preventiva", os: "OS-13", osHref: null, situacao: "Não realizada: OS cancelada" },
    ]);
    expect(r.nomeArquivo).toBe("PMOC 2027 — Clínica (fictícia) - relatorio 2027-02.pdf");
  });

  it("dezembro: o que não foi feito mostra a observação do técnico, sem 'Atendido'; o mês corrente vai até hoje", () => {
    const dez = montarRelatorioMensal(dados(EXECUCOES), "2026-12", ATENDIMENTOS);
    expect(dez.manutencoes.map((m) => [m.equipamento, m.situacao, m.atendimento])).toEqual([
      ["AC-001 · Split q1", "Realizada", ""], // feito, mas sem o registro do atendimento: não inventa data
      ["AC-002 · Split consultório", "Atrasada", "Sala trancada, cliente pediu para voltar."],
    ]);
    expect(dez.pendenciasAnteriores).toEqual([]);
    // o acumulado de dezembro não olha janeiro e fevereiro (que já venceram, mas são depois)
    expect(dez.resumoAcumulado).toBe("Acumulado do plano até 31/12/2026: 1 de 2 (50%); 1 atrasada.");
    // atendimento com data numa OS que segue atrasada para este equipamento (ex.: marcado numa visita que não vale): não diz "Atendido"
    const incoerente = montarRelatorioMensal(dados(EXECUCOES), "2026-12", [{ osId: "d", equipamentoId: "q2", feitoEm: "2026-12-20T15:00:00.000Z", tecnico: "Rita", observacao: null }]);
    expect(incoerente.manutencoes[1]).toMatchObject({ situacao: "Atrasada", atendimento: "" });
    // feita em dia diferente do da agenda: a data de execução sai (Portaria 3.523, Anexo I, item 5)
    const outroDia = montarRelatorioMensal(dados(EXECUCOES), "2027-02", [{ ...ATENDIMENTOS[0], feitoEm: "2027-02-27T13:00:00.000Z" }]);
    expect(outroDia.manutencoes[0]).toMatchObject({ data: "25/02/2027", atendimento: "Rita Campos (fictícia). Feita em 27/02/2027. Filtro trocado; dreno desobstruído." });
    const mar = montarRelatorioMensal(dados(EXECUCOES), "2027-03", ATENDIMENTOS);
    expect([mar.numeros, mar.resumoMes]).toEqual([
      { previstas: 2, realizadas: 0, atrasadas: 0, naoRealizadas: 0, aVencer: 2, percentual: "—" },
      "Em março de 2027, 2 manutenções no cronograma: 2 ainda por vencer.",
    ]);
    expect(mar.resumoAcumulado).toMatch(/^Acumulado do plano até 15\/03\/2027: 3 de 6/);
  });

  it("um mês sem nada no cronograma; o cancelado antes da data não conta como previsto", () => {
    const vazio = montarRelatorioMensal(dados(EXECUCOES), "2026-11", []);
    expect([vazio.numeros.previstas, vazio.resumoMes, vazio.manutencoes]).toEqual([0, "Em novembro de 2026, nenhuma manutenção prevista no cronograma.", []]);
    const futuroCancelado = [ex("q1", "2027-03", os("m", { status: "CANCELADA" }), { dataPrevista: "2027-03-25T15:00:00.000Z" }), ex("q2", "2027-03", os("n", { equipamentoIds: ["q2"] }))];
    const r = montarRelatorioMensal(dados(futuroCancelado), "2027-03");
    expect([r.numeros.previstas, r.manutencoes.map((m) => m.situacao)]).toEqual([1, ["Cancelada", "Prevista"]]);
    expect(fraseDoMes("2027-03", { previstas: 4, realizadas: 1, atrasadas: 1, naoRealizadas: 1, aVencer: 1, percentual: "33%" }))
      .toBe("Em março de 2027, 4 manutenções no cronograma: 1 realizada, 1 atrasada, 1 não realizada e 1 ainda por vencer (33% das que já venceram).");
  });

  it("as ocorrências do mês e as de antes que seguem abertas (a resolvida de antes não volta)", () => {
    const r = montarRelatorioMensal(dados(EXECUCOES, { ocorrencias: [
      oc("2027-01-10", "Ruído no compressor"), oc("2027-01-20", "Vazamento", { situacao: "RESOLVIDA", resolucao: "Conexão trocada", resolvidaEm: "2027-01-22" }),
      oc("2027-02-28", "Bandeja corroída", { gravidade: "ALTA", situacao: "EM_ANDAMENTO", equipamento: null, os: "OS-14" }), oc("2027-02-03", "Filtro danificado", { situacao: "RESOLVIDA", resolucao: "Filtro novo", resolvidaEm: "2027-02-04" }),
      oc("2027-03-01", "Depois do mês"),
    ] }), "2027-02");
    expect(r.ocorrencias.map((o) => [o.data, o.equipamento, o.descricao, o.situacao, o.os])).toEqual([
      ["03/02/2027", "AC-001 · Split q1", "Filtro danificado\nResolução: Filtro novo", "Resolvida em 04/02/2027", "—"], // registrada à mão: sem OS
      ["28/02/2027", "Geral da unidade", "Bandeja corroída", "Em andamento", "OS-14"], // a OS de origem
    ]);
    expect(r.ocorrenciasAbertas.map((o) => o.descricao)).toEqual(["Ruído no compressor"]);
  });

  it("identificação e a vigência encerrada bem à vista", () => {
    const r = montarRelatorioMensal(dados(EXECUCOES, { pmoc: { dataExpiracao: "2027-02-28" } }), "2027-02");
    expect(r.vigenciaEncerrada).toBe("Vigência encerrada em 28/02/2027: este plano não está mais em vigor.");
    expect(Object.fromEntries(r.identificacao.map((c) => [c.rotulo, c.valor]))).toEqual({
      "Cliente": "Clínica Boa Saúde (fictícia)", "CNPJ/CPF": "11.222.333/0001-81", "Local": "Sede Centro", "Endereço": "Goiânia/GO",
      "Plano": "PMOC 2027 — Clínica (fictícia)", "Vigência": "12/11/2026 a 28/02/2027 (encerrada)", "Responsável Técnico": "Eng. Paula Rezende (fictícia) · CREA-GO 000000", "ART nº": "ART-0000-FICT",
    });
    expect(montarRelatorioMensal(dados(EXECUCOES), "2027-02").vigenciaEncerrada).toBeNull();
  });
});

describe("o PDF do relatório", () => {
  it("o rosto com o mês e os números, as manutenções, as ocorrências e as pendências de antes", async () => {
    const r = montarRelatorioMensal(dados(EXECUCOES, { ocorrencias: [oc("2027-02-10", "Ruído anormal no compressor", { os: "OS-77" })] }), "2027-02", ATENDIMENTOS);
    const pdf = await gerarPdfRelatorioMensal(r);
    const texto = await textoDoPdf(pdf.bytes);
    for (const t of [
      "RELATÓRIO MENSAL DO PMOC", "Fevereiro de 2027", "Ventura Climatização (fictícia)", "CNPJ 04.252.011/0001-10", "O mês em números", "Previstas", "Realizadas", "Atrasadas", "Cumprido", "100%",
      "Acumulado do plano até 28/02/2027: 3 de 6 (50%)",
      "1. Manutenções de fevereiro de 2027", "Técnico e observação", "OS-14", "Rita Campos (fictícia). Filtro trocado; dreno",
      "2. Ocorrências", "Ruído anormal no compressor", "OS-77", "3. Pendências de meses anteriores", "OS-12", "Não realizada: OS cancelada",
      "Emitido em 15/03/2027", "Página 1 de",
    ]) expect(texto.replace(/\n/g, " "), t).toContain(t);
    // DOC-84: a frase do mês (que repetia os cartões) e a explicação da tabela não vão mais no PDF
    expect(texto).not.toContain("Em fevereiro de 2027, 2 manutenções");
    expect(texto).not.toContain("Cada linha é um equipamento");
    expect(texto).not.toContain("Atendido em");
    expect(pdf.nomeArquivo).toBe("PMOC 2027 — Clínica (fictícia) - relatorio 2027-02.pdf");
    expect(pdf.bytes.length).toBeLessThan(60_000);
  });

  it("mês sem nada e plano expirado: as frases certas e o aviso no rosto", async () => {
    const r = montarRelatorioMensal(dados([], { pmoc: { dataExpiracao: "2027-02-28" } }), "2026-12");
    const texto = await textoDoPdf((await gerarPdfRelatorioMensal(r)).bytes);
    for (const t of [
      "Vigência encerrada em 28/02/2027: este plano não está mais em vigor.", "O cronograma não previu manutenção neste mês.",
      "Nenhuma ocorrência registrada no mês, e nenhuma de antes em aberto.", "Nenhuma: todas as manutenções dos meses anteriores que já venceram foram realizadas.",
    ]) expect(texto, t).toContain(t);
  });
});

describe("fiscalização: o registro do mês sai pronto para assinar", () => {
  it("o modelo traz o RT (nome, registro e ART) e o estabelecimento; o PDF tem a seção 4 com as duas linhas", async () => {
    const r = montarRelatorioMensal(dados(EXECUCOES), "2027-02", ATENDIMENTOS);
    expect(r.assinaturas).toEqual({
      rt: ["Eng. Paula Rezende (fictícia)", "Responsável Técnico · CREA-GO 000000", "ART-0000-FICT"],
      estabelecimento: "Clínica Boa Saúde (fictícia)", aprovacao: null, alteracao: null,
    });
    const texto = await textoDoPdf((await gerarPdfRelatorioMensal(r)).bytes);
    for (const t of ["4. Assinaturas", "As assinaturas de quem executou estão no relatório de cada OS", "Eng. Paula Rezende (fictícia)", "ART-0000-FICT", "Responsável pelo estabelecimento"]) expect(texto, t).toContain(t);
    expect(texto).not.toContain("ART nº ART-");
    expect(montarRelatorioMensal(dados(EXECUCOES, { pmoc: { artNumero: "1020250000417" } }), "2027-02").assinaturas.rt[2]).toBe("ART nº 1020250000417");
  });
  it("D-28: com a aprovação do RT, o texto sai em destaque na seção 4; as linhas de assinatura continuam", async () => {
    const aprov = "Aprovado no sistema por Eng. Paula Rezende (fictícia) · CREA-GO 000000 em 05/03/2027 às 14:32.";
    const r = montarRelatorioMensal(dados(EXECUCOES), "2027-02", ATENDIMENTOS, aprov);
    expect(r.assinaturas.aprovacao).toBe(aprov);
    const texto = (await textoDoPdf((await gerarPdfRelatorioMensal(r)).bytes)).replace(/\s+/g, " ");
    expect(texto).toContain(aprov);
    expect(texto).toContain("Responsável pelo estabelecimento");
    expect(montarRelatorioMensal(dados(EXECUCOES), "2027-02").assinaturas.aprovacao).toBeNull();
  });
  it("sem RT nem ART: a linha do RT fica com o rótulo, sem número de ART", () => {
    const r = montarRelatorioMensal(dados(EXECUCOES, { pmoc: { rtNome: null, rtCrea: null, artNumero: null } as any }), "2027-02");
    expect(r.assinaturas.rt).toEqual(["Responsável Técnico", "Responsável Técnico"]);
  });
});

describe("o envio do relatório", () => {
  it("o caminho público, a mensagem e o histórico", () => {
    expect(caminhoPublicoRelatorio("tok123", "2027-02")).toBe("/relatorio/pmoc/tok123/2027-02");
    expect(mensagemRelatorioMensal({ contato: "Marta Lima", nomePmoc: "2027 — Clínica", empresa: "Ventura (fictícia)", url: "https://x.exemplo/r", mes: "2027-02" })).toBe(
      "Olá, Marta.\n\nSegue o relatório de fevereiro de 2027 do PMOC 2027 — Clínica: as manutenções do mês, as ocorrências e as pendências.\nhttps://x.exemplo/r\n\nAtenciosamente,\nVentura (fictícia)",
    );
    expect(mensagemRelatorioMensal({ nomePmoc: "PMOC X", empresa: "E", url: "u", mes: "2027-02", encerradaEm: "28/02/2027" })).toContain("Olá.\n\nSegue o relatório de fevereiro de 2027 do PMOC X");
    expect(mensagemRelatorioMensal({ nomePmoc: "PMOC X", empresa: "E", url: "u", mes: "2027-02", encerradaEm: "28/02/2027" })).toContain("\n\nVIGÊNCIA ENCERRADA em 28/02/2027: este plano não está mais em vigor.");
    expect([acaoEnvio("WHATSAPP", "2027-02"), acaoEnvio("EMAIL", "2027-02"), acaoEnvio("LINK", "2027-02"), acaoEnvio("WHATSAPP")]).toEqual([
      "Relatório de fevereiro de 2027 enviado por WhatsApp", "Relatório de fevereiro de 2027 enviado por e-mail", "Link do relatório de fevereiro de 2027 copiado", "Documento enviado por WhatsApp",
    ]);
    expect(envioSchema.parse({ canal: "LINK" })).toEqual({ canal: "LINK" });
    expect(envioSchema.parse({ canal: "LINK", mes: null })).toEqual({ canal: "LINK", mes: null });
    expect(envioSchema.parse({ canal: "LINK", mes: "2027-02" })).toEqual({ canal: "LINK", mes: "2027-02" });
  });
});

describe("o plano de vários locais e o equipamento que saiu dele (PMOC, o ano inteiro)", () => {
  const u2 = { unidadeId: "u2", unidadeNome: "Ginásio" };
  const base = (): DadosDocumento => {
    const d = dados([
      ex("q10", "2027-02", os("f", { status: "CONCLUIDA", numero: "OS-20", equipamentoIds: ["q10", "q2", "q1"] })), ex("q2", "2027-02", os("f", { status: "CONCLUIDA", numero: "OS-20", equipamentoIds: ["q10", "q2", "q1"] })),
      ex("q1", "2027-02", os("g", { status: "CONCLUIDA", numero: "OS-21", equipamentoIds: ["q1"] })), ex("q7", "2027-02", os("g", { status: "CONCLUIDA", numero: "OS-21", equipamentoIds: ["q7"] })),
    ]);
    return {
      ...d, equipamentos: [equip("q1", u2), equip("q2"), equip("q10", { patrimonio: "AC-0010" })], retirados: [equip("q7", { ativo: false, nome: "Split trocado", ...u2 })],
      locais: [{ nome: "Sede Centro", logradouro: "Rua 1", numero: "100" }, { nome: "Ginásio", logradouro: "Rua 2", numero: "50" }],
    };
  };

  it("diz todos os locais, o local de cada equipamento e o nome do que saiu do plano; a ordem é o local e a TAG", async () => {
    const r = montarRelatorioMensal(base(), "2027-02");
    expect(r.identificacao.filter((c) => /Loca|Endere/.test(c.rotulo))).toEqual([
      { rotulo: "Locais", valor: "Sede Centro, Ginásio" }, { rotulo: "Endereços", valor: "Sede Centro: Rua 1, 100\nGinásio: Rua 2, 50" },
    ]);
    expect(r.manutencoes.map((m) => [m.local, m.equipamento])).toEqual([
      ["Ginásio", "AC-001 · Split q1"], ["Ginásio", "AC-007 · Split trocado"], ["Sede Centro", "AC-002 · Split q2"], ["Sede Centro", "AC-0010 · Split q10"],
    ]);
    const texto = await textoDoPdf((await gerarPdfRelatorioMensal(r)).bytes);
    for (const t of ["Locais", "Ginásio: Rua 2, 50", "Split trocado"]) expect(texto).toContain(t);
  });

  it("um local só: sem a coluna e sem o plural; o mesmo endereço em todos sai uma vez", () => {
    const um = montarRelatorioMensal(dados(EXECUCOES), "2027-02");
    expect(um.identificacao.find((c) => c.rotulo === "Local")?.valor).toBe("Sede Centro");
    expect(um.manutencoes.every((m) => m.local === undefined)).toBe(true);
    const igual = montarRelatorioMensal({ ...base(), locais: [{ nome: "Bloco A", logradouro: "Rua 1" }, { nome: "Bloco B", logradouro: "Rua 1" }] }, "2027-02");
    expect(igual.identificacao.find((c) => c.rotulo === "Endereço")?.valor).toBe("Rua 1");
  });
});
