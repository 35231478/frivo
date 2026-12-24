/**
 * LGPD, exportação completa com as rotas reais e um PostgreSQL real. As duas empresas canário do robô de isolamento
 * (tests/robo/seed-isolamento) têm um registro em CADA tabela do schema e todo texto com a marca da empresa: qualquer
 * dado da outra dentro do arquivo se denuncia, e tabela nova entra sozinha no teste.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { bancoDeTeste, chamarRota, logarComo, URL_PG } from "@/tests/util/modulos-pg";
import { lerCsv } from "@/lib/folha/planilha";
import { codigoDoPasso, deBase32, gerarSegredo, passoDoInstante } from "@/lib/acesso/totp";

const sessao = vi.hoisted(() => ({ atual: null as any }));
const depois = vi.hoisted(() => ({ fila: [] as (() => unknown)[] }));
const emails = vi.hoisted(() => ({ enviados: [] as { empresaId: string; para: string; assunto: string; html: string }[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (f: () => unknown) => { depois.fila.push(f); } }));
vi.mock("@/lib/nfse/plugnotas", async (original) => ({ ...(await original<typeof import("@/lib/nfse/plugnotas")>()), baixarNfse: vi.fn(async () => { throw new Error("sem rede"); }) }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  enviarEmailInterno: vi.fn(async (empresaId: string, para: string, assunto: string, html: string) => { emails.enviados.push({ empresaId, para, assunto, html }); return { ok: true }; }),
}));
vi.setConfig({ testTimeout: 180_000, hookTimeout: 240_000 });

const A = "cana0Empresa", ANA = "cana0Usuario";
const SENHA = "Senha-ficticia-1";
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 contrato").toString("base64")}`;
const ROTA = "configuracoes/exportar-dados";

const banco = bancoDeTeste("teste_export_completa");

/** O ZIP pelo zipfile do Python (confere o CRC): nome → conteúdo em latin1 (nenhum byte se perde) */
function abrirZip(bytes: Uint8Array): Record<string, Buffer> {
  const dir = mkdtempSync(path.join(tmpdir(), "completa-"));
  try {
    const arq = path.join(dir, "p.zip");
    writeFileSync(arq, bytes);
    const json = execFileSync("python3", ["-I", "-c",
      "import sys,json,zipfile,base64\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n:base64.b64encode(z.read(n)).decode() for n in z.namelist()}))", arq,
    ], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
    return Object.fromEntries(Object.entries(JSON.parse(json) as Record<string, string>).map(([n, v]) => [n, Buffer.from(v, "base64")]));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const objetos = (b: Buffer) => {
  const [cab, ...ls] = lerCsv(b.toString("utf8")).map((l) => l.map((c) => (c == null ? "" : String(c))));
  return ls.map((l) => Object.fromEntries(cab.map((c, i) => [c.replace(/^\uFEFF/, ""), l[i] ?? ""])));
};

const pedir = (extra: Record<string, unknown> = {}) => chamarRota(ROTA, "POST", { parte: "completa", comFotos: true, confirmacao: SENHA, ...extra });
const rodarDepois = async () => { for (const f of depois.fila.splice(0)) await f(); };
async function baixar(id: string) {
  const mod = await import("@/app/api/configuracoes/exportar-dados/[id]/arquivo/route");
  return mod.GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ id }) });
}
async function gerar(extra: Record<string, unknown> = {}) {
  const r = await pedir(extra);
  expect(r.json).toMatchObject({ id: expect.any(String) });
  await rodarDepois();
  const e = await banco.prisma.exportacaoDados.findUnique({ where: { id: r.json.id } });
  expect(e).toMatchObject({ situacao: "PRONTA", erro: null });
  const res = await baixar(r.json.id);
  expect(res.status).toBe(200);
  return { e, arquivos: abrirZip(new Uint8Array(await res.arrayBuffer())) };
}

