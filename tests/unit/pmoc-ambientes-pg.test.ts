/**
 * PMOC — AMBIENTES CLIMATIZADOS, de ponta a ponta no servidor: as rotas de verdade (/api/pmocs/[id]/ambientes,
 * …/[ambienteId] e o documento) sobre PostgreSQL de verdade.
 *
 * O que se prova: incluir, editar e excluir gravam o que devem, com a linha no histórico; o mesmo ambiente (sem
 * diferença de maiúsculas e acento, setor vazio = sem setor) não entra duas vezes; "incluir sugeridos" traz os pares
 * setor + localização dos equipamentos que o plano cobre, sem área e sem repetir; o plano publicado aceita mudança, o
 * inativo não; só quem tem "PMOC › Editar" muda e só na própria empresa; apagar o plano apaga os ambientes; o
 * documento traz a relação. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_ambientes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, empresaNome: "Empresa", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const comPmoc = (acoes: Acao[]) => como(montarPermissoes({ pmoc: acoes }));

const ROTAS = { lista: "api/pmocs/[id]/ambientes", um: "api/pmocs/[id]/ambientes/[ambienteId]", documento: "api/pmocs/[id]/documento" } as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; amb?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${ROTAS[rota]}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", ambienteId: op.amb ?? "" }) });
  const tipo = res.headers.get("content-type") ?? "";
  const json = tipo.includes("json");
  return { status: res.status, json: json ? await res.json() : null, bytes: json ? null : new Uint8Array(await res.arrayBuffer()) };
}
const RECEPCAO = { nome: "Recepção", setor: "Bloco A", areaM2: 42.5, areaEstimada: false, ocupantesFixos: 3, ocupantesFlutuantes: 20, atividade: "Atendimento", cargaTermicaBtuh: 24000 };

describe.skipIf(!URL_PG)("PMOC — ambientes climatizados (PostgreSQL real)", () => {
  let prisma: any;
  /** Plano do Hospital (c1) com q1..q4 (q4 inativo); o da outra empresa com qE2 */
  const plano = async (extra: Record<string, unknown> = {}, empresaId = "e1") => {
    const e1 = empresaId === "e1";
    return (await prisma.pmoc.create({ data: {
      empresaId, clienteId: e1 ? "c1" : "cE2", unidadeId: e1 ? "u1" : "uE2", nome: e1 ? "PMOC 2027 — Hospital" : "PMOC da outra empresa", status: "PUBLICADO",
      rtNome: "Eng. Paula Reis", rtCrea: "SP-5061234567", dataInicio: dia("2026-08-01"), dataExpiracao: dia("2027-07-31"),
      equipamentos: { create: (e1 ? ["q1", "q2", "q3", "q4"] : ["qE2"]).map((equipamentoId) => ({ equipamentoId })) }, ...extra,
    }, select: { id: true } })).id as string;
  };
  const criar = async (id: string, corpo: Record<string, unknown> = RECEPCAO) => {
    const r = await chamar("lista", "POST", { id, corpo });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json as { id: string } & Record<string, any>;
  };
  const historico = async (id: string) => (await prisma.pmocHistorico.findMany({ where: { pmocId: id }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] })).map((h: any) => `${h.acao} | ${h.detalhes ?? ""}`);
  const erro = async (r: Promise<{ status: number; json: any }>) => { const x = await r; return `${x.status} ${x.json?.erro ?? ""}`; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@x.com" }, { id: "e2", nome: "Outra Climatização", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "1" }, { id: "cE2", empresaId: "e2", nome: "Cliente da outra empresa", cpfCnpj: "3" }] });
    await prisma.unidade.createMany({ data: [{ id: "u1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "uE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" }] });
    const eq = (id: string, unidadeId: string, extra: Record<string, unknown>) => ({ id, empresaId: unidadeId === "uE2" ? "e2" : "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("q1", "u1", { patrimonio: "AC-001", setor: "Bloco A", localizacao: "Recepção", capacidade: "12.000 BTU/h" }),
      eq("q2", "u1", { patrimonio: "AC-002", setor: "bloco a", localizacao: "RECEPCAO", capacidade: "2 TR" }),
      eq("q3", "u1", { patrimonio: "AC-003", setor: null, localizacao: "Sala de reunião", capacidade: "9000" }),
      eq("q4", "u1", { patrimonio: "AC-004", setor: null, localizacao: "Almoxarifado", capacidade: "9000", ativo: false }),
      eq("qE2", "uE2", { patrimonio: "ZZ-900", setor: null, localizacao: "Galpão", capacidade: "60000" }),
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.pmoc.deleteMany({});
    como();
  });

  it("INCLUIR, listar, EDITAR e EXCLUIR, com a linha no histórico", async () => {
    const id = await plano();
    const a = await criar(id, { ...RECEPCAO, nome: "  Recepção ", setor: " Bloco A " });
    expect(a).toMatchObject({ nome: "Recepção", setor: "Bloco A", areaM2: 42.5, areaEstimada: false, ocupantesFixos: 3, ocupantesFlutuantes: 20, atividade: "Atendimento", cargaTermicaBtuh: 24000 });
    const gravado = await prisma.pmocAmbiente.findUnique({ where: { id: a.id } });
    expect([gravado.empresaId, gravado.pmocId, String(gravado.areaM2)]).toEqual(["e1", id, "42.5"]);
    const b = await criar(id, { nome: "Sala de reunião" });
    expect(b).toMatchObject({ setor: "", areaM2: null, areaEstimada: false, ocupantesFixos: null, atividade: null });

    const lista = await chamar("lista", "GET", { id });
    expect(lista.status).toBe(200);
    expect(lista.json.ambientes.map((x: any) => `${x.setor}|${x.nome}`)).toEqual(["|Sala de reunião", "Bloco A|Recepção"]);

    const editado = await chamar("um", "PUT", { id, amb: b.id, corpo: { nome: "Sala de reunião", areaM2: 18, areaEstimada: true, ocupantesFixos: 0, ocupantesFlutuantes: 8 } });
    expect(editado.status).toBe(200);
    expect(editado.json).toMatchObject({ id: b.id, areaM2: 18, areaEstimada: true, ocupantesFlutuantes: 8 });

    expect((await chamar("um", "DELETE", { id, amb: a.id })).json).toEqual({ ok: true });
    expect(await prisma.pmocAmbiente.count({ where: { pmocId: id } })).toBe(1);
    expect(await erro(chamar("um", "DELETE", { id, amb: a.id }))).toBe("404 Ambiente não encontrado. Atualize a página.");
    expect(await historico(id)).toEqual([
      "Ambiente incluído | Bloco A · Recepção", "Ambiente incluído | Sala de reunião", "Ambiente alterado | Sala de reunião", "Ambiente excluído | Bloco A · Recepção",
    ]);
  });

  it("o mesmo ambiente não entra duas vezes (maiúsculas, acento, espaços; setor vazio = sem setor), nem ao editar", async () => {
    const id = await plano();
    await criar(id);
    const sala = await criar(id, { nome: "Sala de reunião", setor: null });
    expect(await erro(chamar("lista", "POST", { id, corpo: { nome: "RECEPCAO", setor: "bloco  á" } }))).toBe("409 Este ambiente já está no plano. Escolha outro.");
    expect(await erro(chamar("lista", "POST", { id, corpo: { nome: "sala de reuniao", setor: "" } }))).toBe("409 Este ambiente já está no plano. Escolha outro.");
    expect(await erro(chamar("um", "PUT", { id, amb: sala.id, corpo: { nome: "Recepção", setor: "Bloco A" } }))).toBe("409 Este ambiente já está no plano. Escolha outro.");
    // Editar o próprio (só a caixa do nome) não é repetir; noutro setor é outro ambiente
    expect((await chamar("um", "PUT", { id, amb: sala.id, corpo: { nome: "SALA DE REUNIÃO" } })).status).toBe(200);
    await criar(id, { nome: "Recepção", setor: "Bloco B" });
    expect(await prisma.pmocAmbiente.count({ where: { pmocId: id } })).toBe(3);
  });

  it("valida o pedido: nome obrigatório, números não negativos, ocupante inteiro", async () => {
    const id = await plano();
    expect(await erro(chamar("lista", "POST", { id, corpo: { nome: " " } }))).toBe("400 Informe o nome do ambiente.");
    expect(await erro(chamar("lista", "POST", { id, corpo: { nome: "Sala", areaM2: -2 } }))).toBe("400 Área: não pode ser negativa. Informe zero ou mais.");
    expect(await erro(chamar("lista", "POST", { id, corpo: { nome: "Sala", ocupantesFlutuantes: 1.5 } }))).toBe("400 Ocupantes flutuantes: número inteiro.");
    expect(await prisma.pmocAmbiente.count()).toBe(0);
  });

  it("INCLUIR SUGERIDOS: um por par setor + localização dos equipamentos cobertos, sem área e sem repetir", async () => {
    const id = await plano();
    await criar(id, { nome: "sala de reuniao" }); // já cadastrado com outra escrita
    const r = await chamar("lista", "POST", { id, corpo: { sugeridos: true } });
    expect(r.status).toBe(200);
    expect(r.json.incluidos).toBe(1); // q1 e q2 são o mesmo ambiente; q4 está inativo
    expect(r.json.ambientes.map((x: any) => [x.setor, x.nome, x.areaM2])).toEqual([["", "sala de reuniao", null], ["Bloco A", "Recepção", null]]);
    const de_novo = await chamar("lista", "POST", { id, corpo: { sugeridos: true } });
    expect([de_novo.status, de_novo.json.incluidos, de_novo.json.ambientes.length]).toEqual([200, 0, 2]);
    expect((await historico(id)).filter((h: string) => h.startsWith("Ambientes incluídos"))).toEqual(["Ambientes incluídos pelos equipamentos | Bloco A · Recepção"]);
  });

  it("plano publicado aceita mudança; inativo não; o que não existe é 404", async () => {
    const id = await plano();
    const a = await criar(id);
    await prisma.pmoc.update({ where: { id }, data: { ativo: false } });
    const inativo = "409 PMOC inativo: reative antes de editar.";
    expect(await erro(chamar("lista", "POST", { id, corpo: { nome: "Copa" } }))).toBe(inativo);
    expect(await erro(chamar("lista", "POST", { id, corpo: { sugeridos: true } }))).toBe(inativo);
    expect(await erro(chamar("um", "PUT", { id, amb: a.id, corpo: { nome: "Copa" } }))).toBe(inativo);
    expect(await erro(chamar("um", "DELETE", { id, amb: a.id }))).toBe(inativo);
    expect((await chamar("lista", "GET", { id })).json.ambientes).toHaveLength(1); // ver continua
    expect(await erro(chamar("lista", "GET", { id: "nao-existe" }))).toBe("404 PMOC não encontrado. Atualize a página.");
    expect(await erro(chamar("lista", "POST", { id: "nao-existe", corpo: { nome: "Copa" } }))).toBe("404 PMOC não encontrado. Atualize a página.");
  });

  it("cada empresa só vê e muda os seus; o ambiente de outro plano não é alcançado por este", async () => {
    const id = await plano();
    const a = await criar(id);
    const outro = await plano({}, "e2");
    como(permissoesTotais(), "e2");
    const b = await criar(outro, { nome: "Galpão" });
    expect(await erro(chamar("lista", "GET", { id }))).toBe("404 PMOC não encontrado. Atualize a página.");
    expect(await erro(chamar("lista", "POST", { id, corpo: { nome: "Invasão" } }))).toBe("404 PMOC não encontrado. Atualize a página.");
    expect(await erro(chamar("lista", "POST", { id, corpo: { sugeridos: true } }))).toBe("404 PMOC não encontrado. Atualize a página.");
    expect(await erro(chamar("um", "PUT", { id, amb: a.id, corpo: { nome: "Invasão" } }))).toBe("404 PMOC não encontrado. Atualize a página.");
    expect(await erro(chamar("um", "DELETE", { id, amb: a.id }))).toBe("404 PMOC não encontrado. Atualize a página.");
    // O próprio plano não alcança o ambiente do outro pelo id
    expect(await erro(chamar("um", "DELETE", { id: outro, amb: a.id }))).toBe("404 Ambiente não encontrado. Atualize a página.");
    como();
    expect(await erro(chamar("um", "PUT", { id, amb: b.id, corpo: { nome: "Invasão" } }))).toBe("404 Ambiente não encontrado. Atualize a página.");
    expect((await prisma.pmocAmbiente.findUnique({ where: { id: a.id } })).nome).toBe("Recepção");
    expect((await prisma.pmocAmbiente.findUnique({ where: { id: b.id } })).empresaId).toBe("e2");
  });

  it("permissões: visualizar lista; só editar muda", async () => {
    const id = await plano();
    const a = await criar(id);
    comPmoc(["visualizar"]);
    expect((await chamar("lista", "GET", { id })).status).toBe(200);
    expect([
      (await chamar("lista", "POST", { id, corpo: { nome: "Copa" } })).status, (await chamar("lista", "POST", { id, corpo: { sugeridos: true } })).status,
      (await chamar("um", "PUT", { id, amb: a.id, corpo: { nome: "Copa" } })).status, (await chamar("um", "DELETE", { id, amb: a.id })).status,
    ]).toEqual([403, 403, 403, 403]);
    comPmoc(["visualizar", "criar", "excluir"]);
    expect((await chamar("um", "DELETE", { id, amb: a.id })).status).toBe(403);
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await chamar("lista", "GET", { id })).status).toBe(403);
    comPmoc(["visualizar", "editar"]);
    expect((await chamar("um", "DELETE", { id, amb: a.id })).status).toBe(200);
  });

  it("apagar o plano apaga os ambientes dele (os do outro plano ficam)", async () => {
    const id = await plano(), outro = await plano({ nome: "Outro plano" });
    await criar(id); await criar(outro);
    await prisma.pmoc.delete({ where: { id } });
    expect((await prisma.pmocAmbiente.findMany({ select: { pmocId: true } })).map((x: any) => x.pmocId)).toEqual([outro]);
  });

  it("o documento traz a relação com os equipamentos e a capacidade instalada (calculada, não gravada)", async () => {
    const id = await plano();
    await criar(id, { ...RECEPCAO, areaEstimada: true });
    const r = await chamar("documento", "GET", { id });
    expect(r.status).toBe(200);
    const texto = await textoDoPdf(r.bytes!);
    for (const t of ["3. Relação dos ambientes climatizados", "Recepção", "AC-001, AC-002", "36.000", "42,5*", "* Área estimada.", "4. Cronograma de manutenção"]) expect(texto, t).toContain(t);
  });
});
