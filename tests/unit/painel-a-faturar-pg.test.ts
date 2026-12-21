/**
 * Painel financeiro (Visão geral do Conta Azul): a linha "A faturar" dentro do cartão A receber (Edione, 19/12), em
 * PostgreSQL real (schema descartável):
 *  - conta os orçamentos aprovados que ainda não viraram fatura nem conta a receber, com a OS concluída OU NÃO (a tela
 *    Faturar só traz os de OS concluída) e sem OS;
 *  - não soma no A receber (é venda ainda não cobrada);
 *  - a lista que o link abre (/orcamentos?faturar=1&periodo=todos) mostra os mesmos orçamentos, pela mesma função;
 *  - a linha só aparece com algo a faturar, e só vira link com acesso aos orçamentos.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/painel-a-faturar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_painel_afaturar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Agora": 16/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-16T15:00:00.000Z");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe.skipIf(!URL_PG)("Painel financeiro: A faturar no cartão A receber (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA, shouldAdvanceTime: true });

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Mercado Norte", cpfCnpj: "11222333000262" },
    ] });
    const orc = (id: string, total: number, status: string, dados: Record<string, unknown> = {}) => prisma.orcamento.create({ data: {
      id, empresaId: "e1", codigo: `ORC-${id}`, nome: `Orçamento ${id}`, clienteId: "c1", criadoPorId: "u1", status, tokenPublico: `tok-${id}`,
      totalGeral: total, totalServicos: total, criadoEm: dia("2026-09-10"), ...dados,
    } });
    const os = (id: string, orcamentoOrigemId: string, status: string) => prisma.ordemServico.create({ data: {
      id, empresaId: "e1", numero: `OS-${id}`, clienteId: "c1", criadoPorId: "u1", status, origem: "MANUAL", descricao: "Serviço", orcamentoOrigemId,
    } });
    // a faturar: sem OS, com a OS em andamento (a tela Faturar não traz) e com a OS concluída
    await orc("semOs", 1000, "APROVADO");
    await orc("osAndamento", 2500.5, "APROVADO");
    await os("os1", "osAndamento", "EM_ANDAMENTO");
    await orc("osConcluida", 700, "APROVADO");
    await os("os2", "osConcluida", "CONCLUIDA");
    // fora: ainda enviado, zerado e o que já tem a conta a receber (a Prevista antiga da aprovação)
    await orc("enviado", 900, "ENVIADO");
    await orc("zerado", 0, "APROVADO");
    await orc("comConta", 4000, "APROVADO");
    await prisma.contaReceber.create({ data: {
      id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Conta do orçamento", valor: 4000, status: "A_RECEBER",
      dataVencimento: dia("2026-12-20"), orcamentoId: "comConta",
    } });
    // outra empresa
    await prisma.orcamento.create({ data: {
      id: "outra", empresaId: "e2", codigo: "ORC-outra", nome: "Outra", clienteId: "c2", criadoPorId: "u2", status: "APROVADO", tokenPublico: "tok-outra",
      totalGeral: 5000, totalServicos: 5000,
    } });
    sessao.atual = { user: { id: "u1", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("conta os aprovados sem fatura, com a OS concluída ou não, e não soma no A receber", async () => {
    const { dadosReceberPagar } = await import("@/lib/dashboard/visao-geral-server");
    const d = await dadosReceberPagar("e1", { receber: true }, AGORA);
    expect(d.aFaturar).toEqual({ valor: 1000 + 2500.5 + 700, quantidade: 3 });
    // o A receber é só a conta a receber (4.000 no restante do mês), sem os 4.200,50 a faturar
    expect(d.receber!.restante.valor).toBe(4000);
    expect(d.receber!.vencidos.valor + d.receber!.hoje.valor + d.receber!.restante.valor).toBe(4000);
    // sem a permissão de contas a receber, nem o lado nem a linha
    expect((await dadosReceberPagar("e1", { receber: false }, AGORA)).aFaturar).toBeNull();
  });

  it("a lista que o link abre mostra os mesmos orçamentos, pela mesma função", async () => {
    const { HREF_A_FATURAR } = await import("@/lib/orcamentos/ciclo");
    const { condListaAFaturar, itensAFaturar } = await import("@/lib/financeiro/a-faturar");
    const { whereListaOrcamentos } = await import("@/lib/listas/filtros");
    const { lerPeriodo } = await import("@/lib/periodo");
    const sp = Object.fromEntries(new URL(HREF_A_FATURAR, "http://x").searchParams);
    expect(sp).toEqual({ faturar: "1", periodo: "todos" });
    const cond = await condListaAFaturar("e1", sp, AGORA);
    const lista = await prisma.orcamento.findMany({
      where: { AND: [whereListaOrcamentos("e1", sp, lerPeriodo(sp, AGORA, { permitirTodos: true }), AGORA), cond] },
      select: { id: true }, orderBy: { id: "asc" },
    });
    expect(lista.map((o: { id: string }) => o.id)).toEqual(["osAndamento", "osConcluida", "semOs"]);
    expect(lista.length).toBe((await itensAFaturar("e1", AGORA)).length);
    // sem o filtro na URL, a lista não muda
    expect(await condListaAFaturar("e1", {}, AGORA)).toBeNull();
  });

  it("a linha no cartão A receber: valor, quantidade e o link só com acesso aos orçamentos", async () => {
    const { SecaoReceberPagar } = await import("@/components/dashboard/secoes");
    const { dadosReceberPagar } = await import("@/lib/dashboard/visao-geral-server");
    const d = await dadosReceberPagar("e1", { receber: true }, AGORA);
    const html = (verOrcamentos: boolean, dados = d) => renderToStaticMarkup(createElement(SecaoReceberPagar, { d: dados, novaReceita: null, novaDespesa: null, verOrcamentos }));
    const com = html(true);
    const linha = com.slice(com.indexOf("data-a-faturar"));
    expect(linha).toContain('href="/orcamentos?faturar=1&amp;periodo=todos"');
    expect(linha).toContain("A faturar");
    expect(linha).toContain("4.200,50");
    expect(linha).toContain("3 orçamentos");
    // a linha fica no lado do A receber, não no A pagar
    expect(com.indexOf("data-a-faturar")).toBeLessThan(com.indexOf('data-bloco="pagar"'));
    expect(html(false)).toContain("data-a-faturar");
    expect(html(false)).not.toContain("faturar=1");
    // nada a faturar: a linha não aparece
    expect(html(true, { ...d, aFaturar: { valor: 0, quantidade: 0 } })).not.toContain("data-a-faturar");
    expect(html(true, { ...d, aFaturar: { valor: 300, quantidade: 1 } })).toContain("1 orçamento<");
  });
});
