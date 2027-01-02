/**
 * "Gerar OS" a partir do orçamento aprovado — servidor. A empresa vem sempre de quem chama
 * (sessão). Sem duplicar: se o orçamento já gerou uma OS (ou já está vinculado a uma), devolve
 * essa; dois cliques simultâneos esbarram no ÚNICO de ordens_servico.orcamento_origem_id.
 * Não mexe em faturamento: a OS só recebe os itens (não executados) e o vínculo.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { prazoAoCriar } from "@/lib/os/prazo-execucao";
import { criarPrimeiraAtividade, proximoNumeroOs, type ExecucaoPreparada } from "@/lib/os/abertura";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { descricaoDaOs, itensParaOs, motivoNaoGerarOs } from "@/lib/orcamentos/gerar-os";
import { equipamentosDasLinhas } from "@/lib/orcamentos/equipamentos-do-item";
import { ACAO_OS_SUBSTITUIDA } from "@/lib/os/substituida";
import { acertarVendaDoOrcamento } from "@/lib/estoque/venda-server";
import { materiaisDosProdutosAvulsos } from "@/lib/os/materiais-server";
import { osJaFaturada } from "@/lib/faturamento-os";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { previstoDoOrcamento } from "@/lib/os/previsto-executado";
import { ligarObraDoOrcamento } from "@/lib/projetos/servidor";

export interface OsResumo { id: string; numero: string }

/**
 * A OS do orçamento: a que ele gerou ou, se não gerou, a primeira já vinculada a ele. A cancelada não conta: o
 * orçamento aprovado cuja OS foi cancelada pode gerar outra.
 */
export async function osDoOrcamento(empresaId: string, orcamentoId: string): Promise<(OsResumo & { gerada: boolean }) | null> {
  const viva = { empresaId, status: { not: "CANCELADA" as const } };
  const gerada = await prisma.ordemServico.findFirst({ where: { ...viva, orcamentoOrigemId: orcamentoId }, select: { id: true, numero: true } });
  if (gerada) return { ...gerada, gerada: true };
  const vinculo = await prisma.orcamentoOs.findFirst({
    where: { orcamentoId, ordemServico: viva },
    orderBy: { ordemServico: { criadoEm: "asc" } },
    select: { ordemServico: { select: { id: true, numero: true } } },
  });
  return vinculo ? { ...vinculo.ordemServico, gerada: false } : null;
}

class ErroGerarOs extends Error {}

/**
 * A OS cancelada que o orçamento tinha gerado dá lugar à nova: solta o vínculo (um orçamento gera uma OS por vez) e
 * registra no histórico dela qual a substituiu. Ainda numa fatura viva, recusa: a nova cobraria o serviço outra vez.
 */
async function soltarOsCancelada(tx: Prisma.TransactionClient, p: { empresaId: string; usuarioId: string; orcamentoId: string; codigo: string; nova: string }) {
  const antiga = await tx.ordemServico.findFirst({ where: { empresaId: p.empresaId, orcamentoOrigemId: p.orcamentoId, status: "CANCELADA" }, select: { id: true, numero: true } });
  if (!antiga) return;
  const fatura = await osJaFaturada(antiga.id, tx);
  const doOrcamento = fatura && (await tx.medicaoItem.count({ where: { medicaoId: fatura.id, orcamentoId: p.orcamentoId } }));
  if (fatura && !doOrcamento) throw new ErroGerarOs(`A OS ${antiga.numero}, cancelada, ainda está na ${rotuloMedicao(fatura).replace(/^F/, "f")}. Cancele a fatura antes de gerar outra OS.`);
  await tx.ordemServico.update({ where: { id: antiga.id }, data: { orcamentoOrigemId: null } });
  await tx.orcamentoOs.deleteMany({ where: { orcamentoId: p.orcamentoId, ordemServicoId: antiga.id } });
  await tx.osHistorico.create({ data: { ordemServicoId: antiga.id, usuarioId: p.usuarioId, acao: ACAO_OS_SUBSTITUIDA, detalhes: `O orçamento ${p.codigo} gerou a OS ${p.nova} no lugar desta.` } });
}

/**
 * Copia as linhas do orçamento para a OS (na geração e quando a venda aprovada muda de itens antes de a OS começar).
 * Em lote, como a gravação do orçamento: uma a uma, a proposta de 120 itens passava do tempo da transação.
 */
