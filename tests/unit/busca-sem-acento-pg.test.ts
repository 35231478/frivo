/**
 * Caçada 27ª volta: a pesquisa das listas ignora acento (`ignorarAcento`), no PostgreSQL de verdade. "manutencao" acha
 * "Manutenção", no texto da própria conta e no nome do cliente ou do fornecedor ligado, só na empresa de quem pesquisa.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const banco = bancoDeTeste("teste_sem_acento");
const E = "emp-sem-acento", OUTRA = "emp-sem-acento-2";

describe.skipIf(!URL_PG)("pesquisa sem acento nas listas (PostgreSQL)", () => {
  let db: typeof import("@/lib/prisma").prisma;
  let ignorarAcento: typeof import("@/lib/busca-sem-acento").ignorarAcento;
  let f: typeof import("@/lib/listas/filtros");
  const TUDO = { gte: null, lt: null } as never;

  beforeAll(async () => {
    db = await banco.subir();
    ({ ignorarAcento } = await import("@/lib/busca-sem-acento"));
    f = await import("@/lib/listas/filtros");
    for (const [id, nome] of [[E, "Sem Acento"], [OUTRA, "Outra"]]) await db.empresa.create({ data: { id, nome, cnpj: id, email: `${id}@ficticio.test` } as never });
    await db.cliente.create({ data: { id: "sa-c1", empresaId: E, nome: "João Climatização Ltda" } as never });
    await db.cliente.create({ data: { id: "sa-c2", empresaId: E, nome: "MANUTENCAO SA", nomeFantasia: "100%_frio" } as never });
    await db.cliente.create({ data: { id: "sa-c3", empresaId: OUTRA, nome: "João da Outra" } as never });
    const conta = (id: string, clienteId: string, descricao: string, empresaId = E) => db.contaReceber.create({
      data: { id, empresaId, clienteId, numero: id, descricao, valor: 10, status: "A_RECEBER", dataVencimento: new Date("2026-12-10") } as never,
    });
    await conta("sa-r1", "sa-c1", "Instalação de split");
    await conta("sa-r2", "sa-c2", "Manutenção preventiva");
    await conta("sa-r3", "sa-c2", "Taxa de 50% agora");
    await conta("sa-r4", "sa-c3", "Instalação de split", OUTRA);
    await db.fornecedor.create({ data: { id: "sa-f1", empresaId: E, nome: "Peças Araújo" } as never });
    await db.contaPagar.create({ data: { id: "sa-p1", empresaId: E, numero: "sa-p1", descricao: "Água e luz", fornecedor: "Peças Araújo", fornecedorId: "sa-f1", valorTotal: 5, saldoRestante: 5, status: "PENDENTE", dataVencimento: new Date("2026-12-10") } as never });
  }, 180_000);
  afterAll(() => banco.descer());

  const receber = async (q: string, empresaId = E) =>
    (await db.contaReceber.findMany({ where: await ignorarAcento("ContaReceber", empresaId, f.whereListaReceber(empresaId, { q }, TUDO)) as never, select: { id: true }, orderBy: { id: "asc" } })).map((c) => c.id);

  it("acha pela descrição e pelo cliente, com o acento digitado ou não", async () => {
    expect(await receber("instalacao")).toEqual(["sa-r1"]);
    expect(await receber("INSTALAÇÃO")).toEqual(["sa-r1"]);
    expect(await receber("joao")).toEqual(["sa-r1"]);
    // a descrição "Manutenção" da r2 e o cliente "MANUTENCAO SA" das duas
    expect(await receber("manutenção")).toEqual(["sa-r2", "sa-r3"]);
    expect(await receber("climatizacao ltda")).toEqual(["sa-r1"]);
    expect(await receber("nada disso")).toEqual([]);
  });

  it("não mistura empresas e mantém % e _ como texto", async () => {
    expect(await receber("joao", OUTRA)).toEqual(["sa-r4"]);
    expect(await receber("50% a")).toEqual(["sa-r3"]);
    expect(await receber("%_f")).toEqual(["sa-r2", "sa-r3"]);
  });

  it("contas a pagar: descrição, fornecedor do cadastro e o nome gravado", async () => {
    const pagar = async (q: string) =>
      (await db.contaPagar.findMany({ where: await ignorarAcento("ContaPagar", E, f.whereListaPagar(E, { fornecedor: q }, TUDO)) as never, select: { id: true } })).map((c) => c.id);
    expect(await pagar("agua")).toEqual(["sa-p1"]);
    expect(await pagar("pecas araujo")).toEqual(["sa-p1"]);
    expect(await pagar("telefone")).toEqual([]);
  });

  it("compras: a descrição do item, que não tem a empresa na própria tabela", async () => {
    await db.usuario.create({ data: { id: "sa-u1", empresaId: E, nome: "Ana", email: "ana@sem-acento.test", senha: "x" } as never });
    await db.pedidoCompraInterno.create({
      data: { id: "sa-pc1", empresaId: E, solicitanteId: "sa-u1", numero: "PC-1", motivo: "x", itens: { create: [{ descricao: "Tubulação de cobre", quantidade: 1, unidade: "m" }] } } as never,
    });
    const compras = async (q: string, e = E) =>
      (await db.pedidoCompraInterno.findMany({ where: await ignorarAcento("PedidoCompraInterno", e, f.wherePedidosCompra(e, { q })) as never, select: { id: true } })).map((c) => c.id);
    expect(await compras("tubulacao")).toEqual(["sa-pc1"]);
    expect(await compras("tubulacao", OUTRA)).toEqual([]);
  });

  it("velocidade (24/12): a expressão regular acha as mesmas linhas e a mesma forma gravada que o translate achava", async () => {
    const { padraoSemAcento, tirarAcento } = await import("@/lib/busca-sem-acento");
    const COM = "áàâãäéèêëíìîïóòôõöúùûüçñ", SEM = "aaaaaeeeeiiiiooooouuuucn";
    const textos = ["Manutenção preventiva", "MANUTENÇÃO", "manutencao", "Ação + reação (2x)", "50% [frio]", "a.b*c?d", "Água\\Luz", "R$ 10^3 {ç}", "Peça|troca", "joão e JOAO", "", "ñandu", "linha 1\nlinha 2 ã", "a_b-c", "É"];
    const termos = ["manutencao", "ação", "acao + reacao (", "50% [f", "a.b", "a*c", "b*c?", "agua\\l", "$ 10^", "{c}", "peca|t", "|", "joao", "a", "ar", "nandu", "1\nlinha", "a_b-", "e", "]", "zz"];
    for (const termo of termos) {
      const alvo = tirarAcento(termo);
      const [r] = await db.$queryRaw<{ antes: string[]; agora: string[] }[]>`
        SELECT array_agg(CASE WHEN position(${alvo} in s) > 0 THEN substring(m from position(${alvo} in s) for ${alvo.length}::int) END ORDER BY n) AS antes,
               array_agg(CASE WHEN m ~ ${padraoSemAcento(alvo)} THEN substring(m from ${padraoSemAcento(alvo)}::text) END ORDER BY n) AS agora
          FROM (SELECT n, lower(t) AS m, translate(lower(t), ${COM}, ${SEM}) AS s FROM unnest(${textos}::text[]) WITH ORDINALITY AS x(t, n)) y`;
      expect(r.agora, termo).toEqual(r.antes);
    }
  });

  it("filtro sem pesquisa volta igual, e o resto do filtro continua valendo junto", async () => {
    const w = { empresaId: E, status: "APROVADO", AND: [{ criadoEm: { gte: new Date(0) } }] };
    expect(await ignorarAcento("Orcamento", E, w)).toEqual(w);
    const comTudo = await ignorarAcento("Cliente", E, { empresaId: E, ativo: true, nome: { contains: "joao", mode: "insensitive" }, NOT: { nome: { contains: "climatizacao", mode: "insensitive" } } });
    expect(await db.cliente.count({ where: comTudo as never })).toBe(0);
    expect(comTudo).toMatchObject({ empresaId: E, ativo: true });
  });
});
