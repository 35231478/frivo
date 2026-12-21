import { prisma } from "@/lib/prisma";
import { semFormulariosPrivados } from "@/lib/relatorio-os/privados";
import { chavesPrivadas } from "@/lib/relatorio-os/privados-server";
import { conformeEspecialidades } from "@/lib/atividade-equipe";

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
import { adicionaisDe, blocosAtendidos, mostrarEspecialidades, resolverFotosServico, selectsFotos, SELECT_CHECKLIST, type CargaFotos } from "@/lib/relatorio-os/dados";
import { codigoVerificacao, tokenRelatorioNoFormato } from "@/lib/relatorio-atividade-link";
import { getConfigRelatorio } from "@/lib/relatorio-os/config-server";
import { higienizacaoSalva } from "@/lib/relatorio-os/modelos";
import { montarConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { comFotoCadastro } from "@/lib/relatorio-os/foto-cadastro";
import { linkarDocumento, linkarRespostas } from "@/lib/relatorio-os/foto-link";
import { textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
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

/** Resumo automático de uma atividade: descrição/observação ou 1ª resposta do questionário. */
function resumoAtividade(a: { observacao?: string | null; relatorioTexto?: string | null; resumo?: string | null; respostas: { resposta: string | null; campo: { label: string } }[] }): string {
  const base = textoDoTecnico(a) ?? (a.resumo ?? "").trim();
  if (base) return base.slice(0, 150);
  const primeira = a.respostas.find((r) => (r.resposta ?? "").trim());
  if (primeira) return `${primeira.campo.label}: ${primeira.resposta}`.slice(0, 150);
  return "";
}

/**
 * Gera, de forma idempotente, os relatórios de uma OS:
 * - um relatório ATIVIDADE por atividade concluída (sem relatório ainda), quando a OS tem mais de uma atividade;
 * - um relatório GERAL consolidando a OS (se ainda não existir).
 * Chamado automaticamente quando a OS é concluída.
 *
 * G4 (teste de campo de 18/12, OS-4479): a OS de UMA atividade saía com dois relatórios no mesmo instante (o da
 * atividade e o geral, com o mesmo conteúdo). Agora o geral é o único: é o que o portal, o PMOC, o link de
 * compartilhar e a impressão usam; o relatório da atividade, sem registro próprio, mostra o número dele
 * (numeroDoRelatorioDaAtividade). E tudo roda sob uma trava por OS, na mesma transação: duas conclusões ao mesmo tempo
 * (o app e a sincronização, por exemplo) esperam uma pela outra e a segunda já encontra os relatórios da primeira.
 */
export async function gerarRelatoriosDaOs(osId: string, empresaId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`relatorios_os:${osId}`}))`;
    const os = await tx.ordemServico.findFirst({
      where: { id: osId, empresaId },
      include: {
        atividades: {
          orderBy: { criadoEm: "asc" },
          include: { respostas: { include: { campo: { select: { label: true } } } } },
        },
        relatorios: { select: { id: true, escopo: true, atividadeId: true } },
        // A OS veio do cronograma de um PMOC? (só então o relatório geral se chama "PMOC")
        pmocExecucoes: { take: 1, select: { id: true } },
      },
    });
    if (!os) return { criados: 0 };

    const ref = partesBR(os.dataConclusao ?? new Date()); // mês/ano de Brasília
    const mesReferencia = ref.mes + 1;
    const anoReferencia = ref.ano;

    let criados = 0;

    // Relatórios individuais por atividade concluída (só com mais de uma atividade: com uma, o geral é o relatório)
    const atividadesConcluidas = os.atividades.filter((a) => a.status === "CONCLUIDA");
    for (const a of relatoriosDeAtividadeAGerar(os.atividades, os.relatorios)) {
      // Número pelo contador da empresa (rótulo = ano de referência), sob trava, na transação do INSERT
      await comNumero(empresaId, "relatorio_os", (numero, t) => t.relatorioOs.create({
        data: {
          empresaId,
          ordemServicoId: os.id,
          atividadeId: a.id,
          contratoId: os.contratoId,
          numero,
          tipo: "MANUTENCAO",
          escopo: "ATIVIDADE",
          resumoAutomatico: resumoAtividade(a),
          mesReferencia,
          anoReferencia,
          status: "RASCUNHO",
          tokenPublico: crypto.randomUUID(),
        },
      }), { db: tx });
      criados++;
    }

    // Relatório geral consolidado
    const temGeral = os.relatorios.some((r) => r.escopo === "GERAL");
    if (!temGeral) {
      const resumoGeral = `${os.atividades.length} atividade(s) · ${atividadesConcluidas.length} concluída(s)`;
      await comNumero(empresaId, "relatorio_os", (numero, t) => t.relatorioOs.create({
        data: {
          empresaId,
          ordemServicoId: os.id,
          contratoId: os.contratoId,
          numero,
          tipo: tipoRelatorioGeral(os.pmocExecucoes.length > 0),
          escopo: "GERAL",
          resumoAutomatico: resumoGeral,
          mesReferencia,
          anoReferencia,
          status: "RASCUNHO",
          tokenPublico: crypto.randomUUID(),
        },
      }), { db: tx });
      criados++;
    }

    return { criados };
  });
}

/**
 * G4: as atividades concluídas que ganham relatório próprio. Com uma atividade só na OS, nenhuma: o relatório geral
 * é o mesmo conteúdo e seria um segundo relatório (duplicado) do mesmo serviço.
 */
export function relatoriosDeAtividadeAGerar<A extends { id: string; status: string }>(
  atividades: A[], relatorios: { escopo: string; atividadeId: string | null }[],
): A[] {
  if (atividades.length <= 1) return [];
  return atividades.filter((a) => a.status === "CONCLUIDA"
    && !relatorios.some((r) => r.escopo === "ATIVIDADE" && r.atividadeId === a.id));
}

/**
 * O número do relatório da atividade: o registro dela (escopo ATIVIDADE) ou, na OS de uma atividade só, o do relatório
 * geral (G4: ela não ganha registro próprio). null = nenhum ainda (o documento usa o número da OS).
 */
export async function numeroDoRelatorioDaAtividade(empresaId: string, osId: string, atividadeId: string) {
  return prisma.relatorioOs.findFirst({
    where: {
      empresaId,
      OR: [
        { atividadeId, escopo: "ATIVIDADE" },
        { ordemServicoId: osId, escopo: "GERAL", ordemServico: { atividades: { none: { id: { not: atividadeId } } } } },
      ],
    },
    orderBy: [{ escopo: "asc" }, { criadoEm: "desc" }], // ATIVIDADE vem antes de GERAL (ordem do enum)
    select: { numero: true },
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
  // fotos que moram no armazenamento (Fase 1); por referência, nenhum arquivo é lido
  if (carga === "conteudo") await resolverFotosServico(relatorio.ordemServico.atividades);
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
      respostas: { include: { campo: { select: { label: true, tipo: true } } } },
      ...SELECT_HORAS,
      ...includeAtendimento(carga),
      ordemServico: {
        include: {
          empresa: true,
          cliente: true,
          // R4: a LOCALIZAÇÃO atendida com o endereço dela (antes saía o endereço principal do cliente)
          unidade: { select: { id: true, nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true, cep: true } },
          contrato: {
            select: { numero: true, artNumero: true, responsavelTecnico: { select: { nome: true, crea: true } } },
          },
          ...SELECT_PMOC_DA_OS, // o RT e a ART do plano, quando a OS veio de um PMOC
        },
      },
    },
  });
  if (!atividade || atividade.id !== atividadeId) return null;
  // fotos que moram no armazenamento (Fase 1); por referência, nenhum arquivo é lido
  if (carga === "conteudo") await resolverFotosServico([atividade]);
  // PJ4.2 (decisão 8): as especialidades do técnico conforme a configuração da empresa (desligada: saem vazias)
  Object.assign(atividade, conformeEspecialidades(atividade, await mostrarEspecialidades(atividade.empresaId)));
  // Parte 6: o formulário marcado Privado na OS não sai no relatório da atividade (é do cliente)
  Object.assign(atividade, semFormulariosPrivados({ atividades: [atividade] }, await chavesPrivadas(atividade.ordemServicoId, atividade.empresaId)).atividades[0]);

  const os = { ...atividade.ordemServico, pmoc: pmocDaOs(atividade.ordemServico) };
  // SÓ os equipamentos atendidos nesta atividade, cada um com o checklist, as fotos e a observação dele
  const { blocos: atendidos, fotosServico } = blocosAtendidos([atividade], os.unidade?.nome ?? null);
  const adicionais = adicionaisDe([atividade]);

  const empresaId = atividade.empresaId;
  // R4: a foto do cadastro na miniatura do cabeçalho de cada equipamento (sem ela, o ícone do tipo)
  const equipamentos = await comFotoCadastro(empresaId, atendidos, carga);
  const [rel, materiais, aceite, config, cfgHigienizacao, totalDaLocalizacao, portal] = await Promise.all([
    numeroDoRelatorioDaAtividade(atividade.empresaId, os.id, atividadeId),
    // Materiais usados em campo nesta atividade (sem valores: o relatório vai para o cliente)
    prisma.atividadeMaterial.findMany({
      where: { atividadeId, removidoEm: null }, orderBy: { criadoEm: "asc" },
      select: {
        id: true, descricao: true, quantidade: true, unidade: true, equipamento: { select: { nome: true, modelo: true } },
        // A17: fabricante e registro do produto (o "Produto usado" da higienização)
        produto: { select: { nome: true, fabricante: true, registro: true } },
      },
    }),
    // O aceite do cliente (é da OS): quem, quando e a assinatura, quando já confirmou
    prisma.osAceite.findFirst({
      where: { ordemServicoId: os.id, situacao: "CONFIRMADO" },
      select: { nome: true, assinatura: true, confirmadoEm: true, metodo: true },
    }),
    // R4: as seções (Configurações › Impressão da OS), o padrão da higienização e o escopo da localização
    getConfigRelatorio(empresaId),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { relatorioHigienizacao: true } }),
    os.unidade ? prisma.equipamento.count({ where: { empresaId, unidadeId: os.unidade.id, ativo: true } }) : Promise.resolve(null),
    // A entrada para o portal do cliente: só com o módulo ligado e o portal liberado para este cliente
    os.cliente.portalAtivo ? temModulo(empresaId, "portal") : Promise.resolve(false),
  ]);

  // Os blocos dos equipamentos já como o documento mostra (vistoria sem faixas de antes/depois, situação conforme a seção)
  const { blocos, ...conteudo } = montarConteudoAtividade({
    tipoOs: atividade.tipoOs, atividade, cliente: os.cliente, unidade: os.unidade, blocos: equipamentos,
    totalDaLocalizacao, higienizacaoPadrao: higienizacaoSalva(cfgHigienizacao?.relatorioHigienizacao), config,
    materiaisLancados: materiais.flatMap((m) => (m.produto ? [m.produto] : [])),
  });

  return {
    empresa: os.empresa, os, atividade, equipamentos: blocos, adicionais, fotosServico, numero: rel?.numero ?? os.numero, // DOC-70: sem relatório registrado, o número da OS (nunca a palavra "RELATÓRIO")
    conteudo,
    /** O código impresso no PDF e no rodapé do link: confere que o papel é o mesmo documento do link */
    verificacao: { codigo: codigoVerificacao(atividade.tokenRelatorio) },
    portal: !!portal,
    materiais: materiais.map((m) => ({
      id: m.id, descricao: m.descricao, quantidade: m.quantidade.toNumber(), unidade: m.unidade, equipamento: m.equipamento ? m.equipamento.nome || m.equipamento.modelo : null,
    })),
    aceite: aceite ? { nome: aceite.nome, assinatura: aceite.assinatura, confirmadoEm: aceite.confirmadoEm, noLocal: aceite.metodo === "LOCAL" } : null,
  };
}
