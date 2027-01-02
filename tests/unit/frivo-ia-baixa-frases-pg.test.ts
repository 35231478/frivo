/**
 * O pagamento e o recebimento ditos na fala, no PostgreSQL real:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado, que manda os nomes como foram ditos. O cartão é
 *     conferido contra a conta, o valor, os juros, a multa, o desconto, a data e o banco; nenhuma tabela muda;
 *  2. o que o Confirmar grava é o mesmo que a tela grava, e o que não fecha vira pergunta.
 * O documento docs/frivo-ia/baixa-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-baixa-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { acaoSemPedido, falaPede } from "@/lib/ia/falhas";
import type { PropostaIA } from "@/lib/ia/proposta";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeFrases, cru, linhaDe, medirLevas, perguntaDe, RAIZ, type FraseDoDia, conferirDocumento } from "./helpers/prova-ia/banco-de-frases";
import { LEVAS, PARECIDAS } from "./helpers/prova-ia/frases-baixa";

const META = 0.98;
const FERRAMENTA = "preparar_baixa";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));

const reais = (s = "") => Number(/R\$\s*([\d.]+,\d{2})/.exec(s)?.[1].replace(/\./g, "").replace(",", ".") ?? 0);
const iso = (s = "") => /(\d{2})\/(\d{2})\/(\d{4})/.exec(s)?.slice(1).reverse().join("-");
const totalDe = (p: PropostaIA) => linhaDe(p, "Total pago") ?? linhaDe(p, "Total recebido") ?? linhaDe(p, "Total") ?? linhaDe(p, "Valor");
const contasDe = (p: PropostaIA) => [...new Set(p.linhas.join(" ").match(/C[PR]-\d+/g) ?? [])].sort();

/** O cartão diz o que foi dito, campo a campo */
function confere(p: PropostaIA, c: Record<string, any>): boolean {
  const pares: [unknown, unknown][] = [
    [contasDe(p).join(), [...c.contas].sort().join()], [reais(totalDe(p)), c.valor], [iso(linhaDe(p, "Data")), c.data],
    [linhaDe(p, "Conta de pagamento") ?? linhaDe(p, "Conta de recebimento"), c.contaBancaria], [reais(linhaDe(p, "Em aberto")), c.resta ?? 0],
    [reais(linhaDe(p, "Juros")), c.juros ?? 0], [reais(linhaDe(p, "Multa")), c.multa ?? 0], [reais(linhaDe(p, "Desconto")), c.desconto ?? 0],
  ];
  return pares.every(([veio, certo]) => cru(String(veio)) === cru(String(certo)));
}
const resumo = (p: PropostaIA) => [p.titulo, contasDe(p).join(", "), linhaDe(p, "Data"), linhaDe(p, "Conta de pagamento") ?? linhaDe(p, "Conta de recebimento"), totalDe(p),
  ...["Juros", "Multa", "Desconto", "Em aberto"].flatMap((c) => (linhaDe(p, c) ? [`${c}: ${linhaDe(p, c)}`] : []))].join(" · ");

