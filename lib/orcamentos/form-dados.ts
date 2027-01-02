import { SERVICO_VENDIDO } from "@/lib/servicos/tipo";
import { prisma } from "@/lib/prisma";
import { contextoDaOsParaNome, contextoOsSelect } from "@/lib/orcamentos/nome-server";
import { destinatarioSugerido, padroesOrcamento } from "@/lib/orcamentos/padroes-server";
import { equipamentosDaOs } from "@/lib/os/galeria-server";
import { vistoriaParaOrcamento } from "@/lib/orcamentos/vistoria-server";
import { descricaoDaVistoria } from "@/lib/orcamentos/vistoria";
import { sugestoesDaOsDeOrigem } from "@/lib/orcamentos/sugestoes-os-server";
import { orcamentoDasOcorrencias } from "@/lib/ocorrencias/orcamento-server";
import type { TipoOcorrencia } from "@/lib/ocorrencias/regras";
import { responsaveisTecnicos } from "@/lib/rt/responsaveis-server";
import { regraIssOrcamento } from "@/lib/orcamentos/iss-orcamento-server";
import { emailConfigAtiva } from "@/lib/email";

/**
 * Tudo o que o construtor de orçamento (components/forms/orcamento-form.tsx) precisa para abrir em
 * modo "novo": clientes, catálogo, responsáveis técnicos e modelos de termo. UMA fonte para a
 * página /orcamentos/novo e para a gaveta "Criar orçamento" da OS — o mesmo fluxo, sem duplicar.
 * A OS (quando vem) é sempre da empresa da sessão.
 */
