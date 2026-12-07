/**
 * R4 (teste de campo 05/12): o PDF do relatório da atividade com o CONTEÚDO novo (dados fictícios), o mesmo da página:
 *  - título pelo tipo, CPF ou CNPJ, a localização, só as horas reais (nada de "Agendada para" / "Duração prevista");
 *  - resumo no topo (contagem sem zeros, escopo, quem acompanhou, a tabela, o relato do técnico);
 *  - vistoria: sem faixas de antes e depois e sem a contagem do checklist; situação, "Precisa" e QR no equipamento;
 *  - higienização: produto, fabricante, registro e método;
 *  - fotos de item sob o nome do item; conclusão; verificação (código, endereço clicável e o QR em vetor, que não
 *    entra na conta das fotos);
 *  - sem o conteúdo (quem chama do jeito antigo), o PDF de antes.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFName } from "pdf-lib";
import { gerarRelatorioAtividadePdf, type DadosRelatorioAtividadePdf } from "@/lib/relatorio-atividade-pdf";
import { montarConteudoAtividade, type EntradaConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import type { BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import { comoDataUrl, fotoFicticia, imagensDoPdf } from "./r1-pdf-util";
import { textoDoPdf } from "./pmoc-pdf-util";

vi.setConfig({ testTimeout: 120_000 });

let FOTO = "";
beforeAll(async () => { FOTO = comoDataUrl(await fotoFicticia(1600, 1200, 3)); });

const bloco = (id: string, fotos: FotoRelatorio[], x: Partial<BlocoEquipamento> = {}): BlocoEquipamento => ({
  id, local: { principal: `Sala ${id}`, complemento: null, unidade: "Bloco Sul" }, titulo: `Split sala ${id}`, descricao: `Split sala ${id}`,
  fabricante: "Agratto", tag: null, numeroSerie: null, checklist: [], observacoes: [], fotos,
  resumoChecklist: { ok: 0, atencao: 1, naoSeAplica: 0, medicoes: 0, foraDaFaixa: 0 },
  checklistTipo: [{ atividade: "Vistoria", itens: [{ texto: "Dreno", status: "ATENCAO", observacao: "entupido", medicao: null, audio: false }] }],
  ...x,
});
const fotos = (): FotoRelatorio[] => [
  { url: FOTO, legenda: "Antes do serviço", momento: "ANTES" },
  { url: FOTO, legenda: "Depois do serviço", momento: "DEPOIS" },
  { url: FOTO, legenda: "Bandeja", item: "Bandeja" },
];

const ATIVIDADE = {
  observacao: "Dois equipamentos com problema.", resumo: "2 equipamentos, 6 fotos", dataAgendada: "2026-12-05T11:00:00Z",
  iniciadaEm: "2026-12-05T12:10:00Z", concluidaEm: "2026-12-05T14:40:00Z", avisosCliente: [{ evento: "CHEGOU", registradoEm: "2026-12-05T12:02:00Z" }],
  acompanhanteNome: "Marta Nunes", acompanhanteFuncao: "Zeladora", relatorioConclusao: "A ala sul precisa de reparo.", relatorioProximoPasso: "Orçamento até 20/12.",
  higienizacaoProduto: "Bactericida Fictício", higienizacaoFabricante: "Química Exemplo", higienizacaoRegistro: "MS 0.0000.0000", higienizacaoMetodo: "Pulverização e enxágue.",
};

function dados(entrada: Partial<EntradaConteudoAtividade> = {}, comConteudo = true): DadosRelatorioAtividadePdf {
  const { blocos, ...conteudo } = montarConteudoAtividade({
    tipoOs: { nome: "Vistoria técnica", modeloRelatorio: "VISTORIA" }, atividade: ATIVIDADE,
    cliente: { cpfCnpj: "45.723.174/0001-10", endereco: "Rua do Cliente" },
    unidade: { nome: "Bloco Sul", logradouro: "Av. da Localização", numero: "200", cidade: "Recife", estado: "PE" },
    blocos: [bloco("1", fotos(), { situacao: "PARADO", necessidade: "Troca do compressor", qr: "QR-7781" }), bloco("2", fotos())],
    totalDaLocalizacao: 5, ...entrada,
  });
  return {
    empresa: { nome: "Polar Clima Ltda" },
    os: { numero: "OS-4471", criadoEm: "2026-12-01T12:00:00Z", cliente: { nome: "Condomínio Exemplo" }, unidade: { nome: "Bloco Sul" } },
    atividade: { titulo: "Vistoria ala sul", tecnico: { nome: "Rafael Moura" }, dataAgendada: ATIVIDADE.dataAgendada, duracaoMin: 480, observacao: ATIVIDADE.observacao, resumo: ATIVIDADE.resumo },
    equipamentos: comConteudo ? blocos : [bloco("1", fotos()), bloco("2", fotos())], adicionais: [], fotosServico: [], materiais: [], aceite: null,
    numero: "REL-31", geradoEm: new Date("2026-12-05T18:05:00Z"),
    ...(comConteudo && { conteudo, verificacao: { codigo: "4F2A-91C3", url: "https://app.frivo.test/relatorio/atividade/a1?t=TOKEN" } }),
  };
}

async function linksDoPdf(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().flatMap((p) => (p.node.Annots()?.asArray() ?? []).map((ref) => {
    const a = doc.context.lookup(ref) as any;
    return String(a.get(PDFName.of("A"))?.get(PDFName.of("URI"))?.decodeText?.() ?? "");
  }));
}

describe("PDF do relatório de vistoria", () => {
  it("título, documento, localização, horas reais, resumo organizado, conclusão, observação do técnico e verificação", async () => {
    const r = await gerarRelatorioAtividadePdf(dados());
    const t = await textoDoPdf(r.bytes);
    for (const s of ["RELATÓRIO DE VISTORIA", "Relatório de vistoria REL-31", "CNPJ", "45.723.174/0001-10", "LOCALIZAÇÃO", "Av. da Localização",
      "CHEGADA", "09:02", "INÍCIO", "09:10", "FIM", "11:40", "TEMPO EM SERVIÇO", "2 h 30 min",
      "1. Resumo", "2 equipamentos vistoriados · 1 em atenção · 1 parado", "Atendidos 2 de 5 equipamentos da localização",
      "Nº", "SALA / AMBIENTE", "EQUIPAMENTO", "SITUAÇÃO", "ENCONTRADO E O QUE PRECISA", "Parado", "Atenção", "entupido", "Precisa: Troca do compressor",
      // o cabeçalho do bloco: o número da tabela e a sala (a identificação e a situação ficam só na tabela)
      "Sala 1", "Split sala 1 · Agratto",
      // a execução técnica: o serviço, quem acompanhou no local
      "SERVIÇO", "Vistoria técnica", "ACOMPANHOU NO LOCAL", "Marta Nunes, Zeladora",
      "Bandeja", "Conclusão", "A ala sul precisa de reparo.", "Próximo passo: Orçamento até 20/12.", "Observação do técnico", "Dois equipamentos com problema.",
      "Código de verificação 4F2A-91C3", "https://app.frivo.test/relatorio/atividade/a1?t=TOKEN",
    ]) expect(t, s).toContain(s);
    for (const s of ["RELATÓRIO DE ATIVIDADE", "Agendada para", "Duração prevista", "DURAÇÃO", "Antes do serviço", "Depois do serviço", "1 atenção", "0 OK", "2 equipamentos, 6 fotos", "Higienização",
      "Resumo de defeitos", "Relato do técnico", "Dreno: entupido", "Situação: Parado", "Bloco Sul ·", "QR QR-", "Acompanhou no local:"]) expect(t, s).not.toContain(s);
    // o que a tabela diz não se repete no equipamento: "Precisa" e a identificação uma vez só
    expect(t.split("Precisa: Troca do compressor")).toHaveLength(2);
    expect(t.split("Split sala 1 · Agratto")).toHaveLength(2);
    // o resumo e os blocos com o defeito primeiro (o parado antes do que está em atenção)
    expect(t.indexOf("Split sala 1 · Agratto")).toBeLessThan(t.indexOf("Split sala 2 · Agratto"));
    expect(t.lastIndexOf("Split sala 1 · Agratto")).toBeLessThan(t.lastIndexOf("Split sala 2 · Agratto"));
    // o endereço do original é clicável (no texto e no QR)
    expect((await linksDoPdf(r.bytes)).filter((u) => u.includes("/relatorio/atividade/a1"))).toHaveLength(2);
    // o QR e o ícone do tipo são vetor: as imagens do PDF são só as fotos
    expect(r.fotos.noPdf).toBe(6);
    expect(await imagensDoPdf(r.bytes)).toHaveLength(6);
  });

  it("a foto do cadastro vira a miniatura do cabeçalho (quadrada, pequena, fora da conta das fotos); sem ela, o ícone", async () => {
    const r = await gerarRelatorioAtividadePdf(dados({ blocos: [
      bloco("1", fotos(), { fotoCadastro: { url: FOTO, legenda: "Foto do cadastro", ref: "eq:1" }, icone: "hiwall" }),
      bloco("2", fotos(), { icone: "cassete" }),
    ] }));
    expect(r.fotos).toEqual({ total: 6, noPdf: 6, foraDoPdf: 0, naoAbriram: 0 });
    const imgs = await imagensDoPdf(r.bytes);
    expect(imgs).toHaveLength(7);
    expect(imgs.filter((i) => i.largura === i.altura && i.largura <= 160)).toHaveLength(1);
    // a foto do cadastro que não abre: o ícone, sem derrubar o PDF
    const ruim = await gerarRelatorioAtividadePdf(dados({ blocos: [bloco("1", fotos(), { fotoCadastro: { url: "data:image/jpeg;base64,AAAA", legenda: "x" } })] }));
    expect(await imagensDoPdf(ruim.bytes)).toHaveLength(3);
  });

  it("com mais de um setor, o resumo sai por setor, com o nome do setor em cima", async () => {
    const t = await textoDoPdf((await gerarRelatorioAtividadePdf(dados({ blocos: [
      bloco("1", [], { local: { principal: "Sala 1", complemento: "Bloco A", unidade: null } }),
      bloco("2", [], { local: { principal: "Sala 2", complemento: "Bloco B", unidade: null }, situacao: "PARADO" }),
    ] }))).bytes);
    expect(t).toContain("BLOCO B");
    expect(t).toContain("BLOCO A");
    expect(t.indexOf("BLOCO B")).toBeLessThan(t.indexOf("BLOCO A"));
  });

  it("CPF para pessoa física", async () => {
    const t = await textoDoPdf((await gerarRelatorioAtividadePdf(dados({ cliente: { cpfCnpj: "12345678909" } }))).bytes);
    expect(t).toContain("CPF");
    expect(t).toContain("123.456.789-09");
  });
});

describe("PDF do relatório de higienização", () => {
  it("produto, fabricante, registro e método; antes e depois voltam; o mesmo resumo, sem etiqueta de contagem do checklist", async () => {
    const t = await textoDoPdf((await gerarRelatorioAtividadePdf(dados({ tipoOs: { nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" } }))).bytes);
    // R12 (REL-4453): o bloco é o "Produto aplicado", com o registro Anvisa
    for (const s of ["RELATÓRIO DE HIGIENIZAÇÃO", "Produto aplicado", "PRODUTO", "Bactericida Fictício", "FABRICANTE", "Química Exemplo", "REGISTRO NA ANVISA", "MS 0.0000.0000", "Método", "Pulverização e enxágue.",
      "Antes do serviço", "Depois do serviço", "Bandeja", "2 equipamentos higienizados · 1 em atenção · 1 parado"]) expect(t, s).toContain(s);
    for (const s of ["0 OK", "1 atenção", "Resumo de defeitos"]) expect(t, s).not.toContain(s);
  });
});

describe("sem o conteúdo (chamada antiga)", () => {
  it("o PDF de antes: título 'Relatório de atividade', agendada e duração prevista, sem verificação", async () => {
    const t = await textoDoPdf((await gerarRelatorioAtividadePdf(dados({}, false))).bytes);
    for (const s of ["RELATÓRIO DE ATIVIDADE", "AGENDADA PARA", "DURAÇÃO PREVISTA", "Dois equipamentos com problema."]) expect(t, s).toContain(s);
    expect(t).not.toContain("Código de verificação");
  });
  it("agendada e duração prevista vazias não saem (nada de '-')", async () => {
    const x = dados({}, false);
    const t = await textoDoPdf((await gerarRelatorioAtividadePdf({ ...x, atividade: { ...x.atividade, dataAgendada: null, duracaoMin: null } })).bytes);
    for (const s of ["AGENDADA PARA", "DURAÇÃO PREVISTA"]) expect(t, s).not.toContain(s);
    expect(t).toContain("Rafael Moura");
  });
});
