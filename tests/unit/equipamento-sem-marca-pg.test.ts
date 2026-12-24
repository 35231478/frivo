/**
 * Os primeiros 30 minutos: o primeiro equipamento entra só com o tipo. Marca e modelo podem esperar a visita, como no app
 * do técnico; quem não manda os campos não apaga o que está gravado.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { equipamentoSchema } from "@/lib/validations";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { EQUIPAMENTO } from "@/components/cadastro-rapido/definicoes";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe("equipamento sem marca e modelo", () => {
  it("o cadastro rápido só pede o tipo (e o local, quando a tela não sabe)", () => {
    expect(EQUIPAMENTO.campos().filter((c) => c.obrigatorio).map((c) => c.nome)).toEqual(["tipo"]);
    expect(EQUIPAMENTO.campos([{ value: "u", label: "U" }]).filter((c) => c.obrigatorio).map((c) => c.nome)).toEqual(["unidadeId", "tipo"]);
  });
  it("sem marca nem modelo, o nome é o tipo", () => {
    expect(equipamentoSchema.safeParse({ unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT" }).success).toBe(true);
    expect(nomeDoEquipamento({ tipo: "AR_CONDICIONADO_SPLIT", nome: null, marca: "", modelo: "" } as any)).toMatch(/split/i);
  });
});

const banco = bancoComDuasEmpresas("teste_eqp_sem_marca");
describe.skipIf(!URL_PG)("equipamento sem marca e modelo: gravação", () => {
  beforeAll(() => banco.subir(), 180_000);
  afterAll(() => banco.descer());
  const req = (corpo: unknown) => new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });

  it("cria com marca e modelo vazios; salvar sem mandar os campos não apaga a marca gravada", async () => {
    entrar(sessao, "a", "administrador");
    const { POST } = await import("@/app/api/equipamentos/route");
    const { PUT } = await import("@/app/api/equipamentos/[id]/route");
    const unidadeId = daEmpresa("a", "Unidade");
    const r: Response = await POST(req({ unidadeId, tipo: "AR_CONDICIONADO_SPLIT" }));
    expect(r.status).toBe(201);
    const eq = await r.json();
    expect(eq).toMatchObject({ marca: "", modelo: "" });
    await banco.prisma.equipamento.update({ where: { id: eq.id }, data: { marca: "Frescor" } });
    const s: Response = await PUT(req({ unidadeId, tipo: "AR_CONDICIONADO_SPLIT" }), { params: Promise.resolve({ id: eq.id }) });
    expect(s.status).toBe(200);
    expect(await banco.prisma.equipamento.findUnique({ where: { id: eq.id } })).toMatchObject({ marca: "Frescor" });
  });
});
