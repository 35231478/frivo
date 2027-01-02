/**
 * PREÇO DE VENDA NO LOGIN DO APP (decisão da coordenação, 01/01/2027): o preço de produto e serviço fica no escritório. Com a
 * rota de verdade e PostgreSQL, nenhuma rota que lê o preço do cadastro o entrega ao login do app, nem com todas as
 * permissões ligadas no perfil dele. O administrador recebe o preço em cada uma (a prova não é vazia).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const a = (modelo: string) => daEmpresa("a", modelo);
const PRECO = /4321[.,]87/;
const ROTAS: [string, Record<string, string>, string?][] = [
  ["produtos", {}], ["produtos/[id]", { id: a("Produto") }], ["produtos/[id]/variacoes", { id: a("Produto") }],
  ["servicos", {}], ["servicos/[id]", { id: a("Servico") }], ["tabelas-preco/[id]", { id: a("TabelaPreco") }],
  ["cadastros/[entidade]", { entidade: "produtos" }], ["cadastros/[entidade]", { entidade: "servicos" }],
  ["cadastros/[entidade]/[id]", { entidade: "produtos", id: a("Produto") }], ["cadastros/[entidade]/[id]", { entidade: "servicos", id: a("Servico") }],
  ["cadastros/[entidade]/[id]", { entidade: "tabelas-preco", id: a("TabelaPreco") }],
  ["clientes/[id]/tabela-preco", { id: a("Cliente") }],
  ["orcamentos/form-dados", {}], ["orcamentos/[id]/ia/itens", { id: a("Orcamento") }],
  ["ordens/[id]/orcamento/catalogo", { id: a("OrdemServico") }, `?servicoId=${a("Servico")}`],
];

const banco = bancoComDuasEmpresas("teste_preco_app");
describe.skipIf(!URL_PG)("preço de venda no login do app", () => {
  beforeAll(async () => {
    await banco.subir();
    for (const t of ["produtos", "servicos"]) await banco.prisma.$executeRawUnsafe(`update ${t} set valor_padrao = 4321.87`);
    await banco.prisma.assinaturaFrivo.updateMany({ data: { situacao: "ISENTA" } });
    await banco.prisma.tabelaPrecoItem.updateMany({ data: { valorFixo: 4321.87, valorFinal: 4321.87 } });
  }, 180_000);
  afterAll(() => banco.descer());

  for (const [rota, params, busca] of ROTAS) {
    it(`/api/${rota} ${params.entidade ?? ""}`, async () => {
      entrar(sessao, "a", "administrador");
      const dono = await pedir(rota, "GET", { params, busca });
      expect([dono.status, PRECO.test(dono.texto)], dono.texto.slice(0, 200)).toEqual([200, true]);
      entrar(sessao, "a", "tecnico");
      expect((await pedir(rota, "GET", { params, busca })).texto).not.toMatch(PRECO);
      entrar(sessao, "a", "tecnico", permissoesTotais());
      expect((await pedir(rota, "GET", { params, busca })).texto, "com todas as permissões").not.toMatch(PRECO);
    }, 60_000);
  }
});
