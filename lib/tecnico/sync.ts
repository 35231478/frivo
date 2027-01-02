/**
 * Sincronização do app do técnico (offline-first). O aparelho guarda cada gravação como uma
 * OPERAÇÃO com id próprio (uuid) e manda a fila quando o sinal volta. Aqui:
 *  - cada operação vira a MESMA ação da tela da OS (lib/execucao/acoes) — mesmas regras e travas;
 *  - IDEMPOTENTE: operação já aplicada (sync_operacoes) devolve o resultado guardado, sem gravar de
 *    novo — reenviar depois de perder a resposta não duplica nada;
 *  - INCREMENTAL: cada operação grava só os campos dela; nada que já subiu é apagado por outra;
 *  - a ordem vale POR ATIVIDADE: se uma operação falha, as seguintes da mesma atividade ficam para a
 *    próxima rodada (não se conclui com uma resposta anterior pendente); as de outras atividades seguem;
 *  - a execução é do técnico: a gravação dele vale (a última), item a item.
 */
import { naoConcluidaSchema, pausarSchema, retomarSchema } from "@/lib/pausas/regras";
import { naoConcluirAtividade, pausarAtividade, retomarAtividade } from "@/lib/pausas/servidor";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { carregarContexto, EM_GRAVACAO, type Ator, type ContextoExecucao } from "@/lib/execucao/contexto";
import { conclusaoExigeResumo } from "@/lib/tecnico/config-app-server";
import {
  adicionalSchema, adicionarFoto, adicionarFotoOs, classificarFotosOs, classificarFotosOsSchema, concluirAtividade, fotoOsSchema, removerFotoOs, concluirSchema, equipamentoSchema, formularioSchema, fotoAdicional, fotoAdicionalSchema, fotoSchema,
  gravarAudio, iniciarAtividade, registrarVisualizacao, marcarEquipamento, removerAdicional, removerFoto, removerFotoAdicional, respostaSchema, responderItem,
  responderFormulario, responderFormularioDaAtividade, salvarAdicional, tudoOk, vincularEquipamentos, vincularPorQr, type ResultadoAcao,
} from "@/lib/execucao/acoes";

