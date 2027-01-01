/**
 * PMOC DO ZERO: do orçamento ao plano assinado. Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - converter a proposta duas vezes ao mesmo tempo dá um contrato só (antes, o segundo clique dava erro 500);
 *  - a proposta sem equipamento leva o local dela para o contrato (antes, o contrato ficava sem local e sem plano);
 *  - vários equipamentos de uma vez: numerados, com histórico, na permissão e na empresa de quem pede;
 *  - a ART e o RT informados uma vez vão para o contrato e para todos os rascunhos; publicar duas vezes não repete OS;
 *  - o cliente assina uma vez por todos os planos: não assina duas vezes, nem o que mudou com a página aberta; o plano
 *    alterado depois aparece como alterado e o documento diz isso.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-do-zero-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_do_zero_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-15T15:00:00.000Z");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const CPF = "529.982.247-25";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  doContrato: "pmocs/do-contrato", completar: "pmocs/do-contrato/completar", assinatura: "pmocs/do-contrato/assinatura", publicar: "pmocs/do-contrato/publicar",
  gerarContrato: "orcamentos/[id]/gerar-contrato", quantidade: "equipamentos/em-quantidade", assinar: "publico/pmoc-assinatura/[token]",
} as const;
async function chamar(rota: keyof typeof ROTAS, op: { id?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.9" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod.POST(req, { params: Promise.resolve({ id: op.id ?? "", token: op.id ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("PMOC do zero: do orçamento ao plano assinado (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e1", nome: "Outro cliente (fictício)", cpfCnpj: "45723174000110" }] });
    await prisma.unidade.createMany({ data: [{ id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" }, { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Anexo Norte" }, { id: "u3", empresaId: "e1", clienteId: "c1", nome: "Loja vazia" }] });
    await prisma.tipoOs.create({ data: { id: "toPrev", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.tecnico.create({ data: { id: "tRT", empresaId: "e1", nome: "Eng. Paula Rezende (fictícia)", crea: "CREA-GO 000000", cpf: "tRT", telefone: "62900000000", tipo: "RESPONSAVEL_TECNICO" } });
    await prisma.art.createMany({ data: [{ id: "art1", empresaId: "e1", clienteId: "c1", numero: "ART-0000-FICT" }, { id: "artOutro", empresaId: "e1", clienteId: "c2", numero: "ART-DE-OUTRO" }] });
    await prisma.equipamento.createMany({ data: [["q1", "u1"], ["q2", "u1"], ["q4", "u2"]].map(([id, unidadeId]) => ({ id, unidadeId, empresaId: "e1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" })) });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.pmocAssinatura.deleteMany({});
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.artItem.deleteMany({});
    await prisma.contrato.deleteMany({});
    await prisma.orcamento.deleteMany({});
    como();
  });

  const proposta = (extra: Record<string, unknown> = {}) => prisma.orcamento.create({ data: {
    id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "Proposta PMOC (fictícia)", clienteId: "c1", criadoPorId: "uA", tokenPublico: "tok-orc-1",
    tipo: "PROPOSTA_CONTRATO", status: "APROVADO", valorMensal: 480, frequenciaContrato: "TRIMESTRAL", diaExecucao: 10,
    dataInicioContrato: new Date("2027-01-01"), dataFimContrato: new Date("2027-12-31"), equipamentosCobertos: ["q1", "q2", "q4"], ...extra,
  } });
  /** Proposta sem RT nem ART (a ART sai depois do aceite) → contrato → um rascunho por local */
  async function comRascunhos(extra: Record<string, unknown> = {}) {
    await proposta(extra);
    const k = (await chamar("gerarContrato", { id: "o1" })).json.contratoId as string;
    const r = await chamar("doContrato", { corpo: { contratoId: k } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return { k, ids: r.json.criados.map((c: any) => c.id) as string[] };
  }
  async function publicados() {
    const c = await comRascunhos({ responsavelTecnicoId: "tRT", artId: "art1", artNumero: "ART-0000-FICT" });
    for (const id of c.ids) expect((await chamar("publicar", { corpo: { pmocId: id } })).status).toBe(200);
    return c;
  }
  async function linkDe(k: string) {
    const r = await chamar("assinatura", { corpo: { contratoId: k } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return (r.json.url as string).split("/").pop()!;
  }
  const pedido = async (t: string) => (await import("@/lib/pmoc-assinatura-server")).pedidoPeloToken(t);
  const assinar = async (t: string, versao?: string) => chamar("assinar", { id: t, corpo: { nome: "Ana Souza", cpf: CPF, assinaturaUrl: PNG, versao: versao ?? (await pedido(t))!.versao } });
  const locais = async (k: string) => (await (await import("@/lib/pmoc-do-contrato-server")).locaisDoContrato("e1", k))!;

  it("converter duas vezes ao mesmo tempo dá um contrato só, sem erro", async () => {
    await proposta();
    const r = await Promise.all([1, 2, 3].map(() => chamar("gerarContrato", { id: "o1" })));
    expect(r.every((x) => x.status < 300), JSON.stringify(r)).toBe(true);
    expect(new Set(r.map((x) => x.json.contratoId)).size).toBe(1);
    expect(await prisma.contrato.count()).toBe(1);
  });

  it("sem equipamento escolhido, o contrato cobre o local da proposta", async () => {
    await proposta({ equipamentosCobertos: [], unidadeId: "u3" });
    const k = (await chamar("gerarContrato", { id: "o1" })).json.contratoId;
    expect((await locais(k)).map((l) => l.nome)).toEqual(["Loja vazia"]);
  });

  it("cadastra vários iguais de uma vez, numerados e com histórico; respeita permissão, empresa e limite", async () => {
    const lote = { unidadeId: "u3", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", capacidade: "12.000 BTU/h", nome: "Loja", quantidade: 12 };
    const r = await chamar("quantidade", { corpo: lote });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const eq = await prisma.equipamento.findMany({ where: { id: { in: r.json.ids } }, orderBy: { nome: "asc" } });
    expect(eq).toHaveLength(12);
    expect([eq[0].nome, eq[11].nome]).toEqual(["Loja 01", "Loja 12"]);
    expect(await prisma.equipamentoAlteracao.count({ where: { equipamentoId: { in: r.json.ids }, acao: "CRIADO" } })).toBe(12);
    const antes = await prisma.equipamento.count();
    expect((await chamar("quantidade", { corpo: { ...lote, quantidade: 201 } })).status).toBe(400);
    expect((await chamar("quantidade", { corpo: { ...lote, marca: "" } })).status).toBe(400);
    so({ equipamentos: ["visualizar"], orcamentos: ["criar"] });
    expect((await chamar("quantidade", { corpo: lote })).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await chamar("quantidade", { corpo: lote })).status).toBe(400); // o local é de outra empresa
    expect(await prisma.equipamento.count()).toBe(antes);
  });

  it("a ART e o RT informados uma vez publicam todos os planos; repetir não duplica OS", async () => {
    const { k, ids } = await comRascunhos();
    expect(ids).toHaveLength(2);
    expect((await locais(k)).map((l) => l.plano?.falta)).toEqual([expect.arrayContaining(["número da ART"]), expect.arrayContaining(["número da ART"])]);
    const sem = await chamar("publicar", { corpo: { pmocId: ids[0] } });
    expect([sem.status, sem.json.erro]).toEqual([422, expect.stringContaining("ART")]);

    expect((await chamar("completar", { corpo: { contratoId: k, artId: "artOutro" } })).status).toBe(404); // a ART é de outro cliente
    // Quem executa, escolhido uma vez: vai para os planos sem técnico, e só com a competência do tipo de OS do cronograma
    expect((await locais(k)).map((l) => l.plano?.semExecutor)).toEqual([true, true]);
    await prisma.tecnico.create({ data: { id: "tExec", empresaId: "e1", nome: "Tomás (fictício)", cpf: "tExec", telefone: "62900000001" } });
    const semCompetencia = await chamar("completar", { corpo: { contratoId: k, tecnicoPadraoId: "tExec" } });
    expect([semCompetencia.status >= 400, await prisma.pmoc.count({ where: { contratoId: k, tecnicoPadraoId: "tExec" } })]).toEqual([true, 0]);
    await prisma.tecnico.update({ where: { id: "tExec" }, data: { competencias: { connect: { id: "toPrev" } } } });
    expect((await chamar("completar", { corpo: { contratoId: k, tecnicoPadraoId: "tExec" } })).status).toBe(200);
    expect(await prisma.pmoc.count({ where: { contratoId: k, tecnicoPadraoId: "tExec" } })).toBe(2);
    expect((await locais(k)).map((l) => l.plano?.semExecutor)).toEqual([false, false]);
    expect((await chamar("completar", { corpo: { contratoId: k, artId: "art1", responsavelTecnicoId: "tRT" } })).status).toBe(200);
    const ps = await prisma.pmoc.findMany({ where: { contratoId: k } });
    for (const p of ps) expect(p).toMatchObject({ artId: "art1", artNumero: "ART-0000-FICT", responsavelTecnicoId: "tRT", rtCrea: "CREA-GO 000000", status: "RASCUNHO" });
    expect(await prisma.contrato.findUnique({ where: { id: k } })).toMatchObject({ responsavelTecnicoId: "tRT" });
    expect(await prisma.artItem.count({ where: { contratoId: k, artId: "art1", encerradoEm: null } })).toBe(1);

    const r = await Promise.all([chamar("publicar", { corpo: { pmocId: ids[0] } }), chamar("publicar", { corpo: { pmocId: ids[0] } }), chamar("publicar", { corpo: { pmocId: ids[1] } })]);
    expect(r.map((x) => x.status)).toEqual([200, 200, 200]);
    const os = await prisma.ordemServico.count();
    expect(os).toBeGreaterThan(0);
    expect((await chamar("publicar", { corpo: { pmocId: ids[0] } })).json).toMatchObject({ jaPublicado: true, osGeradas: 0 });
    expect(await prisma.ordemServico.count()).toBe(os);
    expect(await prisma.pmocHistorico.count({ where: { pmocId: ids[0], acao: "Plano publicado" } })).toBe(1);
    expect((await locais(k)).map((l) => [l.plano?.status, l.plano?.falta])).toEqual([["PUBLICADO", []], ["PUBLICADO", []]]);
  });

  it("plano renovado: a ART sem término não é reaproveitada sozinha; com término na nova vigência, é", async () => {
    const { k, ids } = await comRascunhos();
    expect((await chamar("completar", { corpo: { contratoId: k, artId: "art1", responsavelTecnicoId: "tRT" } })).status).toBe(200);
    for (const id of ids) expect((await chamar("publicar", { corpo: { pmocId: id } })).status).toBe(200);
    // A renovação dos dois locais, em rascunho e sem ART (lib/pmoc-renovacao)
    const novos: string[] = [];
    for (const id of ids) {
      const { id: _i, criadoEm: _c, atualizadoEm: _a, linkPublico: _l, ...p } = await prisma.pmoc.findUniqueOrThrow({ where: { id } }) as any;
      const eq = await prisma.pmocEquipamento.findMany({ where: { pmocId: id } });
      const mais = (d: Date) => new Date(Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate()));
      const dados = Object.fromEntries(["empresaId", "clienteId", "unidadeId", "contratoId", "responsavelTecnicoId", "rtNome", "rtCrea"].map((c) => [c, p[c]]));
      const n = await prisma.pmoc.create({ data: { ...dados, nome: `${p.nome} (renovado)`, status: "RASCUNHO", dataInicio: mais(p.dataInicio), dataExpiracao: mais(p.dataExpiracao), equipamentos: { create: eq.map((e: any) => ({ equipamentoId: e.equipamentoId })) } } as any });
      novos.push(n.id);
    }
    const lidos = await locais(k);
    expect(lidos.map((l) => [l.plano?.falta, l.plano?.artDoContrato?.alcanca, l.plano?.artDoContrato?.numero])).toEqual([[["número da ART"], false, "ART-0000-FICT"], [["número da ART"], false, "ART-0000-FICT"]]);
    expect((await chamar("completar", { corpo: { contratoId: k } })).status).toBe(200);
    expect(await prisma.pmoc.count({ where: { id: { in: novos }, artNumero: null } })).toBe(2);
    expect((await chamar("publicar", { corpo: { pmocId: novos[0] } })).status).toBe(422);
    // A pessoa confirma a mesma ART: vai para os dois
    await chamar("completar", { corpo: { contratoId: k, artId: "art1" } });
    expect(await prisma.pmoc.count({ where: { id: { in: novos }, artId: "art1" } })).toBe(2);
    // Com término que alcança a nova vigência, o contrato passa a ART como sempre
    await prisma.pmoc.updateMany({ where: { id: { in: novos } }, data: { artId: null, artNumero: null } });
    const fim = (await prisma.pmoc.findUniqueOrThrow({ where: { id: novos[0] } })).dataExpiracao;
    await prisma.art.update({ where: { id: "art1" }, data: { termino: fim } });
    expect((await locais(k)).map((l) => [l.plano?.falta, l.plano?.artDoContrato?.alcanca])).toEqual([[[], true], [[], true]]);
    await chamar("completar", { corpo: { contratoId: k } });
    expect(await prisma.pmoc.count({ where: { id: { in: novos }, artId: "art1" } })).toBe(2);
    await prisma.art.update({ where: { id: "art1" }, data: { termino: null } });
  });

  it("visitas separadas da cobrança: o plano renovado mantém a frequência das visitas e continua pedindo a confirmação da ART", async () => {
    const { k, ids } = await comRascunhos({ frequenciaContrato: "MENSAL", intervaloVisitas: 3 });
    expect(await prisma.contrato.findUniqueOrThrow({ where: { id: k }, select: { periodicidade: true, intervaloVisitas: true } })).toEqual({ periodicidade: "MENSAL", intervaloVisitas: 3 });
    const meses = async (pmocId: string) => (await prisma.pmocCronograma.findMany({ where: { pmocId } })).map((i: any) => i.intervaloMeses);
    expect(await meses(ids[0])).toEqual([3]);
    await chamar("completar", { corpo: { contratoId: k, artId: "art1", responsavelTecnicoId: "tRT" } });
    for (const id of ids) expect((await chamar("publicar", { corpo: { pmocId: id } })).status).toBe(200);
    const { renovarPmoc } = await import("@/lib/pmoc-renovacao-server");
    const novo = (await renovarPmoc(ids[0], { empresaId: "e1", usuarioId: "uA" }, { nome: "Plano renovado", dataInicio: "2028-01-01", dataExpiracao: "2028-12-31" }))!;
    expect(await meses(novo.id)).toEqual([3]);
    const plano = (await locais(k)).find((l) => l.plano?.id === novo.id)?.plano;
    expect([plano?.falta, plano?.artDoContrato?.numero, plano?.artDoContrato?.alcanca]).toEqual([["número da ART"], "ART-0000-FICT", false]);
    expect((await chamar("publicar", { corpo: { pmocId: novo.id } })).status).toBe(422);
    expect((await chamar("completar", { corpo: { contratoId: k, artId: "art1" } })).status).toBe(200);
    expect((await chamar("publicar", { corpo: { pmocId: novo.id } })).status).toBe(200);
  });

  it("sem permissão ou de outra empresa, nada publica nem pede assinatura", async () => {
    const { k, ids } = await comRascunhos({ responsavelTecnicoId: "tRT", artId: "art1", artNumero: "ART-0000-FICT" });
    expect((await chamar("assinatura", { corpo: { contratoId: k } })).status).toBe(409); // nenhum publicado ainda
    const tudo = async () => [(await chamar("publicar", { corpo: { pmocId: ids[0] } })).status, (await chamar("completar", { corpo: { contratoId: k } })).status, (await chamar("assinatura", { corpo: { contratoId: k } })).status];
    so({ pmoc: ["visualizar"] });
    expect(await tudo()).toEqual([403, 403, 403]);
    como(permissoesTotais(), "e2");
    expect(await tudo()).toEqual([404, 404, 404]);
    expect(await prisma.pmoc.count({ where: { status: "PUBLICADO" } })).toBe(0);
  });

  it("um link assina todos os planos uma vez só, e o documento leva a assinatura", async () => {
    const { k, ids } = await publicados();
    const [t1, t2] = await Promise.all([linkDe(k), linkDe(k)]);
    expect(t1).toBe(t2);
    expect((await pedido(t1))!.planos.map((p) => [p.local, p.equipamentos, !!p.token])).toEqual([["Anexo Norte", 1, true], ["Sede Centro", 2, true]]);
    // A prévia do link no WhatsApp: a empresa e o contrato, sem o nome do cliente
    const { generateMetadata } = await import("@/app/(publico)/relatorio/pmoc-assinatura/[token]/page");
    const previa = async (t: string) => (await generateMetadata({ params: Promise.resolve({ token: t }) })) as any;
    expect(JSON.stringify(await previa(t1))).toContain("Contrato");
    expect((await previa(t1)).openGraph.siteName).toBeTruthy();
    expect(JSON.stringify(await previa("x".repeat(32)))).not.toContain("Contrato");
    expect((await chamar("assinar", { id: t1, corpo: { nome: "Ana Souza", cpf: "111.111.111-11", assinaturaUrl: PNG, versao: "" } })).status).toBe(400);

    const versao = (await pedido(t1))!.versao;
    const r = await Promise.all([assinar(t1, versao), assinar(t1, versao)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(await prisma.pmocAssinatura.findFirst()).toMatchObject({ nome: "Ana Souza", cpf: "52998224725", ip: "10.0.0.9" });
    expect((await locais(k)).map((l) => [l.plano?.assinatura?.situacao, l.plano?.assinatura?.nome])).toEqual([["ASSINADO", "Ana Souza"], ["ASSINADO", "Ana Souza"]]);
    expect(await prisma.pmocHistorico.count({ where: { pmocId: { in: ids }, acao: "Plano assinado pelo cliente no sistema" } })).toBe(2);
    expect((await pedido(t1))!.assinado?.nome).toBe("Ana Souza");

    // Um plano muda: só ele deixa de estar assinado, e um pedido novo nasce para assinar de novo
    await prisma.pmoc.update({ where: { id: ids[0] }, data: { artNumero: "ART-NOVA" } });
    expect((await locais(k)).map((l) => l.plano?.assinatura?.situacao).sort()).toEqual(["ALTERADO", "ASSINADO"]);
    const documento = async (id: string) => {
      const { carregarDocumento, gerarDocumento } = await import("@/lib/pmoc-documento-server"), { montarDocumento } = await import("@/lib/pmoc-documento");
      expect((await gerarDocumento({ id, empresaId: "e1" }))!.bytes.length).toBeGreaterThan(1000); // o PDF sai com o desenho embutido
      return montarDocumento((await carregarDocumento({ id, empresaId: "e1" }))!.dados).assinaturaCliente;
    };
    expect(await documento(ids[1])).toEqual({ linhas: ["Ana Souza · CPF ***.982.247-**", expect.stringContaining("Assinado no sistema em 15/12/2026")], imagem: PNG });
    expect(await documento(ids[0])).toEqual({ linhas: [expect.stringContaining("Plano alterado depois da assinatura de 15/12/2026")], imagem: null });

    vi.setSystemTime(new Date("2026-12-16T15:00:00.000Z"));
    const t3 = await linkDe(k);
    expect(t3).not.toBe(t1);
    expect((await assinar(t3)).status).toBe(200);
    expect((await locais(k)).every((l) => l.plano?.assinatura?.situacao === "ASSINADO")).toBe(true);
  });

  it("o plano que mudou com a página aberta não é assinado; contrato cancelado fecha o link", async () => {
    const { k, ids } = await publicados();
    const t = await linkDe(k);
    const versao = (await pedido(t))!.versao;
    await prisma.pmocEquipamento.deleteMany({ where: { pmocId: ids[1], equipamentoId: "q2" } });
    const r = await assinar(t, versao);
    expect([r.status, r.json.erro]).toEqual([409, expect.stringContaining("mudaram")]);
    expect(await prisma.pmocAssinaturaPlano.count()).toBe(0);
    await prisma.contrato.update({ where: { id: k }, data: { status: "CANCELADO" } });
    expect(await pedido(t)).toBeNull();
    expect((await chamar("assinar", { id: t, corpo: { nome: "Ana Souza", cpf: CPF, assinaturaUrl: PNG, versao } })).status).toBe(404);
    expect(await pedido("nao-existe-nao-existe-1")).toBeNull();
  });
});
