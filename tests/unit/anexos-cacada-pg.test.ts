/**
 * Caçada de anexos e fotos: as rotas de verdade num PostgreSQL de verdade, nos sete lugares que guardam anexo (cliente,
 * fornecedor, contrato, orçamento, OS, conta a pagar e a receber):
 *  - o mesmo arquivo de novo não duplica; a mesma foto em outro equipamento entra;
 *  - excluir guarda por 30 dias; recuperar devolve o arquivo igual, no mesmo endereço; dois cliques: só um vale;
 *  - outra empresa: 404 em abrir, excluir, listar os excluídos e recuperar, e sem permissão, 403;
 *  - a miniatura é leve e fica em pé; os 30 envios em sequência entram todos;
 *  - SQL idempotente; antes dele, excluir continua funcionando.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/anexos-cacada-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import { semTravar } from "./helpers/sem-travar";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_anexos_cacada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (e: string, permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: `u-${e}`, name: "Ana", email: `ana@${e}.com`, empresaId: e, role: "OPERADOR", permissoes, tecnicoId: null } };
};

type Origem = "CLIENTE" | "FORNECEDOR" | "CONTRATO" | "ORCAMENTO" | "OS" | "CONTA_PAGAR" | "CONTA_RECEBER";
const LUGARES: { origem: Origem; dono: string; lista: () => Promise<any>; um: () => Promise<any>; modelo: string; campos?: Record<string, string> }[] = [
  { origem: "CLIENTE", dono: "c-e1", modelo: "anexoCliente", lista: () => import("@/app/api/clientes/[id]/anexos/route"), um: () => import("@/app/api/clientes/[id]/anexos/[anexoId]/route") },
  { origem: "FORNECEDOR", dono: "fo-e1", modelo: "fornecedorAnexo", lista: () => import("@/app/api/fornecedores/[id]/anexos/route"), um: () => import("@/app/api/fornecedores/[id]/anexos/[anexoId]/route") },
  { origem: "CONTRATO", dono: "ct-e1", modelo: "anexoContrato", lista: () => import("@/app/api/contratos/[id]/anexos/route"), um: () => import("@/app/api/contratos/[id]/anexos/[anexoId]/route"), campos: { categoria: "ANEXO" } },
  { origem: "ORCAMENTO", dono: "or-e1", modelo: "orcamentoAnexo", lista: () => import("@/app/api/orcamentos/[id]/anexos/route"), um: () => import("@/app/api/orcamentos/[id]/anexos/[anexoId]/route") },
  { origem: "OS", dono: "os-e1", modelo: "osAnexo", lista: () => import("@/app/api/ordens/[id]/anexos/route"), um: () => import("@/app/api/ordens/[id]/anexos/[anexoId]/route"), campos: { referencia: "GERAL", legenda: "Fachada" } },
  { origem: "CONTA_PAGAR", dono: "cp-e1", modelo: "contaPagarAnexo", lista: () => import("@/app/api/contas-pagar/[id]/anexos/route"), um: () => import("@/app/api/contas-pagar/[id]/anexos/[anexoId]/route") },
  { origem: "CONTA_RECEBER", dono: "cr-e1", modelo: "contaReceberAnexo", lista: () => import("@/app/api/contas-receber/[id]/anexos/route"), um: () => import("@/app/api/contas-receber/[id]/anexos/[anexoId]/route") },
];

describe.skipIf(!URL_PG)("anexos e fotos: repetido, recuperar, outra empresa e miniatura (PostgreSQL real)", () => {
  let prisma: any, foto: Uint8Array;
  const p = <T,>(v: T) => ({ params: Promise.resolve(v) });
  const enviar = async (l: (typeof LUGARES)[number], bytes: Uint8Array | string, nome = "foto.jpg", campos: Record<string, string> = l.campos ?? {}) => {
    const fd = new FormData();
    fd.append("arquivo", new File([bytes as never], nome));
    for (const [k, v] of Object.entries(campos)) fd.append(k, v);
    const r = await (await l.lista()).POST(new NextRequest("http://frivo.test/x", { method: "POST", body: fd }), p({ id: l.dono }));
    return { status: r.status, j: await r.json() };
  };
  const idDe = (j: any): string => (Array.isArray(j) ? j[0].id : j.foto?.id ?? j.documento?.id ?? j.id);
  const abrir = async (l: (typeof LUGARES)[number], id: string, q = "?inline=1") => (await l.um()).GET(new NextRequest(`http://frivo.test/x${q}`), p({ id: l.dono, anexoId: id }));
  const excluir = async (l: (typeof LUGARES)[number], id: string) => (await l.um()).DELETE(new NextRequest("http://frivo.test/x", { method: "DELETE" }), p({ id: l.dono, anexoId: id }));
  const excluidos = async (l: { origem: string; dono: string }, corpo?: unknown) => {
    const m = await import("@/app/api/anexos-excluidos/route");
    const url = `http://frivo.test/api/anexos-excluidos?origem=${l.origem}&dono=${l.dono}`;
    return corpo ? m.POST(new NextRequest(url, { method: "POST", body: JSON.stringify(corpo) })) : m.GET(new NextRequest(url));
  };
  const jpeg = async (cor: string, w = 60, h = 40) => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: cor } }).jpeg().toBuffer());
  const sql = (arquivo: string) => execFileSync("psql", [URL_PG!, "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO ${SCHEMA}`, "-f", arquivo], { stdio: "pipe" });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    foto = await jpeg("#336699");
    for (const [e, n] of [["e1", "11"], ["e2", "22"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: `${n}.111.111/0001-11`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente", cpfCnpj: `33.333.333/0001-${n}` } });
      await prisma.unidade.create({ data: { id: `un-${e}`, empresaId: e, clienteId: `c-${e}`, nome: "Matriz" } });
      await prisma.equipamento.create({ data: { id: `eq-${e}`, empresaId: e, unidadeId: `un-${e}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX", nome: "Split" } });
      await prisma.fornecedor.create({ data: { id: `fo-${e}`, empresaId: e, nome: "Peças Frias" } });
      await prisma.contrato.create({ data: { id: `ct-${e}`, empresaId: e, clienteId: `c-${e}`, numero: "CTR-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2027-01-01") } });
      await prisma.orcamento.create({ data: { id: `or-${e}`, empresaId: e, clienteId: `c-${e}`, codigo: "ORC-1", nome: "Troca", tokenPublico: `tok-${e}`, criadoPorId: `u-${e}` } });
      await prisma.ordemServico.create({ data: { id: `os-${e}`, empresaId: e, numero: "OS-1", clienteId: `c-${e}`, unidadeId: `un-${e}`, criadoPorId: `u-${e}`, descricao: "Preventiva" } });
      await prisma.atividadeOs.create({ data: { id: `at-${e}`, ordemServicoId: `os-${e}`, empresaId: e, titulo: "Preventiva" } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: `at-${e}`, equipamentoId: `eq-${e}` } });
      await prisma.contaPagar.create({ data: { id: `cp-${e}`, empresaId: e, numero: "CP-1", fornecedor: "Imobiliária", descricao: "Aluguel", valorTotal: 100, saldoRestante: 100 } });
      await prisma.contaReceber.create({ data: { id: `cr-${e}`, empresaId: e, numero: "CR-1", clienteId: `c-${e}`, descricao: "Serviço", valor: 100 } });
    }
  }, 240_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it.each(LUGARES)("$origem: enviar, repetir, excluir, recuperar; outra empresa não vê nem mexe", async (l) => {
    logar("e1");
    const a = await enviar(l, foto, "Fachada São João.jpg");
    expect(a.status, JSON.stringify(a.j)).toBe(201);
    const id = idDe(a.j);

    // O reenvio (caiu a internet depois de gravar) devolve o que já está
    const b = await enviar(l, foto, "outro nome.jpg");
    expect(b.status).toBe(200);
    expect((Array.isArray(b.j) ? b.j[0] : b.j).repetido).toBe(true);
    expect(idDe(b.j)).toBe(id);
    expect(await prisma[l.modelo].count()).toBe(1);

    // Outra empresa: a mesma 404, com o endereço completo na mão
    const antes = await prisma[l.modelo].findUnique({ where: { id } });
    logar("e2");
    expect((await abrir(l, id)).status).toBe(404);
    expect((await abrir(l, id, "?inline=1&tam=mini")).status).toBe(404);
    expect((await excluir(l, id)).status).toBe(404);
    expect((await excluidos(l)).status).toBe(404);
    expect((await excluidos(l, { id })).status).toBe(404);
    // …e pelo cadastro dela, o id do anexo do outro também não abre
    const seu = { ...l, dono: l.dono.replace("-e1", "-e2") };
    expect((await abrir(seu, id)).status).toBe(404);
    expect((await excluir(seu, id)).status).toBe(404);
    expect((await excluidos(seu, { id })).status).toBe(404);
    logar("e1", permissoesVazias());
    expect((await excluidos(l)).status).toBe(403);
    expect((await excluidos(l, { id })).status).toBe(403);
    expect(await prisma[l.modelo].findUnique({ where: { id } })).toEqual(antes);

    // Excluir com dois cliques: um exclui; some do lugar e aparece nos excluídos
    logar("e1");
    const dois = await Promise.all([excluir(l, id), excluir(l, id)]);
    expect(dois.filter((r) => r.status < 300).length).toBeGreaterThanOrEqual(1);
    expect((await abrir(l, id)).status).toBe(404);
    const lista = await (await excluidos(l)).json();
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id, nome: "Fachada São João.jpg", tipo: "image/jpeg", excluidoPor: "Ana" });
    expect(JSON.stringify(lista)).not.toContain("base64");

    // Recuperar com dois cliques: um vale; a linha volta igual, no mesmo endereço
    const rec = await Promise.all([excluidos(l, { id }), excluidos(l, { id })]);
    expect(rec.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(await prisma[l.modelo].findUnique({ where: { id } })).toEqual(antes);
    const r = await abrir(l, id);
    expect(r.status).toBe(200);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(foto);
    expect(await (await excluidos(l)).json()).toEqual([]);
  }, 60_000);

  it("OS: a mesma foto vale para outro equipamento ou outra legenda; o equipamento que saiu volta em branco", async () => {
    logar("e1");
    const os = LUGARES[4], f = await jpeg("#aa3322");
    const a = await enviar(os, f, "f.jpg", { referencia: "eq-e1", legenda: "Filtro" });
    expect(a.status, JSON.stringify(a.j)).toBe(201);
    expect((await enviar(os, f, "f.jpg", { referencia: "GERAL", legenda: "Filtro" })).status).toBe(201);
    expect((await enviar(os, f, "f.jpg", { referencia: "eq-e1", legenda: "Filtro sujo" })).status).toBe(201);
    expect((await enviar(os, f, "f.jpg", { referencia: "eq-e1", legenda: "Filtro" })).j.repetido).toBe(true);
    const acoes = async () => (await prisma.osHistorico.findMany({ where: { ordemServicoId: "os-e1" }, select: { acao: true } })).map((h: any) => h.acao);
    const n = (await acoes()).length;
    await excluir(os, idDe(a.j));
    const linha = await prisma.anexoExcluido.findUnique({ where: { id: idDe(a.j) } });
    await prisma.anexoExcluido.update({ where: { id: linha.id }, data: { dados: { ...linha.dados, equipamentoId: "eq-que-saiu" } } });
    const r = await excluidos(os, { id: idDe(a.j) });
    expect((await r.json()).foto).toMatchObject({ legenda: "Filtro", equipamentoId: null });
    expect((await acoes()).length).toBe(n + 2); // excluiu e recuperou, no histórico
    expect(await acoes()).toContain("Foto recuperada");
  });

  it("proposta: recuperar respeita o limite de anexos e o rascunho", async () => {
    logar("e1");
    const orc = LUGARES[3], x = idDe((await enviar(orc, await jpeg("#010203"))).j);
    await excluir(orc, x);
    await prisma.orcamento.update({ where: { id: "or-e1" }, data: { status: "ENVIADO" } });
    expect((await excluidos(orc, { id: x })).status).toBe(409);
    await prisma.orcamento.update({ where: { id: "or-e1" }, data: { status: "RASCUNHO" } });
    for (let i = await prisma.orcamentoAnexo.count({ where: { orcamentoId: "or-e1" } }); i < 12; i++) expect((await enviar(orc, `%PDF-1.7 proposta ${i}`, `p${i}.pdf`)).status).toBe(201);
    const cheio = await excluidos(orc, { id: x });
    expect([cheio.status, (await cheio.json()).erro]).toEqual([400, expect.stringContaining("12")]);
    expect(await prisma.anexoExcluido.count({ where: { id: x } }), "nada perdido na recusa").toBe(1);
  });

  it("30 arquivos em sequência: entram os 30, cada um com o nome que tinha", async () => {
    logar("e1");
    const antes = await prisma.anexoCliente.count({ where: { clienteId: "c-e1" } });
    for (let i = 0; i < 30; i++) expect((await enviar(LUGARES[0], `%PDF-1.7 ${i}`, `Laudo ${i} – Sala "${i}"/ç😀.pdf`)).status).toBe(201);
    expect(await prisma.anexoCliente.count({ where: { clienteId: "c-e1" } })).toBe(antes + 30);
  });

  it("30 dias: o que passou sai da lista, não recupera, e é limpo na próxima exclusão da empresa", async () => {
    logar("e1");
    const velho = idDe((await enviar(LUGARES[1], "%PDF-1.7 velho", "velho.pdf")).j), novo = idDe((await enviar(LUGARES[1], "%PDF-1.7 novo", "novo.pdf")).j);
    await excluir(LUGARES[1], velho);
    await prisma.anexoExcluido.update({ where: { id: velho }, data: { excluidoEm: new Date(Date.now() - 31 * 86400_000) } });
    expect(await (await excluidos(LUGARES[1])).json()).toEqual([]);
    expect((await excluidos(LUGARES[1], { id: velho })).status).toBe(404);
    await excluir(LUGARES[1], novo);
    expect(await prisma.anexoExcluido.findUnique({ where: { id: velho } })).toBeNull();
  });

  it("miniatura: 320 px e em pé (a foto deitada do celular traz a rotação no arquivo); a foto aberta é a original", async () => {
    logar("e1");
    const ruido = Buffer.alloc(1600 * 1200 * 3); for (let i = 0; i < ruido.length; i++) ruido[i] = (i * 2654435761) >>> 24;
    const deitada = new Uint8Array(await sharp(ruido, { raw: { width: 1600, height: 1200, channels: 3 } }).withMetadata({ orientation: 6 }).jpeg({ quality: 80 }).toBuffer());
    expect(deitada.length).toBeGreaterThan(300_000);
    const id = idDe((await enviar(LUGARES[4], deitada, "IMG_1.jpg")).j);
    const mini = await abrir(LUGARES[4], id, "?inline=1&tam=mini");
    const bytes = Buffer.from(await mini.arrayBuffer()), m = await sharp(bytes).metadata();
    expect(mini.headers.get("Content-Type")).toBe("image/jpeg");
    expect(bytes.length).toBeLessThan(deitada.length / 10);
    expect(Math.max(m.width!, m.height!)).toBeLessThanOrEqual(400);
    expect(m.height!).toBeGreaterThan(m.width!);
    expect(new Uint8Array(await (await abrir(LUGARES[4], id)).arrayBuffer())).toEqual(deitada);
    const { carregarGaleria } = await import("@/lib/os/galeria-server");
    expect((await carregarGaleria("e1", "os-e1")).fotos.find((f) => f.id === id)!.mini).toContain("tam=mini");
  });

  it("recusas com o motivo: vídeo, compactado, HEIC no documento do cliente, arquivo vazio e sem arquivo", async () => {
    logar("e1");
    const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]), heic = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
    expect((await enviar(LUGARES[0], mp4, "obra.mp4")).j.erro).toContain("Vídeo");
    expect((await enviar(LUGARES[0], new Uint8Array([0x52, 0x61, 0x72, 0x21, 0x1a, 7]), "fotos.rar")).j.erro).toContain("compactado");
    await prisma.orcamentoAnexo.deleteMany({ where: { orcamentoId: "or-e1" } });
    expect((await enviar(LUGARES[3], heic, "IMG.heic")).j.erro).toContain("HEIC");
    expect((await enviar(LUGARES[4], heic, "IMG.heic")).j.erro).toContain("HEIC");
    expect((await enviar(LUGARES[0], heic, "IMG.heic")).status, "no cadastro, o arquivo fica guardado").toBe(201);
    expect((await enviar(LUGARES[0], new Uint8Array(), "vazio.pdf")).status).toBe(400);
    const cortado = await (await LUGARES[0].lista()).POST(new NextRequest("http://frivo.test/x", { method: "POST", body: "corpo cortado", headers: { "content-type": "multipart/form-data; boundary=zz" } }), p({ id: "c-e1" }));
    expect(cortado.status).toBe(400);
  });

  it("excluir de vez o cliente, o local e o fornecedor leva os anexos excluídos deles, e só os deles", async () => {
    logar("e1");
    await prisma.cliente.createMany({ data: ["novo", "fica"].map((x, i) => ({ id: `cl-${x}`, empresaId: "e1", nome: x, cpfCnpj: `44.444.444/0001-0${i}` })) });
    await prisma.unidade.createMany({ data: ["cl-novo", "cl-fica", "cl-fica"].map((clienteId, i) => ({ id: `lo-${i}`, empresaId: "e1", clienteId, nome: `Local ${i}`, principal: i < 2 })) });
    await prisma.fornecedor.create({ data: { id: "fo-novo", empresaId: "e1", nome: "Avulso" } });
    const guardado = (id: string, origem: string, donoId: string, empresaId = "e1") => ({ id, origem, donoId, empresaId, nome: "doc.pdf", tipo: "application/pdf", tamanho: 3, conteudo: "abc", dados: {} });
    await prisma.anexoExcluido.createMany({ data: [
      guardado("x-cliente", "CLIENTE", "cl-novo"), guardado("x-local", "UNIDADE", "lo-0"), guardado("x-local-2", "UNIDADE", "lo-2"), guardado("x-forn", "FORNECEDOR", "fo-novo"),
      guardado("x-fica", "CLIENTE", "cl-fica"), guardado("x-outra", "CLIENTE", "cl-novo", "e2"),
    ] });
    const restam = async () => (await prisma.anexoExcluido.findMany({ where: { id: { startsWith: "x-" } }, orderBy: { id: "asc" } })).map((a: any) => a.id);
    const { excluirCliente, excluirFornecedorAvulso } = await import("@/lib/clientes/exclusao-server");
    const { excluirLocal } = await import("@/lib/clientes/excluir-local");
    expect(await excluirCliente("e1", "cl-novo")).toMatchObject({ ok: true });
    expect(await restam()).toEqual(["x-fica", "x-forn", "x-local-2", "x-outra"]);
    expect(await excluirLocal("lo-2", "e1")).toEqual({ ok: true });
    expect(await excluirFornecedorAvulso("e1", "fo-novo")).toMatchObject({ ok: true });
    expect(await restam()).toEqual(["x-fica", "x-outra"]);
    // com histórico, o cliente não sai e nada dele se perde
    await prisma.anexoExcluido.create({ data: guardado("x-hist", "CLIENTE", "c-e1") });
    expect(await excluirCliente("e1", "c-e1")).toMatchObject({ ok: false, status: 409 });
    expect(await restam()).toContain("x-hist");
  });

  it("SQL aditivo: roda duas vezes; antes dele, excluir funciona e a lista vem vazia", async () => {
    logar("e1");
    await prisma.$executeRawUnsafe('DROP TABLE "anexos_excluidos"');
    const id = idDe((await enviar(LUGARES[1], "%PDF-1.7 sem tabela", "x.pdf")).j);
    expect((await excluir(LUGARES[1], id)).status).toBeLessThan(300);
    expect(await prisma.fornecedorAnexo.findUnique({ where: { id } })).toBeNull();
    expect(await (await excluidos(LUGARES[1])).json()).toEqual([]);
    await prisma.fornecedor.create({ data: { id: "fo-antes", empresaId: "e1", nome: "Antes do SQL" } });
    expect(await (await import("@/lib/clientes/exclusao-server")).excluirFornecedorAvulso("e1", "fo-antes")).toMatchObject({ ok: true });
    const arquivo = path.join(RAIZ, "prisma/sql/2027-07-04_anexos_excluidos.sql");
    sql(arquivo); sql(arquivo);
    const outro = idDe((await enviar(LUGARES[1], "%PDF-1.7 com tabela", "y.pdf")).j);
    await excluir(LUGARES[1], outro);
    expect(await (await excluidos(LUGARES[1])).json()).toHaveLength(1);
    // O banco criado pelo SQL é o mesmo do schema.prisma
    const url = process.env.DATABASE_URL!;
    const dif = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), ["migrate", "diff", "--from-url", url, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ });
    expect(dif).not.toContain("anexos_excluidos");
  }, 90_000);
});
