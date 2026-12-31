/**
 * Frente F (item 5): INVENTÁRIO POR PLANILHA — banco. Regras puras em lib/estoque/inventario-planilha.ts.
 *
 * Só quem tem Estoque › Aprovar contagem (o mesmo que abre a contagem pelo celular). Empresa sempre a da sessão: o
 * veículo e a categoria são conferidos na empresa, e só os produtos ativos que controlam estoque da empresa entram.
 * A contagem nasce em CONFERÊNCIA, de origem PLANILHA, com quem importou como quem contou; o saldo do sistema e o
 * custo médio de cada item são os da hora da importação (no veículo com estoque próprio ligado, o saldo do veículo),
 * como na contagem pelo celular. Nada muda no estoque até a aprovação na conferência.
 */
import { prisma } from "@/lib/prisma";
import { custosMedios } from "@/lib/estoque/custo";
import { controlaEstoqueVeiculo } from "@/lib/estoque/veiculo";
import { arred } from "@/lib/estoque/regras";
import { textoComErros } from "@/lib/importacao/erro-linha";
import type { Tabela } from "@/lib/folha/planilha";
import { contasDoAlmoxarifado, saldosNoVeiculoContado } from "@/lib/estoque/contagem-almoxarifado";
import { ErroContagem, MSG_VEICULO_SEM_CONTROLE, podeAprovarContagem, saldoDoLocalEm, saldoEm, temOutroLocal, type AtorContagem } from "@/lib/estoque/contagem-server";
import { lerInventario, type LeituraInventario, type ProdutoDoInventario } from "@/lib/estoque/inventario-planilha";
import { lerDataInventario, momentoDoInventario, numeroContagem, type LocalContagem } from "@/lib/estoque/contagem";

export interface EscopoInventario { localTipo: LocalContagem; veiculoId?: string | null; categoriaProdutoId?: string | null }

/** O escopo conferido na empresa: o veículo e a categoria existem e são dela. Devolve também o rótulo do arquivo. */
async function conferirEscopo(empresaId: string, e: EscopoInventario) {
  if (e.localTipo === "LOCAL") {
    const local = e.veiculoId ? await prisma.localEstoque.findFirst({ where: { id: e.veiculoId, empresaId, principal: false, ativo: true }, select: { id: true, nome: true } }) : null;
    if (!local) throw new ErroContagem("Escolha o local.", 400, "veiculoId");
    return { localTipo: e.localTipo, veiculoId: local.id as string | null, categoriaProdutoId: await conferirCategoria(empresaId, e.categoriaProdutoId), placa: null, nome: local.nome as string | null };
  }
  const veiculoId = e.localTipo === "VEICULO" ? e.veiculoId || null : null;
  if (e.localTipo === "VEICULO" && !veiculoId) throw new ErroContagem("Escolha o veículo.", 400, "veiculoId");
  const veiculo = veiculoId ? await prisma.veiculo.findFirst({ where: { id: veiculoId, empresaId }, select: { id: true, placa: true } }) : null;
  if (veiculoId && !veiculo) throw new ErroContagem("Veículo inválido. Escolha outro.", 400, "veiculoId");
  if (veiculoId && !(await controlaEstoqueVeiculo(empresaId))) throw new ErroContagem(MSG_VEICULO_SEM_CONTROLE, 409, "veiculoId");
  return { localTipo: e.localTipo, veiculoId, categoriaProdutoId: await conferirCategoria(empresaId, e.categoriaProdutoId), placa: veiculo?.placa ?? null, nome: null as string | null };
}

async function conferirCategoria(empresaId: string, id: string | null | undefined): Promise<string | null> {
  if (id && !(await prisma.categoriaProduto.findFirst({ where: { id, empresaId }, select: { id: true } }))) throw new ErroContagem("Categoria inválida. Escolha outra.", 400, "categoriaProdutoId");
  return id || null;
}

/** Os produtos do inventário: ativos, que controlam estoque, da categoria (se escolhida), por nome — como a contagem. */
export async function produtosDoInventario(ator: AtorContagem, e: EscopoInventario): Promise<{ produtos: ProdutoDoInventario[]; placa: string | null; nome: string | null }> {
  if (!podeAprovarContagem(ator)) throw new ErroContagem("Sem permissão para criar inventário. Fale com o administrador.", 403);
  const esc = await conferirEscopo(ator.empresaId, e);
  const produtos = await prisma.produto.findMany({
    where: { empresaId: ator.empresaId, ativo: true, controlaEstoque: true, ...(esc.categoriaProdutoId && { categoriaProdutoId: esc.categoriaProdutoId }) },
    orderBy: { nome: "asc" }, select: { id: true, codigo: true, sku: true, nome: true, unidade: true },
  });
  return { produtos, placa: esc.placa, nome: esc.nome };
}

