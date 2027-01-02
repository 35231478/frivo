/**
 * Varredura do operacional, grupo Ordens (anotações do Edione 07/12), Prisma real, PostgreSQL real:
 *  - a foto do colaborador: a da ficha ou, sem ela, a de perfil do login com o mesmo e-mail na empresa (nunca a de
 *    outra empresa); a lista de OS manda a foto como endereço, nunca o base64;
 *  - a lista de OS: a coluna Tipo de OS e a equipe cadastrada (nome e cor);
 *  - a conferência dos materiais, uma regra só: a fila, o filtro "Materiais a conferir" da lista de OS, o aviso na
 *    OS (pendente, conferida) e o contador do painel de Pendências; desligada na empresa, nada aparece;
 *  - a rota do aviso na OS.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/varredura-ordens-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_varredura_ordens_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const H = 3_600_000;
const AGORA = new Date();
/** PNG 1x1 (fictício) */
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const ADMIN = { id: "uA", role: "ADMIN", permissoes: permissoesTotais() };
const SO_VE = { id: "uV", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"] }) };

describe.skipIf(!URL_PG)("varredura Ordens: foto, Tipo de OS, equipe e conferência de materiais (PostgreSQL real)", () => {
  let prisma: any;
  let foto: typeof import("@/lib/colaborador/foto-server");
  let conferencia: typeof import("@/lib/materiais/conferencia-server");
  let lista: typeof import("@/lib/os/lista-server");
  let filtros: typeof import("@/lib/listas/filtros-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    foto = await import("@/lib/colaborador/foto-server");
    conferencia = await import("@/lib/materiais/conferencia-server");
    lista = await import("@/lib/os/lista-server");
    filtros = await import("@/lib/listas/filtros-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ua@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uV", empresaId: "e1", nome: "Vera", email: "uv@ficticio.test", senha: "x" },
      // a foto de perfil (Meu perfil) do login do colaborador t2; o e-mail com outra caixa
      { id: "uF", empresaId: "e1", nome: "Fábio", email: "Fabio@Ficticio.test", senha: "x", role: "TECNICO", avatar: PNG },
      // login de OUTRA empresa com o e-mail do colaborador t3: a foto dele nunca vale para a e1
      { id: "uE2", empresaId: "e2", nome: "Beto", email: "beto@ficticio.test", senha: "x", avatar: PNG },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Carla Teste", cpf: "1", telefone: "1", avatar: PNG },
      { id: "t2", empresaId: "e1", nome: "Fábio Teste", cpf: "2", telefone: "2", email: "fabio@ficticio.test" },
      { id: "t3", empresaId: "e1", nome: "Beto Teste", cpf: "3", telefone: "3", email: "beto@ficticio.test" },
    ] });
    await prisma.equipe.create({ data: { id: "eqA", empresaId: "e1", nome: "Equipe Azul da Manutenção", cor: "#2563EB" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Teste A", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.tipoOs.createMany({ data: [
      { id: "tObr", empresaId: "e1", nome: "Corretiva", materiaisAoConcluir: "OBRIGATORIO" },
      { id: "tOpc", empresaId: "e1", nome: "Higienização" },
      { id: "tVelho", empresaId: "e1", nome: "Instalação antiga", ativo: false },
    ] });
    const os = (id: string, numero: number, o: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", numero: `OS-${numero}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Teste",
      status: "CONCLUIDA", dataConclusao: new Date(AGORA.getTime() - (100 - numero) * H), ...o,
    });
    await prisma.ordemServico.createMany({ data: [os("osM", 1), os("osO", 2), os("osX", 3), os("osAb", 4, { status: "ABERTA", dataConclusao: null })] });
    const at = (id: string, osId: string, tipoOsId: string, o: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", ordemServicoId: osId, titulo: "Atividade", tipoOsId, status: "CONCLUIDA", dataAgendada: new Date(AGORA.getTime() - 50 * H), ...o,
    });
    await prisma.atividadeOs.createMany({ data: [
      at("aM", "osM", "tOpc", { tecnicoId: "t2", equipeId: "eqA" }), at("aM2", "osM", "tVelho", { tecnicoId: "t1" }),
      at("aO", "osO", "tObr", { tecnicoId: "t3" }), at("aX", "osX", "tOpc"), at("aAb", "osAb", "tOpc", { status: "AGENDADA" }),
    ] });
    await prisma.atividadeEquipe.create({ data: { atividadeId: "aM", equipeId: "eqA" } });
    await prisma.atividadeMaterial.create({ data: {
      empresaId: "e1", ordemServicoId: "osM", atividadeId: "aM", descricao: "Fita PVC", unidade: "un", quantidade: 2, clientId: randomUUID(), criadoPorId: "uF",
    } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("foto: a da ficha; sem ela, a de perfil do login com o mesmo e-mail; nunca a de outra empresa", async () => {
    const fotos = await foto.fotosDosColaboradores(["t1", "t2", "t3"]);
    expect([...fotos.keys()].sort()).toEqual(["t1", "t2"]);
    expect(fotos.get("t2")).toMatch(/^\/api\/tecnicos\/t2\/avatar\?v=\d+$/);
    expect(await foto.fotoDoColaborador("e1", "t1")).toBe(PNG);
    expect(await foto.fotoDoColaborador("e1", "t2")).toBe(PNG);
    expect(await foto.fotoDoColaborador("e1", "t3")).toBeNull();
    // o colaborador de outra empresa não abre
    expect(await foto.fotoDoColaborador("e2", "t1")).toBeNull();
  });

  it("foto: a versão do endereço muda quando a foto de perfil muda", async () => {
    const antes = (await foto.fotosDosColaboradores(["t2"])).get("t2");
    await new Promise((r) => setTimeout(r, 15));
    await prisma.usuario.update({ where: { id: "uF" }, data: { avatar: PNG.replace("Ggg", "Ggh") } });
    expect((await foto.fotosDosColaboradores(["t2"])).get("t2")).not.toBe(antes);
  });

  it("a rota da foto serve a foto de perfil do login quando a ficha não tem", async () => {
    sessao.atual = { user: { id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
    const mod = await import("@/app/api/tecnicos/[id]/avatar/route");
    const ok = await mod.GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id: "t2" }) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toContain("image/png");
    const sem = await mod.GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id: "t3" }) });
    expect(sem.status).toBe(404);
  });

  it("lista de OS: Tipo de OS (o inativo também), a equipe cadastrada e a foto como endereço", async () => {
    const r = await lista.carregarListaOs("e1", { periodo: "todos", sort: "numero", dir: "asc" }, AGORA, ADMIN);
    const osM = r.linhas.find((l) => l.id === "osM")!;
    expect(osM.tipos).toEqual(["Higienização", "Instalação antiga"]);
    expect(osM.equipes).toEqual([{ id: "eqA", nome: "Equipe Azul da Manutenção", cor: "#2563EB", foto: null }]);
    expect(osM.tecnicos.map((t) => [t.id, t.avatar?.split("?")[0] ?? null])).toEqual([["t1", "/api/tecnicos/t1/avatar"], ["t2", "/api/tecnicos/t2/avatar"]]);
    expect(r.linhas.find((l) => l.id === "osO")!.tecnicos).toEqual([{ id: "t3", nome: "Beto Teste", avatar: null }]);
    expect(JSON.stringify(r)).not.toContain("data:image");
  });

  it("conferência, uma regra só: a fila, o filtro da lista e o aviso na OS", async () => {
    // entra a com material e a do tipo Obrigatório sem material; fica fora a sem material e nada esperado, e a aberta
    expect(await conferencia.osPendentesConferencia("e1", ADMIN)).toEqual(["osM", "osO"]);
    const fila = await conferencia.filaConferencia("e1", ADMIN);
    expect(fila!.itens.map((i) => i.id)).toEqual(["osM", "osO"]);
    expect(fila!.total).toBe(2);

    const where = await filtros.whereOrdensDaLista("e1", { periodo: "todos", conferencia: "materiais" }, AGORA, ADMIN);
    expect((await prisma.ordemServico.findMany({ where, select: { id: true }, orderBy: { numero: "asc" } })).map((o: any) => o.id)).toEqual(["osM", "osO"]);
    const r = await lista.carregarListaOs("e1", { periodo: "todos" }, AGORA, ADMIN);
    expect(r.materiaisAConferir).toBe(2);
    // quem não confere não vê o filtro
    expect((await lista.carregarListaOs("e1", { periodo: "todos" }, AGORA, SO_VE)).materiaisAConferir).toBeNull();

    const m = await conferencia.conferenciaDaOs("e1", ADMIN, "osM");
    expect(m?.situacao).toBe("pendente");
    expect(m?.item.lancados.map((l) => [l.descricao, l.quantidade])).toEqual([["Fita PVC", 2]]);
    expect(await conferencia.conferenciaDaOs("e1", ADMIN, "osX")).toBeNull();
    expect(await conferencia.conferenciaDaOs("e1", ADMIN, "osAb")).toBeNull();

    await conferencia.aprovarConferencia("e1", { ...ADMIN, id: "uA" }, ["osM"]);
    const depois = await conferencia.conferenciaDaOs("e1", ADMIN, "osM");
    expect(depois?.situacao).toBe("conferida");
    expect(depois?.item.conferidoPor).toBe("Ana");
    expect(await conferencia.osPendentesConferencia("e1", ADMIN)).toEqual(["osO"]);
  });

  it("contador do painel de Pendências e do sino (parte 5c): o mesmo número, só para quem confere, fora do número vermelho", async () => {
    const servidor = await import("@/lib/alertas/sino-server");
    const sino = await import("@/lib/alertas/sino");
    const contar = (q: typeof ADMIN) => servidor.contarSino({
      empresaId: "e1", usuarioId: q.id, escopo: sino.escopoDoSino({ permissoes: q.permissoes, role: q.role, restrito: false }),
      filtroTecnico: {}, quem: q, agora: AGORA, painel: true,
    });
    const admin = await contar(ADMIN);
    // parte 5c: a fila sai do "só o painel" e vai também para o sino
    expect(admin).toMatchObject({ materiaisAConferir: 1, materialAConferirOsId: "osO" });
    const { painelDePendencias } = await import("@/lib/alertas/pendencias");
    const item = painelDePendencias(admin as never, sino.escopoDoSino({ permissoes: ADMIN.permissoes, role: "ADMIN", restrito: false }))
      .flatMap((a) => a.itens).find((i) => i.id === "conferenciaMateriais");
    // uma OS só: abre com o painel Conferir aberto
    expect(item).toMatchObject({ rotulo: "OS a conferir", valor: 1, href: "/ordens/osO?conferir=1" });
    // o sino (sem o painel) também recebe a fila, mas o número vermelho não muda por ela
    const doSino = await servidor.contarSino({ empresaId: "e1", usuarioId: "uA", escopo: sino.escopoDoSino({ permissoes: ADMIN.permissoes, role: "ADMIN", restrito: false }), filtroTecnico: {}, quem: ADMIN, agora: AGORA });
    expect(doSino).toMatchObject({ materiaisAConferir: 1 });
    const { totalDoSino } = await import("@/lib/alertas/lidos");
    expect(doSino.total).toBe(totalDoSino({ ...doSino, materiaisAConferir: 0 }));
    expect(await contar(SO_VE)).toMatchObject({ materiaisAConferir: 0 });
  });

  it("a rota do aviso na OS: a situação e se a pessoa aprova", async () => {
    const mod = await import("@/app/api/ordens/[id]/conferencia-materiais/route");
    const chamar = async (id: string) => {
      const res = await mod.GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id }) });
      return { status: res.status, json: await res.json() };
    };
    sessao.atual = { user: { id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
    const o = await chamar("osO");
    expect(o.status).toBe(200);
    // parte 5c: osO é a única pendente, sem próxima
    expect(o.json).toMatchObject({ conferencia: { situacao: "pendente", item: { id: "osO" } }, podeAprovar: true, proxima: null });
    // com osM de volta a conferir: "Aprovar e abrir a próxima" leva a ela; a conferida (osM) não conta
    await prisma.ordemServico.update({ where: { id: "osM" }, data: { materiaisConferidosEm: null, materiaisConferidosPorId: null } });
    expect((await chamar("osO")).json.proxima).toEqual({ id: "osM", restantes: 1 });
    expect((await chamar("osM")).json.proxima).toEqual({ id: "osO", restantes: 1 });
    expect((await chamar("osX")).json.conferencia).toBeNull();
    sessao.atual = { user: { id: "uV", empresaId: "e1", role: "OPERADOR", permissoes: SO_VE.permissoes } };
    // quem não aprova não recebe a próxima
    expect((await chamar("osO")).json).toMatchObject({ podeAprovar: false, proxima: null });
    await prisma.ordemServico.update({ where: { id: "osM" }, data: { materiaisConferidosEm: AGORA, materiaisConferidosPorId: "uA" } });
  });

  it("Obrigatório com “Não usei material” e nada orçado nem separado: nada a conferir; a já conferida continua entre as conferidas", async () => {
    const pendentes = () => conferencia.osPendentesConferencia("e1", ADMIN);
    expect(await pendentes()).toEqual(["osO"]);
    await prisma.atividadeOs.update({ where: { id: "aO" }, data: { semMaterialEm: AGORA } });
    expect(await pendentes()).toEqual([]);
    expect(await conferencia.conferenciaDaOs("e1", ADMIN, "osO")).toBeNull();
    // só serviço: continua sem material para conferir. Com um produto orçado, há: o combinado não foi lançado
    await prisma.osItemOrcamento.create({ data: { id: "io1", ordemServicoId: "osO", tipo: "SERVICO", descricao: "Higienização", quantidade: 1, valorUnitario: 100, valorTotal: 100 } });
    expect(await pendentes()).toEqual([]);
    await prisma.osItemOrcamento.update({ where: { id: "io1" }, data: { tipo: "PRODUTO", descricao: "Capacitor" } });
    expect(await pendentes()).toEqual(["osO"]);
    await prisma.osItemOrcamento.delete({ where: { id: "io1" } });
    // outra visita da mesma OS, sem resposta: volta a entrar
    await prisma.atividadeOs.create({ data: { id: "aO2", empresaId: "e1", ordemServicoId: "osO", titulo: "Retorno", tipoOsId: "tObr", status: "CONCLUIDA", dataAgendada: AGORA } });
    expect(await pendentes()).toEqual(["osO"]);
    await prisma.atividadeOs.delete({ where: { id: "aO2" } });
    // quem já tinha conferido continua vendo a conferida
    await prisma.ordemServico.update({ where: { id: "osO" }, data: { materiaisConferidosEm: AGORA, materiaisConferidosPorId: "uA" } });
    expect((await conferencia.conferenciaDaOs("e1", ADMIN, "osO"))?.situacao).toBe("conferida");
    await prisma.ordemServico.update({ where: { id: "osO" }, data: { materiaisConferidosEm: null, materiaisConferidosPorId: null } });
    await prisma.atividadeOs.update({ where: { id: "aO" }, data: { semMaterialEm: null } });
  });

  it("desligada na empresa: nem fila, nem filtro, nem aviso, nem contador", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { conferirMateriais: false } });
    expect(await conferencia.osPendentesConferencia("e1", ADMIN)).toBeNull();
    expect(await conferencia.conferenciaDaOs("e1", ADMIN, "osO")).toBeNull();
    expect((await lista.carregarListaOs("e1", { periodo: "todos" }, AGORA, ADMIN)).materiaisAConferir).toBeNull();
    const where = await filtros.whereOrdensDaLista("e1", { periodo: "todos", conferencia: "materiais" }, AGORA, ADMIN);
    expect(await prisma.ordemServico.count({ where })).toBe(0);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { conferirMateriais: true } });
  });
});
