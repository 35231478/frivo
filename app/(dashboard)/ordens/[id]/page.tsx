import { respostaDaVisita } from "@/lib/visitas/confirmacao";
import { CONFIRMACOES_DA_VISITA } from "@/lib/visitas/confirmacao-server";
import { temModulo } from "@/lib/modulos/servidor";
import { marcaDaOs } from "@/lib/os/ja-feita/registro-server";
import { equipamentosForaDoPlano } from "@/lib/pmoc-fora-do-plano-server";
import { equipamentosDesinstalados } from "@/lib/equipamento/desinstalados-server";
import type { Metadata } from "next";
import { podeVerDespesasCampo } from "@/lib/despesas-campo/acesso";
import { obraDaOs } from "@/lib/projetos/os-server";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { regraDeCobranca } from "@/lib/orcamentos/materiais";
import { regraDoContrato } from "@/lib/contratos/materiais-campo";
import { contratoDaOs, materiaisConferidosDaOs } from "@/lib/contratos/materiais-campo-server";
import { notFound } from "next/navigation";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import { fotosDosUsuarios } from "@/lib/usuario/foto-server";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { equipamentosDasLinhas } from "@/lib/orcamentos/equipamentos-do-item";
import { nomesDosEquipamentos } from "@/lib/orcamentos/equipamentos-do-item-server";
import { prisma } from "@/lib/prisma";
import { retomadaDaReabertura } from "@/lib/pausas/regras";
import type { Prisma } from "@prisma/client";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { OsDetalhe } from "@/components/os/os-detalhe";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { carregarGaleria } from "@/lib/os/galeria-server";
import { pedidoDasOs } from "@/lib/pedido-cliente/server";
import { contasVinculadas } from "@/lib/financeiro/conta-receber-server";
import { pode } from "@/lib/permissoes";
import { itensFaturaveisDaOs, materialJaFaturado, osJaFaturada } from "@/lib/faturamento-os";
import { garantiaNaOs } from "@/lib/garantia/servidor";
import { osTemNotaEmitida } from "@/lib/os/trava-edicao-server";
import { faturamentoDaOs } from "@/lib/faturamento/faturar-server";
import { competenciasDosAtrasos } from "@/lib/os/prazo-execucao";
import { mesesFechadosEntre } from "@/lib/desempenho/fechamento-estado";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { semCustoNosItensOs } from "@/lib/os/custo";
import { conversasDaOs } from "@/lib/whatsapp/os-server";
import { avisosChegadaDaOs } from "@/lib/os/aviso-chegada-server";
import { semDecimal } from "@/lib/decimal";
import { inicioAoVivo } from "@/lib/os/andamento-ao-vivo";
import { configConferencia, conferenciaDaOs, conferentesDaEmpresa } from "@/lib/materiais/conferencia-server";
import { faturarEsperaConferencia, situacaoConferir } from "@/lib/os/conferencia";
import { contarFormulariosDaOs } from "@/lib/os/formularios-server";
import { faturaSemValor, orcamentosVisiveis, origemVisivel, veCobrancaDaOs } from "@/lib/os/valores-visiveis";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { osPronta } from "@/lib/os/os-antes-da-lista";
import { versaoDaOs } from "@/lib/os/versao-server";
import { whereToquesDaVisita } from "@/lib/os/comecou";

export const metadata: Metadata = { title: "Ordem de serviço" };

type PropsOs = { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; conferir?: string; agendar?: string; visita?: string }> };

export default async function OsDetalhePage(props: PropsOs) {
  try { return await paginaDaOs(props); } finally { osPronta(); }
}

/** O ajuste da abertura mexeu na OS depois desta leitura? */
async function mudouDesde(lida: { id: string; empresaId: string; atualizadoEm: Date; historico: unknown[] }): Promise<boolean> {
  const agora = await prisma.ordemServico.findFirst({ where: { id: lida.id, empresaId: lida.empresaId }, select: { atualizadoEm: true, _count: { select: { historico: true } } } });
  return !agora || agora.atualizadoEm.getTime() !== lida.atualizadoEm.getTime() || agora._count.historico !== lida.historico.length;
}

