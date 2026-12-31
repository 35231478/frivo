/**
 * Movimentações de estoque: a coluna Valor soma o Resumo por tipo. PostgreSQL real, empresa fictícia, conta feita à mão.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/estoque-estorno-sinal-pg
 *
 *   entrada 10 × 13,20 = 132,00 · entrada 5 × 40,00 = 200,00
 *   saída 8 × 13,20 = 105,60 · estorno de 1 × 13,20 = -13,20 · saída 2 × 40,00 = 80,00 → saídas 172,40 (e não 198,80)
 *   separação 3 × 13,20 = 39,60 · sobra devolvida 2 × 13,20 = 26,40
 *   ajuste do filtro de 3 para 2 × 40,00 = -40,00
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { lerCsv } from "@/lib/folha/planilha";
import { bancoDeTeste, logarComo, URL_PG } from "../util/modulos-pg";
import { NextRequest } from "next/server";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 120_000 });
const banco = bancoDeTeste("teste_estorno_sinal");
const num = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));
const soma = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100;

describe.skipIf(!URL_PG)("Movimentações de estoque: o estorno desconta na coluna Valor (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    prisma = await banco.subir();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-20T15:00:00Z"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", email: "e1@ficticio.test", cnpj: "12345678000190" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Admin", email: "a@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.categoriaProduto.create({ data: { id: "cano", empresaId: "e1", nome: "Tubulação" } });
    await prisma.produto.createMany({ data: [
      { id: "tubo", empresaId: "e1", codigo: 1, nome: "Tubo", unidade: "m", controlaEstoque: true, uso: "MATERIAL", categoriaProdutoId: "cano" },
      { id: "filtro", empresaId: "e1", codigo: 2, nome: "Filtro", unidade: "un", controlaEstoque: true, uso: "PECA" },
    ] });
    const { movimentar } = await import("@/lib/estoque/servidor");
    let minuto = 0;
    const mover = async (produtoId: string, operacao: string, valor: number, extra: object = {}) => {
      const quando = new Date(Date.UTC(2027, 0, 10, 12, minuto++));
      const r: any = await movimentar({ empresaId: "e1", produtoId, operacao, valor, usuarioId: "uA", ...extra } as any);
      await prisma.movimentacaoEstoque.update({ where: { id: r.movimentacao.id }, data: { data: quando, criadoEm: quando } });
    };
    await mover("tubo", "ENTRADA", 10, { custoUnitario: 13.2 });
    await mover("filtro", "ENTRADA", 5, { custoUnitario: 40 });
    await mover("tubo", "SAIDA", 8, { refId: "os1" });
    await mover("tubo", "ESTORNO_SAIDA", 1, { refId: "os1" });
    await mover("filtro", "SAIDA", 2);
    await mover("tubo", "RESERVA", 3, { refId: "os2" });
    await mover("tubo", "DEVOLUCAO", 2, { refId: "os2" });
    await mover("filtro", "AJUSTE", 2);
    logarComo(sessao, { empresaId: "e1", id: "uA" });
  }, 200_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  const ESPERADO = { Entrada: 332, Saída: 172.4, Separação: 39.6, Devolução: 26.4, Ajuste: -40 };

  it("na tela, cada tipo soma o cartão dele, e o estorno aparece negativo", async () => {
    const { movimentacoesDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    const { LABEL_TIPO_EXTRATO } = await import("@/lib/estoque/regras");
    const r = await movimentacoesDaEmpresa("e1", { mes: "2027-01" }, { comCusto: true } as any);
    const porTipo = (rotulo: string) => soma(r.linhas.filter((l) => LABEL_TIPO_EXTRATO[l.tipo] === rotulo).map((l) => l.valor ?? 0));
    for (const [rotulo, valor] of Object.entries(ESPERADO)) {
      expect([rotulo, porTipo(rotulo)]).toEqual([rotulo, valor]);
      expect([rotulo, r.resumo.find((x) => x.rotulo === rotulo)?.valor]).toEqual([rotulo, valor]);
    }
    expect(r.linhas.find((l) => l.tipo === "SAIDA" && l.quantidade > 0)?.valor).toBe(-13.2);
  });

  it("na planilha, a coluna Valor soma o Resumo por tipo", async () => {
    const { GET } = await import("@/app/api/estoque/relatorios/movimentacoes/route");
    const res: Response = await (GET as any)(new NextRequest("http://localhost/x?mes=2027-01&formato=csv"));
    const linhas = lerCsv(await res.text());
    const cab = linhas.findIndex((l) => l.includes("Saldo depois")), tipo = linhas[cab].indexOf("Tipo"), valor = linhas[cab].indexOf("Valor");
    for (const [rotulo, v] of Object.entries(ESPERADO)) {
      expect([rotulo, soma(linhas.slice(cab + 1).filter((l) => l.length === linhas[cab].length && l[tipo] === rotulo).map((l) => num(String(l[valor]))))]).toEqual([rotulo, v]);
    }
  });

  it("a Posição de estoque exportada escreve a categoria e o uso do filtro", async () => {
    const { GET } = await import("@/app/api/relatorios/tabela/[id]/route");
    const csv = async (q: string) => (await (GET as any)(new NextRequest(`http://localhost/x?formato=csv&${q}`), { params: Promise.resolve({ id: "posicao-estoque" }) }) as Response).text();
    const a = await csv("categoria=cano&uso=MATERIAL");
    expect(a).toContain("Categoria: Tubulação");
    expect(a).toContain("Uso: Material");
    expect(a).not.toContain("Filtro;");
    expect(await csv("categoria=sem")).toContain("Categoria: Sem categoria");
    expect(await csv("")).not.toMatch(/Categoria:|Uso:/);
  });
});