describe.skipIf(!URL_PG)("exportação completa", () => {
  beforeAll(async () => {
    await banco.subir();
    execFileSync(path.resolve("node_modules/.bin/vite-node"), ["--config", "vitest.config.ts", "tests/robo/seed-isolamento.ts"], { env: { ...process.env }, stdio: "pipe" });
    const { default: bcrypt } = await import("bcryptjs");
    const senha = await bcrypt.hash(SENHA, 4);
    await banco.prisma.usuario.update({ where: { id: ANA }, data: { senha } });
    await banco.prisma.usuario.create({ data: { id: "bia", empresaId: A, nome: "Bia <Sócia>", email: "bia@ficticio.test", senha, role: "ADMIN" } });
    await banco.prisma.usuario.create({ data: { id: "exadmin", empresaId: A, nome: "Ex", email: "ex@ficticio.test", senha, role: "ADMIN", ativo: false } });
    await banco.prisma.tecnico.update({ where: { id: "cana0Tecnico" }, data: { nome: "João da Silva", cpf: "52998224725" } });
    await banco.prisma.colaboradorDocumento.updateMany({ where: { colaboradorId: "cana0Tecnico" }, data: { arquivoUrl: PDF } });
    await banco.prisma.equipamento.update({ where: { id: "cana0Equipamento" }, data: { fotos: [PIXEL, PIXEL] } });
    await banco.prisma.cliente.update({ where: { id: "cana0Cliente" }, data: { nome: "=HIPERLINK(1)" } });
  });
  afterAll(() => banco.descer());
  beforeEach(async () => {
    depois.fila.length = 0; emails.enviados.length = 0;
    await banco.prisma.tentativaAcesso.deleteMany();
    await banco.prisma.exportacaoDados.deleteMany({ where: { id: { notIn: ["cana0ExportacaoDados", "canb0ExportacaoDados"] } } });
    await banco.prisma.empresaEvento.deleteMany({ where: { tipo: "TRILHA_EXPORTACAO" } });
    logarComo(sessao, { id: ANA, empresaId: A });
  });

  it("leva todas as tabelas da empresa, com salário e documentos, e nada da outra", async () => {
    const { tabelasDaCompleta } = await import("@/lib/exportacao/completa");
    const { arquivos, e } = await gerar();
    const nomes = Object.keys(arquivos);
    // Uma planilha por tabela que tem registro da empresa
    const faltam: string[] = [];
    for (const t of tabelasDaCompleta()) {
      const [{ n }] = await banco.prisma.$queryRawUnsafe(`SELECT count(*)::int n FROM "${t.tabela}" WHERE ${t.condicao}`, A);
      const csv = arquivos[`dados/${t.tabela}.csv`];
      // o download e o histórico dele são gravados depois de o arquivo pronto
      if (n > 0 && t.modelo !== "ExportacaoDadosDownload" && (!csv || (objetos(csv).length !== n && t.modelo !== "EmpresaEvento"))) faltam.push(`${t.modelo}: ${n} no banco, ${csv ? objetos(csv).length : "sem planilha"}`);
    }
    expect(faltam).toEqual([]);
    expect(nomes.filter((n) => n.startsWith("dados/")).length).toBeGreaterThan(280);
    const tudo = nomes.map((n) => `${n}\n${arquivos[n].toString("latin1")}`).join("\n");
    expect(tudo).not.toMatch(/CANARIO_B|canb0/i);
    // Salário e documento do colaborador, na pasta dele
    const [joao] = objetos(arquivos["dados/tecnicos.csv"]);
    expect(joao).toMatchObject({ nome: "João da Silva", cpf: "52998224725" });
    expect(Object.entries(joao).some(([c, v]) => /salario/.test(c) && v === "1234,56")).toBe(true);
    const [doc] = objetos(arquivos["dados/colaborador_documentos.csv"]);
    expect(doc.arquivo_url).toMatch(/^colaboradores\/Joao-da-Silva-.+\.pdf$/);
    expect(arquivos[doc.arquivo_url].toString()).toBe("%PDF-1.4 contrato");
    // As duas fotos do equipamento, byte a byte
    const fotos = JSON.parse(objetos(arquivos["dados/equipamentos.csv"])[0].fotos) as string[];
    expect(fotos).toHaveLength(2);
    for (const f of fotos) expect(arquivos[f].equals(Buffer.from(PIXEL.split(",")[1], "base64"))).toBe(true);
    // Todo caminho escrito numa planilha existe no ZIP
    const caminhos = [...tudo.matchAll(/(?:^|[;"])((?:anexos|colaboradores)\/[^;"\\\r\n]+)/gm)].map((m) => m[1]);
    expect(caminhos.length).toBeGreaterThan(20);
    expect(caminhos.filter((c) => !arquivos[c])).toEqual([]);
    // Fórmula não executa; o conteúdo do arquivo não vai para a célula
    expect(objetos(arquivos["dados/clientes.csv"])[0].nome).toBe("'=HIPERLINK(1)");
    expect(nomes.filter((n) => n.startsWith("dados/") && /;base64,/.test(arquivos[n].toString()))).toEqual([]);
    expect(nomes[0]).toBe("LEIA-ME.txt");
    expect(nomes).toContain("planilhas/01-clientes.csv");
    expect(e.linhas).toBeGreaterThan(280);
  });

  it("nenhuma senha, token ou chave sai", async () => {
    const { arquivos } = await gerar();
    const { senha } = await banco.prisma.usuario.findUnique({ where: { id: ANA } });
    const tudo = Object.values(arquivos).map((b) => b.toString("latin1")).join("\n");
    expect(tudo).not.toContain(senha);
    expect(tudo).not.toMatch(/\$2[aby]\$\d\d\$/);
    const { Prisma } = await import("@prisma/client");
    const { colunaSecreta } = await import("@/lib/exportacao/completa");
    for (const m of Prisma.dmmf.datamodel.models) for (const f of m.fields) {
      if (f.kind === "object" || f.type !== "String" || !colunaSecreta(m.name, f.name)) continue;
      const linhas = await banco.prisma.$queryRawUnsafe(`SELECT "${f.dbName ?? f.name}"::text v FROM "${m.dbName ?? m.name}" WHERE length("${f.dbName ?? f.name}"::text) > 12`);
      for (const { v } of linhas) if (!v.startsWith("data:") && !v.startsWith("CANARIO_A")) expect(tudo.includes(v), `${m.name}.${f.name}`).toBe(false);
    }
  });

  it("sem as fotos: a foto de trabalho fica fora e o documento continua", async () => {
    const { arquivos } = await gerar({ comFotos: false });
    expect(Object.keys(arquivos).some((n) => n.startsWith("anexos/equipamentos/"))).toBe(false);
    expect(objetos(arquivos["dados/equipamentos.csv"])[0].fotos).toContain("foto não incluída");
    expect(Object.keys(arquivos).some((n) => /^colaboradores\/Joao.*\.pdf$/.test(n))).toBe(true);
  });

  it("arquivo fora do banco: lê só o da própria empresa; o que não vier fica na lista", async () => {
    const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
    const chave = (emp: string, n: string) => `${emp}/equipamento-foto/2026/12/${n.repeat(32)}.jpg`;
    const pedidas: string[] = [];
    const guardado = new Map<string, Uint8Array>([[chave(A, "a"), new TextEncoder().encode("foto da A")]]);
    // As partes do próprio ZIP também passam por aqui
    definirArmazenamento({
      ler: async (c: string) => { pedidas.push(c); return guardado.get(c) ?? null; },
      gravar: async (c: string, b: Uint8Array) => { guardado.set(c, new Uint8Array(b)); }, enderecoAssinado: async () => "", apagar: async (c: string) => { guardado.delete(c); },
    });
    await banco.prisma.equipamento.update({ where: { id: "cana0Equipamento" }, data: { fotos: [chave(A, "a"), chave(A, "b"), chave("canb0Empresa", "c")].map((c) => `arquivo:${c}`) } });
    try {
      const { arquivos } = await gerar();
      const fotos = JSON.parse(objetos(arquivos["dados/equipamentos.csv"])[0].fotos) as string[];
      expect(arquivos[fotos[0]].toString()).toBe("foto da A");
      expect(arquivos["nao-incluidos.txt"].toString()).toContain("equipamentos cana0Equipamento (fotos)");
      expect(pedidas.some((c) => c.startsWith("canb0"))).toBe(false);
    } finally {
      definirArmazenamento(undefined);
      await banco.prisma.equipamento.update({ where: { id: "cana0Equipamento" }, data: { fotos: [PIXEL, PIXEL] } });
    }
  });

  it("tabela grande sai em lotes, sem repetir nem pular linha", async () => {
    await banco.prisma.empresaEvento.createMany({ data: Array.from({ length: 1203 }, (_, i) => ({ id: `lote-${i}`, empresaId: A, tipo: "TESTE_LOTE", detalhe: `n${i}` })) });
    const { arquivos } = await gerar({ comFotos: false });
    const ids = objetos(arquivos["dados/empresa_eventos.csv"]).map((l) => l.id).filter((id) => id.startsWith("lote-"));
    expect(ids).toHaveLength(1203);
    expect(new Set(ids).size).toBe(1203);
    await banco.prisma.empresaEvento.deleteMany({ where: { tipo: "TESTE_LOTE" } });
  });

  it("nota indisponível no emissor vai para a lista do que não entrou, sem derrubar a exportação", async () => {
    await banco.prisma.notaFiscal.update({ where: { id: "cana0NotaFiscal" }, data: { status: "CONCLUIDO", plugnotasId: "pn-1", numero: "77" } });
    const { arquivos, e } = await gerar();
    expect(arquivos["nao-incluidos.txt"].toString()).toContain("NFS-e 77 (XML)");
    expect(e.avisos).toContain("NFS-e 77 (PDF)");
  });

  it("a senha é pedida: sem ela, errada e além do limite, nada é gerado", async () => {
    expect((await pedir({ confirmacao: undefined })).json).toMatchObject({ campos: { confirmacao: "Informe a senha." } });
    expect((await pedir({ confirmacao: { x: 1 } })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect(await pedir({ confirmacao: "errada" })).toMatchObject({ status: 400, json: { campos: { confirmacao: "Senha incorreta." } } });
    expect((await pedir()).status).toBe(429); // nem a certa, até o prazo passar
    expect(depois.fila).toHaveLength(0);
    expect(await banco.prisma.exportacaoDados.count({ where: { parte: "completa" } })).toBe(0);
  });

  it("com a verificação em duas etapas ligada, a senha não serve: pede o código", async () => {
    const { criptografar } = await import("@/lib/crypto");
    const segredo = gerarSegredo();
    await banco.prisma.usuario.update({ where: { id: ANA }, data: { totpSegredo: criptografar(segredo), totpAtivadoEm: new Date(), totpUltimoPasso: null } });
    try {
      expect(await pedir()).toMatchObject({ status: 400, json: { campos: { confirmacao: "Código inválido. Confira os números e tente de novo." } } });
      expect((await pedir({ confirmacao: codigoDoPasso(deBase32(segredo)!, passoDoInstante(Date.now())) })).status).toBe(202);
    } finally {
      await banco.prisma.usuario.update({ where: { id: ANA }, data: { totpSegredo: null, totpAtivadoEm: null, totpUltimoPasso: null } });
    }
  });

  it("só o administrador, e nunca pela rota de download direto", async () => {
    logarComo(sessao, { id: "cana0Usuariogestor", empresaId: A, role: "ADMIN" }); // o papel é o do banco
    const outro = await banco.prisma.usuario.findFirst({ where: { empresaId: A, role: "OPERADOR", ativo: true } });
    logarComo(sessao, { id: outro.id, empresaId: A, role: "ADMIN" });
    expect((await pedir()).status).toBe(403);
    logarComo(sessao, { id: ANA, empresaId: A });
    expect((await chamarRota(`${ROTA}/baixar`, "POST", undefined, {}, "?parte=completa")).status).toBe(400);
  });

  it("histórico, aviso aos outros administradores e só quem gerou baixa, por 24 horas", async () => {
    const r = await pedir();
    await rodarDepois();
    const { id } = r.json;
    const e = await banco.prisma.exportacaoDados.findUnique({ where: { id } });
    expect(Math.round((e.expiraEm.getTime() - e.concluidaEm.getTime()) / 3600_000)).toBe(24);
    // E-mail: só para a outra administradora ativa desta empresa
    expect(emails.enviados.map((m) => [m.empresaId, m.para])).toEqual([[A, "bia@ficticio.test"]]);
    // Sino: a outra vê, quem gerou não, a outra empresa não
    const { contarExportacoesCompletas } = await import("@/lib/exportacao/completa-avisos");
    expect(await contarExportacoesCompletas(A, "bia")).toMatchObject({ exportacoesCompletas: 1, exportacaoCompletaId: id });
    expect((await contarExportacoesCompletas(A, ANA)).exportacoesCompletas).toBe(0);
    expect((await contarExportacoesCompletas("canb0Empresa", "canb0Usuario")).exportacoesCompletas).toBe(0);
    expect((await contarExportacoesCompletas(A, "bia", new Date(Date.now() + 4 * 86_400_000))).exportacoesCompletas).toBe(0);
    // Outro administrador e outra empresa não baixam
    logarComo(sessao, { id: "bia", empresaId: A });
    expect((await baixar(id)).status).toBe(403);
    logarComo(sessao, { id: "canb0Usuario", empresaId: "canb0Empresa" });
    expect((await baixar(id)).status).toBe(404);
    logarComo(sessao, { id: ANA, empresaId: A });
    expect((await baixar(id)).status).toBe(200);
    const trilha = await banco.prisma.empresaEvento.findMany({ where: { empresaId: A, tipo: "TRILHA_EXPORTACAO" }, orderBy: { criadoEm: "asc" } });
    expect(trilha.map((t: any) => [t.usuarioId, t.detalhe.split("\n")[0]])).toEqual([
      [ANA, "Pediu o Backup da conta"], [ANA, "Baixou o Backup da conta"],
    ]);
    // Vencida
    await banco.prisma.exportacaoDados.update({ where: { id }, data: { expiraEm: new Date(Date.now() - 1000) } });
    expect((await baixar(id)).status).toBe(410);
    // A rotina diária apaga o arquivo vencido sem ninguém abrir a tela; o registro e o histórico ficam
    const { limparVencidasDeTodas } = await import("@/lib/exportacao/segundo-plano");
    expect(await banco.prisma.exportacaoDadosParte.count({ where: { exportacaoId: id } })).toBeGreaterThan(0);
    await limparVencidasDeTodas();
    expect(await banco.prisma.exportacaoDadosParte.count({ where: { exportacaoId: id } })).toBe(0);
    expect(await banco.prisma.exportacaoDados.count({ where: { id } })).toBe(1);
  });
});
