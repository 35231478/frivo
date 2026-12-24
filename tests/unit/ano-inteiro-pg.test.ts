/**
 * O ano inteiro de uma empresa (caça aos fluxos, rodada 3; docs/varredura/cacada-fluxos.md, FX-21 em diante).
 * Rotas e rotinas reais, PostgreSQL real, relógio simulado de 01/01/2027 a 08/01/2028: um dia por vez, com as rotinas do
 * vercel.json. Em alguns dias críticos a rotina não roda; no dia seguinte roda dobrada (duas ao mesmo tempo e mais uma).
 * No fim, cada OS, fatura, conta e aviso tem de existir uma vez só, e nenhum pode faltar.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/ano-inteiro-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { instalarRelogio } from "./apoio/relogio-banco";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ano_inteiro_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SEGREDO = "segredo-de-cron-do-teste";

const sessao = vi.hoisted(() => ({ atual: null as any }));
const correio = vi.hoisted(() => ({ enviados: [] as { dia: string; para: string; assunto: string }[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async (m: any) => {
      correio.enviados.push({ dia: new Date().toISOString().slice(0, 10), para: [m.to].flat().join(","), assunto: m.subject });
      await new Promise((r) => setTimeout(r, 5)); // a rede demora: duas rodadas ao mesmo tempo se cruzam aqui
      return { data: { id: "x" } };
    } };
  },
}));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, headers: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json", ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const certo = (r: { status: number; json: any }) => { expect(r.status, JSON.stringify(r.json)).toBeLessThan(300); return r.json; };

/** As rotinas do vercel.json, na hora de cada uma (UTC). Ficam de fora as que só falam com serviço externo */
const ROTINAS: [string, string][] = [
  ["09:51", "cron/relatorios-agendados"], ["11:05", "cron/relatorios-em-espera"], ["11:12", "email/processar-lembretes"], ["11:23", "cron/faturar-contratos"], ["11:37", "cron/ocorrencias"],
  ["11:41", "cron/lembretes-pedido"], ["11:47", "cron/orcamentos-a-fazer"], ["11:53", "cron/arts"], ["12:31", "cron/regua-cobranca"],
];
/** De segunda a sábado (vercel.json, "* * 1-6"): o que só manda mensagem ao cliente */
const SEM_DOMINGO = new Set(["cron/relatorios-em-espera", "email/processar-lembretes", "cron/lembretes-pedido", "cron/regua-cobranca"]);
/** Os dias em que nenhuma rotina rodou: sempre um dia em que algo tinha de acontecer */
const FALHOU = ["2027-02-05", "2027-03-31", "2027-05-01", "2027-07-01", "2027-07-20", "2027-10-05", "2027-12-31"];
const dobrado = (dia: string) => FALHOU.includes(new Date(Date.parse(`${dia}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10));

const COMPETENCIAS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`);
const comp = (c: { refAno: number; refMes: number }) => `${c.refAno}-${String(c.refMes).padStart(2, "0")}`;
const repetidos = (lista: string[]) => [...new Set(lista.filter((x, i) => lista.indexOf(x) !== i))];

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("O ano inteiro de uma empresa (PostgreSQL real)", () => {
  let prisma: any;
  const erros: string[] = [];
  const ids: Record<string, string> = {};
  const sinos: Record<string, any> = {};

  let relogio: (iso: string) => Promise<void>;

  const contrato = async (apelido: string, extra: Record<string, unknown>) => {
    const r = certo(await chamar("contratos", "POST", {}, {
      numero: `CT-${apelido}`, clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", dataInicio: "2027-01-01", diaFaturamento: 10,
      tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 10, ajusteFinsDeSemana: "MANTER",
      itens: [{ descricao: "Manutenção mensal", quantidade: 1, valorUnitario: 1000 }], ...extra,
    }));
    ids[apelido] = r.id;
  };

  /** O que as pessoas fazem em cada dia do ano */
  const pessoas: Record<string, () => Promise<unknown>> = {
    "2027-01-04": async () => {
      await contrato("AUTO", { faturamentoAutomatico: true, aprovacaoAutomatica: true, dataInicio: "2026-03-15", reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 10, reajusteMesAniversario: 3 });
      await contrato("DIA31", { faturamentoAutomatico: true, aprovacaoAutomatica: true, diaFaturamento: 31, dataInicio: "2027-01-01" });
      await contrato("TRIM", { faturamentoAutomatico: true, aprovacaoAutomatica: true, periodicidade: "TRIMESTRAL", diaFaturamento: 1 });
      await contrato("RENOVA", { faturamentoAutomatico: true, aprovacaoAutomatica: true, dataInicio: "2026-07-01", dataFim: "2027-06-30" });
      await contrato("ENCERRA", { faturamentoAutomatico: true, aprovacaoAutomatica: true, dataInicio: "2026-09-01", dataFim: "2027-08-31" });
      await contrato("SUSPENSO", { faturamentoAutomatico: true, aprovacaoAutomatica: true });
      await contrato("MES", { clienteId: "c2", emailDetalhesDia: 20 });
      await contrato("FERIADO", { clienteId: "c2", diaFaturamento: 1, diasAposVencimento: 0, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 21, ajusteFinsDeSemana: "POSTERGAR" });
      certo(await chamar("configuracoes/faturar-mes", "PUT", {}, { corte: 10, auto: true, dia: 5 }));
      ids.agendamento = certo(await chamar("relatorios/agendamentos", "POST", {}, { nome: "Fechamento", relatorios: ["dre"], formato: "PDF", frequencia: "MENSAL", diaMes: 1, destinatarios: ["contador@x.com"] })).agendamento.id;
      const p = certo(await chamar("pmocs", "POST", {}, {
        nome: "PMOC 2027", clienteId: "c2", unidadeId: "u2", contratoId: ids.MES, dataInicio: "2027-01-04", dataExpiracao: "2028-01-03", rtNome: "Eng. Paula Reis", rtCrea: "SP-1", artNumero: "2802",
        equipamentoIds: ["q1", "q2"],
      }));
      ids.pmoc = p.id;
      certo(await chamar("pmocs/[id]/equipamentos", "POST", { id: p.id }, { equipamentoIds: ["q1", "q2"] }).then((r) => (r.status === 409 ? { status: 200, json: null } : r)));
      certo(await chamar("pmocs/[id]/cronograma", "POST", { id: p.id }, { tipoOsId: "tMensal", dataInicio: "2027-01-04", intervaloMeses: 1, diaExecucao: 15, fimSemana: "POSTERGAR" }));
      certo(await chamar("pmocs/[id]/cronograma", "POST", { id: p.id }, { tipoOsId: "tAnual", dataInicio: "2027-06-01", intervaloMeses: 12, diaExecucao: 15, fimSemana: "POSTERGAR" }));
      certo(await chamar("pmocs/[id]", "PUT", { id: p.id }, { nome: "PMOC 2027", clienteId: "c2", unidadeId: "u2", contratoId: ids.MES, dataInicio: "2027-01-04", dataExpiracao: "2028-01-03", rtNome: "Eng. Paula Reis", rtCrea: "SP-1", artNumero: "2802", status: "PUBLICADO" }));
    },
    "2027-03-15": async () => certo(await chamar("contratos/[id]/reajuste", "POST", { id: ids.AUTO }, { acao: "APLICAR", ano: 2027, valorEsperado: 1000 })),
    "2027-05-03": async () => certo(await chamar("contratos/[id]/status", "PATCH", { id: ids.SUSPENSO }, { status: "SUSPENSO", motivo: "Obra no local" })),
    "2027-07-02": async () => certo(await chamar("contratos/[id]/status", "PATCH", { id: ids.SUSPENSO }, { status: "ATIVO" })),
    "2027-06-10": async () => certo(await chamar("contratos/[id]/renovacao", "POST", { id: ids.RENOVA }, { fimNovo: "2028-06-30", fimEsperado: "2027-06-30" })),
    "2027-09-01": async () => certo(await chamar("contratos/[id]/status", "PATCH", { id: ids.ENCERRA }, { status: "ENCERRADO", motivo: "Fim da vigência" })),
    "2027-12-20": async () => {
      const r = certo(await chamar("pmocs/[id]/renovacao", "POST", { id: ids.pmoc }, { nome: "PMOC 2028", dataInicio: "2028-01-04", dataExpiracao: "2029-01-03" }));
      ids.pmoc2 = r.id;
      certo(await chamar("pmocs/[id]", "PUT", { id: r.id }, { nome: "PMOC 2028", clienteId: "c2", unidadeId: "u2", contratoId: ids.MES, dataInicio: "2028-01-04", dataExpiracao: "2029-01-03", rtNome: "Eng. Paula Reis", rtCrea: "SP-1", artNumero: "2802", status: "PUBLICADO" }));
    },
  };

  const rodar = async (dia: string) => {
    const domingo = new Date(`${dia}T12:00:00Z`).getUTCDay() === 0;
    for (const [hora, rota] of ROTINAS) {
      if (domingo && SEM_DOMINGO.has(rota)) continue;
      await relogio(`${dia}T${hora}:00Z`);
      const uma = () => chamar(rota, "GET", {}, undefined, { authorization: `Bearer ${SEGREDO}` })
        .then((r) => { if (r.status !== 200) erros.push(`${dia} ${rota}: ${r.status}`); }).catch((e) => { erros.push(`${dia} ${rota}: ${e.message.slice(-200)}`); });
      if (dobrado(dia)) await Promise.all([uma(), uma()]);
      await uma();
    }
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=16`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.CRON_SECRET = SEGREDO;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL ||= "http://localhost:3000";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    relogio = await instalarRelogio(prisma, SCHEMA);
    const { criptografar } = await import("@/lib/crypto");
    await relogio("2027-01-01T08:00:00Z");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5, faturarEsperaConferencia: false, reguaCobrancaAtiva: true, artRenovacaoAuto: true } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "a@ct.com.br", nomeRemetente: "Clima Total", notifLembreteVencimento: true, notifCobrancaVencida: true } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", saldoInicial: 0 } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11222333000181", email: "c1@x.com" },
      { id: "c2", empresaId: "e1", nome: "Colégio Azul", cpfCnpj: "11222333000262", email: "c2@x.com" },
    ] });
    await prisma.unidade.create({ data: { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Matriz" } });
    await prisma.tipoOs.createMany({ data: [{ id: "tMensal", empresaId: "e1", nome: "Preventiva mensal" }, { id: "tAnual", empresaId: "e1", nome: "Limpeza química anual" }] });
    await prisma.equipamento.createMany({ data: ["q1", "q2"].map((id) => ({ id, empresaId: "e1", unidadeId: "u2", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: id })) });
    await prisma.tecnico.create({ data: { id: "rt", empresaId: "e1", nome: "Paula Reis", cpf: "12345678909", telefone: "11999990000", email: "rt@x.com" } });
    await prisma.art.create({ data: { id: "art1", empresaId: "e1", clienteId: "c2", numero: "2802", tipo: "INDIVIDUAL", responsavelTecnicoId: "rt", inicio: new Date("2027-01-01T00:00:00Z"), termino: new Date("2027-07-31T00:00:00Z") } });
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", certificadoId: "cert", certificadoValidoAte: new Date("2027-10-15T12:00:00Z") } });
    // A despesa recorrente antiga, sem término: o horizonte é empurrado pela rotina
    await prisma.contaPagarRecorrencia.create({ data: { id: "aluguel", empresaId: "e1", descricao: "Aluguel", favorecidoNome: "Imobiliária", passoMeses: 1, diaVencimento: 31, ajusteDiaNaoUtil: "ADIANTAR", valor: 2000, inicioAno: 2027, inicioMes: 1, situacao: "ATIVA" } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("de 01/01/2027 a 08/01/2028, um dia por vez", async () => {
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    for (let t = Date.parse("2027-01-01T00:00:00Z"); t <= Date.parse("2028-01-08T00:00:00Z"); t += 86_400_000) {
      const dia = new Date(t).toISOString().slice(0, 10);
      if (!FALHOU.includes(dia)) await rodar(dia);
      await relogio(`${dia}T15:00:00Z`);
      await pessoas[dia]?.();
      // O escritório registra a nota das faturas aprovadas (é ela que libera a cobrança)
      for (const m of await prisma.medicao.findMany({ where: { empresaId: "e1", status: "PC_RECEBIDO" }, select: { id: true, numero: true } })) {
        certo(await chamar("medicoes/[id]/acao", "POST", { id: m.id }, { acao: "REGISTRAR_NF", nfNumero: `NF-${m.numero}` }));
      }
      if (dia === "2027-04-10") ids.vencimentoFeriado = await prisma.contaReceber.findFirst({ where: { contratoId: ids.FERIADO, refAno: 2027, refMes: 4 } }).then((c: any) => c.dataVencimento.toISOString().slice(0, 10));
      // Cliente c1 paga em dia; o c2 deixou a cobrança de setembro atrasar
      const { hojeDiaCivil } = await import("@/lib/fuso");
      const vencem = await prisma.contaReceber.findMany({ where: { empresaId: "e1", status: { in: ["A_RECEBER", "ATRASADO"] }, dataVencimento: { gte: hojeDiaCivil(new Date()), lt: hojeDiaCivil(new Date(), 1) }, NOT: { clienteId: "c2", refMes: 9 } }, select: { id: true, valor: true } });
      for (const c of vencem) certo(await chamar("contas-receber/[id]/recebimentos", "POST", { id: c.id }, { valor: Number(c.valor), data: dia, contaBancariaId: "cb1", formaRecebimento: "PIX" }));
      if (["2027-09-20", "2027-10-20", "2027-11-20"].includes(dia)) sinos[dia] = await contarSino({ empresaId: "e1", usuarioId: "uA", escopo: escopoDoSino({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false }), filtroTecnico: {}, painel: true });
    }
    expect.soft(erros).toEqual([]);

    // CONTAS E FATURAS: por contrato, cada competência do ano uma vez, com o valor certo e a sua fatura
    const contas = await prisma.contaReceber.findMany({ where: { empresaId: "e1" }, include: { medicao: { select: { numero: true, status: true } } }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
    expect.soft(contas.filter((c: any) => !c.contratoId)).toEqual([]);
    expect.soft(repetidos(contas.map((c: any) => `${c.contratoId} ${comp(c)}`))).toEqual([]);
    const doAno = (apelido: string) => contas.filter((c: any) => c.contratoId === ids[apelido] && c.refAno === 2027);
    const cobradas = (apelido: string) => doAno(apelido).filter((c: any) => c.medicao && !["CANCELADO", "PREVISTO"].includes(c.status)).map((c: any) => `${comp(c)} ${Number(c.valor)}`);
    const todoMes = (valor: (m: string) => number = () => 1000, meses = COMPETENCIAS) => meses.map((m) => `${m} ${valor(m)}`);
    expect.soft(cobradas("AUTO"), "reajuste de 10% aplicado em 15/03").toEqual(todoMes((m) => (m < "2027-04" ? 1000 : 1100)));
    expect.soft(cobradas("DIA31"), "março e dezembro caem no dia 31 sem rotina").toEqual(todoMes());
    expect.soft(cobradas("TRIM")).toEqual(todoMes(undefined, ["2027-01", "2027-04", "2027-07", "2027-10"]));
    expect.soft(cobradas("RENOVA"), "renovado em junho").toEqual(todoMes());
    expect.soft(cobradas("ENCERRA"), "encerrado em 01/09").toEqual(todoMes(undefined, COMPETENCIAS.slice(0, 8)));
    expect.soft(cobradas("SUSPENSO"), "suspenso em maio e junho").toEqual(todoMes(undefined, COMPETENCIAS.filter((m) => m !== "2027-05" && m !== "2027-06")));
    // A parcela do mês em que parou (maio) continua a faturar; só a do mês seguinte sai (docs/contratos/contrato-14-meses.md)
    expect.soft(doAno("SUSPENSO").filter((c: any) => c.status === "CANCELADO").map(comp)).toEqual(["2027-06"]);
    expect.soft(doAno("SUSPENSO").filter((c: any) => c.status === "PREVISTO").map(comp)).toEqual(["2027-05"]);
    // Dois contratos do mesmo cliente numa fatura só: a parte de cada um na conta dele
    expect.soft(cobradas("MES")).toEqual(todoMes());
    expect.soft(cobradas("FERIADO")).toEqual(todoMes());
    expect.soft(doAno("ENCERRA").filter((c: any) => c.refMes > 8 && c.status !== "CANCELADO")).toEqual([]);
    expect.soft(ids.vencimentoFeriado, "21/04 é feriado nacional: posterga para 22/04").toBe("2027-04-22");
    // Ninguém paga duas vezes; só setembro do c2 e a parcela do contrato suspenso ficaram em aberto
    expect.soft(contas.filter((c: any) => c.status !== "RECEBIDO" && c.dataVencimento < new Date("2028-01-08") && c.status !== "CANCELADO").map((c: any) => `${c.contratoId === ids.MES ? "MES" : c.contratoId === ids.FERIADO ? "FERIADO" : c.contratoId === ids.SUSPENSO ? "SUSPENSO" : "?"} ${comp(c)}`).sort())
      .toEqual(["FERIADO 2027-09", "MES 2027-09", "SUSPENSO 2027-05"]);
    const faturas = await prisma.medicao.findMany({ where: { empresaId: "e1" }, include: { itens: true } });
    expect.soft(faturas.filter((m: any) => m.status === "CANCELADA")).toEqual([]);
    const totalDasContas = contas.filter((c: any) => c.medicao).reduce((s: number, c: any) => s + Number(c.valor), 0);
    expect.soft(faturas.reduce((s: number, m: any) => s + Number(m.valorLiquido), 0)).toBe(totalDasContas);
    expect.soft(faturas).toHaveLength(new Set(contas.map((c: any) => c.medicaoId).filter(Boolean)).size);
    // Sem o fim do horizonte cortado na virada do ano: 2028 continua previsto
    for (const a of ["AUTO", "DIA31", "SUSPENSO", "MES", "FERIADO"]) expect.soft(contas.filter((c: any) => c.contratoId === ids[a] && c.refAno === 2028), a).toHaveLength(12);

    // OS: uma por mês do PMOC, nos dois anos; em junho a anual substitui a mensal
    const os = await prisma.ordemServico.findMany({ where: { empresaId: "e1" }, include: { pmocExecucoes: true } });
    const anos = [...COMPETENCIAS, ...COMPETENCIAS.map((m) => m.replace("2027", "2028"))];
    expect.soft(os.map((o: any) => `${o.periodoRecorrencia.slice(5)} ${/^Limpeza química/.test(o.descricao) ? "anual" : "mensal"}`).sort()).toEqual(anos.map((m) => `${m} ${m.endsWith("-06") ? "anual" : "mensal"}`));
    expect.soft(os.every((o: any) => o.pmocExecucoes.length === 2)).toBe(true);

    // DESPESA RECORRENTE: uma por mês
    const pagar = await prisma.contaPagar.findMany({ where: { empresaId: "e1", refAno: { lte: 2028 } } });
    expect.soft(pagar.map(comp).sort()).toEqual(anos);

    // AVISOS: o relatório de cada mês uma vez; nenhum e-mail repetido no mesmo dia para a mesma cobrança
    const envios = await prisma.envioRelatorioAgendado.findMany({ orderBy: { criadoEm: "asc" } });
    expect.soft(envios.map((e: any) => `${e.periodo} ${e.situacao}`)).toEqual(["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"].map((m) => `${m} de 2027 ENVIADO`));
    const logs = await prisma.emailLog.findMany({ where: { empresaId: "e1", referenciaTipo: "ContaReceber" } });
    expect.soft(logs.length).toBeGreaterThan(100);
    expect.soft(repetidos(logs.map((l: any) => `${l.enviadoEm.toISOString().slice(0, 10)} ${l.referenciaId} ${l.assunto}`))).toEqual([]);
    // "Vence hoje" só no dia do vencimento
    const vence = new Map(contas.map((c: any) => [c.id, c.dataVencimento.toISOString().slice(0, 10)]));
    expect.soft(logs.filter((l: any) => /vence hoje/.test(l.assunto) && vence.get(l.referenciaId) !== l.enviadoEm.toISOString().slice(0, 10))).toEqual([]);
    // Os detalhes no dia 20: a cobrança de setembro do c2, em atraso, uma vez por mês
    expect.soft(correio.enviados.filter((e) => e.para === "c2@x.com" && e.dia.endsWith("-20")).map((e) => `${e.dia} ${e.assunto.split(" · ")[0]}`))
      .toEqual(["10", "11", "12"].map((m) => `2027-${m}-20 Cobrança em atraso`));
    // ART que vence em 31/07: um aviso por etapa. A repetição da rodada dobrada é corrigida no PR 1325; aqui, só que nenhum faltou
    expect.soft([...new Set(correio.enviados.filter((e) => /^ART/.test(e.assunto)).map((e) => e.dia))]).toEqual(["2027-07-02", "2027-07-24"]);
    // Certificado A1 até 15/10
    expect.soft(Object.values(sinos).map((s) => s.foraDoNumero.certificadoDigitalDias)).toEqual([24, -6, -37]);
  }, 580_000);
});
