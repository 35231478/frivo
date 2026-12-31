/**
 * CONTRACHEQUES DO CONTADOR — enviar, conferir e confirmar, com PostgreSQL real, as rotas reais e o PDF fictício.
 * "Agora" é 02/12/2026: a folha de novembro ainda não foi gerada.
 *
 * Ana Prado de Sousa ganha 3.000,00, com assiduidade de 150,00 e adiantamento de 500,00; Bia Reis ganha 2.000,00; Caio é
 * sócio, só pró-labore. O arquivo traz Ana (código 12) e Bia (código 7).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { pedacosDoPdf } from "@/lib/folha/contracheque/pdf-server";
import { MSG_CONFERENCIA_MUDOU, MSG_FOLHA_FECHADA, MSG_SEM_CONTRACHEQUE, MSG_SEM_TEXTO, type Escolhas, type PreviaContracheques } from "@/lib/folha/contracheque/previa";
import { permissoesTotais } from "@/lib/permissoes";
import { contrachequesFicticios, pdfSemTexto, type FolhaFicticia, type PessoaFicticia } from "../util/contracheque-ficticio";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contracheque_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

type Quem = "ana" | "semFolha" | "outra";
const logar = (id: Quem = "ana") => {
  const permissoes = permissoesTotais();
  if (id === "semFolha") permissoes.financeiro.folha = false;
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId: id === "outra" ? "e2" : "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const responder = async (res: Response) => ({ status: res.status, json: await res.json().catch(() => null) });
async function chamar(rota: string, metodo: string, corpo?: unknown, params: object = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  return mod[metodo](
    new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) },
  ) as Promise<Response>;
}
const NOV = "2026-11";
const CNPJ = "12.345.678/0001-90";
const ANA: PessoaFicticia = {
  codigo: "12", nome: "ANA PRADO DE SOUZA", cargo: "TECNICO", cbo: "725705", admissao: "01/02/2024", salarioBase: 3100, fgts: 256,
  rubricas: [{ codigo: "8781", descricao: "SALARIO EMPREGADO", ref: "220:00", venc: 3100 }, { codigo: "150", descricao: "HORAS EXTRAS 50%", ref: "4:00", venc: 100 }, { codigo: "998", descricao: "I.N.S.S.", ref: "9,00", desc: 280 }, { codigo: "48", descricao: "VALE TRANSPORTE", desc: 120 }],
};
const BIA: PessoaFicticia = {
  codigo: "7", nome: "BIA REIS", cargo: "AUXILIAR", cbo: "411005", admissao: "10/03/2025", salarioBase: 2000, fgts: 160,
  rubricas: [{ codigo: "8781", descricao: "SALARIO EMPREGADO", ref: "220:00", venc: 2000 }, { codigo: "998", descricao: "I.N.S.S.", ref: "7,50", desc: 160 }],
};
const folha = (pessoas = [ANA, BIA], o: Partial<FolhaFicticia> = {}) => contrachequesFicticios({ empresa: "VENTO NORTE LTDA", cnpj: CNPJ, mes: "Novembro de 2026", pessoas, ...o });

describe.skipIf(!URL_PG)("contracheques do contador (PostgreSQL real)", () => {
  let prisma: any;
  const cat: Record<string, string> = {};
  const enviar = async (pdf: Uint8Array | Uint8Array[], etapa: "previa" | "confirmar", extra: { escolhas?: Escolhas; total?: number; manterAnteriores?: boolean; competencia?: string } = {}) => {
    const fd = new FormData();
    for (const p of Array.isArray(pdf) ? pdf : [pdf]) fd.append("arquivo", new File([Buffer.from(p)], "folha.pdf", { type: "application/pdf" }));
    fd.append("etapa", etapa); fd.append("pedido", JSON.stringify({ competencia: NOV, ...extra }));
    const { POST } = await import("@/app/api/folha/contracheques/route");
    return responder(await POST(new NextRequest("http://localhost/api/folha/contracheques", { method: "POST", body: fd })));
  };
  const conferir = async (pdf: Uint8Array | Uint8Array[], extra: { escolhas?: Escolhas; manterAnteriores?: boolean } = {}): Promise<PreviaContracheques> => {
    const r = await enviar(pdf, "previa", extra);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return r.json.previa;
  };
  const importar = async (pdf: Uint8Array | Uint8Array[], extra: { escolhas?: Escolhas; manterAnteriores?: boolean } = {}) => {
    const { resumo } = await conferir(pdf, extra);
    const r = await enviar(pdf, "confirmar", { ...extra, total: resumo.total });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json;
  };
  const recusa = async (pdf: Uint8Array, extra = {}) => { const r = await enviar(pdf, "previa", extra); return [r.status, r.json.erro]; };
  const linhas = async (): Promise<any[]> => (await (await chamar("folha/financeiro", "GET", undefined, {}, `?competencia=${NOV}`)).json()).previa.linhas;
  const linha = async (chave: string) => (await linhas()).find((l) => l.chave === chave);
  const gerar = async () => {
    const ls = (await linhas()).filter((l) => !l.lancada && l.valor > 0);
    return responder(await chamar("folha/financeiro", "POST", { competencia: NOV, linhas: ls.map((l) => ({ chave: l.chave, descricao: l.descricao, valor: l.valor, vencimento: l.vencimento, competencia: l.competencia, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId, fornecedorId: l.fornecedorId, valorFolha: l.valorFolha, vale: l.vale })) }));
  };
  const vale = async (valor: number, extra: object = {}) => {
    const r = await responder(await chamar("folha/vales", "POST", { colaboradorId: "a", valor, data: "2026-11-10", contaBancariaId: "cb1", pago: false, competencia: NOV, meses: 1, ...extra }));
    expect(r.status, JSON.stringify(r.json)).toBe(201);
  };
  const documentos = async (id: string, vivos = true) => prisma.colaboradorDocumento.findMany({ where: { colaboradorId: id, origem: "FOLHA", excluidoEm: vivos ? null : { not: null } } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T15:00:00.000Z"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Vento Norte", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: ["ana", "semFolha", "outra"].map((id) => ({ id, empresaId: id === "outra" ? "e2" : "e1", nome: id, email: `${id}@x.com`, senha: "x" })) });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", padrao: true } });
    const { criarPlanoPadrao } = await import("@/lib/financeiro/plano-categorias-server");
    await criarPlanoPadrao(prisma, "e1");
    for (const c of await prisma.categoriaFinanceira.findMany({ where: { empresaId: "e1", grupo: false } })) cat[c.nome] = c.id;
    await prisma.modeloEncargos.create({ data: { empresaId: "e1", nome: "CLT", regime: "CLT", padrao: true, itens: [{ nome: "FGTS", percentual: 8 }, { nome: "INSS patronal", percentual: 20 }] } });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    logar();
    await prisma.contaPagar.deleteMany({}); await prisma.folhaFinanceiro.deleteMany({}); await prisma.folhaSnapshot.deleteMany({});
    await prisma.tecnico.deleteMany({}); await prisma.configuracao.deleteMany({}); await prisma.empresaFiscal.deleteMany({}); await prisma.empresaEvento.deleteMany({});
    for (const [i, [id, nome, salario, admissao]] of ([["a", "Ana Prado de Sousa", 3000, "2024-02-01"], ["b", "Bia Reis", 2000, "2025-03-15"], ["c", "Caio Neves", null, null]] as const).entries()) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: String(i).padStart(11, "0"), telefone: "62999990000", salario, dataAdmissao: admissao && new Date(admissao), folha: { create: { empresaId: "e1", regime: "CLT" } } } });
    }
    const item = (id: string, colaboradorId: string, nome: string, valor: number, categoria: string) => ({ id, empresaId: "e1", colaboradorId, nome, valor, categoriaId: cat[categoria], comEncargos: false, criadoPorNome: "Ana" });
    await prisma.folhaItemFixo.createMany({ data: [item("pro", "c", "Pró-labore", 5000, "Pró-labore"), item("ass", "a", "Assiduidade", 150, "Gratificações e Benefícios")] });
  });

  it("a prévia põe o líquido ao lado do Frivo, soma a assiduidade, tira o adiantamento e mostra as diferenças; nada é gravado", async () => {
    await vale(500);
    const p = await conferir(await folha());
    expect(p.resumo).toEqual({ entram: 2, perguntas: 0, naoFecham: 0, total: 2450 + 1840 });
    const [ana, bia] = p.paginas;
    expect(ana).toMatchObject({ colaboradorId: "a", liquido: 2800, frivo: 3000, somam: [{ nome: "Assiduidade", valor: 150 }], adiantamento: 500, aPagar: 2450, entra: true });
    expect(ana.diferencas).toEqual([expect.stringMatching(/^Salário: R\$\s3\.100,00 no arquivo, R\$\s3\.000,00 no Frivo$/)]);
    expect(bia).toMatchObject({ colaboradorId: "b", liquido: 1840, aPagar: 1840, diferencas: ["Admissão: 10/03/2025 no arquivo, 15/03/2025 no Frivo"] });
    // FGTS: a soma do arquivo no lugar da estimativa; INSS: o patronal mais o descontado do colaborador
    expect(p.guias).toEqual([{ nome: "FGTS", antes: 400, depois: 416 }, { nome: "INSS", antes: 1000, depois: 1440 }]);
    expect(p.soNoFrivo).toEqual([]);
    expect([await prisma.folhaContracheque.count(), await prisma.folhaCodigoContador.count(), (await documentos("a")).length]).toEqual([0, 0, 0]);
  });

  it("confirmar: o a pagar vira o líquido, as guias seguem o arquivo, e as contas nascem com esses valores", async () => {
    await vale(500);
    expect(await importar(await folha())).toEqual({ importados: 2, total: 4290 });
    expect(await linha("SALARIO:a")).toMatchObject({ valorFolha: 2950, vale: 500, valor: 2450, contracheque: { liquido: 2800, adiantamento: 0 } });
    expect((await linha("FGTS")).valor).toBe(416);
    expect((await linha("INSS")).valor).toBe(1440);
    const r = await gerar();
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "e1", folhaItem: { isNot: null } }, select: { valorTotal: true, folhaItem: { select: { chave: true } } } });
    expect(Object.fromEntries(contas.map((c: any) => [c.folhaItem.chave, Number(c.valorTotal)]))).toEqual({ "SALARIO:a": 2450, "SALARIO:b": 1840, "SALARIO:c": 5000, FGTS: 416, INSS: 1440 });
    expect((await prisma.folhaValeDesconto.findMany()).map((d: any) => Number(d.valor))).toEqual([500]);
    // Com a folha gerada, o arquivo não entra; reabrir deixa importar de novo
    expect(await recusa(await folha())).toEqual([409, MSG_FOLHA_FECHADA]);
    await chamar("folha/reabrir-mes", "POST", { competencia: NOV, cancelarAbertas: true });
    expect((await linha("SALARIO:a")).valor).toBe(2450);
    await importar(await folha());
  });

  it("no Simples o INSS patronal não vira conta, e o descontado do colaborador vira", async () => {
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", regimeTributario: "SIMPLES_NACIONAL" } });
    expect(await linha("INSS")).toBeUndefined();
    await importar(await folha());
    expect((await linha("INSS")).valor).toBe(440);
  });

  it("o adiantamento que o contador já descontou não sai de novo, e no Frivo fica descontado até o valor dele", async () => {
    await vale(500);
    const comAdiantamento = { ...ANA, rubricas: [...ANA.rubricas, { codigo: "981", descricao: "DESC. ADIANT. SALARIAL", desc: 300 }] };
    const p = await conferir(await folha([comAdiantamento, BIA]));
    expect(p.paginas[0]).toMatchObject({ liquido: 2500, adiantamento: 0, aPagar: 2650 });
    expect(p.paginas[0].diferencas.at(-1)).toMatch(/^Adiantamento de salário de R\$\s300,00 já descontado no arquivo$/);
    await importar(await folha([comAdiantamento, BIA]));
    expect(await linha("SALARIO:a")).toMatchObject({ valorFolha: 2650, valor: 2650, vale: 300 });
    expect((await gerar()).status).toBe(201);
    expect((await prisma.folhaValeDesconto.findMany()).map((d: any) => Number(d.valor))).toEqual([300]);
  });

  it("importar de novo substitui: um contracheque, um PDF por pessoa e o anterior fora da ficha, com rastro", async () => {
    await importar(await folha());
    const corrigida = { ...ANA, rubricas: ANA.rubricas.map((r) => (r.codigo === "48" ? { ...r, desc: 100 } : r)) };
    await importar(await folha([corrigida, BIA]));
    expect(await prisma.folhaContracheque.count()).toBe(2);
    expect((await linha("SALARIO:a")).valor).toBe(2970);
    expect([(await documentos("a")).length, (await documentos("a", false)).length]).toEqual([1, 1]);
    // Só a página da Bia: o de Ana fica, a não ser que a pessoa desmarque
    const so = await folha([BIA]);
    expect((await conferir(so)).anteriores).toEqual([{ id: "a", nome: "Ana Prado de Sousa" }]);
    await importar(so);
    expect((await linha("SALARIO:a")).valor).toBe(2970);
    const sem = await conferir(so, { manterAnteriores: false });
    expect(sem.anteriores.map((x) => x.id)).toEqual(["a"]);
    await importar(so, { manterAnteriores: false });
    expect(await prisma.folhaContracheque.count()).toBe(1);
    expect((await linha("SALARIO:a")).valor).toBe(3150);
    expect((await documentos("a")).length).toBe(0);
  });

  it("na dúvida pergunta; a resposta ensina o código, e no mês seguinte a pessoa já vem casada", async () => {
    const curta = await folha([{ ...ANA, nome: "ANA P SOUZA" }, BIA]);
    const p = await conferir(curta);
    expect(p.paginas[0]).toMatchObject({ colaboradorId: null, parecidos: ["a"], entra: false, aPagar: null });
    expect(p.resumo).toMatchObject({ entram: 1, perguntas: 1 });
    expect(p.soNoFrivo).toEqual([{ id: "a", nome: "Ana Prado de Sousa", valor: 3150 }]);
    await importar(curta, { escolhas: { "0:1": { colaboradorId: "a" } } });
    expect((await prisma.folhaCodigoContador.findMany({ orderBy: { codigo: "asc" } })).map((c: any) => [c.codigo, c.colaboradorId])).toEqual([["12", "a"], ["7", "b"]]);
    expect((await conferir(curta)).paginas[0]).toMatchObject({ colaboradorId: "a", entra: true });
    // Casado com a pessoa errada e corrigido depois: o código segue a correção, e a errada perde o contracheque
    await importar(curta, { escolhas: { "0:1": { colaboradorId: "c" }, "0:2": { colaboradorId: "" } }, manterAnteriores: false });
    await importar(curta, { escolhas: { "0:1": { colaboradorId: "a" } } });
    expect((await prisma.folhaContracheque.findMany({ orderBy: { colaboradorId: "asc" } })).map((c: any) => c.colaboradorId)).toEqual(["a", "b"]);
  });

  it("a página que não fecha não entra sozinha; marcada, entra com o líquido dela. A mesma pessoa duas vezes, só uma", async () => {
    const torta = await folha([{ ...ANA, liquido: 2900 }, BIA]);
    const p = await conferir(torta);
    expect(p.paginas[0]).toMatchObject({ colaboradorId: "a", entra: false, problemas: ["Vencimentos menos descontos não dá o líquido."] });
    expect(p.resumo).toMatchObject({ entram: 1, naoFecham: 1 });
    expect((await conferir(torta, { escolhas: { "0:1": { mesmoAssim: true } } })).paginas[0]).toMatchObject({ entra: true, aPagar: 3050 });
    const dobrada = await conferir(await folha([ANA, { ...ANA, codigo: "13" }]));
    expect(dobrada.paginas.map((x) => x.entra)).toEqual([true, false]);
    expect(dobrada.paginas[1].problemas).toEqual(["Ana Prado de Sousa já tem outra página neste arquivo."]);
  });

  it("recusa outra empresa, outro mês, outra folha, imagem e PDF sem contracheque", async () => {
    expect(await recusa(await folha(undefined, { cnpj: "98.765.432/0001-10" }))).toEqual([422, "O arquivo é do CNPJ 98.765.432/0001-10. O desta empresa é 12.345.678/0001-90."]);
    expect(await recusa(await folha(undefined, { mes: "Outubro de 2026" }))).toEqual([422, "O arquivo é de outubro de 2026. Esta é a folha de novembro de 2026."]);
    expect(await recusa(await folha(undefined, { titulo: "Adiantamento" }))).toEqual([422, "O arquivo não é da Folha Mensal. Envie só a folha do mês."]);
    expect(await recusa(await pdfSemTexto())).toEqual([422, MSG_SEM_TEXTO]);
    const { PDFDocument } = await import("pdf-lib");
    const outro = await PDFDocument.create(); outro.addPage().drawText("Resumo da folha");
    expect(await recusa(await outro.save())).toEqual([422, MSG_SEM_CONTRACHEQUE]);
    expect((await recusa(await folha(), { competencia: "2027-01" }))[0]).toBe(400);
  });

  it("um arquivo por pessoa, enviados juntos; e a folha que muda entre conferir e confirmar pede para conferir de novo", async () => {
    const pdfs = [await folha([ANA]), await folha([BIA])];
    const p = await conferir(pdfs);
    expect(p.paginas.map((x) => [x.chave, x.colaboradorId])).toEqual([["0:1", "a"], ["1:1", "b"]]);
    await vale(200);
    const r = await enviar(pdfs, "confirmar", { total: p.resumo.total });
    expect([r.status, r.json.erro]).toEqual([409, MSG_CONFERENCIA_MUDOU]);
    expect(await prisma.folhaContracheque.count()).toBe(0);
  });

  it("sigilo: sem a permissão da folha, nem prévia, nem PDF, nem o documento na ficha; outra empresa não vê nada", async () => {
    await importar(await folha());
    const c = await prisma.folhaContracheque.findFirst({ where: { colaboradorId: "a" } });
    const pdf = () => chamar("folha/contracheques/[id]", "GET", undefined, { id: c.id });
    const lista = async () => (await responder(await chamar("tecnicos/[id]/documentos", "GET", undefined, { id: "a" }))).json?.documentos?.map((d: any) => [d.nome, d.categoria, d.origem]);
    const daFicha = (metodo: string, corpo?: unknown) => chamar("tecnicos/[id]/documentos/[docId]", metodo, corpo, { id: "a", docId: c.documentoId });
    const r = await pdf();
    expect([r.status, r.headers.get("content-type")]).toEqual([200, "application/pdf"]);
    // O PDF guardado é só o dela
    const texto = (await pedacosDoPdf(new Uint8Array(await r.arrayBuffer())))!.flat().map((p) => p.texto).join(" ");
    expect([texto.includes("ANA PRADO"), texto.includes("BIA REIS")]).toEqual([true, false]);
    expect(await lista()).toEqual([["Contracheque de novembro de 2026.pdf", "contracheque", "FOLHA"]]);
    expect((await daFicha("GET")).status).toBe(200);
    // Pela ficha ninguém corrige nem exclui: importar de novo substitui
    expect([(await daFicha("PATCH", { nome: "x" })).status, (await daFicha("DELETE")).status]).toEqual([404, 404]);
    logar("semFolha");
    expect([(await pdf()).status, (await enviar(await folha(), "previa")).status, (await daFicha("GET")).status]).toEqual([403, 403, 404]);
    expect(await lista()).toEqual([]);
    logar("outra");
    expect([(await pdf()).status, (await daFicha("GET")).status]).toEqual([404, 404]);
    expect((await enviar(await folha(), "previa")).json.erro).toMatch(/^O arquivo é do CNPJ/);
    // A trilha conta quantos, sem nome nem valor
    const eventos = await prisma.empresaEvento.findMany({ where: { empresaId: "e1" } });
    expect(eventos.map((e: any) => e.detalhe).filter((d: string) => /contracheque/i.test(d))).toEqual([expect.stringMatching(/novembro de 2026[^]*Colaboradores: 2/)]);
    expect(JSON.stringify(eventos)).not.toMatch(/Ana Prado|2\.800/);
  });

  it("sem contracheque, a folha é a de antes", async () => {
    expect(await linha("SALARIO:a")).toMatchObject({ valorFolha: 3150, valor: 3150 });
    expect((await linha("SALARIO:a")).contracheque).toBeUndefined();
  });
});
