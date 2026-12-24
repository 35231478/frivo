/**
 * PMOC — o número de cada OS no documento do plano e no relatório mensal ABRE o relatório daquela OS: a versão do cliente
 * (/relatorio/os/<token>, a mesma do orçamento e do envio da OS: fotos, medições, checklist e assinatura, sem valores).
 *  - só a OS CONCLUÍDA com o relatório geral, e só com a origem do endereço; OS aberta (ou sem relatório) fica sem link;
 *  - no PDF: a manutenção feita (a célula do planejado × executado), a coluna OS das pendências, das manutenções do mês e
 *    das ocorrências viram áreas clicáveis (anotação de link do PDF) para o endereço completo.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import type { EstadoCronograma, ExecucaoExistente, ItemCronograma, OsDaExecucao } from "@/lib/pmoc-cronograma";
import { linkRelatorioCliente, montarDocumento, type DadosDocumento, type EquipamentoDoDocumento, type OcorrenciaDoDocumento } from "@/lib/pmoc-documento";
import { gerarPdfDocumento } from "@/lib/pmoc-documento-pdf";
import { montarRelatorioMensal } from "@/lib/pmoc-relatorio-mensal";
import { gerarPdfRelatorioMensal } from "@/lib/pmoc-relatorio-mensal-pdf";

const AGORA = new Date("2027-03-15T15:00:00.000Z");
const ORIGEM = "https://app.exemplo";
const TOKEN = "TokenDoRelatorioGeral_123";

/** Os endereços de todos os links do PDF, na ordem das páginas */
async function linksDoPdf(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  const out: string[] = [];
  for (const p of doc.getPages()) {
    const annots = p.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i, PDFDict);
      const acao = a.lookup(PDFName.of("A"), PDFDict);
      out.push((acao.lookup(PDFName.of("URI")) as PDFString).decodeText());
    }
  }
  return out;
}

describe("a regra do link", () => {
  it("só a OS concluída com o relatório geral, e só com a origem", () => {
    expect(linkRelatorioCliente({ status: "CONCLUIDA", tokenGeral: TOKEN }, ORIGEM)).toBe(`${ORIGEM}/relatorio/os/${TOKEN}`);
    expect(linkRelatorioCliente({ status: "CONCLUIDA", tokenGeral: TOKEN }, `${ORIGEM}/`)).toBe(`${ORIGEM}/relatorio/os/${TOKEN}`);
    for (const status of ["AGENDADA", "EM_ANDAMENTO", "CANCELADA", "PAUSADA"]) expect(linkRelatorioCliente({ status, tokenGeral: TOKEN }, ORIGEM), status).toBeNull();
    expect(linkRelatorioCliente({ status: "CONCLUIDA", tokenGeral: null }, ORIGEM)).toBeNull();
    expect(linkRelatorioCliente({ status: "CONCLUIDA", tokenGeral: "x/../y" }, ORIGEM)).toBeNull(); // token fora do formato
    expect(linkRelatorioCliente({ status: "CONCLUIDA", tokenGeral: TOKEN }, null)).toBeNull();
  });
});