export async function copiarItensParaOs(tx: Prisma.TransactionClient, empresaId: string, osId: string, itens: ReturnType<typeof itensParaOs>) {
  const linhas = itens.map((i, ordem) => ({ ...i, ordem }));
  const gravar = async (l: typeof linhas, materialNaOs: ReadonlyMap<string, string>) => (l.length ? await tx.osItemOrcamento.createManyAndReturn({
    data: l.map(({ materiais: _m, materialOrigemId, ...dados }) => ({ ...dados, ordemServicoId: osId, materialId: materialOrigemId ? materialNaOs.get(materialOrigemId) ?? null : null })),
    select: { id: true, ordem: true },
  }) : []);
  // Em ordem (serviço → materiais dele; a peça derivada aponta para o material copiado)
  const servicos = await gravar(linhas.filter((i) => i.tipo === "SERVICO"), new Map());
  const itemId = new Map(servicos.map((s) => [s.ordem, s.id]));
  const doServico = linhas.flatMap((i) => i.materiais.map(({ origemId, ...m }) => ({ origemId, dados: { ...m, comportamento: m.comportamento as "VENDA_A_PARTE" | "INCLUSO_NO_SERVICO", origem: m.origem as "SOLTO" | "KIT" | "AVULSO", ordemServicoId: osId, osItemId: itemId.get(i.ordem)! } })));
  const materiais = doServico.length ? await tx.osMaterial.createManyAndReturn({ data: doServico.map((m) => m.dados), select: { id: true, osItemId: true, ordem: true } }) : [];
  const gravado = new Map(materiais.map((m) => [`${m.osItemId}:${m.ordem}`, m.id]));
  const materialNaOs = new Map(doServico.flatMap((m) => (m.origemId ? [[m.origemId, gravado.get(`${m.dados.osItemId}:${m.dados.ordem}`)!] as const] : [])));
  const produtos = await gravar(linhas.filter((i) => i.tipo === "PRODUTO"), materialNaOs);
  // QA-38: o produto avulso entra na separação da OS
  await materiaisDosProdutosAvulsos(tx, empresaId, osId, produtos.flatMap((p) => {
    const i = linhas[p.ordem];
    return i.produtoId && !i.materialOrigemId ? [{ itemId: p.id, produtoId: i.produtoId, quantidade: i.quantidade, valorUnitario: i.valorUnitario }] : [];
  }));
}

export type ResultadoGerarOs =
  | { tipo: "nao-encontrado" }
  | { tipo: "bloqueado"; erro: string }
  | { tipo: "existente"; os: OsResumo }
  // `obra`: o número da obra deste orçamento, quando a OS nasceu ligada a ela
  | { tipo: "criada"; os: OsResumo & { obra?: string } };

const violouUnico = (e: unknown, campo: string) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && JSON.stringify(e.meta?.target ?? "").includes(campo);

/**
 * O local e os aparelhos da OS, sem ninguém escolher de novo. Orçamento sem local: o único local ativo do cliente (com
 * mais de um, o local dos equipamentos das linhas, se for um só; senão a OS nasce sem, como antes). Os aparelhos são os das
 * linhas e os da vistoria de onde o orçamento nasceu, os que ainda estão no local.
 */
async function ondeNaOs(empresaId: string, o: { clienteId: string; unidadeId: string | null; osOrigemId: string | null }, dasLinhas: string[]): Promise<{ unidadeId: string | null; equipamentoIds: string[] }> {
  const [locais, daVistoria, ligados] = await Promise.all([
    o.unidadeId ? [] : prisma.unidade.findMany({ where: { empresaId, clienteId: o.clienteId, ativo: true }, take: 2, select: { id: true } }),
    o.osOrigemId ? prisma.equipamento.findMany({
      where: { empresaId, ativo: true, unidade: { clienteId: o.clienteId }, atividades: { some: { atividade: { empresaId, ordemServicoId: o.osOrigemId, status: { not: "CANCELADA" } } } } },
      select: { id: true, unidadeId: true },
    }) : [],
    dasLinhas.length ? prisma.equipamento.findMany({ where: { empresaId, ativo: true, id: { in: dasLinhas }, unidade: { clienteId: o.clienteId } }, select: { id: true, unidadeId: true } }) : [],
  ]);
  const doLocal = new Set(ligados.map((e) => e.unidadeId));
  const unidadeId = o.unidadeId ?? (locais.length === 1 ? locais[0].id : doLocal.size === 1 ? ligados[0].unidadeId : null);
  return { unidadeId, equipamentoIds: [...new Set([...daVistoria, ...ligados].filter((e) => !unidadeId || e.unidadeId === unidadeId).map((e) => e.id))] };
}

