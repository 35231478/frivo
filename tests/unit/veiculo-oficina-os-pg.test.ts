/**
 * O veículo na oficina (ou inativo) com OS marcada: a ficha diz quais são. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/veiculo-oficina-os-pg --maxWorkers=1
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";
import { AvisoOsMarcadas } from "@/components/veiculos/aviso-os-marcadas";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("o aviso na ficha", () => {
  const os = (n: number) => ({ osId: `o${n}`, numero: `OS-${n}`, dia: "2026-12-28" });
  const html = (l: ReturnType<typeof os>[]) => renderToStaticMarkup(createElement(AvisoOsMarcadas, { ordens: l }));
  it("sem OS, nada; com OS, o número, o dia e o link de cada uma; acima de cinco, quantas faltam", () => {
    expect(html([])).toBe("");
    expect(texto(html([os(1)]))).toBe("1 OS marcada com este veículo. Troque o veículo na OS. OS-1 (28/12)");
    expect(html([os(1)])).toContain('href="/ordens/o1"');
    expect(texto(html([1, 2, 3, 4, 5, 6, 7].map(os)))).toMatch(/^7 OS marcadas com este veículo\. .* OS-5 \(28\/12\) e mais 2$/);
  });
  it("com o botão que passa as de hoje em diante de uma vez, só as atrasadas e as sem data pedem a OS (#2181)", () => {
    const antes = { osId: "a", numero: "OS-A", dia: "2020-01-02" }, depois = { osId: "d", numero: "OS-D", dia: "2099-01-02" };
    const frase = (...l: (typeof antes)[]) => texto(renderToStaticMarkup(createElement(AvisoOsMarcadas, { ordens: l, passaJunto: true })));
    expect(frase(antes, depois)).toMatch(/^2 OS marcadas com este veículo\. Em 1 atrasada ou sem data, troque o veículo na OS\./);
    expect(frase(depois)).toMatch(/^1 OS marcada com este veículo\. OS-D/);
    expect(frase(antes)).toMatch(/^1 OS marcada com este veículo\. Troque o veículo na OS\./);
  });
});

describe.skipIf(!URL_PG)("as OS marcadas do veículo (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_veic_oficina");
  let db: any, marcadas: typeof import("@/lib/veiculos/os-marcadas-server").osMarcadasDoVeiculo;
  const admin = { id: "u1", role: "ADMIN", permissoes: permissoesTotais() };

  beforeAll(async () => {
    db = await banco.subir();
    marcadas = (await import("@/lib/veiculos/os-marcadas-server")).osMarcadasDoVeiculo;
    for (const e of ["e1", "e2"]) {
      await db.empresa.create({ data: { id: e, nome: `Clima ${e} (fictícia)`, cnpj: e === "e1" ? "12.345.678/0001-90" : "12.345.678/0002-70", email: `${e}@ficticio.test` } });
      await db.usuario.create({ data: { id: e === "e1" ? "u1" : "u2", empresaId: e, nome: "Ana", email: `ana-${e}@ficticio.test`, senha: "x" } });
      await db.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Hospital Fictício", cpfCnpj: e } });
    }
    await db.usuario.create({ data: { id: "u3", empresaId: "e1", nome: "Rui", email: "rui@ficticio.test", senha: "x" } });
    await db.veiculo.createMany({ data: [{ id: "v1", empresaId: "e1", placa: "FIC1A01", modelo: "Strada", status: "MANUTENCAO" }, { id: "v2", empresaId: "e1", placa: "FIC1A02", modelo: "Uno" }] });
    const os = async (id: string, extra: object, atividades: { d: string | null; v?: string; status?: string }[]) => {
      await db.ordemServico.create({ data: { id, empresaId: "e1", numero: id.toUpperCase(), clienteId: "c-e1", criadoPorId: "u1", descricao: "Serviço", ...extra } });
      for (const a of atividades) await db.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: id, titulo: "Visita", veiculoId: a.v ?? "v1", status: a.status ?? "AGENDADA", dataAgendada: a.d && new Date(`2026-12-${a.d}T09:00:00-03:00`) } });
    };
    await os("os-1", {}, [{ d: "30" }, { d: "28" }]); await os("os-2", { criadoPorId: "u3" }, [{ d: "29" }]); await os("os-3", {}, [{ d: null }]);
    await os("os-4", {}, [{ d: "28", status: "CONCLUIDA" }]); await os("os-5", { status: "CANCELADA" }, [{ d: "28" }]); await os("os-6", {}, [{ d: "28", v: "v2" }]);
  }, 180_000);
  afterAll(() => banco.descer());

  it("só as que faltam fazer, uma por OS, na ordem do dia", async () => {
    expect((await marcadas("e1", "v1", admin)).map((o) => [o.numero, o.dia])).toEqual([["OS-1", "2026-12-28"], ["OS-2", "2026-12-29"], ["OS-3", null]]);
    expect((await marcadas("e1", "v2", admin)).map((o) => o.numero)).toEqual(["OS-6"]);
  });

  it("outra empresa não vê; quem não vê OS, nenhuma; quem só vê as próprias, as dele", async () => {
    expect(await marcadas("e2", "v1", admin)).toEqual([]);
    expect(await marcadas("e1", "v1", { id: "u3", role: "OPERADOR", permissoes: montarPermissoes({ veiculos: ["visualizar"] } as any) })).toEqual([]);
    expect((await marcadas("e1", "v1", { id: "u3", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar", "verSoProprios"] } as any) })).map((o) => o.numero)).toEqual(["OS-2"]);
  });

  it("inativar o veículo diz quantas OS continuam com ele", async () => {
    const { impactoVeiculo } = await import("@/lib/inativacao-server");
    expect((await impactoVeiculo("v1", "e1"))!.avisos).toContain("3 OS marcadas continuam com este veículo: troque o veículo na OS.");
    expect((await impactoVeiculo("v2", "e1"))!.avisos).toContain("1 OS marcada continua com este veículo: troque o veículo na OS.");
  });

  it("vendido: inativar diz quais contas a pagar do veículo continuam em aberto", async () => {
    const { impactoVeiculo } = await import("@/lib/inativacao-server");
    const conta = (id: string, status: string, empresaId = "e1") => db.contaPagar.create({
      data: { id, empresaId, numero: `CP-${id}`, descricao: "Seguro", fornecedor: "Seguro", valorTotal: 2400, saldoRestante: 2400, dataVencimento: new Date("2027-01-20"), status: status as any },
    });
    for (const [id, status] of [["1", "PENDENTE"], ["2", "PAGO_TOTAL"], ["3", "CANCELADO"], ["4", "PAGO_PARCIAL"]]) await conta(id, status);
    await db.veiculoDocumento.createMany({ data: ["1", "2", "3"].map((c) => ({ veiculoId: "v2", tipo: "SEGURO" as const, nome: "Apólice", contaPagarId: c })) });
    const frase = async (v: string) => (await impactoVeiculo(v, "e1"))!.avisos.filter((a) => a.includes("Financeiro"));
    expect(await frase("v2")).toEqual(["1 conta a pagar deste veículo continua em aberto no Financeiro: CP-1."]);
    await db.veiculoManutencao.create({ data: { veiculoId: "v2", descricao: "Embreagem", dataRealizacao: new Date("2026-12-10"), contaPagarId: "4" } });
    expect(await frase("v2")).toEqual(["2 contas a pagar deste veículo continuam em aberto no Financeiro: CP-1, CP-4."]);
    expect(await frase("v1")).toEqual([]);
  });
});
