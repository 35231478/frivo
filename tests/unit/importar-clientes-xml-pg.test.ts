/**
 * Importar clientes pelo XML das notas (paridade com o Conta Azul; lib/importacao/xml-nfe): o destinatário de cada NF-e
 * de VENDA vira uma linha da importação de clientes, e o motor de sempre faz o resto.
 *  - regra pura: os campos do destinatário (IE "ISENTO" fica em branco, CEP com hífen), o mesmo cliente em várias notas
 *    vira uma linha (a nota mais recente), e ficam de fora, com o motivo: nota de compra, de outra empresa, sem
 *    destinatário, XML que não é NF-e e a mesma nota repetida;
 *  - pela rota de verdade (PostgreSQL real): prévia sem gravar, confirmar cria os clientes no lote da importação, o
 *    cliente que já existe (mesmo CNPJ) é atualizado sem duplicar, MULTIEMPRESA (a mesma nota na outra empresa é "de
 *    outra empresa"; o cliente de uma não aparece na outra) e PERMISSÃO (sem Clientes › criar, 403).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { dvChave } from "@/lib/compras/nfe";
import { COLUNAS_XML, tabelaDosXml } from "@/lib/importacao/xml-nfe";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_clientes_xml_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const BASE = readFileSync(path.join(RAIZ, "tests/unit/fixtures/nfe/nfe-4521-frigelar.xml"), "utf8");
const CHAVE_BASE = "35261011222333000181550010000045211000045217";
/** A empresa que VENDE nas notas de teste (o emitente da fixture) */
const CNPJ_VENDEDORA = "11222333000181";

interface Dest { doc: string; nome: string; ie?: string; email?: string; fone?: string; cep?: string; semEndereco?: boolean }
/** Uma NF-e de venda da fixture, com outro número (chave válida), outro destinatário e outra data */
function notaDeVenda(n: number, dest: Dest | null, dhEmi = "2026-10-15T10:30:00-03:00") {
  const chave43 = `${CHAVE_BASE.slice(0, 25)}${String(n).padStart(9, "0")}${CHAVE_BASE.slice(34, 43)}`;
  const chave = chave43 + dvChave(chave43);
  const tag = dest ? (dest.doc.length === 11 ? "CPF" : "CNPJ") : "";
  const end = dest && !dest.semEndereco
    ? `<enderDest><xLgr>RUA DAS PALMEIRAS</xLgr><nro>${n}</nro><xCpl>SALA 2</xCpl><xBairro>CENTRO</xBairro><cMun>3106200</cMun><xMun>BELO HORIZONTE</xMun><UF>MG</UF>${dest.cep ? `<CEP>${dest.cep}</CEP>` : ""}${dest.fone ? `<fone>${dest.fone}</fone>` : ""}</enderDest>` : "";
  const destXml = dest ? `<dest><${tag}>${dest.doc}</${tag}><xNome>${dest.nome}</xNome>${end}<indIEDest>1</indIEDest>${dest.ie ? `<IE>${dest.ie}</IE>` : ""}${dest.email ? `<email>${dest.email}</email>` : ""}</dest>` : "";
  return BASE.replaceAll(CHAVE_BASE, chave).replace(/<dest>[\s\S]*?<\/dest>/, destXml).replace(/<dhEmi>[^<]*<\/dhEmi>/, `<dhEmi>${dhEmi}</dhEmi>`);
}
const HOSPITAL: Dest = { doc: "11444777000161", nome: "HOSPITAL SANTA CLARA LTDA", ie: "0623456780012", email: "compras@santaclara.exemplo", fone: "3133334444", cep: "30140000" };
const JOAO: Dest = { doc: "52998224725", nome: "JOAO DA SILVA", ie: "ISENTO" };
const col = (c: (typeof COLUNAS_XML)[number]) => COLUNAS_XML.indexOf(c);

