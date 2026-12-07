/**
 * A27 — o equipamento PELA SALA no chat, no PostgreSQL real e pelas rotas reais (dados fictícios):
 *  - a conversa do app manda cada equipamento da OS com o rótulo pela sala ("Diretoria · Split 9.000"), a sala, o
 *    bloco, a TAG, a marca, se tem foto do cadastro e o código do QR (a busca do seletor);
 *  - a foto vinculada aparece no balão pela sala;
 *  - a miniatura (a capa do cadastro): o técnico só vê a do equipamento de uma OS em que ele tem atividade; outro
 *    técnico, outra empresa ou equipamento sem foto: 404.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/chat-equipamento-sala-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { JPEG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a27_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => []),
  enviarPush: vi.fn(async () => ({ enviados: 0 })),
}));

const comoTecnico = (id = "uT", tecnicoId = "t1", empresaId = "e1") => {
  sessao.atual = { user: { id, name: id, email: `${id}@exemplo.test`, empresaId, role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, url = "http://localhost/api/x") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  return (await mod[metodo](req, { params: Promise.resolve(params) })) as Response;
}
const FOTO = { foto: dataUrl("image/jpeg", JPEG), miniatura: dataUrl("image/jpeg", JPEG) };
const op = (atividadeId: string, tipo: string, dados: Record<string, unknown>) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), dados });

describe.skipIf(!URL_PG)("A27: o equipamento pela sala (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/conversas", "tecnico/equipamentos/[id]/capa"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "contato@outra.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "uA@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "uT@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uM", empresaId: "e1", nome: "Maria Souza", email: "uM@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uX", empresaId: "e2", nome: "Xavier", email: "uX@exemplo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "uT@exemplo.test" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "uM@exemplo.test" },
      { id: "tX", empresaId: "e2", nome: "Xavier", cpf: "3", telefone: "3", email: "uX@exemplo.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    const eq = (id: string, extra: Record<string, unknown>) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Exemplo", modelo: "M-9", ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("eD", { localizacao: "Diretoria", setor: "Bloco A", capacidade: "9000", patrimonio: "0042", fotos: [dataUrl("image/jpeg", JPEG)] }),
      eq("eS", { localizacao: "Secretaria", capacidade: "12.000 BTU/h", nome: "Split da secretaria" }),
      eq("eN", { nome: "Split sem sala", capacidade: "18000" }),
      eq("eF", { localizacao: "Depósito", fotos: [dataUrl("image/jpeg", JPEG)] }), // de uma OS só da Maria
    ] });
    await prisma.qrcode.create({ data: { id: "qD", empresaId: "e1", codigo: "QR-0042", equipamentoId: "eD", tokenPublico: "tok-eD" } });
    const os = (id: string, numero: string) => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Manutenção" });
    await prisma.ordemServico.createMany({ data: [os("os1", "OS-0001"), os("os2", "OS-0002")] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Preventiva", tecnicoId: "t1", status: "EM_ANDAMENTO", dataAgendada: new Date() },
      { id: "a2", empresaId: "e1", ordemServicoId: "os2", titulo: "Da Maria", tecnicoId: "t2", status: "AGENDADA", dataAgendada: new Date() },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "a1", equipamentoId: "eD" }, { atividadeId: "a1", equipamentoId: "eS" }, { atividadeId: "a1", equipamentoId: "eN" },
      { atividadeId: "a2", equipamentoId: "eF" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a conversa manda cada equipamento pela sala, com bloco, TAG, marca, foto do cadastro e o código do QR", async () => {
    comoTecnico();
    // uma foto escolhida para a Diretoria: a OS entra na conversa e o balão mostra o equipamento
    const [r] = (await (await chamar("tecnico/sync", "POST", {}, { operacoes: [op("a1", "comentario", { clientId: randomUUID(), texto: "", ...FOTO, equipamentoId: "eD" })] })).json()).resultados;
    expect(r.ok, JSON.stringify(r)).toBe(true);
    comoTecnico();
    const j = await (await chamar("tecnico/conversas", "GET", {}, undefined, "http://localhost/api/tecnico/conversas?c=principal")).json();
    const lista = j.equipamentosDasOs.os1.equipamentos;
    expect(lista.find((e: any) => e.id === "eD")).toMatchObject({
      titulo: "Diretoria · Split 9.000", sala: "Diretoria", bloco: "Bloco A", equipamento: "Split 9.000", tag: "0042", marca: "Marca Exemplo", temFoto: true, codigos: ["QR-0042"],
    });
    expect(lista.find((e: any) => e.id === "eS")).toMatchObject({ titulo: "Secretaria · Split 12.000", sala: "Secretaria", bloco: null, temFoto: false });
    expect(lista.find((e: any) => e.id === "eN")).toMatchObject({ titulo: "Split sem sala", sala: null });
    // nenhum rótulo com travessão nem "(parede)"
    expect(lista.map((e: any) => e.titulo).join(" ")).not.toMatch(/—|\(parede\)/);
    // o balão: pela sala
    const foto = j.mensagens.find((m: any) => m.foto)?.foto;
    expect(foto.equipamento).toEqual({ id: "eD", titulo: "Diretoria · Split 9.000" });
  });

  it("a miniatura: só a do equipamento de uma OS em que o técnico tem atividade, da empresa dele", async () => {
    comoTecnico();
    const ok = await chamar("tecnico/equipamentos/[id]/capa", "GET", { id: "eD" });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toMatch(/^image\/jpeg/);
    expect((await chamar("tecnico/equipamentos/[id]/capa", "GET", { id: "eS" })).status).toBe(404); // sem foto
    expect((await chamar("tecnico/equipamentos/[id]/capa", "GET", { id: "eF" })).status).toBe(404); // OS da Maria
    comoTecnico("uM", "t2");
    expect((await chamar("tecnico/equipamentos/[id]/capa", "GET", { id: "eF" })).status).toBe(200);
    expect((await chamar("tecnico/equipamentos/[id]/capa", "GET", { id: "eD" })).status).toBe(404);
    comoTecnico("uX", "tX", "e2");
    expect((await chamar("tecnico/equipamentos/[id]/capa", "GET", { id: "eD" })).status).not.toBe(200);
  });
});
