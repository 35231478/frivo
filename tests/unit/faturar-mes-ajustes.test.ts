/**
 * Ajustes do Faturar o mês (o que o Edione viu nos prints do PR2 e do PR3), nas regras puras:
 *  1. cliente que não exige aprovação: a fatura fica "Liberada" e a linha do tempo não tem envio nem aprovação;
 *  2. o "Emitir NFS-e" fica travado até a aprovação (e o pedido), como o "Informar recebimento";
 *  3. o subtítulo do detalhe diz a competência e a origem, não repete o título;
 *  6. a conta sem categoria não mostra o selo vazio ("—") antes do cliente.
 * (4, 5 e 7 nas telas: fatura-detalhe-ui, faturamento-contratos-ui.)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { faturaSemAprovacao, linhaDoTempo, subtituloDaFatura, type ItemDentro } from "@/lib/faturamento/fatura-detalhe";
import { motivoNaoEmitirNota, rotuloStatusMedicao } from "@/lib/faturamento/fatura";
import { LABELS_STATUS_MEDICAO } from "@/lib/utils";
import { contaTemCategoria } from "@/components/financeiro/categoria-badge";

const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("1. cliente que não exige aprovação", () => {
  // O Faturar o mês grava o envio e a aprovação no mesmo instante (marcarEnviada + aprovarMedicao)
  const base = { status: "PC_RECEBIDO", avulsa: false, tipoFaturamento: "AUTOMATICO", dataEnvio: "2026-12-08T12:00:00.000Z", dataAprovacao: "2026-12-08T12:00:00.400Z", assinadoPor: null };

  it("a aprovação na hora, sem assinatura, é a fatura liberada direto", () => {
    expect(faturaSemAprovacao(base)).toBe(true);
    expect(faturaSemAprovacao({ ...base, tipoFaturamento: null })).toBe(true);
    expect(faturaSemAprovacao({ ...base, dataEnvio: null })).toBe(true);
  });

  it("aprovação de verdade fica como sempre: cliente 'Com aprovação', assinatura pelo link, envio e aprovação em momentos diferentes", () => {
    expect(faturaSemAprovacao({ ...base, tipoFaturamento: "COM_APROVACAO" })).toBe(false);
    expect(faturaSemAprovacao({ ...base, assinadoPor: "Ana Souza" })).toBe(false);
    expect(faturaSemAprovacao({ ...base, dataAprovacao: "2026-12-09T10:00:00.000Z" })).toBe(false);
  });

  it("antes de aprovar, e na avulsa (que tem o 'A emitir'), não vale", () => {
    expect(faturaSemAprovacao({ ...base, status: "RASCUNHO", dataAprovacao: null })).toBe(false);
    expect(faturaSemAprovacao({ ...base, status: "AGUARDANDO_APROVACAO", dataAprovacao: null })).toBe(false);
    expect(faturaSemAprovacao({ ...base, avulsa: true })).toBe(false);
  });

  it("a situação é 'Liberada' e só no pedido recebido; o resto segue o status", () => {
    expect(rotuloStatusMedicao({ status: "PC_RECEBIDO", semAprovacao: true }, LABELS_STATUS_MEDICAO)).toBe("Liberada");
    expect(rotuloStatusMedicao({ status: "PC_RECEBIDO" }, LABELS_STATUS_MEDICAO)).toBe("Pedido recebido");
    expect(rotuloStatusMedicao({ status: "NF_EMITIDA", semAprovacao: true }, LABELS_STATUS_MEDICAO)).toBe("NF emitida");
    expect(rotuloStatusMedicao({ status: "PC_RECEBIDO", avulsa: true }, LABELS_STATUS_MEDICAO)).toBe("A emitir");
  });

  it("a linha do tempo pula o envio e a aprovação; com aprovação, os seis passos de sempre", () => {
    const f = { status: "NF_EMITIDA", criadoEm: base.dataEnvio, dataEnvio: base.dataEnvio, dataAprovacao: base.dataAprovacao, nfNumero: "55" };
    expect(linhaDoTempo({ ...f, semAprovacao: true }).map((p) => [p.chave, p.feito])).toEqual([
      ["GERADA", true], ["NOTA", true], ["BOLETO", false], ["PAGA", false],
    ]);
    expect(linhaDoTempo(f).map((p) => p.chave)).toEqual(["GERADA", "ENVIADA", "APROVADA", "NOTA", "BOLETO", "PAGA"]);
  });

  it("o detalhe, o boletim, a lista de faturas e o Faturamento de contratos usam a mesma regra", () => {
    expect(ler("app/(dashboard)/financeiro/faturas/[id]/page.tsx")).toContain("faturaSemAprovacao({ ...medicao, tipoFaturamento: medicao.cliente.tipoFaturamento })");
    expect(ler("app/(dashboard)/financeiro/faturas/page.tsx")).toContain("faturaSemAprovacao({ ...m, tipoFaturamento: m.cliente.tipoFaturamento })");
    expect(ler("lib/faturamento/painel-contratos-server.ts")).toContain("faturaSemAprovacao({ ...m, tipoFaturamento: m.cliente.tipoFaturamento })");
    // o boletim (no fim do detalhe e na página do cliente) também
    expect(ler("components/medicao/medicao-documento.tsx")).toContain("faturaSemAprovacao({ ...medicao, tipoFaturamento: cliente.tipoFaturamento })");
  });
});

describe("Decisão 17/12: a aprovada pelo cliente fica 'Aprovada'; 'Liberada' só para quem não exige aprovação", () => {
  const envio = "2026-12-08T12:00:00.000Z";
  const comAprovacao = { status: "PC_RECEBIDO", avulsa: false, tipoFaturamento: "COM_APROVACAO", dataEnvio: envio, assinadoPor: "Ana Souza" };
  const rotulo = (f: Parameters<typeof faturaSemAprovacao>[0]) =>
    rotuloStatusMedicao({ ...f, semAprovacao: faturaSemAprovacao(f) }, LABELS_STATUS_MEDICAO);

  it("cliente 'Com aprovação' que aprovou pelo link, com ou sem pedido, segue para a nota como 'Aprovada'", () => {
    expect(rotulo({ ...comAprovacao, dataAprovacao: "2026-12-09T10:00:00.000Z" })).toBe("Aprovada");
    expect(rotulo({ ...comAprovacao, assinadoPor: null, dataAprovacao: "2026-12-08T12:00:00.300Z" })).toBe("Aprovada");
    expect(motivoNaoEmitirNota({ status: "PC_RECEBIDO" })).toBeNull();
  });

  it("a linha do tempo dela traz a aprovação com a data", () => {
    const f = { ...comAprovacao, criadoEm: envio, dataAprovacao: "2026-12-09T10:00:00.000Z" };
    const passo = linhaDoTempo({ ...f, semAprovacao: faturaSemAprovacao(f) }).find((p) => p.chave === "APROVADA");
    expect(passo).toMatchObject({ feito: true, data: "2026-12-09T10:00:00.000Z" });
  });

  it("'Liberada' fica para o cliente que não exige aprovação; esperando o pedido continua 'Aguardando pedido'", () => {
    expect(rotulo({ ...comAprovacao, tipoFaturamento: "AUTOMATICO", assinadoPor: null, dataAprovacao: "2026-12-08T12:00:00.300Z" })).toBe("Liberada");
    expect(rotulo({ ...comAprovacao, status: "AGUARDANDO_PC", dataAprovacao: "2026-12-09T10:00:00.000Z" })).toBe("Aguardando pedido");
    expect(rotulo({ ...comAprovacao, status: "NF_EMITIDA", dataAprovacao: "2026-12-09T10:00:00.000Z" })).toBe("NF emitida");
  });
});

describe("2. a nota espera a aprovação", () => {
  it("rascunho e aguardando aprovação: travado com o motivo; aguardando pedido: o motivo do pedido", () => {
    expect(motivoNaoEmitirNota({ status: "RASCUNHO" })).toBe("A nota sai depois da aprovação do cliente.");
    expect(motivoNaoEmitirNota({ status: "AGUARDANDO_APROVACAO" })).toBe("A nota sai depois da aprovação do cliente.");
    expect(motivoNaoEmitirNota({ status: "AGUARDANDO_PC" })).toBe("A nota sai depois do pedido do cliente.");
  });
  it("aprovada em diante, libera (a mesma lista da emissão)", () => {
    for (const status of ["PC_RECEBIDO", "NF_EMITIDA", "BOLETO_GERADO", "PAGO"]) expect(motivoNaoEmitirNota({ status }), status).toBeNull();
  });
  it("o detalhe passa o motivo ao quadro de notas", () => {
    expect(ler("app/(dashboard)/financeiro/faturas/[id]/page.tsx")).toContain("motivoTravado={motivoNaoEmitirNota(medicao)}");
  });
});

describe("3. o subtítulo do detalhe", () => {
  const item = (tipo: ItemDentro["tipo"], id: string): ItemDentro => ({ tipo, id, rotulo: id, href: "/" });

  it("competência e origem, no lugar da descrição que repetia o título", () => {
    const dentro = [item("CONTRATO", "c1"), item("OS", "o1"), item("OS", "o2")];
    expect(subtituloDaFatura({ mes: 12, ano: 2026, descricao: "Fatura 12/2026" }, dentro)).toBe("Competência 12/2026 · 1 contrato, 2 OS");
    expect(subtituloDaFatura({ mes: 3, ano: 2027 }, [item("CONTRATO", "c1"), item("CONTRATO", "c2"), item("ORCAMENTO", "q1")]))
      .toBe("Competência 03/2027 · 2 contratos, 1 orçamento");
    expect(subtituloDaFatura({ mes: 1, ano: 2027 }, [])).toBe("Competência 01/2027");
  });

  it("sem competência: a origem; sem nada, a descrição (se não for só o nome da fatura)", () => {
    expect(subtituloDaFatura({ descricao: "Faturamento da OS-12" }, [item("OS", "o1")])).toBe("1 OS");
    expect(subtituloDaFatura({ descricao: "Serviço extra de dezembro" }, [])).toBe("Serviço extra de dezembro");
    expect(subtituloDaFatura({ descricao: "Fatura 12/2026" }, [])).toBeUndefined();
    expect(subtituloDaFatura({ descricao: null }, [])).toBeUndefined();
  });
});

describe("6. conta sem categoria", () => {
  const categorias = [{ id: "k1", nome: "Manutenção", cor: "#0aa", ativo: true }] as never[];
  it("só a conta com categoria (ligada, texto antigo ou rateio) tem selo no resumo", () => {
    expect(contaTemCategoria({ categoriaId: "k1" }, categorias)).toBe(true);
    expect(contaTemCategoria({ categoria: "Antiga" }, categorias)).toBe(true);
    expect(contaTemCategoria({ rateio: [{ categoriaId: "k1" }, { categoriaId: "k2" }] }, categorias)).toBe(true);
    expect(contaTemCategoria({ categoriaId: null, categoria: null }, categorias)).toBe(false);
  });
  it("Contas a receber e Contas a pagar escondem o selo vazio antes do cliente", () => {
    for (const f of ["components/financeiro/contas-receber-view.tsx", "components/financeiro/contas-pagar-view.tsx"]) {
      expect(ler(f), f).toMatch(/\{contaTemCategoria\(c, categorias\) && <span className="shrink-0 max-w-\[\d+%\] min-w-0"><CategoriaBadge/);
    }
  });
});

describe("5. um caminho só no Faturamento de contratos", () => {
  it("o 'Gerar medições do mês' saiu da tela (a rota da API fica: o e2e do QA-32 a usa)", () => {
    expect(ler("components/financeiro/faturamento-contratos-view.tsx")).not.toContain("GerarMedicoesMes");
    expect(ler("components/financeiro/faturamento-contratos-view.tsx")).not.toContain("Gerar medições do mês");
  });
});
