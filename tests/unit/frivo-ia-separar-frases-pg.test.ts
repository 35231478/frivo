/**
 * Separar o material da OS pela conversa, no PostgreSQL real:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado, que manda os nomes como foram ditos. O cartão é
 *     conferido contra a OS, as peças e as quantidades; nenhuma tabela muda;
 *  2. o Confirmar grava o mesmo que a tela, uma vez só, e nada se o estoque ou a OS mudou depois do cartão;
 *  3. o Desfazer devolve ao estoque, só enquanto ninguém mexeu no material.
 * O documento docs/frivo-ia/separar-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-separar-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { acaoSemPedido, falaPede } from "@/lib/ia/falhas";
import type { PropostaIA } from "@/lib/ia/proposta";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeFrases, conferirDocumento, cru, linhaDe, medirLevas, perguntaDe, RAIZ, type FraseDoDia } from "./helpers/prova-ia/banco-de-frases";
import { LEVAS, PARECIDAS } from "./helpers/prova-ia/frases-separar";
import { semearSeparar } from "./helpers/prova-ia/semente-separar";

const META = 0.98;
const FERRAMENTA = "preparar_separacao";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const DA_OS = (p: PropostaIA) => linhaDe(p, "OS")!.split(",")[0];
/** "Tubo de cobre 1/4: 3 m (em estoque: 3 m)" → ["Tubo de cobre 1/4", 3] */
const separados = (p: PropostaIA) => p.linhas.flatMap((l) => { const m = /^(.+): ([\d.,]+)\s\S+ \(em estoque: /.exec(l); return m ? [[m[1], Number(m[2].replace(/\./g, "").replace(",", "."))] as [string, number]] : []; });
/** O cartão separa o que foi pedido, da OS certa, na quantidade certa */
function confere(p: PropostaIA, c: Record<string, any>): boolean {
  const veio = separados(p), certo = c.itens as { peca: string; quantidade: number }[];
  return DA_OS(p) === c.os && veio.length === certo.length && certo.every((x) => veio.some(([nome, q]) => nome.startsWith(x.peca) && q === x.quantidade));
}
const resumo = (p: PropostaIA) => [DA_OS(p), ...separados(p).map(([nome, q]) => `${String(q).replace(".", ",")} de ${nome}`)].join(" · ");

describe.skipIf(!process.env.PG_TESTE_URL)("Frivo IA: separar o material da OS (PostgreSQL real)", () => {
  const b = bancoDeFrases({ schema: `teste_ia_separar_${process.pid}`, ferramenta: FERRAMENTA, sessao });
  beforeAll(async () => { await b.subir(); await semearSeparar(b.prisma); });
  beforeEach(() => b.antesDeCada());
  afterAll(() => b.descer());

  async function medir(x: FraseDoDia) {
    const { proposta, resposta, barrada } = await b.falar(x);
    if (barrada) return { certa: false, texto: "Nada preparado: o pedido não foi reconhecido." };
    if (!proposta) return { certa: "pergunta" in x.certo, texto: perguntaDe(resposta) };
    return { certa: !("pergunta" in x.certo) && confere(proposta, x.certo), texto: resumo(proposta) };
  }

  it("as frases: cada trecho está na fala como foi dito, sem repetir frase", () => {
    const todas = LEVAS.flat();
    expect(new Set(todas.map((x) => x.fala)).size).toBe(todas.length);
    for (const x of todas) for (const t of [x.dito.cliente, x.dito.servico, ...(x.dito.itens ?? []).map((i: any) => i.peca)].filter(Boolean)) {
      for (const palavra of cru(t).split(/\s+/)) expect(cru(x.fala), `${x.fala} -> ${t}`).toContain(palavra);
    }
  });

  it("o acerto do cartão em cada frase: a meta é 98% e nenhuma tabela muda", async () => {
    const antes = await b.foto();
    const r = await medirLevas(LEVAS, medir);
    expect(await b.foto()).toEqual(antes);
    const falsos = PARECIDAS.filter((x) => falaPede(FERRAMENTA, x));
    if (process.env.PLACAR) console.log([`ACERTO ${r.certas} de ${r.total} (${r.porLeva.join(", ")})`, `ALARME ${falsos.length} de ${PARECIDAS.length}`, ...falsos, ...r.erradas].join("\n"));
    const arquivo = path.join(RAIZ, "docs/frivo-ia/separar-frases.md"), atual = existsSync(arquivo) ? readFileSync(arquivo, "utf8") : "# Separar o material da OS: as frases de teste\n\n";
    // A abertura é escrita à mão; daqui para baixo, o teste escreve
    const doc = `${atual.split("## Resultado")[0]}## Resultado\n\n${[`Alarme falso: ${falsos.length} de ${PARECIDAS.length} frases parecidas.`, "", ...r.tabela].join("\n")}`;
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(r.certas / r.total, r.erradas.join("\n")).toBeGreaterThanOrEqual(META);
    expect(falsos.length / PARECIDAS.length, falsos.join("\n")).toBeLessThanOrEqual(0.05);
    conferirDocumento(process.env.PLACAR ? doc : atual, doc);
  }, 180_000);

  const limpo = (l: string[]) => l.map((x) => x.replace(/\s/g, " "));
  const material = (osId: string) => b.prisma.osMaterial.findMany({ where: { ordemServicoId: osId }, orderBy: { id: "asc" }, select: { id: true, quantidadeSeparada: true, estadoSeparacao: true } }).then((l: any[]) => l.map((m) => [m.id, Number(m.quantidadeSeparada), m.estadoSeparacao]));
  const saldo = async (id: string) => Number((await b.prisma.produto.findUnique({ where: { id }, select: { saldo: true } })).saldo);
  const historico = (osId: string) => b.prisma.osHistorico.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" } });
  const razao = () => b.prisma.movimentacaoEstoque.count({ where: { empresaId: "e1" } });

  it("o cartão inteiro: o que sai, quanto há em estoque, o que fica fora e de onde sai; sem preço", async () => {
    const p = await b.cartao({ os: "302", tudo: true }, "separa o material da 302");
    expect(p.titulo).toBe("Separar material");
    expect(limpo(p.linhas)).toEqual(["OS: OS-302, Padaria Pão Quente", "Serviço: Câmara fria não segura temperatura", "Próxima visita: 15/12 às 08:00, com Rafael Lima", "Tubo de cobre 1/4: 3 m (em estoque: 3 m)", expect.stringMatching(/^Sai de: /)]);
    expect(limpo(p.avisos)).toEqual(["Tubo de cobre 1/4: separa 3 m dos 8 m que faltam.", "Sem estoque, fica fora: Motor ventilador do evaporador."]);
    expect(JSON.stringify(p)).not.toMatch(/R\$|valor|custo/i);
  });

  it("confirmar duas vezes separa uma; grava o que a tela grava, e o Desfazer devolve ao estoque", async () => {
    const entrada = { os: "305", itens: [{ peca: "tubo", quantidade: 4 }, { peca: "gás" }] }, fala = "separa 4 metros de tubo e o gás da 305";
    const antes = { tubo: await saldo("p-tubo38"), gas: await saldo("p-gas"), razao: await razao() };
    const p = await b.cartao(entrada, fala);
    expect(await material("os305")).toEqual([["os305-m0", 0, null], ["os305-m1", 0, null], ["os305-m2", 0, null]]);
    const rs = await Promise.all([b.confirmar(p.token), b.confirmar(p.token)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const ok = rs.find((r) => r.status === 200)!.json;
    expect(limpo([ok.feito.texto])).toEqual(["Material separado para a OS-305: 4 m de Tubo de cobre 3/8, 2 kg de Fluido refrigerante R-410A."]);
    expect(ok.feito.href).toBe("/ordens/os305");
    expect(await material("os305")).toEqual([["os305-m0", 4, "SEPARADO"], ["os305-m1", 0, null], ["os305-m2", 2, "SEPARADO"]]);
    expect([await saldo("p-tubo38"), await saldo("p-gas"), await razao()]).toEqual([antes.tubo - 4, Math.round((antes.gas - 2) * 1000) / 1000, antes.razao + 2]);
    const h = await historico("os305");
    expect(h.map((x: any) => x.acao)).toContain("Material separado");
    expect(h.some((x: any) => (x.detalhes ?? "").includes("Material separado para a OS-305"))).toBe(true);

    // O que já está separado não conta de novo: falta 2 m de tubo
    expect(limpo((await b.cartao({ os: "305", itens: [{ peca: "tubo" }] }, "separa o tubo da 305")).linhas)).toContain("Tubo de cobre 3/8: 2 m (em estoque: 16 m)");

    expect(limpo([ok.feito.desfazer.texto])).toEqual(["Volta ao estoque, da OS-305: 4 m de Tubo de cobre 3/8, 2 kg de Fluido refrigerante R-410A."]);
    const volta = await Promise.all([b.confirmar(ok.feito.desfazer.token), b.confirmar(ok.feito.desfazer.token)]);
    expect(volta.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await material("os305")).toEqual([["os305-m0", 0, null], ["os305-m1", 0, null], ["os305-m2", 0, null]]);
    expect([await saldo("p-tubo38"), await saldo("p-gas")]).toEqual([antes.tubo, antes.gas]);
    expect((await historico("os305")).filter((x: any) => (x.detalhes ?? "").startsWith("Desfeito: "))).toHaveLength(1);
  });

  it("alguém mexeu no material depois: o Desfazer não passa por cima", async () => {
    const f = (await b.confirmar((await b.cartao({ os: "303", tudo: true }, "separa o material da 303")).token)).json.feito;
    await b.prisma.osMaterial.update({ where: { id: "os303-m0" }, data: { estadoSeparacao: "CONSUMIDO", quantidadeConsumida: 3 } });
    expect(await b.confirmar(f.desfazer.token)).toMatchObject({ status: 409 });
    expect(await material("os303")).toEqual([["os303-m0", 3, "CONSUMIDO"]]);
  });

  it("mudou depois do cartão: o saldo, o material ou a OS; nada é gravado", async () => {
    const caso = async (o: { mexe: () => Promise<unknown>; volta: () => Promise<unknown>; erro: RegExp }) => {
      const p = await b.cartao({ os: "301", itens: [{ peca: "capacitor" }] }, "separa o capacitor da 301");
      await o.mexe();
      const antes = [await material("os301"), await saldo("p-cap35"), await razao()];
      const r = await b.confirmar(p.token), depois = [await material("os301"), await saldo("p-cap35"), await razao()];
      await o.volta();
      expect([r.status, r.json.erro]).toEqual([409, expect.stringMatching(o.erro)]);
      expect(depois).toEqual(antes);
    };
    const produto = (data: object) => () => b.prisma.produto.update({ where: { id: "p-cap35" }, data });
    const linha = (data: object) => () => b.prisma.osMaterial.update({ where: { id: "os301-m1" }, data });
    const os = (data: object) => () => b.prisma.ordemServico.update({ where: { id: "os301" }, data });
    await caso({ mexe: produto({ saldo: 1 }), volta: produto({ saldo: 4 }), erro: /^O estoque de Capacitor 35 µF 440 V mudou depois do cartão\. Peça de novo no chat\./ });
    await caso({ mexe: linha({ quantidade: 1 }), volta: linha({ quantidade: 2 }), erro: /^O material da OS mudou depois do cartão\./ });
    await caso({ mexe: linha({ quantidadeSeparada: 1, estadoSeparacao: "SEPARADO" }), volta: linha({ quantidadeSeparada: 0, estadoSeparacao: null }), erro: /^O material da OS mudou depois do cartão\./ });
    await caso({ mexe: os({ status: "CANCELADA" }), volta: os({ status: "EM_ANDAMENTO" }), erro: /^A OS está cancelada\./ });
  });

  it("o mesmo produto em duas linhas da OS: o saldo é um só", async () => {
    const item = { ordemServicoId: "os301", produtoId: "p-cap35", descricao: "Capacitor 35 µF 440 V", quantidade: 3 };
    await b.prisma.osItemOrcamento.create({ data: { id: "os301-i9", ...item, tipo: "PRODUTO", valorUnitario: 1, valorTotal: 3, ordem: 9 } });
    await b.prisma.osMaterial.create({ data: { id: "os301-m9", ...item, osItemId: "os301-i9", unidade: "un", comportamento: "VENDA_A_PARTE", valorVendaUnit: 1, ordem: 9 } });
    const p = await b.cartao({ os: "301", itens: [{ peca: "capacitor" }] }, "separa o capacitor da 301");
    expect(limpo(p.linhas)).toContain("Capacitor 35 µF 440 V: 4 un (em estoque: 4 un)");
    const f = (await b.confirmar(p.token)).json.feito;
    expect((await material("os301")).map((m: any) => m[1])).toEqual([0, 2, 2]);
    expect((await b.confirmar(f.desfazer.token)).status).toBe(200);
    await b.prisma.osMaterial.delete({ where: { id: "os301-m9" } });
    await b.prisma.osItemOrcamento.delete({ where: { id: "os301-i9" } });
  });

  it("a quantidade que a pessoa não disse vira pergunta, e a medida em outra unidade é convertida ou perguntada", async () => {
    expect(await b.preparar({ os: "305", itens: [{ peca: "tubo", quantidade: 5 }] }, "separa o tubo da 305")).toMatchObject({ faltando: "a quantidade de Tubo de cobre 3/8, em m" });
    expect(limpo((await b.cartao({ os: "305", itens: [{ peca: "gás", quantidade: 800, unidade: "g" }] }, "separa 800 g de gás da 305")).linhas)).toContain("Fluido refrigerante R-410A: 0,8 kg (em estoque: 11,3 kg)");
    expect(await b.preparar({ os: "305", itens: [{ peca: "tubo", quantidade: 2, unidade: "rolos" }] }, "separa 2 rolos de tubo da 305")).toMatchObject({ faltando: "a quantidade de Tubo de cobre 3/8, em m" });
  });

  it("quem pode: a permissão de separar, a empresa da pessoa e o escopo; o texto da OS nunca é pedido", async () => {
    const semSeparar = permissoesTotais() as any;
    semSeparar.estoque = { ...semSeparar.estoque, separar: false };
    b.entrar({ role: "ATENDENTE", permissoes: semSeparar });
    expect(JSON.stringify(await b.preparar({ os: "305", tudo: true }, "separa o material da 305"))).not.toContain("proposta");
    b.entrar();
    const p = await b.cartao({ os: "305", tudo: true }, "separa o material da 305");
    b.entrar({ role: "ATENDENTE", permissoes: semSeparar });
    expect((await b.confirmar(p.token)).status).toBe(403);
    b.entrar({ id: "u-e2", empresaId: "e2" });
    expect(JSON.stringify(await b.preparar({ os: "305", tudo: true }, "separa o material da 305"))).toContain("não encontrada");
    expect((await b.confirmar(p.token)).status).toBeGreaterThanOrEqual(400);
    b.entrar();
    expect(await material("os305")).toEqual([["os305-m0", 0, null], ["os305-m1", 0, null], ["os305-m2", 0, null]]);
    expect(acaoSemPedido(FERRAMENTA, { os: "305", tudo: true }, ["resumo da OS-305"])).toContain("não pediu esta ação");
  });
});
