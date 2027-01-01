/**
 * Importar da biblioteca de climatização: cria na empresa os serviços e produtos marcados, com tempo previsto, descrição e
 * materiais padrão. O conteúdo sai do código do servidor; o pedido só diz quais itens.
 *  - o que a empresa já tem (mesma origem ou mesmo nome) nunca é alterado nem criado de novo, nem o inativo;
 *  - nenhum preço, custo ou dado fiscal é preenchido;
 *  - tudo ou nada: uma transação só, com a trava da numeração (dois cliques não criam em dobro).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { codigosDeProdutos, codigosDeServicos } from "@/lib/cadastros/codigos-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { chaveSigla } from "@/lib/estoque/unidades-medida";
import { paraEstoque, usoDoProduto } from "@/lib/estoque/unidade-uso";
import {
  CATEGORIAS_SERVICO, jaNoCadastro, origemDoItem, PRODUTOS, produtoDaBiblioteca, produtosDosServicos, SERVICOS, servicoDaBiblioteca, type NoCadastro,
} from "@/lib/climatizacao/biblioteca";

type Db = Prisma.TransactionClient | typeof prisma;
const DO_SERVICO = { id: true, nome: true, ativo: true, origemBiblioteca: true } as const;
const DO_PRODUTO = { ...DO_SERVICO, unidade: true, unidadeUso: true, fatorUso: true, kit: { select: { id: true } } } as const;

const lerServicos = (empresaId: string, db: Db) => db.servico.findMany({ where: { empresaId }, select: DO_SERVICO, orderBy: { criadoEm: "asc" } });
const lerProdutos = (empresaId: string, db: Db) => db.produto.findMany({ where: { empresaId }, select: DO_PRODUTO, orderBy: { criadoEm: "asc" } });

export interface SituacaoBiblioteca { servicos: Record<string, NoCadastro["situacao"]>; produtos: Record<string, NoCadastro["situacao"]> }

/** O que a empresa já tem de cada item da biblioteca */
export async function situacaoDaBiblioteca(empresaId: string): Promise<SituacaoBiblioteca> {
  const [s, p] = await Promise.all([lerServicos(empresaId, prisma), lerProdutos(empresaId, prisma)]);
  const situacoes = (m: Map<string, NoCadastro>) => Object.fromEntries([...m].map(([id, c]) => [id, c.situacao]));
  return { servicos: situacoes(jaNoCadastro(SERVICOS, s)), produtos: situacoes(jaNoCadastro(PRODUTOS, p)) };
}

/** Por que o produto da empresa ficou fora dos materiais do serviço novo */
export type MotivoFora = "INATIVO" | "UNIDADE" | "KIT";
export interface ResultadoImportacaoBib {
  servicos: number; produtos: number;
  /** Marcados que a empresa já tinha: nada mudou neles */
  jaExistiam: number;
  foraDosMateriais: { nome: string; motivo: MotivoFora }[];
}

