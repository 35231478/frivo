import { ladosDosEquipamentos } from "@/lib/checklist/lado-unidade-server";
import { modelosDaAtividade, SELECT_ATIVIDADE_MODELO } from "@/lib/checklist/modelos-server";
import { comissaoParaRetrato, sincronizarExecutor } from "@/lib/comissoes/executor-server";
import { motivosDaEmpresa, naoConcluidaParaRetrato, pausaParaRetrato } from "@/lib/pausas/servidor";
import { NextRequest, NextResponse } from "next/server";
import type { Session } from "next-auth";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { modeloEmUso } from "@/lib/relatorio-os/modelos";
import { itensDoChecklist, itensNaConclusao, respostasDoChecklist, type ItemChecklist } from "@/lib/formularios/checklist-novo";
import { apresentarEquipamento, carregarExecucao, SELECT_EQUIP_EXECUCAO } from "@/lib/execucao/dados";
import { WHERE_QR_VALIDO } from "@/lib/qrcode-server";
import { itensDoPerfil, perfilDoTipoOs } from "@/lib/os/perfil-tipo-os";
import { tipoDoItem, type TipoRespostaItem } from "@/lib/checklist/tipo";
import { cartaoDaAtividade } from "@/lib/tecnico/dia";
import { statusNoApp } from "@/lib/tecnico/somente-leitura";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { aplicarPrivacidade } from "@/lib/tecnico/cartao";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { cadastroParaRetrato, usosParaRetrato } from "@/lib/execucao/cadastro-campo";
import { cadastradosEmCampoPor } from "@/lib/execucao/desfazer-cadastro";
import { desvinculoParaRetrato } from "@/lib/execucao/desvincular-equipamento";
import { avisoParaRetrato, avisosDeHoje, whatsappDoCliente } from "@/lib/execucao/aviso-cliente";
import { relatorioParaRetrato } from "@/lib/execucao/relatorio-envio";
import { andamentoParaRetrato } from "@/lib/execucao/andamento-server";
import { comentariosDaOs, ondeTecnicoVe, principalParaMim } from "@/lib/execucao/comentarios";
import { aceiteParaRetrato } from "@/lib/os/aceite-server";
import { soAsOsDaAgenda, type QuemVe } from "@/lib/escopo/proprios";
import { comMarcaDoCampo, type Permissoes } from "@/lib/permissoes";
import { podeColherAceite } from "@/lib/os/aceite";
import { comMateriaisPrevistos } from "@/lib/tecnico/o-que-levar-server";
import { materiaisDaAtividade, materiaisDoEscritorio, separadoDaOsParaUso } from "@/lib/execucao/materiais-campo";
import { donosVisiveis } from "@/lib/chat/encarregado-servidor";
import { visivelNaOs } from "@/lib/chat/canais";
import { orcamentoParaRetrato } from "@/lib/execucao/precisa-orcamento";
import { materialPadraoParaRetrato } from "@/lib/execucao/material-padrao";
import { semMaterialParaRetrato } from "@/lib/execucao/sem-material";
import { acompanhanteParaRetrato } from "@/lib/execucao/acompanhante";
import { autoriaParaRetrato } from "@/lib/execucao/autoria";
import { continuidadeParaRetrato } from "@/lib/os/continuidade-server";
import { antesDeComecarParaRetrato } from "@/lib/tecnico/antes-de-comecar-server";
import { contarParaRetrato } from "@/lib/ia/contar-server";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { fichasParaRetrato } from "@/lib/execucao/ficha-equipamento";
import { correcaoParaRetrato } from "@/lib/equipamento/alteracoes-campo-server";
import { cadastroEmCampo, modoCorrecaoEfetivo, permissaoEquipamento } from "@/lib/tecnico/permissao-equipamento";
import { marcaDaAtividade } from "@/lib/execucao/marca-retrato";
import { presentesDaAtividade } from "@/lib/equipes/presentes-server";
import { fotosExternaParaRetrato, sugestoesExternaParaRetrato } from "@/lib/execucao/unidade-externa-campo";

