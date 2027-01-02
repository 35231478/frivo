/**
 * VENDA COERENTE (referência: venda do Conta Azul). As regras puras dos defeitos achados no roteiro do orçamento:
 *  - a condição de pagamento (N parcelas) separada do tipo de venda, e a mesma no documento do cliente;
 *  - Faturar oferece até 48 parcelas (o limite do orçamento e do servidor);
 *  - reabrir vencido pede validade nova; Rascunho não mostra Reabrir; a mensagem do envio vencido em Rascunho;
 *  - OS concluída ou faturada não pede visita: a próxima ação é Faturar.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  formaPagamentoDoDocumento, parcelasDaVenda, rotuloCondicaoPagamento, rotuloTipoDeVenda,
  vendaAVista,
} from "@/lib/orcamentos/condicao-pagamento";
import { OPCOES_PARCELAS_FATURAR } from "@/components/faturamento/parcelas-da-origem";
import { MAX_PARCELAS } from "@/lib/financeiro/parcelas";
import { mostraReabrir, pedeValidadeAoReabrir, validarNovaValidade } from "@/lib/orcamentos/reabrir";
import { MSG_ENVIO_VENCIDO, MSG_ENVIO_VENCIDO_RASCUNHO, bloqueioEnvio, msgEnvioVencido } from "@/lib/orcamentos/ciclo";
import { centralDaOs, type OsCentralEntrada } from "@/lib/os/central";
import { proximaAcao } from "@/lib/os/ficha/proxima-acao";

const raiz = path.resolve(__dirname, "../..");
const ler = (f: string) => fs.readFileSync(path.join(raiz, f), "utf8");

describe("condição de pagamento da venda", () => {
  it("parcelas: de 1 a 48; o que não é número vira à vista", () => {
    expect(parcelasDaVenda(3)).toBe(3);
    expect(parcelasDaVenda(48)).toBe(48);
    expect(parcelasDaVenda(60)).toBe(MAX_PARCELAS);
    expect(parcelasDaVenda(2.5)).toBe(2);
    for (const v of [0, -2, null, undefined, Number.NaN]) expect(parcelasDaVenda(v as number)).toBe(1);
  });

  it("o Tipo de venda não carrega mais a condição; ela tem campo próprio", () => {
    expect(rotuloTipoDeVenda("COMUM", true)).toBe("Venda avulsa");
    expect(rotuloTipoDeVenda("COMUM", false)).toBe("Orçamento");
    expect(rotuloTipoDeVenda("PROPOSTA_CONTRATO", false)).toMatch(/^Venda recorrente \(/);
    expect(rotuloCondicaoPagamento("COMUM", 3)).toBe("3 parcelas mensais");
    expect(rotuloCondicaoPagamento("COMUM", 1)).toBe("À vista");
    expect(rotuloCondicaoPagamento("COMUM", null)).toBe("À vista");
    expect(rotuloCondicaoPagamento("PROPOSTA_CONTRATO", 3)).toBe("Conforme contrato");
  });

  it("o detalhe do orçamento mostra Tipo de venda e Condição de pagamento separados", () => {
    const p = ler("app/(dashboard)/orcamentos/[id]/page.tsx");
    expect(p).toContain("rotuloTipoDeVenda(orcamento.tipo, !!orcamento.dataVenda)");
    expect(p).toContain("rotuloCondicaoPagamento(orcamento.tipo, orcamento.parcelas, planoDaEntrada)");
    expect(p).toContain("data-condicao-pagamento-detalhe");
  });

  it("documento do cliente: em 3 parcelas não diz 'Boleto à vista'", () => {
    expect(formaPagamentoDoDocumento("Boleto à vista", 3)).toBe("Boleto em 3 parcelas mensais");
    expect(formaPagamentoDoDocumento("PIX", 2)).toBe("PIX em 2 parcelas mensais");
    expect(formaPagamentoDoDocumento("À vista", 4)).toBe("4 parcelas mensais");
    expect(formaPagamentoDoDocumento(null, 4)).toBe("4 parcelas mensais");
    expect(formaPagamentoDoDocumento("Cheque pré-datado", 3)).toBe("Cheque pré-datado · 3 parcelas mensais");
    // À vista: o texto gravado, como antes
    expect(formaPagamentoDoDocumento("Boleto à vista", 1)).toBe("Boleto à vista");
    expect(formaPagamentoDoDocumento(null, null)).toBeNull();
    for (const n of [2, 3, 12, 48]) expect(formaPagamentoDoDocumento("Boleto à vista", n)).not.toMatch(/à vista/i);
  });

  it("o documento passa as parcelas para as condições", () => {
    const d = ler("components/orcamento/orcamento-documento.tsx");
    // Com entrada, a tabela das parcelas já diz a condição: a frase não se repete
    expect(d).toContain('comEntrada ? "" : formaPagamentoDoDocumento(o.formaPagamento, o.parcelas)');
  });
});

describe("Faturar: parcelas do orçamento, até 48", () => {
  it("as opções vão de À vista a 48×, o mesmo limite do servidor", () => {
    expect(OPCOES_PARCELAS_FATURAR[0]).toBe(1);
    expect(OPCOES_PARCELAS_FATURAR.at(-1)).toBe(48);
    expect(OPCOES_PARCELAS_FATURAR).toHaveLength(MAX_PARCELAS);
  });
});

describe("reabrir vencido e Rascunho", () => {
  it("só o vencido pede validade nova; Rascunho não mostra Reabrir", () => {
    expect(pedeValidadeAoReabrir("EXPIRADO")).toBe(true);
    for (const e of ["ENVIADO", "VISUALIZADO", "RECUSADO", "CANCELADO"]) expect(pedeValidadeAoReabrir(e)).toBe(false);
    expect(mostraReabrir("RASCUNHO")).toBe(false);
    for (const e of ["ENVIADO", "VISUALIZADO", "EXPIRADO", "RECUSADO", "CANCELADO", "APROVADO", "CONVERTIDO"]) expect(mostraReabrir(e)).toBe(true);
  });

  it("a nova validade: só no Rascunho, data válida e não antes de hoje", () => {
    const hoje = "2026-12-22";
    expect(validarNovaValidade("RASCUNHO", "2027-01-01", hoje)).toBeNull();
    expect(validarNovaValidade("RASCUNHO", hoje, hoje)).toBeNull();
    expect(validarNovaValidade("RASCUNHO", "2026-12-21", hoje)?.mensagem).toBe("A nova validade não pode ser antes de hoje. Informe hoje ou um dia depois.");
    for (const v of [undefined, "", "22/12/2026", "2026-13-40", 20261222]) expect(validarNovaValidade("RASCUNHO", v, hoje)?.status).toBe(400);
    expect(validarNovaValidade("ENVIADO", "2027-01-01", hoje)?.status).toBe(409);
  });

  it("envio vencido em Rascunho não manda voltar para rascunho", () => {
    const agora = new Date("2026-12-22T15:00:00Z");
    const venceu = new Date("2026-12-20T00:00:00Z");
    expect(bloqueioEnvio({ status: "RASCUNHO", validadeEm: venceu }, agora)).toBe(MSG_ENVIO_VENCIDO_RASCUNHO);
    expect(bloqueioEnvio({ status: "ENVIADO", validadeEm: venceu }, agora)).toBe(MSG_ENVIO_VENCIDO);
    expect(MSG_ENVIO_VENCIDO_RASCUNHO).not.toMatch(/rascunho/i);
    expect(msgEnvioVencido("RASCUNHO")).toBe(MSG_ENVIO_VENCIDO_RASCUNHO);
    // A rota PUT usa a mesma regra (o texto não fica duplicado nela)
    const rota = ler("app/api/orcamentos/[id]/route.ts");
    expect(rota).toContain("msgEnvioVencido(existente.status)");
    expect(rota).not.toContain("Volte para rascunho, ajuste a validade");
  });

  it("a rota da validade exige Orçamentos › editar, respeita o escopo e grava na linha do tempo", () => {
    const r = ler("app/api/orcamentos/[id]/validade/route.ts");
    expect(r).toContain('exigirPermissao("orcamentos", "editar")');
    expect(r).toContain('escopoBarra("orcamento", id)');
    expect(r).toMatch(/findFirst\(\{ where: \{ id, empresaId \}/);
    expect(r).toContain("registrarEvento(");
  });
});

describe("OS concluída: Faturar, não Agendar visita", () => {
  const AGORA = new Date("2026-12-22T15:00:00Z");
  const base = (extra: Partial<OsCentralEntrada> = {}): OsCentralEntrada => ({
    status: "ABERTA", statusManual: false, previsaoConclusao: null, atividades: [], medicoes: [],
    itensOrcamento: [{ valorTotal: 2779 }], orcamentos: [], servicosAdicionais: [], prazosSla: [], ...extra,
  });
  const cap = { editar: true, concluir: true, faturar: true, cobrar: true, conferir: true };
  const entrada = (c: ReturnType<typeof centralDaOs>, estagio: "CONCLUIDA" | "FATURADA") =>
    ({ estagio, falta: c.falta, adicionaisAAvaliar: 0, contrato: false, nadaACobrar: false });

  it("concluída à mão, sem atividade: nada de 'Criar a primeira atividade'; o botão é Faturar", () => {
    const c = centralDaOs(base({ status: "CONCLUIDA", statusManual: true }), AGORA);
    expect(c.falta.map((p) => p.chave)).toEqual(["faturar"]);
    const r = proximaAcao(entrada(c, "CONCLUIDA"), cap);
    expect(r.acao?.rotulo).toBe("Faturar");
    expect(r.tambem.map((p) => p.chave)).not.toContain("sem-atividade");
  });

  it("concluída com atividade sem data ou sem técnico: não pede agendar", () => {
    const at = { id: "a1", titulo: "Instalação", status: "AGENDADA", dataAgendada: null, prazo: null, tecnico: null, equipamentos: [] };
    const c = centralDaOs(base({ status: "CONCLUIDA", statusManual: true, atividades: [at as any] }), AGORA);
    expect(c.falta.map((p) => p.chave)).not.toEqual(expect.arrayContaining(["sem-data"]));
    expect(c.falta.map((p) => p.chave)).not.toContain("sem-executor");
    expect(proximaAcao(entrada(c, "CONCLUIDA"), cap).acao?.tipo).toBe("faturar");
  });

  it("faturada não pede visita", () => {
    const c = centralDaOs(base({ status: "CONCLUIDA", statusManual: true, medicoes: [{ status: "GERADA", valorTotal: 2779 }] }), AGORA);
    expect(c.falta.map((p) => p.chave)).not.toContain("sem-atividade");
    expect(proximaAcao(entrada(c, "FATURADA"), cap).acao?.tipo).not.toBe("agendar");
  });

  it("aberta sem atividade continua pedindo a visita", () => {
    const c = centralDaOs(base(), AGORA);
    expect(c.falta.map((p) => p.chave)).toContain("sem-atividade");
  });
});

describe("Novo contrato a 390: a tela cheia no lugar do cabeçalho fixo", () => {
  it("a barra do título e o rodapé são da tela cheia: nada do formulário passa por trás ao rolar", () => {
    const f = ler("components/forms/contrato-form.tsx");
    expect(f).toContain("<RodapeTelaCheia>");
    expect(f).not.toContain("data-cabecalho-contrato");
    expect(f).not.toMatch(/\bsticky\b|backdrop-blur/);
  });
});


describe("OS › Cobrança a 390: os valores cabem nos cartões", () => {
  it("uma linha por valor no celular (em três colunas, R$ 26.195,20 quebrava no meio) e três cartões do sm para cima", () => {
    const f = ler("components/os/os-financeiro.tsx");
    expect(f).toContain('<div className="grid sm:grid-cols-3 gap-2 sm:gap-3">');
    for (const k of ["orcamento", "executado", "faturado"]) {
      expect(f).toMatch(new RegExp(`className="text-base sm:text-lg font-bold [^"]*tabular-nums break-words" data-total-${k}-os>`));
    }
    expect(f.match(/rounded-lg px-3 py-2 sm:p-3 flex items-baseline justify-between gap-3 sm:block sm:text-center/g)).toHaveLength(3);
  });
});

describe("vendaAVista: a cobrança que vence no dia da venda", () => {
  it("uma cobrança só e a forma sem prazo", () => {
    for (const f of [null, "", "À vista", "PIX", "Boleto à vista", "Transferência / TED", "Cartão de crédito", "Dinheiro"]) expect(vendaAVista(f, null)).toBe(true);
  });
  it("com parcelas, ou com a forma que já diz o prazo, não é à vista", () => {
    expect(vendaAVista("PIX", 3)).toBe(false);
    for (const f of ["Faturado 30 dias", "30/60/90 dias", "Entrada + saldo na entrega/conclusão", "Parcelado no boleto em 3x", "Conforme contrato", "Boleto 28 dias", "2x sem juros"]) expect(vendaAVista(f, null)).toBe(false);
  });
});