export async function dadosNovoOrcamento(empresaId: string, { clienteId, osId, origemOsId, ocorrencias }: {
  clienteId?: string | null; osId?: string | null;
  /** R5: o orçamento NASCE desta OS (a vistoria; "Criar orçamento" do cartão Orçamento a fazer): o cliente, a unidade
   * e os equipamentos dela vêm preenchidos, e a OS fica como a de origem (não entra na lista de OS do orçamento) */
  origemOsId?: string | null;
  /** A34: o orçamento das ocorrências escolhidas no painel (mesmo local; só os tipos que a pessoa trata). Erro sobe
   * (ErroOcorrencias) para a página voltar ao painel com o aviso */
  ocorrencias?: { ids: string[]; tipos: TipoOcorrencia[] } | null;
} = {}) {
  const [clientes, servicos, produtos, osInicial, tecnicos, termoTemplates, regraIss, origem] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, nomeFantasia: true },
      orderBy: { nome: "asc" },
    }),
    prisma.servico.findMany({
      where: { empresaId, ativo: true, ...SERVICO_VENDIDO },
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
    // A lista de responsáveis técnicos da empresa (o principal na frente; ele já vem escolhido: padroes-server)
    responsaveisTecnicos(empresaId),
    prisma.termoReferenciaTemplate.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, conteudo: true },
      orderBy: { nome: "asc" },
    }),
    regraIssOrcamento(empresaId),
    origemOsId
      ? prisma.ordemServico.findFirst({
          where: { id: origemOsId, empresaId },
          select: { id: true, numero: true, clienteId: true, ...contextoOsSelect },
        })
      : Promise.resolve(null),
  ]);

  // A OS de onde o orçamento nasce faz o papel da OS inicial no cliente, no "Para:" e no nome automático
  const osContexto = origem ?? osInicial;
  const valor = <T extends { valorPadrao: unknown }>(l: T[]) => l.map((i) => ({ ...i, valorPadrao: i.valorPadrao == null ? null : Number(i.valorPadrao) }));
  // A34: das ocorrências (sem OS de contexto): o cliente, o local, o nome, a descrição e os itens sugeridos vêm delas
  const daOcorrencias = !osContexto && ocorrencias?.ids.length
    ? await orcamentoDasOcorrencias(empresaId, ocorrencias.ids, ocorrencias.tipos, { servicos: valor(servicos), produtos: valor(produtos) })
    : null;
  const clienteInicial = osContexto?.clienteId ?? daOcorrencias?.clienteId ?? clienteId ?? null;
  const [padroes, sugerido, equipamentosOrigem, daOrigem, vistoria] = await Promise.all([
    padroesOrcamento(empresaId),
    clienteInicial && clientes.some((c) => c.id === clienteInicial)
      ? destinatarioSugerido(empresaId, clienteInicial, osContexto ? [osContexto.id] : [])
      : Promise.resolve(undefined),
    origem ? equipamentosDaOs(empresaId, origem.id) : Promise.resolve([]),
    origem ? sugestoesDaOsDeOrigem(empresaId, origem, { servicos: valor(servicos), produtos: valor(produtos) }) : Promise.resolve(null),
    // Da vistoria: os ambientes medidos no app, os itens que eles pedem e as fotos que vão na proposta
    origem ? vistoriaParaOrcamento(empresaId, origem, { servicos: valor(servicos), produtos: valor(produtos) }) : Promise.resolve(null),
  ]);
  const itensDaOrigem = vistoria ? vistoria.juntar(daOrigem?.itens ?? [], equipamentosOrigem.length === 1 ? equipamentosOrigem[0].id : undefined) : daOrigem?.itens;
  // O local das ocorrências manda no "Para:"
  const destinatarioInicial = sugerido && daOcorrencias?.unidadeId ? { ...sugerido, unidadeId: daOcorrencias.unidadeId } : sugerido;

  return {
    clientes,
    catalogoServicos: servicos.map(({ _count, ...s }) => ({ ...s, valorPadrao: s.valorPadrao ? Number(s.valorPadrao) : null, temMateriais: _count.materiais > 0 })),
    catalogoProdutos: produtos.map((p) => ({ ...p, valorPadrao: p.valorPadrao ? Number(p.valorPadrao) : null, fatorUso: p.fatorUso == null ? null : Number(p.fatorUso) })),
    tecnicos,
    termoTemplates,
    clienteIdInicial: clienteInicial ?? undefined,
    osInicialId: osInicial?.id,
    osInicial: osInicial ? { id: osInicial.id, numero: osInicial.numero, descricao: osInicial.descricao, status: osInicial.status } : undefined,
    /** Tipo da OS, unidade e equipamento principal: a prévia do nome automático (mesma regra do servidor) */
    contextoNome: contextoDaOsParaNome(osContexto),
    /** R5: a OS de onde o orçamento nasce e a descrição já com os equipamentos dela (pode editar) */
    osOrigem: origem ? { id: origem.id, numero: origem.numero } : undefined,
    descricaoInicial: origem ? descricaoDaVistoria(origem.numero, vistoria?.medidas ?? [], equipamentosOrigem) : daOcorrencias?.descricao,
    /** R5: o nome já escrito do contexto da OS e os itens do catálogo que ela pede (lib/orcamentos/sugestoes-os) */
    nomeInicial: vistoria?.nome ?? daOrigem?.nome ?? daOcorrencias?.nome,
    itensDaOs: itensDaOrigem ?? daOcorrencias?.itens,
    /** Vistoria: quantas fotos dela entram na proposta ao criar (lib/orcamentos/fotos-vistoria-server) */
    fotosDaVistoria: vistoria?.fotos ?? 0,
    /** A34: as ocorrências que ficam ligadas ao orçamento ao criar */
    ocorrencias: daOcorrencias ? { ids: daOcorrencias.ids, resumo: daOcorrencias.resumo } : undefined,
    /** Alíquota de ISS da empresa hoje (%): sem cidade na regra, o orçamento novo nasce com ela */
    issAliquota: regraIss.aliquotaEmpresa,
    /** 17/12, item 4: a regra de incidência (prestador / local) que dá a alíquota pela cidade do local */
    regraIss,
    /** Padrões de Configurações › Orçamentos: validade, garantias, não incluso, normas e RT padrão */
    padroes,
    /** "Para:" sugerido: unidade da OS de origem e contato principal do cliente */
    destinatarioInicial,
    /** Botão "Gerar descrição (IA)" ativo? (sem a chave fica desabilitado com aviso) */
    iaDisponivel: !!process.env.ANTHROPIC_API_KEY,
    // "Enviar por e-mail ao salvar" só liga com o e-mail da empresa ativo (Configurações › E-mail)
    emailAtivo: await emailConfigAtiva(empresaId),
  };
}

export type DadosNovoOrcamento = Awaited<ReturnType<typeof dadosNovoOrcamento>>;
