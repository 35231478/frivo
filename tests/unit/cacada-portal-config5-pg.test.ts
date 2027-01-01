/**
 * Caçada portal e configurações, 5ª volta (docs/varredura/cacada-portal-config5.md). Rotas, páginas e serviços reais,
 * PostgreSQL real.
 *  - PC5-1: tabela de preço com "Desconto %": o documento e o reajuste usam o catálogo de hoje, como o editor mostra;
 *  - PC5-2: o modelo de encargos padrão não muda de tipo de contrato (deixava os colaboradores sem encargos);
 *  - PC5-3 e PC5-4: a página do QR não mostra os atendimentos do cliente anterior nem a visita de OS cancelada;
 *  - PC5-5: item da tabela com valor fixo em branco é recusado (antes: R$ 0,00 no orçamento);
 *  - PC5-7: o WhatsApp do QR com +55 ou 0 na frente abre o número certo;
 *  - PC5-8: número maior que a coluna é recusado com a mensagem (antes: erro 500);
 *  - PC5-9 (relatório de OS cancelada em Portal, Documentos) está em portal-varredura-documentos-pg;
 *  - PC5-10: duas primeiras leituras ao mesmo tempo não criam os tipos de problema em dobro.
 *   PG_TESTE_URL=… npx vitest run tests/unit/cacada-portal-config5-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_config5_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Caçada portal e configurações 5 (PostgreSQL real)", () => {
  let prisma: any;
  const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) }) as any;
  const cadastro = async (metodo: "POST" | "PATCH", entidade: string, corpo: unknown, id?: string) => {
    const mod: any = await import(/* @vite-ignore */ id ? "@/app/api/cadastros/[entidade]/[id]/route" : "@/app/api/cadastros/[entidade]/route");
    const req = new NextRequest(`http://localhost/api/cadastros/${entidade}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const r: Response = await mod[metodo](req, ctx(id ? { entidade, id } : { entidade }));
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const paginaQr = async () => {
    const { default: Page } = await import("@/app/(publico)/qr/[token]/page");
    return ((await Page({ params: Promise.resolve({ token: "tokqr" }) })) as any).props.dados;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: ["e1", "e2"].map((id, i) => ({ id, nome: `Clima ${id} (fictícia)`, cnpj: `1234567800019${i}`, email: `${id}@x.com` })) });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "cA", empresaId: "e1", nome: "Padaria Antiga", cpfCnpj: "22101333000192" }, { id: "cB", empresaId: "e1", nome: "Hospital Novo", cpfCnpj: "22101333000111" },
    ] });
    await prisma.unidade.create({ data: { id: "uB", empresaId: "e1", clienteId: "cB", nome: "Matriz" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("PC5-1: o serviço sobe de R$ 200 para R$ 300; com 10% de desconto, o documento e o reajuste usam R$ 270", async () => {
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", codigo: "S1", nome: "Limpeza", valorPadrao: 200 } });
    await prisma.servico.create({ data: { id: "s2", empresaId: "e1", codigo: "S2", nome: "Visita", valorPadrao: 90 } });
    const t = await cadastro("POST", "tabelas-preco", { nome: "Hospital", itens: [
      { servicoId: "s1", tipoPreco: "DESCONTO_PERCENTUAL", descontoPercent: 10 }, { servicoId: "s2", tipoPreco: "VALOR_FIXO", valorFixo: 80 },
    ] });
    expect(t.status).toBe(201);
    const tab = await prisma.tabelaPreco.findFirst({ where: { nome: "Hospital" } });
    await prisma.cliente.update({ where: { id: "cB" }, data: { tabelaPrecoId: tab.id } });
    const { precosDosItens, precosDoDocumento } = await import("@/lib/precos/tabela-vigente-server");
    const { reajustarTabela } = await import("@/lib/precos/reajuste-tabela-server");
    const itens = [{ tipo: "SERVICO" as const, id: "s1" }, { tipo: "SERVICO" as const, id: "s2" }];
    expect((await precosDosItens("e1", { clienteId: "cB" }, itens)).get("s1")!.valorFinal).toBe(180);
    await prisma.servico.updateMany({ where: { id: { in: ["s1", "s2"] } }, data: { valorPadrao: 300 } });
    const porItem = await precosDosItens("e1", { clienteId: "cB" }, itens);
    expect([porItem.get("s1")!.valorFinal, porItem.get("s2")!.valorFinal]).toEqual([270, 80]); // o valor fixo não muda
    expect((await precosDoDocumento("e1", { clienteId: "cB" })).precos.get("s1")!.valorFinal).toBe(270);
    const r: any = await reajustarTabela({ empresaId: "e1", usuarioId: "uA", tabelaId: tab.id, corpo: { tipo: "PERCENTUAL", valor: 10, previa: true } });
    expect(r.linhas.map((l: any) => [l.descricao, l.antes.valorFinal, l.depois.valorFinal])).toEqual([["Limpeza", 270, 297], ["Visita", 80, 88]]);
  });

  it("PC5-5: valor fixo em branco é recusado dizendo o item; o zero digitado vale", async () => {
    const r = await cadastro("POST", "tabelas-preco", { nome: "Sem valor", itens: [{ servicoId: "s2", tipoPreco: "VALOR_FIXO", valorFixo: "" }] });
    expect([r.status, r.json.erro]).toEqual([400, "Informe o valor de Visita na tabela, ou tire da lista."]);
    expect(await prisma.tabelaPreco.count({ where: { nome: "Sem valor" } })).toBe(0);
    expect((await cadastro("POST", "tabelas-preco", { nome: "Cortesia", itens: [{ servicoId: "s2", tipoPreco: "VALOR_FIXO", valorFixo: "0" }] })).status).toBe(201);
  });

  it("PC5-2: o modelo padrão não muda de tipo de contrato; o que não é padrão, sim", async () => {
    await prisma.modeloEncargos.createMany({ data: [
      { id: "mP", empresaId: "e1", nome: "CLT (padrão)", regime: "CLT", padrao: true, itens: [] }, { id: "mL", empresaId: "e1", nome: "Livre", regime: "CLT", itens: [] },
    ] });
    const r = await cadastro("PATCH", "modelos-encargos", { regime: "PJ" }, "mP");
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/defina outro padrão antes de mudar o tipo de contrato/);
    expect((await prisma.modeloEncargos.findUnique({ where: { id: "mP" } })).regime).toBe("CLT");
    expect((await cadastro("PATCH", "modelos-encargos", { regime: "PJ" }, "mL")).status).toBe(200);
  });

  it("PC5-8: estoque mínimo e preço maiores que a coluna: 400 com a mensagem, nunca 500", async () => {
    const p = await cadastro("POST", "produtos", { nome: "Filtro", estoqueMinimo: 7891234567890 });
    expect(p.status).toBe(400);
    expect(JSON.stringify(p.json)).toContain("Número alto demais");
    expect((await cadastro("PATCH", "servicos", { valorPadrao: 100_000_000 }, "s2")).status).toBe(400);
    expect((await cadastro("PATCH", "servicos", { valorPadrao: 99_999_999.99 }, "s2")).status).toBe(200);
  });

  it("PC5-3 e PC5-4: no QR, só os atendimentos do cliente de hoje, e a visita da OS cancelada não é a próxima", async () => {
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "uB", nome: "Split Recepção", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "X" } });
    await prisma.qrcode.create({ data: { empresaId: "e1", codigo: "QR-1", tokenPublico: "tokqr", equipamentoId: "eq1" } });
    const dia = (n: number) => new Date(Date.now() + n * 86_400_000);
    const os = (id: string, clienteId: string, status: string, visita?: Date) => prisma.ordemServico.create({ data: {
      id, empresaId: "e1", numero: id, clienteId, criadoPorId: "uA", status, origem: "MANUAL", descricao: "OS fictícia", equipamentoId: "eq1",
      ...(status === "CONCLUIDA" && { dataConclusao: dia(-10) }),
      ...(visita && { atividades: { create: { empresaId: "e1", titulo: id, status: "AGENDADA", dataAgendada: visita } } }),
    } });
    await os("OS-A", "cA", "CONCLUIDA");
    await os("OS-B", "cB", "CONCLUIDA");
    await os("OS-CANC", "cB", "CANCELADA", dia(3));
    await os("OS-VALE", "cB", "AGENDADA", dia(20));
    const d = await paginaQr();
    expect(d.historico.map((h: any) => h.numero)).toEqual(["OS-B"]);
    expect(d.proxima.tipo).toBe("OS-VALE");
    // Baixado do cadastro: a página avisa que está inativo e não anuncia a visita que sobrou
    await prisma.equipamento.update({ where: { id: "eq1" }, data: { ativo: false } });
    const baixado = await paginaQr();
    expect([baixado.inativo, baixado.proxima]).toEqual([true, null]);
    await prisma.equipamento.update({ where: { id: "eq1" }, data: { ativo: true } });
  });

  it("PC5-7: WhatsApp do QR com +55, com 0 na frente e sem DDD", async () => {
    const link = async (whatsapp: string) => {
      await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", qrConfig: { whatsappNumero: whatsapp } }, update: { qrConfig: { whatsappNumero: whatsapp } } });
      return (await paginaQr()).botoes.whatsapp;
    };
    expect(await link("+55 11 99999-9999")).toBe("https://wa.me/5511999999999");
    expect(await link("011 99999-9999")).toBe("https://wa.me/5511999999999");
    expect(await link("(11) 99999-9999")).toBe("https://wa.me/5511999999999");
    expect(await link("99999-9999")).toBeNull();
  });

  it("PC5-10: seis primeiras leituras ao mesmo tempo criam a lista padrão uma vez só", async () => {
    const { tiposProblemaDaEmpresa } = await import("@/lib/portal/chamado-urgencia-server");
    const { TIPOS_PROBLEMA_PADRAO } = await import("@/lib/portal/chamado-urgencia");
    await Promise.all(Array.from({ length: 6 }, () => tiposProblemaDaEmpresa("e2")));
    expect(await prisma.tipoProblema.count({ where: { empresaId: "e2" } })).toBe(TIPOS_PROBLEMA_PADRAO.length);
  });
});