async function paginaDaOs({ params, searchParams }: PropsOs) {
  const { id } = await params;
  const { aba, conferir, agendar, visita } = await searchParams;
  const session = await exigirSessao();
  // COM-1: "Ver só os próprios" — o registro de outro vendedor não existe para esta pessoa
  if (!(await noEscopo(session.user, "ordem", id))) notFound();
  const empresaId = session.user.empresaId;
  // Central da OS: o status automático acompanha os fatos — ao abrir, alinha OS antigas que
  // ficaram para trás (idempotente; com ajuste manual não mexe)
  const ajuste = sincronizarStatusOs(id, empresaId, session.user.id).catch(() => null);
  // A versão é lida sempre antes da OS: o que mudar no meio (até o acerto do status) aparece na próxima pergunta da tela
  // (components/os/ficha/usar-os-viva)
  const lerVersao = versaoDaOs(empresaId, id).then((v) => v ?? "");

  // A OS e a chave das especialidades saem juntas (docs/performance-abertura-telas.md: cada ida ao banco em série soma)
  // e as relações da OS saem juntas também, em leituras menores (lib/ler-por-partes): em fila eram 28 idas
  const lerOs = () => lerPorPartes({
    where: { id, empresaId },
    include: {
      cliente: { select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, telefone: true, email: true, logo: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } },
      unidade: { select: { id: true, nome: true, cidade: true, estado: true, logradouro: true, numero: true, complemento: true, bairro: true, cep: true, latitude: true, longitude: true, contatoResponsavel: { select: { nome: true, cargo: true, telefone: true, whatsapp: true, ativo: true } } } },
      contrato: { select: { id: true, numero: true, materiaisCampo: true } },
      // Orçamento aprovado que gerou a OS ("Gerar OS"): vira um atalho no cabeçalho
      // Previsto x executado (Resumo): o que o orçamento previa (quantidade dos serviços e equipamentos cobertos)
      orcamentoOrigem: { select: { id: true, codigo: true, status: true, diasIndicados: true, periodoIndicado: true, servicos: { select: { quantidade: true } }, equipamentosCobertos: true,
        // As linhas do orçamento na ficha (components/os/ficha/dados-ficha): com quem falar, o prazo e as observações internas
        prazoExecucao: true, observacao: true, vendedorId: true, contatoCliente: { select: { nome: true, cargo: true, telefone: true } } } },
      // O equipamento principal da OS: entra no previsto mesmo sem vínculo em visita
      equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true } },
      responsavel: { select: { id: true, nome: true } },
      criadoPor: { select: { id: true, nome: true } },
      // QA-24: o contato do cliente que abriu o chamado ("Aberta por Júlia (portal)", lib/os/quem-abriu)
      contatoOrigem: { select: { nome: true } },
      // Atraso justificado: quem marcou (o motivo e a data são colunas da própria OS)
      atrasoJustificadoPor: { select: { id: true, nome: true } },
      // Aceite do cliente: "concluída, aguardando confirmação" no cabeçalho e no que falta
      aceite: { select: { situacao: true, metodo: true, nome: true, confirmadoEm: true, ressalva: true, assinatura: true } },
      // OS igual ao Field (parte 7): o Tipo de OS da própria OS e os Marcadores (Dados da OS)
      tipoOs: { select: { id: true, nome: true, cor: true } },
      marcadores: { select: { marcador: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } },
      atividades: {
        include: {
          tipoOs: { select: { id: true, nome: true, cor: true } },
          // Parte 7: a Classificação (Editar atividade)
          classificacao: { select: { id: true, nome: true } },
          tecnico: { select: { id: true, nome: true, especialidades: true } },
          equipe: { select: { id: true, nome: true, cor: true } },
          tecnicosEquipe: { select: { tecnico: { select: { id: true, nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
          // A9: todas as equipes escolhidas e quem estava (informado pelo app)
          equipes: { select: { equipe: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } },
          presentes: { select: { tecnicoId: true } },
          veiculo: { select: { id: true, placa: true, modelo: true, marca: true } },
          respostas: { include: { campo: true } },
          // equipamentoId: o cabeçalho conta equipamento DISTINTO (igual ao card e ao relatório); o nome vai para a gaveta "Editar OS"
          equipamentos: { select: { feito: true, equipamentoId: true, equipamento: { select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true } } } },
          // Os toques "A caminho"/"Cheguei" de HOJE: o painel deriva "Em deslocamento" deles (lib/os/estado-atividade)
          avisosCliente: { where: whereToquesDaVisita(), select: { evento: true, registradoEm: true } },
          // D1: as pausas (a aberta vira "Pausada — motivo — há X h"; todas descontam do tempo de execução)
          confirmacoes: CONFIRMACOES_DA_VISITA,
          pausas: { orderBy: { inicio: "asc" }, select: { id: true, motivo: true, impedimento: true, inicio: true, fim: true, observacao: true, naoConcluida: true } },
        },
        orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      },
      itensOrcamento: { orderBy: [{ ordem: "asc" }, { id: "asc" }], include: { materiais: { orderBy: { ordem: "asc" }, include: { separadoPor: { select: { nome: true } }, consumidoPor: { select: { nome: true } }, devolvidoPor: { select: { nome: true } } } }, material: { select: { osItemId: true } }, produto: { select: { controlaEstoque: true, unidade: true } } } },
      // Medições OFICIAIS em que a OS entrou (itens de medição → Medicao); a antiga
      // "medição interna da OS" (OsMedicao) saiu: nunca virava conta a receber
      medicaoItens: {
        select: {
          medicao: {
            select: {
              id: true, numero: true, status: true, valorTotal: true, criadoEm: true, tokenPublico: true, avulsa: true,
              // Situação do pagamento no cabeçalho (Previsto / A receber / Vencido / Pago)
              contasReceber: { select: { status: true, dataVencimento: true, valor: true, parcelas: { where: { excluidaEm: null }, select: { status: true, dataVencimento: true } } } },
            },
          },
        },
      },
      // Serviços adicionais pedidos na visita (app do técnico): destacados para o escritório decidir a cobrança
      servicosAdicionais: {
        where: { atividade: { status: { not: "CANCELADA" } } },
        orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
        select: {
          id: true, descricao: true, statusCobranca: true, valor: true, criadoEm: true, atividade: { select: { titulo: true } },
          // Ficha da OS (parte 2): o adicional aparece no equipamento da visita
          atividadeId: true, equipamentoId: true,
          equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true } }, criadoPor: { select: { nome: true } },
          fotos: { orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true } },
        },
      },
      historico: { include: { usuario: { select: { id: true, nome: true } } }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }] },
      // Etapas com prazo (modelos de etapas): o Resumo conta as atrasadas e traz a gestão (cartão "Etapas com prazo")
      prazos: { select: { id: true, status: true } },
      orcamentos: {
        include: {
          orcamento: {
            select: {
              id: true, codigo: true, nome: true, status: true, tipo: true, totalGeral: true, valorMensal: true,
              criadoEm: true, validadeEm: true, tokenPublico: true, vendedorId: true,
            },
          },
        },
      },
    },
  } satisfies Prisma.OrdemServicoFindFirstArgs, (a) => prisma.ordemServico.findFirst(a));
  // Quase nunca há o que ajustar: a OS é lida enquanto o ajuste confere. Se ele mexeu em algo dela (a situação, as datas
  // ou o histórico), vale a leitura feita de novo, depois dele
  const [versao, lida, comEspecialidades] = await Promise.all([lerVersao, lerVersao.then(lerOs), mostrarEspecialidades(empresaId), ajuste]);
  if (!lida) notFound();
  const os = (await mudouDesde(lida)) ? await lerOs() : lida;
  if (!os) notFound();
  // Leva J: as especialidades do técnico junto ao nome (Configurações › Impressão da OS); desligado, a OS nem as recebe
  if (!comEspecialidades) {
    for (const a of os.atividades) {
      if (a.tecnico) a.tecnico.especialidades = [];
      for (const t of a.tecnicosEquipe) t.tecnico.especialidades = [];
    }
  }

  // A aba Financeiro recebe as medições OFICIAIS da OS (deduplicadas), não mais a OsMedicao interna
  const vistas = new Set<string>();
  const medicoesDaOs = (veCobrancaDaOs(session.user) ? os.medicaoItens : [])
    .map((mi) => mi.medicao)
    .filter((m) => (vistas.has(m.id) ? false : (vistas.add(m.id), true)));

  const u = session.user;
  const veFinanceiro = pode(u.permissoes, "financeiro", "visualizar", u.role);
  // Os valores da cobrança (medições, contas, faturado e saldo) só saem do servidor para quem vê a cobrança
  const veCobranca = veCobrancaDaOs(u);
  // Tudo o que depende só da OS sai junto (docs/performance-abertura-telas.md). Eram cerca de 25 leituras uma depois da
  // outra: com o banco a 2 ms de ida e volta, a OS levava perto de 2 s para aparecer. Cada leitura continua igual à de
  // antes (o mesmo filtro, a mesma tolerância com .catch); só não espera mais a anterior terminar.
  const [
    [galeria, pedidos], contasReceber, despesasQtd, formulariosQtd, cobranca, cfg, comissaoExecutor, conferencia, pmoc,
    foraDoPlano, obra, vinculosQtd, mesesFechadosDoAtraso, materiaisAFaturar, conversasWhatsapp, avisosChegada, podeFaturarMateriais, garantia,
    fotosTecnicos, fotosUsuarios, desinstalados, registroDepois, nomesEquipamentos,
  ] = await Promise.all([
    // Fotos & anexos do serviço (só metadados; as imagens são servidas à parte)
    Promise.all([carregarGaleria(empresaId, os.id), pedidoDasOs(empresaId, [os.id])]),
    // Contas a receber da OS (pela medição ou pelo orçamento ligado): só para quem vê o financeiro
    veFinanceiro ? contasVinculadas(empresaId, { ordemServicoId: os.id }) : [],
    // OS no jeito do Field (parte 1): o número da aba Despesas. Só conta para quem vê a aba (a mesma permissão da rota das despesas)
    podeVerDespesasCampo(u.permissoes, u.role) ? prisma.despesaCampo.count({ where: { empresaId, ordemServicoId: os.id } }).catch(() => null) : null,
    // OS igual ao Field (parte 3): o número da aba Formulários, com o escopo de quem olha (o técnico vê os das atividades dele)
    contarFormulariosDaOs(empresaId, os.id, filtroEscopo(escopoDaSessao(session))).catch(() => 0),
    // A cobrança da OS: fatura viva, nota emitida, faturamento em partes e "nada a cobrar" (uma depende da outra: em série
    // entre si, junto com o resto)
    (async () => {
      // Faturar: a OS já está numa fatura/medição viva (direto, relatório ou o orçamento de origem)? Nunca oferece de novo
      const faturaDaOs = await osJaFaturada(os.id);
      const fatura = veCobranca ? faturaDaOs : faturaSemValor(faturaDaOs);
      const [notaEmitida, faturamentoOs] = await Promise.all([
        // Trava das linhas (registro fechado): a tela também precisa saber se há nota emitida
        osTemNotaEmitida(os.id, fatura?.id),
        // P5: OS avulsa pode ser faturada em partes — total, faturado, saldo e as faturas (uma medição de contrato cobre tudo)
        !os.contrato ? faturamentoDaOs(os.id) : null,
      ]);
      const faturamento = faturamentoOs && !faturamentoOs.outra ? { total: faturamentoOs.total, faturado: faturamentoOs.faturado, saldo: faturamentoOs.saldo, faturas: faturamentoOs.faturas } : null;
      // QA-04: OS concluída sem nada a cobrar (nenhum item executado nem adicional "Cobrar" com preço; a de contrato de
      // R$ 0, por exemplo): a tela não oferece "Gerar medição" nem "Emitir NFS-e", que a rota recusaria ("Nada a faturar")
      // Lote 8: a OS de garantia também não tem nada a cobrar
      const nadaACobrar = os.status === "CONCLUIDA" && !fatura && (os.emGarantia || (
        faturamento ? faturamento.total <= 0 && faturamento.faturas.length === 0
          : !!os.contrato && (await itensFaturaveisDaOs(os.id).then(({ itens, adicionais }) => itens.length === 0 && adicionais.length === 0))));
      // Os itens executados pelo preço que a fatura usa (o aprovado no orçamento de origem): o painel Conferir soma por ele
      const precosAprovados = veCobranca && os.orcamentoOrigem && os.status === "CONCLUIDA"
        ? Object.fromEntries((await itensFaturaveisDaOs(os.id)).itens.map((i) => [i.id, { valorUnitario: Number(i.valorUnitario), valorTotal: Number(i.valorTotal) }])) : null;
      return { fatura: veCobranca ? fatura : faturaSemValor(fatura), notaEmitida, faturamento, nadaACobrar, precosAprovados };
    })(),
    // E4.2: a amarra da empresa (a central mostra "não conclui sem isso" quando ligada)
    prisma.configuracao.findUnique({ where: { empresaId }, select: { osExigirPrestacaoMaterial: true, orcamentoCobrancaMateriais: true, conversaOsAtiva: true, osAndamentoAoVivo: true } }),
    // A empresa paga comissão de técnico? (a central lembra que a OS sem serviço lançado não gera comissão)
    (async () => (await temModulo(empresaId, "desempenho"))
      && (await prisma.comissaoRegra.count({ where: { empresaId, ativo: true, papel: "EXECUTOR" } })) > 0)(),
    // Parte 5a: a etapa "A conferir" (lib/os/conferencia). A situação desta OS na fila, se Faturar espera e, para quem não
    // confere, com quem ela está (o selo "Com … para conferir"). Tolerante: sem as colunas no banco, a OS abre sem a etapa
    (async () => {
      const etapa = await configConferencia(empresaId);
      if (!etapa.ligada) return null;
      const naFila = await conferenciaDaOs(empresaId, u, os.id, etapa);
      const situacao = situacaoConferir(naFila?.situacao ?? null);
      return {
        // "Faturar espera" vale para esta OS só se ela foi concluída a partir de quando a etapa passou a valer
        ligada: true, espera: faturarEsperaConferencia(etapa, situacao, naFila?.item.concluidaEm, etapa.desde), situacao,
        conferentes: situacao === "A_CONFERIR" ? await conferentesDaEmpresa(empresaId) : [],
      };
    })().catch(() => null),
    // PMOC (Etapa 2): a OS foi gerada pelo cronograma de um plano? Leitura à parte e tolerante: se as
    // tabelas do cronograma ainda não existirem no banco, a OS abre normalmente, só sem o atalho.
    prisma.pmocExecucao.findFirst({ where: { ordemServicoId: os.id }, select: { pmoc: { select: { id: true, nome: true } } } }).then((x) => x?.pmoc ?? null).catch(() => null),
    // Item 4 (PMOC 12/2026): o equipamento do cliente fora do plano vigente do local ("incluir?"); só para quem vê PMOC, tolerante
    (async () => pode(u.permissoes, "pmoc", "visualizar", u.role) && (await temModulo(empresaId, "pmoc"))
      ? await equipamentosForaDoPlano(empresaId, os.id).catch(() => []) : [])(),
    // Projetos (O-1, PR B): a OS é de uma obra? (a obra, a etapa e a quantidade executada; tolerante, como o PMOC)
    obraDaOs(empresaId, os.id),
    // OS igual ao Field (parte 4): as OS ligadas à mão (o selo da aba Vínculos; tolerante, sem a tabela fica 0)
    prisma.osVinculo.count({ where: { empresaId, OR: [{ ordemServicoId: os.id }, { vinculadaId: os.id }] } }).catch(() => 0),
    // Atraso justificado × desempenho: mês fechado não muda. Quem justifica é avisado quando o atraso
    // é de um mês que já fechou (tolerante: sem o Desempenho no banco, só não há aviso).
    mesesFechadosEntre(empresaId, competenciasDosAtrasos(os)).catch(() => [] as string[]),
    // PJ4.2 (item 17): "Cobrança à parte" — quantos materiais conferidos ainda não foram faturados
    os.contrato?.materiaisCampo === "A_PARTE" && !os.emGarantia
      ? contratoDaOs(os.id).then((ct) => materiaisConferidosDaOs(prisma, os.id, ct?.desde ?? null)).then((m) => m.length) : 0,
    // Atendimento WhatsApp (PR 4): as conversas ligadas à OS (o atalho no cabeçalho; só para quem vê a conversa)
    conversasDaOs(u, empresaId, os.id).catch(() => []),
    // Pedido da sessão App: o "Cheguei" que não avisou o cliente por algo que o escritório resolve (lib/os/aviso-chegada)
    avisosChegadaDaOs(empresaId, os.id).catch(() => []),
    pode(u.permissoes, "financeiro", "medicoes", u.role) ? temModulo(empresaId, "financeiro") : false,
    // Lote 8: a garantia no topo da OS (OS de garantia, serviço anterior em garantia, equipamento e peças). Tolerante
    garantiaNaOs(empresaId, os, { verCusto: usuarioVeCustoDeCompra(u), temFatura: osJaFaturada(os.id).then((f) => f ?? materialJaFaturado(os.id)).then((f) => !!f), podeCortesia: pode(u.permissoes, "ordens", "garantiaCortesia", u.role), quem: u }).catch(() => null),
    // As fotos de quem executa e de quem fez cada registro do Histórico, por endereço (nunca o base64 dentro da página)
    fotosDosColaboradores(os.atividades.flatMap((a) => [a.tecnico?.id, ...a.tecnicosEquipe.map((t) => t.tecnico.id)]).filter((x): x is string => !!x)).catch(() => new Map<string, string>()),
    fotosDosUsuarios(empresaId, os.historico.map((h) => h.usuarioId)).catch(() => new Map<string, string>()),
    // 24/12: o equipamento desinstalado nesta OS que segue ativo (o escritório inativa num toque); tolerante
    pode(u.permissoes, "equipamentos", "excluir", u.role) ? equipamentosDesinstalados(empresaId, os.id).catch(() => []) : [],
    // OS do que já foi feito: quem registrou depois do serviço, e quando
    marcaDaOs(empresaId, os.id),
    // Os nomes dos equipamentos de cada linha do orçamento
    nomesDosEquipamentos(prisma, empresaId, equipamentosDasLinhas(os.itensOrcamento)).then((m) => Object.fromEntries(m)),
  ]);
  const { fatura, notaEmitida, faturamento, nadaACobrar } = cobranca;
  // A resposta do cliente à confirmação da visita, para o dia em que ela está marcada
  for (const a of os.atividades) Object.assign(a, { confirmacao: respostaDaVisita(a, a.confirmacoes), confirmacoes: undefined });
  for (const a of os.atividades) for (const t of [a.tecnico, ...a.tecnicosEquipe.map((x) => x.tecnico)]) if (t) Object.assign(t, { avatar: fotosTecnicos.get(t.id) ?? null });
  for (const h of os.historico) if (h.usuario) Object.assign(h.usuario, { avatar: fotosUsuarios.get(h.usuario.id) ?? null });
  // A19: o "Em andamento" ao vivo no cabeçalho (a atividade correndo sem pausa; chave da empresa, padrão ligada)
  const aoVivoDesde = (cfg?.osAndamentoAoVivo ?? true)
    ? inicioAoVivo(os.atividades.map((a) => ({ status: a.status, iniciadaEm: a.iniciadaEm, dataAgendada: a.dataAgendada, concluidaEm: a.concluidaEm, pausada: a.pausas.some((p) => !p.fim), retomadaEm: retomadaDaReabertura(a.iniciadaEm, a.pausas) })))
    : null;

  // Custo na OS: sem permissão de ver custo (lib/estoque/custo-acesso), o custo dos materiais NÃO vai ao navegador
  const verCusto = usuarioVeCustoDeCompra(u);
  const itensOrcamento = verCusto ? os.itensOrcamento : semCustoNosItensOs(os.itensOrcamento);
  // Decimal não atravessa para a tela (lib/decimal): o item de orçamento e os materiais, o valor do serviço adicional,
  // o total do orçamento ligado e o da medição/conta vão como número. O corte do custo (verCusto) já foi feito acima
  return <OsDetalhe versao={versao} verCusto={verCusto} os={semDecimal({ ...os, medicaoItens: undefined, orcamentos: orcamentosVisiveis(os.orcamentos, u), conversasWhatsapp, registroDepois, avisosChegada, nomesEquipamentos, pedidoClienteSituacao: pedidos.get(os.id) ?? null, itensOrcamento, medicoes: medicoesDaOs, galeria, contasReceber, despesasQtd, formulariosQtd, vinculosQtd, fatura, faturamento: veCobranca ? faturamento : null, nadaACobrar, precosAprovados: cobranca.precosAprovados, garantia, conferencia, notaEmitida, pmoc, desinstalados,
    // O equipamento retirado não se oferece para o plano
    foraDoPlano: foraDoPlano.filter((f) => !desinstalados.some((d) => d.equipamentoId === f.equipamentoId)), obra, mesesFechadosDoAtraso, exigirPrestacaoMaterial: cfg?.osExigirPrestacaoMaterial ?? false, comissaoExecutor,
    // A26: a conversa da OS entre as equipes (Equipes › App do colaborador; padrão ligada)
    conversaOsAtiva: cfg?.conversaOsAtiva ?? true,
    aoVivoDesde,
    // "Orçamento E2": a regra de cobrança dos materiais da OS (a dela; sem ainda, a da empresa — fixada no 1º item com materiais)
    // PJ4.2 (item 17): a OS de contrato que escolheu como cobrar o material segue o contrato
    regraMateriais: regraDeCobranca(os.cobrancaMateriais ?? regraDoContrato(os.contrato?.materiaisCampo) ?? cfg?.orcamentoCobrancaMateriais),
    modoMateriaisCampo: os.emGarantia ? null : os.contrato?.materiaisCampo ?? null, podeFaturarMateriais, materiaisAFaturar,
    // Previsto x executado: a quantidade dos serviços do orçamento vai como número (Decimal não atravessa para a tela)
    orcamentoOrigem: os.orcamentoOrigem ? { ...origemVisivel(os.orcamentoOrigem, u), servicos: os.orcamentoOrigem.servicos.map((s) => ({ quantidade: Number(s.quantidade) })) } : null })} abaInicial={aba} conferirInicial={conferir === "1"} agendarInicial={agendar === "1"} editarVisita={typeof visita === "string" ? visita : undefined} />;
}
