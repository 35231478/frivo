/**
 * PMOC C4 — o relatório mensal com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`).
 * O plano é publicado em 12/11/2026 (OS mensais no dia 25) e o relógio anda até 15/03/2027. Dados fictícios.
 *  - o PDF do mês pela rota interna (quem vê o PMOC) e pelo link público (sem login, só com o plano publicado e ativo);
 *  - quem atendeu, quando e a observação do técnico saem da OS;
 *  - o "Enviar ao cliente" com o mês: o link do relatório, a mensagem, o e-mail (modelo próprio) e o histórico.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-c4-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_c4_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PUBLICADO_EM = new Date("2026-11-12T15:00:00.000Z");
const AGORA = new Date("2027-03-15T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const email = vi.hoisted(() => ({ ativa: false, enviar: null as any }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), emailConfigAtiva: vi.fn(async () => email.ativa), enviarEmail: (...a: unknown[]) => email.enviar(...a) }));
const como = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};

const ROTAS = {
  plano: "api/pmocs/[id]", cronograma: "api/pmocs/[id]/cronograma", relatorio: "api/pmocs/[id]/relatorio-mensal", enviar: "api/pmocs/[id]/enviar",
  publico: "(publico)/relatorio/pmoc/[token]/[mes]",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; token?: string; mes?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${ROTAS[rota]}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", itemId: "", token: op.token ?? "", mes: op.mes ?? "" }) });
  const tipo = res.headers.get("content-type") ?? "";
  return {
    status: res.status, tipo, headers: res.headers,
    json: tipo.includes("json") ? await res.json() : null,
    bytes: tipo.includes("pdf") ? new Uint8Array(await res.arrayBuffer()) : null,
    texto: tipo.includes("text/") ? await res.text() : null,
  };
}
const RT = { rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT" };

describe.skipIf(!URL_PG)("PMOC C4: relatório mensal (PostgreSQL real)", () => {
  let prisma: any;
  const historico = async (pmocId: string) => (await prisma.pmocHistorico.findMany({ where: { pmocId }, orderBy: { criadoEm: "asc" }, select: { acao: true, detalhes: true } }))
    .filter((h: any) => /enviado|copiado/.test(h.acao)).map((h: any) => [h.acao, h.detalhes]);

  async function planoComHistoria() {
    vi.setSystemTime(PUBLICADO_EM);
    const id = (await prisma.pmoc.create({ data: {
      empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2027 — Clínica", status: "RASCUNHO", ...RT,
      dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"),
      equipamentos: { create: [{ equipamentoId: "q1" }, { equipamentoId: "q2" }] },
    }, select: { id: true } })).id as string;
    expect((await chamar("cronograma", "POST", { id, corpo: { tipoOsId: "toMensal", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER" } })).status).toBe(201);
    expect((await chamar("plano", "PUT", { id, corpo: { nome: "PMOC 2027 — Clínica", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", ...RT, status: "PUBLICADO" } })).status).toBe(200);
    vi.setSystemTime(AGORA);
    const ex = await prisma.pmocExecucao.findMany({ where: { pmocId: id }, select: { periodo: true, ordemServico: { select: { id: true, numero: true, atividades: { select: { id: true } } } } } });
    const os = Object.fromEntries(ex.map((x: any) => [x.periodo, { id: x.ordemServico.id, numero: x.ordemServico.numero, atividadeId: x.ordemServico.atividades[0].id }]));
    // fevereiro: a Rita atendeu os dois e concluiu; o q2 com uma observação
    await prisma.atividadeOs.update({ where: { id: os["2027-02"].atividadeId }, data: { tecnicoId: "tRita", status: "CONCLUIDA" } });
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: os["2027-02"].atividadeId, equipamentoId: "q1" }, data: { feito: true, feitoEm: new Date("2027-02-25T13:00:00Z") } });
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: os["2027-02"].atividadeId, equipamentoId: "q2" }, data: { feito: true, feitoEm: new Date("2027-02-25T14:00:00Z"), observacao: "Bandeja com corrosão leve." } });
    await prisma.ordemServico.update({ where: { id: os["2027-02"].id }, data: { status: "CONCLUIDA" } });
    // uma atividade CANCELADA na mesma OS, com o q1 "feito" depois: não vale (nem a data, nem a observação)
    const cancelada = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os["2027-02"].id, titulo: "Retorno cancelado", status: "CANCELADA", tecnicoId: "tRita", dataAgendada: new Date("2027-02-27T12:00:00Z") } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: cancelada.id, equipamentoId: "q1", feito: true, feitoEm: new Date("2027-02-27T13:00:00Z"), observacao: "Não deveria aparecer" } });
    // novembro: a OS foi concluída; o q1 marcado, o q2 com a data de uma marcação desfeita (feito = false): sem "Atendido" para o q2
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: os["2026-11"].atividadeId, equipamentoId: "q1" }, data: { feito: true, feitoEm: new Date("2026-11-25T13:00:00Z") } });
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: os["2026-11"].atividadeId, equipamentoId: "q2" }, data: { feito: false, feitoEm: new Date("2026-11-26T13:00:00Z") } });
    await prisma.ordemServico.update({ where: { id: os["2026-11"].id }, data: { status: "CONCLUIDA" } });
    // janeiro: cancelada
    await prisma.ordemServico.update({ where: { id: os["2027-01"].id }, data: { status: "CANCELADA" } });
    // ocorrências: a da OS de fevereiro (a origem), uma só com a OS corretiva e uma registrada à mão
    await prisma.pmocOcorrencia.create({ data: { empresaId: "e1", pmocId: id, equipamentoId: "q2", data: new Date("2027-02-25T00:00:00Z"), descricao: "Bandeja com corrosão leve", gravidade: "BAIXA", situacao: "ABERTA", ordemServicoId: os["2027-02"].id } });
    await prisma.pmocOcorrencia.create({ data: { empresaId: "e1", pmocId: id, equipamentoId: "q1", data: new Date("2027-02-26T00:00:00Z"), descricao: "Compressor com ruído (corretiva aberta)", gravidade: "MEDIA", situacao: "EM_ANDAMENTO", osCorretivaId: os["2026-12"].id } });
    await prisma.pmocOcorrencia.create({ data: { empresaId: "e1", pmocId: id, equipamentoId: null, data: new Date("2027-02-27T00:00:00Z"), descricao: "Porta da casa de máquinas sem tranca", gravidade: "BAIXA", situacao: "ABERTA" } });
    // com as duas: vale a OS onde foi encontrada (a origem), não a corretiva
    await prisma.pmocOcorrencia.create({ data: { empresaId: "e1", pmocId: id, equipamentoId: "q2", data: new Date("2027-02-28T00:00:00Z"), descricao: "Dreno entupido", gravidade: "MEDIA", situacao: "ABERTA", ordemServicoId: os["2027-02"].id, osCorretivaId: os["2026-12"].id } });
    return { id, os };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181", celular: "(62) 90000-2000" } });
    await prisma.contatoCliente.create({ data: { empresaId: "e1", clienteId: "c1", nome: "Marta Lima", whatsapp: "(62) 97777-1234", email: "marta@clinica.exemplo", principal: true } });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" } });
    await prisma.tipoOs.create({ data: { id: "toMensal", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.tecnico.create({ data: { id: "tRita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "tRita", telefone: "62900000000" } });
    const eq = (id: string, nome: string, patrimonio: string) => ({ id, empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome, patrimonio });
    await prisma.equipamento.createMany({ data: [eq("q1", "Split recepção", "AC-001"), eq("q2", "Split consultório", "AC-002")] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    email.ativa = false; email.enviar = vi.fn(async () => ({ ok: true }));
    como();
  });

  it("a rota interna: o PDF de fevereiro com quem atendeu, quando, a observação e o que ficou de janeiro; mês fora da vigência: 400", async () => {
    const { id, os } = await planoComHistoria();
    const r = await chamar("relatorio", "GET", { id, query: "mes=2027-02" });
    expect(r).toMatchObject({ status: 200, tipo: "application/pdf" });
    expect(r.headers.get("content-disposition")).toMatch(/^attachment; filename="PMOC 2027 - Clinica - relatorio 2027-02\.pdf"/);
    const texto = await textoDoPdf(r.bytes!);
    for (const t of [
      "RELATÓRIO MENSAL DO PMOC", "Fevereiro de 2027", "Clínica Boa Saúde (fictícia)", "Acumulado do plano até",
      os["2027-02"].numero, "Rita Campos (fictícia)", "Bandeja com corrosão leve.", "Bandeja com corrosão leve",
      "3. Pendências de meses anteriores", os["2027-01"].numero, "Não realizada: OS cancelada", os["2026-12"].numero, "Atrasada",
    ]) expect(texto.replace(/\n/g, " "), t).toContain(t);
    // a OS de origem de cada ocorrência (a da corretiva quando não há outra; a registrada à mão fica sem)
    const { pdf, modelo } = await (await import("@/lib/pmoc-relatorio-mensal-server")).gerarRelatorioMensal({ id, empresaId: "e1" }, "2027-02", AGORA) as any;
    expect(pdf.bytes.length).toBeGreaterThan(0);
    expect(modelo.ocorrencias.map((o: any) => [o.descricao, o.os])).toEqual([
      ["Bandeja com corrosão leve", os["2027-02"].numero], ["Compressor com ruído (corretiva aberta)", os["2026-12"].numero], ["Porta da casa de máquinas sem tranca", "—"], ["Dreno entupido", os["2027-02"].numero],
    ]);
    expect(texto).not.toContain("Não deveria aparecer");
    const nov = await textoDoPdf((await chamar("relatorio", "GET", { id, query: "mes=2026-11" })).bytes!);
    expect(nov).toContain("Realizada"); // DOC-84: quem atendeu, sem a data repetida
    expect(nov).not.toContain("26/11/2026"); // a marcação desfeita do q2 não vira atendimento
    expect((await chamar("relatorio", "GET", { id, query: "mes=2027-02&inline=1" })).headers.get("content-disposition")).toMatch(/^inline;/);

    for (const q of ["mes=2027-04", "mes=2026-10", "mes=xx", ""]) expect((await chamar("relatorio", "GET", { id, query: q })).json, q).toEqual({ erro: "Escolha um mês da vigência do plano, até o mês atual." });
    como("e2");
    expect((await chamar("relatorio", "GET", { id, query: "mes=2027-02" })).status).toBe(404); // de outra empresa: não existe
  });

  it("equipamento NÃO ATENDIDO na OS concluída (parado): não realizada no relatório, no documento e na lista, com o que o técnico escreveu", async () => {
    const { id, os } = await planoComHistoria();
    const gerar = async () => (await (await import("@/lib/pmoc-relatorio-mensal-server")).gerarRelatorioMensal({ id, empresaId: "e1" }, "2027-02", AGORA) as any).modelo;
    const { numerosDosPlanos } = await import("@/lib/pmoc-cumprimento-server");
    const naLista = async () => (await numerosDosPlanos(await prisma.pmoc.findMany({ where: { id } }), AGORA)).get(id)!;
    const antes = { mes: (await gerar()).numeros, lista: await naLista() };
    expect(antes.mes).toMatchObject({ realizadas: 2, naoRealizadas: 0 });
    // O "Não atendido" do app: sem o feito, com o motivo
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: os["2027-02"].atividadeId, equipamentoId: "q2" }, data: { feito: false, feitoEm: null, observacao: "Equipamento parado, sem energia." } });
    const m = await gerar();
    expect(m.numeros).toMatchObject({ realizadas: 1, naoRealizadas: 1, percentual: "50%" });
    expect(m.manutencoes.filter((l: any) => l.situacao !== "Realizada").map((l: any) => [l.situacao, l.atendimento])).toEqual([["Não realizada: equipamento não atendido", "Equipamento parado, sem energia."]]);
    expect(await naLista()).toMatchObject({ devidas: antes.lista.devidas });
    expect((await naLista()).percentual!).toBeLessThan(antes.lista.percentual!);
  });

  it("ENVIAR O RELATÓRIO POR WHATSAPP: o link do mês, a mensagem própria e o histórico; o cliente abre sem login", async () => {
    const { id } = await planoComHistoria();
    const r = await chamar("enviar", "POST", { id, corpo: { canal: "WHATSAPP", mes: "2027-02" } });
    expect(r.status).toBe(200);
    const { tokenPublico } = await prisma.pmoc.findUnique({ where: { id }, select: { tokenPublico: true } });
    expect(r.json).toMatchObject({ canal: "WHATSAPP", publicUrl: `https://app.exemplo.com/relatorio/pmoc/${tokenPublico}/2027-02`, para: "(62) 97777-1234" });
    expect(new URL(r.json.whatsappUrl).searchParams.get("text")).toBe(
      `Olá, Marta.\n\nSegue o relatório de fevereiro de 2027 do PMOC 2027 — Clínica: as manutenções do mês, as ocorrências e as pendências.\n${r.json.publicUrl}\n\nAtenciosamente,\nVentura Climatização (fictícia)`,
    );
    expect(await historico(id)).toEqual([["Relatório de fevereiro de 2027 enviado por WhatsApp", "Marta Lima · (62) 97777-1234"]]);
    // o documento continua indo do mesmo jeito (sem o mês)
    const doc = await chamar("enviar", "POST", { id, corpo: { canal: "LINK" } });
    expect(doc.json.publicUrl).toBe(`https://app.exemplo.com/relatorio/pmoc/${tokenPublico}`);
    expect((await historico(id)).at(-1)).toEqual(["Link do documento copiado", null]);

    sessao.atual = null;
    const publico = await chamar("publico", "GET", { token: tokenPublico, mes: "2027-02" });
    expect(publico).toMatchObject({ status: 200, tipo: "application/pdf" });
    expect(publico.headers.get("content-disposition")).toMatch(/^inline;/);
    expect(publico.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await textoDoPdf(publico.bytes!)).toContain("Rita Campos (fictícia)");
    // mês que ainda não começou, mês fora da vigência e token errado: indisponível
    for (const [token, mes] of [[tokenPublico, "2027-04"], [tokenPublico, "2026-10"], [tokenPublico, "abc"], ["x".repeat(32), "2027-02"], ["curto", "2027-02"]])
      expect(await chamar("publico", "GET", { token, mes }), `${token} ${mes}`).toMatchObject({ status: 404, texto: expect.stringMatching(/Relatório indisponível[\s\S]*Peça um novo link a quem enviou\./) });
    // o plano voltou para rascunho ou foi inativado: o link para de abrir
    await prisma.pmoc.update({ where: { id }, data: { ativo: false } });
    expect((await chamar("publico", "GET", { token: tokenPublico, mes: "2027-02" })).status).toBe(404);
    await prisma.pmoc.update({ where: { id }, data: { ativo: true, status: "RASCUNHO" } });
    expect((await chamar("publico", "GET", { token: tokenPublico, mes: "2027-02" })).status).toBe(404);
  });

  it("o número da OS abre o relatório dela (a versão do cliente): só a concluída com o relatório geral, com a origem do pedido", async () => {
    const { id, os } = await planoComHistoria();
    // relatório GERAL de fevereiro (concluída) e de março (ainda aberta: não vira link); e um por atividade (não é o geral)
    await prisma.relatorioOs.createMany({ data: [
      { empresaId: "e1", ordemServicoId: os["2027-02"].id, numero: "REL-1", escopo: "GERAL", mesReferencia: 2, anoReferencia: 2027, tokenPublico: "TokenGeralFevereiro_0001" },
      { empresaId: "e1", ordemServicoId: os["2027-03"].id, numero: "REL-2", escopo: "GERAL", mesReferencia: 3, anoReferencia: 2027, tokenPublico: "TokenGeralMarcoAberta_002" },
    ] });
    const ger = await import("@/lib/pmoc-relatorio-mensal-server");
    const fev = await ger.gerarRelatorioMensal({ id, empresaId: "e1" }, "2027-02", AGORA, "https://app.exemplo") as any;
    expect(fev.modelo.manutencoes.map((m: any) => m.osHref)).toEqual(["https://app.exemplo/relatorio/os/TokenGeralFevereiro_0001", "https://app.exemplo/relatorio/os/TokenGeralFevereiro_0001"]);
    expect(fev.modelo.ocorrencias.find((o: any) => o.descricao === "Bandeja com corrosão leve").osHref).toBe("https://app.exemplo/relatorio/os/TokenGeralFevereiro_0001");
    const mar = await ger.gerarRelatorioMensal({ id, empresaId: "e1" }, "2027-03", AGORA, "https://app.exemplo") as any;
    expect(mar.modelo.manutencoes.map((m: any) => m.osHref)).toEqual([null, null]); // OS aberta: sem link, mesmo com relatório
    // a ocorrência cuja OS corretiva NÃO é do cronograma também abre o relatório dela (concluída)
    const corretiva = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-CORR-1", clienteId: "c1", criadoPorId: "uA", status: "CONCLUIDA", descricao: "Corretiva do vazamento" } });
    await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: corretiva.id, numero: "REL-3", escopo: "GERAL", mesReferencia: 2, anoReferencia: 2027, tokenPublico: "TokenGeralCorretiva_0003" } });
    await prisma.pmocOcorrencia.create({ data: { empresaId: "e1", pmocId: id, equipamentoId: "q1", data: new Date("2027-02-20T00:00:00Z"), descricao: "Vazamento (corretiva feita)", gravidade: "ALTA", situacao: "RESOLVIDA", resolucao: "Conexão trocada", resolvidaEm: new Date("2027-02-21T00:00:00Z"), osCorretivaId: corretiva.id } });
    const comCorretiva = await ger.gerarRelatorioMensal({ id, empresaId: "e1" }, "2027-02", AGORA, "https://app.exemplo") as any;
    expect(comCorretiva.modelo.ocorrencias.find((o: any) => o.descricao.startsWith("Vazamento"))).toMatchObject({ os: "OS-CORR-1", osHref: "https://app.exemplo/relatorio/os/TokenGeralCorretiva_0003" });
    // sem a origem, nada de link
    expect((await ger.gerarRelatorioMensal({ id, empresaId: "e1" }, "2027-02", AGORA) as any).modelo.manutencoes.map((m: any) => m.osHref)).toEqual([null, null]);
    // pelo link público: a origem é a do pedido
    const r = await chamar("enviar", "POST", { id, corpo: { canal: "LINK", mes: "2027-02" } });
    const { tokenPublico } = await prisma.pmoc.findUnique({ where: { id }, select: { tokenPublico: true } });
    sessao.atual = null;
    const publico = await chamar("publico", "GET", { token: tokenPublico, mes: "2027-02" });
    expect(r.status).toBe(200);
    const { PDFDocument, PDFName, PDFArray, PDFDict } = await import("pdf-lib");
    const doc = await PDFDocument.load(publico.bytes!);
    const links = doc.getPages().flatMap((p) => { const a = p.node.lookup(PDFName.of("Annots")); return a instanceof PDFArray ? Array.from({ length: a.size() }, (_, i) => (a.lookup(i, PDFDict).lookup(PDFName.of("A"), PDFDict).lookup(PDFName.of("URI")) as any).decodeText()) : []; });
    expect(new Set(links)).toEqual(new Set(["https://app.exemplo.com/relatorio/os/TokenGeralFevereiro_0001", "https://app.exemplo.com/relatorio/os/TokenGeralCorretiva_0003"]));
  });

  it("o equipamento tirado do plano continua no relatório e no documento com a TAG e o nome; o de outro local entra em Locais", async () => {
    const { id } = await planoComHistoria();
    await prisma.unidade.upsert({ where: { id: "u2" }, update: {}, create: { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Anexo", logradouro: "Rua 2", numero: "50" } });
    await prisma.equipamento.upsert({ where: { id: "q3" }, update: {}, create: { id: "q3", empresaId: "e1", unidadeId: "u2", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome: "Split anexo", patrimonio: "AC-003" } });
    await prisma.pmocEquipamento.create({ data: { pmocId: id, equipamentoId: "q3" } });
    await prisma.pmocEquipamento.deleteMany({ where: { pmocId: id, equipamentoId: "q2" } });
    const { modelo } = await (await import("@/lib/pmoc-relatorio-mensal-server")).gerarRelatorioMensal({ id, empresaId: "e1" }, "2027-02", AGORA) as any;
    expect(modelo.manutencoes.map((m: any) => [m.equipamento, m.local])).toEqual([["AC-001 · Split recepção", "Sede Centro"], ["AC-002 · Split consultório", "Sede Centro"]]);
    expect(modelo.identificacao.find((c: any) => c.rotulo === "Locais").valor).toBe("Sede Centro, Anexo");
    const { carregarDocumento } = await import("@/lib/pmoc-documento-server"), { montarDocumento } = await import("@/lib/pmoc-documento");
    const c = await carregarDocumento({ id, empresaId: "e1" }, AGORA), doc = montarDocumento(c!.dados);
    expect(JSON.stringify(doc)).not.toContain("retirado do plano");
    expect(doc.equipamentos.map((e: any) => e.tag)).toEqual(["AC-003", "AC-001"]); // a relação dos cobertos não muda
  });

  it("ENVIAR O RELATÓRIO POR E-MAIL: o modelo PMOC_RELATORIO_MENSAL com o mês; mês inválido: 400 no campo", async () => {
    const { id } = await planoComHistoria();
    email.ativa = true;
    const r = await chamar("enviar", "POST", { id, corpo: { canal: "EMAIL", mes: "2027-02" } });
    expect(r.json).toMatchObject({ canal: "EMAIL", emailEnviado: true, para: "marta@clinica.exemplo" });
    expect(email.enviar.mock.calls[0]).toEqual(["e1", {
      tipo: "PMOC_RELATORIO_MENSAL", para: ["marta@clinica.exemplo"], referenciaId: id, referenciaTipo: "Pmoc",
      variaveis: { cliente_nome: "Clínica Boa Saúde (fictícia)", pmoc_nome: "PMOC 2027 — Clínica", vigencia: "12/11/2026 a 11/11/2027", link_documento: r.json.publicUrl, mes_referencia: "fevereiro de 2027" },
    }]);
    expect(await historico(id)).toEqual([["Relatório de fevereiro de 2027 enviado por e-mail", "marta@clinica.exemplo"]]);

    const ruim = await chamar("enviar", "POST", { id, corpo: { canal: "WHATSAPP", mes: "2027-05" } });
    expect(ruim).toMatchObject({ status: 400, json: { campos: { mes: "Escolha um mês da vigência do plano, até o mês atual." } } });
    expect(await historico(id)).toHaveLength(1); // nada registrado
  });
});