type Params = { params: Promise<{ atividadeId: string }> };

/** A leitura que já saiu e é esperada adiante. Se outra falhar antes, o erro dela não fica solto; quem espera recebe o erro */
const emCurso = <T,>(leitura: Promise<T>): Promise<T> => { leitura.catch(() => {}); return leitura; };

/**
 * Tudo o que o app precisa para executar a atividade SEM sinal (guardado no aparelho): o cartão
 * (cliente, endereço, rota), a execução por equipamento (checklist do tipo, respostas, fotos, o que
 * falta), os serviços adicionais e a lista de equipamentos ativos da unidade (para vincular o que faltou).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const { atividadeId } = await params;
  const empresaId = guard.session.user.empresaId;
  const escopo = escopoDaSessao(guard.session);
  // Só a marca do que já foi gravado (a OS aberta em dupla pergunta de tempos em tempos: lib/execucao/marca-retrato).
  // No retrato, ela é lida ANTES dos dados: uma gravação no meio só faz o app baixar de novo
  const marca = await marcaDaAtividade(empresaId, atividadeId, filtroEscopo(escopo));
  if (marca && new URL(req.url).searchParams.get("marca")) return NextResponse.json({ marca }, { headers: { "Cache-Control": "private, no-store" } });
  // Permissões do app (Equipes › App do colaborador): dado do cliente oculto nem sai do servidor
  const [cartao, config] = await Promise.all([cartaoDaAtividade(empresaId, atividadeId, filtroEscopo(escopo)), carregarConfigApp(empresaId)]);
  if (!cartao) {
    const existe = escopo.restrito && await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { id: true } });
    return existe
      ? NextResponse.json({ erro: MSG_FORA_DO_ESCOPO, foraDoEscopo: true }, { status: 403 })
      : NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  }
  const lendoDaOs = emCurso(leiturasDaOs(empresaId, atividadeId, { cartao, config, user: guard.session.user, tecnicoId: escopo.tecnicoId }));
  const { role } = guard.session.user, permissoes = comMarcaDoCampo(guard.session.user.permissoes as Permissoes);
  // Perfil "Só os próprios" (parceiro, prestador): nada de outra OS sai daqui
  const soDele = soAsOsDaAgenda(guard.session.user as QuemVe);
  const [execucao, aceite, avisos] = await Promise.all([
    carregarExecucao(empresaId, cartao.osId, atividadeId),
    // Aceite do cliente na conclusão da OS: só vai para quem pode colher (N12: OS › Editar ou OS › Concluir)
    podeColherAceite(permissoes, role) ? aceiteParaRetrato(empresaId, cartao.osId, atividadeId) : null,
    // O que já foi avisado ao cliente hoje ("A caminho" / "Cheguei")
    avisosDeHoje(atividadeId),
  ]);
  if (!execucao) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  const { clienteId, unidadeId } = execucao.os;
  // OS cancelada no escritório: o app mostra a atividade como cancelada (só leitura) e sem nada que fale com o cliente
  const osCancelada = execucao.os.status === "CANCELADA";
  const doLocal = unidadeId ? { unidadeId } : { unidade: { clienteId } };
  const [daUnidade, inativosComEtiqueta, avisoCliente, whatsapp] = await Promise.all([
    prisma.equipamento.findMany({
      where: { empresaId, ativo: true, ...doLocal },
      orderBy: [{ localizacao: "asc" }, { nome: "asc" }],
      // app-07: criadoEm ordena as sugestões de Sala e Setor (os usados por último primeiro)
      select: { ...SELECT_EQUIP_EXECUCAO, unidadeId: true, criadoEm: true, qrcode: { select: { tokenPublico: true, codigo: true } } },
    }),
    // 31/12: a etiqueta colada no aparelho pode estar num cadastro inativo (o cadastro em dobro): o app a reconhece sem sinal
    prisma.equipamento.findMany({
      where: { empresaId, ativo: false, qrcode: { is: WHERE_QR_VALIDO }, ...doLocal },
      orderBy: { nome: "asc" },
      select: { ...SELECT_EQUIP_EXECUCAO, unidadeId: true, qrcode: { select: { tokenPublico: true, codigo: true } } },
    }),
    // Aviso ao cliente ("A caminho" / "Cheguei"), se a empresa permite: o nome da empresa para a mensagem (o WhatsApp
    // do cliente não sai para o app: app de campo, item 2)
    osCancelada ? null : avisoParaRetrato(empresaId, config, cartao.osId),
    // O WhatsApp do topo da OS (1 toque)
    osCancelada ? null : whatsappDoCliente(empresaId, config, cartao.osId),
  ]);
  // P-05: a permissão do perfil decide quem pode (Equipamentos › Criar e Editar); a empresa decide se o app oferece
  // Assinatura do Frivo em atraso: a OS em andamento continua com as permissões do perfil (lib/permissoes)
  const permEquip = permissaoEquipamento(permissoes, role);
  // Cadastro em campo (se a empresa permite e o perfil cria equipamento): unidade, tipos que já existem e sugestões de local
  const lendoCadastro = emCurso(cadastroParaRetrato(empresaId, cadastroEmCampo(config, permEquip.criar), { clienteId, unidadeId }, daUnidade));
  // VRF e multi-split: de que lado é cada unidade do local (vincular sem sinal já abre com os itens dela)
  const lendoLados = emCurso(ladosDosEquipamentos(empresaId, daUnidade.map((e) => e.id)));
  // Checklist de cada tipo da unidade — e, com o cadastro em campo, de cada tipo que dá para escolher:
  // vincular ou cadastrar sem sinal já mostra o checklist do equipamento novo
  // Faixa esperada como número (o app alerta fora dela, também sem sinal); T2 (12): o texto longo como tipo de resposta
  type ItemDoTipo = Pick<ItemChecklist, "id" | "texto" | "pedirFoto" | "pedirObservacao" | "ativo" | "ordem" | "unidade" | "grandeza"> & { tipoResposta: TipoRespostaItem; valorMin: number | null; valorMax: number | null };
  const lendoChecklists = emCurso((async () => {
    const porTipo: Record<string, ItemDoTipo[]> = {};
    const tipoIds = [...new Set([...daUnidade.map((e) => e.tipoEquipamentoId), ...((await lendoCadastro)?.tipos ?? []).map((t) => t.tipoEquipamentoId)].filter((x): x is string => !!x))];
    if (!tipoIds.length) return porTipo;
    // D10: de cada tipo, o modelo desta atividade (o do tipo da OS, senão o geral; congelado se ela já começou) —
    // o mesmo que a execução e o escritório usam
    const atividadeModelo = (await lendoDaOs)[6];
    const modelos = atividadeModelo ? await modelosDaAtividade(atividadeModelo, tipoIds) : new Map<string, string | null>();
    // atividade concluída: os itens como estavam ao concluir (o mesmo que a execução)
    const concluidaEm = execucao.atividade.status === "CONCLUIDA" && execucao.atividade.concluidaEm ? new Date(execucao.atividade.concluidaEm) : null;
    // Formulários, modelo único: os itens do modelo novo quando a cópia foi feita; senão, os de hoje (mesmos campos)
    const [itensDosModelos, respostas] = await Promise.all([
      itensDoChecklist(empresaId, modelos), concluidaEm ? respostasDoChecklist(empresaId, { atividadeId }) : [],
    ]);
    // T2 (8): o mesmo recorte da execução — com as abas Antes/Depois, sem os itens "Foto antes"/"Foto depois"
    for (const { id, tipoEquipamentoId, texto, pedirFoto, pedirObservacao, ativo, ordem, tipoResposta, formatoResposta, unidade, grandeza, valorMin, valorMax } of
      itensDoPerfil(itensNaConclusao(itensDosModelos, respostas, concluidaEm), perfilDoTipoOs(execucao.atividade.tipoOs)))
      (porTipo[tipoEquipamentoId] ??= []).push({
        id, texto, pedirFoto, pedirObservacao, ativo, ordem, tipoResposta: tipoDoItem({ tipoResposta, formatoResposta }), unidade, grandeza,
        valorMin: valorMin?.toNumber() ?? null, valorMax: valorMax?.toNumber() ?? null,
      });
    return porTipo;
  })());
  // O nome da unidade do cliente vem junto de cada equipamento: sem "Exibir dados do cliente", sai também
  const semUnidade = <T extends { unidade: string | null }>(e: T): T => (config.exibirDadosCliente ? e : { ...e, unidade: null });
  // Item 12 (A30+A31): as fotos da unidade externa (só os endereços da rota do app) dos equipamentos da OS e da unidade
  // A24/A30: e os dados da externa sugeridos em campo, ainda a conferir (a empresa no "só sugere"): o app mostra à parte
  const idsExterna = [...execucao.equipamentos.map((q) => q.equipamento.id), ...daUnidade.map((e) => e.id)];
  // Velocidade (g2-73): as leituras abaixo não dependem umas das outras e saem juntas
  const [naoConcluida, autoria, meusCadastros, desvincular, fotosExterna, sugeridas, prazos] = await Promise.all([
    // B10 (auditoria 05/12): a visita encerrada como "Não concluída" (esperando nova data do escritório) vem do servidor
    naoConcluidaParaRetrato(atividadeId),
    // N8/N10: quem mexe no quê (o sinal `podeMexer`, sem o id do autor) e o colega que mexeu no equipamento depois
    autoriaParaRetrato(execucao, { empresaId, usuarioId: guard.session.user.id, tecnicoId: escopo.tecnicoId }),
    // N6: os equipamentos desta OS que quem está com o aparelho cadastrou em campo (ele pode desfazer antes de concluir)
    cadastradosEmCampoPor(empresaId, cartao.osId, guard.session.user.id, execucao.equipamentos.map((q) => q.equipamento.id)),
    // T5: quem pode tirar cada equipamento da OS (vinculado em campo por ele, colegas com registros nele) e se ele é o responsável
    config.desvincularEquipamento
      ? desvinculoParaRetrato(empresaId, cartao.osId, atividadeId, guard.session.user.id, escopo.tecnicoId)
      : null,
    fotosExternaParaRetrato(empresaId, idsExterna).catch(() => new Map()),
    sugestoesExternaParaRetrato(empresaId, idsExterna).catch(() => new Map()),
    // GER-05: os dias de aviso da garantia vão com o equipamento (o app decide "vence em" com eles, sem sinal também)
    prazosAvisoDaEmpresa(empresaId),
  ]);
  const cadastro = await lendoCadastro;
  // A26: a continuidade (a atividade anterior da OS: quem fez, o resumo e o "Recado para a próxima equipe") e a
  // conversa da OS (ligada na empresa e se ainda aceita mensagem; a chave abre em /api/tecnico/conversas?c=). g2-59:
  // `souEu` diz se a anterior (ou o recado) foi de quem está com o aparelho. P-08: sem anterior na OS, a de outra OS
  // da mesma unidade (90 dias, mesmos equipamentos), se a empresa não desligou
  // Frivo IA: o "Antes de começar" (até 3 linhas dos registros do local; módulo desligado ou nada a dizer = null). A
  // linha da última visita aponta para o "Atendimento anterior" quando ele existe (não repete). Falhou: a OS abre sem ele
  // Velocidade (empresa grande): estas leituras não dependem umas das outras e só leem; saem juntas (antes, uma por
  // vez: ~1 s no app com o banco a 2 ms). A comissão grava só o que é dela, e nenhuma das outras lê isso
  // A9: "Quem está com você hoje?" (se pergunta, se já informou e as pessoas da atividade), sem sinal também
  const lendoVisita = emCurso(Promise.all([
    presentesDaAtividade(empresaId, atividadeId),
    continuidadeParaRetrato(empresaId, cartao.osId, atividadeId, { usuarioId: guard.session.user.id, tecnicoId: escopo.tecnicoId }, { outrasOs: config.anteriorOutrasOs && !soDele })
      .then(async (c) => [c, soDele ? null : await antesDeComecarParaRetrato(empresaId, cartao.osId, atividadeId, {
        anterior: c.anterior, naoConcluidaAgora: !!naoConcluida, quem: { permissoes, role },
      }).catch(() => null)] as const),
    pausaParaRetrato(atividadeId),
    orcamentoParaRetrato(empresaId, atividadeId),
    semMaterialParaRetrato(empresaId, atividadeId),
    acompanhanteParaRetrato(empresaId, atividadeId, config),
    motivosDaEmpresa(empresaId),
    correcaoParaRetrato(empresaId, modoCorrecaoEfetivo(config.corrigirEquipamento, permEquip.editar), cadastro).catch(() => null),
    relatorioParaRetrato(empresaId, atividadeId),
    temModulo(empresaId, "equipamentos"), temModulo(empresaId, "qrcodes"), temModulo(empresaId, "frivoIa"),
  ]));
  // COM-2B: a comissão de quem está com o aparelho, por equipamento (só o valor dele; a conta é do servidor).
  // Antes, a conta desta OS é refeita: o que o app acabou de enviar já volta "Prevista" (confirmada) no retrato.
  // Com o Desempenho desligado (Loja de Módulos) a conta continua — é fato da OS, como o material consumido
  // — mas o app não mostra comissão nenhuma
  const lendoComissao = emCurso(sincronizarExecutor(empresaId, { osIds: [cartao.osId] })
    .then(async () => ((await temModulo(empresaId, "desempenho")) ? comissaoParaRetrato(empresaId, atividadeId, guard.session.user.id) : null))
    .catch(() => null));
  // Leva campo (item 16): o material padrão por equipamento dos serviços da OS (sem preço nem custo) e a capacidade
  // de cada equipamento da OS e da unidade: o app monta a lista pronta ao concluir, sem sinal também
  // Item 7 (2ª rodada): a ficha de cada equipamento DA OS (cadastro, selos, histórico), guardada no aparelho. O
  // histórico só com Equipamentos › Visualizar; o valor das peças só sem "Esconder valores". Falhou: a OS abre sem ela
  // Frivo IA: "Contar o que foi feito" (módulo ligado e permissão de responder o checklist; null = o botão some) e se a
  // OS é do PMOC (todo item pede confirmação um a um). Falhou: a OS abre sem o botão
  const [materialPadrao, contar, fichas] = await Promise.all([
    materialPadraoParaRetrato(empresaId, cartao.osId, [...execucao.equipamentos.map((q) => q.equipamento.id), ...daUnidade.map((e) => e.id)]),
    contarParaRetrato(empresaId, cartao.osId, { permissoes, role }).catch(() => null),
    fichasParaRetrato(empresaId, atividadeId, execucao.equipamentos.map((q) => q.equipamento.id), config, { permissoes, role, semHistorico: soDele }).catch(() => null),
  ]);
  const [presentes, [continuidade, antes], pausa, orcamento, semMaterial, acompanhante, motivos, correcao, relatorio, modEquipamentos, modQrcodes, modFrivoIa] = await lendoVisita;
  const [materiais, andamento, comentarios, separado, doEscritorio, [comMateriais]] = await lendoDaOs;
  const [checklistsPorTipo, lados, comissao] = await Promise.all([lendoChecklists, lendoLados, lendoComissao]);
  const comFotosExterna = <T extends { id: string }>(e: T): T => ({
    ...e, garantiaAvisoDias: prazos.garantiaEquipamento, ...(fotosExterna.has(e.id) && { fotosExterna: fotosExterna.get(e.id) }), ...(sugeridas.has(e.id) && { externaSugerida: sugeridas.get(e.id) }),
  });
  return NextResponse.json({
    cartao: aplicarPrivacidade(comMateriais, config),
    execucao: {
      ...execucao,
      atividade: { ...execucao.atividade, status: statusNoApp(execucao.atividade.status, execucao.os.status) },
      // B2 (auditoria 05/12): a OS cancelada é SÓ LEITURA no app — a trava vinha só do status da atividade (que cancelar
      // a OS não mexe): a tela seguia editável e tudo o que o técnico gravava voltava recusado depois. B10: idem a visita
      // encerrada como não concluída
      bloqueada: execucao.bloqueada || statusNoApp(execucao.atividade.status, execucao.os.status) === "CANCELADA" || !!naoConcluida,
      naoConcluida,
      equipamentos: autoria.equipamentos.map((q) => ({
        ...q, equipamento: comFotosExterna(semUnidade(q.equipamento)), ...(meusCadastros.has(q.equipamento.id) && { cadastradoPorMim: true }),
        ...(desvincular?.porEquipamento.get(q.equipamento.id) && { desvinculo: desvincular.porEquipamento.get(q.equipamento.id) }),
      })),
      // Serviço adicional: a decisão de cobrança (e o preço) é do escritório e não vai para o app —
      // só o sinal de que já foi avaliado, para o app travar a edição
      adicionais: autoria.adicionais.map(({ statusCobranca, ...a }) => ({ ...a, cobrancaDecidida: statusCobranca !== "A_AVALIAR" })),
      fotosServico: autoria.fotosServico,
      avisos,
      materiais,
      separado,
      doEscritorio,
      // A28: sem "Exibir dados do cliente", o cliente e a unidade da OS não saem nas mensagens
      comentarios: config.exibirDadosCliente ? comentarios : comentarios.map((m) => (m.os ? { ...m, os: { ...m.os, cliente: "", local: "" } } : m)),
      // D1: a pausa aberta (o app mostra "Pausada — motivo" e Retomar)
      pausa,
      // Leva campo (item 23): "Precisa de orçamento" (a marca e se o tipo da OS já pede ao concluir)
      orcamento,
      // A17: "Não usei material" (quem e quando), para o passo Materiais do Concluir
      ...(semMaterial ? { semMaterial } : {}),
      // Item 4 (2ª rodada): "Acompanhado por" no Concluir (o modo do tipo, o gravado e a sugestão, sem chamada nova)
      ...(acompanhante ? { acompanhante } : {}),
      // Item 9 (2ª rodada, A22+A33): como a empresa usa a Situação (o app calcula o que falta com elas, sem sinal também)
      // Desinstalação: o aparelho foi retirado, não há Situação a informar (lib/relatorio-os/modelos › semSituacao)
      regrasSituacao: modeloEmUso(execucao.atividade.tipoOs)?.semSituacao ? { ...config.situacaoEquipamento, situacao: "DESLIGADA" as const } : config.situacaoEquipamento,
    },
    // D1: os motivos de pausa da empresa (o técnico pausa sem sinal também)
    motivosPausa: motivos.map(({ id, nome, tipo, pedeTexto }) => ({ id, nome, tipo, pedeTexto })),
    equipamentosUnidade: daUnidade.map(({ qrcode, ...e }) => ({ ...comFotosExterna(semUnidade(apresentarEquipamento(e))), ...(lados.has(e.id) && { lado: lados.get(e.id) }), tipoEquipamentoId: e.tipoEquipamentoId, qr: qrcode })),
    etiquetasInativas: inativosComEtiqueta.flatMap(({ qrcode, unidadeId: doLocal, ...e }) => {
      if (!qrcode) return [];
      const { id, titulo, local, ambiente } = apresentarEquipamento(e);
      // OS sem local: a troca só vale entre equipamentos do mesmo local
      return [{ id, titulo, local, ambiente, qr: qrcode, ...(!unidadeId && { alvos: daUnidade.filter((u) => u.unidadeId === doLocal).map((u) => u.id) }) }];
    }),
    checklistsPorTipo,
    // app-07: a sala e o setor de cada equipamento do local, com quando e se foi cadastrado nesta OS (as sugestões)
    cadastro: cadastro && { ...cadastro, usos: usosParaRetrato(daUnidade, meusCadastros) },
    // A24: o "Corrigir" da ficha (o modo da empresa; null = desligado). Os tipos só vão aqui sem o cadastro em campo.
    // P-05: sem "Equipamentos › Editar", "com conferência" vira "só sugere"
    correcao,
    // T5: desligado na empresa = null (o app não oferece o desvincular)
    desvincular: desvincular && { lider: desvincular.lider },
    avisoCliente,
    aceite,
    // Campos-ponte do app: sem Equipamentos some o vínculo pela lista; sem QR Codes, a leitura de etiqueta
    andamento,
    whatsapp,
    // O relatório da visita (link com token): o técnico manda ao cliente pelo WhatsApp ao concluir
    relatorio,
    // Fase 4: frivoIa = o Concluir pede o rascunho à IA (desligado: só o texto de base, sem pedido)
    modulos: { equipamentos: modEquipamentos, qrcodes: modQrcodes, frivoIa: modFrivoIa },
    comissao,
    materialPadrao,
    continuidade,
    antes,
    // Frivo IA: "Contar o que foi feito" (null = o botão some), lido junto com as fichas
    contar,
    fichas,
    // A9: "Quem está com você hoje?" (lido junto com o material padrão e as fichas): `eu` é quem está com o aparelho
    presentes: presentes && { ...presentes, eu: presentes.pessoas.find((t) => t.id === escopo.tecnicoId)?.id ?? null },
    marca,
    geradoEm: new Date().toISOString(),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * O que só depende do cartão da visita. Velocidade: o app baixa a agenda inteira, visita por visita, e estas leituras iam
 * uma depois da outra (~400 ms em cada visita); agora saem junto com a execução, e o resto sai assim que tem o que precisa.
 */
