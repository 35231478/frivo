/**
 * A LISTA DE OS (/ordens) — o carregamento do servidor, em DUAS ondas de consultas.
 *
 * Antes, a página pedia as OS com `include` aninhados (cliente, unidade, responsável, atividades → técnico,
 * equipe → técnico, medições) e o Prisma busca cada relação numa consulta separada, UMA DEPOIS DA OUTRA:
 * eram 8 idas ao banco em fila só para montar as linhas, mais a contagem antes delas. Com o banco na
 * nuvem (Neon), cada ida custa a latência da rede — a soma é o "muito lento para entrar na tela de OS".
 *
 * Agora:
 *  1ª onda (em paralelo): a contagem, a página de OS (só os campos dela) e as opções dos filtros;
 *  2ª onda (em paralelo): as relações das OS da página, cada uma numa consulta PLANA (filtro por relação no
 *     `where`, que vira uma consulta só): clientes, unidades, responsáveis, atividades, equipes, técnicos e
 *     medições.
 * O resultado é o mesmo de antes (o teste no PostgreSQL compara linha a linha).
 */
import { numeroENome } from "@/lib/contratos/contrato-do-chamado";
import { FILTRO_MATERIAL_CONFERIR } from "@/lib/contratos/materiais-campo";
import { FILTRO_ORCAMENTO_A_FAZER } from "@/lib/orcamentos/pendencia";
import { pausasAbertas } from "@/lib/pausas/servidor";
import { inicioAoVivo } from "@/lib/os/andamento-ao-vivo";
import { FILTRO_SEM_AGENDAMENTO } from "@/lib/listas/filtros";
import { osEmConferencia } from "@/lib/pedido-cliente/portal-server";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import type { QuemVe } from "@/lib/escopo/proprios";
import type { Prisma } from "@prisma/client";
import { periodoOrdens } from "@/lib/listas/filtros";
import { whereOrdensDaLista } from "@/lib/listas/filtros-server";
import { periodoTela } from "@/lib/periodo";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { janela, lerPaginacao, paginaValida, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { comparaNatural } from "@/lib/utils";
import { atrasoJustificado, prazoEfetivo, rotuloMotivoAtraso, situacaoPrazoExecucao, temPrazoProprio } from "@/lib/os/prazo-execucao";
import { textoPrazo } from "@/lib/os/prazos";
import { enderecoEmLinha } from "@/lib/tecnico/cartao";
import { resumoStatus } from "@/lib/os/status";
import { temposDasVisitas, ultimaVisita } from "@/lib/os/tempos-lista";
import { totaisDaOs } from "@/lib/relatorio-os/totais";
import { ordenarPorTipo, tiposDaOs } from "@/lib/os/ordem-por-tipo";
import { pedidoDasOs, resumoOsAguardando, usaPedidoCliente } from "@/lib/pedido-cliente/server";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import { fotosDasEquipes } from "@/lib/equipes/foto";
import { FILTRO_MATERIAIS_A_CONFERIR } from "@/lib/materiais/regras";
import { configConferencia } from "@/lib/materiais/conferencia-server";
import { FILTRO_A_FATURAR } from "@/lib/os/a-faturar";
import { pode } from "@/lib/permissoes";
import { opcoesDosClientesEscolhidos } from "@/lib/clientes/opcoes-server";
import { SELECT_COMECOU } from "@/lib/os/comecou";

export type SPOrdens = Record<string, string | undefined>;

export const SORT_ORDENS: Record<string, (dir: "asc" | "desc") => Prisma.OrdemServicoOrderByWithRelationInput> = {
  numero: (dir) => ({ numero: dir }),
  cliente: (dir) => ({ cliente: { nome: dir } }),
  localizacao: (dir) => ({ unidade: { nome: dir } }),
  criadoEm: (dir) => ({ criadoEm: dir }),
  previsaoConclusao: (dir) => ({ previsaoConclusao: dir }),
  status: (dir) => ({ status: dir }),
  prioridade: (dir) => ({ prioridade: dir }),
};

/** A ordenação pela coluna Tipo de OS não sai do banco (lib/os/ordem-por-tipo): os ids, já na ordem, de todas as OS do filtro */
export const SORT_TIPO = "tipo";
export async function idsNaOrdemDoTipo(empresaId: string, where: Prisma.OrdemServicoWhereInput, dir: "asc" | "desc"): Promise<string[]> {
  // Três leituras simples no lugar de uma com as atividades dentro de cada OS: com 30 mil OS, montar a árvore levava 1,5 s
  const [todas, atividades, tipos] = await Promise.all([
    prisma.ordemServico.findMany({ where, select: { id: true, criadoEm: true } }),
    prisma.atividadeOs.findMany({ where: { tipoOsId: { not: null }, ordemServico: where }, select: { ordemServicoId: true, tipoOsId: true } }),
    prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } }),
  ]);
  const nome = new Map(tipos.map((t) => [t.id, t.nome]));
  const daOs = new Map<string, string[]>();
  for (const a of atividades) {
    const n = nome.get(a.tipoOsId!), ja = daOs.get(a.ordemServicoId);
    if (n) { if (ja) ja.push(n); else daOs.set(a.ordemServicoId, [n]); }
  }
  return ordenarPorTipo(todas.map((o) => ({ ...o, tipos: tiposDaOs(daOs.get(o.id) ?? []) })), dir).map((o) => o.id);
}

