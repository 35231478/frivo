/**
 * QA-65 — "Informar recebimento" da fatura vem com a forma do orçamento aprovado. Prisma real, PostgreSQL real,
 * o caminho do achado: orçamento aprovado com PIX → Gerar OS → concluir → Faturar → a fatura sugere PIX.
 * Prova também: a forma já gravada na conta a receber vence; orçamento que não diz o meio ("À vista") ou orçamentos
 * com formas diferentes = nenhuma sugestão (a tela segue com Boleto); fatura de outra empresa = nenhuma; nada é gravado.
 *
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/qa65-forma-recebimento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_qa65_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

async function faturarOs(id: string) {
  const mod = await import("@/app/api/ordens/[id]/faturar/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" } }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("QA-65: a forma do recebimento da fatura (PostgreSQL real)", () => {
  let prisma: any;
  let forma: typeof import("@/lib/faturamento/forma-recebimento-server").formaRecebimentoDaMedicao;
  let n = 0;

  /** Orçamento aprovado com a forma dada → OS gerada dele, concluída e executada → faturada. Devolve a fatura */
  async function faturaDaOsDoOrcamento(formaPagamento: string | null) {
    n++;
    const orc = await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: `ORC-2026-${n}`, nome: "Troca de compressor", clienteId: "c1", criadoPorId: "uA", status: "APROVADO",
      tokenPublico: `tok-${n}`, totalGeral: 500, totalServicos: 500, formaPagamento,
      servicos: { create: [{ descricao: "Troca", quantidade: 1, valorUnitario: 500, valorTotal: 500, ordem: 0 }] },
    } });
    const { gerarOsDoOrcamento } = await import("@/lib/orcamentos/gerar-os-server");
    const { prepararExecucao } = await import("@/lib/os/abertura");
    const prep = await prepararExecucao("e1", { tecnicoIds: ["t1"], responsavelId: "t1" });
    if ("erro" in prep) throw new Error(prep.erro);
    const g = await gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "uA", orcamentoId: orc.id, execucao: prep.execucao });
    const osId = (g as any).os.id;
    await prisma.ordemServico.update({ where: { id: osId }, data: { status: "CONCLUIDA", dataConclusao: new Date() } });
    await prisma.osItemOrcamento.updateMany({ where: { ordemServicoId: osId }, data: { executado: true } });
    const r = await faturarOs(osId);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return { medicaoId: r.json.id as string, orc };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ formaRecebimentoDaMedicao: forma } = await import("@/lib/faturamento/forma-recebimento-server"));
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("o caminho do achado: orçamento aprovado com PIX → OS → Faturar → a fatura sugere PIX (e nada é gravado)", async () => {
    const { medicaoId } = await faturaDaOsDoOrcamento("PIX");
    expect(await forma(medicaoId, "e1")).toBe("PIX");
    const contas = await prisma.contaReceber.findMany({ where: { medicaoId } });
    expect(contas.map((c: any) => c.formaPagamento)).toEqual([null]); // só sugere: grava quando confirmar o recebimento
  });

  it("as opções do orçamento que dizem o meio: boleto, cartão, transferência", async () => {
    expect(await forma((await faturaDaOsDoOrcamento("Parcelado no boleto em 3x")).medicaoId, "e1")).toBe("BOLETO");
    expect(await forma((await faturaDaOsDoOrcamento("Cartão de crédito")).medicaoId, "e1")).toBe("CARTAO");
    expect(await forma((await faturaDaOsDoOrcamento("Transferência / TED")).medicaoId, "e1")).toBe("TRANSFERENCIA");
  });

  it("orçamento que não diz o meio (À vista, 30/60/90) ou sem forma: nenhuma sugestão", async () => {
    expect(await forma((await faturaDaOsDoOrcamento("À vista")).medicaoId, "e1")).toBeNull();
    expect(await forma((await faturaDaOsDoOrcamento("30/60/90 dias")).medicaoId, "e1")).toBeNull();
    expect(await forma((await faturaDaOsDoOrcamento(null)).medicaoId, "e1")).toBeNull();
  });

  it("a forma já gravada na conta a receber da fatura vence a do orçamento", async () => {
    const { medicaoId } = await faturaDaOsDoOrcamento("PIX");
    await prisma.contaReceber.updateMany({ where: { medicaoId }, data: { formaPagamento: "DINHEIRO" } });
    expect(await forma(medicaoId, "e1")).toBe("DINHEIRO");
  });

  it("fatura de dois orçamentos com formas diferentes: nenhuma sugestão; fatura de outra empresa: nenhuma", async () => {
    const { medicaoId } = await faturaDaOsDoOrcamento("PIX");
    const outro = await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: "ORC-2026-X", nome: "Outro", clienteId: "c1", criadoPorId: "uA", status: "APROVADO", tokenPublico: "tok-x", formaPagamento: "Boleto à vista",
    } });
    const m = await prisma.medicao.findUnique({ where: { id: medicaoId }, include: { itens: true } });
    await prisma.medicaoItem.create({ data: { medicaoId, tipo: "SERVICO", descricao: "Outro", quantidade: 1, valorUnitario: 1, valorTotal: 1, orcamentoId: outro.id, ordem: m.itens.length } });
    expect(await forma(medicaoId, "e1")).toBeNull();
    expect(await forma((await faturaDaOsDoOrcamento("PIX")).medicaoId, "e2")).toBeNull();
  });
});
