/**
 * Leva PORTAL DO CLIENTE PROFISSIONAL — os equipamentos do portal num PostgreSQL real (schema descartável, dados
 * fictícios):
 *  - a lista: só o equipamento ATIVO de local ATIVO do cliente da sessão (nunca de outro cliente ou empresa); o nome (não
 *    o modelo repetido); a última manutenção só deste cliente; a próxima prevista (PMOC publicado, atividade agendada);
 *    a situação (atrasada / com ocorrência aberta); a etiqueta emitida; a foto pela rota do portal;
 *  - o detalhe: o histórico de atendimentos (com o relatório do cliente) e as ocorrências do PMOC publicado, cada bloco
 *    só com a permissão do contato;
 *  - a rota da foto (a do #365, lida pelo endereço que a lista monta): sessão, troca pendente, "Ver equipamentos", empresa e cliente;
 *  - as páginas: sem QR, "Abrir chamado" com o equipamento já escolhido.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-cliente-pro-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_pro_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ portal: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/portal/chamados/novo",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const TODAS = { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true };
const logar = (permissoes: Record<string, boolean> = TODAS, extra: Record<string, unknown> = {}, clienteId = "c1", empresaId = "e1") => {
  sessao.portal = { user: { id: "ct1", name: "Paula (fictícia)", email: "paula@exemplo.test", clienteId, clienteNome: "Hospital (fictício)", empresaId, permissoes, ...extra } };
};
// 1×1 PNG
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const AGORA = new Date("2027-03-10T15:00:00Z");
const C1 = { empresaId: "e1", clienteId: "c1" };

describe.skipIf(!URL_PG)("portal do cliente profissional — equipamentos (PostgreSQL real)", () => {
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
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Padaria (fictícia)", cpfCnpj: "11222333000262" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" },
      { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Filial Norte" },
      { id: "unX", empresaId: "e1", clienteId: "c1", nome: "Local desativado", ativo: false },
      { id: "unC2", empresaId: "e1", clienteId: "c2", nome: "Padaria" },
    ] });
    const eq = (id: string, unidadeId: string, nome: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Frescor", modelo: nome, nome, ...extra });
    await prisma.equipamento.createMany({ data: [
      // o modelo é cópia do nome (como na Termofrio): não aparece
      eq("eqA", "un1", "Split Recepção", { capacidade: "12000", numeroSerie: "SN-001", setor: "Térreo", localizacao: "Recepção", fotos: [PNG] }),
      eq("eqB", "un2", "Cassete Auditório", { marca: "Ventis", modelo: "VX-48" }),
      eq("eqI", "un1", "Split desativado", { ativo: false }),
      eq("eqX", "unX", "Split do local desativado"),
      eq("eqC2", "unC2", "Split da padaria", { fotos: [PNG] }),
    ] });
    await prisma.qrcode.create({ data: { empresaId: "e1", codigo: "EQ-0042", equipamentoId: "eqB", tokenPublico: "tok-eqB" } });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Preventiva mensal" } });

    const os = (id: string, numero: string, extra: Record<string, unknown>) => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Manutenção", ...extra });
    await prisma.ordemServico.createMany({ data: [
      os("osA1", "OS-0001", { equipamentoId: "eqA", status: "CONCLUIDA", dataConclusao: new Date("2027-01-10T14:00:00Z") }),
      // a OS de OUTRO cliente no mesmo equipamento: não entra na última nem no histórico
      os("osC2", "OS-0002", { clienteId: "c2", unidadeId: "unC2", equipamentoId: "eqA", status: "CONCLUIDA", dataConclusao: new Date("2027-03-01T14:00:00Z") }),
      os("osB1", "OS-0003", { unidadeId: "un2", status: "AGENDADA" }),
      os("osCanc", "OS-0004", { equipamentoId: "eqA", status: "CANCELADA" }),
    ] });
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "osA1", numero: "REL-1", mesReferencia: 1, anoReferencia: 2027, tokenPublico: "tok-rel-a1" } });
    await prisma.atividadeOs.create({ data: { id: "atB1", empresaId: "e1", ordemServicoId: "osB1", tipoOsId: "to1", titulo: "Preventiva", status: "AGENDADA", dataAgendada: new Date("2027-03-20T13:00:00Z") } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "atB1", equipamentoId: "eqB" } });

    // PMOC publicado do cliente: a execução de fevereiro do eqA ficou para trás (atrasada); ocorrência aberta no eqB
    await prisma.pmoc.create({ data: { id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC 2027 (fictício)", dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31"), status: "PUBLICADO" } });
    // plano em rascunho: nada dele aparece no portal
    await prisma.pmoc.create({ data: { id: "p2", empresaId: "e1", clienteId: "c1", unidadeId: "un2", nome: "Rascunho (fictício)", dataInicio: new Date("2027-01-01"), dataExpiracao: new Date("2027-12-31") } });
    await prisma.pmocCronograma.create({ data: { id: "cr1", pmocId: "p1", tipoOsId: "to1", dataInicio: new Date("2027-01-01"), diaExecucao: 1 } });
    await prisma.pmocExecucao.create({ data: { pmocId: "p1", cronogramaId: "cr1", equipamentoId: "eqA", periodo: "2027-02", dataPrevista: new Date("2027-02-01T12:00:00Z") } });
    await prisma.pmocOcorrencia.createMany({ data: [
      { id: "oc1", empresaId: "e1", pmocId: "p1", equipamentoId: "eqB", data: new Date("2027-03-02"), descricao: "Vazamento na bandeja (fictício)", gravidade: "ALTA" },
      { id: "oc2", empresaId: "e1", pmocId: "p1", equipamentoId: "eqA", data: new Date("2027-02-02"), descricao: "Filtro saturado (fictício)", gravidade: "BAIXA", situacao: "RESOLVIDA", resolvidaEm: new Date("2027-02-03"), resolucao: "Filtro trocado" },
      { id: "ocR", empresaId: "e1", pmocId: "p2", equipamentoId: "eqA", data: new Date("2027-03-02"), descricao: "Do rascunho", gravidade: "ALTA" },
    ] });
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("a lista: só os do cliente (ativos, de local ativo), com nome, datas, situação, etiqueta e foto", async () => {
    const { equipamentosDoPortal } = await import("@/lib/portal/equipamentos-server");
    const lista = await equipamentosDoPortal(C1, AGORA);
    expect(lista.map((e) => e.id)).toEqual(["eqB", "eqA"]);
    const a = lista.find((e) => e.id === "eqA")!;
    expect(a).toMatchObject({
      nome: "Split Recepção", modelo: null, marca: "Frescor", capacidade: "12.000 BTU/h", numeroSerie: "SN-001", local: "Sede", setor: "Térreo › Recepção",
      // Rodada 3 (PR 3): a preventiva de fevereiro passou do mês sem OS: "A agendar", sem data que ainda vem
      ultima: "2027-01-10", proxima: null, situacao: "A_AGENDAR", ocorrenciasAbertas: 0, etiqueta: null,
      pmoc: { estado: "A_AGENDAR", competencia: "2027-02", reagendadaPara: null, motivo: null, proxima: null },
    });
    expect(a.foto).toMatch(/^\/api\/portal\/equipamentos\/eqA\/foto\?i=0&v=\d+$/);
    const b = lista.find((e) => e.id === "eqB")!;
    expect(b).toMatchObject({ nome: "Cassete Auditório", modelo: "VX-48", etiqueta: "EQ-0042", proxima: "2027-03-20", situacao: "OCORRENCIA", ocorrenciasAbertas: 1, foto: null, ultima: null });
    // outra empresa: nada
    expect(await equipamentosDoPortal({ empresaId: "e2", clienteId: "c1" }, AGORA)).toEqual([]);
    // a foto nova do #365 (referência fora do banco): o endereço pelo id da foto, lido pelo leitor
    const ref = `arquivo:e1/equipamento-foto/2027/03/${"b".repeat(32)}.jpg`;
    await prisma.equipamento.update({ where: { id: "eqB" }, data: { fotos: [ref] } });
    try {
      expect((await equipamentosDoPortal(C1, AGORA)).find((e) => e.id === "eqB")!.foto).toBe(`/api/portal/equipamentos/eqB/foto?f=${"b".repeat(32)}`);
    } finally {
      await prisma.equipamento.update({ where: { id: "eqB" }, data: { fotos: [] } });
    }
  });

  it("feita a atividade do eqB, a próxima sai; a ocorrência resolvida deixa o equipamento em dia", async () => {
    const { equipamentosDoPortal } = await import("@/lib/portal/equipamentos-server");
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "atB1", equipamentoId: "eqB" }, data: { feito: true, feitoEm: new Date("2027-03-05T12:00:00Z") } });
    await prisma.pmocOcorrencia.update({ where: { id: "oc1" }, data: { situacao: "RESOLVIDA" } });
    try {
      const b = (await equipamentosDoPortal(C1, AGORA)).find((e) => e.id === "eqB")!;
      expect(b).toMatchObject({ proxima: null, ultima: "2027-03-05", situacao: "EM_DIA", ocorrenciasAbertas: 0 });
    } finally {
      await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "atB1", equipamentoId: "eqB" }, data: { feito: false, feitoEm: null } });
      await prisma.pmocOcorrencia.update({ where: { id: "oc1" }, data: { situacao: "ABERTA" } });
    }
  });

  it("o detalhe: histórico só deste cliente (sem a cancelada) com o relatório; ocorrências só do plano publicado; cada bloco com a permissão", async () => {
    const { equipamentoDoPortal } = await import("@/lib/portal/equipamentos-server");
    const tudo = { verAtendimentos: true, verOcorrencias: true };
    const d = (await equipamentoDoPortal(C1, "eqA", tudo, AGORA))!;
    expect(d.equipamento.nome).toBe("Split Recepção");
    expect(d.atendimentos!.map((a) => [a.numero, a.data, a.statusCodigo, a.relatorio])).toEqual([["OS-0001", "2027-01-10", "CONCLUIDA", "tok-rel-a1"]]);
    expect(d.ocorrencias!.map((o) => [o.id, o.situacao, o.aberta, o.resolucao])).toEqual([["oc2", "Resolvida", false, "Filtro trocado"]]);
    const sem = (await equipamentoDoPortal(C1, "eqA", { verAtendimentos: false, verOcorrencias: false }, AGORA))!;
    expect([sem.atendimentos, sem.ocorrencias]).toEqual([null, null]);
    // atividade com o equipamento entra no histórico
    expect((await equipamentoDoPortal(C1, "eqB", tudo, AGORA))!.atendimentos!.map((a) => a.numero)).toEqual(["OS-0003"]);
    // de outro cliente, inativo, de local inativo, de outra empresa: não existe
    for (const id of ["eqC2", "eqI", "eqX"]) expect(await equipamentoDoPortal(C1, id, tudo, AGORA), id).toBeNull();
    expect(await equipamentoDoPortal({ empresaId: "e2", clienteId: "c1" }, "eqA", tudo, AGORA)).toBeNull();
  });

  it("trocado por outro: o novo mostra o histórico do anterior, só para leitura e só a quem vê o local dele", async () => {
    const { equipamentoDoPortal } = await import("@/lib/portal/equipamentos-server");
    const tudo = { verAtendimentos: true, verOcorrencias: true };
    await prisma.equipamento.createMany({ data: [
      { id: "eqV", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", nome: "Split Copa", marca: "Frescor", modelo: "FS-12i", numeroSerie: "SN-V", ativo: false },
      { id: "eqN", empresaId: "e1", unidadeId: "un2", tipo: "AR_CONDICIONADO_SPLIT", nome: "Split Copa", marca: "Ventis", modelo: "VX-12" },
    ] });
    await prisma.equipamentoAlteracao.create({ data: { empresaId: "e1", equipamentoId: "eqN", acao: "CRIADO", alteracoes: [{ campo: "noLugarDe", rotulo: "No lugar de", de: null, para: "Split Copa", outroId: "eqV" }] } });
    const os = (id: string, extra: object) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: id, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Troca do capacitor", equipamentoId: "eqV", status: "CONCLUIDA", dataConclusao: new Date("2027-02-10T14:00:00Z"), ...extra } });
    await os("OS-V1", {});
    await os("OS-V2", { clienteId: "c2", unidadeId: "unC2" }); // de outro cliente: fora
    const ver = async (c: object = {}, op: object = tudo) => (await equipamentoDoPortal({ ...C1, ...c } as never, "eqN", op as never, AGORA))!;
    const d = await ver();
    expect(d.atendimentos).toEqual([]);
    expect(d.anteriores.map((a) => [a.rotulo, a.atendimentos.map((o) => o.numero)])).toEqual([["Split Copa · Frescor FS-12i · S/N SN-V", ["OS-V1"]]]);
    // O inativo segue sem página
    expect(await equipamentoDoPortal(C1, "eqV", tudo, AGORA)).toBeNull();
    // Usuário só do local do novo não vê o que aconteceu no outro local; do dois, vê
    expect((await ver({ papel: "LOCAL", locais: ["un2"] })).anteriores).toEqual([]);
    expect((await ver({ papel: "LOCAL", locais: ["un1", "un2"] })).anteriores).toHaveLength(1);
    // Sem a permissão de ver chamados, nada; quem só vê os que abriu, só eles
    expect((await ver({}, { verAtendimentos: false, verOcorrencias: false })).anteriores).toEqual([]);
    expect((await ver({}, { ...tudo, escopo: { contatoOrigemId: "ct1" } })).anteriores[0].atendimentos).toEqual([]);
    logar();
    const Detalhe = (await import("@/app/(portal)/portal/(protegido)/equipamentos/[id]/page")).default;
    const html = renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id: "eqN" }) }));
    expect(html).toContain('data-historico-anterior="eqV"');
    expect(html).toContain('href="/portal/chamados/OS-V1"');
    expect(html).not.toContain("/portal/equipamentos/eqV");
    await prisma.ordemServico.deleteMany({ where: { equipamentoId: "eqV" } });
    await prisma.equipamento.deleteMany({ where: { id: { in: ["eqN", "eqV"] } } });
  });

  it("a rota da foto: sessão, troca pendente, 'Ver equipamentos', cliente e empresa", async () => {
    const { GET } = await import("@/app/api/portal/equipamentos/[id]/foto/route");
    const foto = async (id: string) => GET(new NextRequest("http://localhost/x?i=0"), { params: Promise.resolve({ id }) });
    sessao.portal = null;
    expect((await foto("eqA")).status).toBe(401);
    logar(TODAS, { trocarSenha: true });
    expect((await foto("eqA")).status).toBe(403);
    logar({ ...TODAS, verEquipamentos: false });
    expect((await foto("eqA")).status).toBe(403);
    logar();
    const ok = await foto("eqA");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Type")).toBe("image/png");
    expect((await foto("eqC2")).status).toBe(404); // de outro cliente
    expect((await foto("eqB")).status).toBe(404); // sem foto
    logar(TODAS, {}, "c1", "e2");
    expect((await foto("eqA")).status).toBe(404); // outra empresa
  });

  it("as páginas: lista e detalhe sem QR; 'Abrir chamado' com o equipamento; blocos pela permissão", async () => {
    logar();
    const Lista = (await import("@/app/(portal)/portal/(protegido)/equipamentos/page")).default;
    const lista = renderToStaticMarkup(await Lista({}));
    expect(lista).toContain("Split Recepção");
    expect(lista).not.toMatch(/data:image|<canvas|qrcode/i);
    expect(lista).toContain("EQ-0042");

    const Detalhe = (await import("@/app/(portal)/portal/(protegido)/equipamentos/[id]/page")).default;
    const html = renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id: "eqA" }) }));
    expect(html).toContain('href="/portal/chamados/novo?equipamento=eqA"');
    expect(html).toContain("data-historico-equipamento");
    expect(html).toContain('href="/relatorio/os/tok-rel-a1?origem=portal"');
    expect(html).toContain("data-ocorrencias-equipamento");
    expect(html).not.toMatch(/data:image|qrcode/i);

    logar({ verEquipamentos: true });
    const so = renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id: "eqA" }) }));
    expect(so).not.toContain("chamados/novo");
    expect(so).not.toContain("data-historico-equipamento");
    expect(so).not.toContain("data-ocorrencias-equipamento");

    logar({ verOS: true });
    expect(renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id: "eqA" }) }))).toContain("Sem permissão");
    logar();
    await expect(Detalhe({ params: Promise.resolve({ id: "eqC2" }) })).rejects.toThrow("NOT_FOUND");

    // Caçada do portal P-2: módulo Equipamentos desligado — o detalhe aberto por link salvo também some (como a lista)
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "equipamentos", ativo: false } });
    esquecerModulos("e1");
    const desligado = renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id: "eqA" }) }));
    expect(desligado).not.toContain("EQ-0042");
    expect(desligado).not.toContain("data-historico-equipamento");
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "equipamentos" } });
    esquecerModulos("e1");
  });

  it("Abrir chamado: o formulário chega com o local e o equipamento; o de outro cliente é ignorado", async () => {
    logar();
    const Novo = (await import("@/app/(portal)/portal/(protegido)/chamados/novo/page")).default;
    const com = renderToStaticMarkup(await Novo({ searchParams: Promise.resolve({ equipamento: "eqB" }) }));
    expect(com).toContain('href="/portal/equipamentos/eqB"');
    expect(com).toMatch(/data-equipamento[^>]*>[\s\S]*Cassete Auditório/);
    const outro = renderToStaticMarkup(await Novo({ searchParams: Promise.resolve({ equipamento: "eqC2" }) }));
    expect(outro).toContain('href="/portal/chamados"');
    expect(outro).not.toContain("Split da padaria");
  });
});
