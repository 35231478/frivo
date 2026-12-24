/**
 * O SEGUNDO ANO DO PLANO, assunto 6 (cinco locais, cada um com o seu responsável), sobre PostgreSQL de verdade e pelas rotas:
 * o cumprido e o responsável de cada local, a troca do responsável, o envio ao responsável do local e o link assinado, que abre só o local dele.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_pmoc_locais_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const m = vi.hoisted(() => ({ sessao: null as any, ativo: true, emails: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => m.sessao) }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), emailConfigAtiva: vi.fn(async () => m.ativo), enviarEmail: vi.fn(async (_e: string, d: any) => { m.emails.push(d); return { ok: true }; }) }));
const como = (empresaId = "e1", permissoes = permissoesTotais()) => { m.sessao = { user: { id: empresaId === "e1" ? "ana" : "beto", name: "Ana", email: "a@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } }; };
async function chamar(rota: string, metodo: string, corpo?: unknown, id = "p1") {
  const mod = await import(/* @vite-ignore */ `@/app/api/pmocs/[id]/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("PMOC: cinco locais, cada um com o seu responsável (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined; ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "1", email: "c@x.exemplo" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.exemplo" }] });
    await prisma.usuario.createMany({ data: [["ana", "e1"], ["beto", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: id, email: `${id}@x.exemplo`, senha: "x" })) });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Preventiva mensal" } });
    await prisma.cliente.createMany({ data: ["c1", "c2"].map((id) => ({ id, empresaId: "e1", nome: `Rede ${id}`, cpfCnpj: id })) });
    await prisma.contatoCliente.createMany({ data: [
      { id: "k1", nome: "Carlos Nunes", clienteId: "c1", whatsapp: "62988880001", email: "carlos@x.exemplo", principal: true }, { id: "k2", nome: "Beatriz Alves", clienteId: "c1", whatsapp: "62988880002", email: "beatriz@x.exemplo" },
      { id: "k3", nome: "Saiu", clienteId: "c1", email: "saiu@x.exemplo", ativo: false }, { id: "k9", nome: "De outro", clienteId: "c2", email: "outro@x.exemplo" },
    ].map((c) => ({ empresaId: "e1", ...c })) });
    await prisma.unidade.createMany({ data: [1, 2, 3, 4].map((n) => ({ id: `u${n}`, empresaId: "e1", clienteId: n === 4 ? "c2" : "c1", nome: `Unidade ${n}` })) });
    await prisma.equipamento.createMany({ data: [1, 2, 3, 4].map((n) => ({ id: `q${n}`, empresaId: "e1", unidadeId: `u${n}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", patrimonio: `AC-${n}` })) });
    await prisma.pmoc.create({ data: {
      id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2026", status: "PUBLICADO", rtNome: "Paula Rezende", rtCrea: "GO-1", artNumero: "A-1", dataInicio: dia("2026-09-01"), dataExpiracao: dia("2026-12-31"),
      equipamentos: { create: [1, 2].map((n) => ({ equipamentoId: `q${n}` })) }, cronograma: { create: [{ id: "i1", tipoOsId: "to1", dataInicio: dia("2026-09-01"), intervaloMeses: 1, diaExecucao: 10, fimSemana: "MANTER" }] },
    } });
    // Outubro: a 1 feita, a 2 atrasada. Dezembro: as duas por vir
    for (const n of [1, 2]) for (const mes of ["2026-10", "2026-12"]) {
      const feito = n === 1 && mes === "2026-10", status = feito ? "CONCLUIDA" : "AGENDADA", id = `${n}${mes.slice(5)}`;
      await prisma.ordemServico.create({ data: { id: `os${id}`, empresaId: "e1", clienteId: "c1", unidadeId: `u${n}`, tipoOsId: "to1", numero: `OS-${id}`, criadoPorId: "ana", status, descricao: "x" } });
      await prisma.atividadeOs.create({ data: { id: `a${id}`, empresaId: "e1", ordemServicoId: `os${id}`, tipoOsId: "to1", titulo: "Preventiva", status, dataAgendada: new Date(`${mes}-10T11:00:00Z`) } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: `a${id}`, equipamentoId: `q${n}`, ...(feito ? { feito: true, feitoEm: new Date(`${mes}-10T13:00:00Z`) } : {}) } });
      await prisma.pmocExecucao.create({ data: { pmocId: "p1", cronogramaId: "i1", equipamentoId: `q${n}`, periodo: mes, dataPrevista: dia(`${mes}-10`), ordemServicoId: `os${id}` } });
    }
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers(); await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-12T15:00:00Z")); como(); m.emails = []; m.ativo = true;
    await prisma.unidade.update({ where: { id: "u1" }, data: { contatoResponsavelId: "k1" } }); await prisma.unidade.update({ where: { id: "u2" }, data: { contatoResponsavelId: null } });
  });

  it("a lista: responsável, cumprido e próxima visita de cada local coberto; contatos ativos do cliente", async () => {
    const { json } = await chamar("locais", "GET");
    expect(json.locais.map((l: any) => [l.id, l.responsavel?.nome ?? null, `${l.realizadas}/${l.devidas}`, l.atrasadas, l.proxima])).toEqual([["u1", "Carlos Nunes", "1/1", 0, "2026-12-10"], ["u2", null, "0/1", 1, "2026-12-10"]]);
    expect(json.contatos.map((c: any) => c.id)).toEqual(["k2", "k1"]);
    como("e2"); expect((await chamar("locais", "GET")).status).toBe(404);
  });
  it("definir o responsável grava no cadastro do local, com histórico; contato inativo, de outro cliente ou local fora do plano não grava", async () => {
    const r = await chamar("locais", "PUT", { local: "u2", contatoId: "k2" });
    expect([r.status, r.json.locais[1].responsavel.nome]).toEqual([200, "Beatriz Alves"]);
    expect((await prisma.unidade.findUnique({ where: { id: "u2" } })).contatoResponsavelId).toBe("k2");
    expect(JSON.stringify((await prisma.unidadeAlteracao.findFirst({ where: { unidadeId: "u2" }, orderBy: { criadoEm: "desc" } })).alteracoes)).toContain("Beatriz Alves");
    for (const [corpo, status] of [[{ local: "u2", contatoId: "k3" }, 400], [{ local: "u2", contatoId: "k9" }, 400], [{ local: "u3", contatoId: "k2" }, 404], [{ local: "u4", contatoId: "k9" }, 404], [{ contatoId: "k2" }, 400]] as const) expect((await chamar("locais", "PUT", corpo)).status, JSON.stringify(corpo)).toBe(status);
    como("e1", montarPermissoes({ pmoc: ["visualizar", "editar"] })); expect((await chamar("locais", "PUT", { local: "u2", contatoId: null })).status).toBe(403);
    como("e2"); expect((await chamar("locais", "PUT", { local: "u2", contatoId: null })).status).toBe(404);
    expect((await prisma.unidade.findUnique({ where: { id: "u2" } })).contatoResponsavelId).toBe("k2");
  });
  it("o envio por local vai ao responsável dele, com o link só do local, e fica no histórico do plano; sem local, segue indo ao contato principal", async () => {
    await chamar("locais", "PUT", { local: "u2", contatoId: "k2" });
    const e = await chamar("enviar", "POST", { canal: "EMAIL", local: "u2" });
    expect([e.status, e.json.emailEnviado, String(m.emails[0].para), m.emails[0].variaveis.pmoc_nome]).toEqual([200, true, "beatriz@x.exemplo", "PMOC 2026 · Unidade 2"]);
    expect(m.emails[0].variaveis.link_documento).toMatch(/\/relatorio\/pmoc\/p1\.u2\.[\w-]{43}$/);
    const w = await chamar("enviar", "POST", { canal: "WHATSAPP", local: "u2", mes: "2026-10" });
    expect(decodeURIComponent(w.json.whatsappUrl)).toMatch(/62988880002.*Beatriz[\s\S]*PMOC 2026, Unidade 2/); expect(w.json.publicUrl).toMatch(/\/relatorio\/pmoc\/p1\.u2\.[\w-]{43}\/2026-10$/);
    expect((await prisma.pmocHistorico.findMany({ where: { pmocId: "p1" }, orderBy: { criadoEm: "asc" } })).slice(-2).map((h: any) => h.detalhes)).toEqual(["Unidade 2 · beatriz@x.exemplo", "Unidade 2 · Beatriz Alves · 62988880002"]);
    await chamar("enviar", "POST", { canal: "EMAIL" }); expect([String(m.emails[1].para), m.emails[1].variaveis.pmoc_nome]).toEqual(["carlos@x.exemplo", "PMOC 2026"]);
  });
  it("local sem responsável com e-mail não envia; local que o plano não cobre é 404", async () => {
    expect((await chamar("enviar", "POST", { canal: "EMAIL", local: "u2" })).status).toBe(422);
    for (const local of ["u3", "u4", "x"]) expect((await chamar("enviar", "POST", { canal: "LINK", local })).status, local).toBe(404);
    expect(m.emails).toEqual([]);
  });
  describe("o link do responsável é assinado", () => {
    const BASE = "https://app.exemplo.com/relatorio/pmoc/";
    /** O texto do PDF que o endereço abre; null = página de documento indisponível */
    async function abrir(token: string, mes = "", busca = "") {
      const mod: any = await (mes ? import("@/app/(publico)/relatorio/pmoc/[token]/[mes]/route") : import("@/app/(publico)/relatorio/pmoc/[token]/route"));
      const r: Response = await mod.GET(new NextRequest(`${BASE}${token}${mes && `/${mes}`}${busca}`), { params: Promise.resolve({ token, mes }) });
      return (r.headers.get("content-type") ?? "").includes("pdf") ? textoDoPdf(new Uint8Array(await r.arrayBuffer())) : null;
    }
    const linkDe = async (corpo: object) => ((await chamar("enviar", "POST", { canal: "LINK", ...corpo })).json.publicUrl as string).slice(BASE.length);
    beforeEach(async () => { await chamar("locais", "PUT", { local: "u2", contatoId: "k2" }); });

    it("abre o documento e o relatório só do local dele, com o responsável", async () => {
      const token = await linkDe({ local: "u2" }), t = (await abrir(token))!;
      expect([t.includes("AC-1"), t.includes("AC-2"), t.includes("Beatriz Alves")]).toEqual([false, true, true]);
      const r = (await abrir(token, "2026-10"))!;
      expect([r.includes("OS-110"), r.includes("OS-210")]).toEqual([false, true]);
      expect(await linkDe({ local: "u2", mes: "2026-10" })).toBe(`${token}/2026-10`);
    });
    it("apagar o final, trocar o local ou mexer na assinatura não abre nada, nem o plano inteiro", async () => {
      const token = await linkDe({ local: "u2" }), [plano, , sig] = token.split("."), outro = await linkDe({ local: "u1" });
      const errados = [
        plano, `${plano}.`, `${plano}.u2`, `${plano}.u2.`, `${plano}.u2.${sig.slice(0, -1)}`, // apagou o final
        `${plano}.u1.${sig}`, `${plano}.u3.${sig}`, `${plano}.u2.${outro.split(".")[2]}`, // trocou o local
        `p9.u2.${sig}`, `${plano}.u2.${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}`, sig, `${sig}.u2.${plano}`,
      ];
      for (const t of errados) for (const mes of ["", "2026-10"]) expect(await abrir(t, mes), `${t}/${mes}`).toBeNull();
      const { tokenPublico } = await prisma.pmoc.findUnique({ where: { id: "p1" } });
      expect(token).not.toContain(tokenPublico); // a chave do plano inteiro não vai no endereço
    });
    it("o link do plano inteiro, já enviado ao contato principal, continua abrindo tudo; com um local no endereço, sem assinatura, não abre", async () => {
      await prisma.pmoc.update({ where: { id: "p1" }, data: { tokenPublico: "chave-antiga-do-plano-inteiro-0001" } });
      const t = (await abrir("chave-antiga-do-plano-inteiro-0001"))!;
      expect([t.includes("AC-1"), t.includes("AC-2")]).toEqual([true, true]);
      expect(await linkDe({})).toBe("chave-antiga-do-plano-inteiro-0001");
      for (const mes of ["", "2026-10"]) expect(await abrir("chave-antiga-do-plano-inteiro-0001", mes, "?local=u2")).toBeNull();
    });
    it("o que mudou depois da aprovação do RT: o relatório do local só cita os equipamentos dele", async () => {
      const { carregarDocumento } = await import("@/lib/pmoc-documento-server"), { conteudoDosMeses } = await import("@/lib/pmoc-aprovacao-server");
      const conteudo = async () => (await conteudoDosMeses((await carregarDocumento({ id: "p1", empresaId: "e1" }))!, ["2026-10"])).get("2026-10")!;
      const aprovado = await conteudo(), linha = (n: number) => aprovado.linhas.find((l: any) => l.k === `i1|q${n}`)!;
      expect([linha(1).eq.includes("AC-1"), linha(2).eq.includes("AC-2")]).toEqual([true, true]);
      const guardar = (data: object) => prisma.pmocAprovacaoMes.update({ where: { pmocId_mes: { pmocId: "p1", mes: "2026-10" } }, data });
      await prisma.pmocAprovacaoMes.create({ data: { empresaId: "e1", pmocId: "p1", mes: "2026-10", rtNome: "Paula Rezende", rtRegistro: "GO-1", aprovadoEm: new Date("2026-11-02T12:00:00Z"), conteudo: aprovado as any } });
      const comDia = (n: number) => ({ ...aprovado, linhas: aprovado.linhas.map((l: any) => (l.k === `i1|q${n}` ? { ...l, dia: "2026-10-03" } : l)) });
      const chave = (await prisma.pmoc.findUnique({ where: { id: "p1" } })).tokenPublico, meu = await linkDe({ local: "u2" });
      // Mudou só no local 1: o plano inteiro diz; o relatório do local 2 não cita
      await guardar({ conteudo: comDia(1) });
      expect((await abrir(chave, "2026-10"))!).toContain("Alterado depois da aprovação");
      const marcado = async (token: string) => /alterad[oa] depois/i.test((await abrir(token))!.replace(/\n/g, " "));
      expect([await marcado(chave), await marcado(await linkDe({ local: "u1" })), await marcado(meu)]).toEqual([true, true, false]); // e o documento, na coluna "Aprovado por"
      const semMudanca = (await abrir(meu, "2026-10"))!;
      expect([semMudanca.includes("Alterado depois da aprovação"), semMudanca.includes("OS-110"), semMudanca.includes("AC-1")]).toEqual([false, false, false]);
      // Mudou no local 2: o relatório dele diz
      await guardar({ conteudo: comDia(2) });
      expect((await abrir(meu, "2026-10"))!).toContain("Alterado depois da aprovação");
      await prisma.pmocAprovacaoMes.deleteMany({ where: { pmocId: "p1" } });
    });
    it("para de abrir com o plano em rascunho ou inativo, e quando o plano deixa de cobrir o local", async () => {
      const token = await linkDe({ local: "u2" });
      for (const data of [{ status: "RASCUNHO" }, { ativo: false }]) {
        await prisma.pmoc.update({ where: { id: "p1" }, data }); expect(await abrir(token)).toBeNull();
        await prisma.pmoc.update({ where: { id: "p1" }, data: { status: "PUBLICADO", ativo: true } });
      }
      await prisma.equipamento.update({ where: { id: "q2" }, data: { ativo: false } }); expect(await abrir(token)).toBeNull();
      await prisma.equipamento.update({ where: { id: "q2" }, data: { ativo: true } }); expect(await abrir(token)).not.toBeNull();
    });
  });
});
