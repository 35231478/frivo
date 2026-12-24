/**
 * Faturar o mês (PR2): as regras puras do detalhe da fatura — o próximo passo (um botão só), a linha do tempo e o que
 * está dentro — e o filtro "Faturas" de Contas a receber (docs/faturar-o-mes.md, parte 3).
 */
import { describe, expect, it } from "vitest";
import { cobrancasComBoleto, conteudoDaFatura, linhaDoTempo, proximoPasso, rotuloFatura, vendaSoDeProdutos } from "@/lib/faturamento/fatura-detalhe";
import { condFaturaReceber } from "@/lib/financeiro/lista-receber";
import { textoDoFiltroReceber } from "@/lib/financeiro/relacao-receber";

describe("próximo passo da fatura", () => {
  const passo = (status: string, o: Partial<Parameters<typeof proximoPasso>[0]> = {}) =>
    proximoPasso({ status, emiteNota: true, emiteBoleto: true, ...o });

  it("empresa que ainda não configurou a NFS-e: depois da fatura, o passo é o recebimento", () => {
    expect(passo("PC_RECEBIDO", { semEmissao: true })).toEqual({ chave: "RECEBIMENTO", rotulo: "Informar recebimento" });
    expect(passo("PC_RECEBIDO", { semEmissao: true, notaEmAndamento: true })).toBeNull();
    expect(passo("PC_RECEBIDO", { semEmissao: true, emiteNota: false })).toEqual({ chave: "NOTA", rotulo: "Registrar nota emitida" });
  });

  it("um passo por situação, na ordem do ciclo", () => {
    expect(passo("RASCUNHO")).toEqual({ chave: "ENVIAR", rotulo: "Enviar para aprovação" });
    expect(passo("AGUARDANDO_APROVACAO")?.chave).toBe("AGUARDA_CLIENTE");
    expect(passo("AGUARDANDO_PC")).toEqual({ chave: "PEDIDO", rotulo: "Informar pedido do cliente" });
    expect(passo("PC_RECEBIDO")).toEqual({ chave: "NOTA", rotulo: "Emitir nota" });
    expect(passo("NF_EMITIDA")).toEqual({ chave: "BOLETO", rotulo: "Gerar boleto" });
    expect(passo("BOLETO_GERADO")).toEqual({ chave: "RECEBIMENTO", rotulo: "Informar recebimento" });
    expect(passo("APROVADA")?.chave).toBe("RECEBIMENTO");
    expect(passo("PAGO")).toBeNull();
    expect(passo("CANCELADA")).toBeNull();
  });

  it("sem NFS-e aqui, a nota é a registrada; sem o banco, o boleto gerado fora; nota na prefeitura, nada a fazer", () => {
    expect(passo("PC_RECEBIDO", { emiteNota: false })).toEqual({ chave: "NOTA", rotulo: "Registrar nota emitida" });
    expect(passo("NF_EMITIDA", { emiteBoleto: false })).toEqual({ chave: "BOLETO", rotulo: "Registrar boleto gerado" });
    expect(passo("PC_RECEBIDO", { notaEmAndamento: true })).toBeNull();
  });

  it("boleto já emitido por Contas a receber: o passo é o recebimento; com uma cobrança sem boleto, continua o boleto", () => {
    const b = (status: string, boletoStatus: string | null) => ({ status, boletoStatus });
    expect(cobrancasComBoleto([b("A_RECEBER", "EMITIDO")])).toBe(true);
    expect(cobrancasComBoleto([b("PARCELADO", null), b("RECEBIDO", "PAGO"), b("ATRASADO", "EMITIDO")])).toBe(true);
    expect(cobrancasComBoleto([b("A_RECEBER", "EMITIDO"), b("A_RECEBER", null)])).toBe(false);
    expect(cobrancasComBoleto([b("A_RECEBER", "VENCIDO")])).toBe(false);
    expect(cobrancasComBoleto([b("RECEBIDO", "PAGO")])).toBe(false);
    expect(cobrancasComBoleto([])).toBe(false);
    expect(passo("NF_EMITIDA", { comBoleto: true })).toEqual({ chave: "RECEBIMENTO", rotulo: "Informar recebimento" });
    expect(passo("PC_RECEBIDO", { comBoleto: true })?.chave).toBe("NOTA");
  });
});

