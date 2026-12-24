/**
 * D5 (Edione, 23/12): ao Encerrar, o Frivo calcula e SUGERE o proporcional dos dias e, só se o contrato tiver multa
 * cadastrada, a multa. Valores editáveis, a conta no (i), e só vira cobrança quando a pessoa confirma. PostgreSQL real,
 * rotas de verdade, dados fictícios. Hoje = 10/03/2027 (março tem 31 dias). O roteiro longo está em
 * tests/unit/contrato-14-meses-pg.test.ts.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-encerrar-d5-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";
import { permissoesTotais } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 120_000 });

const semNbsp = (t: string) => t.replace(/\u00a0/g, " ");

describe.skipIf(!URL_PG)("Encerrar com proporcional e multa sugeridos (D5, PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_d5");
  let prisma: any;
  let n = 0;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste", cnpj: "11111111000111", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "a1@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", faturarEsperaConferencia: false } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Fictício", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    const { criarPlanoPadrao } = await import("@/lib/financeiro/plano-categorias-server");
    await criarPlanoPadrao(prisma, "e1");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-10T15:00:00.000Z"));
    logarComo(sessao);
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  /** Um contrato de R$ 900 (jan a dez/2027), com a multa que vier */
  const novo = async (multa: Record<string, unknown> = {}) => {
    n++;
    const r = await chamarRota("contratos", "POST", {
      numero: `CT-00${10 + n}`, clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 900,
      dataInicio: "2027-01-01", dataFim: "2027-12-31", ...multa,
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const sugestao = async (id: string, status = "ENCERRADO") => (await chamarRota("contratos/[id]/impacto", "GET", undefined, { id }, `?status=${status}`)).json;
  const marco = (id: string) => prisma.contaReceber.findFirst({ where: { contratoId: id, refAno: 2027, refMes: 3, status: { not: "CANCELADO" } } });
  const multas = (numero?: string) => prisma.contaReceber.count({ where: { empresaId: "e1", descricao: numero ? `Multa de rescisão do contrato ${numero}` : { contains: "Multa de rescisão" } } });
  const status = async (id: string) => (await prisma.contrato.findUnique({ where: { id } })).status;
  const encerrar = (id: string, extra: Record<string, unknown> = {}) => chamarRota("contratos/[id]/status", "PATCH", { status: "ENCERRADO", ...extra }, { id });

  it("sem multa cadastrada: só o proporcional é sugerido; encerrar sem confirmar não muda nada", async () => {
    const id = await novo();
    const s = (await sugestao(id)).sugestao;
    expect(s.multa).toBeNull();
    expect(s.proporcional).toMatchObject({ refAno: 2027, refMes: 3, valor: 900, dias: 10, diasNoMes: 31, proporcional: 290.32 });
    expect(semNbsp(s.proporcional.conta)).toBe("R$ 900,00 × 10 de 31 dias de 03/2027 = R$ 290,32");
    const antes = await multas();
    const r = await encerrar(id);
    expect(r.status).toBe(200);
    expect(r.json.multa).toBeNull();
    // nada cobrado sozinho: a cobrança de março fica inteira e nenhuma multa nasce
    expect(Number((await marco(id)).valor)).toBe(900);
    expect(await multas()).toBe(antes);
  });

  it("multa de valor fixo: a pessoa edita os dois valores e o vencimento, e vale o que ela confirmou", async () => {
    const id = await novo({ multaRescisaoTipo: "VALOR", multaRescisao: 500 });
    const ct = await prisma.contrato.findUnique({ where: { id } });
    const s = (await sugestao(id)).sugestao;
    expect(s.multa).toMatchObject({ tipo: "VALOR", taxa: 500, base: 0, valor: 500, vencimento: "2027-03-20" });
    expect(semNbsp(s.multa.conta)).toBe("Valor fixo da multa de rescisão do contrato: R$ 500,00");
    const r = await encerrar(id, { proporcional: { contaId: s.proporcional.contaId, valor: 300 }, multa: { valor: 450, vencimento: "2027-03-31" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await status(id)).toBe("ENCERRADO");
    expect(Number((await marco(id)).valor)).toBe(300);
    const m = await prisma.contaReceber.findUnique({ where: { id: r.json.multa.id } });
    expect([Number(m.valor), m.dataVencimento.toISOString().slice(0, 10), m.dataCompetencia.toISOString().slice(0, 10), m.categoria]).toEqual([450, "2027-03-31", "2027-03-10", "Multas recebidas"]);
    expect(await multas(ct.numero)).toBe(1);
    // a criação fica na linha do tempo da multa
    const ev = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: m.id, tipo: "CRIADA" } });
    expect(ev.detalhe).toBe(`Multa de rescisão confirmada ao encerrar o contrato ${ct.numero}`);
    // e o Histórico do contrato diz o que foi cobrado ao encerrar
    const h = await prisma.contratoHistoricoStatus.findFirst({ where: { contratoId: id, statusNovo: "ENCERRADO" } });
    expect(semNbsp(h.motivo)).toBe(`Cobrado ao encerrar: proporcional do mês R$ 300,00 e multa de rescisão R$ 450,00 (${m.numero})`);
    expect(r.json.historico.motivo).toBe(h.motivo);
    // a multa aparece uma vez só
    expect(h.motivo.match(/[Mm]ulta/g)).toHaveLength(1);
  });

  it("a visita atrasada que ninguém começou não é dita em andamento; a volta diz as cobranças que entram", async () => {
    const id = await novo();
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", clienteId: "c1", contratoId: id, criadoPorId: "uAdmin", numero: "OS-ATRASADA", descricao: "Preventiva", status: "AGENDADA", previsaoConclusao: new Date("2027-02-04T15:00:00Z") } });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Preventiva", status: "AGENDADA", dataAgendada: new Date("2027-02-04T15:00:00Z") } });
    const saida = await chamarRota("contratos/[id]/impacto", "GET", undefined, { id }, "?status=SUSPENSO");
    expect(saida.json.avisos).toContain(`Tem 1 OS atrasada que não começou (${os.numero}): continua na agenda até concluir ou cancelar.`);
    expect(saida.json.avisos.join()).not.toMatch(/em andamento/);
    expect((await chamarRota("contratos/[id]/status", "PATCH", { status: "SUSPENSO" }, { id })).status).toBe(200);
    const volta = await chamarRota("contratos/[id]/impacto", "GET", undefined, { id }, "?status=ATIVO");
    expect(volta.json.avisos.map(semNbsp)).toEqual(["Entram 9 cobranças previstas a partir de 04/2027 (R$ 8.100,00)."]);
  });

  it("assinado dois meses depois do início: avisa das cobranças de antes, que a previsão não cria", async () => {
    const id = await novo({ status: "AGUARDANDO_ASSINATURA" });
    expect(await prisma.contaReceber.count({ where: { contratoId: id } })).toBe(0);
    const volta = await chamarRota("contratos/[id]/impacto", "GET", undefined, { id }, "?status=ATIVO");
    expect(volta.json.avisos.map(semNbsp)).toEqual([
      "Entram 10 cobranças previstas a partir de 03/2027 (R$ 9.000,00).",
      "2 cobranças de 01/2027 a 02/2027 (R$ 1.800,00) já passaram e não entram na previsão: cobre pelo Faturar o mês.",
    ]);
    expect((await chamarRota("contratos/[id]/status", "PATCH", { status: "ATIVO" }, { id })).status).toBe(200);
    expect(await prisma.contaReceber.count({ where: { contratoId: id, status: "PREVISTO" } })).toBe(10);
  });

  it("sem a categoria Multas recebidas: a janela avisa e a multa entra numa categoria de receita que existe, nunca sem categoria", async () => {
    const guardada = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Multas recebidas" } });
    const comMulta = async () => {
      const id = await novo({ multaRescisaoTipo: "VALOR", multaRescisao: 500 });
      const s = (await sugestao(id)).sugestao;
      const r = await encerrar(id, { multa: { valor: 500, vencimento: "2027-03-31" } });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const m = await prisma.contaReceber.findUnique({ where: { id: r.json.multa.id }, include: { eventos: { where: { tipo: "CRIADA" } } } });
      return { aviso: s.multa.aviso as string | undefined, categoria: m.categoria, comId: !!m.categoriaId, detalhe: m.eventos[0].detalhe as string };
    };
    // Com a categoria: sem aviso
    expect(await comMulta()).toMatchObject({ aviso: undefined, categoria: "Multas recebidas", comId: true });
    try {
      // Inativa e sem ser a padrão: vai para a de receita parecida que a empresa tem
      await prisma.categoriaFinanceira.update({ where: { id: guardada.id }, data: { ativo: false } });
      const r = await comMulta();
      expect(r).toMatchObject({ aviso: "Sem a categoria “Multas recebidas”, a multa entra em “Juros recebidos”.", categoria: "Juros recebidos", comId: true });
      expect(r.detalhe).toContain("a multa entra em “Juros recebidos”");
    } finally {
      await prisma.categoriaFinanceira.update({ where: { id: guardada.id }, data: { ativo: true } });
    }
  });

  it("multa percentual: sobre as cobranças que saem (abr a dez = 9 × R$ 900)", async () => {
    const id = await novo({ multaRescisaoTipo: "PERCENTUAL", multaRescisao: 10 });
    const s = (await sugestao(id)).sugestao;
    expect(s.multa).toMatchObject({ tipo: "PERCENTUAL", taxa: 10, base: 8100, cobrancas: 9, valor: 810 });
    expect(semNbsp(s.multa.conta)).toBe("10% de R$ 8.100,00 (9 cobranças que saem) = R$ 810,00");
  });

  it("proporcional acima da cobrança do mês: recusa e nada muda (nem o status)", async () => {
    const id = await novo();
    const s = (await sugestao(id)).sugestao;
    const r = await encerrar(id, { proporcional: { contaId: s.proporcional.contaId, valor: 950 } });
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe("O proporcional não pode passar do valor da cobrança do mês.");
    expect(await status(id)).toBe("ATIVO");
    expect(Number((await marco(id)).valor)).toBe(900);
  });

  it("a cobrança de outro contrato não serve de proporcional", async () => {
    const a = await novo();
    const b = await novo();
    const sb = (await sugestao(b)).sugestao;
    const r = await encerrar(a, { proporcional: { contaId: sb.proporcional.contaId, valor: 100 } });
    expect(r.status).toBe(409);
    expect([await status(a), Number((await marco(b)).valor)]).toEqual(["ATIVO", 900]);
  });

  it("valores inválidos: recusa antes de mexer em qualquer coisa", async () => {
    const id = await novo({ multaRescisaoTipo: "VALOR", multaRescisao: 500 });
    const s = (await sugestao(id)).sugestao;
    expect((await encerrar(id, { proporcional: { contaId: s.proporcional.contaId, valor: 0 } })).status).toBe(400);
    expect((await encerrar(id, { multa: { valor: 500, vencimento: "31/03/2027" } })).status).toBe(400);
    expect((await encerrar(id, { multa: { valor: -1, vencimento: "2027-03-31" } })).status).toBe(400);
    expect(await status(id)).toBe("ATIVO");
  });

  it("o mês já faturado: não há proporcional a sugerir (só a multa)", async () => {
    const id = await novo({ multaRescisaoTipo: "VALOR", multaRescisao: 500 });
    await prisma.contaReceber.updateMany({ where: { contratoId: id, refAno: 2027, refMes: 3 }, data: { status: "A_RECEBER" } });
    const r = await sugestao(id), s = r.sugestao;
    expect(s.proporcional).toBeNull();
    expect(s.multa.valor).toBe(500);
    // A cobrança emitida continua valendo para o cliente: o aviso diz, no Encerrar e no Cancelar
    const dito = (x: { avisos: string[] }) => x.avisos.map((a) => a.replace(/\u00a0/g, " ")).find((a) => a.includes("já emitida"));
    expect(dito(r)).toBe("Continua em aberto 1 cobrança já emitida (R$ 900,00): receba ou cancele em Contas a receber.");
    expect(dito(await sugestao(id, "CANCELADO"))).toBe(dito(r));
  });

  it("sem Financeiro › Contas a receber: a multa não é sugerida e o PATCH a recusa", async () => {
    const id = await novo({ multaRescisaoTipo: "VALOR", multaRescisao: 500 });
    const p = permissoesTotais();
    p.financeiro = { ...p.financeiro, contasReceber: false };
    logarComo(sessao, { id: "uGerente", role: "GERENTE", permissoes: p });
    try {
      const s = (await sugestao(id)).sugestao;
      expect(s.multa).toBeNull();
      expect(s.proporcional).not.toBeNull();
      const r = await encerrar(id, { multa: { valor: 500, vencimento: "2027-03-31" } });
      expect(r.status).toBe(403);
      expect(await status(id)).toBe("ATIVO");
    } finally { logarComo(sessao); }
  });

  it("Suspenso e Cancelado não sugerem nada (a dica de editar a parcela continua no Suspenso)", async () => {
    const id = await novo({ multaRescisaoTipo: "VALOR", multaRescisao: 500 });
    const sus = await sugestao(id, "SUSPENSO");
    expect(sus.sugestao).toBeUndefined();
    expect(sus.avisos.at(-1)).toBe("Para cobrar só a parte usada do mês, edite o valor só desta parcela antes de faturar.");
    expect((await sugestao(id, "CANCELADO")).sugestao).toBeUndefined();
    // proporcional e multa num PATCH de outro status são ignorados
    const s = (await sugestao(id)).sugestao;
    const r = await chamarRota("contratos/[id]/status", "PATCH", { status: "SUSPENSO", proporcional: { contaId: s.proporcional.contaId, valor: 100 }, multa: { valor: 500, vencimento: "2027-03-31" } }, { id });
    expect(r.status).toBe(200);
    expect([Number((await marco(id)).valor), r.json.multa]).toEqual([900, null]);
  });

  it("a multa cadastrada aparece no formulário e na gravação (vazio = sem multa)", async () => {
    const id = await novo({ multaRescisaoTipo: "PERCENTUAL", multaRescisao: 15 });
    const c = await prisma.contrato.findUnique({ where: { id } });
    expect([c.multaRescisaoTipo, Number(c.multaRescisao)]).toEqual(["PERCENTUAL", 15]);
    const sem = await novo({ multaRescisaoTipo: "", multaRescisao: "" });
    const c2 = await prisma.contrato.findUnique({ where: { id: sem } });
    expect([c2.multaRescisaoTipo, c2.multaRescisao]).toEqual([null, null]);
  });
});
