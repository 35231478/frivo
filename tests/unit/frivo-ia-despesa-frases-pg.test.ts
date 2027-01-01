/**
 * A despesa dita na fala, no PostgreSQL real:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado, que manda os nomes como foram ditos, com o erro
 *     junto. O cartão é conferido campo a campo, o acerto e o alarme falso são medidos e nenhuma tabela muda;
 *  2. o cartão na ordem da tela Nova despesa, com a competência e o centro de custo ditos, e o que fica gravado.
 * O documento docs/frivo-ia/despesa-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-despesa-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { falaPede, valoresDoTexto } from "@/lib/ia/falhas";
import type { PropostaIA } from "@/lib/ia/proposta";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeFrases, cru, linhaDe, medirLevas, perguntaDe, RAIZ, type FraseDoDia, conferirDocumento } from "./helpers/prova-ia/banco-de-frases";
import { LEVAS, PARECIDAS } from "./helpers/prova-ia/frases-despesa";

const META = 0.98;
const FERRAMENTA = "preparar_despesa";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));

/** Literal, e não o de ferramentas-contas: importar aquele arquivo aqui abriria o banco antes do esquema de teste */
const FORMA: Record<string, string> = { PIX: "Pix", CHEQUE: "Cheque", BOLETO: "Boleto", CARTAO: "Cartão", DINHEIRO: "Dinheiro", TRANSFERENCIA: "Transferência" };
const reais = (s = "") => Number(/R\$\s*([\d.]+,\d{2})/.exec(s)?.[1].replace(/\./g, "").replace(",", "."));
const iso = (s = "") => /(\d{2})\/(\d{2})\/(\d{4})/.exec(s)?.slice(1).reverse().join("-");
const semOrigem = (s?: string) => s?.replace(/ \(.*\)$/, "");

/** O cartão diz o que foi dito, campo a campo */
function confere(p: PropostaIA, c: Record<string, any>): boolean {
  const fornecedor = linhaDe(p, "Fornecedor"), paga = p.titulo === "Nova despesa, já paga";
  const pares: [unknown, unknown][] = [[fornecedor === "não informado" ? null : fornecedor, c.fornecedor], [reais(linhaDe(p, "Valor")), c.valor], [paga, !!c.paga]];
  if (c.vencimento && !paga) pares.push([iso(linhaDe(p, "Vencimento") ?? linhaDe(p, "Parcelas") ?? linhaDe(p, "Repete")), c.vencimento]);
  if (c.conta) pares.push([linhaDe(p, "Conta de pagamento"), c.conta]);
  if (c.categoria) pares.push([semOrigem(linhaDe(p, "Categoria")), c.categoria]);
  if (c.centroCusto) pares.push([linhaDe(p, "Centro de custo"), c.centroCusto]);
  if (c.competencia) pares.push([iso(linhaDe(p, "Competência"))?.slice(0, c.competencia.length), c.competencia]);
  if (c.forma) pares.push([linhaDe(p, "Forma"), FORMA[c.forma]]);
  if (c.parcelas > 1) pares.push([Number.parseInt(linhaDe(p, "Parcelas") ?? "", 10), c.parcelas]);
  if (c.vezes > 1) pares.push([Number.parseInt(linhaDe(p, "Repete") ?? "", 10), c.vezes]);
  return pares.every(([veio, certo]) => cru(String(veio)) === cru(String(certo)));
}
const resumo = (p: PropostaIA) => [p.titulo === "Nova despesa" ? "Em aberto" : "Já paga", ...["Fornecedor", "Descrição", "Valor", "Parcelas", "Repete", "Vencimento", "Pagamento", "Conta de pagamento"].flatMap((c) => linhaDe(p, c) ?? [])].join(" · ");

