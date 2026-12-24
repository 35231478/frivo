/**
 * "NINGUÉM FOI" (app/api/ordens/[id]/atividades/[atividadeId]/comprovante): a hora, o lugar e as fotos da visita, prontos para mandar.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/comprovante-visita-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_comprovante_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const emails = vi.hoisted(() => ({ enviados: [] as any[], resposta: { ok: true } as { ok: boolean; erro?: string } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", async (o) => ({
  ...(await o<object>()),
  emailConfigAtiva: vi.fn(async () => true),
  enviarEmail: vi.fn(async (_empresaId: string, p: unknown) => { emails.enviados.push(p); return emails.resposta; }),
}));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function pedir(metodo: "GET" | "POST", os: string, at: string, corpo?: object) {
  const mod = await import("@/app/api/ordens/[id]/atividades/[atividadeId]/comprovante/route");
  const req = new NextRequest(`http://localhost/api/ordens/${os}/atividades/${at}/comprovante`, { method: metodo, ...(corpo ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: os, atividadeId: at }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const DIA = "2027-03-15";
const br = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00.000-03:00`);

describe.skipIf(!URL_PG)("Comprovante da visita (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uAnaCampo", empresaId: "e1", nome: "Ana Campo", email: "tana@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uAnaE2", empresaId: "e2", nome: "Ana de outra", email: "tAna@exemplo.test ", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "tPrev", empresaId: "e1", nome: "Preventiva" }, { id: "tOut", empresaId: "e2", nome: "Preventiva" }] });
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}, empresaId = "e1") =>
      prisma.tecnico.create({ data: { id, empresaId, nome, cpf: id, telefone: "1", email: `${id}@exemplo.test`, ...(empresaId === "e1" && { competencias: { connect: [{ id: "tPrev" }] } }), ...extra } });
    await tec("tAna", "Ana Campo");
    await tec("tBia", "Bia Campo");
    await tec("tCaio", "Caio Sem Competência", { competencias: { connect: [] } });
    await tec("tFora", "Fora", {}, "e2");
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Santa Clara", cpfCnpj: "1", email: "contato@santaclara.test" },
      { id: "c2", empresaId: "e1", nome: "Obra Sem E-mail", cpfCnpj: "2", emailReceberOs: false },
      { id: "cX", empresaId: "e2", nome: "Cliente de outra", cpfCnpj: "3" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Obra" },
      { id: "unX", empresaId: "e2", clienteId: "cX", nome: "Sede" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });


  it("junta só o que foi registrado; manda por e-mail e WhatsApp com o Histórico; empresa, escopo e permissões", async () => {
    como();
    await prisma.unidade.update({ where: { id: "un1" }, data: { logradouro: "Rua das Flores", numero: "10", cidade: "São Paulo", estado: "SP", latitude: -23.5, longitude: -46.6 } });
    await prisma.cliente.update({ where: { id: "c1" }, data: { celular: "11900000000" } });
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uB", status: "CONCLUIDA", descricao: "x" } });
    const nova = async (dados: object) => (await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Visita", tipoOsId: "tPrev", tecnicoId: "tAna", dataAgendada: br("09:00"), ...dados } })).id as string;
    const feita = await nova({ status: "CONCLUIDA", iniciadaEm: br("09:12"), concluidaEm: br("10:05") }), vazia = await nova({});
    await prisma.atividadeAviso.createMany({ data: [
      { empresaId: "e1", atividadeId: feita, evento: "A_CAMINHO", dia: new Date(`${DIA}T00:00:00Z`), registradoEm: br("08:40"), usuarioId: "uAnaCampo" },
      { empresaId: "e1", atividadeId: feita, evento: "CHEGOU", dia: new Date(`${DIA}T00:00:00Z`), registradoEm: br("09:10"), usuarioId: "uAnaCampo", avisoStatus: "ENVIADO", avisoPara: "portaria@exemplo.test", avisoEm: br("09:10") },
    ] });
    await prisma.osAnexo.create({ data: { ordemServicoId: os.id, atividadeId: feita, nome: "f.jpg", tipo: "image/jpeg", tamanho: 10, conteudo: "AAAA", legenda: "Fachada", criadoPorId: "uAnaCampo", criadoEm: br("09:20") } });
    await prisma.tecnicoPosicao.create({ data: { empresaId: "e1", tecnicoId: "tAna", latitude: -23.5005, longitude: -46.6, registradoEm: br("09:50"), motivo: "PERIODICO" } });

    const r = (await pedir("GET", os.id, feita)).json;
    expect(r.passos.map((p: any) => [p.id, p.hora])).toEqual([["caminho", "08:40"], ["chegada", "09:10"], ["inicio", "09:12"], ["fim", "10:05"]]);
    expect(r.endereco).toContain("Rua das Flores, 10");
    expect(r.textoLugar.texto).toMatch(/^Celular do técnico a \d+\s?m do endereço às 09:50$/);
    expect(r.fotos.map((f: any) => f.legenda)).toEqual(["Fachada"]);
    expect(r.avisado.para).toBe("portaria@exemplo.test");

    const w = await pedir("POST", os.id, feita, { canal: "whatsapp" });
    expect(w.json.whatsappUrl).toContain("wa.me");
    expect(w.json.texto).toContain("Chegou: 09:10");
    expect(w.json.texto).toMatch(/Relatório e fotos: http\S+\/r\//);
    expect((await pedir("POST", os.id, feita, { canal: "email" })).json.para).toBe("contato@santaclara.test");
    expect(emails.enviados[0]).toMatchObject({ tipo: "COMPROVANTE_VISITA" });
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: os.id, acao: "Comprovante da visita enviado" } })).toBe(2);

    // A chegada longe aparece para o escritório e fica fora do texto do cliente
    const { detalheLonge, ACAO_LONGE } = await import("@/lib/tecnico/chegada-longe");
    await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: "uA", acao: ACAO_LONGE, criadoEm: br("09:10"), detalhes: detalheLonge("Visita", { distanciaM: 1240, lat: -23.4, lng: -46.5, precisao: 12 } as any) } });
    expect((await pedir("GET", os.id, feita)).json.lugar).toMatchObject({ origem: "chegada", metros: 1200 });
    expect((await pedir("POST", os.id, feita, { canal: "copiar" })).json.texto).not.toMatch(/endereço às|registrada a/);

    // Visita sem registro: diz isso e não manda
    const v = (await pedir("GET", os.id, vazia)).json;
    expect([v.prova, v.passos, v.fotos]).toEqual([false, [], []]);
    expect((await pedir("POST", os.id, vazia, { canal: "copiar" })).status).toBe(422);

    // Sem ver o Mapa, a posição do aparelho não sai; sem Enviar relatório, não manda; fora do escopo e outra empresa, 404
    await prisma.osHistorico.deleteMany({ where: { acao: ACAO_LONGE } });
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await pedir("GET", os.id, feita)).json.lugar).toBeNull();
    expect((await pedir("POST", os.id, feita, { canal: "copiar" })).status).toBe(403);
    como(montarPermissoes({ ordens: ["visualizar", "verSoProprios"] }));
    expect((await pedir("GET", os.id, feita)).status).toBe(404);
    como(permissoesTotais(), "e2", "uB");
    expect((await pedir("GET", os.id, feita)).status).toBe(404);
  });
});
