/**
 * Cobrar os atrasados na fala, no PostgreSQL real:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado. O cartão é conferido contra os clientes, o valor
 *     vencido, o canal e quem ficou de fora; nenhuma tabela muda e nada sai;
 *  2. o Confirmar: o e-mail sai uma vez, para quem o cartão mostrou, e o WhatsApp abre com a mensagem pronta.
 * O documento docs/frivo-ia/cobranca-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-cobranca-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { acaoSemPedido, falaPede } from "@/lib/ia/falhas";
import type { PropostaIA } from "@/lib/ia/proposta";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeFrases, cru, linhaDe, medirLevas, perguntaDe, RAIZ, type FraseDoDia, conferirDocumento } from "./helpers/prova-ia/banco-de-frases";
import { LEVAS, PARECIDAS } from "./helpers/prova-ia/frases-cobranca";

const META = 0.98;
const FERRAMENTA = "preparar_lembrete";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));

const reais = (s = "") => Number(/R\$\s*([\d.]+,\d{2})/.exec(s)?.[1].replace(/\./g, "").replace(",", ".") ?? 0);
const canalDe = (s = "") => (/e-mail/i.test(s) ? "email" : /whatsapp/i.test(s) ? "whatsapp" : "nenhum");
const limpo = (l: string[]) => l.map((x) => x.replace(/\s/g, " "));
/** O cartão mostra o nome fantasia */
const nome = (s: string) => cru(s).replace(/^hospital /, "");

/** Cada cliente do cartão com o valor, o canal e o destinatário */
const noCartao = (p: PropostaIA) => (linhaDe(p, "Cliente") ? [{ nome: linhaDe(p, "Cliente")!, valor: reais(linhaDe(p, "Valor")), canal: canalDe(linhaDe(p, "Canal")), para: linhaDe(p, "Para") }]
  : p.linhas.filter((l) => !/^(Total|Para outro cartão): /.test(l)).map((l) => ({ nome: l.split(": ")[0], valor: reais(l), canal: canalDe(l), para: /(?:WhatsApp|e-mail) (.+)$/.exec(l)?.[1] })));
function confere(p: PropostaIA, c: Record<string, any>): boolean {
  const chave = (l: any[]) => l.map((x) => `${nome(x.nome)}|${x.valor}|${x.canal}`).sort().join();
  const veio = noCartao(p), avisos = cru(p.avisos.join(" "));
  return chave(veio) === chave(c.clientes) && veio.every((x) => /@|\(\d\d\) \d/.test(x.para ?? "")) && (c.fora ?? []).every((f: string) => avisos.includes(cru(f)));
}
const resumo = (p: PropostaIA) => limpo(noCartao(p).map((x) => `${x.nome}, ${x.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, ${x.canal === "email" ? "e-mail" : "WhatsApp"} ${x.para}`)).join(" · ");