import { cadastroEquipamentoSchema } from "@/lib/tecnico/cadastro-equipamento";
import { cadastrarEquipamentoEmCampo } from "@/lib/execucao/cadastro-campo";
import { desfazerCadastroEquipamento } from "@/lib/execucao/desfazer-cadastro";
import { desfazerCadastroSchema } from "@/lib/tecnico/desfazer-cadastro";
import { gravarSerieEmCampo } from "@/lib/execucao/serie-campo";
import { correcaoEquipamentoSchema } from "@/lib/equipamento/alteracoes-campo";
import { avisarEtiquetaIlegivel } from "@/lib/equipamento/etiqueta-ilegivel-server";
import { colarEtiquetaQr } from "@/lib/tecnico/qr-na-ficha-server";
import { passarEtiqueta } from "@/lib/qrcodes/passar-etiqueta-server";
import { avisarEtiquetaInativa } from "@/lib/equipamento/etiqueta-inativo-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { corrigirEquipamentoEmCampo } from "@/lib/equipamento/alteracoes-campo-server";
import { MSG_CADASTRO_SEM_PERMISSAO } from "@/lib/tecnico/permissao-equipamento";
import { gravarFotoCadastroEmCampo } from "@/lib/execucao/foto-cadastro-campo";
import { fotoExternaSchema, ligarExternaSchema } from "@/lib/tecnico/unidade-externa";
import { gravarFotoExternaEmCampo, ligarExternaEmCampo, recusaDaCorrecaoNaExterna } from "@/lib/execucao/unidade-externa-campo";
import { preencherPelaEtiqueta } from "@/lib/execucao/etiqueta-campo";
import { etiquetaLidaSchema } from "@/lib/tecnico/etiqueta-sem-sinal";
import { desvincularEquipamento } from "@/lib/execucao/desvincular-equipamento";
import { desvincularSchema } from "@/lib/tecnico/desvincular";
import { avisoClienteSchema, horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import { avisarCliente } from "@/lib/execucao/aviso-cliente";
import { aceiteLocalSchema, recusaLocalSchema } from "@/lib/os/aceite";
import { aceiteNoLocal, recusaNoLocal } from "@/lib/os/aceite-server";
import { materialRemoverSchema, materialSchema } from "@/lib/tecnico/materiais";
import { gravarMaterial, removerMaterial } from "@/lib/execucao/materiais-campo";
import { comentarioSchema } from "@/lib/tecnico/comentarios";
import { comentarDoApp, comentarSemOsDoApp, corrigirEquipamentoDaFoto, ondeTecnicoVe } from "@/lib/execucao/comentarios";
import { devolverAQuemFez } from "@/lib/execucao/visita-de-quem-fez";
import { ENTRAM_DEPOIS_DA_TROCA, ENTRAM_DEPOIS_DE_CONCLUIDA, FECHAM_ATIVIDADE, NAO_TRAVAM, STATUS_JA_CONCLUIDA, STATUS_TECNICO_TROCADO, esperaRecusada, seguraOFechamento } from "@/lib/tecnico/offline/trava";
import { toqueSemSinal } from "@/lib/execucao/sem-sinal";
import { concluirSemEquipamento } from "@/lib/execucao/concluir-sem-equipamento";
import { motivoSemEquipamentoSchema } from "@/lib/os/sem-equipamento";
import { lerAoResponderTecnico } from "@/lib/chat/pessoas-servidor";
import { agendarPush, notificarFeitoAntesDoCancelamento } from "@/lib/push/eventos";
import { registrarFeitoAntesDoCancelamento } from "@/lib/execucao/feito-antes-do-cancelamento";
import { registrarNaoEntrou } from "@/lib/tecnico/nao-entrou-server";
import { conferirSimultanea } from "@/lib/execucao/simultaneas-server";
import { momentoDaConclusao } from "@/lib/os/conclusao-atividade";
import { precisaOrcamentoSchema } from "@/lib/tecnico/precisa-orcamento";
import { acompanhanteSchema } from "@/lib/tecnico/acompanhante";
import { gravarAcompanhante } from "@/lib/execucao/acompanhante";
import { marcarPrecisaOrcamento } from "@/lib/execucao/precisa-orcamento";
import { previstoDaAtividade, registrarMaterialSugerido } from "@/lib/execucao/material-padrao";
import { modoMateriais, previstosQueTravam, semMaterialSchema, travaMateriais } from "@/lib/tecnico/materiais-concluir";
import { marcarSemMaterial, situacaoMateriaisDaAtividade } from "@/lib/execucao/sem-material";
import { situacaoEquipamentoSchema } from "@/lib/tecnico/situacao-equipamento";
import { gravarAudioSituacao, gravarSituacaoEquipamento } from "@/lib/execucao/situacao-equipamento";
import { fotoMomentoSchema } from "@/lib/tecnico/camera-antes-depois";
import { iniciarLimpeza, moverFotoDeGrupo } from "@/lib/execucao/antes-depois";
import { exigenciasVistasSchema } from "@/lib/tecnico/exigencias-vistas";
import { listaCurta } from "@/lib/execucao/pendencias";
import { fotosFaltandoNaConclusao, recusaSemPermissao, registrarConclusaoSemFotos, resumo as resumoFotos } from "@/lib/execucao/fotos-minimas";
import { gravarPresentes } from "@/lib/equipes/presentes-server";
import { assumirVisita, devolverVisita } from "@/lib/tecnico/assumir-visita-server";
import { gravarRecado } from "@/lib/os/continuidade-server";
import { RECADO_MAX } from "@/lib/os/continuidade";

/** O técnico escreveu: leu a conversa dele até aqui (o ✓✓ das mensagens do escritório) — responder é ler. */
async function comentarELer<T extends { ok: boolean }>(ator: { empresaId: string; usuarioId: string; escopo: { tecnicoId: string | null } }, r: Promise<T>): Promise<T> {
  const res = await r;
  if (res.ok) await lerAoResponderTecnico(ator.empresaId, ator.usuarioId, ator.escopo.tecnicoId);
  return res;
}
import { despesaEdicaoSchema, despesaExclusaoSchema, despesaSchema, SEM_OS } from "@/lib/tecnico/despesas";
import { escreverNoEncarregado } from "@/lib/chat/encarregado-conversa";
import { escreverNoSetor } from "@/lib/chat/setores-servidor";
import { escreverNaConversaOsPelaAtividade } from "@/lib/chat/conversa-os-servidor";
import { restaurarLegendaFoto, editarLegendaFoto } from "@/lib/os/legenda-foto-server";
import { LEGENDA_MAX } from "@/lib/os/galeria";
import { editarDespesa, excluirDespesa, lancarDespesa, reenviarDespesa } from "@/lib/execucao/despesas";
import { registroPrimeiroAcessoSchema } from "@/lib/tecnico/primeiro-acesso";
import { registrarPrimeiroAcesso } from "@/lib/tecnico/primeiro-acesso-server";
import { fotosVeiculoSchema } from "@/lib/veiculos/pedido-fotos";
import { atenderPedidoFotos } from "@/lib/veiculos/pedido-fotos-server";
import { gravarMinhaAssinaturaDaFila, minhaAssinaturaOpSchema } from "@/lib/tecnico/assinatura-tecnico";

export const MAX_OPERACOES = 100;
/** Quanto tempo a marca de "já aplicada" fica guardada (reenvio depois disso é raríssimo) */
export const DIAS_GUARDA_OPERACAO = 30;

const id = z.string().min(1).max(64);
const ref = z.object({ id: id.optional(), clientId: id.optional() }).strict();
const base = { id: z.string().uuid("Operação sem identificador válido."), atividadeId: id, em: z.string().max(40).optional() };

export const operacaoSchema = z.discriminatedUnion("tipo", [
  z.object({ ...base, tipo: z.literal("iniciar") }).strict(),
  // OS igual ao Field (parte 14): o "Visualizado em" — a 1ª vez que o colaborador abriu a atividade no app (a hora do toque)
  z.object({ ...base, tipo: z.literal("visualizada") }).strict(),
  // "A caminho" / "Cheguei": registra o horário do toque (`em`) e avisa o cliente se ainda estiver em tempo
  z.object({ ...base, tipo: z.literal("avisoCliente"), dados: avisoClienteSchema }).strict(),
  z.object({ ...base, tipo: z.literal("resposta"), equipamentoId: id, itemId: id, dados: respostaSchema }).strict(),
  z.object({ ...base, tipo: z.literal("audio"), equipamentoId: id, itemId: id, dataUrl: z.string().min(30).nullable() }).strict(),
  z.object({ ...base, tipo: z.literal("tudoOk"), equipamentoId: id, /** Os itens que o toque marcou (ausente = versão anterior do app: os de hoje) */ itens: z.array(id).max(500).optional() }).strict(),
  z.object({ ...base, tipo: z.literal("foto"), equipamentoId: id, dados: fotoSchema }).strict(),
  z.object({ ...base, tipo: z.literal("fotoRemover"), dados: ref }).strict(),
  // A1: a foto do equipamento muda de grupo (ANTES ↔ DEPOIS), arrastando ou pelo menu; quem pode é quem pode excluir
  z.object({ ...base, tipo: z.literal("fotoMomento"), dados: fotoMomentoSchema }).strict(),
  // A1: "Iniciar limpeza" — dali em diante a câmera do equipamento manda as fotos para DEPOIS (o horário é o do toque)
  z.object({ ...base, tipo: z.literal("iniciarLimpeza"), equipamentoId: id,
    // Menos toques (22/12): o início automático no "Pronto" da câmera de antes tem "Desfazer" (volta a sem início)
    dados: z.object({ desfazer: z.literal(true) }).strict().optional() }).strict(),
  z.object({ ...base, tipo: z.literal("equipamento"), equipamentoId: id, dados: equipamentoSchema }).strict(),
  // A situação (Normal / Atenção / Parado) e o que o equipamento precisa, com o valor que o técnico via
  // (`antes`): o que o escritório corrigiu depois prevalece (lib/tecnico/situacao-equipamento)
  z.object({ ...base, tipo: z.literal("situacaoEquipamento"), equipamentoId: id, dados: situacaoEquipamentoSchema }).strict(),
  // Item 9 (A33): o áudio do "O que está acontecendo" da situação (null tira) — o mesmo áudio do checklist
  z.object({ ...base, tipo: z.literal("audioSituacao"), equipamentoId: id, dataUrl: z.string().min(30).nullable() }).strict(),
  z.object({ ...base, tipo: z.literal("formulario"), equipamentoId: id, dados: formularioSchema }).strict(),
  // O formulário do tipo de OS: uma vez por atividade, sem equipamento
  z.object({ ...base, tipo: z.literal("formularioAtividade"), dados: formularioSchema }).strict(),
  // `origem: "qr"`: incluído pelo QR lido no Meu dia (o técnico confirmou) — fica no histórico da OS
  // A26: `refazer`, os que entram de novo de propósito (já atendidos em outra atividade da OS: "Atender de novo")
  z.object({ ...base, tipo: z.literal("vincular"), equipamentoIds: z.array(id).min(1).max(200), origem: z.literal("qr").optional(), refazer: z.array(id).max(200).optional() }).strict(),
  z.object({ ...base, tipo: z.literal("scan"), valor: z.string().min(1).max(500) }).strict(),
  // Cadastro em campo: o id do equipamento novo vai DENTRO de `dados` (ainda não há vínculo para conferir)
  z.object({ ...base, tipo: z.literal("cadastrarEquipamento"), dados: cadastroEquipamentoSchema }).strict(),
  // N6: o técnico desfaz o PRÓPRIO cadastro em campo (já no servidor), antes de concluir. O equipamento vai em `dados`
  // (não no topo): ele sai da tela na hora, e o que ficou na fila "de um equipamento fora da OS" (A17) não o conta
  z.object({ ...base, tipo: z.literal("desfazerCadastroEquipamento"), dados: desfazerCadastroSchema }).strict(),
  // Correção T3: a série lida na etiqueta vai para o cadastro SEM série (um toque; só preenche o vazio — servidor confere)
  z.object({ ...base, tipo: z.literal("gravarSerie"), equipamentoId: id, dados: z.object({ numeroSerie: z.string().trim().min(1).max(80) }).strict() }).strict(),
  // Item 7 (ficha do equipamento): "Adicionar foto" no cadastro SEM foto (só preenche o vazio — servidor confere)
  // Sem etiqueta ou com ela apagada: aviso ao escritório, sem mudar o cadastro (lib/equipamento/etiqueta-ilegivel)
  z.object({ ...base, tipo: z.literal("etiquetaIlegivel"), equipamentoId: id }).strict(),
  // 24/12: "Colar etiqueta QR" sem sinal (a pessoa já confirmou no aparelho; a que não existe é criada)
  z.object({ ...base, tipo: z.literal("colarEtiquetaQr"), equipamentoId: id, dados: z.object({ valor: z.string().trim().min(1).max(500) }).strict() }).strict(),
  // 31/12: a etiqueta lida é de um cadastro inativo: passa para um ativo do mesmo local (os dois vão em `dados`: nem
  // sempre são desta OS), ou avisa o escritório (quem não pode trocar; também fora de OS)
  z.object({ ...base, tipo: z.literal("passarEtiquetaQr"), dados: z.object({ valor: z.string().trim().min(1).max(500), deEquipamentoId: id, paraEquipamentoId: id, etiquetaAtual: z.string().max(100).nullable() }).strict() }).strict(),
  z.object({ ...base, tipo: z.literal("avisarEtiquetaInativa"), dados: z.object({ valor: z.string().trim().min(1).max(500) }).strict() }).strict(),
  z.object({ ...base, tipo: z.literal("fotoCadastroEquipamento"), equipamentoId: id, dados: z.object({ dataUrl: z.string().min(30) }).strict() }).strict(),
  // Item 12 (A30+A31): a unidade externa depois do cadastro — ligar/desligar evaporadoras de uma condensadora da unidade
  // (os equipamentos vão em `dados`: são da unidade, nem sempre desta OS) e as fotos da unidade externa (no equipamento
  // que as guarda). O servidor confere de novo. Os DADOS da externa vão pela correção do cadastro (`corrigirEquipamento`)
  z.object({ ...base, tipo: z.literal("ligarExterna"), dados: ligarExternaSchema }).strict(),
  z.object({ ...base, tipo: z.literal("fotoExterna"), dados: fotoExternaSchema }).strict(),
  // A24/A30: o técnico corrige dados do equipamento (com conferência grava na hora; só sugere guarda; desligado recusa)
  z.object({ ...base, tipo: z.literal("corrigirEquipamento"), equipamentoId: id, dados: correcaoEquipamentoSchema }).strict(),
  // A23: a etiqueta lida DEPOIS do cadastro (sem sinal na hora, ou salvo sem esperar) — só preenche o vazio (servidor confere)
  z.object({ ...base, tipo: z.literal("etiquetaLida"), equipamentoId: id, dados: etiquetaLidaSchema }).strict(),
  z.object({ ...base, tipo: z.literal("adicional"), dados: adicionalSchema }).strict(),
  z.object({ ...base, tipo: z.literal("adicionalRemover"), dados: ref }).strict(),
  z.object({ ...base, tipo: z.literal("adicionalFoto"), dados: fotoAdicionalSchema }).strict(),
  z.object({ ...base, tipo: z.literal("adicionalFotoRemover"), dados: ref }).strict(),
  z.object({ ...base, tipo: z.literal("fotoOs"), dados: fotoOsSchema }).strict(),
  z.object({ ...base, tipo: z.literal("fotoOsRemover"), dados: ref }).strict(),
  // T2: o lote de fotos do serviço (que entrou como "Geral da OS", sem legenda) ganha o equipamento e a legenda
  z.object({ ...base, tipo: z.literal("fotoOsClassificar"), dados: classificarFotosOsSchema }).strict(),
  // Legenda de uma foto do serviço (só enquanto a OS não estiver encerrada: lib/os/galeria › motivoSemEditarLegenda)
  z.object({ ...base, tipo: z.literal("fotoOsLegenda"), dados: ref.extend({ legenda: z.string().max(LEGENDA_MAX) }).strict() }).strict(),
  // D4: legenda OPCIONAL da foto antes/depois do equipamento (vazia = volta à do sistema); mesma regra das do serviço
  z.object({ ...base, tipo: z.literal("fotoLegenda"), dados: ref.extend({ legenda: z.string().max(LEGENDA_MAX) }).strict() }).strict(),
  // Material usado em campo (catálogo, sem valores): `clientId` gerado no aparelho; a mesma gravação corrige a quantidade
  z.object({ ...base, tipo: z.literal("material"), dados: materialSchema }).strict(),
  z.object({ ...base, tipo: z.literal("materialRemover"), dados: materialRemoverSchema }).strict(),
  // A17: "Não usei material" no passo Materiais do Concluir (marca ou desmarca; quem e quando ficam na atividade)
  z.object({ ...base, tipo: z.literal("semMaterial"), dados: semMaterialSchema }).strict(),
  // Comentário na OS (conversa interna com o escritório): vale também com a atividade concluída
  z.object({ ...base, tipo: z.literal("comentario"), dados: comentarioSchema }).strict(),
  // CHAT-1.1: corrigir (ou tirar) o equipamento de uma foto do chat desta OS — a mensagem pelo id, ou pelo clientId se
  // ainda estava na fila; o mesmo valor de novo não muda nada; a trilha fica no histórico da OS
  z.object({ ...base, tipo: z.literal("fotoChatEquipamento"), dados: z.object({ comentario: ref, equipamentoId: id.nullable() }).strict()
    .refine((d) => !!d.comentario.id !== !!d.comentario.clientId, { message: "Mensagem inválida. Escreva de novo." }) }).strict(),
  // Despesa de campo com a foto do cupom: numa atividade (vai para a OS dela) ou fora de OS (atividadeId = "sem-os")
  z.object({ ...base, tipo: z.literal("despesa"), dados: despesaSchema }).strict(),
  // D7: corrigir ou excluir a despesa que o escritório ainda não decidiu (vai na mesma fila da despesa, atrás dela)
  z.object({ ...base, tipo: z.literal("despesaEditar"), dados: despesaEdicaoSchema }).strict(),
  z.object({ ...base, tipo: z.literal("despesaExcluir"), dados: despesaExclusaoSchema }).strict(),
  // P-23: corrigir e reenviar a despesa que o escritório recusou (os campos da correção; volta a "a decidir")
  z.object({ ...base, tipo: z.literal("despesaReenviar"), dados: despesaEdicaoSchema }).strict(),
  // D1: pausar (motivo da lista da empresa), retomar e encerrar a visita como "Não concluída — precisa voltar".
  // `clientId` da pausa gerado no aparelho: reenviar não cria outra pausa; retomar/encerrar apontam para ele
  z.object({ ...base, tipo: z.literal("pausar"), dados: pausarSchema.strict() }).strict(),
  z.object({ ...base, tipo: z.literal("retomar"), dados: retomarSchema.strict() }).strict(),
  z.object({ ...base, tipo: z.literal("naoConcluida"), visto: exigenciasVistasSchema.optional(), dados: naoConcluidaSchema.strict() }).strict(),
  // Leva campo (item 23): "Precisa de orçamento" (marca ou desmarca, com observação curta) — conferido no servidor
  z.object({ ...base, tipo: z.literal("precisaOrcamento"), dados: precisaOrcamentoSchema }).strict(),
  // Item 15 (A26 no app): o "Recado para a próxima equipe" ao encerrar sem concluir (vazio apaga) — o mesmo gravarRecado
  // da rota PUT /api/tecnico/atividades/:id/recado, pela fila (sem sinal também)
  z.object({ ...base, tipo: z.literal("recado"), dados: z.object({ texto: z.string().max(RECADO_MAX, `Recado com no máximo ${RECADO_MAX} caracteres.`).nullable() }).strict() }).strict(),
  // N13: OS sem equipamento quando o tipo exige — o motivo vai JUNTO da conclusão (sem sinal também; quem conclui OS)
  // Item 4 (2ª rodada): "Acompanhado por" confirmado ou digitado no Concluir vai JUNTO da conclusão (só do app)
  z.object({ ...base, tipo: z.literal("concluir"), /** A hora do retrato que o técnico viu (ausente = versão anterior do app) */ vistoEm: z.string().datetime({ offset: true }).optional(), /** D-81: o que o aparelho cobrou */ visto: exigenciasVistasSchema.optional(), dados: concluirSchema.extend({ semEquipamentoMotivo: motivoSemEquipamentoSchema.optional(), acompanhante: acompanhanteSchema.optional() }).strict() }).strict(),
  // Aceite do cliente no local: nome + assinatura desenhada no aparelho, depois de concluir
  z.object({ ...base, tipo: z.literal("aceite"), dados: aceiteLocalSchema }).strict(),
  // O cliente estava no local e não assinou: o motivo (o aceite segue pendente)
  z.object({ ...base, tipo: z.literal("aceiteRecusado"), dados: recusaLocalSchema }).strict(),
  // T5: tirar da OS o equipamento vinculado em campo (desvincular, apagar os registros ou movê-los para outro)
  z.object({ ...base, tipo: z.literal("desvincularEquipamento"), dados: desvincularSchema }).strict(),
  // A9: "Quem está com você hoje?", os presentes da atividade (lib/equipes/presentes-server)
  z.object({ ...base, tipo: z.literal("presentes"), dados: z.object({ tecnicoIds: z.array(id).min(1).max(50) }).strict() }).strict(),
  // Assumir visita (24/12): a de um colega da equipe, e o desfazer (lib/tecnico/assumir-visita-server)
  z.object({ ...base, tipo: z.literal("assumirVisita"), dados: z.object({ deTecnicoId: id }).strict() }).strict(),
  z.object({ ...base, tipo: z.literal("devolverVisita"), dados: z.object({}).strict() }).strict(),
  // A13: o primeiro acesso guiado (dados conferidos ou aviso ao escritório, Pix, ciência da LGPD) — sempre sem OS
  z.object({ ...base, tipo: z.literal("primeiroAcesso"), dados: registroPrimeiroAcessoSchema }).strict(),
  // Fotos do veículo pelo app: as fotos pedidas pelo escritório ("Pedir fotos ao responsável") — sempre sem OS; o
  // servidor substitui no cadastro do veículo só os ângulos enviados e marca o pedido atendido
  z.object({ ...base, tipo: z.literal("fotosVeiculo"), dados: fotosVeiculoSchema }).strict(),
  // P-25 (g4-35): "Minha assinatura" do Perfil (e do primeiro acesso), feita com ou sem sinal — sempre sem OS; a mesma
  // gravação do PUT /api/tecnico/assinatura (lib/tecnico/assinatura-tecnico)
  z.object({ ...base, tipo: z.literal("minhaAssinatura"), dados: minhaAssinaturaOpSchema }).strict(),
]);
export type Operacao = z.infer<typeof operacaoSchema>;
export const loteSchema = z.object({
  operacoes: z.array(z.unknown()).min(1).max(MAX_OPERACOES, `No máximo ${MAX_OPERACOES} operações por envio.`),
  /** Relógio do APARELHO na hora do envio: com o `em` de cada operação, dá há quanto tempo ela foi feita */
  agora: z.string().max(40).optional(),
  /** D-79: as visitas deste envio com a conclusão na fila do aparelho (já feitas inteiras; a conclusão sobe por último) */
  concluidas: z.array(z.string().max(60)).max(MAX_OPERACOES).optional(),
}).strict();

/** O que vale para o lote inteiro (não é de uma operação) */
export interface OpcoesLote {
  agoraAparelho?: string | null;
  /** D-79: as visitas já feitas inteiras no aparelho */
  concluidas?: string[];
  /** De onde o lote veio (o aparelho do técnico): fica registrado no aceite colhido no local */
  ip?: string | null; userAgent?: string | null;
  /** Quem manda o lote tem "OS › Editar" (ausente = sim: chamadas internas e testes antigos) */
  podeEditarOs?: boolean;
  /** N12: pode colher o aceite do cliente — OS › Editar ou OS › Concluir (podeColherAceite; ausente = sim) */
  podeColherAceite?: boolean;
  /** N13: tem "OS › Concluir" — concluir sem equipamento, justificando (ausente = sim) */
  podeConcluirOs?: boolean;
  /**
   * Item 12 (A30+A31): tem "Equipamentos › Editar" — ligar/desligar a unidade externa e pôr foto dela pelo app; P-05:
   * sem ela, a correção do cadastro vira sugestão (ausente = sim)
   */
  podeEditarEquipamento?: boolean;
  /** P-05: tem "Equipamentos › Criar" — o cadastro em campo (OPS_CADASTRO_EM_CAMPO; ausente = sim) */
  podeCriarEquipamento?: boolean;
  /** Item 16 (2ª rodada): tem "OS › Concluir sem as fotos mínimas" (ausente = sim: chamadas internas e testes antigos) */
  podeConcluirSemFotos?: boolean;
}

/**
 * P-05: as operações do cadastro em campo (o mesmo interruptor da empresa, "Permitir cadastrar equipamento em campo"),
 * que pedem "Equipamentos › Criar". A unidade externa (ligarExterna, fotoExterna) segue "Editar", como antes.
 */
export const OPS_CADASTRO_EM_CAMPO: ReadonlySet<string> = new Set(["cadastrarEquipamento", "gravarSerie", "fotoCadastroEquipamento", "etiquetaLida"]);

export const MSG_SEM_PERMISSAO_ACEITE = "Sem permissão para registrar o aceite do cliente. Fale com o administrador.";
export const MSG_SEM_PERMISSAO_QR = "Sem permissão para vincular a etiqueta QR. Fale com o administrador.";
export const MSG_SEM_PERMISSAO_JUSTIFICAR = "Sem permissão para concluir sem equipamento: fale com o escritório.";
export const MSG_ASSINATURA_NAO_E_DE_OS = "A assinatura do colaborador não é de uma OS.";

/**
 * N9: o que a gravação atrasada era, na recusa ("Atividade concluída por Ana às 14:32: o serviço extra não entra
 * mais."). As fotos e o registro do equipamento entram (ENTRAM_DEPOIS_DE_CONCLUIDA); o que passa a atividade concluída por
 * regra própria (concluir, aceite, chat, despesa, legendas) não chega aqui.
 */
const OQUE_ATRASADA: Partial<Record<Operacao["tipo"], string>> = {
  // g4-31: o mesmo vocabulário da Sincronização (Perfil): "Tudo normal", "atividade"
  iniciar: "o início da atividade", avisoCliente: "o aviso ao cliente", audio: "o áudio", tudoOk: "o “Tudo normal”",
  fotoRemover: "a exclusão da foto", iniciarLimpeza: "o início da limpeza", equipamento: "a marcação do equipamento", situacaoEquipamento: "a situação do equipamento", audioSituacao: "o áudio da situação", formulario: "o formulário", formularioAtividade: "o formulário",
  vincular: "o equipamento incluído", scan: "o QR lido", cadastrarEquipamento: "o equipamento cadastrado",
  desfazerCadastroEquipamento: "o cadastro desfeito", gravarSerie: "o nº de série gravado no cadastro",
  fotoCadastroEquipamento: "a foto do cadastro", etiquetaIlegivel: "o aviso da etiqueta ilegível", colarEtiquetaQr: "a etiqueta QR", passarEtiquetaQr: "a troca da etiqueta QR", corrigirEquipamento: "a correção do cadastro do equipamento",
  ligarExterna: "a ligação da unidade externa", fotoExterna: "a foto da unidade externa",
  adicional: "o serviço extra", adicionalRemover: "a exclusão do serviço extra", adicionalFoto: "a foto do serviço extra",
  adicionalFotoRemover: "a exclusão da foto do serviço extra", fotoOs: "a foto da atividade", fotoOsRemover: "a exclusão da foto da atividade",
  fotoOsClassificar: "a classificação das fotos da atividade",
  material: "o material", materialRemover: "a exclusão do material", semMaterial: "o “Não usei material”", pausar: "a pausa", retomar: "a retomada",
  naoConcluida: "o encerramento da atividade", desvincularEquipamento: "o equipamento desvinculado",
  // Leva campo (item 23): marcar/desmarcar depois de concluída — a mesma recusa (quem concluiu e quando)
  precisaOrcamento: "o pedido de orçamento",
  presentes: "quem estava junto", concluir: "a conclusão",
};
/** O nome da gravação no histórico do que não entrou; null = não é do serviço da visita (chat, despesa, cadastro próprio) */
function oqueDaGravacao(op: Operacao): string | null {
  if (op.tipo === "avisoCliente") return op.dados.evento === "CHEGOU" ? "a chegada" : "o “A caminho”";
  if (op.tipo === "foto") return "a foto do equipamento";
  if (op.tipo === "resposta") return "a resposta do checklist";
  if (op.tipo === "aceite") return "a assinatura do cliente";
  return OQUE_ATRASADA[op.tipo] ?? null;
}
/**
 * O que passa a atividade concluída (ou cancelada) por regra própria — quem decide é a ação. A23: a etiqueta lida
 * depois do cadastro também (o técnico pode ter concluído sem sinal antes de a leitura sair; só a cancelada recusa)
 */
// Item 15: o recado também (a rota dele aceita a atividade concluída; a cancelada, gravarRecado recusa)
const PASSAM_BLOQUEADA: ReadonlySet<string> = new Set(["visualizada", "concluir", "aceite", "aceiteRecusado", "comentario", "fotoChatEquipamento", "despesa", "fotoOsLegenda", "fotoLegenda", "etiquetaLida", "recado", "avisarEtiquetaInativa"]);

export interface ResultadoOperacao {
  id: string;
  ok: boolean;
  status: number;
  dados?: unknown;
  erro?: string;
  extra?: Record<string, unknown>;
  /** Já tinha sido aplicada antes (reenvio) */
  repetida?: boolean;
  /** Não tentada: uma anterior da mesma atividade falhou (vai na próxima rodada) */
  adiada?: boolean;
}

const MSG_ADIADA = "Aguardando a gravação anterior desta OS.";

/**
 * 23/12: o técnico trocado e quem está com a OS responderam o mesmo item: vale a resposta de quem está com ela. 24/12:
 * também na atividade já concluída (o cliente pode ter assinado): a gravação atrasada só preenche o que falta. (O "Tudo
 * normal" só preenche o vazio, a foto só soma e a situação já confere a anterior: não precisam disto.)
 */
async function respondidoPorOutro(ctx: ContextoExecucao, op: Operacao): Promise<boolean> {
  const atividadeId = ctx.atividade.id;
  if (op.tipo === "resposta" || op.tipo === "audio") {
    const r = await prisma.checklistResposta.findUnique({
      where: { atividadeId_equipamentoId_itemId: { atividadeId, equipamentoId: op.equipamentoId, itemId: op.itemId } },
      select: { respondidoPorId: true },
    });
    return !!r && r.respondidoPorId !== ctx.usuarioId;
  }
  if (op.tipo === "formulario") {
    const r = await prisma.respostaFormularioEquipamento.findUnique({
      where: { atividadeId_equipamentoId_campoId: { atividadeId, equipamentoId: op.equipamentoId, campoId: op.dados.campoId } },
      select: { respondidoPorId: true },
    });
    return !!r && r.respondidoPorId !== ctx.escopo.tecnicoId;
  }
  if (op.tipo === "formularioAtividade") {
    const r = await prisma.atividadeResposta.findUnique({ where: { atividadeId_campoId: { atividadeId, campoId: op.dados.campoId } }, select: { respondidoPorId: true } });
    return !!r && r.respondidoPorId !== ctx.usuarioId;
  }
  return false;
}

/** 24/12: o escritório vê, na OS, que chegou registro depois da conclusão (o relatório já enviado pode estar sem ele) */
export const ACAO_REGISTRO_ATRASADO = "Registro enviado depois da conclusão";
async function registrarAtrasada(ctx: ContextoExecucao): Promise<void> {
  const ordemServicoId = ctx.atividade.ordemServico.id;
  const eq = ctx.vinculo ? await prisma.equipamento.findFirst({ where: { id: ctx.vinculo.equipamento.id, empresaId: ctx.empresaId }, select: { nome: true, localizacao: true } }) : null;
  const detalhes = [`"${ctx.atividade.titulo}"`, eq?.nome, eq?.localizacao].filter(Boolean).join(" · ");
  const linha = { ordemServicoId, usuarioId: ctx.usuarioId, acao: ACAO_REGISTRO_ATRASADO, detalhes };
  // Uma linha por equipamento, não uma por foto
  if (!(await prisma.osHistorico.findFirst({ where: linha, select: { id: true } }))) await prisma.osHistorico.create({ data: linha });
}

/** Aplica a operação; a que chegou depois da conclusão e entrou fica no histórico da OS */
async function executar(ator: Ator, op: Operacao, lote: OpcoesLote, guardadas: Set<string>): Promise<ResultadoAcao<unknown>> {
  const visto: { ctx?: ContextoExecucao } = {};
  const r = await aplicar(ator, op, lote, visto);
  // O "A caminho" da OS que já é de outro não tem o que resolver: sai da fila sozinho (lib/tecnico/offline/motor)
  const oque = !r.ok && !(r.status === STATUS_TECNICO_TROCADO && op.tipo === "avisoCliente" && op.dados.evento !== "CHEGOU") ? oqueDaGravacao(op) : null;
  if (!r.ok && oque) {
    await registrarNaoEntrou({ empresaId: ator.empresaId, usuarioId: ator.usuarioId, atividadeId: op.atividadeId, oque, em: op.em, agoraAparelho: lote.agoraAparelho, status: r.status, erro: r.erro, solta: NAO_TRAVAM.has(op.tipo) })
      .catch((e) => console.error("[sync técnico] recusa sem histórico", e));
  }
  if (r.ok && visto.ctx?.osCancelada) guardadas.add(op.atividadeId);
  if (r.ok && visto.ctx?.atrasada) await registrarAtrasada(visto.ctx).catch((e) => console.error("[sync técnico] registro atrasado sem histórico", e));
  return r;
}

async function aplicar(ator: Ator, op: Operacao, lote: OpcoesLote, visto: { ctx?: ContextoExecucao }): Promise<ResultadoAcao<unknown>> {
  // A13: o primeiro acesso é da pessoa, nunca de uma OS (só a do próprio usuário da sessão)
  if (op.tipo === "primeiroAcesso") {
    return op.atividadeId === SEM_OS ? registrarPrimeiroAcesso(ator, op.dados) : { ok: false, status: 400, erro: "O primeiro acesso não é de uma OS." };
  }
  // Fotos do veículo pelo app: do cadastro do veículo, nunca de uma OS (o pedido diz qual veículo; o servidor confere)
  if (op.tipo === "fotosVeiculo") {
    return op.atividadeId === SEM_OS ? atenderPedidoFotos(ator, op.dados) : { ok: false, status: 400, erro: "As fotos do veículo não são de uma OS." };
  }
  // P-25: a assinatura do colaborador é do cadastro dele, nunca de uma OS (só a do próprio usuário da sessão)
  if (op.tipo === "minhaAssinatura") {
    return op.atividadeId === SEM_OS ? gravarMinhaAssinaturaDaFila(ator, op.dados) : { ok: false, status: 400, erro: MSG_ASSINATURA_NAO_E_DE_OS };
  }
  // 31/12: a etiqueta de cadastro inativo lida fora das OS do dia (só avisa o escritório)
  if (op.tipo === "avisarEtiquetaInativa" && op.atividadeId === SEM_OS) return avisarEtiquetaInativa({ empresaId: ator.empresaId, usuarioId: ator.usuarioId, valor: op.dados.valor, ordemServicoId: null });
  // Despesa fora de OS: não há atividade a conferir (o servidor só aceita a do próprio colaborador)
  if (op.tipo === "despesa" && op.atividadeId === SEM_OS) return lancarDespesa(ator, op.dados, null, undefined, { em: op.em, agoraAparelho: lote.agoraAparelho });
  // D7: a despesa já existe (com ou sem OS): a regra é só "a sua, ainda não decidida" — não depende da atividade
  if (op.tipo === "despesaEditar") return editarDespesa(ator, op.dados);
  if (op.tipo === "despesaExcluir") return excluirDespesa(ator, op.dados.clientId);
  // P-23: o reenvio da recusada — também só "a sua" (a regra é a da despesa, não da atividade)
  if (op.tipo === "despesaReenviar") return reenviarDespesa(ator, op.dados);
  // Assumir visita: a visita ainda é do colega (o contexto da execução a recusaria); as regras são conferidas lá
  if (op.tipo === "assumirVisita" || op.tipo === "devolverVisita") {
    const quem = { empresaId: ator.empresaId, usuarioId: ator.usuarioId, tecnicoId: ator.escopo.tecnicoId };
    return op.tipo === "assumirVisita" ? assumirVisita(quem, op.atividadeId, op.dados) : devolverVisita(quem, op.atividadeId);
  }
  // CHAT-1: mensagem SEM OS ("chego em 10 minutos"): só na conversa do técnico com o escritório
  // CHAT-2: a conversa do encarregado (quem pode escrever para quem é conferido lá; sem OS também)
  if (op.tipo === "comentario" && op.dados.canal === "ENCARREGADO" && op.atividadeId === SEM_OS) return escreverNoEncarregado(ator, null, op.dados);
  // CHAT-2 (PR B): a conversa dele com um setor (setor inativo: recusado, só leitura)
  if (op.tipo === "comentario" && op.dados.canal === "SETOR" && op.atividadeId === SEM_OS) return escreverNoSetor({ empresaId: ator.empresaId, usuarioId: ator.usuarioId, origem: "APP", setorId: op.dados.setorId!, paraUsuarioId: null, osId: null, atividadeId: null, d: op.dados });
  // A26: a conversa da OS (pela atividade de quem escreve; quem participa, desligada e só leitura: conferidos lá)
  if (op.tipo === "comentario" && op.dados.canal === "OS") return escreverNaConversaOsPelaAtividade(ator, op.atividadeId === SEM_OS ? null : op.atividadeId, op.dados);
  if (op.tipo === "comentario" && op.atividadeId === SEM_OS) return comentarELer(ator, comentarSemOsDoApp(ator, op.dados));
  const equipamentoId = "equipamentoId" in op ? op.equipamentoId : undefined;
  // OS cancelada: só o que não é execução passa (o comentário tem a regra dele — conversa só para leitura; a despesa
  // que o técnico já pagou vai para o escritório decidir) e o que foi feito antes do cancelamento; o resto volta com
  // MSG_OS_CANCELADA
  const permitirBloqueada = PASSAM_BLOQUEADA.has(op.tipo);
  const ctx = await carregarContexto(ator, op.atividadeId, {
    equipamentoId, permitirBloqueada,
    permitirOsCancelada: op.tipo === "comentario" || op.tipo === "despesa" || op.tipo === "visualizada",
    // D-80: feito sem sinal antes de a OS ser cancelada
    ...(op.em && { feitoEm: horarioDoToque(op.em, Date.now(), lote.agoraAparelho).registradoEm }),
    // N9: a gravação atrasada numa atividade já concluída — as fotos e o registro do equipamento entram; o resto diz quem concluiu
    ...(!permitirBloqueada && { depoisDeConcluida: { entra: ENTRAM_DEPOIS_DE_CONCLUIDA.has(op.tipo), oque: OQUE_ATRASADA[op.tipo] ?? "esta gravação" } }),
    // 23/12: trocado sem sinal — o que registrou no equipamento entra. Chat, despesa e assinatura têm regra própria
    ...((!permitirBloqueada || ENTRAM_DEPOIS_DA_TROCA.has(op.tipo) || FECHAM_ATIVIDADE.has(op.tipo)) && { depoisDaTroca: { entra: ENTRAM_DEPOIS_DA_TROCA.has(op.tipo), oque: OQUE_ATRASADA[op.tipo] ?? "esta gravação" } }),
  });
  if (!ctx.ok) return { ok: false, status: ctx.status, erro: ctx.erro };
  if ((ctx.saiu || ctx.atrasada) && await respondidoPorOutro(ctx, op)) return { ok: true, status: 200, dados: { mantida: true } };
  visto.ctx = ctx;
  // Sem sinal, a fila chega horas depois: tudo o que esta gravação cria leva a hora do toque no aparelho
  ctx.momento = momentoDaConclusao({ em: op.em, agoraAparelho: lote.agoraAparelho });
  // OS simultâneas (leva campo, item 18): "A caminho", "Cheguei" e "Retomar" voltam a ocupar o técnico — a regra da
  // empresa é conferida aqui de novo (o aparelho decidiu com o que sabia sem sinal)
  // O que foi feito sem sinal já aconteceu: uma visita que ficou aberta por outro motivo não segura o resto do dia
  if ((op.tipo === "avisoCliente" || op.tipo === "retomar") && !toqueSemSinal({ em: op.em, agoraAparelho: lote.agoraAparelho })) {
    const recusa = await conferirSimultanea(ctx);
    if (recusa) return { ok: false, status: 409, erro: recusa };
  }
  // P-05: o cadastro em campo é de quem tem "Equipamentos › Criar" (a configuração da empresa a ação confere). A
  // recusa não trava o resto da atividade além do que a do cadastro desligado já travava (lib/tecnico/offline/trava)
  if (OPS_CADASTRO_EM_CAMPO.has(op.tipo) && lote.podeCriarEquipamento === false) return { ok: false, status: 403, erro: MSG_CADASTRO_SEM_PERMISSAO };
  switch (op.tipo) {
    case "iniciar": return iniciarAtividade(ctx, { em: op.em, agoraAparelho: lote.agoraAparelho });
    case "visualizada": return registrarVisualizacao(ctx, { em: op.em, agoraAparelho: lote.agoraAparelho });
    case "pausar": return pausarAtividade(ctx, op.dados, { em: op.em, agoraAparelho: lote.agoraAparelho });
    case "retomar": return retomarAtividade(ctx, op.dados, { em: op.em, agoraAparelho: lote.agoraAparelho });
    case "naoConcluida": return naoConcluirAtividade(ctx, op.dados, { em: op.em, agoraAparelho: lote.agoraAparelho, campos: op.visto?.campos });
    case "avisoCliente": return avisarCliente(ctx, op.dados, { em: op.em, agoraAparelho: lote.agoraAparelho });
    case "resposta": return responderItem(ctx, op.itemId, op.dados);
    case "audio": return gravarAudio(ctx, op.itemId, op.dataUrl);
    case "tudoOk": return tudoOk(ctx, op.itens);
    case "foto": return adicionarFoto(ctx, op.dados);
    case "fotoRemover": return removerFoto(ctx, { fotoId: op.dados.id, clientId: op.dados.clientId });
    case "fotoMomento": return moverFotoDeGrupo(ctx, op.dados);
    case "iniciarLimpeza": return iniciarLimpeza(ctx, { em: op.em, agoraAparelho: lote.agoraAparelho, desfazer: !!op.dados?.desfazer });
    case "equipamento": return marcarEquipamento(ctx, op.dados);
    case "situacaoEquipamento": return gravarSituacaoEquipamento(ctx, op.dados);
    case "audioSituacao": return gravarAudioSituacao(ctx, op.dataUrl);
    case "formulario": return responderFormulario(ctx, op.dados);
    case "formularioAtividade": return responderFormularioDaAtividade(ctx, op.dados);
    case "vincular": return vincularEquipamentos(ctx, op.equipamentoIds, { origem: op.origem, refazer: op.refazer });
    case "scan": return vincularPorQr(ctx, op.valor);
    case "cadastrarEquipamento": return cadastrarEquipamentoEmCampo(ctx, op.dados);
    case "desfazerCadastroEquipamento": return desfazerCadastroEquipamento(ctx, op.dados);
    case "gravarSerie": return gravarSerieEmCampo(ctx, op.equipamentoId, op.dados);
    case "fotoCadastroEquipamento": return gravarFotoCadastroEmCampo(ctx, op.equipamentoId, op.dados);
    case "ligarExterna": return ligarExternaEmCampo(ctx, op.dados, { podeEditarEquipamento: lote.podeEditarEquipamento ?? true });
    case "fotoExterna": return gravarFotoExternaEmCampo(ctx, op.dados, { podeEditarEquipamento: lote.podeEditarEquipamento ?? true });
    // Item 12: os dados da unidade externa não entram no equipamento que já É a externa (antes da regra da correção)
    // P-05: sem "Equipamentos › Editar", a correção com conferência vira sugestão (vai para o escritório conferir)
    case "corrigirEquipamento": return (await recusaDaCorrecaoNaExterna(ctx, op.equipamentoId, op.dados))
      ?? corrigirEquipamentoEmCampo(ctx, op.equipamentoId, op.dados, { podeEditarEquipamento: lote.podeEditarEquipamento ?? true });
    case "etiquetaIlegivel": return avisarEtiquetaIlegivel(ctx, op.equipamentoId);
    // A mesma permissão e o mesmo módulo da gravação com sinal (POST /api/tecnico/equipamentos/[id]/qr)
    case "colarEtiquetaQr":
    case "passarEtiquetaQr": {
      if (lote.podeEditarEquipamento === false && lote.podeCriarEquipamento === false) return { ok: false, status: 403, erro: MSG_SEM_PERMISSAO_QR };
      if (!(await temModulo(ctx.empresaId, "qrcodes"))) return { ok: false, status: 403, erro: MSG_MODULO_DESLIGADO("qrcodes") };
      return op.tipo === "passarEtiquetaQr" ? passarEtiqueta(ctx, op.dados) : colarEtiquetaQr(ctx, op.equipamentoId, op.dados.valor, "", true);
    }
    case "avisarEtiquetaInativa": return avisarEtiquetaInativa({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, valor: op.dados.valor, ordemServicoId: ctx.atividade.ordemServico.id });
    case "etiquetaLida": return preencherPelaEtiqueta(ctx, op.equipamentoId, op.dados);
    case "adicional": return salvarAdicional(ctx, op.dados);
    case "adicionalRemover": return removerAdicional(ctx, op.dados);
    case "adicionalFoto": return fotoAdicional(ctx, op.dados);
    case "adicionalFotoRemover": return removerFotoAdicional(ctx, { fotoId: op.dados.id, clientId: op.dados.clientId });
    case "fotoOs": return adicionarFotoOs(ctx, op.dados);
    case "fotoOsRemover": return removerFotoOs(ctx, { fotoId: op.dados.id, clientId: op.dados.clientId });
    case "fotoOsClassificar": return classificarFotosOs(ctx, op.dados);
    case "fotoOsLegenda": return editarLegendaFoto({ ...ator, podeEditarOs: lote.podeEditarOs ?? true }, ctx.atividade.ordemServico.id, {
      origem: "ANEXO", fotoId: op.dados.id, clientId: op.dados.clientId, legenda: op.dados.legenda, atividadeId: ctx.atividade.id, doApp: ctx,
    });
    case "fotoLegenda": {
      const p = { origem: "EXECUCAO" as const, fotoId: op.dados.id, clientId: op.dados.clientId, atividadeId: ctx.atividade.id };
      const ator2 = { ...ator, podeEditarOs: lote.podeEditarOs ?? true };
      return op.dados.legenda.trim()
        ? editarLegendaFoto(ator2, ctx.atividade.ordemServico.id, { ...p, legenda: op.dados.legenda })
        : restaurarLegendaFoto(ator2, ctx.atividade.ordemServico.id, p);
    }
    case "material": return gravarMaterial(ctx, op.dados);
    case "materialRemover": return removerMaterial(ctx, op.dados);
    case "semMaterial": return marcarSemMaterial(ctx, op.dados, { em: op.em, agoraAparelho: lote.agoraAparelho });
    case "comentario":
      if (op.dados.canal === "ENCARREGADO") return escreverNoEncarregado(ator, ctx, op.dados);
      if (op.dados.canal === "SETOR") return escreverNoSetor({ empresaId: ator.empresaId, usuarioId: ator.usuarioId, origem: "APP", setorId: op.dados.setorId!, paraUsuarioId: null, osId: ctx.atividade.ordemServico.id, atividadeId: ctx.atividade.id, d: op.dados });
      return comentarELer(ctx, comentarDoApp(ctx, op.dados));
    case "fotoChatEquipamento": return corrigirEquipamentoDaFoto({
      empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, ref: op.dados.comentario, equipamentoId: op.dados.equipamentoId,
      podeVer: ondeTecnicoVe(ctx.usuarioId, ctx.escopo.tecnicoId), osId: ctx.atividade.ordemServico.id, doApp: true,
    });
    case "despesa": return lancarDespesa(ator, op.dados, ctx, undefined, { em: op.em, agoraAparelho: lote.agoraAparelho });
    case "precisaOrcamento": return marcarPrecisaOrcamento(ctx, op.dados, { em: op.em, agoraAparelho: lote.agoraAparelho });
    case "concluir": {
      // "Campo de conclusão obrigatório" (Configuracao.appConclusaoObrigatoria): sem resumo, não conclui.
      // D-81: a exigência que entrou com a visita já no celular não segura a conclusão; `faltou` vai para o histórico da OS
      const faltou: string[] = [];
      if (!(op.dados.resumo ?? "").trim() && await conclusaoExigeResumo(ator.empresaId)) {
        if (op.visto?.resumo === false) faltou.push("resumo da conclusão");
        else return { ok: false, status: 422, erro: "Preencha o resumo da conclusão para concluir a atividade." };
      }
      // A17: o passo Materiais do tipo de OS (OBRIGATORIO: material confirmado ou "Não usei material") — a mesma regra
      // do aparelho (lib/tecnico/materiais-concluir). A atividade já concluída (reenvio) segue para o "já estava"
      if (ctx.atividade.status !== "CONCLUIDA") {
        const s = await situacaoMateriaisDaAtividade(ctx.empresaId, ctx.atividade.id);
        const modo = modoMateriais(s.tipoOs);
        // QA-22: no Opcional, só trava com material previsto (a conta só roda quando pode decidir)
        const previstos = previstosQueTravam(s.tipoOs, modo === "OPCIONAL" && !s.materiais && !s.semMaterial ? (await previstoDaAtividade(ctx)).length : 0);
        const trava = travaMateriais({ modo, materiais: s.materiais, semMaterial: s.semMaterial, previstos });
        if (trava && op.visto?.materiais === false) faltou.push("materiais usados");
        else if (trava) return { ok: false, status: 422, erro: trava };
      }
      // Item 16 (2ª rodada): as fotos mínimas do tipo de OS, conferidas de novo aqui (o aparelho avisou com o que sabia):
      // sem a permissão "Concluir sem as fotos mínimas", sala atendida sem foto recusa a conclusão; com ela, conclui e o
      // histórico diz quem pulou (abaixo)
      const { fotos, novas } = await fotosFaltandoNaConclusao(ctx, op.visto?.fotos);
      if (novas.length) faltou.push(`fotos mínimas em ${listaCurta(novas)}`);
      const recusaFotos = recusaSemPermissao(fotos, lote.podeConcluirSemFotos !== false);
      if (recusaFotos) return recusaFotos;
      const { semEquipamentoMotivo, acompanhante, ...dados } = op.dados;
      // Item 4 (2ª rodada): o "Acompanhado por" grava ANTES da conclusão (o que nasce ao concluir já o tem); a atividade
      // já concluída (reenvio) não regrava — depois da conclusão, quem corrige é o escritório (aba Relatórios)
      if (acompanhante && ctx.atividade.status !== "CONCLUIDA") await gravarAcompanhante(ctx, acompanhante);
      const relogio = { em: op.em, agoraAparelho: lote.agoraAparelho, ...(op.vistoEm && { vistoEm: op.vistoEm }), ...(op.visto && { campos: op.visto.campos, faltou }) };
      let r: ResultadoAcao<unknown>;
      if (semEquipamentoMotivo === undefined) r = await concluirAtividade(ctx, dados, relogio);
      // N13: justificou a falta de equipamento no Concluir — o mesmo núcleo da rota da OS (grava o motivo e conclui)
      else if (lote.podeConcluirOs === false) return { ok: false, status: 403, erro: MSG_SEM_PERMISSAO_JUSTIFICAR };
      else {
        r = await concluirSemEquipamento({
          empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, osId: ctx.atividade.ordemServico.id, motivo: semEquipamentoMotivo,
          contexto: async () => ctx, dados, relogio,
        });
      }
      // Leva campo (item 16): concluída sem material lançado → "Material sugerido, a conferir" no histórico da OS (sem
      // baixar estoque). Sem travar a conclusão: se falhar, só não registra
      if (r.ok && !(r.dados as { jaEstava?: boolean } | null)?.jaEstava) {
        await registrarMaterialSugerido(ctx).catch((e) => { console.error("[material padrão] sugestão não registrada", e); return false; });
        // Item 16: concluiu com sala abaixo das fotos mínimas (com a permissão): quem pulou e as salas, no histórico da OS
        // e no resultado da operação
        if (fotos) {
          await registrarConclusaoSemFotos(ctx, fotos);
          return { ...r, dados: { ...(r.dados as object), fotosMinimas: resumoFotos(fotos) } };
        }
      }
      return r;
    }
    case "aceite":
      if (lote.podeColherAceite === false) return { ok: false, status: 403, erro: MSG_SEM_PERMISSAO_ACEITE };
      return aceiteNoLocal(ctx, op.dados, { ip: lote.ip, userAgent: lote.userAgent }, ctx.momento);
    case "aceiteRecusado":
      if (lote.podeColherAceite === false) return { ok: false, status: 403, erro: MSG_SEM_PERMISSAO_ACEITE };
      return recusaNoLocal(ctx, op.dados, horarioDoToque(op.em, Date.now(), lote.agoraAparelho).registradoEm);
    case "desvincularEquipamento": return desvincularEquipamento(ctx, op.dados);
    case "recado": {
      const r = await gravarRecado({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, atividadeId: ctx.atividade.id, texto: op.dados.texto });
      return r.ok ? { ok: true, status: 200, dados: r.dados } : r;
    }
    case "presentes": return gravarPresentes({
      empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, atividadeId: ctx.atividade.id, tecnicoIds: op.dados.tecnicoIds,
      canal: "app", quemInforma: ctx.escopo.tecnicoId,
    });
  }
}

/** JSON puro (datas viram texto) para guardar o resultado. */
const json = (v: unknown) => JSON.parse(JSON.stringify(v ?? null));

/** EM_GRAVACAO é a marca que reserva a operação antes de aplicar; o resultado entra no lugar dela no fim */
const emGravacao = (r: unknown) => !!r && typeof r === "object" && (r as { emGravacao?: unknown }).emGravacao === true;
/** Quem espera a outra gravação da mesma operação: olha de novo a cada passo, até o limite; depois, o app tenta de novo */
const ESPERA_PASSO_MS = 150, ESPERA_LIMITE_MS = 8_000;
/** Reserva mais velha que isto ficou para trás (o processo caiu no meio): outro envio assume */
const RESERVA_VENCE_MS = 2 * 60_000;

/**
 * O mesmo envio duas vezes ao mesmo tempo (o sinal volta, o app reenvia o que já estava a caminho): só um aplica a
 * operação. "minha" = aplicar agora; a linha feita = devolver o resultado dela; null = ainda gravando, tentar depois.
 */
async function reservarOperacao(ator: Ator, op: { id: string; tipo: string; atividadeId: string }) {
  const limite = Date.now() + ESPERA_LIMITE_MS;
  for (;;) {
    const { count } = await prisma.syncOperacao.createMany({
      data: [{ id: op.id, empresaId: ator.empresaId, usuarioId: ator.usuarioId, tipo: op.tipo, atividadeId: op.atividadeId, resultado: EM_GRAVACAO }],
      skipDuplicates: true,
    });
    if (count) return "minha" as const;
    const outra = await prisma.syncOperacao.findUnique({ where: { id: op.id }, select: { id: true, empresaId: true, usuarioId: true, resultado: true, processadoEm: true } });
    if (outra && (!emGravacao(outra.resultado) || outra.empresaId !== ator.empresaId || outra.usuarioId !== ator.usuarioId)) return outra;
    if (outra && outra.processadoEm.getTime() < Date.now() - RESERVA_VENCE_MS) {
      const assumiu = await prisma.syncOperacao.updateMany({ where: { id: op.id, processadoEm: outra.processadoEm }, data: { processadoEm: new Date() } });
      if (assumiu.count) return "minha" as const;
    }
    if (Date.now() >= limite) return null;
    await new Promise((r) => setTimeout(r, ESPERA_PASSO_MS));
  }
}

const MSG_FALHA_GRAVAR = "Não foi possível salvar agora. O app tenta de novo.";

/** Processa um lote, em ordem. Nunca lança por causa de uma operação: cada uma tem o seu resultado. */
export async function processarLote(ator: Ator, operacoes: unknown[], lote: OpcoesLote = {}): Promise<ResultadoOperacao[]> {
  const resultados: ResultadoOperacao[] = [];
  const travadas = new Set<string>();
  // N9: travadas pela recusa "atividade já concluída" — a foto e a resposta seguintes ainda entram (esperaRecusada)
  const concluidas = new Set<string>();
  // 23/12: travadas porque o técnico foi trocado — o que é do equipamento ainda entra (esperaRecusada)
  const trocadas = new Set<string>();
  // A situação do equipamento recusada não trava a atividade (NAO_TRAVAM), mas a seguinte DO MESMO equipamento espera
  // por ela: as escolhas do técnico valem na ordem em que ele tocou
  const situacaoFalhou = new Set<string>();
  // Um dia inteiro (23/12): falhou agora e volta sozinha, mas não entra depois de concluída: o Concluir espera por ela
  const seguraFechamento = new Set<string>();
  // D-80: visitas de OS cancelada com algo feito antes do cancelamento neste envio
  const guardadas = new Set<string>();
  const ids = operacoes.map((o) => (o && typeof o === "object" && typeof (o as { id?: unknown }).id === "string" ? (o as { id: string }).id : "")).filter(Boolean);
  const jaFeitas = new Map((await prisma.syncOperacao.findMany({
    where: { id: { in: ids } }, select: { id: true, empresaId: true, usuarioId: true, resultado: true },
  })).filter((s) => !emGravacao(s.resultado)).map((s) => [s.id, s]));

  // D-79: o técnico trocado que já fez a visita inteira: ela volta a ele antes de a primeira gravação ser conferida
  const inteiras = new Set([...(lote.concluidas ?? []), ...operacoes.flatMap((o) => { const x = o as { tipo?: unknown; atividadeId?: unknown } | null; return x?.tipo === "concluir" && typeof x.atividadeId === "string" ? [x.atividadeId] : []; })]);
  for (const id of inteiras) await devolverAQuemFez(ator, id).catch((e) => console.error("[sync técnico] visita não voltou a quem fez", e));

  for (const bruta of operacoes) {
    const parsed = operacaoSchema.safeParse(bruta);
    const idOp = (bruta as { id?: unknown })?.id;
    if (!parsed.success) {
      const atividadeId = (bruta as { atividadeId?: unknown })?.atividadeId;
      const tipo = (bruta as { tipo?: unknown })?.tipo;
      // Mensagem do chat (ou QR) inválida: recusada, mas não segura o serviço da OS (o mesmo de NAO_TRAVAM abaixo)
      if (typeof atividadeId === "string" && !(typeof tipo === "string" && NAO_TRAVAM.has(tipo))) travadas.add(atividadeId);
      resultados.push({ id: typeof idOp === "string" ? idOp : "", ok: false, status: 400, erro: parsed.error.issues[0]?.message ?? "Operação inválida. Atualize a página e tente de novo." });
      continue;
    }
    const op = parsed.data;
    const responderFeita = (feita: { empresaId: string; usuarioId: string; resultado: unknown }) => {
      if (feita.empresaId !== ator.empresaId || feita.usuarioId !== ator.usuarioId) {
        resultados.push({ id: op.id, ok: false, status: 409, erro: "Identificador de operação já usado por outro usuário." });
        travadas.add(op.atividadeId);
      } else {
        resultados.push({ id: op.id, ok: true, status: 200, dados: feita.resultado, repetida: true });
      }
    };
    const feita = jaFeitas.get(op.id);
    if (feita) { responderFeita(feita); continue; }
    if (FECHAM_ATIVIDADE.has(op.tipo) && seguraFechamento.has(op.atividadeId)) {
      travadas.add(op.atividadeId); // e a assinatura, que vem depois do Concluir, espera por ele
      resultados.push({ id: op.id, ok: false, status: 0, erro: MSG_ADIADA, adiada: true });
      continue;
    }
    const chaveSituacao = op.tipo === "situacaoEquipamento" ? `${op.atividadeId}:${op.equipamentoId}` : null;
    if ((travadas.has(op.atividadeId) && esperaRecusada(op.tipo)) || (concluidas.has(op.atividadeId) && esperaRecusada(op.tipo, STATUS_JA_CONCLUIDA))
      || (trocadas.has(op.atividadeId) && esperaRecusada(op.tipo, STATUS_TECNICO_TROCADO))
      || (chaveSituacao && situacaoFalhou.has(chaveSituacao))) {
      resultados.push({ id: op.id, ok: false, status: 0, erro: MSG_ADIADA, adiada: true });
      continue;
    }
    // O banco falhou ao reservar: só esta operação volta com falha, nunca o lote inteiro
    const reserva = await reservarOperacao(ator, op).catch((e) => { console.error("[sync técnico] falha ao reservar operação", op.tipo, e); return "falhou" as const; });
    if (reserva === "falhou") {
      if (!NAO_TRAVAM.has(op.tipo)) travadas.add(op.atividadeId);
      if (chaveSituacao) situacaoFalhou.add(chaveSituacao);
      if (seguraOFechamento(op.tipo, 500)) seguraFechamento.add(op.atividadeId);
      resultados.push({ id: op.id, ok: false, status: 500, erro: MSG_FALHA_GRAVAR });
      continue;
    }
    if (reserva === null) {
      if (!NAO_TRAVAM.has(op.tipo)) travadas.add(op.atividadeId);
      if (seguraOFechamento(op.tipo, 503)) seguraFechamento.add(op.atividadeId); // outro envio ainda grava: volta sozinha
      resultados.push({ id: op.id, ok: false, status: 0, erro: MSG_ADIADA, adiada: true });
      continue;
    }
    if (reserva !== "minha") { responderFeita(reserva); continue; }
    let r: ResultadoAcao<unknown>;
    try {
      r = await executar(ator, op, lote, guardadas);
    } catch (e) {
      console.error("[sync técnico] falha ao aplicar operação", op.tipo, e);
      r = { ok: false, status: 500, erro: MSG_FALHA_GRAVAR };
    }
    if (r.ok) {
      const resultado = json(r.dados);
      await prisma.syncOperacao.updateMany({ where: { id: op.id }, data: { resultado: resultado ?? {}, processadoEm: new Date() } });
      jaFeitas.set(op.id, { id: op.id, empresaId: ator.empresaId, usuarioId: ator.usuarioId, resultado });
      resultados.push({ id: op.id, ok: true, status: r.status, dados: resultado });
    } else {
      // Recusada ou com falha: a reserva sai, e o próximo envio tenta de novo
      await prisma.syncOperacao.deleteMany({ where: { id: op.id, empresaId: ator.empresaId, usuarioId: ator.usuarioId } })
        .catch((e) => console.error("[sync técnico] a reserva vence sozinha", op.tipo, e));
      // A mensagem do chat e o QR recusados não seguram o resto da atividade (o mesmo do aparelho: NAO_TRAVAM)
      if (!NAO_TRAVAM.has(op.tipo)) (r.status === STATUS_JA_CONCLUIDA ? concluidas : r.status === STATUS_TECNICO_TROCADO ? trocadas : travadas).add(op.atividadeId);
      if (chaveSituacao) situacaoFalhou.add(chaveSituacao);
      if (seguraOFechamento(op.tipo, r.status)) seguraFechamento.add(op.atividadeId);
      resultados.push({ id: op.id, ok: false, status: r.status, erro: r.erro, ...(r.extra && { extra: json(r.extra) }) });
    }
  }
  for (const atividadeId of guardadas) await avisarFeitoAntesDoCancelamento(ator, atividadeId).catch((e) => console.error("[sync técnico] OS cancelada sem aviso", e));
  return resultados;
}

/** D-80: o histórico da OS cancelada diz o que ficou guardado, e o sino do escritório avisa uma vez por visita */
async function avisarFeitoAntesDoCancelamento({ empresaId, usuarioId }: Ator, atividadeId: string): Promise<void> {
  const quem = { empresaId, usuarioId, atividadeId };
  if (await registrarFeitoAntesDoCancelamento(quem)) agendarPush(() => notificarFeitoAntesDoCancelamento(quem));
}

/** Limpa as marcas antigas deste usuário (a tabela não cresce sem fim). */
export async function limparOperacoesAntigas(ator: Ator, agora = new Date()) {
  const limite = new Date(agora.getTime() - DIAS_GUARDA_OPERACAO * 24 * 60 * 60 * 1000);
  await prisma.syncOperacao.deleteMany({ where: { empresaId: ator.empresaId, usuarioId: ator.usuarioId, processadoEm: { lt: limite } } });
}