const porId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));

export async function carregarListaOs(empresaId: string, sp: SPOrdens, agora: Date = new Date(), quem?: QuemVe) {
  // Os totais da OS só vão para quem vê orçamentos ou o financeiro (sem eles, as colunas não existem no menu)
  const veValores = !quem || pode(quem.permissoes, "orcamentos", "visualizar", quem.role ?? undefined) || pode(quem.permissoes, "financeiro", "visualizar", quem.role ?? undefined);
  const porTipo = sp.sort === SORT_TIPO;
  const sort = sp.sort && SORT_ORDENS[sp.sort] ? sp.sort : "criadoEm";
  const dir: "asc" | "desc" = sp.dir === "asc" ? "asc" : "desc";
  const where = await whereOrdensDaLista(empresaId, sp, agora, quem);
  const periodo = periodoTela(periodoOrdens(sp, agora));
  const { pagina: pedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  // `id` no fim: desempate estável (a paginação não repete nem pula OS)
  const orderBy = [SORT_ORDENS[sort](dir), { id: "asc" as const }];
  const daPagina = async (p: number) => {
    if (!porTipo) return prisma.ordemServico.findMany({ where, orderBy, ...janela(p, porPagina) });
    const { skip, take } = janela(p, porPagina);
    const ids = (await idsNaOrdemDoTipo(empresaId, where, dir)).slice(skip, skip + take);
    const osDaPagina = porId(await prisma.ordemServico.findMany({ where: { id: { in: ids }, empresaId } }));
    return ids.map((id) => osDaPagina.get(id)).filter((o): o is NonNullable<typeof o> => !!o);
  };

  // 1ª onda: a contagem e a página pedida juntas (não esperam uma pela outra), e as opções dos filtros
  const [total, paginaPedida, clientes, usuarios, tiposOs, contratos, resumoPedido, semAgendamento, materialConferir, orcamentoAFazer, materiaisAConferir, osAFaturar, [ufsDaEmpresa, marcadoresAtivos, projetosAtivos, colaboradores]] = await Promise.all([
    prisma.ordemServico.count({ where }),
    daPagina(pedida),
    opcoesDosClientesEscolhidos(empresaId, sp.clienteId),
    prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.tipoOs.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.contrato.findMany({ where: { empresaId }, select: { id: true, numero: true, nome: true }, orderBy: { numero: "asc" } }),
    // Pedido do cliente (lib/pedido-cliente): a empresa usa? e o filtro rápido "Aguardando pedido" (contagem e R$)
    // + quantas OS têm pedido do portal para conferir (o filtro rápido "Pedido recebido — conferir")
    usaPedidoCliente(empresaId).then(async (u) => (u ? { ...(await resumoOsAguardando(where)), conferir: (await osEmConferencia(empresaId)).length } : null)),
    // Leva I: quantas OS não têm agendamento (o filtro rápido "Sem agendamento"; o período não as alcança)
    whereOrdensDaLista(empresaId, { ...sp, agenda: FILTRO_SEM_AGENDAMENTO }, agora, quem).then((w) => prisma.ordemServico.count({ where: w })),
    // PJ4.2 (item 17): quantas OS (no escopo de quem vê) têm material de campo a conferir — o filtro rápido
    whereOrdensDaLista(empresaId, { ...sp, material: FILTRO_MATERIAL_CONFERIR }, agora, quem).then((w) => prisma.ordemServico.count({ where: w })),
    // R5: quantas OS (no escopo de quem vê) têm orçamento a fazer — o filtro rápido
    whereOrdensDaLista(empresaId, { ...sp, orcamento: FILTRO_ORCAMENTO_A_FAZER }, agora, quem).then((w) => prisma.ordemServico.count({ where: w })),
    // OS a conferir (o filtro rápido): só para quem confere (OS › Conferir materiais) e com a conferência
    // ligada na empresa (Configurações › Regras da OS); null = o filtro não aparece
    quem && pode(quem.permissoes, "ordens", "conferirMateriais", quem.role ?? undefined)
      ? configConferencia(empresaId).then((c) => c.ligada
        ? whereOrdensDaLista(empresaId, { ...sp, conferencia: FILTRO_MATERIAIS_A_CONFERIR }, agora, quem).then((w) => prisma.ordemServico.count({ where: w }))
        : null)
      : Promise.resolve(null),
    // Ficha da OS, parte 5b: "OS a faturar" (o filtro rápido) — só para quem fatura (Financeiro › Medições e
    // faturamento) e com o Financeiro ligado; null = o filtro não aparece
    quem && pode(quem.permissoes, "financeiro", "medicoes", quem.role ?? undefined)
      ? temModulo(empresaId, "financeiro").then((tem) => tem
        ? whereOrdensDaLista(empresaId, { ...sp, faturar: FILTRO_A_FATURAR }, agora, quem).then((w) => prisma.ordemServico.count({ where: w }))
        : null)
      : Promise.resolve(null),
    // As opções dos filtros Estado, Marcador e Obra (só dependem da empresa: na 1ª onda, não depois de tudo)
    Promise.all([
      prisma.unidade.findMany({ where: { empresaId, estado: { not: null } }, select: { estado: true }, distinct: ["estado"], orderBy: { estado: "asc" } }),
      prisma.osMarcador.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, cor: true }, orderBy: { nome: "asc" } }),
      temModulo(empresaId, "projetos").then((tem) => tem
        ? prisma.projeto.findMany({ where: { empresaId, ativo: true }, select: { id: true, numero: true, titulo: true }, orderBy: { criadoEm: "desc" } })
        : []),
      // O filtro "Colaborador": quem executa as visitas
      prisma.tecnico.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    ]),
  ]);
  const pagina = paginaValida(pedida, porPagina, total);
  // Página pedida além da última (filtro mudou o total): busca a página válida — o caso raro
  const ordens = pagina === pedida ? paginaPedida : await daPagina(pagina);

  // 2ª onda: as relações das OS da página, em paralelo e sem aninhar
  const ids = ordens.map((o) => o.id);
  const doIds = <T>(lista: (string | null)[], buscar: (ids: string[]) => Promise<T[]>) => {
    const unicos = [...new Set(lista.filter((x): x is string => !!x))];
    return unicos.length ? buscar(unicos) : Promise.resolve([] as T[]);
  };
  // COM-1: o vendedor da OS (gravado ao gerar do orçamento) ou, na OS antiga, o do orçamento de origem
  const origens = ordens.filter((o) => !o.vendedorId && o.orcamentoOrigemId).map((o) => o.orcamentoOrigemId!);
  const [clientesOs, unidades, responsaveis, atividades, equipes, tecnicos, itensMedicao, medicoes, pedidos, pausas, cfgAoVivo, tiposDasOs, equipesCadastradas, equipesDaAtividade, vendasOrigem, vinculosMarcadores, obras, pausasDasOs, itensDasOs] = ids.length ? await Promise.all([
    doIds(ordens.map((o) => o.clienteId), (i) => prisma.cliente.findMany({ where: { id: { in: i } }, select: { id: true, nome: true, nomeFantasia: true, logo: true } })),
    doIds(ordens.map((o) => o.unidadeId), (i) => prisma.unidade.findMany({ where: { id: { in: i } }, select: { id: true, nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } })),
    doIds(ordens.map((o) => o.responsavelId), (i) => prisma.usuario.findMany({ where: { id: { in: i } }, select: { id: true, nome: true } })),
    prisma.atividadeOs.findMany({ where: { ordemServicoId: { in: ids } }, select: { id: true, ordemServicoId: true, status: true, dataAgendada: true, iniciadaEm: true, concluidaEm: true, criadoEm: true, tecnicoId: true, tipoOsId: true, equipeId: true, avisosCliente: SELECT_COMECOU.avisosCliente } }),
    prisma.atividadeTecnico.findMany({ where: { atividade: { ordemServicoId: { in: ids } } }, select: { atividadeId: true, tecnicoId: true } }),
    // os técnicos das atividades (responsáveis e membros das equipes), numa consulta só
    prisma.tecnico.findMany({
      where: { OR: [{ atividadesOs: { some: { ordemServicoId: { in: ids } } } }, { atividadesEquipe: { some: { atividade: { ordemServicoId: { in: ids } } } } }] },
      // a foto vai como endereço (lib/colaborador/foto-server), não o base64 de cada pessoa na página
      select: { id: true, nome: true },
    }),
    prisma.medicaoItem.findMany({ where: { ordemServicoId: { in: ids } }, select: { ordemServicoId: true, medicaoId: true } }),
    prisma.medicao.findMany({ where: { itens: { some: { ordemServicoId: { in: ids } } } }, select: { id: true, status: true } }),
    pedidoDasOs(empresaId, ids),
    // D1: as pausas abertas (na mesma onda: nenhuma ida a mais ao banco em fila)
    pausasAbertas(empresaId, { osIds: ids }),
    // A19: a chave "Em andamento ao vivo" da empresa (sem linha de configuração: o padrão, ligada)
    prisma.configuracao.findUnique({ where: { empresaId }, select: { osAndamentoAoVivo: true } }),
    // a coluna Tipo de OS (inclusive o tipo já inativado) e a coluna Equipe (nome e cor das equipes cadastradas)
    prisma.tipoOs.findMany({ where: { empresaId, atividades: { some: { ordemServicoId: { in: ids } } } }, select: { id: true, nome: true } }),
    prisma.equipe.findMany({
      where: { empresaId, OR: [{ atividadesOs: { some: { ordemServicoId: { in: ids } } } }, { atividadesEquipes: { some: { atividade: { ordemServicoId: { in: ids } } } } }] },
      select: { id: true, nome: true, cor: true },
    }),
    prisma.atividadeEquipe.findMany({ where: { atividade: { ordemServicoId: { in: ids } } }, select: { atividadeId: true, equipeId: true }, orderBy: { criadoEm: "asc" } }),
    // Estas três esperavam a onda terminar e ainda iam uma depois da outra (docs/performance-abertura-telas.md)
    doIds(origens, (i) => prisma.orcamento.findMany({ where: { id: { in: i }, empresaId }, select: { id: true, vendedorId: true } })),
    // Os marcadores (etiquetas) de cada OS da página: a coluna "Marcadores"
    prisma.osMarcadorVinculo.findMany({ where: { ordemServicoId: { in: ids }, empresaId }, select: { ordemServicoId: true, marcador: { select: { nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } }),
    // Projetos (O-1, PR B): a obra de cada OS da página (o selo "OBR-N" ao lado do número)
    prisma.projetoOs.findMany({ where: { ordemServicoId: { in: ids } }, select: { ordemServicoId: true, projeto: { select: { id: true, numero: true, titulo: true } } } }),
    // As colunas de tempo (todas as pausas) e as de total (as linhas das abas Serviços e Produtos)
    prisma.atividadePausa.findMany({ where: { empresaId, atividade: { ordemServicoId: { in: ids } } }, select: { atividadeId: true, inicio: true, fim: true } }),
    veValores ? prisma.osItemOrcamento.findMany({ where: { ordemServicoId: { in: ids } }, select: { ordemServicoId: true, tipo: true, valorTotal: true } }) : Promise.resolve([]),
  ]) : [[], [], [], [], [], [], [], [], new Map(), [], null, [], [], [], [], [], [], [], []];
  // A19: as atividades com pausa aberta não estão correndo (ficam com o selo da pausa)
  const aoVivoLigado = cfgAoVivo?.osAndamentoAoVivo ?? true;
  const pausadas = new Set(pausas.map((p) => p.atividade.id));
  // D1: a pausa aberta de cada OS ("Pausada — motivo — há X h" ao lado do status) — a mais antiga em aberto
  const pausaDa = new Map<string, { motivo: string; inicio: string; impedimento: boolean }>();
  for (const p of pausas) {
    if (!pausaDa.has(p.atividade.ordemServicoId)) pausaDa.set(p.atividade.ordemServicoId, { motivo: p.motivo, inicio: p.inicio.toISOString(), impedimento: p.impedimento });
  }

  const vendedorDaOrigem = new Map(vendasOrigem.map((v) => [v.id, v.vendedorId]));
  const vendedorDa = (o: (typeof ordens)[number]) => o.vendedorId ?? (o.orcamentoOrigemId ? vendedorDaOrigem.get(o.orcamentoOrigemId) ?? null : null);
  const idsVendedores = [...new Set(ordens.map(vendedorDa).filter((x): x is string => !!x))];
  const [listaVendedores, fotos, fotosEquipes] = await Promise.all([
    idsVendedores.length ? prisma.usuario.findMany({ where: { id: { in: idsVendedores } }, select: { id: true, nome: true } }) : [],
    // A foto de cada pessoa: a da ficha ou a de perfil do login (a regra única de lib/colaborador/foto-server)
    fotosDosColaboradores(tecnicos.map((t) => t.id)),
    // A foto de cada equipe (só o endereço; sem foto, a lista mostra a cor)
    fotosDasEquipes(equipesCadastradas.map((e) => e.id)),
  ]);
  const vendedores = porId(listaVendedores);
  const tipoOs = porId(tiposDasOs);
  const equipeCadastrada = new Map(equipesCadastradas.map((e) => [e.id, { ...e, foto: fotosEquipes.get(e.id) ?? null }]));
  const equipesDa = new Map<string, string[]>();
  for (const e of equipesDaAtividade) equipesDa.set(e.atividadeId, [...(equipesDa.get(e.atividadeId) ?? []), e.equipeId]);
  const cliente = porId(clientesOs), unidade = porId(unidades), responsavel = porId(responsaveis), tecnico = porId(tecnicos);
  const medicao = porId(medicoes);
  const equipeDa = new Map<string, string[]>();
  for (const e of equipes) equipeDa.set(e.atividadeId, [...(equipeDa.get(e.atividadeId) ?? []), e.tecnicoId]);
  const atividadesDa = new Map<string, typeof atividades>();
  for (const a of atividades) atividadesDa.set(a.ordemServicoId, [...(atividadesDa.get(a.ordemServicoId) ?? []), a]);
  const medicoesDa = new Map<string, { status: string }[]>();
  for (const i of itensMedicao) {
    const m = medicao.get(i.medicaoId);
    if (m && i.ordemServicoId) medicoesDa.set(i.ordemServicoId, [...(medicoesDa.get(i.ordemServicoId) ?? []), { status: m.status }]);
  }

  const marcadoresDa = new Map<string, { nome: string; cor: string }[]>();
  for (const v of vinculosMarcadores) marcadoresDa.set(v.ordemServicoId, [...(marcadoresDa.get(v.ordemServicoId) ?? []), v.marcador]);
  const obraDa = new Map(obras.map((x) => [x.ordemServicoId!, x.projeto]));
  const pausasDa = new Map<string, { inicio: Date; fim: Date | null }[]>();
  for (const p of pausasDasOs) pausasDa.set(p.atividadeId, [...(pausasDa.get(p.atividadeId) ?? []), p]);
  const itensDa = new Map<string, typeof itensDasOs>();
  for (const i of itensDasOs) itensDa.set(i.ordemServicoId, [...(itensDa.get(i.ordemServicoId) ?? []), i]);
  const linhas = ordens.map((o) => {
    const ats = atividadesDa.get(o.id) ?? [];
    // Técnicos das atividades (responsáveis + membros das equipes), deduplicados por id e ordenados por nome (pt-BR)
    const ids = ats.flatMap((a) => [a.tecnicoId, ...(equipeDa.get(a.id) ?? [])]).filter((x): x is string => !!x);
    const tecnicosOs = [...new Set(ids)].map((id) => tecnico.get(id)).filter((t): t is NonNullable<typeof t> => !!t)
      .sort((a, b) => comparaNatural(a.nome, b.nome));
    const situacao = situacaoPrazoExecucao({ ...o, atividades: ats }, agora);
    const cli = cliente.get(o.clienteId);
    return {
      id: o.id,
      numero: o.numero,
      chamadoNumero: o.chamadoNumero,
      origem: o.origem,
      cliente: cli ? nomeExibido(cli) : "",
      clienteLogo: cli?.logo ?? null,
      unidade: (o.unidadeId && unidade.get(o.unidadeId)?.nome) || null,
      // Colunas que vieram do Field: o endereço do local (a unidade), a descrição e os marcadores
      endereco: (o.unidadeId && enderecoEmLinha(unidade.get(o.unidadeId))) || null,
      descricao: o.descricao || null,
      marcadores: marcadoresDa.get(o.id) ?? [],
      responsavel: (o.responsavelId && responsavel.get(o.responsavelId)?.nome) || null,
      vendedor: (vendedorDa(o) && vendedores.get(vendedorDa(o)!)?.nome) || null,
      atividades: ats.length,
      tecnicos: tecnicosOs.map((t) => ({ id: t.id, nome: t.nome, avatar: fotos.get(t.id) ?? null })),
      // Os tipos das atividades (sem repetir, em ordem alfabética: é por esse texto que a coluna ordena) e as equipes cadastradas que atendem a OS
      tipos: tiposDaOs(ats.map((a) => a.tipoOsId && tipoOs.get(a.tipoOsId)?.nome)),
      equipes: [...new Set(ats.flatMap((a) => [...(equipesDa.get(a.id) ?? []), ...(a.equipeId ? [a.equipeId] : [])]))]
        .map((id) => equipeCadastrada.get(id)).filter((e): e is NonNullable<typeof e> => !!e),
      status: o.status,
      // O ESTÁGIO (o mesmo da barra de andamento da OS): Aberta › Agendada › Em execução › Concluída › Faturada, ou Cancelada
      estagio: resumoStatus({ status: o.status, statusManual: o.statusManual, previsaoConclusao: o.previsaoConclusao, atividades: ats, medicoes: (medicoesDa.get(o.id) ?? []) as never }).exibido,
      prioridade: o.prioridade,
      criadoEm: o.criadoEm.toISOString(),
      previsaoConclusao: o.previsaoConclusao ? o.previsaoConclusao.toISOString() : null,
      // O PRAZO de execução (o próprio ou, sem ele, o dia previsto) e a situação dele hoje — a regra única
      prazo: prazoEfetivo(o)?.toISOString() ?? null,
      prazoProprio: temPrazoProprio(o),
      prazoSituacao: situacao.situacao,
      prazoTexto: textoPrazo(situacao, true),
      atrasoJustificado: atrasoJustificado(o) ? rotuloMotivoAtraso(o.atrasoJustificadoMotivo) || "Justificado" : null,
      // A etiqueta do pedido do cliente (null = o cliente não exige)
      pedidoCliente: pedidos.get(o.id) ?? null,
      pausa: pausaDa.get(o.id) ?? null,
      // A19: desde quando a OS tem atividade correndo (null = nada correndo agora, ou a chave da empresa desligada)
      aoVivoDesde: aoVivoLigado ? inicioAoVivo(ats.map((a) => ({ ...a, pausada: pausadas.has(a.id) }))) : null,
      obra: obraDa.get(o.id) ?? null,
      // As colunas do fim do menu do Field: a situação da última visita, os tempos e os totais (só para quem vê valores)
      ultimaSituacao: ultimaVisita(ats)?.status ?? null,
      ...temposDasVisitas(ats.map((a) => ({ ...a, pausas: pausasDa.get(a.id) ?? [] })), agora),
      totais: veValores ? totaisDaOs(itensDa.get(o.id)) : undefined,
    };
  });

  return {
    total, pagina, porPagina, periodo, linhas,
    // O filtro rápido "Aguardando pedido": só para a empresa que tem cliente que exige o pedido
    resumoPedido,
    semAgendamento,
    materialConferir,
    orcamentoAFazer,
    materiaisAConferir,
    osAFaturar,
    opcoes: {
      // Só o escolhido no endereço: a lista inteira vem quando o painel Filtros abre
      clientes,
      usuarios: usuarios.map((u) => ({ value: u.id, label: u.nome })),
      tiposOs: tiposOs.map((t) => ({ value: t.id, label: t.nome })),
      colaboradores: colaboradores.map((t) => ({ value: t.id, label: t.nome })),
      contratos: contratos.map((c) => ({ value: c.id, label: numeroENome(c) })),
      // O filtro "Estado": só os estados onde a empresa tem local de atendimento
      ufs: ufsDaEmpresa
        .map((u) => (u.estado ?? "").trim().toUpperCase()).filter((v, i, a) => v && a.indexOf(v) === i),
      // O filtro "Marcador" (as etiquetas ativas da empresa)
      marcadores: marcadoresAtivos.map((m) => ({ value: m.id, label: m.nome, cor: m.cor })),
      // Projetos (O-1, PR B): o filtro "Obra" (só as obras ativas; vazio com o módulo desligado)
      projetos: projetosAtivos.map((p) => ({ value: p.id, label: `${p.numero} ${p.titulo}` })),
    },
  };
}
