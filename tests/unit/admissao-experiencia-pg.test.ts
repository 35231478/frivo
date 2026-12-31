/** O fim da experiência no PostgreSQL real: quem entra na lista e o mesmo número no sino. */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, desligar, religarTudo } from "../util/modulos-pg";
import { hojeDiaCivil } from "@/lib/fuso";
import { permissoesTotais } from "@/lib/permissoes";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("fim da experiência (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_experiencia");
  let prisma: any, listar: typeof import("@/lib/admissao/experiencia-server").experienciasTerminando;
  /** Admitido há N dias (o dia da admissão é o 1º): hoje é o dia N + 1 */
  const ha = (n: number) => hojeDiaCivil(new Date(), -n);

  beforeAll(async () => {
    prisma = await banco.subir();
    ({ experienciasTerminando: listar } = await import("@/lib/admissao/experiencia-server"));
    await prisma.empresa.createMany({ data: ["e1", "e2"].map((id, i) => ({ id, nome: `Clima Teste ${i}`, cnpj: `${i}1111111000111`, email: `${id}@ficticio.test` })) });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cargo.create({ data: { id: "c1", empresaId: "e1", nome: "Motorista" } });
    const t = (id: string, dias: number | null, extra = {}, empresaId = "e1") => ({ id, empresaId, nome: `Pessoa ${id}`, cpf: `${id}`, email: `${id}@ficticio.test`, telefone: "11999990000", dataAdmissao: dias === null ? null : ha(dias), ...extra });
    await prisma.tecnico.createMany({ data: [
      t("hoje45", 44, { cargoId: "c1" }), t("em15", 29), t("em16", 28), t("ontem45", 45), t("em5de90", 84), t("passou90", 90), t("semdata", null),
      t("inativo", 44, { ativo: false, statusColaborador: "INATIVO" }), t("demitido", 44, { ativo: false, dataDemissao: ha(1) }), t("ferias", 40, { statusColaborador: "FERIAS" }),
      t("vizinho", 44, {}, "e2"),
    ] });
  }, 120_000);

  it("sem configuração gravada, vale 45 e 45; só os ativos da empresa, do mais perto ao mais longe", async () => {
    expect((await listar("e1")).map((x) => [x.id, x.periodo, x.faltam])).toEqual([["hoje45", "EXPERIENCIA", 0], ["ferias", "EXPERIENCIA", 4], ["em5de90", "PRORROGACAO", 5], ["em15", "EXPERIENCIA", 15]]);
    expect((await listar("e1"))[0].cargo).toBe("Motorista");
    expect((await listar("e2")).map((x) => x.id)).toEqual(["vizinho"]);
  });

  it("o sino conta os mesmos e some com o módulo desligado", async () => {
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const sino = async (admissoes = true) => (await contarSino({ empresaId: "e1", usuarioId: "u1", escopo: { admissoes } as any, filtroTecnico: {} as any, quem: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } as any })) as any;
    expect(await sino()).toMatchObject({ fimExperiencia: 4, fimExperienciaId: "em15-EXPERIENCIA" });
    expect((await sino(false)).fimExperiencia).toBe(0);
    await desligar(prisma, "e1", "admissao");
    expect((await sino()).fimExperiencia).toBe(0);
    await religarTudo(prisma);
  });

  it("os prazos da empresa mandam; experiência zero tira o painel", async () => {
    await prisma.admissaoConfig.create({ data: { empresaId: "e1", experienciaDias: 30, experienciaProrrogacaoDias: 0 } });
    expect((await listar("e1")).map((x) => [x.id, x.faltam])).toEqual([["em15", 0], ["em16", 1]]);
    await prisma.admissaoConfig.update({ where: { empresaId: "e1" }, data: { experienciaDias: 0 } });
    expect(await listar("e1")).toEqual([]);
  });
});
