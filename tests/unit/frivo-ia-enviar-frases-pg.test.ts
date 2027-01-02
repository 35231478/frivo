/**
 * Enviar o orçamento ao cliente pela conversa, no PostgreSQL real e com o provedor de e-mail de mentira:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado, que manda os nomes como foram ditos. O cartão é
 *     conferido contra o orçamento; nenhuma tabela muda e nenhum e-mail sai;
 *  2. o Confirmar faz o mesmo que o botão da tela, uma vez só;
 *  3. o valor, o destinatário, a validade, os itens ou a mensagem mudou depois do cartão: nada sai.
 * O documento docs/frivo-ia/enviar-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-enviar-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { acaoSemPedido, falaPede } from "@/lib/ia/falhas";
import type { PropostaIA } from "@/lib/ia/proposta";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeFrases, conferirDocumento, cru, linhaDe, medirLevas, perguntaDe, RAIZ, type FraseDoDia } from "./helpers/prova-ia/banco-de-frases";
import { LEVAS, PARECIDAS } from "./helpers/prova-ia/frases-enviar";
import { dia } from "./helpers/prova-ia/semente";
import { semearEnviar } from "./helpers/prova-ia/semente-enviar";

const META = 0.98;
const FERRAMENTA = "preparar_envio_orcamento";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
/** O provedor: guarda o que sairia. `antes` roda no instante do envio; `falhar` recusa */
const correio = vi.hoisted(() => ({ enviados: [] as any[], falhar: false }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("resend", () => ({
  Resend: class { emails = { send: async (m: any) => { if (correio.falhar) return { data: null, error: { name: "validation_error", message: "Domínio não verificado" } }; correio.enviados.push(m); return { data: { id: `m${correio.enviados.length}` }, error: null }; } }; },
}));

const DO_CARTAO = (p: PropostaIA) => linhaDe(p, "Orçamento")!.split(",")[0];
const resumo = (p: PropostaIA) => `${DO_CARTAO(p)} · ${linhaDe(p, "Total")} · para ${linhaDe(p, "Para")}`.replace(/\s/g, " ");

describe.skipIf(!process.env.PG_TESTE_URL)("Frivo IA: enviar o orçamento ao cliente (PostgreSQL real)", () => {
  const b = bancoDeFrases({ schema: `teste_ia_enviar_${process.pid}`, ferramenta: FERRAMENTA, sessao });
  beforeAll(async () => { await b.subir(); await semearEnviar(b.prisma); });
  beforeEach(() => { b.antesDeCada(); correio.enviados = []; correio.falhar = false; });
  afterAll(() => b.descer());

  async function medir(x: FraseDoDia) {
    const { proposta, resposta, barrada } = await b.falar(x);
    if (barrada) return { certa: false, texto: "Nada preparado: o pedido não foi reconhecido." };
    if (!proposta) return { certa: "pergunta" in x.certo, texto: perguntaDe(resposta).replace(/\s+/g, " ") };
    return { certa: DO_CARTAO(proposta) === x.certo.orcamento, texto: resumo(proposta) };
  }

  it("as frases: cada trecho está na fala como foi dito, sem repetir frase", () => {
    const todas = LEVAS.flat();
    expect(new Set(todas.map((x) => x.fala)).size).toBe(todas.length);
    for (const x of todas) for (const t of [x.dito.cliente, x.dito.servico, x.dito.email].filter(Boolean)) {
      for (const palavra of cru(t).split(/\s+/)) expect(cru(x.fala), `${x.fala} -> ${t}`).toContain(palavra);
    }
  });

  it("o acerto do cartão em cada frase: a meta é 98%, nenhuma tabela muda e nenhum e-mail sai", async () => {
    const antes = await b.foto();
    const r = await medirLevas(LEVAS, medir);
    expect(await b.foto()).toEqual(antes);
    expect(correio.enviados).toEqual([]);
    const falsos = PARECIDAS.filter((x) => falaPede(FERRAMENTA, x));
    if (process.env.PLACAR) console.log([`ACERTO ${r.certas} de ${r.total} (${r.porLeva.join(", ")})`, `ALARME ${falsos.length} de ${PARECIDAS.length}`, ...falsos, ...r.erradas].join("\n"));
    const arquivo = path.join(RAIZ, "docs/frivo-ia/enviar-frases.md"), atual = existsSync(arquivo) ? readFileSync(arquivo, "utf8") : "# Enviar o orçamento ao cliente: as frases de teste\n\n";
    // A abertura é escrita à mão; daqui para baixo, o teste escreve
    const doc = `${atual.split("## Resultado")[0]}## Resultado\n\n${[`Alarme falso: ${falsos.length} de ${PARECIDAS.length} frases parecidas.`, "", ...r.tabela].join("\n")}`;
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(r.certas / r.total, r.erradas.join("\n")).toBeGreaterThanOrEqual(META);
    expect(falsos.length / PARECIDAS.length, falsos.join("\n")).toBeLessThanOrEqual(0.05);
    conferirDocumento(process.env.PLACAR ? doc : atual, doc);
  }, 180_000);

  const limpo = (l: string[]) => l.map((x) => x.replace(/\s/g, " "));
  const ler = (id: string) => b.prisma.orcamento.findUnique({ where: { id }, select: { status: true, enviadoEm: true } });
  const eventos = (id: string) => b.prisma.orcamentoEvento.findMany({ where: { orcamentoId: id }, orderBy: { criadoEm: "asc" }, select: { tipo: true, detalhe: true, usuarioId: true } });
  const pelaTela = async (id: string, corpo: object = { canal: "EMAIL" }) => {
    const { POST } = await import("@/app/api/orcamentos/[id]/enviar/route");
    return POST(new NextRequest(`http://localhost/api/orcamentos/${id}/enviar`, { method: "POST", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  };
  const deNovo = async (id: string, status = "RASCUNHO") => { await b.prisma.orcamentoEvento.deleteMany({ where: { orcamentoId: id } }); await b.prisma.orcamento.update({ where: { id }, data: { status, enviadoEm: null } }); };

  it("o cartão inteiro: o valor, a validade, para quem e a mensagem como ela sai", async () => {
    const p = await b.cartao({ cliente: "padaria" }, "manda o orçamento da padaria");
    expect(p.titulo).toBe("Enviar o orçamento ao cliente");
    expect(limpo(p.linhas).slice(0, 5)).toEqual(["Orçamento: ORC-503, Padaria Pão Quente", "Serviço: Reforma da câmara fria", "Total: R$ 7.900,00", "Validade: 15/01/2027", "Para: contato@paoquente.exemplo"]);
    const mensagem = limpo(p.linhas).slice(5).join(" ");
    expect(mensagem).toMatch(/Assunto: Orçamento .*503/);
    expect(mensagem).toContain("Segue o orçamento");
    expect(mensagem).toContain("R$ 7.900,00");
    expect(p.avisos).toEqual([]);
    expect((await b.cartao({ orcamento: "502" }, "reenvia o 502")).avisos).toEqual(["Já enviado ao cliente em 10/12/2026."]);
  });

  it("confirmar duas vezes manda um e-mail; o e-mail, a situação e o histórico são os do botão da tela", async () => {
    expect((await pelaTela("orc503")).status).toBe(200);
    const tela = { correio: correio.enviados, orc: await ler("orc503"), eventos: await eventos("orc503") };
    expect(tela.correio).toHaveLength(1);
    await deNovo("orc503"); correio.enviados = [];

    const p = await b.cartao({ orcamento: "503" }, "manda o 503");
    expect(await ler("orc503")).toEqual({ status: "RASCUNHO", enviadoEm: null });
    const rs = await Promise.all([b.confirmar(p.token), b.confirmar(p.token)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const { feito } = rs.find((r) => r.status === 200)!.json;
    expect(feito).toMatchObject({ texto: "ORC-503 enviado para contato@paoquente.exemplo.", href: "/orcamentos/orc503" });
    expect(feito.desfazer).toBeUndefined();
    expect(correio.enviados).toEqual(tela.correio);
    expect({ orc: await ler("orc503"), eventos: await eventos("orc503") }).toEqual({ orc: tela.orc, eventos: tela.eventos });
    await deNovo("orc503");
  });

  it("o e-mail que sai tem o assunto e o valor que o cartão mostrou", async () => {
    const p = await b.cartao({ orcamento: "504" }, "manda o 504");
    expect((await b.confirmar(p.token)).status).toBe(200);
    expect(correio.enviados[0].subject).toBe(linhaDe(p, "Assunto"));
    expect(correio.enviados[0].to).toBe(linhaDe(p, "Para"));
    expect(correio.enviados[0].html.replace(/&nbsp;|\s/g, " ")).toContain("5.300,00");
    await deNovo("orc504");
  });

  it("mudou depois do cartão: o valor, o contato, a validade, os itens, a mensagem ou a situação; nada sai", async () => {
    const o = (data: object) => () => b.prisma.orcamento.update({ where: { id: "orc501" }, data });
    const caso = async (c: { mexe: () => Promise<unknown>; volta: () => Promise<unknown>; erro: RegExp }) => {
      const p = await b.cartao({ orcamento: "501" }, "manda o 501");
      await c.mexe();
      const antes = [await ler("orc501"), await eventos("orc501")];
      const r = await b.confirmar(p.token), depois = [await ler("orc501"), await eventos("orc501")];
      await c.volta();
      expect([r.status, r.json.erro]).toEqual([409, expect.stringMatching(c.erro)]);
      expect(depois).toEqual(antes);
      expect(correio.enviados).toEqual([]);
    };
    await caso({ mexe: o({ totalGeral: 4500 }), volta: o({ totalGeral: 4200 }), erro: /^O valor do orçamento mudou depois do cartão\. Peça de novo no chat\.$/ });
    await caso({ mexe: o({ validadeEm: dia("2027-02-01") }), volta: o({ validadeEm: dia("2027-01-15") }), erro: /^A validade do orçamento mudou/ });
    const cliente = (email: string) => () => b.prisma.cliente.update({ where: { id: "c-hsc" }, data: { email } });
    await caso({ mexe: cliente("outro@santaclara.exemplo"), volta: cliente("compras@santaclara.exemplo"), erro: /^O destinatário mudou no cadastro/ });
    const item = (quantidade: number) => () => b.prisma.orcamentoServico.update({ where: { id: "orc501-s" }, data: { quantidade } });
    await caso({ mexe: item(2), volta: item(1), erro: /^Os itens do orçamento mudaram/ });
    const chave = { empresaId_tipo: { empresaId: "e1", tipo: "ORCAMENTO_ENVIADO" } };
    await caso({
      mexe: () => b.prisma.emailTemplate.create({ data: { empresaId: "e1", tipo: "ORCAMENTO_ENVIADO", nome: "Orçamento enviado", assunto: "Outro assunto", corpo: "<p>Outro texto</p>", ativo: true } }),
      volta: () => b.prisma.emailTemplate.delete({ where: chave }), erro: /^A mensagem do e-mail mudou/,
    });
    await caso({ mexe: o({ status: "CANCELADO" }), volta: o({ status: "RASCUNHO" }), erro: /^A situação do orçamento mudou/ });
  });

  it("mudou no instante do envio: a conferência repete antes de mandar, e a situação volta", async () => {
    const { enviarOrcamentoAoCliente } = await import("@/lib/orcamentos/envio-server");
    const r = await enviarOrcamentoAoCliente({ empresaId: "e1", usuarioId: "u-e1", id: "orc501", canal: "EMAIL", origem: "http://localhost", conferir: async () => "O valor do orçamento mudou depois do cartão. Peça de novo no chat." });
    expect(r.corpo).toMatchObject({ emailEnviado: false, erroEmail: "O valor do orçamento mudou depois do cartão. Peça de novo no chat." });
    expect([await ler("orc501"), await eventos("orc501"), correio.enviados]).toEqual([{ status: "RASCUNHO", enviadoEm: null }, [], []]);
  });

  it("dois cartões do mesmo orçamento: o segundo não manda de novo", async () => {
    const um = await b.cartao({ orcamento: "502" }, "reenvia o 502"), dois = await b.cartao({ orcamento: "502" }, "reenvia o 502");
    expect((await b.confirmar(um.token)).status).toBe(200);
    expect(await b.confirmar(dois.token)).toMatchObject({ status: 409, json: { erro: "O orçamento já foi enviado depois do cartão. Peça de novo no chat." } });
    expect(correio.enviados).toHaveLength(1);
  });

  it("o provedor recusa: o erro aparece, o orçamento continua em rascunho e o mesmo pedido pode ser refeito", async () => {
    const p = await b.cartao({ orcamento: "505" }, "manda o 505");
    correio.falhar = true;
    expect(await b.confirmar(p.token)).toMatchObject({ status: 502, json: { erro: "O e-mail não foi enviado. Domínio não verificado" } });
    expect([await ler("orc505"), await eventos("orc505")]).toEqual([{ status: "RASCUNHO", enviadoEm: null }, []]);
  });

  it("o que não sai daqui: aprovado, sem e-mail, WhatsApp, outro endereço, vencido e desconto à espera; o motivo e o orçamento", async () => {
    const pede = async (entrada: object, fala: string) => (await b.preparar(entrada, fala)) as any;
    expect(await pede({ orcamento: "506" }, "manda o 506")).toMatchObject({ erro: "O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele." });
    expect(await pede({ orcamento: "507" }, "manda o 507")).toMatchObject({ erro: "O ORC-507 não sai por e-mail. Destinatário sem e-mail." });
    expect(await pede({ orcamento: "503", canal: "whatsapp" }, "manda o 503 no zap")).toMatchObject({ erro: "O envio do ORC-503 por WhatsApp é pela tela do orçamento." });
    expect(await pede({ orcamento: "503", email: "outro@x.exemplo" }, "manda o 503 para outro@x.exemplo")).toMatchObject({ erro: expect.stringMatching(/^O e-mail do cadastro é contato@paoquente\.exemplo\./) });
    expect(await pede({ orcamento: "503", valor: 7500 }, "manda o 503 de 7500")).toMatchObject({ erro: expect.stringMatching(/^O ORC-503 é de R\$\s7\.900,00, e não de R\$\s7\.500,00\.$/) });
    expect(await pede({ orcamento: "503", cliente: "hospital" }, "manda o 503 do hospital")).toMatchObject({ erro: expect.stringMatching(/^O ORC-503 é de Padaria Pão Quente/) });
    const com = async (data: object, volta: object) => { await b.prisma.orcamento.update({ where: { id: "orc503" }, data }); const r = await pede({ orcamento: "503" }, "manda o 503"); await b.prisma.orcamento.update({ where: { id: "orc503" }, data: volta }); return r; };
    expect(await com({ validadeEm: dia("2026-12-01") }, { validadeEm: dia("2027-01-15") })).toMatchObject({ erro: expect.stringMatching(/validade deste orçamento já venceu/) });
    expect(await com({ descontoAprovacao: "AGUARDANDO" }, { descontoAprovacao: null })).toHaveProperty("erro");
    await b.prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: false } });
    expect(await pede({ orcamento: "503" }, "manda o 503")).toMatchObject({ erro: "O e-mail da empresa não está configurado. O envio é pela tela do orçamento." });
    await b.prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: true } });
  });

  it("quem pode: a permissão de editar orçamento, a empresa da pessoa; o técnico nunca; o texto de um registro nunca é pedido", async () => {
    const sem = permissoesTotais() as any;
    sem.orcamentos = { ...sem.orcamentos, editar: false };
    const p = await b.cartao({ orcamento: "503" }, "manda o 503");
    for (const quem of [{ role: "ATENDENTE", permissoes: sem }, { role: "TECNICO", permissoes: permissoesTotais() }]) {
      b.entrar(quem);
      expect(JSON.stringify(await b.preparar({ orcamento: "503" }, "manda o 503"))).not.toContain("proposta");
      expect((await b.confirmar(p.token)).status).toBe(403);
    }
    b.entrar({ id: "u-e2", empresaId: "e2" });
    expect(await b.preparar({ orcamento: "503" }, "manda o 503")).toMatchObject({ erro: "Orçamento 503 não encontrado." });
    expect((await b.confirmar(p.token)).status).toBeGreaterThanOrEqual(400);
    b.entrar();
    expect([await ler("orc503"), correio.enviados]).toEqual([{ status: "RASCUNHO", enviadoEm: null }, []]);
    expect(acaoSemPedido(FERRAMENTA, { orcamento: "503" }, ["resumo do ORC-503"])).toContain("não pediu esta ação");
    const { confirmaNaConversa } = await import("@/lib/whatsapp/comando/cartao");
    expect(confirmaNaConversa({ tipo: "enviar_orcamento", dados: {} } as any)).toBe(false);
  });
});
