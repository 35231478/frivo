/**
 * Contratos item 4 (a lista, como no CA e no Field) com o Prisma real num PostgreSQL real. Dados fictícios.
 *  - os cartões do alto: quantidade e soma (equivalente por mês) de Encerrados, Vencidos, Próximos do término, Ativos
 *    e Todos (sem os cancelados), só da empresa de quem está logado;
 *  - o Próximo vencimento: a cobrança em aberto mais antiga do contrato (recebida e cancelada ficam de fora);
 *  - "hoje" sai do servidor (o Restam e o progresso não dependem do relógio do navegador).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contratos-lista-item4-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

type Cartao = { q: number; v: number };
async function abrirLista(sp: Record<string, string> = {}) {
  const { default: Pagina } = await import("@/app/(dashboard)/contratos/page");
  const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
  const el: any = await Pagina({ searchParams: Promise.resolve(sp) });
  const lista = [el.props.children].flat(3).find((f: any) => f?.type === ContratosListaClient);
  if (!lista) throw new Error("A página não entregou a lista de contratos");
  return lista.props as {
    contratos: { id: string; proximoVencimento: { id: string; data: string; valor: number } | null }[];
    resumo: { cartoes: Record<"encerrados" | "vencidos" | "vencendo" | "ativos" | "todos", Cartao> };
    hoje: string;
  };
}

describe.skipIf(!URL_PG)("Contratos item 4: cartões e próximo vencimento (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_contratos_item4");
  let prisma: any;
  const dia = (d: number) => hojeDiaCivil(new Date(), d);

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" },
    ] });
    const ct = (id: string, empresaId: string, status: string, dataFim: Date | null, valorMensal: number, periodicidade = "MENSAL") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA",
      status, valorMensal, periodicidade, dataInicio: dia(-300), dataFim,
    });
    await prisma.contrato.createMany({ data: [
      ct("ct-ativo", "e1", "ATIVO", dia(200), 1000),
      ct("ct-trimestral", "e1", "ATIVO", null, 900, "TRIMESTRAL"), // R$ 300/mês
      ct("ct-vencendo", "e1", "ATIVO", dia(20), 400),
      ct("ct-vencido", "e1", "ATIVO", dia(-1), 250),
      ct("ct-encerrado", "e1", "ENCERRADO", dia(-30), 700),
      ct("ct-suspenso", "e1", "SUSPENSO", dia(100), 50),
      ct("ct-cancelado", "e1", "CANCELADO", dia(100), 9000),
      ct("ct-vizinha", "e2", "ATIVO", dia(20), 5000),
    ] });
    // ct-ativo: uma recebida (antiga), uma cancelada (mais antiga ainda), uma atrasada e uma prevista
    const cr = (id: string, contratoId: string, status: string, venc: Date, valor: number, empresaId = "e1") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", contratoId, numero: id.toUpperCase(), descricao: "Mensalidade",
      valor, status, dataVencimento: venc,
    });
    await prisma.contaReceber.createMany({ data: [
      cr("cr-cancelada", "ct-ativo", "CANCELADO", dia(-90), 1000),
      cr("cr-recebida", "ct-ativo", "RECEBIDO", dia(-60), 1000),
      cr("cr-atrasada", "ct-ativo", "ATRASADO", dia(-5), 1000),
      cr("cr-prevista", "ct-ativo", "PREVISTO", dia(25), 1000),
      cr("cr-tri", "ct-trimestral", "PREVISTO", dia(40), 900),
      cr("cr-tri-receber", "ct-trimestral", "A_RECEBER", dia(10), 900),
    ] });
  }, 180_000);
  afterAll(() => banco.descer());

  it("cartões: quantidade e soma por mês de cada situação, sem os cancelados e sem a vizinha", async () => {
    logarComo(sessao);
    const { resumo, hoje } = await abrirLista();
    expect(hoje).toBe(chaveDiaCivil(dia(0)));
    expect(resumo.cartoes).toEqual({
      encerrados: { q: 1, v: 700 },
      vencidos: { q: 1, v: 250 },
      vencendo: { q: 1, v: 400 },
      ativos: { q: 4, v: 1950 }, // 1000 + 300 + 400 + 250
      todos: { q: 6, v: 2700 }, // ativos + encerrado 700 + suspenso 50
    });
    // os cartões são da empresa inteira: um filtro não mexe neles
    const { resumo: comFiltro } = await abrirLista({ status: "ENCERRADO" });
    expect(comFiltro.cartoes).toEqual(resumo.cartoes);
  });

  it("próximo vencimento: a cobrança em aberto mais antiga (a atrasada antes da prevista); sem cobrança, nada", async () => {
    logarComo(sessao);
    const { contratos } = await abrirLista();
    const pv = (id: string) => contratos.find((c) => c.id === id)!.proximoVencimento;
    expect(pv("ct-ativo")).toMatchObject({ id: "cr-atrasada", valor: 1000 });
    expect(pv("ct-ativo")!.data.slice(0, 10)).toBe(chaveDiaCivil(dia(-5)));
    expect(pv("ct-trimestral")).toMatchObject({ id: "cr-tri-receber", valor: 900 });
    expect(pv("ct-vencendo")).toBeNull();
  });
});