describe.skipIf(!process.env.PG_TESTE_URL)("Frivo IA: pagamento e recebimento ditos na fala (PostgreSQL real)", () => {
  const b = bancoDeFrases({ schema: `teste_ia_baixa_${process.pid}`, ferramenta: FERRAMENTA, sessao });
  beforeAll(() => b.subir());
  beforeEach(() => b.antesDeCada());
  afterAll(() => b.descer());

  async function medir(x: FraseDoDia) {
    const { proposta, resposta, barrada } = await b.falar(x);
    if (barrada) return { certa: false, texto: "Nada preparado: o pedido não foi reconhecido." };
    // Recusada antes da ferramenta: a pessoa não sabe o valor ou a conta, e a IA é mandada perguntar
    const recusa = acaoSemPedido(FERRAMENTA, x.dito, [x.fala]);
    if (!proposta && recusa) return { certa: "pergunta" in x.certo && /pergunte\.$/.test(recusa), texto: recusa };
    // O que não fecha volta como aviso, que termina na pergunta
    if (!proposta) return { certa: "pergunta" in x.certo && !!(resposta.faltando || resposta.escolher || /\?$|pergunte\.$/.test(resposta.erro ?? "")), texto: perguntaDe(resposta) };
    return { certa: !("pergunta" in x.certo) && confere(proposta, x.certo), texto: resumo(proposta) };
  }

  it("o acerto do cartão em cada frase: a meta é 98% e nenhuma tabela muda", async () => {
    const antes = await b.foto();
    const r = await medirLevas(LEVAS, medir);
    expect(await b.foto()).toEqual(antes);
    const falsos = PARECIDAS.filter((x) => falaPede(FERRAMENTA, x));
    if (process.env.PLACAR) console.log([`ACERTO ${r.certas} de ${r.total} (${r.porLeva.join(", ")})`, `ALARME ${falsos.length} de ${PARECIDAS.length}`, ...falsos, ...r.erradas].join("\n"));
    const arquivo = path.join(RAIZ, "docs/frivo-ia/baixa-frases.md"), atual = readFileSync(arquivo, "utf8");
    // A abertura é escrita à mão; daqui para baixo, o teste escreve
    const doc = `${atual.split("## Resultado")[0]}## Resultado\n\n${[`Alarme falso: ${falsos.length} de ${PARECIDAS.length} frases parecidas.`, "", ...r.tabela].join("\n")}`;
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(r.certas / r.total, r.erradas.join("\n")).toBeGreaterThanOrEqual(META);
    expect(falsos.length / PARECIDAS.length, falsos.join("\n")).toBeLessThanOrEqual(0.05);
    conferirDocumento(process.env.PLACAR ? doc : atual, doc);
  }, 180_000);

  it("a quitação com desconto: o cartão na ordem da tela, e a conta quita pelo saldo com o dinheiro que entrou", async () => {
    const p = await b.cartao({ lado: "receber", quem: "escola horizonte", valor: 1150, desconto: 50, forma: "PIX" }, "a escola horizonte pagou 1.150 no pix, dei 50 de desconto");
    expect(p.linhas.map((l) => l.replace(/\s/g, " "))).toEqual([
      "Conta: CR-204, Escola Horizonte", "Descrição: Preventiva", "Data: 15/12/2026", "Forma: Pix", "Conta de recebimento: Banco Inter",
      "Valor: R$ 1.200,00", "Desconto: R$ 50,00", "Total recebido: R$ 1.150,00", "Situação: Recebida (antes: Em aberto)",
    ]);
    const [x, y] = await Promise.all([b.confirmar(p.token), b.confirmar(p.token)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const c = await b.prisma.contaReceber.findUnique({ where: { id: "cr204" }, include: { recebimentos: true } });
    expect([c.status, Number(c.valorRecebido), c.recebimentos.map((r: any) => [Number(r.valor), Number(r.desconto), Number(r.jurosMulta), r.contaBancariaId, r.data.toISOString().slice(0, 10)])])
      .toEqual(["RECEBIDO", 1200, [[1200, 50, 0, "b1", "2026-12-15"]]]);
  });

  it("o pagamento com juros e multa grava o dinheiro que saiu e a parte de cada um", async () => {
    const p = await b.cartao({ lado: "pagar", quem: "polar", juros: 15, multa: 30, contaBancaria: "itaú", data: "2026-12-14" }, "paguei a polar ontem pelo itaú com 30 de multa e 15 de juros");
    expect([linhaDe(p, "Valor"), linhaDe(p, "Juros"), linhaDe(p, "Multa"), linhaDe(p, "Total pago")].map(reais)).toEqual([1250, 15, 30, 1295]);
    expect((await b.confirmar(p.token)).status).toBe(200);
    const c = await b.prisma.contaPagar.findUnique({ where: { id: "cp101" }, include: { pagamentos: true } });
    expect([c.status, Number(c.saldoRestante), c.pagamentos.map((x: any) => [Number(x.valor), Number(x.jurosMulta), Number(x.multa), x.contaBancariaId, x.dataPagamento.toISOString().slice(0, 10)])])
      .toEqual(["PAGO_TOTAL", 0, [[1295, 45, 30, "b2", "2026-12-14"]]]);
  });

  it("o que não fecha vira pergunta, e nada é preparado", async () => {
    for (const [entrada, fala, veio] of [
      [{ lado: "receber", quem: "academia", valor: 1500, desconto: 50 }, "a academia pagou 1.500 com 50 de desconto", /o total é R\$.1\.450,00, e o valor dito é R\$.1\.500,00\. Qual foi o valor\?/],
      [{ lado: "pagar", quem: "enel", valor: 700 }, "paguei 700 na enel", /passa R\$.60,00\. Foi juros ou multa\?/],
      [{ lado: "pagar", contas: ["CP-102", "CP-103"], juros: 30 }, "paguei a cp-102 e a cp-103 com 30 de juros", /em uma conta por vez/],
      [{ lado: "receber", valor: 450 }, "caiu 450 aqui na conta, dá baixa", /CR-203, Padaria Pão Quente/],
      [{ quem: "polar" }, "polar paga", /se é pagamento ou recebimento/],
    ] as const) {
      const r = await b.preparar(entrada, fala);
      expect(r.proposta, fala).toBeUndefined();
      expect(JSON.stringify(r), fala).toMatch(veio);
    }
  });

  it("no atraso, a multa e os juros da empresa aparecem como aviso e não entram sozinhos", async () => {
    const padrao = { pixMultaPercentual: 2, pixJurosMesPercentual: 1 };
    await b.prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", ...padrao }, update: padrao });
    const p = await b.cartao({ lado: "receber", quem: "pão quente", forma: "PIX" }, "a pão quente pagou no pix");
    expect(reais(totalDe(p))).toBe(450);
    expect(p.avisos.join(" ").replace(/\s/g, " ")).toContain("Pelo atraso de 14 dias, a empresa cobra R$ 9,00 de multa e R$ 2,10 de juros. Não entraram, porque não foram ditos.");
  });

  it("quem não altera as contas a receber não prepara nem confirma", async () => {
    const entrada = { lado: "receber", quem: "academia", valor: 500 }, p = await b.cartao(entrada, "a academia deu 500");
    const permissoes: any = permissoesTotais();
    permissoes.financeiro = { ...permissoes.financeiro, contasReceber: false };
    b.entrar({ role: "OPERADOR", permissoes });
    expect((await b.preparar(entrada, "a academia deu 500")).proposta).toBeUndefined();
    expect((await b.confirmar(p.token)).status).toBe(403);
    expect(await b.prisma.contaReceberRecebimento.count({ where: { contaReceberId: "cr208" } })).toBe(0);
  });
});

describe("os valores da baixa são os que a pessoa disse", () => {
  it.each([
    ["juros que ninguém disse", { lado: "pagar", quem: "polar", juros: 20 }, "paguei a polar hoje", /têm de ser os que a pessoa disse/],
    ["o desconto é a diferença dita", { lado: "pagar", quem: "casa do cobre", valor: 450, desconto: 50 }, "a casa do cobre deixou por 450, eram 500, paguei", null],
    ["a soma de duas contas ditas", { lado: "receber", contas: ["CR-201", "CR-206"], valor: 4090 }, "recebi a cr-201 3.200 e a cr-206 890", null],
    ["a pessoa em dúvida", { lado: "pagar", quem: "polar", desconto: 100 }, "paguei a polar com desconto, mas não lembro se foi 100 ou 150", /está em dúvida/],
  ] as const)("%s", (_, entrada, fala, veio) => {
    const r = acaoSemPedido(FERRAMENTA, entrada, [fala]);
    if (veio) expect(r).toMatch(veio); else expect(r).toBeNull();
  });
});
