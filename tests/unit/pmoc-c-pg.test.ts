/**
 * PMOC PR C — o cliente e a fiscalização enxergam o PMOC (PostgreSQL real, rotas reais, dados fictícios):
 *  - C3: o laudo da qualidade do ar do local — registrar (arquivo no armazenamento), validar por campo, listar com a
 *    situação, baixar, excluir; o aviso de vencimento (só o laudo ATUAL de local com plano em vigor; a antecedência da
 *    empresa); multiempresa;
 *  - C1: o portal — só os planos PUBLICADOS e ativos do cliente da sessão, com RT, ART, documento, OS feitas e próximas
 *    (só com "Ver OS") e o laudo do local; documento, ART e laudo de outro cliente ou de rascunho dão 404;
 *  - C2: o QR — coberto pelo plano em vigor até a data, o RT e o registro, a última e a próxima do plano para o
 *    equipamento; nada sem plano em vigor, com o equipamento inativo ou de outro cliente.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, montarPermissoes } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria } from "@/lib/arquivos/memoria";
import { PDF, PNG, HTML, dataUrl } from "./arquivos-exemplo";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmocc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const TOTAIS = permissoesTotais();
const comoAdmin = (empresaId = "e1") => { sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uX", name: "Ana", email: "a@x.test", empresaId, role: "ADMIN", permissoes: TOTAIS, tecnicoId: null } }; };
const comoSoVer = () => { sessao.atual = { user: { id: "uV", name: "Vera", email: "v@x.test", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ pmoc: ["visualizar"] }), tecnicoId: null } }; };
const PERM_PORTAL = { verOS: true, verDocumentos: true };
const comoContato = (clienteId = "c1", permissoes: Record<string, boolean> = PERM_PORTAL) => {
  sessao.portal = { user: { id: `ct-${clienteId}`, name: "Contato", email: "c@x.test", clienteId, clienteNome: "Clínica", empresaId: "e1", permissoes } };
};

async function rota(caminho: string, metodo: string, params: Record<string, string> = {}, corpo?: FormData | object, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${caminho}/route`);
  const body = corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo);
  const headers = corpo instanceof FormData || corpo === undefined ? undefined : { "Content-Type": "application/json" };
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, body, headers }), { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, res, json: tipo.includes("json") ? await res.json() : null };
}
const laudo = (campos: Record<string, string>, arquivo: { bytes: Uint8Array; nome: string; tipo: string } | null = { bytes: PDF, nome: "laudo.pdf", tipo: "application/pdf" }) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  if (arquivo) fd.append("arquivo", new File([new Uint8Array(arquivo.bytes)], arquivo.nome, { type: arquivo.tipo }));
  return rota("pmocs/laudos", "POST", {}, fd);
};
const VALIDO = { unidadeId: "u1", dataColeta: "2027-01-10", laboratorio: "Laboratório Ar Puro (fictício)", validade: "2027-07-10", resultado: "CONFORME" };
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const AGORA = new Date("2027-03-10T15:00:00Z");

describe.skipIf(!URL_PG)("PMOC PR C (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "11.444.777/0001-61", email: "e1@x.test" },
      { id: "e2", nome: "Outra Empresa (fictícia)", cnpj: "98.765.432/0001-10", email: "e2@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x", role: "ADMIN" },
      { id: "uX", empresaId: "e2", nome: "Xavier", email: "x@x.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "1" },
      { id: "c2", empresaId: "e1", nome: "Delta Comércio (fictício)", cpfCnpj: "2" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Anexo" },
      { id: "u3", empresaId: "e1", clienteId: "c2", nome: "Matriz Delta" }, { id: "u9", empresaId: "e2", clienteId: "c9", nome: "Outra" },
      // decisão 4: um local da Clínica SEM plano nenhum
      { id: "u4", empresaId: "e1", clienteId: "c1", nome: "Depósito" },
    ] });
    const eq = (id: string, unidadeId: string, ativo = true) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: `Split ${id}`, ativo });
    await prisma.equipamento.createMany({ data: [eq("q1", "u1"), eq("q2", "u1"), eq("qInativo", "u1", false), eq("qMudou", "u3"), eq("qAnexo", "u2")] });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Manutenção Preventiva" } });
    const plano = (id: string, extra: Record<string, unknown>) => ({ id, empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: `PMOC ${id}`, dataInicio: dia("2027-01-01"), dataExpiracao: dia("2027-12-31"), status: "PUBLICADO", ...extra });
    await prisma.pmoc.createMany({ data: [
      plano("p1", { rtNome: "Eng. Rita Campos (fictícia)", rtCrea: "CREA-GO 12345", artNumero: "ART-2027-001", artArquivo: dataUrl("application/pdf", PDF), artArquivoNome: "art.pdf", artArquivoTipo: "application/pdf", artArquivoTamanho: PDF.length }),
      plano("pRascunho", { unidadeId: "u2", status: "RASCUNHO" }),
      plano("pInativo", { unidadeId: "u2", ativo: false }),
      plano("pDelta", { clienteId: "c2", unidadeId: "u3" }),
      plano("pVencido", { unidadeId: "u2", dataInicio: dia("2026-01-01"), dataExpiracao: dia("2026-12-31") }),
      // dado inconsistente: plano de OUTRO cliente apontando para um local deste — não aparece para nenhum dos dois
      plano("pTroca", { clienteId: "c2", unidadeId: "u1" }),
    ] });
    await prisma.pmocEquipamento.createMany({ data: [
      { pmocId: "p1", equipamentoId: "q1" }, { pmocId: "p1", equipamentoId: "qInativo" }, { pmocId: "p1", equipamentoId: "qMudou" }, { pmocId: "pVencido", equipamentoId: "qAnexo" },
    ] });
    await prisma.pmocCronograma.create({ data: { id: "cr1", pmocId: "p1", tipoOsId: "to1", dataInicio: dia("2027-01-10"), diaExecucao: 10 } });
    const os = (id: string, numero: string, status: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva", status, ...extra });
    await prisma.ordemServico.createMany({ data: [
      os("osJan", "OS-101", "CONCLUIDA", { dataConclusao: new Date("2027-01-11T14:00:00Z") }), // 12/02 às 22h30 em Brasília: em UTC já é dia 13
      os("osFev", "OS-102", "CONCLUIDA", { dataConclusao: new Date("2027-02-13T01:30:00Z") }),
      os("osMar", "OS-103", "CANCELADA"), os("osAbr", "OS-104", "AGENDADA"),
    ] });
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: "osFev", numero: "REL-1", tipo: "PMOC", mesReferencia: 2, anoReferencia: 2027, tokenPublico: "tok-relatorio-fev", escopo: "GERAL" } }).catch(() => null);
    const ex = (periodo: string, data: string, ordemServicoId: string | null, equipamentoId = "q1") => ({ pmocId: "p1", cronogramaId: "cr1", equipamentoId, periodo, dataPrevista: dia(data), ordemServicoId });
    await prisma.pmocExecucao.createMany({ data: [
      ex("2027-01", "2027-01-10", "osJan"), ex("2027-02", "2027-02-10", "osFev"), ex("2027-03", "2027-03-10", "osMar"),
      ex("2027-04", "2027-04-10", "osAbr"), ex("2027-05", "2027-05-10", null), ex("2027-06", "2027-06-10", null),
    ] });
  }, 180_000);

  afterAll(async () => {
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  // o relógio do cenário (10/03/2027): a coleta não pode ser no futuro, e as situações dependem do dia
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA); });
  afterEach(() => { vi.useRealTimers(); });

  describe("C3 — o laudo da qualidade do ar", () => {
    it("registra com o arquivo no armazenamento; o erro vem por campo; o tipo é decidido pelo conteúdo", async () => {
      const mem = armazenamentoEmMemoria(); definirArmazenamento(mem);
      comoAdmin();
      const vazio = await laudo({ unidadeId: "u1" }, null);
      expect(vazio.status).toBe(400);
      expect(Object.keys(vazio.json.campos).sort()).toEqual(["arquivo", "dataColeta", "laboratorio", "resultado", "validade"]);
      const invertida = await laudo({ ...VALIDO, validade: "2027-01-01" });
      expect(invertida.json.campos).toEqual({ validade: "A validade deve ser depois da data da coleta." });
      const html = await laudo(VALIDO, { bytes: HTML, nome: "laudo.pdf", tipo: "application/pdf" });
      expect([html.status, html.json.campos.arquivo]).toEqual([400, "O laudo deve ser PDF, JPG ou PNG."]);
      const ok = await laudo(VALIDO);
      expect(ok.status).toBe(201);
      const l = await prisma.laudoQualidadeAr.findUnique({ where: { id: ok.json.id } });
      expect([l.conteudo, l.arquivoPendente, l.arquivoTipo, l.empresaId, !!l.chaveArquivo]).toEqual(["", false, "application/pdf", "e1", true]);
      expect(l.chaveArquivo.startsWith("e1/pmoc-laudo/")).toBe(true);
      // baixar devolve os mesmos bytes
      const arq = await rota("pmocs/laudos/[laudoId]/arquivo", "GET", { laudoId: ok.json.id });
      expect(arq.status).toBe(200);
      expect(Buffer.from(await arq.res.arrayBuffer()).toString()).toBe(Buffer.from(PDF).toString());
    });

    it("sem armazenamento, o arquivo fica no banco (pendente) e continua baixando", async () => {
      definirArmazenamento(null);
      comoAdmin();
      const ok = await laudo({ ...VALIDO, unidadeId: "u2", dataColeta: "2026-08-10", validade: "2027-02-10" }, { bytes: PNG, nome: "laudo.png", tipo: "image/png" });
      expect(ok.status).toBe(201);
      const l = await prisma.laudoQualidadeAr.findUnique({ where: { id: ok.json.id } });
      expect([l.arquivoPendente, l.chaveArquivo, l.conteudo.startsWith("data:image/png;base64,")]).toEqual([true, null, true]);
      expect((await rota("pmocs/laudos/[laudoId]/arquivo", "GET", { laudoId: ok.json.id })).status).toBe(200);
    });

    it("lista com a situação e o atual; outra empresa não vê nem baixa nem exclui (404); só ver não registra nem exclui (403)", async () => {
      comoAdmin();
      const r = await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1");
      expect(r.json.laudos.map((l: any) => [l.dataColeta, l.situacao, l.atual])).toEqual([["2027-01-10", "VIGENTE", true]]);
      const id = r.json.laudos[0].id;
      comoAdmin("e2");
      expect((await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1")).status).toBe(404);
      expect((await rota("pmocs/laudos/[laudoId]/arquivo", "GET", { laudoId: id })).status).toBe(404);
      expect((await rota("pmocs/laudos/[laudoId]", "DELETE", { laudoId: id })).status).toBe(404);
      expect((await laudo({ ...VALIDO, unidadeId: "u1" })).status).toBe(404);
      comoSoVer();
      expect((await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1")).status).toBe(200);
      expect((await laudo(VALIDO)).status).toBe(403);
      expect((await rota("pmocs/laudos/[laudoId]", "DELETE", { laudoId: id })).status).toBe(403);
    });

    it("o aviso: só o laudo ATUAL de local com plano em vigor; a antecedência é a da empresa; laudo novo tira o aviso", async () => {
      const { contarAvisosLaudo } = await import("@/lib/pmoc-laudos-server");
      // u1 (plano p1 em vigor): o laudo vence em 2027-07-10 → em 10/03 faltam 122 dias: vigente com 30, vencendo com 150
      expect(await contarAvisosLaudo("e1", AGORA)).toMatchObject({ laudosVencendo: 0, laudosVencidos: 0 });
      comoAdmin();
      const put = await rota("pmocs/configuracao", "PUT", {}, { diasAviso: 30, diasAvisoLaudo: 150, textoPadrao: null });
      expect([put.status, put.json.diasAvisoLaudo]).toEqual([200, 150]);
      expect((await rota("pmocs/configuracao", "GET")).json.diasAvisoLaudo).toBe(150);
      const c = await contarAvisosLaudo("e1", AGORA);
      expect(c).toMatchObject({ laudosVencendo: 1, laudosVencidos: 0, laudoVencendo: { clienteId: "c1", unidadeId: "u1", unidadeNome: "Sede", pmocId: "p1", dias: 122 } });
      // u2: o laudo VENCEU (2027-02-10), mas o local só tem plano em rascunho, inativo ou já expirado → não avisa
      // a mesma regra conta o vencido quando o local tem plano em vigor: põe um plano em u2
      await prisma.pmoc.create({ data: { id: "pAnexo", empresaId: "e1", clienteId: "c1", unidadeId: "u2", nome: "PMOC Anexo", dataInicio: dia("2027-01-01"), dataExpiracao: dia("2027-12-31"), status: "PUBLICADO" } });
      expect(await contarAvisosLaudo("e1", AGORA)).toMatchObject({ laudosVencendo: 1, laudosVencidos: 1, laudoVencido: { unidadeId: "u2", pmocId: "pAnexo", dias: -28 } });
      // um laudo novo do Anexo tira o aviso do antigo
      definirArmazenamento(armazenamentoEmMemoria());
      expect((await laudo({ ...VALIDO, unidadeId: "u2", dataColeta: "2027-03-01", validade: "2027-09-01" })).status).toBe(201);
      expect(await contarAvisosLaudo("e1", AGORA)).toMatchObject({ laudosVencidos: 0 });
      // a outra empresa não conta nada daqui
      expect(await contarAvisosLaudo("e2", AGORA)).toMatchObject({ laudosVencendo: 0, laudosVencidos: 0 });
      await rota("pmocs/configuracao", "PUT", {}, { diasAviso: 30, diasAvisoLaudo: 30, textoPadrao: null });
    });

    it("excluir só desativa: some da lista e do aviso, e não baixa mais", async () => {
      comoAdmin();
      const id = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1")).json.laudos[0].id;
      expect((await rota("pmocs/laudos/[laudoId]", "DELETE", { laudoId: id })).status).toBe(200);
      expect((await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1")).json.laudos).toEqual([]);
      expect((await prisma.laudoQualidadeAr.findUnique({ where: { id } })).ativo).toBe(false);
      // decisão 6: excluir também deixa a trilha (quem excluiu)
      expect((await prisma.laudoQualidadeArHistorico.findMany({ where: { laudoId: id }, orderBy: { criadoEm: "asc" } })).map((h: any) => [h.acao, h.usuarioNome])).toEqual([["REGISTROU", "Ana"], ["EXCLUIU", "Ana"]]);
      expect((await rota("pmocs/laudos/[laudoId]/arquivo", "GET", { laudoId: id })).status).toBe(404);
      // de volta, para o portal
      definirArmazenamento(armazenamentoEmMemoria());
      expect((await laudo(VALIDO)).status).toBe(201);
    });
  });

  describe("C1 — o portal do cliente", () => {
    it("só os planos PUBLICADOS e ativos do cliente (o vencido aparece encerrado); RT, ART, OS feitas e próximas e o laudo do local", async () => {
      const { planosDoPortal } = await import("@/lib/pmoc-portal-server");
      const planos = await planosDoPortal("e1", "c1", { verOS: true, locais: null }, AGORA);
      expect(planos.map((p) => [p.id, p.situacao]).sort()).toEqual([["pAnexo", "VIGENTE"], ["p1", "VIGENTE"], ["pVencido", "ENCERRADO"]].sort());
      const p1 = planos.find((p) => p.id === "p1")!;
      expect([p1.rtNome, p1.rtCrea, p1.artNumero, p1.temArt, p1.unidadeNome]).toEqual(["Eng. Rita Campos (fictícia)", "CREA-GO 12345", "ART-2027-001", true, "Sede"]);
      // feitas: as concluídas (a cancelada não); a mais recente primeiro, com o relatório quando existe
      expect(p1.feitas!.map((o) => [o.numero, o.data])).toEqual([["OS-102", "2027-02-12"], ["OS-101", "2027-01-11"]]);
      // próximas: de hoje em diante, sem a cancelada; a OS agendada com o número, o resto "a agendar"
      expect(p1.proximas!.map((o) => [o.data, o.numero])).toEqual([["2027-04-10", "OS-104"], ["2027-05-10", null], ["2027-06-10", null]]);
      expect(p1.laudos.map((l) => [l.dataColeta, l.atual])).toEqual([["2027-01-10", true]]);
      // sem "Ver OS": as OS do plano não vêm
      const semOs = await planosDoPortal("e1", "c1", { verOS: false, locais: null }, AGORA);
      expect(semOs.find((p) => p.id === "p1")).toMatchObject({ feitas: null, proximas: null });
      // outro cliente vê só o dele; nada de valor em lugar nenhum
      expect((await planosDoPortal("e1", "c2", { verOS: true, locais: null }, AGORA)).map((p) => p.id)).toEqual(["pDelta"]);
      expect(planos.map((p) => p.id)).not.toContain("pTroca");
      expect(JSON.stringify(planos)).not.toMatch(/valor|preco|R\$/i);
    });

    it("documento, ART e laudo: o do cliente sim; o de outro cliente, rascunho ou inativo, 404; sem 'Ver documentos', 403", async () => {
      comoContato("c1");
      const doc = await rota("portal/pmocs/[id]/documento", "GET", { id: "p1" });
      expect([doc.status, doc.res.headers.get("content-type")]).toEqual([200, "application/pdf"]);
      expect(Buffer.from(await doc.res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
      for (const id of ["pRascunho", "pInativo", "pDelta"]) expect((await rota("portal/pmocs/[id]/documento", "GET", { id })).status, id).toBe(404);
      const art = await rota("portal/pmocs/[id]/art", "GET", { id: "p1" });
      expect(art.status).toBe(200);
      expect((await rota("portal/pmocs/[id]/art", "GET", { id: "pDelta" })).status).toBe(404);
      const laudoC1 = (await prisma.laudoQualidadeAr.findFirst({ where: { unidadeId: "u1", ativo: true } })).id;
      expect((await rota("portal/laudos/[id]/arquivo", "GET", { id: laudoC1 })).status).toBe(200);
      comoContato("c2");
      expect((await rota("portal/laudos/[id]/arquivo", "GET", { id: laudoC1 })).status).toBe(404);
      expect((await rota("portal/pmocs/[id]/documento", "GET", { id: "p1" })).status).toBe(404);
      comoContato("c1", { verOS: true, verDocumentos: false });
      expect((await rota("portal/pmocs/[id]/documento", "GET", { id: "p1" })).status).toBe(403);
      expect((await rota("portal/laudos/[id]/arquivo", "GET", { id: laudoC1 })).status).toBe(403);
      sessao.portal = null;
      expect((await rota("portal/pmocs/[id]/documento", "GET", { id: "p1" })).status).toBe(401);
    });
  });

  describe("o plano que cobre mais de um local (PMOC, o ano inteiro)", () => {
    it("os laudos e o nome de cada local, e a visita remarcada ou perdida na data da agenda", async () => {
      const { laudosSemPlanoDoPortal, planosDoPortal } = await import("@/lib/pmoc-portal-server");
      const os = (id: string, numero: string, unidadeId: string, status = "AGENDADA") => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId, criadoPorId: "uA", descricao: "Preventiva", status });
      const eq = (id: string, unidadeId: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: `Split ${id}` });
      await prisma.unidade.createMany({ data: [{ id: "uM1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "uM2", empresaId: "e1", clienteId: "c1", nome: "Ginásio" }] });
      await prisma.equipamento.createMany({ data: [eq("qM1", "uM1"), eq("qM2", "uM2")] });
      await prisma.pmoc.create({ data: { id: "pMulti", empresaId: "e1", clienteId: "c1", unidadeId: "uM1", nome: "PMOC de dois locais", dataInicio: dia("2027-01-01"), dataExpiracao: dia("2027-12-31"), status: "PUBLICADO" } });
      await prisma.pmocEquipamento.createMany({ data: [{ pmocId: "pMulti", equipamentoId: "qM1" }, { pmocId: "pMulti", equipamentoId: "qM2" }] });
      await prisma.pmocCronograma.create({ data: { id: "crM", pmocId: "pMulti", tipoOsId: "to1", dataInicio: dia("2027-01-10"), diaExecucao: 10 } });
      await prisma.ordemServico.createMany({ data: [os("osM1", "OS-901", "uM1"), os("osM2", "OS-902", "uM2"), os("osM3", "OS-903", "uM2")] });
      await prisma.atividadeOs.createMany({ data: [
        // o previsto (05/03) já passou, mas a visita foi remarcada para 20/03
        { ordemServicoId: "osM1", empresaId: "e1", titulo: "Preventiva", status: "AGENDADA", dataAgendada: new Date("2027-03-20T12:00:00Z") },
        // o dia passou sem atendimento
        { ordemServicoId: "osM2", empresaId: "e1", titulo: "Preventiva", status: "AGENDADA", dataAgendada: new Date("2027-03-05T12:00:00Z") },
        // prevista para 10/04 e adiantada para 02/04
        { ordemServicoId: "osM3", empresaId: "e1", titulo: "Preventiva", status: "AGENDADA", dataAgendada: new Date("2027-04-02T12:00:00Z") },
      ] });
      const ex = (periodo: string, data: string, ordemServicoId: string, equipamentoId: string) => ({ pmocId: "pMulti", cronogramaId: "crM", equipamentoId, periodo, dataPrevista: dia(data), ordemServicoId });
      await prisma.pmocExecucao.createMany({ data: [ex("2027-03", "2027-03-05", "osM1", "qM1"), ex("2027-03", "2027-03-05", "osM2", "qM2"), ex("2027-04", "2027-04-10", "osM3", "qM2")] });
      await prisma.laudoQualidadeAr.create({ data: { empresaId: "e1", unidadeId: "uM2", dataColeta: dia("2027-02-01"), validade: dia("2027-08-01"), laboratorio: "Lab (fictício)", resultado: "CONFORME", arquivoNome: "laudo.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 1, conteudo: "" } });

      const p = (await planosDoPortal("e1", "c1", { verOS: true, locais: null }, AGORA)).find((x) => x.id === "pMulti")!;
      expect(p.locais.map((l) => [l.unidadeNome, l.laudos.length])).toEqual([["Matriz", 0], ["Ginásio", 1]]);
      expect(p.proximas!.map((o) => [o.numero, o.data, o.local, !!o.aReagendar])).toEqual([
        ["OS-902", "2027-03-05", "Ginásio", true], ["OS-901", "2027-03-20", "Matriz", false], ["OS-903", "2027-04-02", "Ginásio", false],
      ]);
      // o Usuário de local vê só o local dele
      expect((await planosDoPortal("e1", "c1", { verOS: true, locais: ["uM1"] }, AGORA))[0].locais.map((l) => l.unidadeId)).toEqual(["uM1"]);
      // o plano de um local só não repete o nome do local em cada visita
      expect((await planosDoPortal("e1", "c1", { verOS: true, locais: null }, AGORA)).find((x) => x.id === "p1")!.proximas![0]).not.toHaveProperty("local");
      // o laudo do segundo local está no plano, não em "local sem plano"
      expect((await laudosSemPlanoDoPortal("e1", "c1", p.locais.map((l) => l.unidadeId), null, AGORA)).map((l) => l.unidadeId)).not.toContain("uM2");
      await prisma.pmoc.update({ where: { id: "pMulti" }, data: { ativo: false } });
      await prisma.laudoQualidadeAr.deleteMany({ where: { unidadeId: "uM2" } });
    });
  });

  describe("fiscalização — o registro do mês no portal", () => {
    it("planosDoPortal traz os meses do relatório; a rota abre o PDF do mês do plano do cliente e recusa o resto", async () => {
      const { planosDoPortal } = await import("@/lib/pmoc-portal-server");
      const p1 = (await planosDoPortal("e1", "c1", { verOS: false, locais: null }, AGORA)).find((p) => p.id === "p1")!;
      expect(p1.meses).toEqual(["2027-03", "2027-02", "2027-01"]);
      expect(p1.rtContato).toBeNull();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(AGORA); // a rota usa o relógio: o mês de março de 2027 é o atual
      try {
        comoContato("c1");
        const r = await rota("portal/pmocs/[id]/relatorio-mensal", "GET", { id: "p1" }, undefined, "?mes=2027-02");
        expect([r.status, r.res.headers.get("content-type")]).toEqual([200, "application/pdf"]);
        expect(Buffer.from(await r.res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
        for (const mes of ["2027-04", "2026-12", "x", ""]) expect((await rota("portal/pmocs/[id]/relatorio-mensal", "GET", { id: "p1" }, undefined, `?mes=${mes}`)).status, mes).toBe(400);
        for (const id of ["pRascunho", "pInativo", "pDelta"]) expect((await rota("portal/pmocs/[id]/relatorio-mensal", "GET", { id }, undefined, "?mes=2027-02")).status, id).toBe(404);
        comoContato("c2");
        expect((await rota("portal/pmocs/[id]/relatorio-mensal", "GET", { id: "p1" }, undefined, "?mes=2027-02")).status).toBe(404);
        comoContato("c1", { verOS: true, verDocumentos: false });
        expect((await rota("portal/pmocs/[id]/relatorio-mensal", "GET", { id: "p1" }, undefined, "?mes=2027-02")).status).toBe(403);
        sessao.portal = null;
        expect((await rota("portal/pmocs/[id]/relatorio-mensal", "GET", { id: "p1" }, undefined, "?mes=2027-02")).status).toBe(401);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("C2 — o QR do equipamento", () => {
    it("coberto pelo plano em vigor: até quando, o RT e o registro, a última e a próxima DO PLANO para o equipamento", async () => {
      const { pmocDoEquipamento } = await import("@/lib/pmoc-qr-server");
      const e = (id: string, ativo = true, clienteId = "c1") => ({ id, ativo, unidade: { clienteId } });
      expect(await pmocDoEquipamento("e1", e("q1"), AGORA)).toEqual({
        pmocId: "p1", vigenteAte: "2027-12-31", rtNome: "Eng. Rita Campos (fictícia)", rtRegistro: "CREA-GO 12345", ultima: "2027-02-12", proxima: "2027-04-10",
      });
      // fora do plano, inativo, levado para outro cliente, só em plano expirado: nada
      expect(await pmocDoEquipamento("e1", e("q2"), AGORA)).toBeNull();
      expect(await pmocDoEquipamento("e1", e("qInativo", false), AGORA)).toBeNull();
      expect(await pmocDoEquipamento("e1", e("qMudou", true, "c2"), AGORA)).toBeNull();
      expect(await pmocDoEquipamento("e1", e("qAnexo"), AGORA)).toBeNull();
      // antes de o plano começar, também nada; e a outra empresa nunca vê o plano daqui
      expect(await pmocDoEquipamento("e1", e("q1"), new Date("2026-12-20T15:00:00Z"))).toBeNull();
      expect(await pmocDoEquipamento("e2", e("q1"), AGORA)).toBeNull();
    });
  });

  describe("decisões do PR C", () => {
    it("6: alterar os dados deixa a trilha (quem e o que mudou); nada mudou, nada grava; só com PMOC › Editar; outra empresa, 404", async () => {
      comoAdmin();
      definirArmazenamento(armazenamentoEmMemoria());
      const id = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1")).json.laudos[0].id;
      const atual = await prisma.laudoQualidadeAr.findUnique({ where: { id } });
      const dados = { dataColeta: "2027-01-10", laboratorio: atual.laboratorio, validade: "2027-07-10", resultado: "CONFORME", observacao: null };
      expect((await rota("pmocs/laudos/[laudoId]", "PATCH", { laudoId: id }, dados)).json).toEqual({ mudou: false, detalhes: [] });
      const r = await rota("pmocs/laudos/[laudoId]", "PATCH", { laudoId: id }, { ...dados, validade: "2027-07-20", resultado: "NAO_CONFORME", observacao: "Recoleta pedida." });
      expect(r.json).toEqual({ mudou: true, detalhes: ["Validade: 10/07/2027 → 20/07/2027", "Resultado: Conforme → Não conforme", "Observação incluída"] });
      expect(await prisma.laudoQualidadeAr.findUnique({ where: { id }, select: { resultado: true, observacao: true } })).toEqual({ resultado: "NAO_CONFORME", observacao: "Recoleta pedida." });
      // a validação de sempre (por campo)
      expect((await rota("pmocs/laudos/[laudoId]", "PATCH", { laudoId: id }, { ...dados, validade: "2027-01-01" })).json.campos).toEqual({ validade: "A validade deve ser depois da data da coleta." });
      comoSoVer();
      expect((await rota("pmocs/laudos/[laudoId]", "PATCH", { laudoId: id }, dados)).status).toBe(403);
      comoAdmin("e2");
      expect((await rota("pmocs/laudos/[laudoId]", "PATCH", { laudoId: id }, dados)).status).toBe(404);
      const trilha = await prisma.laudoQualidadeArHistorico.findMany({ where: { laudoId: id }, orderBy: { criadoEm: "asc" } });
      expect(trilha.map((h: any) => [h.acao, h.usuarioNome, h.usuarioId])).toEqual([["REGISTROU", "Ana", "uA"], ["EDITOU", "Ana", "uA"]]);
      expect(trilha[1].detalhes).toBe("Validade: 10/07/2027 → 20/07/2027; Resultado: Conforme → Não conforme; Observação incluída");
    });

    it("6: trocar o arquivo deixa a trilha (o antigo → o novo) e serve o novo; sem arquivo, recusa (continua obrigatório); a lista traz a trilha", async () => {
      comoAdmin();
      const id = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1")).json.laudos[0].id;
      const fd = (arquivo?: { bytes: Uint8Array; nome: string; tipo: string }) => { const f = new FormData(); if (arquivo) f.append("arquivo", new File([new Uint8Array(arquivo.bytes)], arquivo.nome, { type: arquivo.tipo })); return f; };
      const vazio = await rota("pmocs/laudos/[laudoId]/arquivo", "PUT", { laudoId: id }, fd());
      expect([vazio.status, vazio.json.campos.arquivo]).toEqual([400, "Anexe o arquivo do laudo (PDF, JPG ou PNG)."]);
      const zero = await rota("pmocs/laudos/[laudoId]/arquivo", "PUT", { laudoId: id }, fd({ bytes: new Uint8Array(), nome: "vazio.pdf", tipo: "application/pdf" }));
      expect([zero.status, zero.json.campos?.arquivo]).toEqual([400, "Anexe o arquivo do laudo (PDF, JPG ou PNG)."]);
      const html = await rota("pmocs/laudos/[laudoId]/arquivo", "PUT", { laudoId: id }, fd({ bytes: HTML, nome: "x.pdf", tipo: "application/pdf" }));
      expect(html.status).toBe(400);
      expect((await rota("pmocs/laudos/[laudoId]/arquivo", "PUT", { laudoId: id }, fd({ bytes: PNG, nome: "laudo-novo.png", tipo: "image/png" }))).status).toBe(200);
      const baixado = await rota("pmocs/laudos/[laudoId]/arquivo", "GET", { laudoId: id });
      expect(Buffer.from(await baixado.res.arrayBuffer()).equals(Buffer.from(PNG))).toBe(true);
      comoSoVer();
      expect((await rota("pmocs/laudos/[laudoId]/arquivo", "PUT", { laudoId: id }, fd({ bytes: PDF, nome: "a.pdf", tipo: "application/pdf" }))).status).toBe(403);
      comoAdmin();
      const lista = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1")).json.laudos[0];
      expect(lista.historico.map((h: any) => [h.acao, h.detalhes])).toEqual([
        ["TROCOU_ARQUIVO", "laudo.pdf → laudo-novo.png"], ["EDITOU", "Validade: 10/07/2027 → 20/07/2027; Resultado: Conforme → Não conforme; Observação incluída"], ["REGISTROU", "laudo.pdf"],
      ]);
      // o portal nunca recebe a trilha
      const { planosDoPortal } = await import("@/lib/pmoc-portal-server");
      expect((await planosDoPortal("e1", "c1", { verOS: true, locais: null }, AGORA)).find((p) => p.id === "p1")!.laudos[0]).not.toHaveProperty("historico");
    });

    it("5: o plano encerrado fica no portal por 5 anos (D-27; com o selo) e depois some — da lista, do documento e da ART", async () => {
      const { planosDoPortal, limiteEncerradoNoPortal } = await import("@/lib/pmoc-portal-server");
      expect(limiteEncerradoNoPortal(AGORA)).toBe("2022-03-10");
      // pVencido expirou em 31/12/2026: em 10/03/2027 ainda aparece; em 01/01/2032 (5 anos e 1 dia depois), não
      expect((await planosDoPortal("e1", "c1", { verOS: false, locais: null }, AGORA)).map((p) => p.id)).toContain("pVencido");
      expect((await planosDoPortal("e1", "c1", { verOS: false, locais: null }, new Date("2031-12-31T15:00:00Z"))).map((p) => p.id)).toContain("pVencido");
      expect((await planosDoPortal("e1", "c1", { verOS: false, locais: null }, new Date("2032-01-01T15:00:00Z"))).map((p) => p.id)).not.toContain("pVencido");
      comoContato("c1");
      vi.setSystemTime(new Date("2032-01-01T15:00:00Z"));
      expect((await rota("portal/pmocs/[id]/documento", "GET", { id: "pVencido" })).status).toBe(404);
      vi.setSystemTime(AGORA);
      expect((await rota("portal/pmocs/[id]/documento", "GET", { id: "pVencido" })).status).toBe(200);
    });

    it("4: o laudo aparece no portal no local SEM plano (o do local com plano fica no cartão do plano); só do cliente", async () => {
      const { laudosSemPlanoDoPortal } = await import("@/lib/pmoc-portal-server");
      comoAdmin();
      definirArmazenamento(armazenamentoEmMemoria());
      expect((await laudo({ ...VALIDO, unidadeId: "u4", dataColeta: "2027-02-01", validade: "2027-08-01" })).status).toBe(201);
      const locais = await laudosSemPlanoDoPortal("e1", "c1", ["u1", "u2"], null, AGORA);
      expect(locais.map((l) => [l.unidadeId, l.unidadeNome, l.laudos.length])).toEqual([["u4", "Depósito", 1]]);
      expect(await laudosSemPlanoDoPortal("e1", "c1", ["u1", "u2", "u4"], null, AGORA)).toEqual([]);
      expect(await laudosSemPlanoDoPortal("e1", "c2", [], null, AGORA)).toEqual([]);
      // e o arquivo dele baixa pelo portal
      comoContato("c1");
      expect((await rota("portal/laudos/[id]/arquivo", "GET", { id: locais[0].laudos[0].id })).status).toBe(200);
    });

    it("2: local com plano VIGENTE e nenhum laudo entra nas Pendências (fora do número do sino); com laudo, sai", async () => {
      const { contarLocaisSemLaudo } = await import("@/lib/pmoc-laudos-server");
      // a Delta (pDelta em vigor, sem laudo) entra; a Sede e o Anexo têm laudo; o Depósito não tem plano
      expect(await contarLocaisSemLaudo("e1", AGORA)).toEqual({ locaisSemLaudo: 1, localSemLaudo: expect.objectContaining({ clienteId: "c2", unidadeId: "u3", unidadeNome: "Matriz Delta", pmocId: "pDelta" }) });
      // antes de o plano começar, não conta
      expect((await contarLocaisSemLaudo("e1", new Date("2026-12-20T15:00:00Z"))).locaisSemLaudo).toBe(0);
      // na contagem do sino: em foraDoNumero (o número do sino não muda)
      const { contarSino } = await import("@/lib/alertas/sino-server");
      const { escopoDoSino } = await import("@/lib/alertas/sino");
      const c = await contarSino({ empresaId: "e1", usuarioId: "uA", escopo: escopoDoSino({ permissoes: TOTAIS, role: "ADMIN", restrito: false }), filtroTecnico: {}, agora: AGORA } as any);
      expect(c.foraDoNumero).toMatchObject({ locaisSemLaudo: 1 });
      expect(c).not.toHaveProperty("locaisSemLaudo");
      comoAdmin();
      definirArmazenamento(armazenamentoEmMemoria());
      expect((await laudo({ ...VALIDO, unidadeId: "u3" })).status).toBe(201);
      expect((await contarLocaisSemLaudo("e1", AGORA)).locaisSemLaudo).toBe(0);
    });
  });

  describe("depois do PR C: A (abrir o arquivo antigo pela trilha) e B (trilha com Carregar mais)", () => {
    const semPmoc = () => { sessao.atual = { user: { id: "uN", name: "Nilo", email: "n@x.test", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({}), tecnicoId: null } }; };
    const fd = (bytes: Uint8Array, nome: string, tipo: string) => { const f = new FormData(); f.append("arquivo", new File([new Uint8Array(bytes)], nome, { type: tipo })); return f; };
    const bytesDe = async (r: { res: Response }) => Buffer.from(await r.res.arrayBuffer());

    it("A: a troca guarda o arquivo que SAIU e a trilha o abre (PMOC › Visualizar); o atual segue o novo; o antigo conta como referenciado", async () => {
      comoAdmin();
      const mem = armazenamentoEmMemoria(); definirArmazenamento(mem);
      const id = (await laudo({ ...VALIDO, unidadeId: "u2", dataColeta: "2027-03-01", validade: "2027-09-01" }, { bytes: PDF, nome: "primeiro.pdf", tipo: "application/pdf" })).json.id;
      const chaveAntiga = (await prisma.laudoQualidadeAr.findUnique({ where: { id } })).chaveArquivo;
      expect((await rota("pmocs/laudos/[laudoId]/arquivo", "PUT", { laudoId: id }, fd(PNG, "segundo.png", "image/png"))).status).toBe(200);
      const troca = await prisma.laudoQualidadeArHistorico.findFirst({ where: { laudoId: id, acao: "TROCOU_ARQUIVO" } });
      expect([troca.arquivoNome, troca.arquivoTipo, troca.arquivoTamanho, troca.chaveArquivo, troca.conteudo]).toEqual(["primeiro.pdf", "application/pdf", PDF.length, chaveAntiga, null]);
      // a tela: a troca tem arquivo; o registro não
      const lista = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u2")).json.laudos.find((l: any) => l.id === id);
      expect(lista.historico.map((h: any) => [h.acao, h.temArquivo])).toEqual([["TROCOU_ARQUIVO", true], ["REGISTROU", false]]);
      expect(lista.historico[0].id).toBe(troca.id);
      // abre o ANTIGO (o PDF) pela trilha; o laudo abre o NOVO (o PNG)
      const antigo = await rota("pmocs/laudos/[laudoId]/historico/[itemId]/arquivo", "GET", { laudoId: id, itemId: troca.id });
      expect(antigo.status).toBe(200);
      expect((await bytesDe(antigo)).equals(Buffer.from(PDF))).toBe(true);
      expect((await bytesDe(await rota("pmocs/laudos/[laudoId]/arquivo", "GET", { laudoId: id }))).equals(Buffer.from(PNG))).toBe(true);
      // só ver o laudo basta
      comoSoVer();
      expect((await rota("pmocs/laudos/[laudoId]/historico/[itemId]/arquivo", "GET", { laudoId: id, itemId: troca.id })).status).toBe(200);
      // o arquivo antigo é referenciado pela trilha: a limpeza de "nunca referenciado" não o apaga
      const { apagarNuncaReferenciado } = await import("@/lib/arquivos/servidor");
      expect(await apagarNuncaReferenciado(chaveAntiga)).toBe(false);
    });

    it("A: quem não vê o laudo não abre (403); outra empresa, a linha sem arquivo, outro laudo e o laudo excluído: 404; o antigo que estava no banco também abre", async () => {
      comoAdmin();
      const id = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u2")).json.laudos.find((l: any) => l.dataColeta === "2027-03-01").id;
      const troca = await prisma.laudoQualidadeArHistorico.findFirst({ where: { laudoId: id, acao: "TROCOU_ARQUIVO" } });
      const registro = await prisma.laudoQualidadeArHistorico.findFirst({ where: { laudoId: id, acao: "REGISTROU" } });
      const abrir = (laudoId: string, itemId: string) => rota("pmocs/laudos/[laudoId]/historico/[itemId]/arquivo", "GET", { laudoId, itemId });
      semPmoc();
      expect((await abrir(id, troca.id)).status).toBe(403);
      comoAdmin("e2");
      expect((await abrir(id, troca.id)).status).toBe(404);
      comoAdmin();
      expect((await abrir(id, registro.id)).status).toBe(404);
      const outro = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u1")).json.laudos[0].id;
      expect((await abrir(outro, troca.id)).status).toBe(404);
      // o arquivo que estava NO BANCO (armazenamento desligado ao registrar) também abre depois da troca
      definirArmazenamento(null);
      const pend = (await laudo({ ...VALIDO, unidadeId: "u2", dataColeta: "2027-02-01", validade: "2027-08-01" }, { bytes: PDF, nome: "no-banco.pdf", tipo: "application/pdf" })).json.id;
      definirArmazenamento(armazenamentoEmMemoria());
      expect((await rota("pmocs/laudos/[laudoId]/arquivo", "PUT", { laudoId: pend }, fd(PNG, "novo.png", "image/png"))).status).toBe(200);
      const trocaPend = await prisma.laudoQualidadeArHistorico.findFirst({ where: { laudoId: pend, acao: "TROCOU_ARQUIVO" } });
      expect([trocaPend.chaveArquivo, trocaPend.conteudo?.startsWith("data:application/pdf;base64,")]).toEqual([null, true]);
      expect((await bytesDe(await abrir(pend, trocaPend.id))).equals(Buffer.from(PDF))).toBe(true);
      // sem chave no armazenamento (estava no banco), só o filtro da empresa protege: outra empresa não abre
      comoAdmin("e2");
      expect((await abrir(pend, trocaPend.id)).status).toBe(404);
      comoAdmin();
      // excluído o laudo, a trilha não abre mais (a mesma regra de ver o laudo)
      expect((await rota("pmocs/laudos/[laudoId]", "DELETE", { laudoId: id })).status).toBe(200);
      expect((await abrir(id, troca.id)).status).toBe(404);
    });

    it("B: a tela recebe as 20 mais recentes e o total; 'Carregar mais' traz as próximas pelo cursor, sem repetir nem pular (mesmo com horários iguais)", async () => {
      comoAdmin();
      definirArmazenamento(armazenamentoEmMemoria());
      const id = (await laudo({ ...VALIDO, unidadeId: "u4", dataColeta: "2027-03-05", validade: "2027-09-05" })).json.id;
      // 24 linhas a mais (de dois em dois no mesmo instante), além do REGISTROU: 25 ao todo
      const base = new Date("2027-03-06T12:00:00Z").getTime();
      await prisma.laudoQualidadeArHistorico.createMany({ data: Array.from({ length: 24 }, (_, i) => ({
        id: `h${String(i).padStart(2, "0")}`, empresaId: "e1", laudoId: id, usuarioNome: "Ana", acao: "EDITOU", detalhes: `mudança ${i}`, criadoEm: new Date(base + Math.floor(i / 2) * 60_000),
      })) });
      const todas = (await prisma.laudoQualidadeArHistorico.findMany({ where: { laudoId: id }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true } })).map((h: any) => h.id);
      expect(todas).toHaveLength(25);
      const naTela = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u4")).json.laudos.find((l: any) => l.id === id);
      expect([naTela.historico.length, naTela.historicoTotal]).toEqual([20, 25]);
      expect(naTela.historico.map((h: any) => h.id)).toEqual(todas.slice(0, 20));
      const pagina = (depois?: string) => rota("pmocs/laudos/[laudoId]/historico", "GET", { laudoId: id }, undefined, depois ? `?depois=${depois}` : "");
      const p1 = (await pagina()).json;
      expect([p1.itens.length, p1.temMais]).toEqual([20, true]);
      const p2 = (await pagina(p1.itens[19].id)).json;
      expect([p2.itens.length, p2.temMais]).toEqual([5, false]);
      expect([...p1.itens, ...p2.itens].map((h: any) => h.id)).toEqual(todas);
      // exatamente 20 restantes: vêm todas e não há mais
      const exatas = (await pagina(todas[4])).json;
      expect([exatas.itens.length, exatas.temMais, exatas.itens[0].id]).toEqual([20, false, todas[5]]);
      // o cursor de outro laudo, outra empresa, sem PMOC
      const deOutro = await prisma.laudoQualidadeArHistorico.findFirst({ where: { laudoId: { not: id } } });
      expect((await pagina(deOutro.id)).status).toBe(404);
      comoAdmin("e2");
      expect((await pagina()).status).toBe(404);
      semPmoc();
      expect((await pagina()).status).toBe(403);
      comoSoVer();
      expect((await pagina(p1.itens[19].id)).json.itens).toHaveLength(5);
    });
  });
  describe("D-25 e D-28 — os valores do laudo e a aprovação do mês pelo RT", () => {
    it("D-25: o laudo grava os valores medidos (opcionais), recusa valor inválido e a trilha registra a mudança", async () => {
      comoAdmin();
      const ruim = await laudo({ ...VALIDO, unidadeId: "u4", parametro_co2: "muito" });
      expect(ruim.status).toBe(400);
      const r = await laudo({ ...VALIDO, unidadeId: "u4", parametro_co2: "1.250", parametro_umidade: "52,5", parametro_fungos: "" });
      expect(r.status).toBe(201);
      const lista = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u4")).json.laudos;
      const atual = lista.find((l: any) => l.id === r.json.id);
      expect(atual.parametros).toEqual({ co2: 1250, umidade: 52.5 });
      const { dataColeta, laboratorio, validade, resultado } = VALIDO;
      expect((await rota("pmocs/laudos/[laudoId]", "PATCH", { laudoId: atual.id }, { dataColeta, laboratorio, validade, resultado, parametros: { co2: "900" } })).status).toBe(200);
      const depois = (await rota("pmocs/laudos", "GET", {}, undefined, "?unidade=u4")).json.laudos.find((l: any) => l.id === atual.id);
      expect(depois.parametros).toEqual({ co2: 900 });
      expect(depois.historico.map((h: any) => h.detalhes ?? h.texto ?? JSON.stringify(h)).join(" ")).toContain("Valores medidos alterados");
      // sem nenhum valor, volta a null
      expect((await rota("pmocs/laudos/[laudoId]", "PATCH", { laudoId: atual.id }, { dataColeta, laboratorio, validade, resultado, parametros: {} })).status).toBe(200);
      expect((await prisma.laudoQualidadeAr.findUnique({ where: { id: atual.id } })).parametros).toBeNull();
    });

    it("D-28: só o RT do plano aprova o mês encerrado; desfazer volta; o PDF do mês mostra a aprovação; a trilha registra", async () => {
      await prisma.tecnico.create({ data: { id: "tRT", empresaId: "e1", nome: "Eng. Paula Rezende (fictícia)", cpf: "rt1", telefone: "1", email: "rt@x.test", crea: "CREA-GO 000123" } });
      await prisma.pmoc.create({ data: { id: "pRT", empresaId: "e1", clienteId: "c2", unidadeId: "u3", nome: "PMOC pRT", dataInicio: dia("2027-01-01"), dataExpiracao: dia("2027-12-31"), status: "PUBLICADO", responsavelTecnicoId: "tRT", rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000123" } });
      const comoRt = (tecnicoId: string | null = "tRT") => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: TOTAIS, tecnicoId } }; };
      try {
        // quem não é o RT vê, mas não aprova
        comoAdmin();
        const g = await rota("pmocs/[id]/aprovacao", "GET", { id: "pRT" });
        expect(g.status).toBe(200);
        expect(g.json).toEqual({ souRt: false, aprovaveis: ["2027-02", "2027-01"], aprovacoes: [] });
        expect((await rota("pmocs/[id]/aprovacao", "POST", { id: "pRT" }, { mes: "2027-02" })).status).toBe(403);
        comoRt("t1");
        expect((await rota("pmocs/[id]/aprovacao", "POST", { id: "pRT" }, { mes: "2027-02" })).status).toBe(403);
        // o RT: mês aberto ou fora da vigência não; o encerrado sim
        comoRt();
        expect((await rota("pmocs/[id]/aprovacao", "POST", { id: "pRT" }, { mes: "2027-03" })).status).toBe(400);
        expect((await rota("pmocs/[id]/aprovacao", "POST", { id: "pRT" }, { mes: "2026-12" })).status).toBe(400);
        const a = await rota("pmocs/[id]/aprovacao", "POST", { id: "pRT" }, { mes: "2027-02" });
        expect(a.status).toBe(200);
        expect(a.json.texto).toBe("Aprovado no sistema por Eng. Paula Rezende (fictícia) · CREA-GO 000123 em 10/03/2027 às 12:00.");
        // aprovar de novo não duplica
        expect((await rota("pmocs/[id]/aprovacao", "POST", { id: "pRT" }, { mes: "2027-02" })).status).toBe(200);
        expect(await prisma.pmocAprovacaoMes.count({ where: { pmocId: "pRT" } })).toBe(1);
        expect((await rota("pmocs/[id]/aprovacao", "GET", { id: "pRT" })).json.aprovacoes.map((x: any) => x.mes)).toEqual(["2027-02"]);
        // o PDF do mês traz a aprovação
        const { gerarRelatorioMensal } = await import("@/lib/pmoc-relatorio-mensal-server");
        const rel = await gerarRelatorioMensal({ id: "pRT", empresaId: "e1" }, "2027-02", AGORA, null);
        expect(rel.ok && rel.modelo.assinaturas.aprovacao).toBe(a.json.texto);
        // a outra empresa não vê o plano
        comoAdmin("e2");
        expect((await rota("pmocs/[id]/aprovacao", "GET", { id: "pRT" })).status).toBe(404);
        // desfazer: só o RT; depois o PDF sai sem a aprovação
        comoAdmin();
        expect((await rota("pmocs/[id]/aprovacao", "DELETE", { id: "pRT" }, { mes: "2027-02" })).status).toBe(403);
        comoRt();
        expect((await rota("pmocs/[id]/aprovacao", "DELETE", { id: "pRT" }, { mes: "2027-02" })).status).toBe(200);
        expect((await rota("pmocs/[id]/aprovacao", "DELETE", { id: "pRT" }, { mes: "2027-02" })).status).toBe(404);
        const rel2 = await gerarRelatorioMensal({ id: "pRT", empresaId: "e1" }, "2027-02", AGORA, null);
        expect(rel2.ok && rel2.modelo.assinaturas.aprovacao).toBeNull();
        const trilha = await prisma.pmocHistorico.findMany({ where: { pmocId: "pRT" }, orderBy: { criadoEm: "asc" }, select: { acao: true } });
        expect(trilha.map((t: any) => t.acao)).toEqual(["Aprovou o mês", "Aprovou o mês", "Desfez a aprovação do mês"]);
        // o plano em rascunho não aprova
        await prisma.pmoc.update({ where: { id: "pRT" }, data: { status: "RASCUNHO" } });
        expect((await rota("pmocs/[id]/aprovacao", "POST", { id: "pRT" }, { mes: "2027-02" })).status).toBe(400);
      } finally {
        await prisma.pmoc.update({ where: { id: "pRT" }, data: { ativo: false } });
      }
    });

    it("D-29: a OS do mês muda depois da aprovação: a tela e o PDF dizem quando e o quê; aprovar de novo limpa", async () => {
      await prisma.tecnico.create({ data: { id: "tRT2", empresaId: "e1", nome: "Eng. Lia (fictícia)", cpf: "rt2", telefone: "1", email: "rt2@x.test" } });
      await prisma.equipamento.create({ data: { id: "qAlt", empresaId: "e1", unidadeId: "u3", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "Alt" } });
      await prisma.pmoc.create({ data: { id: "pAlt", empresaId: "e1", clienteId: "c2", unidadeId: "u3", nome: "PMOC pAlt", dataInicio: dia("2027-01-01"), dataExpiracao: dia("2027-12-31"), status: "PUBLICADO", responsavelTecnicoId: "tRT2", rtNome: "Eng. Lia (fictícia)",
        equipamentos: { create: { equipamentoId: "qAlt" } }, cronograma: { create: { id: "crAlt", tipoOsId: "to1", dataInicio: dia("2027-01-10"), diaExecucao: 10 } } } });
      await prisma.ordemServico.create({ data: { id: "osAlt", empresaId: "e1", numero: "OS-900", clienteId: "c2", criadoPorId: "uA", descricao: "Preventiva", status: "CONCLUIDA",
        atividades: { create: { id: "atAlt", empresaId: "e1", titulo: "Visita", status: "CONCLUIDA", tecnicoId: "tRT2", dataAgendada: new Date("2027-02-10T15:00:00Z"), equipamentos: { create: { equipamentoId: "qAlt", feito: true, feitoEm: new Date("2027-02-10T16:00:00Z") } } } } } });
      await prisma.pmocExecucao.create({ data: { pmocId: "pAlt", cronogramaId: "crAlt", equipamentoId: "qAlt", periodo: "2027-02", dataPrevista: dia("2027-02-10"), ordemServicoId: "osAlt" } });
      sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: TOTAIS, tecnicoId: "tRT2" } };
      const mes = { mes: "2027-02" };
      const ver = async () => (await rota("pmocs/[id]/aprovacao", "GET", { id: "pAlt" })).json.aprovacoes[0].alterado;
      const { gerarRelatorioMensal } = await import("@/lib/pmoc-relatorio-mensal-server");
      const pdf = async () => { const r: any = await gerarRelatorioMensal({ id: "pAlt", empresaId: "e1" }, "2027-02", new Date(), null); expect(r.pdf.bytes.length).toBeGreaterThan(1000); return r.modelo.assinaturas.alteracao; };
      // o documento do plano: quem executou e quem aprovou (Portaria 3.523, Anexo I, item 5)
      const { gerarDocumento } = await import("@/lib/pmoc-documento-server");
      const documento = async () => (await textoDoPdf((await gerarDocumento({ id: "pAlt", empresaId: "e1" }, new Date()))!.bytes)).replace(/\s+/g, " ");
      try {
        await prisma.cliente.update({ where: { id: "c2" }, data: { email: "delta@x.test", endereco: "Rua Central", numero: "10", cidade: "Goiânia", estado: "GO" } });
        await prisma.unidade.update({ where: { id: "u3" }, data: { telefone: "(62) 3000-0003" } });
        const antes = await documento();
        for (const t of ["Registro das execuções", "OS-900", "Eng. Lia (fictícia)", "delta@x.test", "Rua Central, 10", "(62) 3000-0003", "Periodicidade: Manutenção Preventiva (mensal)."]) expect(antes, t).toContain(t);
        expect(antes).not.toContain("Alterado depois da aprovação");
        expect((await rota("pmocs/[id]/aprovacao", "POST", { id: "pAlt" }, mes)).status).toBe(200);
        expect(await ver()).toBeNull();
        expect(await pdf()).toBeNull();
        // dois dias depois o escritório muda a observação do equipamento, com registro no histórico da OS
        vi.setSystemTime(new Date("2027-03-12T15:00:00Z"));
        await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "atAlt" }, data: { observacao: "Filtro trocado" } });
        await prisma.osHistorico.create({ data: { ordemServicoId: "osAlt", usuarioId: "uA", acao: "Atividade editada", criadoEm: new Date() } });
        // um envio posterior não muda a data da alteração
        vi.setSystemTime(new Date("2027-03-14T15:00:00Z"));
        await prisma.osHistorico.create({ data: { ordemServicoId: "osAlt", usuarioId: "uA", acao: "Relatório enviado ao cliente", criadoEm: new Date() } });
        const esperado = { titulo: "Alterado depois da aprovação em 12/03.", mudancas: [expect.stringMatching(/^OS-900, .*Alt.*: observação do técnico alterada$/)] };
        expect(await ver()).toEqual(esperado);
        expect(await pdf()).toEqual(esperado);
        expect(await documento()).toContain("Alterado depois da aprovação de 10/03/2027");
        // aprovar de novo, em um pedido: a trilha diz o que mudou e o aviso some
        expect((await rota("pmocs/[id]/aprovacao", "POST", { id: "pAlt" }, mes)).status).toBe(200);
        expect(await ver()).toBeNull();
        expect(await pdf()).toBeNull();
        expect(await documento()).toMatch(/Eng\. Lia \(fictícia\), 14\/03\/2027/);
        const trilha = await prisma.pmocHistorico.findMany({ where: { pmocId: "pAlt" }, orderBy: { criadoEm: "asc" } });
        expect(trilha.map((t: any) => t.acao)).toEqual(["Aprovou o mês", "Aprovou de novo o mês"]);
        expect(trilha[1].detalhes).toContain("observação do técnico alterada");
        // aprovação de antes desta regra (sem o conteúdo): segue aprovada, sem comparar
        await prisma.$executeRaw`UPDATE pmoc_aprovacoes_mes SET conteudo = NULL WHERE pmoc_id = 'pAlt'`;
        await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "atAlt" }, data: { observacao: null } });
        expect(await ver()).toBeNull();
      } finally {
        await prisma.pmoc.update({ where: { id: "pAlt" }, data: { ativo: false } });
        vi.setSystemTime(AGORA);
      }
    });
  });
});