describe.skipIf(!process.env.PG_TESTE_URL)("Frivo IA: despesa dita na fala (PostgreSQL real)", () => {
  const b = bancoDeFrases({ schema: `teste_ia_despesa_${process.pid}`, ferramenta: FERRAMENTA, sessao });
  beforeAll(() => b.subir());
  beforeEach(() => b.antesDeCada());
  afterAll(() => b.descer());

  async function medir(x: FraseDoDia) {
    const { proposta, resposta, barrada } = await b.falar(x);
    if (barrada) return { certa: false, texto: "Nada preparado: o pedido não foi reconhecido." };
    if (!proposta) return { certa: "pergunta" in x.certo && !!(resposta.faltando || resposta.escolher), texto: perguntaDe(resposta) };
    return { certa: !("pergunta" in x.certo) && confere(proposta, x.certo), texto: resumo(proposta) };
  }

  it("o acerto do cartão em cada frase: a meta é 98% e nenhuma tabela muda", async () => {
    const antes = await b.foto();
    const r = await medirLevas(LEVAS, medir);
    expect(await b.foto()).toEqual(antes);
    const falsos = PARECIDAS.filter((x) => falaPede(FERRAMENTA, x));
    if (process.env.PLACAR) console.log([`ACERTO ${r.certas} de ${r.total} (${r.porLeva.join(", ")})`, `ALARME ${falsos.length} de ${PARECIDAS.length}`, ...falsos, ...r.erradas].join("\n"));
    const arquivo = path.join(RAIZ, "docs/frivo-ia/despesa-frases.md"), atual = readFileSync(arquivo, "utf8");
    // A abertura é escrita à mão; daqui para baixo, o teste escreve
    const doc = `${atual.split("## Resultado")[0]}## Resultado\n\n${[`Alarme falso: ${falsos.length} de ${PARECIDAS.length} frases parecidas.`, "", ...r.tabela].join("\n")}`;
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(r.certas / r.total, r.erradas.join("\n")).toBeGreaterThanOrEqual(META);
    expect(falsos.length / PARECIDAS.length, falsos.join("\n")).toBeLessThanOrEqual(0.05);
    conferirDocumento(process.env.PLACAR ? doc : atual, doc);
  }, 180_000);

  it("o cartão segue a ordem da Nova despesa, e a competência e o centro de custo ditos são gravados", async () => {
    const p = await b.cartao({ fornecedor: "casa do cobre", descricao: "conexões", valor: 455, vencimento: "2027-01-16", forma: "BOLETO", categoria: "peças", centroCusto: "obars", competencia: "2026-12", conta: "itua" }, "casa do cobre 455 conexões, boleto 16/01, competência dezembro, centro de custo obars, sai do itua");
    expect(p.linhas.map((l) => l.replace(/\s/g, " "))).toEqual([
      "Fornecedor: Casa do Cobre", "Competência: 01/12/2026", "Descrição: conexões", "Valor: R$ 455,00", "Categoria: Peças e materiais", "Centro de custo: Obras",
      "Vencimento: 16/01/2027", "Forma: Boleto", "Conta de pagamento: Itaú",
    ]);
    const [x, y] = await Promise.all([b.confirmar(p.token), b.confirmar(p.token)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const gravadas = await b.prisma.contaPagar.findMany({ where: { empresaId: "e1", descricao: "conexões" } });
    expect(gravadas.map((c: any) => [c.fornecedorId, c.dataCompetencia.toISOString().slice(0, 10), c.dataVencimento.toISOString().slice(0, 10), Number(c.valorTotal), c.categoriaId, c.centroCustoId, c.contaBancariaId, c.formaPagamento, c.status])).toEqual([
      ["f-cobre", "2026-12-01", "2027-01-16", 455, "k-pecas", "cc-obras", "b2", "BOLETO", "PENDENTE"],
    ]);
  });

  it("sem dizer, a competência é a data do lançamento, a do pagamento ou a da primeira conta que se repete", async () => {
    const linha = async (e: Record<string, unknown>) => linhaDe(await b.cartao({ descricao: "internet", valor: 90, ...e }, "lança 90"), "Competência");
    expect(await linha({ vencimento: "2027-01-10" })).toBe("15/12/2026");
    expect(await linha({ paga: true, dataPagamento: "2026-12-11" })).toBe("11/12/2026");
    expect(await linha({ vencimento: "2027-01-10", repetirVezes: 3 })).toBe("10/01/2027 na primeira conta");
  });

  it("na dúvida, pergunta: o valor, o vencimento, o centro de custo que não existe e o parecido", async () => {
    await b.prisma.centroCusto.create({ data: { id: "cc-obras2", empresaId: "e1", nome: "Obras externas" } });
    for (const [entrada, veio] of [
      [{ descricao: "pneu", paga: true }, { faltando: "o valor da despesa" }],
      [{ descricao: "pneu", valor: 90 }, { faltando: "o vencimento ou se já foi paga" }],
      [{ descricao: "pneu", valor: 90, paga: false }, { faltando: "o vencimento" }],
      [{ descricao: "pneu", valor: 90, paga: true, centroCusto: "obra" }, { escolher: "centro de custo", opcoes: ["Obras", "Obras externas"] }],
      [{ descricao: "pneu", valor: 90, paga: true, centroCusto: "sigiloso" }, { erro: `Nenhum centro de custo com "sigiloso". Cadastrados: Administrativo, Manutenção, Obras, Obras externas.` }],
    ] as const) expect(await b.preparar(entrada, "lança 90"), JSON.stringify(entrada)).toEqual(veio);
    await b.prisma.centroCusto.delete({ where: { id: "cc-obras2" } });
  });

  it("quem não altera as contas a pagar não prepara nem confirma", async () => {
    const entrada = { descricao: "pedágio", valor: 27.6, paga: true }, p = await b.cartao(entrada, "pedágio 27,60 pago");
    const permissoes: any = permissoesTotais();
    permissoes.financeiro = { ...permissoes.financeiro, fluxoCaixa: false };
    b.entrar({ role: "OPERADOR", permissoes });
    expect((await b.preparar(entrada, "pedágio 27,60 pago")).proposta).toBeUndefined();
    expect((await b.confirmar(p.token)).status).toBe(403);
    expect(await b.prisma.contaPagar.count({ where: { descricao: "pedágio" } })).toBe(0);
  });
});

describe("o valor falado confere com o que a ferramenta recebeu", () => {
  it.each([
    ["quarenta e nove e noventa do streaming", 49.9], ["oitenta e cinco reais e quarenta de correio", 85.4], ["novecentos e oitenta e sete e cinquenta centavos", 987.5],
    ["dois e quinhentos pro marceneiro", 2500], ["um milhar e meio de ferramenta", 1500], ["dois mil e meio de frete", 2500], ["três mil e quatrocentos", 3400], ["guia de quatrocentos e setenta e três e dez", 473.1], ["R$ 86,50", 86.5],
  ])("%s", (fala, valor) => { expect(valoresDoTexto(fala).has(Math.round(valor * 100))).toBe(true); });
  it("não aceita o que ninguém disse", () => {
    for (const v of [4999, 40900, 490]) expect(valoresDoTexto("quarenta e nove e noventa do streaming").has(v), String(v)).toBe(false);
  });
});
