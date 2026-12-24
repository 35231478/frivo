/**
 * Ao mesmo tempo, despesa de campo, comissão e folha (PostgreSQL real e rotas reais): 2, 5 e 20 pedidos
 * juntos. O resultado é um só; quem chega depois recebe a frase, nunca erro interno.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/ao-mesmo-tempo-folha-pg
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { chamar, juntos, JUNTOS, prepararBanco, soUmValeu, type Resposta } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_amt_folha_${process.pid}`;
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

describe.skipIf(!URL_PG)("Ao mesmo tempo: despesa de campo, comissão e folha (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const HOJE = chaveHojeBR();
  const semErroInterno = (rs: Resposta[]) => expect(rs.filter((r) => r.status >= 500).map((r) => r.json), "nenhum erro interno").toEqual([]);
  const como = (quem: "u1" | "uT") => {
    sessao.atual = { user: { id: quem, name: quem === "u1" ? "Ana Souza" : "João Lima", email: `${quem}@x.com`, empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: quem === "uT" ? "t1" : null } };
  };

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", controlarEstoqueVeiculo: true, comissaoQuando: "APROVACAO" } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "u1@x.com", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João Lima", email: "uT@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Lima", cpf: "1", telefone: "1", email: "uT@x.com", salario: 3000 } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" } });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "PESSOA", usuarioId: "u1", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5 } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Peças Sul" } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", padrao: true } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  describe.each(JUNTOS)("%i pedidos juntos", (N) => {
    it("aprovar despesa de campo: uma conta a pagar", async () => {
      como("u1");
      const d = await prisma.despesaCampo.create({ data: { empresaId: "e1", clientId: randomUUID(), tecnicoId: "t1", usuarioId: "uT", categoria: "PEDAGIO", valor: 30, data: new Date(`${HOJE}T00:00:00Z`), pagamento: "EMPRESA", contaBancariaId: "cb1", status: "PENDENTE" } });
      soUmValeu(await juntos(N, () => chamar("despesas-campo/[id]/aprovar", "POST", { id: d.id }, { contaBancariaId: "cb1" })));
    });
    it("aprovar em lote e aprovar uma a uma: uma conta por despesa", async () => {
      como("u1"); n++; const ids: string[] = [];
      for (let i = 0; i < 3; i++) ids.push((await prisma.despesaCampo.create({ data: { empresaId: "e1", clientId: randomUUID(), tecnicoId: "t1", usuarioId: "uT", categoria: "PEDAGIO", descricao: `despesa-${n}-${i}`, valor: 30 + i, data: new Date(`${HOJE}T00:00:00Z`), pagamento: "EMPRESA", contaBancariaId: "cb1", status: "PENDENTE" } })).id);
      semErroInterno(await juntos(N, (i) => i % 2 ? chamar("despesas-campo/[id]/aprovar", "POST", { id: ids[i % 3] }, { contaBancariaId: "cb1" }) : chamar("despesas-campo/lote", "POST", {}, { acao: "aprovar", ids })));
      const ds = await prisma.despesaCampo.findMany({ where: { id: { in: ids }, status: "APROVADA" }, select: { contaPagarId: true } });
      expect(ds.length).toBeGreaterThan(0);
      expect(new Set(ds.map((d: any) => d.contaPagarId)).size).toBe(ds.length);
      expect(await prisma.contaPagar.count({ where: { descricao: { contains: `despesa-${n}-` } } })).toBe(ds.length);
    });
    it("fechar a comissão do mês: um fechamento e uma conta por pessoa", async () => {
      como("u1");
      const competencia = `2026-0${3 + JUNTOS.indexOf(N)}`;
      const { gerarComissoesDoOrcamento } = await import("@/lib/comissoes/servidor");
      const o = await prisma.orcamento.create({ data: { empresaId: "e1", codigo: `ORC-${++n}`, nome: "Venda", clienteId: "c1", criadoPorId: "u1", vendedorId: "u1", status: "APROVADO", tokenPublico: `tok-${n}`, totalGeral: 1000, servicos: { create: [{ descricao: "Serviço", quantidade: 1, valorUnitario: 1000, valorTotal: 1000 }] } } });
      await gerarComissoesDoOrcamento("e1", o.id, new Date(`${competencia}-05T15:00:00Z`));
      await prisma.comissao.updateMany({ where: { orcamentoId: o.id }, data: { criadoEm: new Date(`${competencia}-05T15:00:00Z`) } });
      const rs = await juntos(N, () => chamar("desempenho/fechamentos", "POST", {}, { competencia, ciente: true }));
      soUmValeu(rs);
      expect(await prisma.desempenhoFechamento.count({ where: { competencia } })).toBe(1);
    });
    it("fechar o mês da folha: um fechamento, sem erro", async () => {
      como("u1");
      const rs = await juntos(N, () => chamar("folha/fechar-mes", "POST", {}, { competencia: HOJE.slice(0, 7) }));
      semErroInterno(rs);
      expect(await prisma.folhaSnapshot.count({ where: { competencia: HOJE.slice(0, 7) } })).toBe(1);
    });
  });
});