export async function gerarOsDoOrcamento(p: { empresaId: string; usuarioId: string; orcamentoId: string; execucao: ExecucaoPreparada }): Promise<ResultadoGerarOs> {
  const { empresaId, usuarioId, orcamentoId } = p;
  const [orc, existente, cfg] = await Promise.all([
    lerPorPartes({
      where: { id: orcamentoId, empresaId },
      select: {
        id: true, codigo: true, nome: true, descricao: true, status: true, tipo: true, clienteId: true, unidadeId: true, cobrancaMateriais: true, vendedorId: true,
        equipamentosCobertos: true,
        // Corretiva: a vistoria de onde o orçamento nasceu diz em que aparelho é o serviço
        osOrigemId: true,
        pedidoClienteId: true, pedidoLiberadoEm: true, pedidoLiberadoPorId: true, pedidoLiberadoMotivo: true,
        // E3.3b: o snapshot dos materiais e a peça derivada (materialId) vão para a OS, com os mesmos valores
        servicos: { select: { id: true, descricao: true, observacao: true, quantidade: true, valorUnitario: true, valorTotal: true, ordem: true, pavimento: true, ambiente: true, equipamentoIds: true, servicoId: true, valorBase: true, ajusteMateriais: true, valorManual: true, metrosLinha: true, metrosPadrao: true, valorMetroAdicional: true, materiais: { orderBy: { ordem: "asc" } } } },
        produtos: { select: { descricao: true, observacao: true, quantidade: true, valorUnitario: true, valorTotal: true, ordem: true, pavimento: true, ambiente: true, equipamentoIds: true, produtoId: true, materialId: true } },
      },
    } satisfies Prisma.OrcamentoFindFirstArgs, (a) => prisma.orcamento.findFirst(a), 2),
    osDoOrcamento(empresaId, orcamentoId),
    // A25: o previsto da OS vem do orçamento (Configurações › Ordens de serviço; sem a linha, o padrão: ligado)
    prisma.configuracao.findUnique({ where: { empresaId }, select: { osPrevistoDoOrcamento: true } }),
  ]);
  if (!orc) return { tipo: "nao-encontrado" };

  // Já tem OS (gerada ou vinculada): leva até ela, nunca cria outra
  if (existente) return { tipo: "existente", os: { id: existente.id, numero: existente.numero } };

  const motivo = motivoNaoGerarOs(orc);
  if (motivo) return { tipo: "bloqueado", erro: motivo };

  const itens = itensParaOs(orc.servicos, orc.produtos);
  const { unidadeId, equipamentoIds } = await ondeNaOs(empresaId, orc, equipamentosDasLinhas(itens));
  const quantidadePrevista = (cfg?.osPrevistoDoOrcamento ?? true) ? previstoDoOrcamento(orc) : null;
  try {
      const os = await prisma.$transaction(async (tx) => {
        // Número pelo contador da empresa, sob trava, na mesma transação (nunca duplica)
        const numero = await proximoNumeroOs(tx, empresaId);
        await soltarOsCancelada(tx, { empresaId, usuarioId, orcamentoId: orc.id, codigo: orc.codigo, nova: numero });
        const criada = await tx.ordemServico.create({
          data: {
            empresaId, numero, clienteId: orc.clienteId, unidadeId, orcamentoOrigemId: orc.id,
            // O pedido do cliente (ou a liberação sem ele) do orçamento vale para a OS gerada dele (lib/pedido-cliente)
            pedidoClienteId: orc.pedidoClienteId, pedidoLiberadoEm: orc.pedidoLiberadoEm, pedidoLiberadoPorId: orc.pedidoLiberadoPorId, pedidoLiberadoMotivo: orc.pedidoLiberadoMotivo,
            responsavelId: usuarioId, criadoPorId: usuarioId, status: "ABERTA", descricao: descricaoDaOs(orc),
            // "Orçamento E2": a OS segue a regra de cobrança dos materiais com que o orçamento nasceu
            cobrancaMateriais: orc.cobrancaMateriais,
            // COM-1: o vendedor do orçamento segue para a OS
            vendedorId: orc.vendedorId,
            quantidadePrevista,
            // O prazo padrão do tipo de OS, como na OS aberta à mão
            prazoExecucao: prazoAoCriar({ dataAgendada: p.execucao.dataAgendada, diasDoTipo: p.execucao.prazoExecucaoDias }),
          },
          select: { id: true, numero: true },
        });
        const atividadeId = await criarPrimeiraAtividade(tx, empresaId, criada.id, p.execucao);
        if (equipamentoIds.length) await tx.atividadeEquipamento.createMany({ data: equipamentoIds.map((equipamentoId) => ({ atividadeId, equipamentoId })) });
        await copiarItensParaOs(tx, empresaId, criada.id, itens);
        await tx.orcamentoOs.create({ data: { orcamentoId: orc.id, ordemServicoId: criada.id } });
        await tx.osHistorico.create({
          data: { ordemServicoId: criada.id, usuarioId, acao: "OS criada", detalhes: `Ordem de serviço ${numero} gerada a partir do orçamento ${orc.codigo}.` },
        });
        await registrarEvento({ empresaId, orcamentoId: orc.id, tipo: "OS_GERADA", detalhe: numero, usuarioId }, tx);
        // Já faturado sem OS: o que a venda tinha baixado volta, e daqui em diante sai pelo consumo da OS
        await acertarVendaDoOrcamento(tx, { empresaId, usuarioId }, orc.id);
        // A obra deste orçamento já existe: a OS nasce dentro dela
        const obra = await ligarObraDoOrcamento(tx, empresaId, criada, orc.id, usuarioId);
        return obra ? { ...criada, obra } : criada;
      });
      return { tipo: "criada", os };
    } catch (e) {
      // Outro clique gerou a OS deste orçamento no mesmo instante: devolve a dele
      if (violouUnico(e, "orcamento_origem_id")) {
        const ja = await osDoOrcamento(empresaId, orc.id);
        if (ja) return { tipo: "existente", os: { id: ja.id, numero: ja.numero } };
      }
      if (e instanceof ErroGerarOs) return { tipo: "bloqueado", erro: e.message };
      throw e;
  }
}