const leiturasDaOs = (empresaId: string, atividadeId: string, { cartao, config, user, tecnicoId }: {
  cartao: NonNullable<Awaited<ReturnType<typeof cartaoDaAtividade>>>; config: Awaited<ReturnType<typeof carregarConfigApp>>;
  user: Session["user"]; tecnicoId: ReturnType<typeof escopoDaSessao>["tecnicoId"];
}) => Promise.all([
  // Materiais usados em campo nesta atividade (sem valores; "meu" = lançado por quem está com o aparelho)
  // Atividade esquecida em andamento (limite, jornada, última gravação)
  // D5: o separado desta OS por produto (o app soma ao saldo do catálogo para avisar "vai ficar negativo")
  materiaisDaAtividade(empresaId, atividadeId, user.id), andamentoParaRetrato(empresaId, atividadeId),
  // Comentários da OS (conversa interna com o escritório; o cliente nunca vê)
  // (a citação de outra conversa só aparece se o técnico pode ver a original)
  // CHAT-2: na OS, a mensagem do encarregado só para o técnico dono, os líderes dele e o admin
  (async () => {
    const { donos } = await donosVisiveis(empresaId, user.id, tecnicoId);
    return comentariosDaOs(empresaId, cartao.osId, user.id, {
      visivel: ondeTecnicoVe(user.id, tecnicoId, donos),
      // varredura do chat: da principal, só a para todos, a para ele e a dele (a "para outro técnico" da OS, não)
      canais: { AND: [visivelNaOs(user, donos, { dono: user.id }), principalParaMim(user.id)] },
    });
  })(),
  separadoDaOsParaUso(empresaId, cartao.osId),
  // O que o escritório já separou ou usou nesta OS (o técnico não lança de novo o que já foi baixado)
  materiaisDoEscritorio(empresaId, cartao.osId),
  // "O que levar": os materiais previstos desta OS (opção da empresa desligada = nada sai)
  comMateriaisPrevistos(empresaId, [cartao], config.oQueLevar),
  prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: SELECT_ATIVIDADE_MODELO }),
]);