describe("linha do tempo", () => {
  const base = { criadoEm: "2026-12-08T12:00:00Z" };

  it("a fatura que foi direto para a nota: gerada, enviada e aprovada na hora; nota e boleto com as datas; paga", () => {
    const passos = linhaDoTempo({
      ...base, status: "PAGO", dataEnvio: "2026-12-08T12:00:00Z", dataAprovacao: "2026-12-08T12:00:00Z", dataPagamento: "2026-12-20T15:00:00Z",
      notas: [{ status: "REJEITADO" }, { status: "CONCLUIDO", autorizadaEm: "2026-12-09T10:00:00Z" }],
      contas: [{ status: "RECEBIDO", boletoStatus: "PAGO", boletoEmitidoEm: "2026-12-09T11:00:00Z", dataRecebimento: "2026-12-20T15:00:00Z" }],
    });
    expect(passos.map((p) => p.chave)).toEqual(["GERADA", "ENVIADA", "APROVADA", "NOTA", "BOLETO", "PAGA"]);
    expect(passos.every((p) => p.feito)).toBe(true);
    expect(passos.find((p) => p.chave === "NOTA")!.data).toBe("2026-12-09T10:00:00.000Z");
    expect(passos.find((p) => p.chave === "BOLETO")!.data).toBe("2026-12-09T11:00:00.000Z");
    expect(passos.find((p) => p.chave === "PAGA")!.data).toBe("2026-12-20T15:00:00.000Z");
  });

  it("aguardando o cliente: só gerada e enviada; nota registrada à mão conta como feita, sem data", () => {
    const passos = linhaDoTempo({ ...base, status: "AGUARDANDO_APROVACAO", dataEnvio: "2026-12-08T13:00:00Z" });
    expect(passos.filter((p) => p.feito).map((p) => p.chave)).toEqual(["GERADA", "ENVIADA"]);
    const manual = linhaDoTempo({ ...base, status: "NF_EMITIDA", dataEnvio: base.criadoEm, dataAprovacao: base.criadoEm, nfNumero: "123" });
    expect(manual.find((p) => p.chave === "NOTA")).toEqual({ chave: "NOTA", rotulo: "Nota", data: null, feito: true });
  });

  it("a nota da venda de produtos (NF-e) entra na linha do tempo com o dia dela", () => {
    const p = linhaDoTempo({ ...base, status: "NF_EMITIDA", nfNumero: "1", nfe: [{ emitidaEm: "2026-12-10T10:00:00Z" }] });
    expect(p.find((x) => x.chave === "NOTA")).toEqual({ chave: "NOTA", rotulo: "Nota", data: "2026-12-10T10:00:00.000Z", feito: true });
  });

  it("venda só de produtos: a nota é a NF-e do orçamento; com serviço, item avulso ou outra venda, a de serviço", () => {
    const prod = { tipo: "PRODUTO", valorTotal: 100, orcamentoId: "o1" };
    expect(vendaSoDeProdutos([prod, prod])).toBe("o1");
    expect(vendaSoDeProdutos([prod, { ...prod, tipo: "SERVICO", valorTotal: 0 }])).toBe("o1");
    expect(vendaSoDeProdutos([prod, { ...prod, tipo: "SERVICO" }])).toBeNull();
    expect(vendaSoDeProdutos([prod, { ...prod, orcamentoId: "o2" }])).toBeNull();
    expect(vendaSoDeProdutos([prod, { ...prod, orcamentoId: null }])).toBeNull();
    expect(vendaSoDeProdutos([{ ...prod, orcamentoId: null }])).toBeNull();
    expect(vendaSoDeProdutos([])).toBeNull();
  });

  it("paga pelas contas (todas recebidas, a última data); conta cancelada não conta", () => {
    const passos = linhaDoTempo({
      ...base, status: "BOLETO_GERADO",
      contas: [
        { status: "RECEBIDO", dataRecebimento: "2026-12-15T10:00:00Z" }, { status: "RECEBIDO", dataRecebimento: "2026-12-18T10:00:00Z" },
        { status: "CANCELADO", dataRecebimento: null },
      ],
    });
    expect(passos.find((p) => p.chave === "PAGA")).toMatchObject({ feito: true, data: "2026-12-18T10:00:00.000Z" });
  });

  it("cancelada: ficam os passos feitos e a cancelada fecha a linha", () => {
    const passos = linhaDoTempo({ ...base, status: "CANCELADA", dataEnvio: base.criadoEm, atualizadoEm: "2026-12-10T09:00:00Z" });
    expect(passos.map((p) => p.chave)).toEqual(["GERADA", "ENVIADA", "CANCELADA"]);
    expect(passos.at(-1)!.data).toBe("2026-12-10T09:00:00.000Z");
  });
});

describe("o que está dentro da fatura", () => {
  it("contratos (o da fatura e os das contas), OS (itens e relatórios) e orçamentos, sem repetir e em ordem", () => {
    const itens = conteudoDaFatura({
      contrato: null,
      contas: [{ contrato: { id: "c2", numero: "CT-41" } }, { contrato: { id: "c1", numero: "CT-40" } }, { contrato: null }],
      itens: [
        { ordemServico: { id: "o2", numero: "OS-1222" }, orcamento: null },
        { ordemServico: { id: "o2", numero: "OS-1222" }, orcamento: null },
        { ordemServico: null, orcamento: { id: "q1", codigo: "ORC-2416" } },
        { ordemServico: null, orcamento: null },
      ],
      relatorios: [{ ordemServico: { id: "o1", numero: "1215" } }],
    });
    expect(itens.map((i) => [i.rotulo, i.href])).toEqual([
      ["Contrato CT-40", "/contratos/c1"], ["Contrato CT-41", "/contratos/c2"],
      ["OS 1215", "/ordens/o1"], ["OS-1222", "/ordens/o2"],
      ["Orçamento ORC-2416", "/orcamentos/q1"],
    ]);
    expect(conteudoDaFatura({})).toEqual([]);
  });

  it("o nome é sempre 'Fatura N' (sem o MED-)", () => {
    expect(rotuloFatura("MED-21")).toBe("Fatura 21");
    expect(rotuloFatura("MED-2026-0012")).toBe("Fatura 2026-0012");
  });
});

describe("Contas a receber: a aba Faturas", () => {
  it("as contas com fatura, na conta ou no lançamento da parcela; o papel diz 'Só faturas'", () => {
    expect(condFaturaReceber()).toEqual({ OR: [{ medicaoId: { not: null } }, { lancamento: { is: { medicaoId: { not: null } } } }] });
    expect(textoDoFiltroReceber({ fatura: "1" }, "Dezembro de 2026")).toContain("Só faturas");
    expect(textoDoFiltroReceber({}, "Dezembro de 2026")).not.toContain("Só faturas");
  });
});