describe("XML da NF-e de venda → linhas da importação de clientes", () => {
  it("o destinatário com IE, e-mail, telefone e endereço; IE ISENTO em branco; ordenado pelo nome", () => {
    const r = tabelaDosXml([{ nome: "a.xml", texto: notaDeVenda(1, HOSPITAL) }, { nome: "b.xml", texto: notaDeVenda(2, JOAO) }], CNPJ_VENDEDORA);
    expect(r.recusados).toEqual([]);
    expect(r.tabela[0]).toEqual([...COLUNAS_XML]);
    expect(r.tabela.slice(1).map((l) => l[col("nome")])).toEqual(["HOSPITAL SANTA CLARA LTDA", "JOAO DA SILVA"]);
    const h = r.tabela[1];
    expect([h[col("cnpj_cpf")], h[col("inscricao_estadual")], h[col("email")], h[col("telefone")], h[col("cep")], h[col("endereco")], h[col("numero")], h[col("complemento")], h[col("bairro")], h[col("cidade")], h[col("estado")]])
      .toEqual(["11444777000161", "0623456780012", "compras@santaclara.exemplo", "3133334444", "30140-000", "RUA DAS PALMEIRAS", "1", "SALA 2", "CENTRO", "BELO HORIZONTE", "MG"]);
    expect(r.tabela[2][col("inscricao_estadual")]).toBe("");
  });

  it("o mesmo cliente em várias notas vira uma linha, com os dados da nota mais recente", () => {
    const antiga = notaDeVenda(3, { ...HOSPITAL, email: "antigo@santaclara.exemplo" }, "2026-09-01T10:00:00-03:00");
    const nova = notaDeVenda(4, HOSPITAL, "2026-10-20T10:00:00-03:00");
    const r = tabelaDosXml([{ nome: "nova.xml", texto: nova }, { nome: "antiga.xml", texto: antiga }], CNPJ_VENDEDORA);
    expect(r.tabela).toHaveLength(2);
    expect(r.tabela[1][col("email")]).toBe("compras@santaclara.exemplo");
    expect(r.notas).toBe(2);
  });

  it("ficam de fora, com o motivo: compra, outra empresa, para a própria empresa, sem destinatário, não é NF-e e nota repetida", () => {
    const r = tabelaDosXml([
      { nome: "transferencia.xml", texto: notaDeVenda(5, { doc: "11222333000262", nome: "FILIAL DA PROPRIA EMPRESA" }) },
      { nome: "boa.xml", texto: notaDeVenda(6, HOSPITAL) },
      { nome: "consumidor.xml", texto: notaDeVenda(7, null) },
      { nome: "lixo.xml", texto: "<html><body>oi</body></html>" },
      { nome: "repetida.xml", texto: notaDeVenda(6, HOSPITAL) },
    ], CNPJ_VENDEDORA);
    expect(r.tabela).toHaveLength(2);
    expect(r.recusados.map((x) => x.arquivo)).toEqual(["transferencia.xml", "consumidor.xml", "lixo.xml", "repetida.xml"]);
    expect(r.recusados.map((x) => x.motivo)).toEqual([
      expect.stringMatching(/própria empresa/), expect.stringMatching(/sem destinatário/), expect.stringMatching(/não é uma NF-e/), expect.stringMatching(/mesma nota/),
    ]);
    // Para a EMPRESA DESTINATÁRIA (Clima Total) a nota da fixture é de compra
    const compra = tabelaDosXml([{ nome: "frigelar.xml", texto: BASE }], "12345678000190");
    expect(compra.recusados[0].motivo).toMatch(/Nota de compra/);
    const outra = tabelaDosXml([{ nome: "x.xml", texto: notaDeVenda(8, HOSPITAL) }], "98765432000110");
    expect(outra.recusados[0].motivo).toMatch(/não foi emitida pela empresa/);
  });
});

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes } };
};
async function importarXml(arquivos: { nome: string; texto: string }[], etapa: "previa" | "confirmar") {
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const fd = new FormData();
  for (const a of arquivos) fd.append("arquivo", new File([a.texto], a.nome, { type: "text/xml" }));
  fd.append("etapa", etapa);
  const res: Response = await mod.POST(new NextRequest("http://localhost/x", { method: "POST", body: fd }), { params: Promise.resolve({ entidade: "clientes" }) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}

describe.skipIf(!URL_PG)("Importar clientes pelo XML, pela rota (PostgreSQL real)", () => {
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
      { id: "e1", nome: "Frigelar", cnpj: "11.222.333/0001-81", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" }] });
    // O João já é cliente da e1 (sem e-mail): a nota atualiza, não duplica
    await prisma.cliente.create({ data: { id: "c-joao", empresaId: "e1", nome: "João da Silva", cpfCnpj: "529.982.247-25", tipoPessoa: "FISICA" } });
  }, 180_000);
  beforeEach(() => logar());
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const lote = () => [
    { nome: "nf-1.xml", texto: notaDeVenda(1, HOSPITAL) },
    { nome: "nf-2.xml", texto: notaDeVenda(2, { ...JOAO, email: "joao@exemplo.com.br" }) },
    { nome: "transferencia.xml", texto: notaDeVenda(5, { doc: CNPJ_VENDEDORA, nome: "A PROPRIA EMPRESA" }) },
  ];

  it("prévia: 1 a criar, 1 a atualizar, a nota para a própria empresa listada à parte; nada gravado", async () => {
    const r = await importarXml(lote(), "previa");
    expect(r.status).toBe(200);
    expect(r.json.analise.resumo).toMatchObject({ criar: 1, atualizar: 1, erros: 0 });
    expect(r.json.xmlRecusados).toEqual([{ arquivo: "transferencia.xml", motivo: expect.stringMatching(/própria empresa/) }]);
    expect(await prisma.cliente.count({ where: { empresaId: "e1" } })).toBe(1);
  });

  it("confirmar: cria o Hospital com os dados da nota, atualiza o João sem duplicar, num lote de importação", async () => {
    const r = await importarXml(lote(), "confirmar");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, criados: 1, atualizados: 1, comErro: 0 });
    const h = await prisma.cliente.findFirst({ where: { empresaId: "e1", cpfCnpj: "11.444.777/0001-61" } });
    expect(h).toMatchObject({ tipoPessoa: "JURIDICA", inscricaoEstadual: "0623456780012", email: "compras@santaclara.exemplo", telefone: "3133334444", cep: "30140-000", estado: "MG" });
    const j = await prisma.cliente.findUnique({ where: { id: "c-joao" } });
    expect(j.email).toBe("joao@exemplo.com.br");
    expect(await prisma.cliente.count({ where: { empresaId: "e1" } })).toBe(2);
    const l = await prisma.importacaoLote.findUnique({ where: { id: r.json.loteId } });
    expect(l).toMatchObject({ empresaId: "e1", arquivo: "3 XML de NF-e" });
  });

  it("multiempresa: na outra empresa as mesmas notas são 'de outra empresa' e nada é criado", async () => {
    logar(permissoesTotais(), "e2");
    const r = await importarXml(lote(), "previa");
    expect(r.status).toBe(400);
    expect(r.json.xmlRecusados.map((x: any) => x.motivo)).toEqual(Array(3).fill(expect.stringMatching(/não foi emitida pela empresa/)));
    expect(await prisma.cliente.count({ where: { empresaId: "e2" } })).toBe(0);
  });

  it("permissão: sem Clientes › criar, 403; misturar XML e planilha, 400", async () => {
    logar(montarPermissoes({ clientes: ["visualizar"] }));
    expect((await importarXml(lote(), "previa")).status).toBe(403);
    logar();
    const mod = await import("@/app/api/importacao/[entidade]/route");
    const fd = new FormData();
    fd.append("arquivo", new File([notaDeVenda(1, HOSPITAL)], "a.xml", { type: "text/xml" }));
    fd.append("arquivo", new File(["nome;cnpj_cpf\n"], "b.csv", { type: "text/csv" }));
    const res: Response = await mod.POST(new NextRequest("http://localhost/x", { method: "POST", body: fd }), { params: Promise.resolve({ entidade: "clientes" }) });
    expect(res.status).toBe(400);
  });
});