const os = (id: string, extra: Partial<OsDaExecucao> = {}): OsDaExecucao => ({
  id, numero: `OS-${id}`, status: "CONCLUIDA", atividadeId: `a-${id}`, atividadeStatus: "CONCLUIDA", dataAgendada: null, equipamentoIds: ["q1"], feitos: ["q1"], ...extra,
});
const ex = (periodo: string, o: OsDaExecucao): ExecucaoExistente => ({ id: `x-${periodo}`, cronogramaId: "iLeve", equipamentoId: "q1", periodo, dataPrevista: `${periodo}-25T15:00:00.000Z`, os: o });
const equip: EquipamentoDoDocumento = { id: "q1", ativo: true, patrimonio: "AC-001", nome: "Split recepção", marca: "LG", modelo: "S4", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: null, tipoNome: "Split", capacidade: null, setor: null, localizacao: null, unidadeId: "u1", unidadeNome: "Sede" };
const LEVE: ItemCronograma = { id: "iLeve", ativo: true, tipoEquipamentoId: null, equipamentoId: null, tipoOsId: "t", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER", criadoEm: "2026-11-01T12:00:00.000Z" };
const oc = (descricao: string, extra: Partial<OcorrenciaDoDocumento> = {}): OcorrenciaDoDocumento => ({
  data: "2027-02-20", criadoEm: "2027-02-20T12:00:00.000Z", equipamento: null, descricao, gravidade: "MEDIA", situacao: "ABERTA", resolvidaEm: null, resolucao: null, ...extra,
});
function dados(): DadosDocumento {
  const execucoes = [ex("2027-01", os("jan")), ex("2027-02", os("fev", { status: "AGENDADA", feitos: [], atividadeStatus: "AGENDADA" }))];
  const pmoc = { nome: "PMOC 2027", descricao: null, status: "PUBLICADO", ativo: true, dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", rtNome: null, rtCrea: null, artNumero: null, artArquivoNome: null };
  const estado: EstadoCronograma = { pmoc: { status: "PUBLICADO", ativo: true, dataInicio: pmoc.dataInicio, dataExpiracao: pmoc.dataExpiracao }, itens: [LEVE], tipos: [], equipamentos: [{ id: "q1", ativo: true, unidadeId: "u1", tipoEquipamentoId: null, tipo: "AR_CONDICIONADO_SPLIT" }], execucoes };
  return {
    empresa: { nome: "Ventura (fictícia)" }, cliente: { nome: "Clínica (fictícia)", nomeFantasia: null, cpfCnpj: null }, unidade: { nome: "Sede" },
    itens: [{ id: "iLeve", tipoOsNome: "Manutenção Preventiva", tipoEquipamentoNome: null, equipamentoRotulo: null }], atividades: [], geradoEm: AGORA, pmoc, estado, equipamentos: [equip],
    ocorrencias: [oc("Ruído no compressor", { os: "OS-jan", osId: "jan" }), oc("Dreno entupido", { os: "OS-fev", osId: "fev" }), oc("Porta sem tranca")],
    linksOs: { jan: `${ORIGEM}/relatorio/os/${TOKEN}` }, // só a de janeiro está concluída com relatório
  };
}

describe("os links no documento", () => {
  it("o modelo: a manutenção feita e a ocorrência da OS concluída levam o link; a aberta e a registrada à mão, não", () => {
    const m = montarDocumento(dados());
    const c = m.cumprimento!;
    expect(c.linhas[0].celulas.map((x) => [x?.sigla, x?.href ?? null])).toEqual([["OK", `${ORIGEM}/relatorio/os/${TOKEN}`], ["ATR", null]]);
    expect(c.pendencias.map((p) => [p.os, p.osHref])).toEqual([["OS-fev", null]]);
    expect(m.ocorrencias.map((o) => [o.descricao, o.os, o.osHref])).toEqual([
      ["Ruído no compressor", "OS-jan", `${ORIGEM}/relatorio/os/${TOKEN}`], ["Dreno entupido", "OS-fev", null], ["Porta sem tranca", undefined, undefined],
    ]);
  });

  it("o PDF: a manutenção e a ocorrência viram link para o relatório da OS; sem links, nenhum", async () => {
    const pdf = await gerarPdfDocumento(montarDocumento(dados()));
    expect(await linksDoPdf(pdf.bytes)).toEqual(Array(3).fill(`${ORIGEM}/relatorio/os/${TOKEN}`)); // a célula de janeiro, o registro das execuções e a ocorrência
    const semLinks = await gerarPdfDocumento(montarDocumento({ ...dados(), linksOs: undefined }));
    expect(await linksDoPdf(semLinks.bytes)).toEqual([]);
  });
});

describe("o link no PDF", () => {
  it("só endereço http(s) vira link (nada de javascript:, arquivo ou endereço relativo)", async () => {
    const m = montarDocumento({ ...dados(), linksOs: { jan: "javascript:alert(1)" } });
    expect(await linksDoPdf((await gerarPdfDocumento(m)).bytes)).toEqual([]);
    const relativo = montarDocumento({ ...dados(), linksOs: { jan: "/relatorio/os/x" } });
    expect(await linksDoPdf((await gerarPdfDocumento(relativo)).bytes)).toEqual([]);
  });
});

describe("os links no relatório mensal", () => {
  it("janeiro: a manutenção e a ocorrência com o relatório; fevereiro: a OS aberta e a pendência de antes, sem", async () => {
    const jan = montarRelatorioMensal({ ...dados(), ocorrencias: [oc("Ruído no compressor", { data: "2027-01-20", os: "OS-jan", osId: "jan" })] }, "2027-01");
    expect(jan.manutencoes.map((x) => [x.os, x.osHref])).toEqual([["OS-jan", `${ORIGEM}/relatorio/os/${TOKEN}`]]);
    expect(jan.ocorrencias.map((x) => [x.os, x.osHref])).toEqual([["OS-jan", `${ORIGEM}/relatorio/os/${TOKEN}`]]);
    expect(await linksDoPdf((await gerarPdfRelatorioMensal(jan)).bytes)).toEqual([`${ORIGEM}/relatorio/os/${TOKEN}`, `${ORIGEM}/relatorio/os/${TOKEN}`]);
    const fev = montarRelatorioMensal(dados(), "2027-02");
    expect(fev.manutencoes.map((x) => [x.os, x.osHref])).toEqual([["OS-fev", null]]);
    expect(fev.ocorrencias.map((x) => [x.os, x.osHref])).toEqual([["OS-jan", `${ORIGEM}/relatorio/os/${TOKEN}`], ["OS-fev", null], ["—", null]]);
    expect(await linksDoPdf((await gerarPdfRelatorioMensal(fev)).bytes)).toEqual([`${ORIGEM}/relatorio/os/${TOKEN}`]); // só a ocorrência de janeiro
  });
});
