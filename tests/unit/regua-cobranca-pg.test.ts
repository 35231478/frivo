/**
 * Cobrança C2, PostgreSQL real, rotina e rotas reais (só o Resend é de mentira): a régua de cobrança por e-mail.
 *  - D-3 e D0 saem com o "Lembrete de vencimento" (o D0 que só sai no dia seguinte, com o de atraso); D+3 e D+7 com o "Cobrança em atraso"; a etapa perdida sai dentro da
 *    janela; a parcela vencida há muito tempo não recebe nada;
 *  - para quando paga (recebida, perda, excluída) e respeita o saldo; cliente fora da régua e preferência "receber
 *    lembretes" desligada; sem e-mail de cobrança: registrado, sem histórico;
 *  - cada envio fica no histórico da parcela ("Frivo", COBRANCA_ENVIADA) e no lembrete com a chave única;
 *  - rodar de novo no mesmo dia não repete; a parcela que já recebeu outro e-mail hoje fica para amanhã;
 *  - o limite de lembretes por parcela; a falha do envio tenta de novo no dia seguinte;
 *  - multiempresa: régua desligada ou sem e-mail transacional não manda; nada de outra empresa nas rotas;
 *  - as rotas: ler (Contas a receber ou ver Configurações), salvar (Configurações › gerenciar), clientes fora, prévia,
 *    e a rotina só com o segredo do cron.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/regua-cobranca-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import { hojeDiaCivil } from "@/lib/fuso";
import { criptografar } from "@/lib/crypto";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_regua_cobr_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA_MS = 86_400_000;
/** O vencimento a tantos dias de atraso hoje (negativo = faltam) */
const venc = (atraso: number) => hojeDiaCivil(new Date(), -atraso);

