import { prisma } from "@/lib/prisma";
import { comLocalDaEpoca } from "@/lib/equipamento/local-na-data-server";
import { SELECT_RESPONSAVEL_LOCAL } from "@/lib/localizacoes/responsavel";
import { semFormulariosPrivados } from "@/lib/relatorio-os/privados";
import { chavesPrivadas } from "@/lib/relatorio-os/privados-server";
import { conformeEspecialidades } from "@/lib/atividade-equipe";
import { comoNoResumo } from "@/lib/os/resumo-desatualizado-server";

/** Campos do equipamento no relatório da OS (ambiente/setor separados do tipo + capacidade). */
const SELECT_EQUIP_RELATORIO = {
  id: true, tipo: true, marca: true, modelo: true, numeroSerie: true, localizacao: true,
  setor: true, capacidade: true, patrimonio: true, nome: true,
  // R4: o ícone do tipo (o escolhido no cadastro do tipo; vazio, pelo tipo base)
  tipoEquipamento: { select: { nome: true, icone: true, chaveEnum: true } },
  // R4: a etiqueta QR do equipamento (o código sai junto da TAG)
  qrcode: { select: { codigo: true, ativo: true, canceladoEm: true } },
} as const;
/** R4: o que dá as horas reais da visita (lib/relatorio-os/horas): o "Cheguei" e as pausas */
const SELECT_HORAS = {
  avisosCliente: { where: { evento: "CHEGOU" }, orderBy: { registradoEm: "asc" }, select: { evento: true, registradoEm: true } },
  // o mesmo select das pausas do relatório da OS (o cliente nunca vê as pausas: aqui só descontam da duração)
  pausas: { orderBy: { inicio: "asc" }, select: { motivo: true, impedimento: true, inicio: true, fim: true, naoConcluida: true, observacao: true } },
} as const;
import { adicionaisDe, assinaturasDaAtividade, blocosAtendidos, formulariosDaAtividade, materiaisDaVisita, mostrarEspecialidades, resolverFotosServico, selectsFotos, SELECT_CHECKLIST, SELECT_MATERIAL_CAMPO, type CargaFotos } from "@/lib/relatorio-os/dados";
import { codigoVerificacao, tokenRelatorioNoFormato } from "@/lib/relatorio-atividade-link";
import { aplicadoParaNovo, comTiposAplicados, configDaOs } from "@/lib/relatorio-os/modelo-server";
import { blocoConformeModelo } from "@/lib/relatorio-os/modelo-empresa";
import { mostraSecao, secoesNoPdf, telaJaSalva } from "@/lib/relatorio-os/config";
import { checklistDosFormularios, fotosDosFormularios } from "@/lib/relatorio-os/formulario-lido";
import { montarConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { comFotoCadastro } from "@/lib/relatorio-os/foto-cadastro";
import { linkarDocumento, linkarRespostas } from "@/lib/relatorio-os/foto-link";
import { temModulo } from "@/lib/modulos/servidor";
import { partesBR } from "@/lib/fuso";
import { comNumero } from "@/lib/numeracao-server";
import { SELECT_PMOC_DA_OS, pmocDaOs, tipoRelatorioGeral } from "@/lib/pmoc-rt-relatorio";

/**
 * O que o relatório precisa para montar os blocos dos equipamentos ATENDIDOS (checklist, fotos, observação). As fotos
 * (do atendimento, dos adicionais, as "Fotos do serviço" tiradas no app e as do chat postas no relatório) vêm conforme
 * a carga: completa (o arquivo embutido: PDF, impressão antiga) ou por referência (a página do link busca cada foto
 * pela rota de foto do link; lib/relatorio-os/foto-link).
 */
const includeAtendimento = (carga: CargaFotos) => ({
  equipamentos: { orderBy: { criadoEm: "asc" }, include: { equipamento: { select: SELECT_EQUIP_RELATORIO } } },
  respostasEquipamento: { include: { campo: { select: { label: true, tipo: true, ordem: true } }, formulario: { select: { nome: true } } } },
  checklistRespostas: SELECT_CHECKLIST,
  ...selectsFotos(carga),
} as const);

/**
 * O relatório da OS (relatório único, decisão do Edione de 21/12: uma OS = um relatório), de forma idempotente.
 *
 * Passo (b): ele NASCE na primeira atividade concluída, sem esperar a OS concluir, e CRESCE com ela (o documento é
 * montado na hora, com uma seção por atividade concluída; lib/relatorio-os/dados). Chamado a cada mudança de status
 * da OS (sincronizarStatusOs) e na conclusão (aoConcluirOs, que cobre também a conclusão manual sem atividade).
 *
 * Não nasce mais relatório por atividade (escopo ATIVIDADE): o da atividade é o da OS. Os que já existem ficam como
 * estão (nada se apaga); os links antigos passam a abrir o da OS no passo (c).
 *
 * G4 (teste de campo de 18/12, OS-4479): tudo roda sob uma trava por OS, na mesma transação: duas chamadas ao mesmo
 * tempo (o app e a sincronização, por exemplo) esperam uma pela outra e a segunda já encontra o relatório da primeira.
 */
export async function gerarRelatoriosDaOs(osId: string, empresaId: string) {
  // Chamada a cada mudança da OS: quase sempre o relatório já existe ou ainda não há nada feito. Isso se vê numa leitura,
  // sem abrir transação nem pegar a trava; só quando ele vai nascer é que se confere de novo, com a trava na mão
  const [ja, feita] = await Promise.all([
    // sem-empresa: só diz se o relatório já existe; a OS e a empresa são conferidas na leitura de baixo
    prisma.relatorioOs.findFirst({ where: { ordemServicoId: osId, escopo: "GERAL" }, select: { id: true } }),
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId, OR: [{ status: "CONCLUIDA" }, { atividades: { some: { status: "CONCLUIDA" } } }] }, select: { id: true } }),
  ]);
  if (ja || !feita) return { criados: 0 };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`relatorios_os:${osId}`}))`;
    const os = await tx.ordemServico.findFirst({
      where: { id: osId, empresaId },
      select: {
        id: true, status: true, contratoId: true, dataConclusao: true,
        atividades: { select: { status: true, concluidaEm: true } },
        relatorios: { where: { escopo: "GERAL" }, select: { id: true }, take: 1 },
        // A OS veio do cronograma de um PMOC? (só então o relatório geral se chama "PMOC")
        pmocExecucoes: { take: 1, select: { id: true } },
      },
    });
    if (!os || os.relatorios.length) return { criados: 0 };
    const concluidas = os.atividades.filter((a) => a.status === "CONCLUIDA");
    if (os.status !== "CONCLUIDA" && !concluidas.length) return { criados: 0 }; // ainda nada feito: não nasce

    // Mês/ano de referência (Brasília): a conclusão da OS; nascido antes dela, a da primeira atividade concluída
    const primeira = concluidas.map((a) => a.concluidaEm).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0];
    const ref = partesBR(os.dataConclusao ?? primeira ?? new Date());
    // O relatório emitido não muda: nasce com a configuração e o modelo de agora (lib/relatorio-os/modelo-server)
    const modeloAplicado = await aplicadoParaNovo(os.id, empresaId, tx);
    await comNumero(empresaId, "relatorio_os", (numero, t) => t.relatorioOs.create({
      data: {
        empresaId,
        ordemServicoId: os.id,
        contratoId: os.contratoId,
        numero,
        tipo: tipoRelatorioGeral(os.pmocExecucoes.length > 0),
        escopo: "GERAL",
        resumoAutomatico: `${os.atividades.length} atividade(s) · ${concluidas.length} concluída(s)`,
        mesReferencia: ref.mes + 1,
        anoReferencia: ref.ano,
        status: "RASCUNHO",
        tokenPublico: crypto.randomUUID(),
        modeloAplicado,
      },
    }), { db: tx });
    return { criados: 1 };
  });
}

/**
 * Carrega um relatório pelo token público com todos os dados para o documento. `fotos: "referencia"`: as fotos vêm sem
 * o arquivo (a página do link aponta para /relatorio/<token>/foto/<ref>); o padrão é a carga completa.
 */
export async function carregarRelatorioPorToken(token: string, op: { fotos?: CargaFotos } = {}) {
  const carga = op.fotos ?? "conteudo";
  const relatorio = await prisma.relatorioOs.findUnique({
    where: { tokenPublico: token },
    include: {
      empresa: true,
      ordemServico: {
        include: {
          cliente: true,
          unidade: { select: { id: true, nome: true } },
          equipamento: { select: SELECT_EQUIP_RELATORIO },
          contrato: {
            select: {
              numero: true, artNumero: true,
              responsavelTecnico: { select: { nome: true, crea: true } },
            },
          },
          ...SELECT_PMOC_DA_OS, // o RT e a ART do plano, quando a OS veio de um PMOC
          atividades: {
            orderBy: { criadoEm: "asc" },
            include: {
              tecnico: { select: { nome: true, especialidades: true } },
              equipe: { select: { nome: true } },
              tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
              tipoOs: { select: { nome: true } },
              respostas: { include: { campo: { select: { label: true, tipo: true } } } },
              ...SELECT_HORAS,
              ...includeAtendimento(carga),
            },
          },
        },
      },
    },
  });

  if (!relatorio) return null;
  await comLocalDaEpoca(relatorio.empresaId, relatorio.ordemServico.atividades, relatorio.ordemServico);
  // fotos que moram no armazenamento (Fase 1); por referência, nenhum arquivo é lido
  if (carga === "conteudo") await resolverFotosServico(relatorio.ordemServico.atividades);
  relatorio.ordemServico.atividades = await comoNoResumo(relatorio.ordemServico.atividades); // resumo desatualizado: espera o escritório
  // PJ4.2 (decisão 8): as especialidades do técnico conforme a configuração da empresa (desligada: saem vazias)
  const mostrar = await mostrarEspecialidades(relatorio.empresaId);
  relatorio.ordemServico.atividades = relatorio.ordemServico.atividades.map((a) => conformeEspecialidades(a, mostrar));
  // Parte 6: o formulário marcado Privado na OS não sai no link do cliente
  relatorio.ordemServico.atividades = semFormulariosPrivados(relatorio.ordemServico, await chavesPrivadas(relatorio.ordemServicoId, relatorio.empresaId)).atividades;

  // SÓ os equipamentos atendidos (na atividade do relatório, ou na OS toda), nunca todos os da unidade
  const os = { ...relatorio.ordemServico, pmoc: pmocDaOs(relatorio.ordemServico) };
  const daAtividade = relatorio.escopo === "ATIVIDADE" && !!relatorio.atividadeId;
  const ativs = daAtividade ? os.atividades.filter((a) => a.id === relatorio.atividadeId) : os.atividades;
  const { blocos, equipamentosAtendidos: equipamentos, fotosServico } = blocosAtendidos(ativs, os.unidade?.nome ?? null, daAtividade ? null : os.equipamento, os.status === "CONCLUIDA");

  return { relatorio, empresa: relatorio.empresa, os, equipamentos, blocos, adicionais: adicionaisDe(ativs), fotosServico };
}

/**
 * O relatório pelo token público com as fotos POR REFERÊNCIA, já apontadas para a rota de foto do link
 * (/relatorio/<token>/foto/<ref>): a miniatura na tela; com `impressao`, a do tamanho de impressão. Nenhuma foto vai
 * dentro do HTML. Usado pelo link do relatório, pela impressão dele e pelos relatórios da medição (DOC-40, 44).
 */
export async function carregarRelatorioComFotosPeloLink(token: string, impressao = false) {
  const dados = await carregarRelatorioPorToken(token, { fotos: "referencia" });
  if (!dados) return null;
  const link = { base: `/relatorio/${encodeURIComponent(token)}/foto` };
  const { blocos, adicionais, fotosServico } = linkarDocumento({ blocos: dados.blocos, adicionais: dados.adicionais, fotosServico: dados.fotosServico }, link, impressao);
  const os = { ...dados.os, atividades: dados.os.atividades.map((a) => ({ ...a, respostas: linkarRespostas(a.respostas, link, impressao) })) };
  return { ...dados, os, blocos, adicionais, fotosServico };
}

/**
 * Relatório PÚBLICO de uma atividade (/relatorio/atividade/<id>?t=<token>). Procura SÓ pelo token
 * (o segredo) e depois confere o id: sem token, token errado e id inexistente dão o mesmo `null`
 * (→ a mesma 404), e o trabalho no banco não depende do id — trocar o id não revela nada.
 * `fotos: "referencia"` (a página): as fotos vêm sem o arquivo e a página aponta cada uma para
 * /relatorio/atividade/<id>/foto/<ref>?t=<token>. O padrão (o PDF) é a carga completa.
 */
export async function carregarAtividade(atividadeId: string, token: unknown, op: { fotos?: CargaFotos } = {}) {
  if (!tokenRelatorioNoFormato(token)) return null;
  const carga = op.fotos ?? "conteudo";
  const atividade = await prisma.atividadeOs.findUnique({
    where: { tokenRelatorio: token },
    include: {
      tecnico: { select: { nome: true, especialidades: true } },
      equipe: { select: { id: true, nome: true } },
      tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
      tipoOs: { select: { nome: true, cor: true, modeloRelatorio: true, relatorioFotosPorEquipamento: true } },
      // A ordem e o nome do formulário: a seção "Formulário geral da atividade" do PDF, como na página
      respostas: { include: { campo: { select: { label: true, tipo: true, ordem: true } }, formulario: { select: { nome: true } } } },
      veiculo: { select: { placa: true, marca: true, modelo: true } },
      ...SELECT_HORAS,
      ...includeAtendimento(carga),
      ordemServico: {
        include: {
          empresa: true,
          cliente: true,
          // R4: a LOCALIZAÇÃO atendida com o endereço dela (antes saía o endereço principal do cliente)
          unidade: { select: { id: true, nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true, cep: true, contatoResponsavel: SELECT_RESPONSAVEL_LOCAL } },
          contrato: {
            select: { numero: true, artNumero: true, responsavelTecnico: { select: { nome: true, crea: true } } },
          },
          ...SELECT_PMOC_DA_OS, // o RT e a ART do plano, quando a OS veio de um PMOC
        },
      },
    },
  });
  if (!atividade || atividade.id !== atividadeId) return null;
  await comLocalDaEpoca(atividade.empresaId, [atividade], atividade.ordemServico);
  // fotos que moram no armazenamento (Fase 1); por referência, nenhum arquivo é lido
  if (carga === "conteudo") await resolverFotosServico([atividade]);
  Object.assign(atividade, (await comoNoResumo([atividade]))[0]); // resumo desatualizado: espera o escritório
  // PJ4.2 (decisão 8): as especialidades do técnico conforme a configuração da empresa (desligada: saem vazias)
  // A configuração e o modelo da emissão, os mesmos da página
  const doRelatorio = await configDaOs(atividade.ordemServicoId, atividade.empresaId), { config, modelo } = doRelatorio;
  Object.assign(atividade, comTiposAplicados([atividade], doRelatorio.tipos)[0]);
  Object.assign(atividade, conformeEspecialidades(atividade, doRelatorio.especialidades));
  // Parte 6: o formulário marcado Privado na OS não sai no relatório da atividade (é do cliente)
  Object.assign(atividade, semFormulariosPrivados({ atividades: [atividade] }, await chavesPrivadas(atividade.ordemServicoId, atividade.empresaId)).atividades[0]);

  const os = { ...atividade.ordemServico, pmoc: pmocDaOs(atividade.ordemServico) };
  // SÓ os equipamentos atendidos nesta atividade, cada um com o checklist, as fotos e a observação dele
  const { blocos: atendidos, fotosServico } = blocosAtendidos([atividade], os.unidade?.nome ?? null);
  const adicionais = adicionaisDe([atividade]);

  const empresaId = atividade.empresaId;
  // R4: a foto do cadastro na miniatura do cabeçalho de cada equipamento (sem ela, o ícone do tipo)
  const equipamentos = await comFotoCadastro(empresaId, atendidos, carga);
  const [materiais, aceite, totalDaLocalizacao, portal] = await Promise.all([
    // Materiais usados em campo nesta atividade (sem valores: o relatório vai para o cliente)
    prisma.atividadeMaterial.findMany({
      where: { atividadeId, removidoEm: null }, orderBy: { criadoEm: "asc" },
      select: SELECT_MATERIAL_CAMPO,
    }),
    // O aceite do cliente (é da OS): quem, quando e a assinatura, quando já confirmou
    prisma.osAceite.findFirst({
      where: { ordemServicoId: os.id, situacao: "CONFIRMADO" },
      select: { nome: true, assinatura: true, confirmadoEm: true, metodo: true },
    }),
    // R4: o escopo da localização
    os.unidade ? prisma.equipamento.count({ where: { empresaId, unidadeId: os.unidade.id, ativo: true } }) : Promise.resolve(null),
    // A entrada para o portal do cliente: só com o módulo ligado e o portal liberado para este cliente
    os.cliente.portalAtivo ? temModulo(empresaId, "portal") : Promise.resolve(false),
  ]);

  // Os blocos dos equipamentos já como o documento mostra (vistoria sem faixas de antes/depois, situação conforme a seção)
  const { blocos, ...conteudo } = montarConteudoAtividade({
    tipoOs: atividade.tipoOs, atividade, cliente: os.cliente, unidade: os.unidade, blocos: equipamentos,
    totalDaLocalizacao, higienizacaoPadrao: doRelatorio.higienizacaoPadrao, config,
    materiaisLancados: materiais.flatMap((m) => (m.produto ? [m.produto] : [])),
  });

  const formularios = formulariosDaAtividade(atividade);
  return {
    empresa: os.empresa, os, atividade, config, equipamentos: blocos.map((b) => blocoConformeModelo(b, modelo, mostraSecao(config, "situacaoEquipamento"))), adicionais, fotosServico, numero: os.numero, // relatório único (d): o número é sempre o da OS (o REL-n fica só no banco)
    // Sem checklist no modelo, o item igual em todos também não sai no resumo
    conteudo: modelo && !modelo.checklist ? { ...conteudo, checklistComum: null } : conteudo,
    /** As seções ligadas em Configurações › Impressão da OS: o PDF esconde a desligada, como a página */
    secoes: secoesNoPdf(config, doRelatorio.salvo),
    /** Nunca salvou a tela: o PDF segue como sempre saiu, sem o veículo, o formulário e as assinaturas dele */
    telaSalva: telaJaSalva(doRelatorio.salvo),
    /** O formulário da atividade (sem equipamento) e as assinaturas colhidas nos formulários, como na seção da página */
    geral: { checklist: checklistDosFormularios(formularios, atividade.titulo), fotos: fotosDosFormularios(formularios) },
    assinaturasColetadas: assinaturasDaAtividade(atividade).filter((a, i, todas) => todas.findIndex((x) => x.url === a.url) === i),
    /** O código impresso no PDF e no rodapé do link: confere que o papel é o mesmo documento do link */
    verificacao: { codigo: codigoVerificacao(atividade.tokenRelatorio) },
    portal: !!portal,
    materiais: modelo && !modelo.materiais ? [] : materiaisDaVisita(materiais),
    aceite: aceite ? { nome: aceite.nome, assinatura: modelo && !modelo.assinatura ? null : aceite.assinatura, confirmadoEm: aceite.confirmadoEm, noLocal: aceite.metodo === "LOCAL" } : null,
  };
}
