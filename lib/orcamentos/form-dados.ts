import { prisma } from "@/lib/prisma";
import { contextoDaOsParaNome, contextoOsSelect } from "@/lib/orcamentos/nome-server";
import { destinatarioSugerido, padroesOrcamento } from "@/lib/orcamentos/padroes-server";
import { equipamentosDaOs } from "@/lib/os/galeria-server";
import { descricaoDosEquipamentos } from "@/lib/orcamentos/pendencia";
import { sugestoesDaOsDeOrigem } from "@/lib/orcamentos/sugestoes-os-server";

/**
 * Tudo o que o construtor de orçamento (components/forms/orcamento-form.tsx) precisa para abrir em
 * modo "novo": clientes, catálogo, responsáveis técnicos e modelos de termo. UMA fonte para a
 * página /orcamentos/novo e para a gaveta "Criar orçamento" da OS — o mesmo fluxo, sem duplicar.
 * A OS (quando vem) é sempre da empresa da sessão.
 */
export async function dadosNovoOrcamento(empresaId: string, { clienteId, osId, origemOsId }: {
  clienteId?: string | null; osId?: string | null;
  /** R5: o orçamento NASCE desta OS (a vistoria; "Criar orçamento" do cartão Orçamento a fazer): o cliente, a unidade
   * e os equipamentos dela vêm preenchidos, e a OS fica como a de origem (não entra na lista de OS do orçamento) */
  origemOsId?: string | null;
} = {}) {
  const [clientes, servicos, produtos, osInicial, tecnicos, termoTemplates, cfg, origem] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, nomeFantasia: true },
      orderBy: { nome: "asc" },
    }),
    prisma.servico.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, valorPadrao: true, tabelaExclusivaId: true, _count: { select: { materiais: true } } },
      orderBy: { nome: "asc" },
    }),
    prisma.produto.findMany({
      where: { empresaId, ativo: true },
      // A unidade de uso vai junto: os materiais do orçamento digitam e mostram nela (lib/estoque/unidade-uso)
      // `uso`: o painel de materiais do serviço só oferece Material no avulso (a Peça entra como produto)
      select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, unidadeUso: true, fatorUso: true, valorPadrao: true, uso: true, codigoOrigem: true, tabelaExclusivaId: true },
      orderBy: { nome: "asc" },
    }),
    osId
      ? prisma.ordemServico.findFirst({
          where: { id: osId, empresaId },
          select: { id: true, numero: true, descricao: true, status: true, clienteId: true, ...contextoOsSelect },
        })
      : Promise.resolve(null),
    prisma.tecnico.findMany({
      where: { empresaId, ativo: true, tipo: "RESPONSAVEL_TECNICO" },
      select: { id: true, nome: true, crea: true },
      orderBy: { nome: "asc" },
    }),
    prisma.termoReferenciaTemplate.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, conteudo: true },
      orderBy: { nome: "asc" },
    }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { issAliquota: true } }),
    origemOsId
      ? prisma.ordemServico.findFirst({
          where: { id: origemOsId, empresaId },
          select: { id: true, numero: true, clienteId: true, ...contextoOsSelect },
        })
      : Promise.resolve(null),
  ]);

  // A OS de onde o orçamento nasce faz o papel da OS inicial no cliente, no "Para:" e no nome automático
  const osContexto = origem ?? osInicial;
  const clienteInicial = osContexto?.clienteId ?? clienteId ?? null;
  const valor = <T extends { valorPadrao: unknown }>(l: T[]) => l.map((i) => ({ ...i, valorPadrao: i.valorPadrao == null ? null : Number(i.valorPadrao) }));
  const [padroes, destinatarioInicial, equipamentosOrigem, daOrigem] = await Promise.all([
    padroesOrcamento(empresaId),
    clienteInicial && clientes.some((c) => c.id === clienteInicial)
      ? destinatarioSugerido(empresaId, clienteInicial, osContexto ? [osContexto.id] : [])
      : Promise.resolve(undefined),
    origem ? equipamentosDaOs(empresaId, origem.id) : Promise.resolve([]),
    origem ? sugestoesDaOsDeOrigem(empresaId, origem, { servicos: valor(servicos), produtos: valor(produtos) }) : Promise.resolve(null),
  ]);

  return {
    clientes,
    catalogoServicos: servicos.map(({ _count, ...s }) => ({ ...s, valorPadrao: s.valorPadrao ? Number(s.valorPadrao) : null, temMateriais: _count.materiais > 0 })),
    catalogoProdutos: produtos.map((p) => ({ ...p, valorPadrao: p.valorPadrao ? Number(p.valorPadrao) : null, fatorUso: p.fatorUso == null ? null : Number(p.fatorUso) })),
    tecnicos,
    termoTemplates,
    clienteIdInicial: osContexto?.clienteId ?? clienteId ?? undefined,
    osInicialId: osInicial?.id,
    osInicial: osInicial ? { id: osInicial.id, numero: osInicial.numero, descricao: osInicial.descricao, status: osInicial.status } : undefined,
    /** Tipo da OS, unidade e equipamento principal: a prévia do nome automático (mesma regra do servidor) */
    contextoNome: contextoDaOsParaNome(osContexto),
    /** R5: a OS de onde o orçamento nasce e a descrição já com os equipamentos dela (pode editar) */
    osOrigem: origem ? { id: origem.id, numero: origem.numero } : undefined,
    descricaoInicial: origem ? descricaoDosEquipamentos(origem.numero, equipamentosOrigem) : undefined,
    /** R5: o nome já escrito do contexto da OS e os itens do catálogo que ela pede (lib/orcamentos/sugestoes-os) */
    nomeInicial: daOrigem?.nome,
    itensDaOs: daOrigem?.itens,
    /** Alíquota de ISS da empresa hoje (%): o orçamento novo nasce com ela */
    issAliquota: Number(cfg?.issAliquota ?? 0),
    /** Padrões de Configurações › Orçamentos: validade, garantias, não incluso, normas e RT padrão */
    padroes,
    /** "Para:" sugerido: unidade da OS de origem e contato principal do cliente */
    destinatarioInicial,
    /** Botão "Gerar descrição (IA)" ativo? (sem a chave fica desabilitado com aviso) */
    iaDisponivel: !!process.env.ANTHROPIC_API_KEY,
  };
}

export type DadosNovoOrcamento = Awaited<ReturnType<typeof dadosNovoOrcamento>>;