const sessao = vi.hoisted(() => ({ atual: null as any }));
// O dia da semana e a hora do teste não mudam o que sai
vi.mock("@/lib/financeiro/dia-util-cobranca", async (real) => ({
  ...(await real<typeof import("@/lib/financeiro/dia-util-cobranca")>()), ehDiaUtilDaCobranca: () => true, diaUtilAnterior: (d: string) => d, diaUtilSeguinte: (d: string) => d,
  ultimoDiaSemJuros: (v: string) => v, passouDoPrazo: (v: string, hoje: string) => hoje > v, textoSemJuros: () => null,
}));
vi.mock("@/lib/mensagens/horario", async (real) => ({ ...(await real<typeof import("@/lib/mensagens/horario")>()), diaDaSemanaBR: () => 3, diaDeMensagem: () => true, horarioDeMensagem: () => true }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const resend = vi.hoisted(() => ({ enviados: [] as any[], falhar: false, cair: 0, chaves: [] as (string | undefined)[] }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async (m: any, op?: { idempotencyKey?: string }) => { resend.chaves.push(op?.idempotencyKey); if (resend.cair-- > 0) return { error: { name: "application_error", message: "sem conexão" } }; resend.enviados.push(m); return resend.falhar ? { error: { message: "Domínio não verificado" } } : { data: { id: "x" } }; } };
  },
}));
const logar = (o: { empresaId?: string; perfil?: "tudo" | "receber" | "nada" } = {}) => {
  const { empresaId = "e1", perfil = "tudo" } = o;
  const permissoes = perfil === "tudo" ? permissoesTotais() : permissoesVazias();
  if (perfil === "receber") { permissoes.financeiro.visualizar = true; permissoes.financeiro.contasReceber = true; }
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, headers: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json", ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(!URL_PG)("Cobrança C2: régua de cobrança por e-mail (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/regua-cobranca-server");
  const lembretes = async (conta: string) => (await prisma.cobrancaLembrete.findMany({ where: { contaReceberId: conta }, orderBy: { etapa: "asc" } }))
    .map((l: any) => `${l.etapa} ${l.status}`);
  const eventos = (conta: string) => prisma.contaReceberEvento.findMany({ where: { contaReceberId: conta, tipo: "COBRANCA_ENVIADA" }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.CRON_SECRET = "segredo-teste";
    // A chave do e-mail é guardada criptografada (lib/crypto): no CI não há NEXTAUTH_SECRET no ambiente
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/regua-cobranca-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Régua desligada", cnpj: "98765432000110", email: "o@x.com" },
      { id: "e3", nome: "Sem e-mail", cnpj: "11222333000144", email: "s@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [
      { empresaId: "e1", reguaCobrancaAtiva: true }, { empresaId: "e2", reguaCobrancaAtiva: false }, { empresaId: "e3", reguaCobrancaAtiva: true },
    ] });
    await prisma.emailConfig.createMany({ data: [
      { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "cobranca@ct.com.br", nomeRemetente: "Clima Total" },
      { empresaId: "e2", ativo: true, apiKey: criptografar("re_teste"), remetente: "cobranca@o.com.br", nomeRemetente: "Outra" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "k1", empresaId: "e1", nome: "Condomínio Alfa", cpfCnpj: "11111111000111", emailsFaturamento: ["financeiro@alfa.com"], emailsCopia: ["sindico@alfa.com"] },
      { id: "k2", empresaId: "e1", nome: "Fora da régua", cpfCnpj: "22222222000122", emailsFaturamento: ["f@fora.com"], reguaCobrancaAtiva: false },
      { id: "k3", empresaId: "e1", nome: "Sem lembretes", cpfCnpj: "33333333000133", emailsFaturamento: ["f@sem.com"], emailReceberLembretes: false },
      { id: "k4", empresaId: "e1", nome: "Sem e-mail", cpfCnpj: "44444444000144" },
      { id: "k9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "99999999000199", emailsFaturamento: ["f@outra.com"] },
      { id: "k8", empresaId: "e3", nome: "Cliente da sem e-mail", cpfCnpj: "88888888000188", emailsFaturamento: ["f@semmail.com"] },
    ] });
    const cr = (id: string, atraso: number, x: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", clienteId: "k1", numero: `R-${id}`, descricao: `Manutenção ${id}`, valor: 100,
      status: atraso > 0 ? "ATRASADO" : "A_RECEBER", dataVencimento: venc(atraso), ...x,
    });
    await prisma.contaReceber.createMany({ data: [
      cr("crA", -3), cr("crB", 0), cr("crC", 3), cr("crD", 7), cr("crE", 5), cr("crF", 39), cr("crP", 0, { valorRecebido: 40 }),
      cr("crR", 0, { status: "RECEBIDO", valorRecebido: 100 }), cr("crX", 0, { status: "CANCELADO", excluidaEm: new Date() }), cr("crL", 3, { status: "PERDA", perdaEm: new Date() }),
      cr("crO", 0), cr("crG", 1),
      // caçada K-3: o banco deu o boleto por pago e a baixa não entrou: não é cobrado (fica fora da prévia e da rotina)
      cr("crBP", 0, { boletoStatus: "PAGO" }),
      cr("crK2", 0, { clienteId: "k2" }), cr("crK3", 0, { clienteId: "k3" }), cr("crK4", 0, { clienteId: "k4" }),
      { ...cr("cr9", 0), empresaId: "e2", clienteId: "k9" }, { ...cr("cr8", 0), empresaId: "e3", clienteId: "k8" },
    ] });
    // A parcela crO já recebeu outro e-mail hoje (o boleto): o lembrete fica para amanhã
    await prisma.emailLog.create({ data: { empresaId: "e1", para: "financeiro@alfa.com", assunto: "Boleto", referenciaId: "crO", referenciaTipo: "ContaReceber", status: "ENVIADO" } });
  }, 240_000);

  beforeEach(() => { resend.enviados.length = 0; resend.chaves.length = 0; resend.falhar = false; resend.cair = 0; logar(); });

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a prévia do dia: as parcelas com etapa hoje, a etapa e para quem vai (ou por que não vai)", async () => {
    const itens = await srv.previaDoDia("e1");
    const por = Object.fromEntries(itens.map((i) => [i.contaId, i]));
    expect(Object.keys(por).sort()).toEqual(["crA", "crB", "crC", "crD", "crE", "crG", "crK3", "crK4", "crO", "crP"]);
    expect(por.crA).toMatchObject({ etapa: -3, para: ["financeiro@alfa.com"], motivo: null, saldo: 100 });
    expect(por.crE.etapa).toBe(3); // a etapa D+3 perdida (há 2 dias) ainda sai
    expect(por.crG.etapa).toBe(0); // venceu ontem: o D0 ainda sai (a rotina não rodou ontem)
    expect(por.crP.saldo).toBe(60);
    expect(por.crK3.motivo).toBe("O cliente não recebe lembretes por e-mail");
    expect(por.crK4.motivo).toBe("Sem e-mail de cobrança no cliente");
  });

  it("a rotina: manda os lembretes de hoje, com o modelo certo, e registra tudo", async () => {
    const r = await srv.processarReguaCobranca();
    expect(r).toEqual({ empresas: 1, enviados: 7, semDestinatario: 2, falhas: 0, outroEmailHoje: 1, pagasNoBanco: 0, whatsapp: { empresas: 0, enviados: 0, semDestinatario: 0, falhas: 0 } });
    const assuntos = Object.fromEntries(resend.enviados.map((m) => [m.subject.includes("atraso") ? "atraso" : "lembrete", true]));
    expect(assuntos).toEqual({ atraso: true, lembrete: true });
    expect(resend.enviados.every((m) => [m.to].flat().includes("financeiro@alfa.com"))).toBe(true);
    expect([resend.enviados[0].cc].flat()).toContain("sindico@alfa.com");
    const porAssunto = (frag: string) => resend.enviados.filter((m) => m.subject.includes(frag)).length;
    expect(porAssunto("atraso")).toBe(4); // crC, crD, crE e crG (FX-28: venceu ontem; o D0 atrasado não diz mais "vence hoje")
    expect(await lembretes("crA")).toEqual(["-3 ENVIADO"]);
    expect(await lembretes("crD")).toEqual(["7 ENVIADO"]);
    expect(await lembretes("crK3")).toEqual(["0 SEM_DESTINATARIO"]);
    expect(await lembretes("crK4")).toEqual(["0 SEM_DESTINATARIO"]);
    for (const id of ["crF", "crR", "crX", "crL", "crO", "crK2", "cr9", "cr8"]) expect(await lembretes(id), id).toEqual([]);
    const ev = await eventos("crC");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ usuarioId: null, empresaId: "e1" });
    expect(ev[0].detalhe).toBe("Lembrete automático D+3 (3 dias depois do vencimento) por e-mail para financeiro@alfa.com, sindico@alfa.com");
    expect(await eventos("crK3")).toHaveLength(0);
    // O log do e-mail, como os outros e-mails da parcela
    expect(await prisma.emailLog.count({ where: { referenciaId: "crA", status: "ENVIADO" } })).toBe(1);
  });

  it("o lembrete diz como pagar: com boleto, o botão; sem boleto, a chave Pix da empresa; nunca os dois", async () => {
    await prisma.empresa.update({ where: { id: "e1" }, data: { pixChave: "financeiro@climatotal.com.br" } });
    await prisma.contaReceber.createMany({ data: [
      { id: "crPix", empresaId: "e1", clienteId: "k1", numero: "R-Pix", descricao: "Por Pix", valor: 80, status: "ATRASADO", dataVencimento: venc(3), formaPagamento: "PIX" },
      { id: "crBol", empresaId: "e1", clienteId: "k1", numero: "R-Bol", descricao: "Por boleto", valor: 90, status: "ATRASADO", dataVencimento: venc(3), formaPagamento: "BOLETO", boletoStatus: "EMITIDO", boletoUrl: "https://banco.exemplo/b1" },
    ] });
    await srv.processarReguaCobranca();
    const de = (d: string) => resend.enviados.find((m) => m.subject.includes(d))!.html as string;
    expect(de("Por Pix")).toContain("financeiro@climatotal.com.br");
    expect(de("Por Pix")).not.toContain("botão abaixo");
    expect(de("Por boleto")).toContain("https://banco.exemplo/b1");
    expect(de("Por boleto")).not.toContain("Chave PIX");
    await prisma.contaReceber.deleteMany({ where: { id: { in: ["crPix", "crBol"] } } });
    await prisma.empresa.update({ where: { id: "e1" }, data: { pixChave: null } });
  });

  it("rodar de novo no mesmo dia não repete nenhum lembrete", async () => {
    const r = await srv.processarReguaCobranca();
    expect(r.enviados).toBe(0);
    expect(resend.enviados).toHaveLength(0);
    expect(await eventos("crA")).toHaveLength(1);
  });

  it("caçada FI-10: depois da rotina, a prévia do dia mostra o que já saiu como 'Já enviado' (antes ficava vazia)", async () => {
    const por = Object.fromEntries((await srv.previaDoDia("e1")).map((i) => [i.contaId, i]));
    expect(por.crA).toMatchObject({ etapa: -3, motivo: srv.MSG_JA_ENVIADO });
    expect(por.crD).toMatchObject({ etapa: 7, motivo: srv.MSG_JA_ENVIADO });
    // o que não saiu continua com o motivo dele
    expect(por.crK3.motivo).toBe("O cliente não recebe lembretes por e-mail");
  });

  it("amanhã: a parcela que tinha outro e-mail recebe o D0 (na janela); as outras esperam a próxima etapa", async () => {
    const amanha = new Date(Date.now() + DIA_MS);
    const r = await srv.processarReguaCobranca({ agora: amanha });
    expect(resend.enviados.map((m) => [m.to].flat()[0])).toEqual(["financeiro@alfa.com"]);
    expect(r.enviados).toBe(1);
    expect(await lembretes("crO")).toEqual(["0 ENVIADO"]);
    expect(await lembretes("crA")).toEqual(["-3 ENVIADO"]);
  });

  it("paga, para: a parcela recebida não recebe o próximo lembrete", async () => {
    await prisma.contaReceber.update({ where: { id: "crB" }, data: { status: "RECEBIDO", valorRecebido: 100 } });
    const em3 = new Date(Date.now() + 3 * DIA_MS); // crB chegaria a D+3
    await srv.processarReguaCobranca({ agora: em3 });
    expect(await lembretes("crB")).toEqual(["0 ENVIADO"]);
  });

  it("o limite por parcela: com 1, o D+7 de quem já recebeu o D+3 não sai; com 4, sai", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaCobrancaMaxEnvios: 1 } });
    const em4 = new Date(Date.now() + 4 * DIA_MS); // crC chega a D+7
    expect((await srv.processarReguaCobranca({ agora: em4 })).enviados).toBe(0);
    expect(await lembretes("crC")).toEqual(["3 ENVIADO"]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaCobrancaMaxEnvios: 4 } });
    await srv.processarReguaCobranca({ agora: em4 });
    expect(await lembretes("crC")).toEqual(["3 ENVIADO", "7 ENVIADO"]);
  });

  it("a falha do envio fica como erro e tenta de novo no dia seguinte", async () => {
    await prisma.contaReceber.create({ data: { id: "crN", empresaId: "e1", clienteId: "k1", numero: "R-N", descricao: "Nova", valor: 50, status: "A_RECEBER", dataVencimento: venc(-3) } });
    resend.falhar = true;
    const r = await srv.processarReguaCobranca();
    expect(r.falhas).toBe(1);
    expect(await lembretes("crN")).toEqual(["-3 ERRO"]);
    expect(await eventos("crN")).toHaveLength(0);
    resend.falhar = false;
    await srv.processarReguaCobranca({ agora: new Date(Date.now() + DIA_MS) });
    expect(await lembretes("crN")).toEqual(["-3 ENVIADO"]);
    expect(await eventos("crN")).toHaveLength(1);
  });

  it("caçada K-10: o lembrete preso em ENVIANDO (a rotina caiu no meio) sai de novo depois de 1 h; o recente não", async () => {
    await prisma.contaReceber.create({ data: { id: "crZ", empresaId: "e1", clienteId: "k1", numero: "R-Z", descricao: "Presa", valor: 70, status: "A_RECEBER", dataVencimento: venc(-3) } });
    const { chaveLembrete } = await import("@/lib/financeiro/regua-cobranca");
    const chave = chaveLembrete("crZ", "EMAIL", -3, (await prisma.contaReceber.findUnique({ where: { id: "crZ" } })).dataVencimento.toISOString().slice(0, 10));
    await prisma.cobrancaLembrete.create({ data: { empresaId: "e1", contaReceberId: "crZ", canal: "EMAIL", etapa: -3, chave, status: "ENVIANDO" } });
    await srv.processarReguaCobranca();
    expect(await lembretes("crZ")).toEqual(["-3 ENVIANDO"]); // outra rotina pode estar mandando agora
    await prisma.$executeRawUnsafe(`UPDATE cobranca_lembretes SET atualizado_em = now() - interval '2 hours' WHERE conta_receber_id = 'crZ'`);
    await srv.processarReguaCobranca();
    expect(await lembretes("crZ")).toEqual(["-3 ENVIADO"]);
    expect(await eventos("crZ")).toHaveLength(1);
  });

  it("cada canal liga sozinho: com o e-mail da régua desligado (e o WhatsApp ligado), nenhum e-mail sai e a prévia diz por quê", async () => {
    await prisma.contaReceber.create({ data: { id: "crS", empresaId: "e1", clienteId: "k1", numero: "R-S", descricao: "Só WhatsApp", valor: 60, status: "A_RECEBER", dataVencimento: venc(-3) } });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaCobrancaAtiva: false, reguaWhatsappAtivo: true } });
    expect((await srv.previaDoDia("e1")).find((i) => i.contaId === "crS")?.motivo).toBe("O e-mail da régua está desligado");
    const r = await srv.processarReguaCobranca();
    expect(r.empresas).toBe(0);
    expect(resend.enviados).toHaveLength(0);
    expect(await lembretes("crS")).toEqual([]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaCobrancaAtiva: true, reguaWhatsappAtivo: false } });
    await srv.processarReguaCobranca();
    expect(await lembretes("crS")).toEqual(["-3 ENVIADO"]);
  });

  describe("pagamento em conciliação: a entrada de mesmo valor no extrato segura a cobrança", () => {
    const parcela = (id: string, valor: number, atraso = 3) =>
      prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "k1", numero: `R-${id}`, descricao: `Serviço ${id}`, valor, status: atraso > 0 ? "ATRASADO" : "A_RECEBER", dataVencimento: venc(atraso) } });
    let extrato: (id: string, valor: number, haDias: number, x?: Record<string, unknown>) => Promise<unknown>;
    beforeAll(async () => {
      await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Conta corrente" } });
      await prisma.contaBancaria.create({ data: { id: "cb2", empresaId: "e2", nome: "Conta corrente" } });
      for (const [id, empresaId, contaBancariaId] of [["imp1", "e1", "cb1"], ["imp2", "e2", "cb2"]]) {
        await prisma.extratoImportacao.create({ data: { id, empresaId, contaBancariaId, arquivoNome: "extrato.ofx", formato: "OFX", periodoInicio: venc(30), periodoFim: venc(0) } });
      }
      extrato = (id, valor, haDias, x = {}) => prisma.extratoItem.create({ data: { id, empresaId: "e1", contaBancariaId: "cb1", importacaoId: "imp1", data: venc(haDias), valor, descricao: "PIX RECEBIDO", idBanco: id, ...x } });
    });

    it("não cobra, a prévia diz por quê, e volta a cobrar quando a entrada é arquivada", async () => {
      await parcela("crDep", 731.25);
      await extrato("exDep", 731.25, 1);
      const dia = venc(1).toISOString().slice(0, 10);
      expect((await srv.previaDoDia("e1")).find((i) => i.contaId === "crDep")?.motivo).toBe(`Entrada de mesmo valor em ${dia.slice(8)}/${dia.slice(5, 7)} aguarda conciliação`);
      await srv.processarReguaCobranca();
      expect(await lembretes("crDep")).toEqual([]);
      await prisma.extratoItem.update({ where: { id: "exDep" }, data: { situacao: "ARQUIVADO" } });
      await srv.processarReguaCobranca();
      expect(await lembretes("crDep")).toEqual(["3 ENVIADO"]);
    });

    it("não segura: outro valor, saída, entrada antiga ou extrato de outra empresa", async () => {
      await parcela("crLivre", 842.1);
      await extrato("exValor", 842.11, 1);
      await extrato("exSaida", -842.1, 1);
      await extrato("exAntiga", 842.1, 16);
      await extrato("exOutra", 842.1, 1, { empresaId: "e2", contaBancariaId: "cb2", importacaoId: "imp2" });
      await srv.processarReguaCobranca();
      expect(await lembretes("crLivre")).toEqual(["3 ENVIADO"]);
    });
  });

  it("antes do vencimento, o e-mail que a parcela já recebeu vale como o lembrete: no dia seguinte não sai outro", async () => {
    await prisma.contaReceber.create({ data: { id: "crAnt", empresaId: "e1", clienteId: "k1", numero: "R-Ant", descricao: "Mensalidade", valor: 512, status: "A_RECEBER", dataVencimento: venc(-3) } });
    await prisma.emailLog.create({ data: { empresaId: "e1", para: "financeiro@alfa.com", assunto: "Fatura", referenciaId: "crAnt", referenciaTipo: "ContaReceber", status: "ENVIADO" } });
    await srv.processarReguaCobranca();
    await srv.processarReguaCobranca({ agora: new Date(Date.now() + DIA_MS) });
    expect(await lembretes("crAnt")).toEqual([]);
    await srv.processarReguaCobranca({ agora: new Date(Date.now() + 3 * DIA_MS) }); // no dia do vencimento, sai
    expect(await lembretes("crAnt")).toEqual(["0 ENVIADO"]);
  });

  it("um lembrete só, com várias contas: o e-mail fica registrado em todas, e a régua não manda outro no mesmo dia; o que não saiu fica numa só", async () => {
    const ids = ["crV1", "crV2", "crV3"];
    await prisma.contaReceber.createMany({ data: ids.map((id, i) => ({ id, empresaId: "e1", clienteId: "k1", numero: `R-${id}`, descricao: id, valor: 90, status: "ATRASADO", dataVencimento: venc(3 + i) })) });
    const { registrarLembreteCliente } = await import("@/lib/financeiro/inadimplentes-server");
    const mandar = () => registrarLembreteCliente({ empresaId: "e1", clienteId: "k1", contas: ids, canal: "email", usuarioId: "u1", enviar: true });
    const registros = async (status: string) => (await prisma.emailLog.findMany({ where: { referenciaId: { in: ids }, status }, orderBy: { referenciaId: "asc" } })).map((l: any) => [l.referenciaId, l.para, l.referenciaTipo]);
    resend.falhar = true;
    expect((await mandar()).registradas).toBe(0);
    expect(await registros("ERRO")).toHaveLength(1);
    resend.falhar = false; resend.enviados.length = 0;
    expect((await mandar()).registradas).toBe(3);
    expect(resend.enviados).toHaveLength(1);
    expect(await registros("ENVIADO")).toEqual(ids.map((id) => [id, "financeiro@alfa.com, sindico@alfa.com", "ContaReceber"]));
    await srv.processarReguaCobranca();
    for (const id of ids) expect(await lembretes(id), id).toEqual([]);
  });

  describe("a mesma parcela não chega duas vezes", () => {
    const nova = (id: string) => prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "k1", numero: `R-${id}`, descricao: id, valor: 70, status: "A_RECEBER", dataVencimento: venc(-3) } });

    it("a rotina caiu depois de entregar ao provedor: não sai de novo; o histórico diz que falta a confirmação", async () => {
      await nova("crDup");
      const { chaveLembrete } = await import("@/lib/financeiro/regua-cobranca");
      const chave = chaveLembrete("crDup", "EMAIL", -3, venc(-3).toISOString().slice(0, 10));
      await prisma.cobrancaLembrete.create({ data: { empresaId: "e1", contaReceberId: "crDup", canal: "EMAIL", etapa: -3, chave, status: "ENVIANDO", para: "financeiro@alfa.com" } });
      await prisma.$executeRawUnsafe(`UPDATE cobranca_lembretes SET atualizado_em = now() - interval '2 hours' WHERE conta_receber_id = 'crDup'`);
      await srv.processarReguaCobranca();
      await srv.processarReguaCobranca({ agora: new Date(Date.now() + DIA_MS) });
      expect(resend.chaves).not.toContain(chave);
      expect(await lembretes("crDup")).toEqual(["-3 ENVIADO"]);
      expect((await eventos("crDup")).map((e: any) => e.detalhe)).toEqual([expect.stringMatching(/financeiro@alfa\.com\. Entrega não confirmada$/)]);
    });

    it("a conexão caiu no envio: tenta na hora com a mesma chave, que o provedor não repete", async () => {
      await nova("crQueda");
      resend.cair = 1;
      await srv.processarReguaCobranca();
      expect(resend.chaves).toHaveLength(2);
      expect(new Set(resend.chaves).size).toBe(1);
      expect(resend.chaves[0]).toMatch(/^cr:crQueda:EMAIL:-3:/);
      expect(await lembretes("crQueda")).toEqual(["-3 ENVIADO"]);
    });

    it("duas rotinas ao mesmo tempo: um e-mail; três parcelas do mesmo cliente: uma mensagem por parcela", async () => {
      for (const id of ["crT1", "crT2", "crT3"]) await nova(id);
      await Promise.all([srv.processarReguaCobranca(), srv.processarReguaCobranca()]);
      expect(resend.chaves.map((c) => c!.split(":")[1]).sort()).toEqual(["crT1", "crT2", "crT3"]);
    });
  });

  it("caçada K-6: mudou o vencimento, a régua recomeça na data nova (o D-3 da data antiga não trava o da nova)", async () => {
    await prisma.contaReceber.create({ data: { id: "crV", empresaId: "e1", clienteId: "k1", numero: "R-V", descricao: "Prorrogada", valor: 80, status: "A_RECEBER", dataVencimento: venc(-3) } });
    await srv.processarReguaCobranca();
    expect(await lembretes("crV")).toEqual(["-3 ENVIADO"]);
    // o cliente pediu mais 10 dias: o D-3 da data nova sai
    await prisma.contaReceber.update({ where: { id: "crV" }, data: { dataVencimento: venc(-13) } });
    await srv.processarReguaCobranca({ agora: new Date(Date.now() + 10 * DIA_MS) });
    expect(await lembretes("crV")).toEqual(["-3 ENVIADO", "-3 ENVIADO"]);
    expect(await eventos("crV")).toHaveLength(2);
    // e rodar de novo no mesmo dia não repete
    await srv.processarReguaCobranca({ agora: new Date(Date.now() + 10 * DIA_MS) });
    expect(await lembretes("crV")).toHaveLength(2);
  });

  it("rotas: ler com Contas a receber; salvar só com Configurações › gerenciar; o que não vale é recusado", async () => {
    logar({ perfil: "receber" });
    const lido = await chamar("configuracoes/regua-cobranca", "GET");
    expect(lido.status).toBe(200);
    expect(lido.json).toMatchObject({ ativa: true, dias: [-3, 0, 3, 7], maxEnvios: 4, emailAtivo: true, clientesFora: [{ id: "k2" }] });
    expect((await chamar("configuracoes/regua-cobranca", "PUT", { ativa: false, dias: [0], maxEnvios: 1 })).status).toBe(403);
    logar({ perfil: "nada" });
    expect((await chamar("configuracoes/regua-cobranca", "GET")).status).toBe(403);
    logar();
    expect((await chamar("configuracoes/regua-cobranca", "PUT", { ativa: true, dias: [0, 0], maxEnvios: 2 })).status).toBe(400);
    expect((await chamar("configuracoes/regua-cobranca", "PUT", { ativa: true, dias: [-31], maxEnvios: 2 })).status).toBe(400);
    expect((await chamar("configuracoes/regua-cobranca", "PUT", { ativa: true, dias: [1], maxEnvios: 0 })).status).toBe(400);
    const salvo = await chamar("configuracoes/regua-cobranca", "PUT", { ativa: true, dias: [5, -1, 0], maxEnvios: 3 });
    expect(salvo).toEqual({ status: 200, json: { ativa: true, dias: [-1, 0, 5], maxEnvios: 3, whatsapp: { ativo: false, modeloAntesId: null, modeloAtrasoId: null } } });
    // A outra empresa não muda
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e2" }, select: { reguaCobrancaDias: true } })).toEqual({ reguaCobrancaDias: [-3, 0, 3, 7] });
  });

  it("a tela geral de Configurações (que manda a configuração INTEIRA de volta) continua salvando e não mexe na régua", async () => {
    logar();
    const geral = await chamar("configuracoes", "GET");
    expect(geral.status).toBe(200);
    expect(geral.json).toMatchObject({ reguaCobrancaAtiva: true, reguaCobrancaDias: [-1, 0, 5], reguaCobrancaMaxEnvios: 3 });
    const volta = await chamar("configuracoes", "PUT", { ...geral.json, reguaCobrancaAtiva: false, reguaCobrancaDias: [9], reguaCobrancaMaxEnvios: 1 });
    expect(volta.status).toBe(200);
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { reguaCobrancaAtiva: true, reguaCobrancaDias: true, reguaCobrancaMaxEnvios: true } }))
      .toEqual({ reguaCobrancaAtiva: true, reguaCobrancaDias: [-1, 0, 5], reguaCobrancaMaxEnvios: 3 });
  });

  it("clientes fora da régua: tirar e pôr de volta; cliente de outra empresa não muda", async () => {
    expect((await chamar("configuracoes/regua-cobranca/clientes", "POST", { clienteId: "k1", ativa: false })).json.clientesFora.map((c: any) => c.id)).toEqual(["k1", "k2"]);
    expect((await chamar("configuracoes/regua-cobranca/clientes", "POST", { clienteId: "k1", ativa: true })).json.clientesFora.map((c: any) => c.id)).toEqual(["k2"]);
    expect((await chamar("configuracoes/regua-cobranca/clientes", "POST", { clienteId: "k9", ativa: false })).status).toBe(404);
    expect((await prisma.cliente.findUnique({ where: { id: "k9" } })).reguaCobrancaAtiva).toBe(true);
    logar({ perfil: "receber" });
    expect((await chamar("configuracoes/regua-cobranca/clientes", "POST", { clienteId: "k1", ativa: false })).status).toBe(403);
  });

  it("a prévia pela rota é da empresa da sessão", async () => {
    logar({ empresaId: "e2" });
    const r = await chamar("configuracoes/regua-cobranca/previa", "GET");
    expect(r.status).toBe(200);
    expect(r.json.itens.map((i: any) => i.contaId)).toEqual(["cr9"]); // a prévia mostra mesmo com a régua desligada
  });

  it("caçada FI-9: com o módulo Financeiro desligado, a prévia não lista clientes nem valores", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    logar({ empresaId: "e2" });
    await prisma.empresaModulo.create({ data: { empresaId: "e2", modulo: "financeiro", ativo: false } });
    esquecerModulos("e2");
    try {
      const r = await chamar("configuracoes/regua-cobranca/previa", "GET");
      expect(r.status).toBe(200);
      expect(r.json.itens).toEqual([]);
    } finally {
      await prisma.empresaModulo.deleteMany({ where: { empresaId: "e2", modulo: "financeiro" } });
      esquecerModulos("e2");
    }
  });

  it("a rotina só roda com o segredo do cron", async () => {
    expect((await chamar("cron/regua-cobranca", "GET")).status).toBe(401);
    expect((await chamar("cron/regua-cobranca", "GET", undefined, { authorization: "Bearer errado" })).status).toBe(401);
    const r = await chamar("cron/regua-cobranca", "GET", undefined, { authorization: "Bearer segredo-teste" });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, empresas: 1 });
  });

  it("lembrete programado na renegociação: sai com a régua desligada, uma vez só, no dia combinado; nunca depois de vencer, nem para cliente fora", async () => {
    const cr = (id: string, atraso: number, x: Record<string, unknown> = {}) => ({
      id, empresaId: "e2", clienteId: "k9", numero: `P-${id}`, descricao: `Renegociação ${id}`, valor: 100, status: "A_RECEBER", dataVencimento: venc(atraso), lembreteDiasAntes: 5, ...x,
    });
    await prisma.cliente.create({ data: { id: "k9f", empresaId: "e2", nome: "Fora", cpfCnpj: "77777777000177", emailsFaturamento: ["f@x.com"], reguaCobrancaAtiva: false } });
    await prisma.contaReceber.createMany({ data: [
      cr("pr1", -5), cr("pr2", -6), cr("pr3", 1), cr("pr4", -5, { clienteId: "k9f" }), cr("pr5", -5, { status: "RECEBIDO", valorRecebido: 100 }), cr("pr6", 0, { lembreteDiasAntes: 0 }),
      cr("pr7", -5, { lembreteDiasAntes: null }),
    ] });
    expect((await srv.processarReguaCobranca({ empresaId: "e2" })).enviados).toBe(2);
    expect(await lembretes("pr1")).toEqual(["-5 ENVIADO"]);
    expect(await lembretes("pr6")).toEqual(["0 ENVIADO"]);
    for (const id of ["pr2", "pr3", "pr4", "pr5", "pr7", "cr9"]) expect(await lembretes(id), id).toEqual([]);
    expect(await eventos("pr1")).toHaveLength(1);
    expect((await srv.processarReguaCobranca({ empresaId: "e2" })).enviados).toBe(0); // rodou de novo: não repete
    expect((await srv.processarReguaCobranca({ empresaId: "e2", agora: new Date(Date.now() + DIA_MS) })).enviados).toBe(1); // amanhã, a pr2
    expect(await lembretes("pr2")).toEqual(["-5 ENVIADO"]);
  });
});
