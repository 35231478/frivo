/**
 * E-MAIL E COMUNICAÇÃO (PostgreSQL real, Resend FALSO: nada sai da máquina). Cada opção nos dois sentidos:
 *  - Confirmação de pagamento: sai em toda baixa, só quando a conta quita e uma vez só; desligada na empresa ou no
 *    cliente, não sai; recebimento de mais de 5 dias e conta importada nunca avisam; o mesmo cliente, um e-mail só;
 *  - o contato marcado na aba Comunicação recebe o orçamento por WhatsApp, o PMOC, a fatura e a carta; sem marcado, vai
 *    ao principal; quem só acessa um local nunca recebe o que não é dele;
 *  - os modelos de senha, convite e código não ficam inativos, e a recuperação que não saiu aparece no Histórico, com a
 *    mesma resposta na tela pública;
 *  - as chaves sem uso de E-mails automáticos não gravam mais.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa_r1 npx vitest run tests/unit/config-comunicacao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { hojeDiaCivil } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_config_comunicacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const h = vi.hoisted(() => ({ sessao: null as any, emails: [] as any[], depois: [] as (() => Promise<unknown>)[], falhar: false, situacao: "PAGO", recebido: null as number | null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { h.emails.push(m); return h.falhar ? { error: { message: "Domínio não verificado" } } : { data: { id: "x" } }; } }; } }));
// O que o sistema manda para depois da resposta roda quando o teste pede (`assentar`): prova que a gravação veio antes
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: (fn: () => Promise<unknown>) => { h.depois.push(fn); } }));
// O banco do boleto é falso: só a resposta da consulta
vi.mock("@/lib/bancos", async (o) => ({
  ...(await o<object>()),
  adaptadorDoBoleto: () => ({
    consultar: async () => ({}), contaDeRecebimento: async () => "cb1",
    ler: () => ({ situacaoBanco: h.situacao, conferencia: h.situacao, codigos: {}, valorRecebido: h.recebido, dataPagamento: (d: Date) => d }),
  }),
}));

async function assentar() { while (h.depois.length) await h.depois.shift()!(); }
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
/** O dia civil de n dias atrás */
const ha = (n: number) => hojeDiaCivil(new Date(), -n);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const confirmacoes = () => h.emails.filter((m) => String(m.subject).startsWith("Pagamento confirmado"));
const textoDe = (m: any) => String(m.html).replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ");
const para = (m: any) => [m.to].flat();

