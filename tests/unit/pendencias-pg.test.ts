/**
 * Painel de pendências — Prisma real, PostgreSQL real:
 *  - OS sem técnico e orçamento vencendo: o que entra e o que não entra (status, atividade, validade, empresa);
 *  - o número do painel é o da lista que o toque abre (a mesma função e a mesma URL);
 *  - a virada do dia civil (23h30 e 00h30 de Brasília) para a validade e para as contas do dia;
 *  - quem vê o quê (permissão, módulo desligado, técnico no modo técnico);
 *  - o sino: os dois itens novos entram no número, as contas do dia não; a tela /pendencias.
 *  (leva 05/12, R2: o foraDoNumero ganhou os campos de "Cliente sem contato para receber relatório", zerados aqui;
 *  parte 5c: a OS a conferir saiu dele e vai também para o sino)
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pendencias-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { hojeDiaCivil, instanteBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pendencias_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const escritorio = (permissoes: Permissoes = permissoesTotais(), id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@clima.com`, empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const tecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const SO_FINANCEIRO = () => montarPermissoes({ financeiro: ["visualizar", "contasReceber"] } as never);
const SO_ORCAMENTOS = () => montarPermissoes({ orcamentos: ["visualizar"] } as never);

// O dia das contas e das validades: 10/03/2027 (bem depois de hoje, para não se misturar com o relógio real)
const D = new Date(Date.UTC(2027, 2, 10));
const dia = (n: number) => new Date(D.getTime() + n * 86_400_000);
const MEIO_DIA = instanteBR(2027, 2, 10, 12);
const ANTES_DA_MEIA_NOITE = instanteBR(2027, 2, 10, 23, 30);
const DEPOIS_DA_MEIA_NOITE = instanteBR(2027, 2, 11, 0, 30);

describe.skipIf(!URL_PG)("painel de pendências (PostgreSQL real)", () => {
  let prisma: any;
  let sino: typeof import("@/lib/alertas/sino");
  let servidor: typeof import("@/lib/alertas/sino-server");
  let filtros: typeof import("@/lib/listas/filtros");
  let periodo: typeof import("@/lib/periodo");
  let pendencias: typeof import("@/lib/alertas/pendencias");
  let modulos: typeof import("@/lib/modulos/servidor");

  const contar = (permissoes: Permissoes = permissoesTotais(), agora = MEIO_DIA, restrito = false, usuarioId = "uA") =>
    servidor.contarSino({ empresaId: "e1", usuarioId, escopo: sino.escopoDoSino({ permissoes, role: "OPERADOR", restrito }), filtroTecnico: {}, agora });
  /** O total que a tela Pendências mostra a quem está na sessão */
  const totalDaTela = async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/pendencias/page");
    return Number(/data-pendencias-total="(\d+)"/.exec(renderToStaticMarkup(await Pagina()))![1]);
  };
  /** A lista que o toque abre: a URL do catálogo, lida como a página lê */
  const spDaUrl = (href: string) => Object.fromEntries(new URL(href, "http://x").searchParams);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    sino = await import("@/lib/alertas/sino");
    servidor = await import("@/lib/alertas/sino-server");
    filtros = await import("@/lib/listas/filtros");
    periodo = await import("@/lib/periodo");
    pendencias = await import("@/lib/alertas/pendencias");
    modulos = await import("@/lib/modulos/servidor");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Refrigeração", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@outra.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia LTDA", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Padaria Pão Quente", cpfCnpj: "2" },
    ] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Loja" }] });

    // OS: a criação em ordem (a mais antiga vai no link quando é uma só)
    const os = (id: string, status: string, n: number, empresaId = "e1") => ({
      id, empresaId, numero: `OS-${id}`, clienteId: empresaId === "e1" ? "c1" : "c2", unidadeId: empresaId === "e1" ? "un1" : "un2",
      criadoPorId: empresaId === "e1" ? "uA" : "uB", descricao: "Ar pingando", status, criadoEm: new Date(Date.UTC(2026, 0, n)),
    });
    await prisma.ordemServico.createMany({ data: [
      os("os1", "ABERTA", 1),          // sem atividade: entra
      os("os2", "AGENDADA", 2),        // atividade agendada sem técnico: entra
      os("os3", "AGENDADA", 3),        // atividade com técnico: não
      os("os4", "ABERTA", 4),          // só atividade cancelada: entra
      os("os5", "EM_ANDAMENTO", 5),    // atividades concluídas: espera o fechamento, não
      os("os6", "CONCLUIDA", 6),       // concluída: não
      os("os7", "CANCELADA", 7),       // cancelada: não
      os("os8", "AGENDADA", 8),        // uma com técnico e outra em andamento sem: entra
      os("osX", "ABERTA", 9, "e2"),    // outra empresa: não
    ] });
    const at = (id: string, osId: string, status: string, tecnicoId: string | null = null) => ({ id, empresaId: "e1", ordemServicoId: osId, titulo: "Visita", status, tecnicoId });
    await prisma.atividadeOs.createMany({ data: [
      at("a2", "os2", "AGENDADA"), at("a3", "os3", "AGENDADA", "t1"), at("a4", "os4", "CANCELADA"),
      at("a5", "os5", "CONCLUIDA", "t1"), at("a8a", "os8", "AGENDADA", "t1"), at("a8b", "os8", "EM_ANDAMENTO"),
    ] });

    const orc = (id: string, status: string, validadeEm: Date | null, empresaId = "e1") => ({
      id, empresaId, codigo: `ORC-${id}`, nome: "Troca de compressor", clienteId: empresaId === "e1" ? "c1" : "c2",
      criadoPorId: empresaId === "e1" ? "uA" : "uB", tokenPublico: `tk-${id}`, status, validadeEm,
    });
    await prisma.orcamento.createMany({ data: [
      orc("o1", "ENVIADO", dia(0)),    // vence hoje: entra (o primeiro)
      orc("o2", "ENVIADO", dia(3)),    // no limite do aviso (3 dias): entra
      orc("o3", "ENVIADO", dia(4)),    // além do aviso: não
      orc("o4", "ENVIADO", dia(-1)),   // já venceu: não (é "Vencido")
      orc("o5", "RASCUNHO", dia(1)),   // não enviado: não
      orc("o6", "ENVIADO", null),      // sem validade: não
      orc("o7", "APROVADO", dia(1)),   // respondido: não
      orc("oX", "ENVIADO", dia(0), "e2"),
    ] });

    const pagar = (id: string, status: string, dataVencimento: Date, empresaId = "e1") => ({
      id, empresaId, numero: `CP-${id}`, fornecedor: "Frio Sul", descricao: "Gás", valorTotal: 100, saldoRestante: 100, status, dataVencimento,
    });
    await prisma.contaPagar.createMany({ data: [
      pagar("p1", "PENDENTE", dia(0)), pagar("p2", "PAGO_PARCIAL", dia(0)), pagar("p3", "PAGO_TOTAL", dia(0)),
      pagar("p4", "PENDENTE", dia(1)), pagar("p5", "VENCIDO", dia(-1)), pagar("p6", "CANCELADO", dia(0)), pagar("pX", "PENDENTE", dia(0), "e2"),
    ] });
    const receber = (id: string, status: string, dataVencimento: Date, empresaId = "e1") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${id}`, descricao: "Contrato", valor: 500, status, dataVencimento,
    });
    await prisma.contaReceber.createMany({ data: [
      receber("r1", "A_RECEBER", dia(0)), receber("r2", "RECEBIDO", dia(0)), receber("r3", "A_RECEBER", dia(1)), receber("rX", "A_RECEBER", dia(0), "e2"),
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("OS sem técnico: sem atividade, atividade em aberto sem técnico, só cancelada — e nada de outra empresa", async () => {
    const c = await contar();
    expect(c.osSemTecnico).toBe(4);
    const ids = (await prisma.ordemServico.findMany({ where: { empresaId: "e1", ...(await import("@/lib/os/sem-tecnico")).whereOsSemTecnico() }, select: { id: true }, orderBy: { id: "asc" } })).map((o: any) => o.id);
    expect(ids).toEqual(["os1", "os2", "os4", "os8"]);
    expect(c.osSemTecnicoId).toBe("os1"); // a mais antiga
    // o toque: a lista de OS com ?tecnico=sem mostra as mesmas 4
    const href = pendencias.itemPendencia("osSemTecnico", c).href;
    expect(href).toBe("/ordens?tecnico=sem&periodo=todos");
    expect(await prisma.ordemServico.count({ where: filtros.whereOrdens("e1", spDaUrl(href)) })).toBe(4);
  });

  it("orçamento vencendo: enviado com a validade de hoje até o aviso da empresa (3 dias; ou o configurado)", async () => {
    let c = await contar();
    expect(c.orcamentosVencendo).toBe(2);
    expect(c.orcamentoVencendoId).toBe("o1"); // o que vence antes
    const href = pendencias.itemPendencia("orcamentosVencendo", c).href;
    expect(href).toBe("/orcamentos?validade=vencendo&periodo=todos");
    const sp = spDaUrl(href);
    const lista = (dias?: number) => prisma.orcamento.count({ where: filtros.whereListaOrcamentos("e1", sp, periodo.lerPeriodo(sp, MEIO_DIA, { permitirTodos: true }), MEIO_DIA, dias) });
    expect(await lista()).toBe(2);
    // a empresa avisa com 4 dias: o o3 entra, no painel e na lista
    await prisma.emailConfig.create({ data: { empresaId: "e1", diasLembreteOrcamentoVencendo: 4 } });
    c = await contar();
    expect(c.orcamentosVencendo).toBe(3);
    const { diasOrcamentoVencendo } = await import("@/lib/orcamentos/ciclo-server");
    expect(await diasOrcamentoVencendo("e1")).toBe(4);
    expect(await diasOrcamentoVencendo("e2")).toBe(3); // sem configuração: o padrão
    expect(await lista(4)).toBe(3);
    await prisma.emailConfig.delete({ where: { empresaId: "e1" } });
  });

  it("virada do dia civil: às 23h30 o que vence hoje ainda conta; às 00h30 virou ontem", async () => {
    const noite = await contar(permissoesTotais(), ANTES_DA_MEIA_NOITE);
    expect(noite.orcamentosVencendo).toBe(2);
    // parte 5c: a OS a conferir saiu do foraDoNumero (vai também para o sino), fora do número vermelho
    expect(noite).toMatchObject({ materiaisAConferir: 0, materialAConferirOsId: null });
    expect(noite.foraDoNumero).toEqual({ contasPagarHoje: 2, contasReceberHoje: 1, contasPagarVencidas: 1, contasReceberVencidas: 0, pedidosAguardando: 0, pedidosAguardandoTotal: 0, semNotificacoes: 0, semNotificacaoTecnicoId: null, pmocOsAtrasadas: 0, pmocAtrasadoId: null, obrasAtrasadas: 0, obraAtrasadaId: null, locaisSemLaudo: 0, localSemLaudo: null, artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null, relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null, avisosChegada: 0, avisoChegadaOsId: null, certificadoBancoDias: null, certificadoDigitalDias: null, cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null, retornosAConfirmar: 0, retornoAConfirmarId: null });
    const madrugada = await contar(permissoesTotais(), DEPOIS_DA_MEIA_NOITE);
    // o1 venceu ontem; o2 (dia 13) segue; o3 (dia 14) entrou no aviso de 3 dias
    expect(madrugada.orcamentosVencendo).toBe(2);
    expect(madrugada.orcamentoVencendoId).toBe("o2");
    // as contas de amanhã (p4, r3) viraram as de hoje
    expect(madrugada.foraDoNumero).toEqual({ contasPagarHoje: 1, contasReceberHoje: 1, contasPagarVencidas: 3, contasReceberVencidas: 1, pedidosAguardando: 0, pedidosAguardandoTotal: 0, semNotificacoes: 0, semNotificacaoTecnicoId: null, pmocOsAtrasadas: 0, pmocAtrasadoId: null, obrasAtrasadas: 0, obraAtrasadaId: null, locaisSemLaudo: 0, localSemLaudo: null, artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null, relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null, avisosChegada: 0, avisoChegadaOsId: null, certificadoBancoDias: null, certificadoDigitalDias: null, cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null, retornosAConfirmar: 0, retornoAConfirmarId: null });
    expect(hojeDiaCivil(DEPOIS_DA_MEIA_NOITE).toISOString()).toBe(dia(1).toISOString());
  });

  it("contas do dia: em aberto que vencem hoje; o número é o da lista que o toque abre (Vence hoje + Hoje)", async () => {
    const c = await contar();
    expect(c.foraDoNumero).toEqual({ contasPagarHoje: 2, contasReceberHoje: 1, contasPagarVencidas: 1, contasReceberVencidas: 0, pedidosAguardando: 0, pedidosAguardandoTotal: 0, semNotificacoes: 0, semNotificacaoTecnicoId: null, pmocOsAtrasadas: 0, pmocAtrasadoId: null, obrasAtrasadas: 0, obraAtrasadaId: null, locaisSemLaudo: 0, localSemLaudo: null, artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null, relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null, avisosChegada: 0, avisoChegadaOsId: null, certificadoBancoDias: null, certificadoDigitalDias: null, cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null, retornosAConfirmar: 0, retornoAConfirmarId: null });
    const hPagar = pendencias.itemPendencia("contasPagarHoje", c).href;
    const hReceber = pendencias.itemPendencia("contasReceberHoje", c).href;
    expect(hPagar).toBe("/financeiro/contas-pagar?card=VENCE_HOJE&periodo=hoje");
    expect(spDaUrl(hPagar)).toEqual({ ...servidor.SP_CONTAS_HOJE });
    const sp = spDaUrl(hPagar);
    const p = periodo.lerPeriodo(sp, MEIO_DIA, { permitirTodos: true });
    expect(await prisma.contaPagar.count({ where: filtros.whereListaPagar("e1", sp, p, MEIO_DIA) })).toBe(2);
    expect(await prisma.contaReceber.count({ where: filtros.whereListaReceber("e1", spDaUrl(hReceber), p, MEIO_DIA) })).toBe(1);
  });

  it("contas vencidas (lacunas do Conta Azul): as em aberto de antes de hoje, de qualquer data; o toque abre Vencidos + Todos com o mesmo número", async () => {
    const c = await contar();
    // p5 (venceu ontem) — p1/p2 vencem hoje, p3 pago, p6 cancelado e pX de outra empresa não contam
    expect([c.foraDoNumero!.contasPagarVencidas, c.foraDoNumero!.contasReceberVencidas]).toEqual([1, 0]);
    const hPagar = pendencias.itemPendencia("contasPagarVencidas", c).href;
    expect(hPagar).toBe("/financeiro/contas-pagar?card=VENCIDO&periodo=todos");
    expect(spDaUrl(hPagar)).toEqual({ ...servidor.SP_CONTAS_VENCIDAS });
    const sp = spDaUrl(hPagar);
    expect(await prisma.contaPagar.count({ where: filtros.whereListaPagar("e1", sp, periodo.lerPeriodo(sp, MEIO_DIA, { permitirTodos: true }), MEIO_DIA) })).toBe(1);
    // no painel, o item fica junto das contas do dia (e não entra no número do sino)
    const escopo = sino.escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false });
    const itens = pendencias.painelDePendencias(c, escopo).flatMap((a: any) => a.itens.map((i: any) => i.id));
    expect(itens).toContain("contasPagarVencidas");
  });

  it("quem vê o quê: só financeiro, só orçamentos, módulo desligado e o técnico no modo técnico", async () => {
    const fin = await contar(SO_FINANCEIRO());
    expect([fin.osSemTecnico, fin.orcamentosVencendo, fin.foraDoNumero]).toEqual([0, 0, { contasPagarHoje: 2, contasReceberHoje: 1, contasPagarVencidas: 1, contasReceberVencidas: 0, pedidosAguardando: 0, pedidosAguardandoTotal: 0, semNotificacoes: 0, semNotificacaoTecnicoId: null, pmocOsAtrasadas: 0, pmocAtrasadoId: null, obrasAtrasadas: 0, obraAtrasadaId: null, locaisSemLaudo: 0, localSemLaudo: null, artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null, relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null, avisosChegada: 0, avisoChegadaOsId: null, certificadoBancoDias: null, certificadoDigitalDias: null, cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null, retornosAConfirmar: 0, retornoAConfirmarId: null }]);
    const orc = await contar(SO_ORCAMENTOS());
    expect([orc.osSemTecnico, orc.orcamentosVencendo, orc.foraDoNumero]).toEqual([0, 2, { contasPagarHoje: 0, contasReceberHoje: 0, contasPagarVencidas: 0, contasReceberVencidas: 0, pedidosAguardando: 0, pedidosAguardandoTotal: 0, semNotificacoes: 0, semNotificacaoTecnicoId: null, pmocOsAtrasadas: 0, pmocAtrasadoId: null, obrasAtrasadas: 0, obraAtrasadaId: null, locaisSemLaudo: 0, localSemLaudo: null, artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null, relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null, avisosChegada: 0, avisoChegadaOsId: null, certificadoBancoDias: null, certificadoDigitalDias: null, cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null, retornosAConfirmar: 0, retornoAConfirmarId: null }]);
    // contas a pagar só com Financeiro › Visualizar; a receber só com Contas a receber
    const soReceber = await contar(montarPermissoes({ financeiro: ["contasReceber"] } as never));
    expect(soReceber.foraDoNumero).toEqual({ contasPagarHoje: 0, contasReceberHoje: 1, contasPagarVencidas: 0, contasReceberVencidas: 0, pedidosAguardando: 0, pedidosAguardandoTotal: 0, semNotificacoes: 0, semNotificacaoTecnicoId: null, pmocOsAtrasadas: 0, pmocAtrasadoId: null, obrasAtrasadas: 0, obraAtrasadaId: null, locaisSemLaudo: 0, localSemLaudo: null, artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null, relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null, avisosChegada: 0, avisoChegadaOsId: null, certificadoBancoDias: null, certificadoDigitalDias: null, cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null, retornosAConfirmar: 0, retornoAConfirmarId: null });
    const tec = await contar(PRESETS.TECNICO, MEIO_DIA, true, "uT");
    expect([tec.osSemTecnico, tec.orcamentosVencendo, tec.foraDoNumero]).toEqual([0, 0, { contasPagarHoje: 0, contasReceberHoje: 0, contasPagarVencidas: 0, contasReceberVencidas: 0, pedidosAguardando: 0, pedidosAguardandoTotal: 0, semNotificacoes: 0, semNotificacaoTecnicoId: null, pmocOsAtrasadas: 0, pmocAtrasadoId: null, obrasAtrasadas: 0, obraAtrasadaId: null, locaisSemLaudo: 0, localSemLaudo: null, artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null, relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null, avisosChegada: 0, avisoChegadaOsId: null, certificadoBancoDias: null, certificadoDigitalDias: null, cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null, retornosAConfirmar: 0, retornoAConfirmarId: null }]);
    // módulos desligados somem como sumiram do menu
    await prisma.empresaModulo.createMany({ data: [{ empresaId: "e1", modulo: "orcamentos", ativo: false }, { empresaId: "e1", modulo: "financeiro", ativo: false }] });
    modulos.esquecerModulos("e1");
    const sem = await contar();
    expect([sem.osSemTecnico, sem.orcamentosVencendo, sem.foraDoNumero]).toEqual([4, 0, { contasPagarHoje: 0, contasReceberHoje: 0, contasPagarVencidas: 0, contasReceberVencidas: 0, pedidosAguardando: 0, pedidosAguardandoTotal: 0, semNotificacoes: 0, semNotificacaoTecnicoId: null, pmocOsAtrasadas: 0, pmocAtrasadoId: null, obrasAtrasadas: 0, obraAtrasadaId: null, locaisSemLaudo: 0, localSemLaudo: null, artsVencendo: 0, artsVencidas: 0, artVencendo: null, artVencida: null, artsSemUso: 0, artSemUso: null, relatoriosSemContato: 0, relatorioSemContatoClienteId: null, relatorioSemContatoCliente: null, avisosChegada: 0, avisoChegadaOsId: null, certificadoBancoDias: null, certificadoDigitalDias: null, cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null, retornosAConfirmar: 0, retornoAConfirmarId: null }]);
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1" } });
    modulos.esquecerModulos("e1");
  });

  it("sino (/api/alertas): OS sem técnico e orçamento vencendo e contas do dia entram no número, o mesmo da tela Pendências", async () => {
    const { GET } = await import("@/app/api/alertas/route");
    // dados do dia de HOJE (relógio real): um orçamento vencendo amanhã e uma conta a pagar de hoje
    const hoje = hojeDiaCivil();
    await prisma.orcamento.create({ data: { id: "oHoje", empresaId: "e1", codigo: "ORC-H", nome: "Instalação", clienteId: "c1", criadoPorId: "uA", tokenPublico: "tk-h", status: "ENVIADO", validadeEm: new Date(hoje.getTime() + 86_400_000) } });
    escritorio();
    const antes = await (await GET()).json();
    expect(antes.osSemTecnico).toBe(4);
    expect(antes.orcamentosVencendo).toBe(1);
    expect(antes.orcamentoVencendoId).toBe("oHoje");
    expect(antes.total).toBe(await totalDaTela());
    // atribuir o técnico tira a OS do número
    await prisma.atividadeOs.update({ where: { id: "a2" }, data: { tecnicoId: "t1" } });
    const atribuida = await (await GET()).json();
    expect([atribuida.osSemTecnico, antes.total - atribuida.total]).toEqual([3, 1]);
    await prisma.atividadeOs.update({ where: { id: "a2" }, data: { tecnicoId: null } });
    // o orçamento respondido sai do número; a conta de hoje entra nele
    await prisma.contaPagar.create({ data: { id: "pHoje", empresaId: "e1", numero: "CP-H", fornecedor: "Frio Sul", descricao: "Gás", valorTotal: 50, saldoRestante: 50, status: "PENDENTE", dataVencimento: hoje } });
    await prisma.orcamento.update({ where: { id: "oHoje" }, data: { status: "APROVADO", respostaVistaEm: new Date() } });
    const depois = await (await GET()).json();
    expect(depois.orcamentosVencendo).toBe(0);
    expect(antes.total - depois.total).toBe(0); // saiu o orçamento e entrou a conta de hoje
    expect(depois.total).toBe(await totalDaTela());
    const painel = await contar(permissoesTotais(), new Date());
    expect(painel.foraDoNumero.contasPagarHoje).toBe(1);
    // a soma dos avisos com marca de lido (totalGeral) continua sem as contas do dia
    expect(painel.total).toBe(depois.totalGeral);
    // o técnico (modo técnico) não recebe nada da empresa pelo sino
    tecnico();
    const t = await (await GET()).json();
    expect([t.osSemTecnico, t.orcamentosVencendo]).toEqual([0, 0]);
    await prisma.contaPagar.delete({ where: { id: "pHoje" } });
    await prisma.orcamento.delete({ where: { id: "oHoje" } });
  });

  it("sino lido (/api/alertas/lidos): o toque tira o aviso do número na hora; volta com um novo ou no outro dia; é de cada pessoa", async () => {
    const { GET } = await import("@/app/api/alertas/route");
    const { POST } = await import("@/app/api/alertas/lidos/route");
    const { assinaturaDoAviso } = await import("@/lib/alertas/lidos");
    const ler = async () => (await GET()).json();
    const tocar = (corpo: unknown) => POST(new Request("http://x/api/alertas/lidos", { method: "POST", body: JSON.stringify(corpo) }) as never);
    // relógio fixo ao meio-dia de Brasília: o "dia" do lido não vira no meio do teste
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
    try {
      escritorio();
      const antes = await ler();
      expect(antes.osSemTecnico).toBe(4);
      // a resposta de orçamento ainda não vista (o7, aprovado pelo cliente): uma só, o link abre o orçamento
      expect([antes.orcamentosRespondidos, antes.orcamentoRespondidoId]).toEqual([1, "o7"]);
      expect([antes.total, antes.lidos]).toEqual([await totalDaTela(), []]);
      // o toque: grava o lido do aviso (com a assinatura que a tela mostrava) e o número cai 4
      expect((await tocar({ campo: "osSemTecnico", assinatura: assinaturaDoAviso(antes, "osSemTecnico") })).status).toBe(200);
      const lido = await ler();
      expect([lido.total, lido.totalGeral, lido.lidos]).toEqual([antes.total - 4, antes.totalGeral, ["osSemTecnico"]]);
      // a tela Pendências desconta o mesmo lido, com o item apagado
      expect(await totalDaTela()).toBe(lido.total);
      const guardado = await prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId: "uA", chave: "sino:lidos" } } });
      expect(guardado.valor).toEqual({ osSemTecnico: { assinatura: "4:os1", dia: "2027-03-10" } });
      // é de cada pessoa: outra pessoa do escritório continua com o número cheio
      escritorio(permissoesTotais(), "uT");
      expect((await ler()).total).toBe(antes.total);
      escritorio();
      // chegou uma OS nova sem técnico: a assinatura muda e o aviso volta a contar (com a nova)
      await prisma.ordemServico.create({ data: { id: "osNova", empresaId: "e1", numero: "OS-N", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Ar quente", status: "ABERTA" } });
      const novo = await ler();
      expect([novo.osSemTecnico, novo.total, novo.lidos]).toEqual([5, antes.total + 1, []]);
      await prisma.ordemServico.delete({ where: { id: "osNova" } });
      expect((await ler()).total).toBe(antes.total - 4); // a mesma situação de quando foi lido
      // no outro dia, com a situação ainda de pé, volta a contar
      vi.setSystemTime(new Date(MEIO_DIA.getTime() + 86_400_000));
      const amanha = await ler();
      expect([amanha.osSemTecnico, amanha.lidos, amanha.total]).toEqual([4, [], await totalDaTela()]);
      vi.setSystemTime(MEIO_DIA);
      // o que não é aviso do número, ou sem assinatura: recusado; sem sessão: 401
      expect((await tocar({ campo: "contasPagarHoje", assinatura: "1:" })).status).toBe(400);
      expect((await tocar({ campo: "osSemTecnico" })).status).toBe(400);
      expect((await tocar({ campo: "toString", assinatura: "1:" })).status).toBe(400);
      sessao.atual = null;
      expect((await tocar({ campo: "osSemTecnico", assinatura: "4:os1" })).status).toBe(401);
    } finally {
      vi.useRealTimers();
      await prisma.preferenciaUsuario.deleteMany({ where: { chave: "sino:lidos" } });
    }
  });

  it("dispensar (/api/alertas/dispensados): some de Pendências e do sino, não volta com registro novo nem no outro dia, e é de cada pessoa", async () => {
    const { GET } = await import("@/app/api/alertas/route");
    const { POST } = await import("@/app/api/alertas/dispensados/route");
    const { default: Pagina } = await import("@/app/(dashboard)/pendencias/page");
    const ler = async () => (await GET()).json();
    const html = async () => renderToStaticMarkup(await Pagina());
    const gravar = (corpo: unknown) => POST(new Request("http://x/api/alertas/dispensados", { method: "POST", body: JSON.stringify(corpo) }) as never);
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
    try {
      escritorio();
      const antes = await ler();
      expect([antes.osSemTecnico, antes.orcamentosRespondidos]).toEqual([4, 1]);
      let h = await html();
      expect(h).toContain('data-dispensar-alerta="osSemTecnico"');
      expect(h).toContain('data-pendencia="orcamentosRespondidos"'); // só o sino mostrava; pede ação, então entra na área e no total
      expect(h).not.toContain('data-recolhido="dispensados"');
      // Dois toques ao mesmo tempo: um não apaga o outro
      expect((await Promise.all([gravar({ id: "osSemTecnico", dispensar: true }), gravar({ id: "orcamentosRespondidos", dispensar: true })])).map((r) => r.status)).toEqual([200, 200]);
      const depois = await ler();
      expect([depois.osSemTecnico, depois.orcamentosRespondidos, depois.total, depois.totalGeral]).toEqual([0, 0, antes.total - 5, antes.totalGeral - 5]);
      h = await html();
      expect(h).not.toContain('data-pendencia="osSemTecnico"');
      expect(h).not.toContain('data-pendencia="orcamentosRespondidos"');
      expect(await totalDaTela()).toBe(depois.total);
      expect(h).toContain('data-alerta-dispensado="osSemTecnico"');
      // Registro novo e outro dia: continua dispensado
      await prisma.ordemServico.create({ data: { id: "osNova", empresaId: "e1", numero: "OS-N", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Ar quente", status: "ABERTA" } });
      vi.setSystemTime(new Date(MEIO_DIA.getTime() + 86_400_000));
      expect((await ler()).osSemTecnico).toBe(0);
      vi.setSystemTime(MEIO_DIA);
      await prisma.ordemServico.delete({ where: { id: "osNova" } });
      // É de cada pessoa; e quem não vê OS não lê o nome do alerta nos dispensados
      escritorio(permissoesTotais(), "uT");
      expect((await ler()).total).toBe(antes.total);
      escritorio(SO_FINANCEIRO());
      expect(await html()).not.toContain('data-alerta-dispensado="osSemTecnico"');
      escritorio();
      // Mostrar de novo devolve tudo
      await gravar({ id: "osSemTecnico", dispensar: false }); await gravar({ id: "orcamentosRespondidos", dispensar: false });
      expect((await ler()).total).toBe(antes.total);
      // Alerta que não existe: recusado; sem sessão: 401
      for (const c of [{ id: "naoExiste", dispensar: true }, { id: "toString", dispensar: true }, { id: "osSemTecnico" }]) expect((await gravar(c)).status).toBe(400);
      sessao.atual = null;
      expect((await gravar({ id: "osSemTecnico", dispensar: true })).status).toBe(401);
    } finally {
      vi.useRealTimers();
      await prisma.preferenciaUsuario.deleteMany({ where: { chave: "sino:dispensados" } });
    }
  });

  it("um total só: o número do sino é o da tela Pendências em todo perfil, com e sem dispensado", async () => {
    const { GET } = await import("@/app/api/alertas/route");
    const { gravarDispensado } = await import("@/lib/alertas/dispensados-server");
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
    try {
      const perfis: [string, () => void][] = [["total", () => escritorio()], ["financeiro", () => escritorio(SO_FINANCEIRO())], ["orçamentos", () => escritorio(SO_ORCAMENTOS())],
        ...Object.entries(PRESETS).map(([nome, p]) => [nome, () => escritorio(p as Permissoes)] as [string, () => void]), ["técnico", tecnico]];
      const totais: Record<string, number> = {};
      for (const dispensar of [false, true]) {
        if (dispensar) for (const id of ["osSemTecnico", "contasPagarHoje", "despesasDuplicadas"] as const) await gravarDispensado("uA", id, true);
        for (const [nome, entrar] of perfis) {
          entrar();
          const { total } = await (await GET()).json();
          expect(await totalDaTela(), `${nome}, dispensar ${dispensar}`).toBe(total);
          totais[`${nome}:${dispensar}`] = total;
        }
      }
      // 4 OS sem técnico, 2 contas a pagar de hoje e 1 despesa parecida
      expect(totais["total:false"] - totais["total:true"]).toBe(7);
      expect(totais["financeiro:false"]).toBeGreaterThan(0);
      expect(totais["técnico:false"]).toBe(0);
    } finally {
      vi.useRealTimers();
      await prisma.preferenciaUsuario.deleteMany({ where: { chave: "sino:dispensados" } });
    }
  });

  it("a tela /pendencias: as áreas de quem vê, o toque de cada item e o vazio do técnico", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/pendencias/page");
    const html = async () => renderToStaticMarkup(await Pagina());
    escritorio();
    let h = await html();
    expect(h).toContain("Pendências de hoje");
    expect(h).toMatch(/data-area="operacao"/);
    expect(h).toContain('data-pendencia="osSemTecnico"');
    expect(h).toContain('href="/ordens?tecnico=sem&amp;periodo=todos"');
    escritorio(SO_FINANCEIRO(), "uF");
    h = await html();
    expect(h).not.toMatch(/data-area="operacao"/);
    expect(h).not.toContain('data-pendencia="osSemTecnico"');
    tecnico();
    h = await html();
    expect(h).toContain("data-pendencias-vazio");
    expect(h).toContain("Nenhuma pendência hoje.");
  });

  it("sino (24/12): ressalva, avaliação baixa, confirmação e orçamento a fazer abrem a lista com as mesmas OS do número", async () => {
    const { rotuloDoAvisoOs, urlDoAvisoOs } = await import("@/lib/listas/avisos-os");
    const cliente = await prisma.cliente.findFirst({ where: { empresaId: "e1" }, select: { id: true } });
    const os = async (id: string, extra = {}) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `AV-${id}`, clienteId: cliente.id, criadoPorId: "uA", descricao: "x", status: "CONCLUIDA", ...extra } });
    const aceite = (ordemServicoId: string, extra = {}) => prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId, token: `tk-${ordemServicoId}`, situacao: "CONFIRMADO", confirmadoEm: MEIO_DIA, ...extra } });
    for (const id of ["r1", "r2", "b1", "b2", "c1", "c2", "c3", "visto", "pend"]) await os(id);
    await os("canc", { status: "CANCELADA" });
    await aceite("r1", { ressalva: "Faltou limpar" }); await aceite("r2", { ressalva: "Ruído", avaliacao: 1 }); await aceite("b1", { avaliacao: 1 }); await aceite("b2", { avaliacao: 2 });
    await aceite("c1"); await aceite("c2", { avaliacao: 5 }); await aceite("c3", { avaliacao: 3 });
    await aceite("visto", { ressalva: "Já vista", vistoEm: MEIO_DIA }); await aceite("pend", { situacao: "PENDENTE", confirmadoEm: null }); await aceite("canc", { ressalva: "OS cancelada" });
    const orc = (ordemServicoId: string, dias: number) => prisma.osPendenciaOrcamento.create({ data: { empresaId: "e1", ordemServicoId, origem: "TECNICO", prazoEm: new Date(MEIO_DIA.getTime() + dias * 86_400_000) } });
    await orc("r1", -1); await orc("r2", -2); await orc("c1", 1); await orc("c2", 2); await orc("c3", 3);
    const n = await contar();
    const lista = async (aviso: string) => {
      expect(rotuloDoAvisoOs(aviso)).toBeTruthy();
      const w = filtros.whereOrdens("e1", spDaUrl(urlDoAvisoOs(aviso as any)), MEIO_DIA);
      return (await prisma.ordemServico.findMany({ where: w, select: { id: true }, orderBy: { id: "asc" } })).map((o: any) => o.id);
    };
    expect(await lista("ressalva")).toEqual(["r1", "r2"]);
    expect(await lista("nota-baixa")).toEqual(["b1", "b2"]);
    expect(await lista("confirmado")).toHaveLength(n.aceitesConfirmados ?? -1);
    expect([n.aceitesRessalva, n.avaliacoesBaixas]).toEqual([2, 2]);
    expect(await lista("orcamento-vencido")).toHaveLength(n.orcamentosAFazerVencidos ?? -1);
    expect(await lista("orcamento-no-prazo")).toHaveLength(n.orcamentosAFazer ?? -1);
    expect(n.orcamentosAFazerVencidos).toBeGreaterThanOrEqual(2);
    // valor que não existe: a lista abre sem o filtro, não vazia
    expect(rotuloDoAvisoOs("inventado")).toBeNull();
    expect(JSON.stringify(filtros.whereOrdens("e1", { aviso: "constructor", periodo: "todos" }, MEIO_DIA))).toBe(JSON.stringify(filtros.whereOrdens("e1", { periodo: "todos" }, MEIO_DIA)));
  });
});
