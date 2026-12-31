/**
 * PORTAL, RODADA 3 (PR 1): Início e Chamados num PostgreSQL real (schema descartável):
 *  - cada OS é chamado OU visita programada, nunca as duas: a recorrente do contrato e a de um tipo usado na recorrência
 *    do contrato só aparecem em "Próxima visita"; o chamado do portal e a corretiva, só em "Chamados abertos";
 *  - o título é o serviço (tipo das atividades ou do problema) e o número fica de apoio;
 *  - "Aguardando você": orçamento para aprovar (com valor só para quem vê valores; sem, só o endereçado ao contato),
 *    serviço concluído para confirmar; sem nada pendente, o bloco não aparece;
 *  - a aba "Visitas programadas" nos Chamados; e nada de outra empresa.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-rodada3-inicio-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_r3_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));

// O filtro de local do Início é um componente do navegador (troca a URL): aqui só a marcação
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ replace: () => {} }),
  usePathname: () => "/portal/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const TUDO = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true, verFinanceiro: true, verBoletos: true, verValores: true };
const entrar = (permissoes: Record<string, boolean> = TUDO, id = "ct1", empresaId = "e1", clienteId = "c1") => {
  sessao.portal = { user: { id, empresaId, clienteId, clienteNome: "Clínica Fictícia", email: null, permissoes } };
};
const daqui = (dias: number) => new Date(Date.now() + dias * 864e5);
/** O trecho do HTML de um bloco (pelo atributo data-*), para saber em QUAL bloco a OS apareceu */
const bloco = (html: string, attr: string) => {
  const i = html.indexOf(attr);
  if (i < 0) return "";
  const fim = html.indexOf("</section>", i);
  return html.slice(i, fim < 0 ? undefined : fim);
};