describe.skipIf(!process.env.PG_TESTE_URL)("Frivo IA: cobrar os atrasados na fala (PostgreSQL real)", () => {
  const b = bancoDeFrases({ schema: `teste_ia_cobranca_${process.pid}`, ferramenta: FERRAMENTA, sessao });
  beforeAll(() => b.subir());
  beforeEach(() => b.antesDeCada());
  afterAll(() => b.descer());

  async function medir(x: FraseDoDia) {
    const { proposta, resposta, barrada } = await b.falar(x);
    if (barrada) return { certa: false, texto: "Nada preparado: o pedido não foi reconhecido." };
    // Não vencida, sem contato ou só no outro canal: volta como aviso, com o motivo
    if (!proposta) return { certa: "pergunta" in x.certo && !!(resposta.faltando || resposta.escolher || /não está vencida|de cobrança no cadastro|por lá\?$/.test(resposta.erro ?? "")), texto: perguntaDe(resposta) };
    return { certa: !("pergunta" in x.certo) && confere(proposta, x.certo), texto: resumo(proposta) };
  }

  it("o acerto do cartão em cada frase: a meta é 98% e nenhuma tabela muda", async () => {
    const antes = await b.foto();
    const r = await medirLevas(LEVAS, medir);
    expect(await b.foto()).toEqual(antes);
    const falsos = PARECIDAS.filter((x) => falaPede(FERRAMENTA, x));
    if (process.env.PLACAR) console.log([`ACERTO ${r.certas} de ${r.total} (${r.porLeva.join(", ")})`, `ALARME ${falsos.length} de ${PARECIDAS.length}`, ...falsos, ...r.erradas].join("\n"));
    const arquivo = path.join(RAIZ, "docs/frivo-ia/cobranca-frases.md"), atual = readFileSync(arquivo, "utf8");
    // A abertura é escrita à mão; daqui para baixo, o teste escreve
    const doc = `${atual.split("## Resultado")[0]}## Resultado\n\n${[`Alarme falso: ${falsos.length} de ${PARECIDAS.length} frases parecidas.`, "", ...r.tabela].join("\n")}`;
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(r.certas / r.total, r.erradas.join("\n")).toBeGreaterThanOrEqual(META);
    expect(falsos.length / PARECIDAS.length, falsos.join("\n")).toBeLessThanOrEqual(0.05);
    conferirDocumento(process.env.PLACAR ? doc : atual, doc);
  }, 180_000);

  const correio = () => {
    const enviados: { to: string[]; html: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: unknown, i: RequestInit) => {
      if (!String(u).includes("resend.com")) throw new Error(`chamada para fora: ${String(u)}`);
      enviados.push(JSON.parse(String(i.body)));
      return new Response(JSON.stringify({ id: `msg-${enviados.length}` }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    return enviados;
  };
  const cobrancas = (numero: string) => b.prisma.contaReceberEvento.count({ where: { empresaId: "e1", tipo: "COBRANCA_ENVIADA", contaReceber: { numero } } });

  it("um cliente por WhatsApp: valor, canal e número no cartão; o Confirmar registra uma vez e abre a mensagem pronta", async () => {
    const enviados = correio();
    const p = await b.cartao({ quem: ["pão quente"] }, "cobra a pão quente");
    expect(limpo(p.linhas)).toEqual(["Cliente: Padaria Pão Quente", "Conta: CR-203, Limpeza de splits, venceu em 01/12/2026", "Valor: R$ 450,00", "Canal: WhatsApp", "Para: (62) 99111-0002"]);
    expect(p.avisos).toEqual(["No WhatsApp, a mensagem abre pronta e só sai quando for enviada por lá."]);
    expect(await cobrancas("CR-203")).toBe(0);
    const [x, y] = await Promise.all([b.confirmar(p.token), b.confirmar(p.token)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const feito = (x.status === 200 ? x : y).json.feito;
    expect(feito.abrir).toMatchObject({ rotulo: "Abrir o WhatsApp", url: expect.stringMatching(/^https:\/\/wa\.me\/5562991110002\?text=/) });
    expect(decodeURIComponent(feito.abrir.url).replace(/\s/g, " ")).toContain("A cobrança de Limpeza de splits, no valor de R$ 450,00, venceu em 01/12/2026 e está em aberto.");
    expect([await cobrancas("CR-203"), enviados.length]).toEqual([1, 0]);
    expect(feito.desfazer).toBeUndefined();
  });

  it("com boleto em aberto, a mensagem leva a linha digitável, como a da conta, e não a chave PIX", async () => {
    await b.prisma.empresa.update({ where: { id: "e1" }, data: { pixChave: "pix@frio.exemplo" } });
    const antes = await b.prisma.contaReceber.findFirstOrThrow({ where: { empresaId: "e1", numero: "CR-206" } });
    await b.prisma.contaReceber.update({ where: { id: antes.id }, data: { boletoStatus: "EMITIDO", boletoLinhaDigitavel: "07790.00116 00000.000000", boletoPixCopiaECola: "00020126-copia" } });
    const { json } = await b.confirmar((await b.cartao({ quem: ["filial"] }, "cobra a filial")).token);
    const texto = decodeURIComponent(json.feito.abrir.url);
    expect(texto).toContain("está em aberto.");
    expect(texto).toContain("Linha digitável do boleto: 07790.00116 00000.000000");
    expect(texto).toContain("00020126-copia");
    expect(texto).not.toContain("Chave PIX");
    await b.prisma.contaReceber.update({ where: { id: antes.id }, data: { boletoStatus: antes.boletoStatus, boletoLinhaDigitavel: antes.boletoLinhaDigitavel, boletoPixCopiaECola: antes.boletoPixCopiaECola } });
    await b.prisma.contaReceberEvento.deleteMany({ where: { contaReceberId: antes.id, tipo: "COBRANCA_ENVIADA" } });
  });

  it("quem já foi cobrado há pouco aparece no aviso", async () => {
    // O banco de teste data o evento pelo relógio de verdade, e não pelo do teste
    await b.prisma.contaReceberEvento.updateMany({ where: { contaReceber: { numero: "CR-203" }, tipo: "COBRANCA_ENVIADA" }, data: { criadoEm: new Date("2026-12-14T15:00:00Z") } });
    const p = await b.cartao({ quem: ["pão quente"] }, "cobra a pão quente de novo");
    expect(p.avisos.join(" ")).toContain("Cobrança recente: Padaria Pão Quente em 14/12/2026.");
  });

  it("todos os atrasados: o e-mail sai uma vez, para quem o cartão mostrou, e cada WhatsApp vem com a mensagem dele", async () => {
    const enviados = correio();
    const p = await b.cartao({ todos: true }, "cobra todos os atrasados");
    expect(limpo(p.linhas)).toEqual([
      "Santa Clara: R$ 3.200,00, WhatsApp (62) 99111-0001", "Mercado Bom Preço: R$ 2.750,00, e-mail financeiro@bompreco.exemplo",
      "Mercado Bom Preço Filial: R$ 890,00, WhatsApp (62) 99111-0006", "Padaria Pão Quente: R$ 450,00, WhatsApp (62) 99111-0002", "Total: R$ 7.290,00, 4 clientes",
    ]);
    expect(p.avisos).toContain("Fora do cartão, sem WhatsApp nem e-mail de cobrança: Academia Corpo em Forma.");
    expect(enviados).toHaveLength(0);
    const r = await b.confirmar(p.token);
    expect([r.status, r.json.feito?.texto]).toEqual([200, "1 e-mail enviado. 3 mensagens prontas: cada uma sai quando for enviada."]);
    expect(enviados.map((e) => e.to).flat()).toEqual(["financeiro@bompreco.exemplo"]);
    expect(r.json.feito.mensagens.map((m: any) => [m.rotulo, /me\/(\d+)/.exec(m.url)![1]])).toEqual([
      ["Abrir o WhatsApp: Santa Clara", "5562991110001"], ["Abrir o WhatsApp: Mercado Bom Preço Filial", "5562991110006"], ["Abrir o WhatsApp: Padaria Pão Quente", "5562991110002"],
    ]);
    expect((await b.confirmar(p.token)).status).toBe(409);
    expect(enviados).toHaveLength(1);
    expect([await cobrancas("CR-205"), await cobrancas("CR-208")]).toEqual([1, 0]);
  });

  it("quem a pessoa tirou não recebe, dito pelo nome do cadastro ou pelo fantasia; sem saber quem é, pergunta", async () => {
    const p = await b.cartao({ todos: true, menos: ["hospital"] }, "cobra todo mundo menos o hospital");
    expect(p.linhas.join(" ")).not.toMatch(/Santa Clara/);
    expect(JSON.stringify(await b.preparar({ todos: true, menos: ["zé da esquina"] }, "cobra todo mundo menos o zé da esquina"))).toMatch(/Quem fica de fora\?/);
  });

  it("o e-mail recusado volta escrito e o cartão pode ser confirmado de novo", async () => {
    const p = await b.cartao({ quem: ["hospital"], canal: "email" }, "cobra o hospital por e-mail");
    expect([linhaDe(p, "Canal"), linhaDe(p, "Para")]).toEqual(["E-mail", "financeiro@santaclara.exemplo"]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "domain is not verified" }), { status: 403, headers: { "content-type": "application/json" } })));
    expect((await b.confirmar(p.token)).status).toBeGreaterThanOrEqual(400);
    const enviados = correio();
    const r = await b.confirmar(p.token);
    expect([r.status, r.json.feito?.texto]).toEqual([200, "Lembrete enviado para financeiro@santaclara.exemplo."]);
    expect(enviados).toHaveLength(1);
  });

  it("o valor ou o contato mudou depois do cartão: nada sai", async () => {
    const enviados = correio();
    const valor = await b.cartao({ quem: ["mercado bom preço"] }, "cobra o mercado bom preço");
    await b.prisma.contaReceber.update({ where: { id: "cr205" }, data: { valorRecebido: 750 } });
    expect((await b.confirmar(valor.token)).json.erro).toBe("O valor mudou depois do cartão.");
    await b.prisma.contaReceber.update({ where: { id: "cr205" }, data: { valorRecebido: 0 } });
    const contato = await b.cartao({ quem: ["filial"] }, "cobra a filial");
    await b.prisma.cliente.update({ where: { id: "c-bp2" }, data: { whatsappFaturamento: "(62) 99111-0009" } });
    expect((await b.confirmar(contato.token)).json.erro).toBe("O contato mudou depois do cartão.");
    await b.prisma.cliente.update({ where: { id: "c-bp2" }, data: { whatsappFaturamento: "(62) 99111-0006" } });
    expect(enviados).toHaveLength(0);
  });

  it("quem não altera as contas a receber não prepara nem confirma", async () => {
    const enviados = correio(), p = await b.cartao({ quem: ["mercado bom preço"] }, "cobra o mercado bom preço");
    const permissoes: any = permissoesTotais();
    permissoes.financeiro = { ...permissoes.financeiro, contasReceber: false };
    b.entrar({ role: "OPERADOR", permissoes });
    expect((await b.preparar({ quem: ["mercado bom preço"] }, "cobra o mercado bom preço")).proposta).toBeUndefined();
    expect((await b.confirmar(p.token)).status).toBe(403);
    expect(enviados).toHaveLength(0);
  });
});

describe("a lista de todos respeita quem foi tirado", () => {
  it.each(["cobra todo mundo menos a padaria", "cobra geral, só não manda para a padaria", "todos os atrasados, exceto a padaria, cobra"])("%s", (fala) => {
    expect(acaoSemPedido(FERRAMENTA, { todos: true }, [fala])).toMatch(/Informe quem em menos/);
    expect(acaoSemPedido(FERRAMENTA, { todos: true, menos: ["padaria"] }, [fala])).toBeNull();
  });
  it("menos de 30 dias não é alguém", () => expect(acaoSemPedido(FERRAMENTA, { todos: true }, ["cobra todos com pelo menos 30 dias de atraso"])).toBeNull());
});