describe.skipIf(!URL_PG)("E-mail e comunicação (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const conta = (extra: Record<string, unknown> = {}) => {
    const id = `cr${++n}`;
    return prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `R-${n}`, descricao: `Serviço ${n}`, valor: 100, status: "A_RECEBER", dataVencimento: dia("2026-12-05"), contaBancariaId: "cb1", ...extra } });
  };
  const linha = (valor: number, data = ha(1)) => prisma.extratoItem.create({ data: { empresaId: "e1", contaBancariaId: "cb1", importacaoId: "imp1", idBanco: `L${++n}`, data, valor, descricao: `PIX ${n}` } });
  const contato = (id: string, clienteId: string, extra: Record<string, unknown> = {}) =>
    prisma.contatoCliente.create({ data: { id, empresaId: "e1", clienteId, nome: id, email: `${id}@x.test`, whatsapp: `119${String(++n).padStart(8, "0")}`, ...extra } });
  const marcar = (contatoId: string, clienteId: string, tipo: string, canal = "AMBOS") => prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId, contatoId, tipo, canal } });
  const zap = async (id: string) => (await prisma.contatoCliente.findUnique({ where: { id } })).whatsapp as string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-com-mais-de-32-caracteres";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e@x.test" } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_ficticia"), remetente: "aviso@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-01") } });
    await prisma.extratoImportacao.create({ data: { id: "imp1", empresaId: "e1", contaBancariaId: "cb1", arquivoNome: "x.ofx" } });
    const cli = (id: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", nome: `Cliente ${id}`, cpfCnpj: id, email: `${id}@x.test`, celular: "1133330000", ...extra });
    await prisma.cliente.createMany({ data: [cli("c1"), cli("cMarca"), cli("cPrincipal"), cli("cLocal")] });
    await prisma.unidade.createMany({ data: ["cMarca", "cPrincipal", "cLocal"].flatMap((c) => ["N", "S"].map((l) => ({ id: `${c}${l}`, empresaId: "e1", clienteId: c, nome: `Local ${l}` }))) });
  }, 240_000);

  beforeEach(async () => {
    h.sessao = { user: { id: "u1", name: "Ana", email: "ana@x.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
    h.emails.length = 0; h.depois.length = 0; h.falhar = false; h.situacao = "PAGO"; h.recebido = null;
    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: true, notifConfirmacaoPagamento: true } });
    await prisma.cliente.update({ where: { id: "c1" }, data: { emailReceberConfirmacoes: true, emailsCopia: [] } });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("Confirmação de pagamento", () => {
    const boleto = () => conta({ boletoId: `b${n}`, boletoStatus: "EMITIDO" });
    const conferir = async (id: string) => (await import("@/lib/financeiro/boleto-conferir-server")).conferirBoletoDaConta("e1", id);

    it("boleto pago pelo banco: sai uma vez, depois de gravar; a segunda conferência não repete", async () => {
      const c = await boleto();
      await conferir(c.id);
      expect(confirmacoes()).toHaveLength(0);
      expect((await prisma.contaReceber.findUnique({ where: { id: c.id } })).status).toBe("RECEBIDO");
      await assentar();
      expect(confirmacoes().map(para)).toEqual([["c1@x.test"]]);
      await conferir(c.id); await assentar();
      expect(confirmacoes()).toHaveLength(1);
    });

    it("boleto da conta já recebida à mão, desligada na empresa ou no cliente: não sai", async () => {
      const paga = await conta({ boletoId: "bPago", boletoStatus: "EMITIDO", status: "RECEBIDO", valorRecebido: 100 });
      await conferir(paga.id); await assentar();
      await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { notifConfirmacaoPagamento: false } });
      await conferir((await boleto()).id); await assentar();
      await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { notifConfirmacaoPagamento: true } });
      await prisma.cliente.update({ where: { id: "c1" }, data: { emailReceberConfirmacoes: false } });
      await conferir((await boleto()).id); await assentar();
      expect(confirmacoes()).toHaveLength(0);
    });

    it("conciliação: quitou, sai; parcial, recusada ou já baixada, não", async () => {
      const { conciliar } = await import("@/lib/financeiro/conciliacao-server");
      const quem = { empresaId: "e1", usuarioId: "u1" };
      const c = await conta(), l = await linha(100);
      expect(await conciliar({ ...quem, itemId: l.id, chave: `cr:${c.id}` })).toMatchObject({ ok: true });
      await assentar();
      expect(confirmacoes()).toHaveLength(1);
      // a mesma linha de novo: recusada
      expect(await conciliar({ ...quem, itemId: l.id, chave: `cr:${c.id}` })).toMatchObject({ ok: false });
      // só uma parte: a conta continua em aberto
      const parte = await conta(), chave = `cr:${parte.id}`;
      expect(await conciliar({ ...quem, itemId: (await linha(40)).id, chaves: [chave], revisoes: [{ chave, juros: null, multa: null, desconto: null, tarifa: null, parcial: 40 }] })).toMatchObject({ ok: true });
      expect((await prisma.contaReceber.findUnique({ where: { id: parte.id } })).status).not.toBe("RECEBIDO");
      // duas contas que não somam o valor do banco: nada fica gravado e nada sai
      const a = await conta(), b = await conta();
      expect(await conciliar({ ...quem, itemId: (await linha(150)).id, chaves: [`cr:${a.id}`, `cr:${b.id}`] })).toMatchObject({ ok: false });
      await assentar();
      expect(confirmacoes()).toHaveLength(1);
    });

    it("conciliação em lote: as três contas do cliente num e-mail só, no fim, com o total", async () => {
      const { conciliarLote } = await import("@/lib/financeiro/conciliacao-server");
      const pares = [];
      for (let i = 0; i < 3; i++) pares.push({ itemId: (await linha(100)).id, chave: `cr:${(await conta()).id}` });
      expect((await conciliarLote({ empresaId: "e1", usuarioId: "u1", pares })).feitos).toHaveLength(3);
      expect(confirmacoes()).toHaveLength(0);
      await assentar();
      expect(confirmacoes()).toHaveLength(1);
      expect(confirmacoes()[0].subject).toContain("3 cobranças");
      expect(textoDe(confirmacoes()[0])).toMatch(/R\$ 300,00/);
      expect(textoDe(confirmacoes()[0]).match(/R\$ 100,00/g)).toHaveLength(3);
    });

    it("baixa estornada e refeita: a mesma conta não confirma de novo; a nova do mesmo dia, sim; o envio fica no histórico", async () => {
      const receber = (id: string) => chamar("contas-receber/[id]/recebimentos", "POST", { id }, { data: iso(ha(0)), contaBancariaId: "cb1", formaPagamento: "PIX" });
      const estornar = async (id: string) => {
        const recebimentoId = (await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: id, estornadoEm: null } })).id;
        expect(await chamar("contas-receber/[id]/recebimentos/estornar", "POST", { id }, { recebimentoId, motivo: "Valor errado" })).toMatchObject({ status: 200 });
      };
      const enviadas = (id: string) => prisma.contaReceberEvento.count({ where: { contaReceberId: id, tipo: "CONFIRMACAO_ENVIADA" } });
      const [a, b] = [await conta(), await conta()];
      // o e-mail que falhou não conta como enviado
      h.falhar = true;
      await receber(a.id); await assentar();
      expect(await enviadas(a.id)).toBe(0);
      h.falhar = false; h.emails.length = 0;
      await estornar(a.id); await receber(a.id); await assentar();
      expect([confirmacoes().length, await enviadas(a.id)]).toEqual([1, 1]);
      await estornar(a.id); await receber(a.id); await assentar();
      expect([confirmacoes().length, await enviadas(a.id)]).toEqual([1, 1]);
      // no lote, só a que ainda não foi confirmada entra no e-mail
      await estornar(a.id);
      await chamar("contas-receber/lote", "POST", {}, { acao: "baixar", ids: [a.id, b.id], data: iso(ha(0)), contaBancariaId: "cb1" }); await assentar();
      expect(confirmacoes()).toHaveLength(2);
      expect(confirmacoes()[1].subject).not.toContain("2 cobranças");
      expect(await enviadas(b.id)).toBe(1);
    });

    describe("recebimento antigo, conta importada e o mesmo cliente", () => {
      const status = async (id: string) => (await prisma.contaReceber.findUnique({ where: { id } })).status;
      /** Cada caminho que quita a conta `id` com a data `d` */
      const CAMINHOS: Record<string, (id: string, d: Date) => Promise<unknown>> = {
        "Informar recebimento": (id, d) => chamar("contas-receber/[id]/recebimentos", "POST", { id }, { data: iso(d), contaBancariaId: "cb1", formaPagamento: "PIX" }),
        "lote de Contas a receber": (id, d) => chamar("contas-receber/lote", "POST", {}, { acao: "baixar", ids: [id], data: iso(d), contaBancariaId: "cb1" }),
        "lote do Extrato": (id, d) => chamar("financeiro/extrato/lote", "POST", {}, { acao: "quitar", linhas: [`ar-${id}`], data: iso(d), contaBancariaId: "cb1" }),
        conciliação: async (id, d) => (await import("@/lib/financeiro/conciliacao-server")).conciliar({ empresaId: "e1", usuarioId: "u1", itemId: (await linha(100, d)).id, chave: `cr:${id}` }),
        boleto: async (id, d) => {
          await prisma.contaReceber.update({ where: { id }, data: { boletoId: `bx${id}`, boletoStatus: "EMITIDO" } });
          return (await import("@/lib/financeiro/boleto-conferir-server")).conferirBoletoDaConta("e1", id, d);
        },
        fatura: async (id, d) => {
          const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: `MED-${id}`, tokenPublico: `tk-${id}`, status: "APROVADA", valorLiquido: 100 } });
          await prisma.contaReceber.update({ where: { id }, data: { medicaoId: m.id } });
          return chamar("medicoes/[id]/acao", "POST", { id: m.id }, { acao: "REGISTRAR_PAGAMENTO", dataPagamento: iso(d), formaPagamento: "PIX", contaBancariaId: "cb1" });
        },
      };
      it.each(Object.keys(CAMINHOS))("%s: 5 dias atrás avisa, 6 dias não, importada não", async (nome) => {
        const [recente, antiga, importada] = [await conta(), await conta(), await conta()];
        await prisma.contaReceberEvento.create({ data: { empresaId: "e1", contaReceberId: importada.id, tipo: "CRIADA", detalhe: "Importada por planilha (receitas.xlsx, linha 2)" } });
        for (const [c, d, quantos] of [[recente, ha(5), 1], [antiga, ha(6), 0], [importada, ha(0), 0]] as const) {
          h.emails.length = 0;
          await CAMINHOS[nome](c.id, d); await assentar();
          expect(await status(c.id)).toBe("RECEBIDO");
          expect(confirmacoes()).toHaveLength(quantos);
        }
      });

      it("a parcela de conta importada não avisa", async () => {
        const mae = await conta({ status: "PARCELADO" }), parcela = await conta({ lancamentoId: mae.id });
        await prisma.contaReceberEvento.create({ data: { empresaId: "e1", contaReceberId: mae.id, tipo: "CRIADA", detalhe: "Importada por planilha (linha 2)" } });
        await CAMINHOS["Informar recebimento"](parcela.id, ha(0)); await assentar();
        expect(await status(parcela.id)).toBe("RECEBIDO");
        expect(confirmacoes()).toHaveLength(0);
      });

      it("lote com dois clientes e uma conta antiga: um e-mail por cliente, sem a antiga", async () => {
        await prisma.cliente.createMany({ data: [{ id: "c2", empresaId: "e1", nome: "Cliente c2", cpfCnpj: "c2", email: "c2@x.test" }], skipDuplicates: true });
        const { conciliarLote } = await import("@/lib/financeiro/conciliacao-server");
        const pares = [];
        for (const [cliente, d] of [["c1", 1], ["c1", 2], ["c1", 90], ["c2", 0]] as const) pares.push({ itemId: (await linha(100, ha(d))).id, chave: `cr:${(await conta({ clienteId: cliente })).id}` });
        expect((await conciliarLote({ empresaId: "e1", usuarioId: "u1", pares })).feitos).toHaveLength(4);
        await assentar();
        expect(confirmacoes().map((m) => [para(m)[0], /2 cobranças/.test(m.subject)]).sort()).toEqual([["c1@x.test", true], ["c2@x.test", false]]);
      });
    });

    it("pagar a medição: uma por cobrança quitada; recusada, nenhuma", async () => {
      const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: "MED-1", tokenPublico: "tk-med-1", status: "APROVADA", valorLiquido: 100 } });
      const c = await conta({ medicaoId: m.id });
      const pagar = () => chamar("medicoes/[id]/acao", "POST", { id: m.id }, { acao: "REGISTRAR_PAGAMENTO", dataPagamento: iso(ha(1)), formaPagamento: "PIX", contaBancariaId: "cb1" });
      const r = await pagar();
      expect(r).toMatchObject({ status: 200, json: { status: "PAGO" } });
      expect((await prisma.contaReceber.findUnique({ where: { id: c.id } })).status).toBe("RECEBIDO");
      await assentar();
      expect(confirmacoes()).toHaveLength(1);
      await pagar(); await assentar();
      expect(confirmacoes()).toHaveLength(1);
    });
  });

  describe("contato marcado, com o principal como reserva", () => {
    beforeAll(async () => {
      // cMarca: principal não marcado, Bia marcada em tudo, Leo só do local S (marcado em tudo)
      // cPrincipal: ninguém marcado; cLocal: o principal e o marcado só têm acesso ao local S
      for (const c of ["cMarca", "cPrincipal"]) await contato(`pri_${c}`, c, { principal: true });
      await contato("bia", "cMarca"); await contato("leo", "cMarca", { papelPortal: "LOCAL" });
      await contato("lia", "cLocal", { papelPortal: "LOCAL", principal: true });
      await prisma.contatoClienteLocal.createMany({ data: [{ empresaId: "e1", contatoId: "leo", unidadeId: "cMarcaS" }, { empresaId: "e1", contatoId: "lia", unidadeId: "cLocalS" }] });
      for (const t of ["ORDENS", "ORCAMENTOS", "FINANCEIRO"]) { await marcar("bia", "cMarca", t); await marcar("leo", "cMarca", t); await marcar("lia", "cLocal", t); }
    });
    const orcar = async (clienteId: string, unidadeId: string | null, extra: Record<string, unknown> = {}) => {
      const o = await prisma.orcamento.create({ data: { empresaId: "e1", codigo: `ORC-${++n}`, nome: "Troca", clienteId, unidadeId, criadoPorId: "u1", tokenPublico: `tk-orc-${n}`, ...extra } });
      return decodeURIComponent((await chamar("orcamentos/[id]/enviar", "POST", { id: o.id }, { canal: "WHATSAPP" })).json.whatsappUrl);
    };

    it("orçamento por WhatsApp: A/C, marcado, principal e cadastro, nesta ordem; o de outro local não recebe", async () => {
      expect(await orcar("cMarca", "cMarcaN")).toContain(await zap("bia"));
      expect(await orcar("cMarca", "cMarcaN")).toContain("Olá, bia.");
      expect(await orcar("cMarca", "cMarcaN", { contatoClienteId: "pri_cMarca" })).toContain(await zap("pri_cMarca"));
      expect(await orcar("cPrincipal", "cPrincipalN")).toContain(await zap("pri_cPrincipal"));
      expect(await orcar("cLocal", "cLocalS")).toContain(await zap("lia"));
      for (const local of ["cLocalN", null]) {
        const url = await orcar("cLocal", local);
        expect(url).toContain("1133330000");
        expect(url).not.toContain(await zap("lia"));
      }
    });

    it("PMOC: e-mail e WhatsApp do marcado; plano com equipamento de outro local não vai a quem só vê um", async () => {
      const plano = async (clienteId: string, unidadeId: string, outro?: string) => {
        const p = await prisma.pmoc.create({ data: { empresaId: "e1", clienteId, unidadeId, nome: "PMOC", dataInicio: dia("2026-01-01"), dataExpiracao: dia("2030-01-01"), status: "PUBLICADO" } });
        if (outro) {
          const e = await prisma.equipamento.create({ data: { empresaId: "e1", unidadeId: outro, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" } });
          await prisma.pmocEquipamento.create({ data: { pmocId: p.id, equipamentoId: e.id } });
        }
        h.emails.length = 0;
        const r = await chamar("pmocs/[id]/enviar", "POST", { id: p.id }, { canal: "EMAIL" });
        expect(r).toMatchObject({ status: 200, json: { emailEnviado: true } });
        return { para: para(h.emails[0]), zap: decodeURIComponent(r.json.whatsappUrl) };
      };
      const m = await plano("cMarca", "cMarcaN");
      expect(m.para).toEqual(["bia@x.test"]);
      expect(m.zap).toContain(await zap("bia"));
      expect((await plano("cMarca", "cMarcaS")).para.sort()).toEqual(["bia@x.test", "leo@x.test"]);
      expect((await plano("cMarca", "cMarcaS", "cMarcaN")).para).toEqual(["bia@x.test"]);
      expect((await plano("cPrincipal", "cPrincipalN")).para).toEqual(["pri_cPrincipal@x.test"]);
      expect((await plano("cLocal", "cLocalN")).para).toEqual(["cLocal@x.test"]);
    });

    it("fatura e carta (Financeiro): dedicado, marcado, principal e cadastro; o Usuário de local nunca", async () => {
      const fatura = async (clienteId: string) => {
        const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId, numero: `MED-${++n}`, tokenPublico: `tk-med-${n}`, status: "AGUARDANDO_APROVACAO", valorLiquido: 100 } });
        const r = await chamar("medicoes/[id]/acao", "POST", { id: m.id }, { acao: "ENVIAR", canal: "email" });
        return { mailto: decodeURIComponent(r.json.mailtoUrl.split("?")[0]), zap: r.json.whatsappUrl as string };
      };
      expect(await fatura("cMarca")).toEqual({ mailto: "mailto:bia@x.test", zap: expect.stringContaining(await zap("bia")) });
      expect((await fatura("cPrincipal")).mailto).toBe("mailto:pri_cPrincipal@x.test");
      const local = await fatura("cLocal");
      expect(local.mailto).toBe("mailto:cLocal@x.test");
      expect(local.zap).toContain("1133330000");
      const { destinoFinanceiro } = await import("@/lib/cliente/contato-marcado");
      expect(await destinoFinanceiro({ id: "cMarca", emailsFaturamento: ["cob@x.test", "outro@x.test"], whatsappFaturamento: "11955550000" })).toEqual({ emails: ["cob@x.test"], whatsapp: "11955550000" });
    });

    it("o canal escolhido vale: só WhatsApp não recebe e-mail, e o contrário", async () => {
      await prisma.comunicacaoPreferencia.updateMany({ where: { contatoId: "bia", tipo: "FINANCEIRO" }, data: { canal: "WHATSAPP" } });
      const { contatosDoAssunto } = await import("@/lib/cliente/contato-marcado");
      expect(await contatosDoAssunto("cMarca", "FINANCEIRO", "CLIENTE")).toMatchObject({ emails: [], whatsapp: { nome: "bia" } });
      await prisma.comunicacaoPreferencia.updateMany({ where: { contatoId: "bia", tipo: "FINANCEIRO" }, data: { canal: "EMAIL" } });
      expect(await contatosDoAssunto("cMarca", "FINANCEIRO", "CLIENTE")).toMatchObject({ emails: ["bia@x.test"], whatsapp: null });
    });
  });

  describe("modelos de acesso e recuperação de senha", () => {
    const historico = () => prisma.empresaEvento.findMany({ where: { empresaId: "e1", tipo: "TRILHA_ACESSO", detalhe: { contains: "não enviado" } } });
    const esqueci = async (email: string) => {
      const r = await chamar("publico/esqueci-senha", "POST", {}, { email });
      await assentar();
      return r;
    };
    beforeEach(async () => { await prisma.empresaEvento.deleteMany({}); await prisma.tentativaAcesso?.deleteMany({}); });

    it("não dá para inativar; o já gravado inativo volta a enviar; os outros modelos continuam podendo", async () => {
      const cria = (tipo: string, ativo: boolean) => prisma.emailTemplate.create({ data: { empresaId: "e1", tipo, nome: tipo, assunto: "Assunto", corpo: "<p>{{link_definir_senha}}</p>", ativo } });
      const senha = await cria("RECUPERACAO_SENHA", false), fatura = await cria("CONFIRMACAO_PAGAMENTO", true);
      expect((await chamar("email/templates", "GET")).json.find((t: any) => t.id === senha.id).ativo).toBe(true);
      expect(await chamar("email/templates/[id]", "PUT", { id: senha.id }, { ativo: false })).toMatchObject({ status: 400, json: { erro: "Modelo de acesso (senha, convite ou código): fica sempre ativo." } });
      expect((await chamar("email/templates", "POST", {}, { tipo: "CONVITE_USUARIO", nome: "x", assunto: "x", corpo: "x", ativo: false })).status).toBe(400);
      expect((await chamar("email/templates/[id]", "PUT", { id: fatura.id }, { ativo: false })).status).toBe(200);
      await esqueci("ana@x.test");
      expect(h.emails.map(para)).toEqual([["ana@x.test"]]);
      expect(await historico()).toHaveLength(0);
      // o modelo comum inativo continua parando o e-mail dele
      h.emails.length = 0;
      const { enviarConfirmacaoPagamento } = await import("@/lib/email");
      expect(await enviarConfirmacaoPagamento([(await conta()).id])).toMatchObject({ ok: false, erro: "Template inativo." });
      await prisma.emailTemplate.deleteMany({});
    });

    it("e-mails inativos ou recusados pelo provedor: a tela pública responde igual e o motivo fica no Histórico", async () => {
      const inexistente = await esqueci("ninguem@x.test");
      expect(await historico()).toHaveLength(0);
      await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: false } });
      const existe = await esqueci("ana@x.test");
      expect(existe).toEqual(inexistente);
      expect((await historico()).map((e: any) => e.detalhe)).toEqual(["E-mail de recuperação de senha não enviado: “Ana”\nMotivo: E-mail não configurado ou inativo."]);
      await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { ativo: true } });
      h.falhar = true;
      expect(await esqueci("ana@x.test")).toEqual(inexistente);
      expect((await historico()).some((e: any) => e.detalhe.includes("Domínio não verificado"))).toBe(true);
    });
  });

  it("chaves sem uso de E-mails automáticos: aceitas e ignoradas; as que valem continuam gravando", async () => {
    const mortas = ["notifMedicaoGerada", "notifLembreteVencimento", "notifCobrancaVencida", "notifOsAberta", "notifContratoAssinatura"];
    const r = await chamar("email/config", "PUT", {}, { ...Object.fromEntries(mortas.map((k) => [k, true])), diasLembreteVencimento: 9, notifBoletoEmitido: true, diasLembreteOrcamento: 5 });
    expect(r.status).toBe(200);
    const c = await prisma.emailConfig.findUnique({ where: { empresaId: "e1" } });
    for (const k of mortas) expect(c[k], k).toBe(false);
    expect(c).toMatchObject({ diasLembreteVencimento: 3, notifBoletoEmitido: true, diasLembreteOrcamento: 5 });
  });

  it("e-mails em cópia: recebem junto; o endereço inválido é recusado no cadastro", async () => {
    await prisma.cliente.update({ where: { id: "c1" }, data: { emailsCopia: ["copia@x.test"] } });
    const { enviarConfirmacaoPagamento } = await import("@/lib/email");
    await enviarConfirmacaoPagamento([(await conta()).id]);
    expect(confirmacoes()[0].cc).toEqual(["copia@x.test"]);
    const { clienteSchema } = await import("@/lib/validations");
    const erro = (emailsCopia: string[]) => clienteSchema.safeParse({ tipoPessoa: "JURIDICA", nome: "X", emailsCopia }).error?.issues.some((i) => i.path[0] === "emailsCopia") ?? false;
    expect([erro(["copia@x.test"]), erro(["sem-arroba"])]).toEqual([false, true]);
  });
});
