/**
 * Quem já pagou não recebe lembrete (PostgreSQL real; o banco e o Resend são de mentira): a régua e o envio à mão
 * perguntam ao banco antes de cobrar o boleto.
 *  - pago no banco e ainda sem baixa: a baixa entra e nada sai, por e-mail nenhum;
 *  - o banco sem resposta: o lembrete da régua espera, fica como falha e sai no dia seguinte; à mão, quem clicou decide;
 *  - em aberto no banco, sem boleto, ou com o banco desligado: sai como sempre.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conferir-antes-de-cobrar-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { criptografar } from "@/lib/crypto";
import { hojeDiaCivil } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_antes_cobrar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA_MS = 86_400_000;

vi.mock("@/lib/mensagens/horario", async (real) => ({ ...(await real<typeof import("@/lib/mensagens/horario")>()), diaDaSemanaBR: () => 3, diaDeMensagem: () => true, horarioDeMensagem: () => true }));
const enviados = vi.hoisted(() => [] as { subject: string }[]);
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: { subject: string }) => { enviados.push(m); return { data: { id: "x" }, error: null }; } }; } }));
/** O que o banco diz de cada boleto: PAGO, EM_ABERTO ou FORA (não responde) */
const banco = vi.hoisted(() => ({ diz: {} as Record<string, string>, ativo: true, consultas: [] as string[] }));
vi.mock("@/lib/bancos", async (orig) => ({
  ...(await orig<object>()),
  adaptadorDoBoleto: () => ({
    id: "INTER", nome: "Inter", ativo: async () => banco.ativo, contaDeRecebimento: async () => null,
    pdf: async () => { throw new Error("sem PDF no teste"); },
    consultar: async (_e: string, id: string) => { banco.consultas.push(id); if (banco.diz[id] === "FORA") throw new Error("fora do ar"); return banco.diz[id]; },
    ler: (s: string) => ({ situacaoBanco: s, conferencia: s, codigos: {}, valorRecebido: s === "PAGO" ? 100 : null, dataPagamento: () => hojeDiaCivil(new Date(), -1) }),
  }),
}));

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("a cobrança pergunta ao banco antes de sair (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/regua-cobranca-server");
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id } });
  const lembretes = async (id: string) => (await prisma.cobrancaLembrete.findMany({ where: { contaReceberId: id }, orderBy: { etapa: "asc" } })).map((l: any) => `${l.etapa} ${l.status} ${l.erro ?? ""}`.trim());
  const nova = (id: string, x: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
    id, empresaId: "e1", clienteId: "k1", numero: `R-${id}`, descricao: "Manutenção", valor: 100, status: "A_RECEBER", dataVencimento: hojeDiaCivil(),
    formaPagamento: "BOLETO", boletoId: `b-${id}`, boletoStatus: "EMITIDO", boletoBanco: "INTER", ...x,
  } });

  beforeAll(async () => {
    // Quarta-feira comum, no horário da régua: o teste não depende do dia em que roda
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-04-07T12:31:00Z") });
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/regua-cobranca-server");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", reguaCobrancaAtiva: true } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "c@x.com.br", nomeRemetente: "Clima Teste" } });
    await prisma.integracaoInter.create({ data: { empresaId: "e1", ativo: true } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "k1", empresaId: "e1", nome: "Condomínio Alfa", cpfCnpj: "11111111000111", emailsFaturamento: ["f@alfa.com"] } });
  }, 240_000);
  beforeEach(async () => { enviados.length = 0; banco.consultas.length = 0; banco.ativo = true; await prisma.contaReceber.updateMany({ data: { excluidaEm: new Date() } }); });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("pago no banco e sem baixa: a baixa entra e o lembrete não sai", async () => {
    await nova("pago"); banco.diz["b-pago"] = "PAGO";
    const r = await srv.processarReguaCobranca();
    expect(r).toMatchObject({ enviados: 0, falhas: 0, pagasNoBanco: 1 });
    expect(enviados).toHaveLength(0);
    expect(await conta("pago")).toMatchObject({ status: "RECEBIDO", boletoStatus: "PAGO" });
    expect(await lembretes("pago")).toEqual([]);
  });

  it("em aberto no banco: sai; sem boleto ou com o banco desligado: sai sem perguntar", async () => {
    await nova("aberto"); banco.diz["b-aberto"] = "EM_ABERTO";
    await nova("pix", { formaPagamento: "PIX", boletoId: null, boletoStatus: null, boletoBanco: null });
    expect(await srv.processarReguaCobranca()).toMatchObject({ enviados: 2, pagasNoBanco: 0 });
    expect(banco.consultas).toEqual(["b-aberto"]);
    banco.ativo = false; banco.consultas.length = 0;
    await nova("desligado");
    expect(await srv.processarReguaCobranca()).toMatchObject({ enviados: 1 });
    expect(banco.consultas).toEqual([]);
  });

  it("o banco não responde: o lembrete espera e sai no dia seguinte, quando ele volta", async () => {
    await nova("fora"); banco.diz["b-fora"] = "FORA";
    expect(await srv.processarReguaCobranca()).toMatchObject({ enviados: 0, falhas: 1 });
    expect(enviados).toHaveLength(0);
    expect(await lembretes("fora")).toEqual([`0 ERRO ${srv.MSG_ESPERA_BANCO}.`]);
    banco.diz["b-fora"] = "EM_ABERTO";
    expect(await srv.processarReguaCobranca({ agora: new Date(Date.now() + DIA_MS) })).toMatchObject({ enviados: 1, falhas: 0 });
    expect(await lembretes("fora")).toEqual(["0 ENVIADO"]);
  });

  it("a prévia diz por que o lembrete espera, enquanto o banco está com falha", async () => {
    await nova("previa");
    const motivo = async () => (await srv.previaDoDia("e1")).find((i) => i.contaId === "previa")?.motivo;
    expect(await motivo()).toBeNull();
    await prisma.integracaoInter.updateMany({ data: { ultimoErro: "fora do ar" } });
    expect(await motivo()).toBe(srv.MSG_ESPERA_BANCO);
    // Quem não tem para onde mandar continua com o motivo dele
    await prisma.cliente.update({ where: { id: "k1" }, data: { emailReceberLembretes: false } });
    expect(await motivo()).toBe("O cliente não recebe lembretes por e-mail");
    await prisma.cliente.update({ where: { id: "k1" }, data: { emailReceberLembretes: true } });
    await prisma.integracaoInter.updateMany({ data: { ultimoErro: null } });
  });

  it("à mão: a paga no banco não sai e a tela diz por quê; sem resposta do banco, sai", async () => {
    const { cobrarContaPorEmail } = await import("@/lib/financeiro/cobrar-por-email-server");
    const { MSG_JA_PAGA } = await import("@/lib/financeiro/conferir-antes-de-cobrar-server");
    await nova("mao1"); banco.diz["b-mao1"] = "PAGO";
    expect(await cobrarContaPorEmail("e1", "mao1", "u1")).toEqual({ ok: false, erro: MSG_JA_PAGA, status: 409 });
    expect(enviados).toHaveLength(0);
    await nova("mao2"); banco.diz["b-mao2"] = "FORA";
    expect(await cobrarContaPorEmail("e1", "mao2", "u1")).toMatchObject({ ok: true });
  });

  it("Enviar lembrete dos Inadimplentes: a paga fica fora do e-mail e do histórico", async () => {
    const { registrarLembreteCliente } = await import("@/lib/financeiro/inadimplentes-server");
    const { MSG_JA_PAGA } = await import("@/lib/financeiro/conferir-antes-de-cobrar-server");
    const vencida = { status: "ATRASADO", dataVencimento: hojeDiaCivil(new Date(), -10) };
    await nova("in1", vencida); banco.diz["b-in1"] = "PAGO";
    const p = { empresaId: "e1", clienteId: "k1", canal: "email" as const, usuarioId: "u1", enviar: true };
    expect(await registrarLembreteCliente({ ...p, contas: ["in1"] })).toEqual({ registradas: 0, erro: MSG_JA_PAGA });
    await nova("in2", vencida); banco.diz["b-in2"] = "PAGO";
    await nova("in3", vencida); banco.diz["b-in3"] = "EM_ABERTO";
    expect(await registrarLembreteCliente({ ...p, contas: ["in2", "in3"] })).toMatchObject({ registradas: 1 });
    expect(enviados).toHaveLength(1);
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: "in2", tipo: "COBRANCA_ENVIADA" } })).toBe(0);
  });
});