/** A prévia: o que a planilha traz para este inventário (nada é gravado). */
export async function previaInventario(ator: AtorContagem, e: EscopoInventario, tabela: Tabela): Promise<LeituraInventario & { produtos: number }> {
  const { produtos } = await produtosDoInventario(ator, e);
  if (!produtos.length) throw new ErroContagem("Nenhum produto ativo que controla estoque neste inventário.", 400);
  return { ...lerInventario(tabela, produtos), produtos: produtos.length };
}

/**
 * Cria a contagem a partir da planilha: todos os produtos do inventário entram; os que vieram com quantidade ficam
 * contados (com o saldo do sistema e o custo médio de agora); o resto fica "não contado". Com uma linha
 * em erro, nada é criado (a prévia mostrou quais). Sem nenhuma linha válida: 400.
 */
export async function criarInventarioPorPlanilha(ator: AtorContagem, e: EscopoInventario & { observacao?: string | null; descricao?: string | null; dataInventario?: string | null }, tabela: Tabela, agora = new Date()) {
  const { produtos } = await produtosDoInventario(ator, e);
  if (!produtos.length) throw new ErroContagem("Nenhum produto ativo que controla estoque neste inventário.", 400);
  const leitura = lerInventario(tabela, produtos);
  // Tudo ou nada, como as outras planilhas
  if (leitura.erros.length) throw new ErroContagem(textoComErros(leitura.erros.length), 400);
  if (!leitura.contadas.length) throw new ErroContagem("Nenhuma linha com quantidade válida: preencha a coluna quantidade_contada e envie de novo.", 400);
  const esc = await conferirEscopo(ator.empresaId, e);
  const { empresaId } = ator;
  const { data: dataInventario, erro: erroData } = lerDataInventario(e.dataInventario, agora);
  if (erroData) throw new ErroContagem(erroData, 400, "dataInventario");
  // A quantidade vale para o dia do inventário: no de data anterior, o fim daquele dia
  const quando = momentoDoInventario({ dataInventario, criadoEm: agora }, undefined, agora);
  const contadas = new Map(leitura.contadas.map((l) => [l.produtoId!, l.quantidade!]));

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque:${empresaId}`}))`;
    const ultimo = await tx.contagemEstoque.aggregate({ where: { empresaId }, _max: { numero: true } });
    const numero = (ultimo._max.numero ?? 0) + 1;
    const c = await tx.contagemEstoque.create({
      data: {
        empresaId, numero, localTipo: esc.localTipo, veiculoId: esc.veiculoId, categoriaProdutoId: esc.categoriaProdutoId,
        responsavelId: ator.usuarioId, observacao: e.observacao?.trim() || null, criadoPorId: ator.usuarioId, origem: "PLANILHA",
        descricao: e.descricao?.trim() || null, dataInventario, situacao: "CONFERENCIA", iniciadaEm: agora, concluidaEm: agora,
      },
      select: { id: true, numero: true },
    });
    const ids = [...contadas.keys()];
    const custos = await custosMedios(empresaId, ids, tx);
    // A17: no veículo com o estoque do veículo ligado, compara com o saldo DO VEÍCULO (a primeira contagem vira a base)
    const doVeiculo = esc.localTipo === "VEICULO" && !!esc.veiculoId && await controlaEstoqueVeiculo(empresaId, tx);
    const saldosVeiculo = doVeiculo ? await saldosNoVeiculoContado(tx, empresaId, esc.veiculoId!, [...contadas].map(([id, contado]) => ({ id, produtoId: id, contado, contadoEm: quando }))) : null;
    // Os veículos (com o estoque deles ligado) e os outros locais saem da conta de quem conta o almoxarifado
    const comVeiculos = await controlaEstoqueVeiculo(empresaId, tx);
    const contas = esc.localTipo === "ALMOXARIFADO" && (comVeiculos || await temOutroLocal(tx, empresaId))
      ? await contasDoAlmoxarifado(tx, empresaId, c.id, ids.map((id) => ({ id, produtoId: id, contadoEm: quando })), { comVeiculos }) : null;
    const saldo = async (produtoId: string) => {
      if (esc.localTipo === "LOCAL") return saldoDoLocalEm(tx, empresaId, esc.veiculoId!, produtoId, quando);
      if (contas) return contas.get(produtoId)!.esperado;
      if (saldosVeiculo) return saldosVeiculo.get(produtoId)!;
      return saldoEm(tx, empresaId, produtoId, quando);
    };
    const itens = [];
    for (const p of produtos) {
      const q = contadas.get(p.id);
      if (q === undefined) { itens.push({ empresaId, contagemId: c.id, produtoId: p.id }); continue; }
      itens.push({
        empresaId, contagemId: c.id, produtoId: p.id, quantidade: q, saldoSistema: await saldo(p.id),
        custoUnitario: custos.get(p.id) ?? null, contadoEm: quando, contadoPorId: ator.usuarioId,
      });
    }
    await tx.contagemEstoqueItem.createMany({ data: itens });
    return { id: c.id, numero: numeroContagem(c.numero), contados: contadas.size, naoContados: produtos.length - contadas.size, erros: leitura.erros.length };
  }, { timeout: 60_000 });
}
