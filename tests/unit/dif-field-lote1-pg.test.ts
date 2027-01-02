/**
 * Comparação com o Field, lote 1, em PostgreSQL real: o SQL do sino (duas vezes, com linhas dentro, igual ao Prisma), as
 * notificações de cada pessoa, os recentes, a lista de localizações e o histórico de viagens. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { semTravar } from "./helpers/sem-travar";

const URL_PG = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const SCHEMA = `teste_dif_field1_${process.pid}`;
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-05_notificacoes_sino.sql");
const prismaBin = path.join(RAIZ, "node_modules/.bin/prisma");
const h = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));

const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const AGORA = new Date();
const ha = (min: number) => new Date(AGORA.getTime() - min * 60_000);

describe.skipIf(!URL_PG)("lote 1 da comparação com o Field (PostgreSQL real)", () => {
  let prisma: any, url: string;
  let n: typeof import("@/lib/notificacoes/servidor");
  let push: typeof import("@/lib/push/servidor");
  const ana = { empresaId: "e1", usuarioId: "uAna" }, leo = { empresaId: "e1", usuarioId: "uLeo" }, fora = { empresaId: "e2", usuarioId: "uFora" };

  beforeAll(async () => {
    url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
    execFileSync(prismaBin, ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    for (const k of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) delete process.env[k];
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    n = await import("@/lib/notificacoes/servidor");
    push = await import("@/lib/push/servidor");
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "a@x.test" }, { id: "e2", nome: "Outra", cnpj: "2", email: "b@x.test" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" },
      { id: "uLeo", empresaId: "e1", nome: "Leo", email: "leo@x.test", senha: "x", role: "TECNICO" },
      { id: "uFora", empresaId: "e2", nome: "Fora", email: "fora@x.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.veiculo.createMany({ data: [
      { id: "veiculo-a", empresaId: "e1", placa: "ABC1D23", marca: "Fiat", modelo: "Fiorino", ano: "2022" }, { id: "veiculo-b", empresaId: "e1", placa: "XYZ9K87", marca: "VW", modelo: "Saveiro", ano: "2021" },
    ] });
    await prisma.tecnico.create({ data: { id: "tLeo", empresaId: "e1", nome: "Leo", cpf: "1", telefone: "1", email: "leo@x.test", veiculoId: "veiculo-b" } });
    await prisma.cliente.createMany({ data: [
      { id: "cliente-1", empresaId: "e1", nome: "Padaria Pão Quente Ltda", nomeFantasia: "Padaria", cpfCnpj: "11" },
      { id: "cliente-2", empresaId: "e1", nome: "Hotel Sol", cpfCnpj: "22", ativo: false },
      { id: "cliente-x", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "cliente-1", nome: "Matriz", cidade: "São Paulo", estado: "SP", logradouro: "Rua A", numero: "10", bairro: "Centro" },
      { id: "u2", empresaId: "e1", clienteId: "cliente-1", nome: "Depósito", ativo: false },
      { id: "u3", empresaId: "e1", clienteId: "cliente-2", nome: "Recepção" },
      { id: "ux", empresaId: "e2", clienteId: "cliente-x", nome: "Matriz da outra" },
    ] });
    const os = (id: string, numero: string, empresaId = "e1") => ({ id, empresaId, numero, clienteId: empresaId === "e1" ? "cliente-1" : "cliente-x", unidadeId: empresaId === "e1" ? "u1" : "ux", criadoPorId: empresaId === "e1" ? "uAna" : "uFora", descricao: "x", status: "EM_ANDAMENTO" });
    await prisma.ordemServico.createMany({ data: [os("ordem-001", "OS-1"), os("ordem-002", "OS-2"), os("ordem-00x", "OS-9", "e2")] });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o aviso entra no sino de quem pode ver, sem chaves de push e uma vez só", async () => {
    const mandar = () => push.enviarPush({ empresaId: "e1", tipo: "FATURA_APROVADA", alcance: "escritorio", usuarios: ["uAna", "uLeo", "uFora"], chave: "fatura:1", mensagem: { titulo: "Fatura aprovada", corpo: "Padaria aprovou a fatura 12", url: "/faturamento", tag: "f1" } as any });
    await mandar(); await mandar();
    const doAna = await n.listarNotificacoes(ana);
    expect(doAna).toMatchObject({ total: 1, naoLidas: 1, favoritas: 0, temMais: false });
    expect(doAna.itens[0]).toMatchObject({ titulo: "Fatura aprovada", texto: "Padaria aprovou a fatura 12", url: "/faturamento", lida: false });
    expect((await n.listarNotificacoes(leo)).total).toBe(0);
    expect((await n.listarNotificacoes(fora)).total).toBe(0);
  });

  it("lida, não lida, estrela e todas; a de outra pessoa não se mexe", async () => {
    const id = (await n.listarNotificacoes(ana)).itens[0].id;
    for (const dono of [leo, fora]) expect(await n.marcarNotificacao(dono, { id, lida: true })).toBe(0);
    expect(await n.contarNaoLidas(ana)).toBe(1);
    await n.marcarNotificacao(ana, { id, lida: true, favorita: true });
    expect(await n.listarNotificacoes(ana, { aba: "favoritas" })).toMatchObject({ naoLidas: 0, favoritas: 1, itens: [{ id, lida: true, favorita: true }] });
    expect((await n.listarNotificacoes(ana, { aba: "nao-lidas" })).itens).toEqual([]);
    await n.marcarNotificacao(ana, { id, lida: false });
    expect(await n.contarNaoLidas(ana)).toBe(1);
    expect(await n.marcarNotificacao(ana, { lida: true })).toBe(1);
    expect(await n.contarNaoLidas(ana)).toBe(0);
  });

  it("a página seguinte continua de onde parou; o tipo sem permissão não aparece nem conta", async () => {
    await prisma.pushEnvio.createMany({ data: Array.from({ length: 25 }, (_, i) => ({ id: `p${String(i).padStart(2, "0")}`, empresaId: "e1", usuarioId: "uAna", tipo: "FATURA_APROVADA", chave: `k${i}`, titulo: `Aviso ${i}`, corpo: "x", criadoEm: ha(100 + Math.floor(i / 2)) })) });
    const p1 = await n.listarNotificacoes(ana), p2 = await n.listarNotificacoes(ana, { depoisDe: p1.itens.at(-1)!.id });
    expect([p1.itens.length, p1.temMais, p2.itens.length, p2.temMais]).toEqual([20, true, 6, false]);
    expect(new Set([...p1.itens, ...p2.itens].map((i) => i.id)).size).toBe(26);
    // O técnico com uma linha de fatura (acesso antigo) não a vê
    await prisma.pushEnvio.create({ data: { empresaId: "e1", usuarioId: "uLeo", tipo: "FATURA_APROVADA", chave: "velha", titulo: "Fatura", corpo: "x" } });
    expect(await n.listarNotificacoes(leo)).toMatchObject({ total: 0, naoLidas: 0 });
  });

  it("a rota: sem sessão 401, corpo inválido 400, de outra pessoa 404", async () => {
    const { GET, POST } = await import("@/app/api/notificacoes/route");
    const req = (corpo?: unknown) => new NextRequest("https://app.exemplo/api/notificacoes", corpo === undefined ? {} : { method: "POST", body: JSON.stringify(corpo) });
    h.sessao = null;
    expect([(await GET(req())).status, (await POST(req({ todas: true }))).status]).toEqual([401, 401]);
    h.sessao = { user: { id: "uFora", empresaId: "e2" } };
    expect([(await POST(req({ id: "p01" }))).status, (await POST(req({ id: "p01", lida: true }))).status]).toEqual([400, 404]);
    expect((await prisma.pushEnvio.findUnique({ where: { id: "p01" } })).lidoEm).toBeNull();
  });

  it("recentes: na ordem, só o da empresa e com a permissão de agora; o excluído some", async () => {
    const r = await import("@/lib/recentes/servidor");
    const u = { id: "uAna", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, email: "ana@x.test" } as any;
    let t = 0;
    for (const a of [{ tipo: "cliente", id: "cliente-1" }, { tipo: "ordem", id: "ordem-001" }, { tipo: "ordem", id: "ordem-00x" }, { tipo: "veiculo", id: "veiculo-a" }, { tipo: "ordem", id: "naoexiste1" }, { tipo: "cliente", id: "cliente-1" }] as const) await r.registrarAcesso("uAna", a, new Date(AGORA.getTime() + ++t * 1000));
    expect((await r.listarRecentes(u)).map((x) => [x.titulo, x.href])).toEqual([["Padaria", "/clientes/cliente-1"], ["ABC1D23", "/veiculos/veiculo-a/editar"], [expect.stringContaining("1"), "/ordens/ordem-001"]]);
    expect((await r.listarRecentes({ ...u, role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar"] } as any) })).map((x) => x.tipo)).toEqual(["cliente"]);
    expect(await r.listarRecentes({ ...u, id: "uLeo" })).toEqual([]);
  });

  it("localizações: os locais de todos os clientes; o inativo e o de cliente inativo só no filtro", async () => {
    const { carregarLocalizacoes } = await import("@/lib/localizacoes/lista-server");
    const l = await carregarLocalizacoes("e1", {});
    expect(l.total).toBe(1);
    expect(l.linhas[0]).toMatchObject({ nome: "Matriz", cliente: "Padaria", endereco: "Rua A, 10, Centro", cidade: "São Paulo/SP", equipamentos: 0 });
    expect((await carregarLocalizacoes("e1", { inativos: "1" })).linhas.map((x) => x.nome).sort()).toEqual(["Depósito", "Recepção"]);
    expect((await carregarLocalizacoes("e1", { q: "sao paulo" })).total).toBe(1);
    expect((await carregarLocalizacoes("e1", { q: "da outra" })).total).toBe(0);
  });

  it("viagens: do A caminho ao Cheguei, ou ao início do serviço; o veículo da atividade ou o do colaborador", async () => {
    const dia = new Date("2026-12-10T00:00:00Z"), as = (hm: string) => new Date(`2026-12-10T${hm}:00Z`);
    await prisma.atividadeOs.createMany({ data: [
      { id: "at1", empresaId: "e1", ordemServicoId: "ordem-001", titulo: "A", status: "CONCLUIDA", tecnicoId: "tLeo", veiculoId: "veiculo-a", iniciadaEm: as("12:00") },
      { id: "at2", empresaId: "e1", ordemServicoId: "ordem-002", titulo: "B", status: "EM_ANDAMENTO", tecnicoId: "tLeo", iniciadaEm: as("14:20") },
      { id: "atx", empresaId: "e2", ordemServicoId: "ordem-00x", titulo: "X", status: "EM_ANDAMENTO" },
    ] });
    const aviso = (atividadeId: string, evento: string, hm: string, empresaId = "e1") => ({ empresaId, atividadeId, evento, dia, registradoEm: as(hm), usuarioId: empresaId === "e1" ? "uLeo" : "uFora" });
    await prisma.atividadeAviso.createMany({ data: [aviso("at1", "A_CAMINHO", "11:00"), aviso("at1", "CHEGOU", "11:35"), aviso("at2", "A_CAMINHO", "14:00"), aviso("atx", "A_CAMINHO", "11:00", "e2")] });
    const { carregarViagens } = await import("@/lib/viagens/lista-server");
    const quem = { role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } as any;
    const v = await carregarViagens("e1", quem, {}, {} as any);
    expect(v.viagens.map((x) => [x.minutos, x.veiculoId, x.tecnico, x.destino])).toEqual([[20, "veiculo-b", "Leo", "Matriz"], [35, "veiculo-a", "Leo", "Matriz"]]);
    // Distância da empresa ao destino (1º do veículo no dia) e o tempo da chegada à conclusão
    await prisma.empresa.update({ where: { id: "e1" }, data: { latitude: -23.5, longitude: -46.6 } });
    await prisma.unidade.update({ where: { id: "u1" }, data: { latitude: -23.6, longitude: -46.6 } });
    await prisma.atividadeOs.update({ where: { id: "at1" }, data: { concluidaEm: as("12:50") } });
    const c = (await carregarViagens("e1", quem, {}, {} as any)).viagens;
    expect(c.map((x) => [x.noCliente, Math.round(x.km!), Math.round(x.volta!)])).toEqual([[null, 14, 14], [75, 14, 14]]);
    // Conferência: a leitura de 10/12 fecha com a de 11/12; a outra empresa e quem só vê as próprias não entram
    const { carregarConferencia } = await import("@/lib/viagens/conferencia-server");
    const leitura = async (id: string, d: string, km: number) => {
      await prisma.checklistPreenchido.create({ data: { id, empresaId: "e1", templateId: "mod-hod", veiculoId: "veiculo-a" } });
      await prisma.veiculoHodometro.create({ data: { empresaId: "e1", veiculoId: "veiculo-a", checklistId: id, dia: new Date(`${d}T00:00:00Z`), lidoEm: new Date(`${d}T10:00:00Z`), quilometragem: km } });
    };
    await prisma.checklistTemplate.create({ data: { id: "mod-hod", empresaId: "e1", nome: "Veículo" } });
    await leitura("h1", "2026-12-10", 1000); await leitura("h2", "2026-12-11", 1032); await leitura("h3", "2026-12-12", 1132);
    const r = await carregarConferencia("e1", quem, {}, { de: "2026-12-10", ate: "2026-12-11" } as any);
    expect(r.linhas.map((l) => [l.de, l.ate, l.viagens, l.noCliente, l.estimado, l.hodometro, l.situacao])).toEqual([
      ["2026-12-11", "2026-12-12", 0, 0, 0, 100, "SEM_VIAGEM"], ["2026-12-10", "2026-12-11", 1, 75, 29, 32, "CONFERE"],
    ]);
    expect(r.conferir).toBe(1);
    expect((await carregarConferencia("e2", quem, {}, {} as any)).total).toBe(0);
    expect((await carregarViagens("e1", quem, { veiculo: "veiculo-a" }, {} as any)).total).toBe(1);
    expect((await carregarViagens("e1", quem, {}, { gte: as("13:00") } as any)).total).toBe(1);
    // Os filtros: cliente e colaboradores (vários), com as opções de quem tem viagem na empresa
    expect([v.colaboradores, v.clientes]).toEqual([[{ valor: "tLeo", nome: "Leo" }], [{ valor: "cliente-1", nome: "Padaria" }]]);
    const total = async (sp: Record<string, string>) => (await carregarViagens("e1", quem, sp, {} as any)).total;
    expect([await total({ colaborador: "tLeo,outro" }), await total({ colaborador: "outro" }), await total({ cliente: "cliente-1" }), await total({ cliente: "cliente-2" }), await total({ cliente: "cliente-x" })]).toEqual([2, 0, 2, 0, 0]);
    // A lista filtrada por cliente mantém a distância desde a visita anterior do carro, que é de outro cliente
    await prisma.unidade.update({ where: { id: "u3" }, data: { latitude: -23.6, longitude: -46.6 } });
    await prisma.ordemServico.update({ where: { id: "ordem-002" }, data: { clienteId: "cliente-2", unidadeId: "u3" } });
    await prisma.atividadeOs.update({ where: { id: "at2" }, data: { veiculoId: "veiculo-a" } });
    const hotel = async (sp: Record<string, string>) => (await carregarViagens("e1", quem, sp, {} as any)).viagens.filter((x) => x.cliente === "Hotel Sol").map((x) => [Math.round(x.km!), Math.round(x.volta!)]);
    expect([await hotel({}), await hotel({ cliente: "cliente-2" })]).toEqual([[[0, 14]], [[0, 14]]]);
  });

  // Por último: mexe nas colunas da tabela
  it("sem o SQL, o aviso é gravado e o sino fica só com Pendências; com ele (2 vezes), o banco é o que o Prisma espera", async () => {
    psql(["-c", `ALTER TABLE push_envios DROP COLUMN corpo, DROP COLUMN lido_em, DROP COLUMN favorito`]);
    // Uma conexão nova: a antiga guarda o plano das consultas de antes
    await prisma.$disconnect();
    expect(await n.listarNotificacoes(ana)).toMatchObject({ itens: [], total: 0 });
    expect(await n.contarNaoLidas(ana)).toBe(0);
    await push.enviarPush({ empresaId: "e1", tipo: "FATURA_APROVADA", alcance: "escritorio", usuarios: ["uAna"], chave: "sem-sql", mensagem: { titulo: "Antes", corpo: "x", url: "/x", tag: "x" } as any });
    expect(psql(["-c", "SELECT count(*) FROM push_envios WHERE chave = 'sem-sql'"])).toBe("1");
    psql(["-f", ARQUIVO]);
    psql(["-c", "UPDATE push_envios SET favorito = true WHERE chave = 'sem-sql'"]);
    psql(["-f", ARQUIVO]);
    expect(psql(["-c", "SELECT coalesce(corpo, 'NULO') || ' ' || favorito FROM push_envios WHERE chave = 'sem-sql'"])).toBe("NULO true");
    await prisma.$disconnect();
    expect(await n.listarNotificacoes(ana, { aba: "favoritas" })).toMatchObject({ naoLidas: 0, itens: [{ titulo: "Antes", lida: true }] });
    const diff = await semTravar(prismaBin, ["migrate", "diff", "--from-url", url, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url } });
    expect(diff.split("\n").filter((x) => x.trim() && !x.trim().startsWith("--"))).toEqual([]);
  });
});
