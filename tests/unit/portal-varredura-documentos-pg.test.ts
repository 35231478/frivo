/**
 * VARREDURA DO PORTAL (PR Documentos, Agenda e Faturas), num PostgreSQL real:
 *  - PC-19: o filtro de local (?local=) em Documentos e na Agenda; um local de outro cliente na URL é ignorado;
 *  - PC-16: o relatório mostra o serviço e o local (não "REL-1 · Relatório de Manutenção");
 *  - PC-15: "vence em 12 dias", sem "(s)";
 *  - o contrato mostra o status (o suspenso parecia ativo); só o ativo avisa que vence;
 *  - PC-17: na Agenda, a atrasada sem "era ... — a reagendar"; as especialidades seguem a configuração da empresa (PJ4.2).
 *
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/portal-varredura-documentos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_docs_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
// O filtro de local é um componente do navegador (troca a URL): aqui só a marcação
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ replace: () => {} }),
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const TUDO = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true };
const entrar = () => { sessao.portal = { user: { id: "ct1", empresaId: "e1", clienteId: "c1", email: null, permissoes: TUDO } }; };
const daqui = (dias: number) => new Date(Date.now() + dias * 864e5);
const comLocal = (local?: string) => ({ searchParams: Promise.resolve(local ? { local } : {}) });

describe.skipIf(!URL_PG)("Varredura do portal: Documentos e Agenda (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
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
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Outro cliente", cpfCnpj: "11222333000262" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "unN", empresaId: "e1", clienteId: "c1", nome: "Unidade Norte" },
      { id: "unS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" },
      { id: "unX", empresaId: "e1", clienteId: "c2", nome: "Loja do outro" },
    ] });
    await prisma.tipoOs.create({ data: { id: "toPrev", empresaId: "e1", nome: "Manutenção preventiva" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rafael Souza", cpf: "1", telefone: "62999990000", especialidades: ["Refrigeração", "Elétrica"] } });

    const os = (id: string, numero: string, unidadeId: string, extra: Record<string, unknown>) => prisma.ordemServico.create({ data: {
      id, numero, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId, descricao: "Serviço", prioridade: "NORMAL", ...extra,
    } });
    await os("osN", "OS-201", "unN", { status: "CONCLUIDA", dataConclusao: daqui(-3) });
    await os("osS", "OS-202", "unS", { status: "CONCLUIDA", dataConclusao: daqui(-2) });
    await os("osProxN", "OS-203", "unN", { status: "AGENDADA", previsaoConclusao: daqui(4) });
    await os("osProxS", "OS-204", "unS", { status: "AGENDADA", previsaoConclusao: daqui(6) });
    await os("osAtras", "OS-205", "unS", { status: "AGENDADA", previsaoConclusao: daqui(-5) });
    for (const id of ["osN", "osS", "osProxN", "osProxS", "osAtras"]) {
      await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: id, titulo: "Preventiva", tipoOsId: "toPrev", tecnicoId: "t1" } });
    }
    await prisma.relatorioOs.createMany({ data: [
      { id: "rN", empresaId: "e1", ordemServicoId: "osN", numero: "REL-1", tipo: "MANUTENCAO", mesReferencia: 11, anoReferencia: 2026, tokenPublico: "tok-rn" },
      { id: "rS", empresaId: "e1", ordemServicoId: "osS", numero: "REL-2", tipo: "MANUTENCAO", mesReferencia: 11, anoReferencia: 2026, tokenPublico: "tok-rs" },
    ] });
    await prisma.contrato.create({ data: {
      id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-41", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: daqui(-300), dataFim: daqui(12),
    } });
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  const documentos = async (local?: string) => {
    const { default: Pagina } = await import("@/app/(portal)/portal/(protegido)/documentos/page");
    return renderToStaticMarkup(await Pagina(comLocal(local)));
  };
  const agenda = async (local?: string) => {
    const { default: Pagina } = await import("@/app/(portal)/portal/(protegido)/agenda/page");
    return renderToStaticMarkup(await Pagina(comLocal(local)));
  };

  it("Documentos: o relatório com o serviço e o local; o filtro de local; o vencimento sem '(s)'", async () => {
    entrar();
    const todos = await documentos();
    expect(todos).toContain("data-filtro-local-portal");
    expect(todos).toContain("Manutenção preventiva");
    expect(todos).not.toMatch(/REL-1 · /);
    // Relatório único (d): o número mostrado é o da OS; o REL-n fica só no banco
    for (const t of ["OS-201", "OS-202", "Unidade Norte", "Unidade Sul"]) expect(todos).toContain(t);
    expect(todos).not.toContain("REL-1");
    expect(todos).toMatch(/Contrato CT-41 vence em 1[12] dias\./);
    expect(todos).not.toContain("dia(s)");

    const norte = await documentos("unN");
    expect(norte).toContain("OS-201");
    expect(norte).not.toContain("OS-202");

    // Local de outro cliente na URL: ignorado (a lista inteira, nada do outro)
    const alheio = await documentos("unX");
    for (const t of ["OS-201", "OS-202"]) expect(alheio).toContain(t);
    expect(alheio).not.toContain("Loja do outro");
  });

  it("caçada PC5-9: o relatório da OS cancelada (abre em \"Documento cancelado\") não entra na lista", async () => {
    entrar();
    await prisma.ordemServico.create({ data: { id: "osC", numero: "OS-299", empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId: "unN", descricao: "Serviço", status: "CANCELADA" } });
    await prisma.relatorioOs.create({ data: { id: "rC", empresaId: "e1", ordemServicoId: "osC", numero: "REL-3", tipo: "MANUTENCAO", mesReferencia: 11, anoReferencia: 2026, tokenPublico: "tok-rc" } });
    const lista = await documentos();
    expect(lista).toContain("OS-201");
    expect(lista).not.toContain("OS-299");
  });

  it("Documentos: a data e a ordem são as do serviço, não as do dia em que o relatório foi gerado", async () => {
    entrar();
    await prisma.ordemServico.create({ data: { id: "osV", numero: "OS-150", empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId: "unN", descricao: "Serviço", status: "CONCLUIDA", dataConclusao: new Date("2026-03-05T15:00:00Z") } });
    await prisma.relatorioOs.create({ data: { id: "rV", empresaId: "e1", ordemServicoId: "osV", numero: "REL-9", tipo: "MANUTENCAO", mesReferencia: 3, anoReferencia: 2026, tokenPublico: "tok-rv" } });
    const lista = await documentos();
    const trecho = lista.slice(lista.indexOf('data-relatorio-portal="OS-150"'));
    expect(trecho).toContain("05/03/2026");
    // Gerado por último, mas o serviço é o mais antigo: fica no fim
    expect(lista.indexOf("OS-150")).toBeGreaterThan(Math.max(lista.indexOf("OS-201"), lista.indexOf("OS-202")));
  });

  it("Documentos: o contrato mostra o status; o suspenso não avisa que vence", async () => {
    entrar();
    const pilula = (html: string) => html.match(/data-status-contrato="([A-Z_]+)"[\s\S]*?<span class="[^"]*rounded-full[^"]*">([^<]+)<\/span>/)?.slice(1);
    expect(pilula(await documentos())).toEqual(["ATIVO", "Ativo"]);
    await prisma.contrato.update({ where: { id: "k1" }, data: { status: "SUSPENSO" } });
    try {
      const suspenso = await documentos();
      expect(pilula(suspenso)).toEqual(["SUSPENSO", "Suspenso"]);
      expect(suspenso).not.toContain("data-contrato-vencendo");
    } finally {
      await prisma.contrato.update({ where: { id: "k1" }, data: { status: "ATIVO" } });
    }
  });

  it("Agenda: o filtro de local; só o nome do técnico; a atrasada sem 'era ... — a reagendar'", async () => {
    entrar();
    const todas = await agenda();
    for (const n of ["OS-203", "OS-204", "OS-205"]) expect(todas).toContain(n);
    expect(todas).toContain("Rafael Souza");
    // Decisão 10 (jornada 20/12): mesmo com a empresa mostrando as especialidades (o padrão), a Agenda leva só o
    // nome; a especialidade fica no detalhe da visita
    expect(todas).not.toContain("Refrigeração");
    expect(todas).not.toContain("especialista em");
    // 21/12: no celular o técnico vai numa linha própria e inteiro (não corta em "Thiago Bar..."); do sm para cima, na mesma linha
    const tec = todas.match(/<span class="([^"]*)" data-agenda-tecnicos="true">Rafael Souza<\/span>/)?.[1] ?? "";
    expect(tec.split(" ")).toEqual(expect.arrayContaining(["basis-full", "whitespace-normal", "sm:basis-auto", "sm:truncate"]));
    expect(tec.split(" ")).not.toContain("truncate");
    expect(todas).not.toMatch(/era \d{2}\/\d{2}\/\d{4}/);
    expect(todas).toMatch(/Prevista \d{2}\/\d{2}\/\d{4}/);
    expect(todas).not.toMatch(/OS-20\d · /);

    const norte = await agenda("unN");
    expect(norte).toContain("OS-203");
    for (const n of ["OS-204", "OS-205", "OS-202"]) expect(norte).not.toContain(n);
  });

  it("cliente novo, sem nada: cada tela diz o que vai aparecer, e a Agenda oferece Abrir chamado só a quem pode", async () => {
    await prisma.cliente.create({ data: { id: "c9", empresaId: "e1", nome: "Padaria nova", cpfCnpj: "11222333000343" } });
    const novo = (permissoes: Record<string, boolean>) => { sessao.portal = { user: { id: "ct9", empresaId: "e1", clienteId: "c9", email: null, permissoes } }; };
    novo(TUDO);
    const docs = await documentos();
    expect(docs).toContain("O relatório de cada serviço concluído aparece aqui.");
    expect(docs).toContain("O contrato de manutenção aparece aqui quando houver.");
    const vazia = await agenda();
    expect(vazia).toContain("A visita aparece aqui quando a data for marcada.");
    expect(vazia).toContain('href="/portal/chamados/novo"');
    novo({ ...TUDO, abrirChamados: false });
    expect(await agenda()).not.toContain('href="/portal/chamados/novo"');
  });
});