describe.skipIf(!URL_PG)("Portal rodada 3, PR 1: Início e Chamados (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    // as visitas do teste têm data fixa (20/12 e 22/12/2026): o "hoje" fica antes delas, senão viram "amanhã" e passado
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T15:00:00Z"), shouldAdvanceTime: true });
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "11222333000262" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Paula" },
      { id: "ct2", empresaId: "e1", clienteId: "c1", nome: "Rui" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Recepção" } });
    await prisma.tipoOs.createMany({ data: [
      { id: "toPrev", empresaId: "e1", nome: "Manutenção preventiva" },
      { id: "toCorr", empresaId: "e1", nome: "Manutenção corretiva" },
      { id: "toE2", empresaId: "e2", nome: "Manutenção preventiva" },
    ] });
    await prisma.tipoProblema.create({ data: { id: "tp1", empresaId: "e1", nome: "Vazando água" } });
    // A configuração DA EMPRESA diz o que é visita: o tipo usado na recorrência do contrato
    await prisma.contrato.create({ data: {
      id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: daqui(-60), tipoOsRecorrenciaId: "toPrev",
    } });
    // A outra empresa usa o mesmo nome de tipo na recorrência: não muda nada na e1
    await prisma.contrato.create({ data: {
      id: "k2", empresaId: "e2", clienteId: "c2", numero: "CT-9", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: daqui(-60), tipoOsRecorrenciaId: "toE2",
    } });

    const os = (id: string, numero: string, extra: Record<string, unknown>) => prisma.ordemServico.create({ data: {
      id, numero, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId: "un1", descricao: "Serviço", prioridade: "NORMAL", status: "AGENDADA", ...extra,
    } });
    // Visita da recorrência do contrato
    await os("osRec", "OS-101", { origem: "RECORRENTE", previsaoConclusao: daqui(5), descricao: "Preventiva mensal" });
    // Lançada pelo escritório com o tipo da recorrência: visita
    await os("osTipo", "OS-102", { previsaoConclusao: daqui(9), descricao: "Lançada à mão" });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "osTipo", titulo: "Preventiva", tipoOsId: "toPrev" } });
    // Corretiva lançada pelo escritório: chamado
    await os("osCorr", "OS-103", { previsaoConclusao: daqui(2), descricao: "Troca de capacitor" });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "osCorr", titulo: "Corretiva", tipoOsId: "toCorr" } });
    // Chamado aberto pelo cliente no portal, ainda sem atividade: o título é o tipo do problema
    await os("osPortal", "OS-104", { origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", previsaoConclusao: null, descricao: "[Vazando água] Split da recepção", tipoProblemaId: "tp1", contatoOrigemId: "ct1" });
    // Concluída à espera da confirmação do cliente
    await os("osConc", "OS-105", { status: "CONCLUIDA", dataConclusao: daqui(-1), descricao: "Limpeza" });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "osConc", titulo: "Corretiva", tipoOsId: "toCorr", status: "CONCLUIDA" } });
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: "osConc", token: "tok-aceite" } });
    // OS da outra empresa (nunca aparece)
    await prisma.ordemServico.create({ data: {
      id: "osE2", numero: "OS-900", empresaId: "e2", clienteId: "c2", criadoPorId: "u2", descricao: "Da outra empresa", prioridade: "NORMAL", status: "AGENDADA", origem: "RECORRENTE",
    } });
    // Orçamentos enviados: um endereçado à Paula, outro ao Rui
    await prisma.orcamento.createMany({ data: [
      { id: "orc1", empresaId: "e1", clienteId: "c1", criadoPorId: "u1", codigo: "ORC-1", nome: "Split novo", status: "ENVIADO", totalGeral: 952.4, validadeEm: daqui(10), tokenPublico: "pub-1", contatoClienteId: "ct1" },
      { id: "orc2", empresaId: "e1", clienteId: "c1", criadoPorId: "u1", codigo: "ORC-2", nome: "Cortina de ar", status: "ENVIADO", totalGeral: 300, validadeEm: daqui(10), tokenPublico: "pub-2", contatoClienteId: "ct2" },
      { id: "orc3", empresaId: "e1", clienteId: "c1", criadoPorId: "u1", codigo: "ORC-3", nome: "Vencido", status: "ENVIADO", totalGeral: 1, validadeEm: daqui(-3), tokenPublico: "pub-3", contatoClienteId: "ct1" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
    vi.useRealTimers();
  });

  it("Início: os chamados abertos num bloco, a próxima visita (de chamado ou de preventiva) no outro", async () => {
    entrar();
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const html = renderToStaticMarkup(await Inicio({}));

    const chamados = bloco(html, "data-inicio-chamados");
    // a corretiva (daqui a 2 dias) e o chamado do portal ainda sem dia; a preventiva não é chamado
    expect(chamados).toContain("OS-103");
    expect(chamados).toContain("OS-104");
    expect(chamados).not.toContain("OS-101");
    expect(chamados.indexOf("OS-103")).toBeLessThan(chamados.indexOf("OS-104"));
    // a resposta em palavras, no lugar do estado e da data
    expect(chamados).toMatch(/data-quando-os[^>]*>[\s\S]*?Técnico vem \d{2}\/\d{2}</);
    expect(chamados).toContain("Aguardando agendamento");
    expect(chamados).not.toMatch(/Visita \d{2}\/\d{2}\/\d{4}/);
    // uma só, a primeira marcada (a de chamado, em 2 dias); as preventivas de 5 e 9 dias ficam na Agenda
    const visita = bloco(html, "data-inicio-visita");
    expect(visita).toContain("Próxima visita");
    expect(visita.match(/data-linha-os/g)).toHaveLength(1);
    expect(visita).toContain('href="/portal/chamados/osCorr"');
    expect(visita).toContain('href="/portal/agenda"');
    // Nada da outra empresa
    expect(html).not.toContain("OS-900");
    expect(html).not.toContain("Da outra empresa");
  });

  it("PC-25: sem o nome do cliente como subtítulo (já está no topo)", async () => {
    entrar();
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const html = renderToStaticMarkup(await Inicio({}));
    const cabeca = html.slice(0, html.indexOf("</header>"));
    expect(cabeca).toContain("Início");
    expect(cabeca).not.toContain("Clínica Fictícia");
  });

  it("o título é o serviço; o número fica de apoio", async () => {
    entrar();
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const html = renderToStaticMarkup(await Inicio({}));
    expect(html).toMatch(/data-servico-os[^>]*>Manutenção corretiva</);
    expect(html).toMatch(/data-servico-os[^>]*>Vazando água</);
    expect(html).toMatch(/data-numero-os[^>]*>OS-103</);
    expect(html).toMatch(/data-onde-os[^>]*><span[^>]*>Recepção</);
  });

  it("Para aprovar ou assinar: orçamento válido e serviço para confirmar, na ordem; os quatro blocos na mesma ordem sempre", async () => {
    entrar();
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const html = renderToStaticMarkup(await Inicio({}));
    const ordem = ["data-inicio-chamados", "data-inicio-visita", "data-inicio-aprovar", "data-inicio-boletos"].map((b) => html.indexOf(b));
    expect(ordem.every((p) => p > -1)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    const bl = bloco(html, "data-inicio-aprovar");
    expect(bl).toContain("Para aprovar ou assinar");
    // quem vê valores vê os dois orçamentos válidos (o vencido não pede mais ação)
    expect(bl).toContain("Orçamento Nº 1");
    expect(bl).toContain("Orçamento Nº 2");
    expect(bl).not.toContain("Orçamento Nº 3");
    expect(bl).toMatch(/952,40/);
    expect(bl).toContain('href="/orcamento/pub-1?origem=portal"');
    // o serviço concluído para confirmar, com o link público do aceite
    expect(bl).toContain("OS-105");
    expect(bl).toContain("tok-aceite");
    expect(bl.indexOf("Orçamento Nº 1")).toBeLessThan(bl.indexOf("OS-105"));
    expect(bl).not.toMatch(/[·—–]/);
  });

  it("sem 'ver valores': só o orçamento endereçado ao contato, sem valor", async () => {
    entrar({ verOS: true, abrirChamados: true });
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const bl = bloco(renderToStaticMarkup(await Inicio({})), "data-inicio-aprovar");
    expect(bl).toContain("Orçamento Nº 1");
    expect(bl).not.toContain("Orçamento Nº 2");
    expect(bl).not.toMatch(/R\$/);
  });

  it("Boletos em aberto: uma linha por cobrança, da que vence antes, com Pagar; só para quem abre as Faturas (P-4)", async () => {
    const conta = (id: string, dias: number, extra: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: `Mensalidade ${id} — Clínica`, valor: 300, status: "A_RECEBER" as const,
      dataVencimento: daqui(dias), dataCompetencia: daqui(dias), ...extra,
    });
    await prisma.contaReceber.createMany({ data: [
      conta("b20", 20), conta("b5", 5, { boletoId: "bol-5", boletoStatus: "EMITIDO", formaPagamento: "BOLETO" }), conta("b30", 30), conta("b40", 40),
      conta("bVelha", -40, { status: "ATRASADO", valorRecebido: 100 }), conta("bPaga", 1, { status: "RECEBIDO" }),
      conta("bOutra", 1, { empresaId: "e2", clienteId: "c2" }),
    ] });
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    vi.stubEnv("AUTH_SECRET", "segredo-de-teste");
    entrar();
    const bl = bloco(renderToStaticMarkup(await Inicio({})), "data-inicio-boletos");
    vi.unstubAllEnvs();
    // três linhas, a vencida primeiro; o total conta as cinco e "Ver todos" leva às Faturas
    expect(bl).toContain('data-inicio-boletos="5"');
    expect(bl.match(/data-item-aguardando="boleto"/g)).toHaveLength(3);
    expect(bl.indexOf("Mensalidade bVelha")).toBeLessThan(bl.indexOf("Mensalidade b5"));
    expect(bl.indexOf("Mensalidade b5")).toBeLessThan(bl.indexOf("Mensalidade b20"));
    expect(bl).not.toContain("— Clínica");
    // o saldo da que já foi paga em parte, e o Vencido só nela
    expect(bl).toMatch(/200,00/);
    expect(bl.match(/>Vencido</g)).toHaveLength(1);
    // com boleto no banco, o clique abre a página dele; sem boleto, as Faturas
    expect(bl).toMatch(/<a href="\/boleto\/b5\.[^"]+" target="_blank"[^>]*>[\s\S]*?Pagar</);
    expect(bl.match(/data-acao-aguardando[^>]*>Pagar</g)).toHaveLength(1);
    expect(bl).toContain('href="/portal/financeiro"');
    for (const fora of ["bPaga", "bOutra", "b30", "b40"]) expect(bl).not.toContain(`Mensalidade ${fora}`);
    // sem ver valores: o boleto, sem o valor
    entrar({ ...TUDO, verValores: false });
    expect(bloco(renderToStaticMarkup(await Inicio({})), "data-inicio-boletos")).not.toMatch(/R\$/);
    // só "Ver boletos" (sem Ver financeiro) ou só "Ver financeiro": as Faturas responderiam "Sem acesso" ou viriam sem boleto
    for (const falta of ["verFinanceiro", "verBoletos"]) {
      entrar({ ...TUDO, [falta]: false });
      const html = renderToStaticMarkup(await Inicio({}));
      expect(html).not.toContain("data-inicio-boletos");
      expect(html).not.toContain("Mensalidade");
    }
    await prisma.contaReceber.deleteMany({ where: { id: { startsWith: "b" } } });
  });

  it("sem nada pendente, cada bloco diz isso numa linha", async () => {
    await prisma.orcamento.updateMany({ where: { empresaId: "e1" }, data: { status: "APROVADO" } });
    await prisma.osAceite.update({ where: { ordemServicoId: "osConc" }, data: { situacao: "CONFIRMADO" } });
    entrar();
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const html = renderToStaticMarkup(await Inicio({}));
    expect(bloco(html, "data-inicio-aprovar")).toContain("Nada para aprovar ou assinar.");
    expect(bloco(html, "data-inicio-boletos")).toContain("Nenhum boleto em aberto.");
    expect(html).not.toContain("Precisa de você");
    expect(html).not.toContain("data-inicio-avisos");
  });

  it("só 'abrir chamados' (sem ver OS): os chamados, sem as visitas programadas", async () => {
    entrar({ abrirChamados: true });
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const html = renderToStaticMarkup(await Inicio({}));
    expect(html).toContain("OS-104");
    expect(html).not.toContain("OS-101");
    // PC-03: acompanha só o que abriu (a corretiva lançada pelo escritório não aparece)
    expect(html).not.toContain("OS-103");
  });

  it("PC-03: só 'abrir chamados' vê os chamados que ELE abriu: lista, detalhe e Início (o de outro contato não abre)", async () => {
    const { default: Chamados } = await import("@/app/(portal)/portal/(protegido)/chamados/page");
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    // Na aba Todos (?aba=todos), para a conta valer para chamados e visitas
    const todosOs = { searchParams: Promise.resolve({ aba: "todos" }) };
    entrar({ abrirChamados: true }, "ct1");
    const minha = renderToStaticMarkup(await Chamados(todosOs));
    expect(minha).toContain("OS-104");
    for (const n of ["OS-101", "OS-102", "OS-103", "OS-105"]) expect(minha).not.toContain(n);
    expect(await detalhe("osPortal")).toContain("Split da recepção");
    await expect(detalhe("osCorr")).rejects.toThrow();

    entrar({ abrirChamados: true }, "ct2");
    expect(renderToStaticMarkup(await Chamados({ searchParams: Promise.resolve({ aba: "todos" }) }))).not.toContain("OS-104");
    expect(renderToStaticMarkup(await Inicio({}))).not.toContain("OS-104");
    await expect(detalhe("osPortal")).rejects.toThrow();

    // Com 'ver OS', todas as do cliente
    entrar(undefined, "ct2");
    const todas = renderToStaticMarkup(await Chamados({ searchParams: Promise.resolve({ aba: "todos" }) }));
    for (const n of ["OS-101", "OS-103", "OS-104"]) expect(todas).toContain(n);
  });

  // ── PR 2: a linha do tempo do chamado ──
  const detalhe = async (id: string) => {
    const { default: Detalhe } = await import("@/app/(portal)/portal/(protegido)/chamados/[id]/page");
    return renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id }) }) as any);
  };
  const situacao = (html: string, etapa: string) => html.match(new RegExp(`data-marco="${etapa}" data-situacao="(\\w+)"`))?.[1] ?? null;
  const trechoMarco = (html: string, etapa: string) => {
    const i = html.indexOf(`data-marco="${etapa}"`);
    return i < 0 ? "" : html.slice(i, html.indexOf("</li>", i));
  };

  it("PR 2: chamado recém-aberto: aberto é o passo atual, o aceite vem a seguir; o histórico interno não aparece", async () => {
    await prisma.osHistorico.create({ data: { ordemServicoId: "osPortal", usuarioId: "u1", acao: "Nota interna da equipe", detalhes: "renegociar" } });
    entrar();
    const html = await detalhe("osPortal");
    expect(situacao(html, "aberto")).toBe("atual");
    expect(trechoMarco(html, "aberto")).toContain("Chamado aberto");
    expect(situacao(html, "aceito")).toBe("proximo");
    expect(situacao(html, "concluido")).toBe("proximo");
    expect(html).not.toContain("Nota interna da equipe");
    expect(html).not.toContain("renegociar");
  });

  it("PR 2: aceito, agendado e técnico a caminho, com o nome do técnico, dos registros reais", async () => {
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000" } });
    const visita = new Date("2026-12-20T17:00:00Z");
    await prisma.ordemServico.update({ where: { id: "osPortal" }, data: { status: "AGENDADA", previsaoConclusao: visita } });
    const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "osPortal", titulo: "Atendimento", tipoOsId: "toCorr", tecnicoId: "t1", dataAgendada: visita } });
    await prisma.osHistorico.create({ data: { ordemServicoId: "osPortal", usuarioId: "u1", acao: "Solicitação aceita", detalhes: "AGUARDANDO_ATENDIMENTO → AGENDADA", criadoEm: new Date("2026-12-04T13:00:00Z") } });
    entrar();
    let html = await detalhe("osPortal");
    expect(situacao(html, "aberto")).toBe("feito");
    expect(situacao(html, "aceito")).toBe("feito");
    expect(trechoMarco(html, "aceito")).toContain("04/12/2026 10:00");
    expect(situacao(html, "agendado")).toBe("atual");
    expect(trechoMarco(html, "agendado")).toContain("Visita 20/12/2026 14:00");
    expect(trechoMarco(html, "agendado")).toContain("João Silva");
    expect(situacao(html, "a-caminho")).toBe("proximo");

    await prisma.atividadeAviso.create({ data: {
      empresaId: "e1", atividadeId: at.id, evento: "A_CAMINHO", dia: new Date("2026-12-20T00:00:00Z"), registradoEm: new Date("2026-12-20T16:30:00Z"), usuarioId: "u1",
    } });
    // O toque de outro dia não vale (varredura 23/12: caminhoValendo); no dia dele, meia hora depois, o técnico está a caminho
    expect(situacao(await detalhe("osPortal"), "agendado")).toBe("atual");
    const relogio = new Date();
    vi.setSystemTime(new Date("2026-12-20T17:00:00Z"));
    html = await detalhe("osPortal");
    vi.setSystemTime(relogio);
    expect(situacao(html, "agendado")).toBe("feito");
    expect(situacao(html, "a-caminho")).toBe("atual");
    expect(trechoMarco(html, "a-caminho")).toContain("Técnico a caminho");
    expect(trechoMarco(html, "a-caminho")).toContain("20/12/2026 13:30");
    expect(trechoMarco(html, "a-caminho")).toContain("João Silva");
    // o topo acompanha a linha do tempo (a OS continua AGENDADA no sistema)
    expect(html).toMatch(/data-status-chamado="AGENDADA"[^>]*>.*?Técnico a caminho</);
    // padrão visual: data e hora sem "às"
    expect(html).not.toMatch(/\d{4} às \d{2}/);
  });

  it("PR 2: concluído e confirmado: a confirmação é a última etapa, com quem confirmou", async () => {
    await prisma.osAceite.update({ where: { ordemServicoId: "osConc" }, data: { situacao: "CONFIRMADO", nome: "Paula Andrade", confirmadoEm: new Date("2026-12-04T15:00:00Z") } });
    entrar();
    const html = await detalhe("osConc");
    expect(situacao(html, "concluido")).toBe("feito");
    expect(situacao(html, "confirmacao")).toBe("atual");
    expect(trechoMarco(html, "confirmacao")).toContain("Confirmado pelo cliente");
    expect(trechoMarco(html, "confirmacao")).toContain("Paula Andrade");
    // OS lançada pelo escritório: sem a etapa de aceite do chamado
    expect(html).not.toContain('data-marco="aceito"');
    expect(html).toContain('data-aceite-chamado="CONFIRMADO"');
  });

  it("PR 2: na visita programada, sem 'Abertura' no topo e sem data na etapa; a visita sem horário mostra só a data", async () => {
    const dia = new Date("2026-12-22T15:00:00Z"); // o meio-dia de Brasília do cronograma
    await prisma.ordemServico.update({ where: { id: "osRec" }, data: { previsaoConclusao: dia } });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "osRec", titulo: "Preventiva", tipoOsId: "toPrev", tecnicoId: "t1", dataAgendada: dia, semHorario: true } });
    await prisma.tecnico.update({ where: { id: "t1" }, data: { especialidades: ["Split", "VRF", "PMOC"] } });
    entrar();
    const html = await detalhe("osRec");
    expect(html).not.toContain("data-abertura-chamado");
    expect(html).not.toContain("Abertura");
    expect(trechoMarco(html, "aberto")).toContain("Visita programada");
    expect(trechoMarco(html, "aberto")).not.toContain("data-marco-quando");
    expect(trechoMarco(html, "agendado")).toContain("Visita 22/12/2026<");
    expect(trechoMarco(html, "agendado")).not.toContain("12:00");
    // Detalhes: o nome numa linha, as especialidades na de apoio, sem travessão nem "especialista em"
    expect(html).toMatch(/data-portal-tecnico[^>]*><p[^>]*>João Silva<\/p><p[^>]*data-portal-especialidades[^>]*>Split, VRF e PMOC</);
    expect(html).not.toContain("especialista em");

    // No Início, o chamado com hora marcada diz quando o técnico vem, com a hora (a visita sem horário, sem hora:
    // portal-rodada3-inicio.test.ts, quandoOTecnicoVem; aqui ela está a mais de 7 dias e fica na Agenda)
    // As visitas têm data fixa (20/12 e 22/12): o relógio fica em 14/12, meio-dia de Brasília, para o rótulo
    // não virar "amanhã", "hoje" ou "A reagendar" conforme o dia em que o teste roda. Só o Date é trocado.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    try {
      const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
      const inicio = renderToStaticMarkup(await Inicio({}));
      expect(inicio).toContain("Técnico vem 20/12, 14:00");
      expect(inicio).not.toContain("12:00");
      const { default: Chamados } = await import("@/app/(portal)/portal/(protegido)/chamados/page");
      const lista = renderToStaticMarkup(await Chamados({}));
      // (abre na aba "Chamados em aberto": a visita sem horário é a mesma função do Início, textoDaVisita)
      expect(lista).toMatch(/data-visita-os[^>]*>20\/12\/2026 14:00</);
      expect(lista).not.toContain("12:00");
    } finally {
      vi.useRealTimers();
    }

    // O chamado aberto pelo cliente continua com a abertura no topo e na etapa
    const chamado = await detalhe("osPortal");
    expect(chamado).toContain("data-abertura-chamado");
    expect(trechoMarco(chamado, "aberto")).toContain("data-marco-quando");
  });

  it("PR 2: a OS de outra empresa não abre", async () => {
    entrar();
    await expect(detalhe("osE2")).rejects.toThrow();
  });

  it("Chamados: as abas separam chamado e visita programada", async () => {
    entrar();
    const { default: Chamados } = await import("@/app/(portal)/portal/(protegido)/chamados/page");
    const html = renderToStaticMarkup(await Chamados({}));
    expect(html).toContain("Chamados em aberto");
    expect(html).toContain("Visitas programadas");
    expect(html).toContain("OS-103");
    expect(html).toContain("OS-104");
    expect(html).not.toContain("OS-900");
  });

  it("o que saiu do Início: última visita, PMOC em dia e a lista de equipamentos; com um local só, sem filtro", async () => {
    entrar();
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const html = renderToStaticMarkup(await Inicio({}));
    for (const t of ["Última visita", "data-inicio-pmoc", "data-inicio-equipamentos", "Documentos e PMOC", "data-filtro-local-portal"]) expect(html).not.toContain(t);
  });

  it("painel PR 2: com dois locais, o filtro vale para os chamados e as visitas; o que falta aprovar mostra tudo; Abrir chamado leva o local", async () => {
    await prisma.unidade.create({ data: { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Sala B" } });
    await prisma.unidade.create({ data: { id: "unE2", empresaId: "e2", clienteId: "c2", nome: "Da outra" } });
    const os = (id: string, numero: string, extra: Record<string, unknown>) => prisma.ordemServico.create({ data: {
      id, numero, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId: "un2", descricao: "Serviço", prioridade: "NORMAL", status: "AGENDADA", ...extra,
    } });
    await os("osB1", "OS-110", { previsaoConclusao: daqui(1), descricao: "Ar da sala B" });
    // Data fixa: a OS-105 (osConc) nasceu no relógio fixo do beforeAll (09/12, 15:00 UTC); com daqui(-10) no relógio
    // real, depois das 15:00 UTC a da Sala B ficava mais nova e virava a "última visita" de todos os locais
    await os("osB2", "OS-111", { status: "CONCLUIDA", dataConclusao: new Date("2026-12-01T12:00:00Z"), descricao: "Limpeza da sala B" });
    await prisma.orcamento.create({ data: { id: "orc4", empresaId: "e1", clienteId: "c1", criadoPorId: "u1", codigo: "ORC-4", nome: "Sala A", status: "ENVIADO", totalGeral: 10, validadeEm: daqui(10), tokenPublico: "pub-4", contatoClienteId: "ct1" } });
    entrar();
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const comLocal = (local: string) => Inicio({ searchParams: Promise.resolve({ local }) });

    // Todos os locais: o filtro aparece, com os dois locais do cliente (o da outra empresa não)
    const todos = renderToStaticMarkup(await Inicio({}));
    expect(todos).toContain("data-filtro-local-portal");
    expect(todos).toContain("Todos os locais");
    expect(todos).toContain("Sala B");
    expect(todos).not.toContain("Da outra");
    expect(bloco(todos, "data-inicio-chamados")).toContain("OS-110");
    expect(bloco(todos, "data-inicio-chamados")).toContain("OS-103");
    expect(bloco(todos, "data-inicio-visita")).toContain("OS-110");

    // Sala B: só o que é dela
    const salaB = renderToStaticMarkup(await comLocal("un2"));
    const andamento = bloco(salaB, "data-inicio-chamados");
    expect(andamento).toContain("OS-110");
    expect(andamento).not.toContain("OS-103");
    expect(andamento).not.toContain("OS-104");
    const visitas = bloco(salaB, "data-inicio-visita");
    expect(visitas).toContain("OS-110");
    expect(visitas).not.toContain("OS-103");
    // o que pede a pessoa não fica atrás do filtro
    expect(bloco(salaB, "data-inicio-aprovar")).toContain("Orçamento Nº 4");
    // Abrir chamado já com o local
    expect(salaB).toContain('href="/portal/chamados/novo?local=un2"');

    // Local de outra empresa ou inventado: ignorado (mostra todos)
    for (const outro of ["unE2", "nao-existe"]) {
      const h = renderToStaticMarkup(await comLocal(outro));
      expect(bloco(h, "data-inicio-chamados")).toContain("OS-103");
      expect(h).toContain('href="/portal/chamados/novo"');
      expect(h).not.toContain("novo?local=");
    }
  });

  it("painel PR 2: o novo chamado abre com o local do Início escolhido (só um local do próprio cliente)", async () => {
    entrar();
    const { default: Novo } = await import("@/app/(portal)/portal/(protegido)/chamados/novo/page");
    const inicial = async (local: string) => {
      const el: any = await Novo({ searchParams: Promise.resolve({ local }) });
      const achar = (n: any): any => {
        if (!n || typeof n !== "object") return null;
        if (n.props && "inicial" in n.props && "unidades" in n.props) return n.props.inicial;
        const filhos = n.props?.children;
        for (const f of Array.isArray(filhos) ? filhos : [filhos]) { const r = achar(f); if (r !== null) return r; }
        return null;
      };
      return achar(el);
    };
    expect(await inicial("un2")).toEqual({ unidadeId: "un2" });
    expect(await inicial("unE2")).toBeUndefined();
  });

  // ── A visita marcada dentro da OS, sem mudar a previsão (três clientes no portal, 30/12) ──
  it("a visita marcada só na atividade aparece no Início, na Agenda e nos Detalhes, com a hora, e só para quem é do cliente e do local", async () => {
    const os = (id: string, numero: string, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: {
      id, numero, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId: "un1", descricao: `Serviço ${id}`, prioridade: "NORMAL", status: "AGENDADA", ...extra,
    } });
    const visita = (ordemServicoId: string, dataAgendada: Date, extra: Record<string, unknown> = {}) =>
      prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId, titulo: "Atendimento", status: "AGENDADA", dataAgendada, ...extra } });
    await prisma.cliente.create({ data: { id: "c3", empresaId: "e1", nome: "Outro cliente", cpfCnpj: "11222333000343" } });
    await prisma.unidade.create({ data: { id: "unOutro", empresaId: "e1", clienteId: "c1", nome: "Depósito" } });
    await os("osAg", "OS-301", { chamadoNumero: "CHM-31" });
    await visita("osAg", new Date("2026-12-12T01:30:00Z"));
    // remarcada pela OS: a previsão ficou no dia velho, que já passou
    await os("osRemarcada", "OS-302", { previsaoConclusao: new Date("2026-12-04T00:00:00Z") });
    await visita("osRemarcada", new Date("2026-12-13T12:00:00Z"));
    await os("osCancelada", "OS-303"); await visita("osCancelada", new Date("2026-12-12T12:00:00Z"), { status: "CANCELADA" });
    await os("osOutroCliente", "OS-304", { clienteId: "c3", unidadeId: null }); await visita("osOutroCliente", new Date("2026-12-12T12:00:00Z"));
    await os("osOutroLocal", "OS-305", { unidadeId: "unOutro" }); await visita("osOutroLocal", new Date("2026-12-12T12:00:00Z"));
    const relogio = new Date();
    vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
    entrar();
    const { default: Agenda } = await import("@/app/(portal)/portal/(protegido)/agenda/page");
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const proximas = async () => bloco(renderToStaticMarkup(await Agenda({ searchParams: Promise.resolve({}) } as any)), "data-agenda-proximas");
    let html = await proximas();
    expect(html).toMatch(/CHM-31[\s\S]*?11\/12\/2026<span[^>]*> às 22:30</);
    expect(html).toMatch(/OS-302[\s\S]*?13\/12\/2026<span[^>]*> às 09:00</);
    expect(html).toContain("OS-305");
    for (const n of ["OS-303", "OS-304", "OS-900"]) expect(html, n).not.toContain(n);
    const andamento = bloco(renderToStaticMarkup(await Inicio({})), "data-inicio-chamados");
    expect(andamento).toContain("Técnico vem amanhã, 22:30");
    expect(await detalhe("osAg")).toMatch(/data-visita-prevista[^>]*>11\/12\/2026 22:30</);
    // O Usuário de local só vê a do local dele
    sessao.portal.user = { ...sessao.portal.user, papel: "LOCAL", locais: ["un1"] };
    html = await proximas();
    expect(html).toContain("CHM-31");
    expect(html).not.toContain("OS-305");
    vi.setSystemTime(relogio);
  });
});