export async function importarDaBiblioteca(quem: { empresaId: string; usuarioId: string | null }, pedido: { servicos: readonly string[]; produtos: readonly string[] }): Promise<ResultadoImportacaoBib> {
  const { empresaId } = quem;
  return prisma.$transaction(async (tx) => {
    // As duas travas antes de ler: quem chega ao mesmo tempo espera e já encontra o que o primeiro criou
    await codigosDeProdutos(empresaId, 0, tx);
    await codigosDeServicos(empresaId, [], tx);
    const servicosAqui = jaNoCadastro(SERVICOS, await lerServicos(empresaId, tx));
    const produtosDaEmpresa = await lerProdutos(empresaId, tx);
    const produtosAqui = jaNoCadastro(PRODUTOS, produtosDaEmpresa);

    const servicos = [...new Set(pedido.servicos)].filter((id) => !servicosAqui.has(id)).map((id) => servicoDaBiblioteca(id)!);
    const marcados = new Set(pedido.produtos);
    const usados = new Set(produtosDosServicos(servicos.map((s) => s.id)));
    const produtos = PRODUTOS.filter((p) => (marcados.has(p.id) || usados.has(p.id)) && !produtosAqui.has(p.id));

    const codigos = await codigosDeProdutos(empresaId, produtos.length, tx);
    const criados = produtos.length ? await tx.produto.createManyAndReturn({
      data: produtos.map((p, i) => ({ empresaId, codigo: codigos[i], nome: p.nome, descricao: p.descricao ?? null, unidade: p.unidade, uso: p.uso, origemBiblioteca: origemDoItem(p.id) })),
      select: { id: true, codigo: true },
    }) : [];
    const porCodigo = new Map(criados.map((c) => [c.codigo, c.id]));
    const novoId = new Map(produtos.map((p, i) => [p.id, porCodigo.get(codigos[i])!]));

    const daEmpresa = new Map(produtosDaEmpresa.map((p) => [p.id, p]));
    const fora = new Map<string, MotivoFora>();
    /** O produto que entra nos materiais e a quantidade na unidade em que ELE é estocado; null = fica fora */
    const linha = (produtoBib: string, quantidade: number): { produtoId: string; quantidade: number } | null => {
      const novo = novoId.get(produtoBib);
      if (novo) return { produtoId: novo, quantidade };
      const p = daEmpresa.get(produtosAqui.get(produtoBib)!.id)!;
      if (!p.ativo) { fora.set(p.nome, "INATIVO"); return null; }
      if (p.kit) { fora.set(p.nome, "KIT"); return null; }
      const unidade = chaveSigla(produtoDaBiblioteca(produtoBib)!.unidade), uso = usoDoProduto(p);
      if (chaveSigla(p.unidade) === unidade) return { produtoId: p.id, quantidade };
      if (uso && chaveSigla(uso.unidadeUso) === unidade) return { produtoId: p.id, quantidade: paraEstoque(quantidade, uso.fator) };
      fora.set(p.nome, "UNIDADE");
      return null;
    };

    if (servicos.length) {
      const codigosS = await codigosDeServicos(empresaId, servicos.map((s) => s.nome), tx);
      const novos = await tx.servico.createManyAndReturn({
        data: servicos.map((s, i) => ({
          empresaId, codigo: codigosS[i], nome: s.nome, descricao: s.descricao, unidade: s.unidade, categoria: CATEGORIAS_SERVICO.find((c) => c.id === s.categoria)!.nome,
          horasPrevistas: s.horas, equipePessoas: s.pessoas, visitasPrevistas: s.unidade === "m" ? 0 : null, origemBiblioteca: origemDoItem(s.id),
        })),
        select: { id: true, codigo: true },
      });
      const idDoServico = new Map(novos.map((n) => [n.codigo, n.id]));
      const materiais = servicos.flatMap((s, i) => s.materiais.map((m) => linha(m.produto, m.quantidade)).filter((l) => l !== null)
        .map((l, ordem) => ({ ...l, ordem, servicoId: idDoServico.get(codigosS[i])! })));
      if (materiais.length) await tx.servicoMaterial.createMany({ data: materiais });
    }

    const pedidos = new Set(pedido.servicos).size + marcados.size;
    const criadosDoPedido = servicos.length + produtos.filter((p) => marcados.has(p.id)).length;
    if (servicos.length || produtos.length) {
      await registrarTrilha({ empresaId, usuarioId: quem.usuarioId, grupo: "CADASTRO", acao: "Importou da biblioteca de climatização", nome: null, mudancas: [`Serviços: ${servicos.length}`, `Produtos: ${produtos.length}`] }, tx);
    }
    return { servicos: servicos.length, produtos: produtos.length, jaExistiam: pedidos - criadosDoPedido, foraDosMateriais: [...fora].map(([nome, motivo]) => ({ nome, motivo })) };
  }, { timeout: 30_000, maxWait: 10_000 });
}
