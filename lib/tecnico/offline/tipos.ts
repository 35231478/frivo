/**
 * App do técnico (offline-first) — tipos do lado do APARELHO. O retrato da atividade vem do servidor
 * (GET /api/tecnico/atividades/:id) e fica guardado no IndexedDB; cada gravação do técnico vira uma
 * OPERAÇÃO na fila (com id próprio). A tela mostra: retrato + operações ainda não confirmadas.
 */
import type { LadoUnidade } from "@/lib/checklist/lado-unidade";
import type { RetratoPresentes } from "@/lib/equipes/presentes";
import type { DispensaEquipamento, ItemExecucao, RespostaItem, ResultadoConclusao, FaltasEquipamento, FormularioDaAtividade, FormularioExecucao } from "@/lib/execucao/pendencias";
import type { Operacao } from "@/lib/tecnico/sync";
import type { CadastroCampo, TipoCadastro } from "@/lib/tecnico/cadastro-equipamento";
import type { UnidadeExterna } from "@/lib/equipamento-externa";
import type { AvisoClienteRetrato, AvisosTela } from "@/lib/tecnico/aviso-cliente";
import type { AceiteRetrato, RecusaDaOs } from "@/lib/os/aceite";
import type { MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import type { MaterialDoEscritorio, MaterialTela } from "@/lib/tecnico/materiais";
import type { ComentarioTela } from "@/lib/tecnico/comentarios";
import type { Jornada } from "@/lib/atendimento/prazo";
import type { ComissaoRetrato } from "@/lib/tecnico/comissao";
import type { LocalOs } from "@/lib/tecnico/simultaneas";
import type { OrcamentoTela } from "@/lib/tecnico/precisa-orcamento";
import type { AcompanhanteTela } from "@/lib/tecnico/acompanhante";
import type { MaterialPadraoRetrato } from "@/lib/tecnico/material-padrao";
import type { SemMaterialTela } from "@/lib/tecnico/materiais-concluir";
import type { PerfilTipoOs } from "@/lib/os/perfil-tipo-os";
import type { SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import type { ColegaNoEquipamento } from "@/lib/tecnico/autoria";
import type { DesvinculoRetrato } from "@/lib/tecnico/desvincular";
import type { FaltaFotos, FotosMinimas } from "@/lib/tecnico/fotos-minimas";
import type { RegrasSituacao } from "@/lib/tecnico/regras-situacao";
import type { FichaRetrato } from "@/lib/tecnico/ficha-equipamento";
import type { CorrecaoLocal, ModoNaFolha } from "@/lib/tecnico/corrigir-equipamento";
import type { ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";
import type { ConflitoNaFila, ContinuidadeRetrato } from "@/lib/tecnico/continuidade";
import type { AntesDeComecarRetrato } from "@/lib/tecnico/antes-de-comecar";

export type { Operacao };
export type TipoOperacao = Operacao["tipo"];

export interface CartaoTela {
  atividadeId: string; osId: string; osNumero: string; titulo: string; tipoOs: { nome: string; cor: string } | null;
  status: string; prioridade: string; dataAgendada: string | null; dia: string | null; hora: string | null; duracaoMin: number | null;
  cliente: string; telefone: string | null; unidade: string | null; endereco: string; rota: string | null; descricao: string;
  /** A cidade do local de atendimento. Ausente em listas antigas (lib/tecnico/inicio-dia › cidadeDoCartao lê do endereço) */
  cidade?: string | null;
  /** O contato responsável pelo local: com quem falar ao chegar. Ausente em listas antigas */
  responsavelLocal?: string | null;
  /** O cliente tem mais de uma unidade ativa. Ausente em listas antigas (= uma só) */
  variasUnidades?: boolean;
  equipamentos: number; atendidos: number; adicionais: number;
  /** D1: a pausa aberta (null = em execução); ausente em listas antigas */
  pausa?: { clientId: string; motivo: string; inicio: string; impedimento: boolean; /** O que o técnico escreveu ao pausar */ observacao?: string | null } | null;
  /** A OS veio de um chamado do cliente: a descrição é o que ele pediu. Ausente em listas antigas */
  chamado?: boolean;
  /** O cliente exige o pedido dele antes da execução e ele não veio (lib/pedido-cliente). Ausente em listas antigas */
  aguardandoPedido?: boolean;
  /** O que o escritório escreveu para a visita (observação da atividade + observações da OS). Ausente em listas antigas */
  orientacao?: string;
  /** "A caminho" / "Cheguei" de hoje, como a lista baixou. Ausente em listas antigas */
  avisos?: AvisosTela;
  /** OS dividida em visitas diárias: qual é esta ("Visita 3 de 12"). Ausente = atividade comum */
  visita?: { numero: number; total: number };
  /** "O que levar": materiais previstos da OS. Ausente = opção da empresa desligada (ou lista antiga) */
  materiais?: MaterialPrevisto[];
  /** O prazo DEFINIDO ("AAAA-MM-DD") da atividade ou da OS. null/ausente = sem prazo definido (ou lista antiga) */
  prazo?: string | null;
  /** Quando começou (ISO), para o aviso de atividade esquecida em andamento. Ausente em listas antigas */
  iniciadaEm?: string | null;
  /** Registrada depois de feita e ainda sem concluir: não ocupa o técnico e fica no Meu dia como "Falta completar". Ausente nas demais */
  faltaCompletar?: boolean;
  /** OS reaberta: quando foi retomada (a base do aviso de esquecida). Ausente nas demais */
  retomadaEm?: string;
  /** OS reaberta: o que o escritório escreveu ao reabrir */
  motivoReabertura?: string;
  /** As pausas já terminadas (o tempo de serviço, no Concluir). Ausente = nenhuma, ou lista antiga */
  pausasFeitas?: { inicio: string; fim: string }[];
  /** Dado de escritório (vai para "Detalhes"): quem abriu a OS e como ela chegou. Ausentes em listas antigas */
  criadoPor?: string | null;
  origem?: string;
  /** Projetos (O-1, PR B): a obra e a etapa desta OS. Ausente em listas antigas; null = OS fora de obra */
  obra?: { numero: string; titulo: string; etapa: string | null; quantidadePrevista?: number | null; unidade?: string | null; quantidadeExecutada?: number | null } | null;
  /** OS simultâneas: o local de atendimento (chave opaca; nome null sem "Exibir dados do cliente"). Ausente em listas antigas */
  local?: LocalOs | null;
  /** Item 4 (Reabrir OS, 19/12): os "Equipamentos previstos" da OS (o Concluir confere). Ausente/null = não informado */
  equipamentosPrevistos?: number | null;
  /** A resposta do cliente à confirmação da visita, para o dia e a hora marcados. Ausente = sem resposta, ou lista antiga */
  confirmacao?: "CONFIRMADA" | "OUTRO_DIA";
  /** Chegada pelo GPS: a unidade da OS está sem posição no cadastro (o "Cheguei" leva a do aparelho). Ausente em listas antigas */
  localSemPosicao?: boolean;
}

/** Atividade esquecida em andamento: o limite da empresa e a jornada (para o "fim do expediente"), no aparelho */
export interface AndamentoRetrato {
  limiteHoras: number;
  jornada: Jornada;
  /** A última gravação da atividade no servidor (resposta, foto, material…): base do término sugerido */
  ultimaGravacaoEm?: string | null;
}

export interface EquipamentoInfo {
  id: string; titulo: string; descricao: string; fabricante: string; tag: string | null; numeroSerie: string | null;
  local: string | null; unidade: string | null; ativo: boolean; tipo: { id: string; nome: string } | null;
  /** Fim da garantia (ISO); null = sem garantia cadastrada; ausente em retratos antigos */
  garantiaAte?: string | null;
  /** Os dias de aviso da empresa (Configurações): dentro deles a garantia está "vencendo". Ausente em retratos antigos */
  garantiaAvisoDias?: number;
  /** T3 (campo 05/12) — ausentes em retratos antigos: a marca na lista e no topo; o resto na ficha em leitura */
  marca?: string | null;
  modelo?: string | null;
  capacidade?: string | null;
  setor?: string | null;
  ambiente?: string | null;
  /** Tipo do sistema (enum): reconhece a condensadora */
  tipoChave?: string | null;
  /** T3 (17): a unidade externa no mesmo cadastro (split 1 para 1) e a condensadora a que ele está ligado */
  externa?: UnidadeExterna | null;
  ligadaAId?: string | null;
  /** Só a unidade interna ou só a externa de um multi-split/VRF: responde os itens dela (lib/checklist/lado-unidade). Ausente = tudo */
  lado?: LadoUnidade;
  /** Item 7 (2ª rodada): a foto do cadastro tirada NESTE aparelho ("Adicionar foto"), ainda na fila; ausente = nenhuma */
  fotoCadastroLocal?: string | null;
  /** A24: a correção do cadastro feita NESTE aparelho (na fila ou enviada, até o próximo retrato); ausente = nenhuma */
  correcaoLocal?: CorrecaoLocal | null;
  /**
   * Item 12 (2ª rodada, A30+A31): as fotos da unidade externa guardadas NESTE equipamento (a interna do split 1 para 1,
   * ou a própria condensadora): as do servidor (o endereço da rota do app) e as tiradas no aparelho, ainda na fila.
   * Ausente = nenhuma (ou retrato antigo)
   */
  fotosExterna?: FotoExterna[];
  /**
   * Item 12 + A24/A30: os dados da unidade externa SUGERIDOS em campo (a empresa no "só sugere") e ainda a conferir no
   * escritório — o cadastro não mudou. Vazio (null) = sugeriu apagar. Ausente = nenhuma sugestão (ou retrato antigo)
   */
  externaSugerida?: Partial<Record<keyof UnidadeExterna, string | null>> | null;
  /** A etiqueta dada como ilegível NESTE aparelho (na fila ou enviada, até o próximo retrato); ausente = não */
  etiquetaIlegivel?: boolean;
  /** A etiqueta QR colada ou lida no cadastro NESTE aparelho (na fila ou enviada, até o próximo retrato); ausente = nenhuma */
  etiquetaColada?: string | null;
}
/** Uma foto da unidade externa: `src` = a rota do app (servidor) ou a imagem guardada no aparelho (`pendente`) */
export interface FotoExterna { src: string; clientId?: string | null; pendente?: boolean }
export interface EquipamentoUnidade extends EquipamentoInfo {
  tipoEquipamentoId: string | null;
  qr: { tokenPublico: string; codigo: string } | null;
}

/** 31/12: a etiqueta QR de um equipamento INATIVO do local (lib/tecnico/etiqueta-inativo) */
export interface EtiquetaInativa {
  id: string; titulo: string; local: string | null; ambiente?: string | null; qr: { tokenPublico: string; codigo: string };
  /** OS sem local definido: os ativos do MESMO local dele (ausente = todos os de `equipamentosUnidade`) */
  alvos?: string[];
}
/** A etiqueta que passou do inativo (`de`) para o ativo (`para`) NESTE aparelho, até o próximo retrato */
export interface EtiquetaPassada { de: string; para: string; codigo: string }

export type ItemTela = ItemExecucao & { ordem: number };
export interface CampoFormularioTela { id: string; label: string; tipo: string; obrigatorio: boolean; ordem: number; opcoes: unknown; ativo: boolean }
export type RespostaTela = RespostaItem & { audioId: string | null; /** áudio gravado no aparelho, ainda não enviado */ audioLocal?: string | null };
export interface FotoTela {
  id: string | null; clientId: string | null; itemId: string | null; momento: "ANTES" | "DEPOIS" | null;
  /** D4: a legenda escrita pelo técnico ou pelo escritório (null/ausente = a do sistema) */
  legenda?: string | null;
  /** Imagem guardada no aparelho (ainda não enviada) */
  local?: string;
  pendente?: boolean;
  /** N8: foi quem está com o aparelho que tirou (só ele apaga). Ausente = retrato antigo ou tirada neste aparelho */
  podeMexer?: boolean;
  /** Item 9 (A33): a foto do problema da situação (Atenção/Parado); sem item e sem antes/depois. Ausente = não é */
  problema?: boolean;
}
export interface EquipamentoTela {
  vinculoId: string | null;
  feito: boolean;
  observacao: string | null;
  equipamento: EquipamentoInfo;
  itens: ItemTela[];
  respostas: Record<string, RespostaTela>;
  fotos: FotoTela[];
  formulario: (Omit<FormularioExecucao, "campos"> & { campos: CampoFormularioTela[] }) | null;
  faltas: FaltasEquipamento;
  completo: boolean;
  /** Vinculado no aparelho, ainda não confirmado */
  pendente?: boolean;
  /** N8: outra pessoa gravou no checklist dele depois da última gravação de quem está com o aparelho; ausente em retratos antigos */
  colega?: ColegaNoEquipamento | null;
  /**
   * N6: cadastrado em campo por QUEM ESTÁ COM O APARELHO nesta OS (pelo histórico da OS): ele pode desfazer o cadastro
   * antes de concluir. Ausente em retratos antigos (= não)
   */
  cadastradoPorMim?: boolean;
  /** T5: vinculado em campo (e por quem está com o aparelho) e os colegas com fotos/respostas nele; ausente = previsto/antigo */
  desvinculo?: DesvinculoRetrato;
  /** Só na tela (lib/tecnico/offline/estado): o colega desta atividade que já mexeu nele ("Bruno"); null = ninguém */
  comColega?: string | null;
  /**
   * A situação informada (Normal / Atenção / Parado) e o que o equipamento precisa, como o relatório lê: o resumo do
   * Concluir usa (lib/relatorio-os/resumo-equipamentos). Ausentes = não informados (ou retrato antigo): pelo checklist
   */
  situacao?: SituacaoEquipamento | null;
  /** Item 9 (A33): no app, "O que está acontecendo" (Atenção/Parado) — a mesma coluna que o relatório lê */
  necessidade?: string | null;
  /** Item 9 (A33): há áudio do "O que está acontecendo" no servidor (o áudio em si é servido à parte); ausente = não */
  situacaoAudio?: boolean;
  /** O áudio gravado no aparelho, ainda não enviado (null = apagado no aparelho; ausente = nada mexido aqui) */
  situacaoAudioLocal?: string | null;
  /** A1: quando tocaram "Iniciar limpeza" (ISO); ausente = não tocado (ou retrato antigo): a câmera decide pelas fotos */
  limpezaIniciadaEm?: string | null;
  /**
   * Item 16 (2ª rodada): o que falta das fotos mínimas do tipo de OS, calculado NO APARELHO (recalcular, com as fotos da
   * fila). null/ausente = atingiu (ou sem regra): só então o equipamento conta como concluído no contador
   */
  fotosFaltam?: FaltaFotos | null;
}
export interface AdicionalTela {
  id: string | null; clientId: string | null; descricao: string; equipamentoId: string | null;
  /** O escritório já avaliou a cobrança: o app trava a edição. A decisão em si (e o preço) não vem para o app */
  cobrancaDecidida?: boolean;
  /** Só em retratos antigos guardados no aparelho (o servidor não manda mais a decisão) */
  statusCobranca?: "A_AVALIAR" | "COBRAR" | "NAO_COBRAR";
  fotos: { id: string | null; clientId: string | null; local?: string; /** N10: pode apagar esta foto (ausente = pode) */ podeMexer?: boolean }[];
  criadoPor: string | null;
  pendente?: boolean;
  /** N10: quem está com o aparelho lançou ou é o líder da atividade: edita e tira. Ausente = retrato antigo ou lançado aqui */
  podeMexer?: boolean;
}
/** Foto do serviço (galeria da OS): equipamento da OS ou Geral (null) + legenda */
export interface FotoServicoTela {
  id: string | null; clientId: string | null; equipamentoId: string | null; legenda: string | null;
  /** T2 (20): "GALERIA" = escolhida da galeria do celular, com a data original (ISO); ausentes em retratos antigos */
  origem?: string | null; tiradaEm?: string | null;
  /** Imagem guardada no aparelho (ainda não enviada) */
  local?: string;
  pendente?: boolean;
  /** N10: quem está com o aparelho tirou ou é o líder da atividade: apaga e corrige a legenda. Ausente = pode */
  podeMexer?: boolean;
  /** N10: quem tirou (o nome), para o "Lançado por Fulano" da foto de outro; ausente em retratos antigos */
  criadoPor?: string | null;
}
export type FormularioAtividadeTela = Omit<FormularioDaAtividade, "campos"> & { campos: CampoFormularioTela[] };
export interface ExecucaoTela {
  /** 31/12: as etiquetas de cadastro inativo que passaram para um ativo NESTE aparelho; ausente = nenhuma */
  etiquetasPassadas?: EtiquetaPassada[];
  /**
   * T2 (13): o perfil do tipo de OS (abas); ausente em retratos antigos = o de sempre (lib/os/perfil-tipo-os).
   * `modeloRelatorio`: o modelo do relatório do tipo (a palavra da linha de totais do resumo do Concluir); ausente = o padrão
   */
  atividade: { id: string; titulo: string; status: string; tipoOs: ({
    id: string; nome: string; cor: string; modeloRelatorio?: string | null; /** A17: OBRIGATORIO | OPCIONAL | NAO_USA; ausente = Opcional */ materiaisAoConcluir?: string | null;
    /** Item 16 (2ª rodada): as fotos mínimas por equipamento (antes e depois); ausente (retrato antigo) = sem regra, como antes */
    fotosMinimas?: FotosMinimas;
    /** Menos toques (22/12): a pergunta "Concluir com menos equipamentos?"; ausente (retrato antigo) = avisa, como antes */
    avisarNaoAtendidos?: boolean;
  } & Partial<PerfilTipoOs>) | null;
    /** G12: a concluída, quando terminou e o resumo (do servidor ou do "concluir" na fila); ausente em retratos antigos */
    concluidaEm?: Date | string | null; resumo?: string | null;
    /** OS reaberta: o resumo escrito na conclusão anterior; ausente em retratos antigos */
    resumoAnterior?: string | null;
  };
  os: { id: string; numero: string; status: string; clienteId: string; unidadeId: string | null };
  bloqueada: boolean;
  equipamentos: EquipamentoTela[];
  adicionais: AdicionalTela[];
  /** Fotos do serviço tiradas nesta atividade; ausente em retratos antigos */
  fotosServico?: FotoServicoTela[];
  /** T2: fotos gerais (sem equipamento) que o app já enviou nas OUTRAS atividades desta OS (o limite é por OS); ausente = 0 */
  fotosGeraisOutras?: number;
  conclusao: ResultadoConclusao;
  /** Saída da exigência de equipamento (tipo, recorrente, justificada); ausente em retratos antigos */
  dispensaEquipamento?: DispensaEquipamento | null;
  /** Os formulários do tipo de OS, respondidos uma vez por atividade; ausente = o tipo não tem (ou retrato antigo) */
  formulariosAtividade?: FormularioAtividadeTela[];
  /** "A caminho" / "Cheguei" registrados hoje nesta atividade; ausente em retratos antigos */
  avisos?: AvisosTela;
  /** Aceite do cliente colhido NESTE aparelho (ainda na fila ou já enviado) */
  aceiteLocal?: { nome: string; em: string };
  /** O cliente não assinou, registrado neste aparelho (pode ainda não ter subido) */
  recusaLocal?: RecusaDaOs;
  /** Materiais usados em campo (sem valores); ausente em retratos antigos */
  materiais?: MaterialTela[];
  /** D5 — separado para esta OS que o próximo uso de cada produto consome (produtoId → quantidade); ausente em retratos antigos */
  separado?: Record<string, number>;
  /** O que o escritório já separou ou usou nesta OS (para não lançar de novo); ausente em retratos antigos */
  doEscritorio?: MaterialDoEscritorio[];
  /** Comentários da OS (conversa interna com o escritório); ausente em retratos antigos */
  comentarios?: ComentarioTela[];
  /** D1: a pausa aberta (null = em execução); ausente em retratos antigos */
  pausa?: PausaTela | null;
  /** D1: a visita foi encerrada como "Não concluída — precisa voltar" neste aparelho (ainda na fila ou já enviada) */
  naoConcluida?: { motivo: string; em: string } | null;
  /** Leva campo (item 23): "Precisa de orçamento" (com a fila deste aparelho aplicada); ausente em retratos antigos */
  orcamento?: OrcamentoTela;
  /** A17: "Não usei material" (quem e quando; null/ausente = não marcado) */
  semMaterial?: SemMaterialTela | null;
  /**
   * Item 4 (2ª rodada): "Acompanhado por" no Concluir — o modo do tipo de OS, o que está gravado (com o "concluir" da
   * fila aplicado) e a sugestão. Ausente (retrato antigo) = o campo não aparece, como antes
   */
  acompanhante?: AcompanhanteTela;
  /**
   * Item 9 (A22+A33): como a empresa usa a Situação (obrigatória/opcional/desligada e a foto do problema). Ausente =
   * retrato antigo: opcional, como antes (lib/tecnico/situacao-equipamento › REGRAS_SITUACAO_RETRATO_ANTIGO)
   */
  regrasSituacao?: RegrasSituacao;
}

/** A pausa aberta da atividade (D1) */
export interface PausaTela { clientId: string; motivo: string; impedimento: boolean; inicio: string; observacao?: string | null; pendente?: boolean }

/** O que o servidor manda (e o aparelho guarda) de uma atividade */
export interface RetratoAtividade {
  /** D1: os motivos de pausa da empresa (ativos, na ordem); ausente em retratos antigos */
  motivosPausa?: { id: string; nome: string; tipo: "IMPEDIMENTO" | "INTERVALO"; pedeTexto: boolean }[];
  cartao: CartaoTela;
  execucao: ExecucaoTela;
  equipamentosUnidade: EquipamentoUnidade[];
  /** 31/12: as etiquetas dos equipamentos inativos do local; ausente = retrato antigo (o servidor responde na leitura) */
  etiquetasInativas?: EtiquetaInativa[];
  checklistsPorTipo: Record<string, ItemTela[]>;
  /** Cadastro de equipamento em campo: null = permissão desligada; ausente em retratos antigos */
  cadastro?: CadastroCampo | null;
  /** Aviso ao cliente ("A caminho" / "Cheguei"): null = permissão desligada; ausente em retratos antigos */
  avisoCliente?: AvisoClienteRetrato | null;
  /** Aceite do cliente na conclusão da OS: null = não se aplica a quem está logado; ausente em retratos antigos */
  aceite?: AceiteRetrato | null;
  /** Atividade esquecida em andamento (limite, jornada, última gravação); ausente em retratos antigos */
  andamento?: AndamentoRetrato;
  /** WhatsApp do cliente: sempre null desde o app de campo, item 2 (o técnico não vê o número). Ausente em retratos antigos */
  whatsapp?: string | null;
  /** O relatório da visita (link com token, e a empresa e a OS para a mensagem); ausente em retratos antigos */
  relatorio?: RelatorioRetrato | null;
  /** Módulos da empresa que o app usa (campo-ponte); ausente em retratos antigos = tudo ligado */
  /** frivoIa (Fase 4): false = o Concluir não pede o rascunho à IA; ausente (retrato antigo) = pede e o servidor confere */
  modulos?: { equipamentos: boolean; qrcodes: boolean; frivoIa?: boolean };
  /** COM-2B: quanto ESTE técnico ganha por equipamento (feito e completo) e o que o servidor já confirmou; null/ausente = não se aplica */
  comissao?: ComissaoRetrato | null;
  /** T5: quem está com o aparelho é o responsável (líder) da atividade — desvincula o que a equipe vinculou; ausente = não */
  desvincular?: { lider: boolean } | null;
  /** Leva campo (item 16): o material padrão por equipamento dos serviços da OS; null/ausente = nada a sugerir */
  materialPadrao?: MaterialPadraoRetrato | null;
  /**
   * Item 7 (2ª rodada): a ficha de cada equipamento DA OS (foto do cadastro, dados técnicos, selos, pendências, últimos
   * atendimentos, medições e peças), guardada no aparelho: abre sem sinal. Ausente = retrato antigo (só o cadastro)
   */
  fichas?: Record<string, FichaRetrato> | null;
  /**
   * A24 (item 11): o "Corrigir" da ficha — o modo da empresa (ConfigApp.corrigirEquipamento: CONFERENCIA ou SUGERE) e,
   * quando o cadastro em campo está desligado (`cadastro` nulo), os tipos e o que a empresa sabe deles (o aviso "mesmo
   * modelo como outro tipo"). null = desligado (modo NAO ou sem o módulo Equipamentos): o "Corrigir" não aparece.
   * Ausente = retrato antigo: "Corrigir" é a mensagem ao escritório
   */
  correcao?: CorrecaoRetrato | null;
  /**
   * A26 (PR #455; item 15 no app): a atividade anterior da OS, o recado desta, a conversa da OS e onde cada equipamento
   * da OS já conta fora desta atividade. Ausente = retrato antigo (nada aparece)
   */
  continuidade?: ContinuidadeRetrato | null;
  /**
   * Frivo IA: o "Antes de começar" (até 3 linhas dos registros do local: reclamação ou chamado aberto, pendência,
   * medição fora da faixa, última visita). null = módulo desligado ou nada a dizer; ausente = retrato antigo
   */
  antes?: AntesDeComecarRetrato | null;
  /** A9: quem está junto na atividade (a pergunta do app e a resposta). Ausente = retrato antigo (não pergunta) */
  presentes?: RetratoPresentes | null;
  /**
   * Frivo IA: o "Contar o que foi feito" (módulo ligado e permissão de responder o checklist) e se a OS é do PMOC.
   * null/ausente = o botão não aparece (módulo desligado, sem permissão ou retrato antigo)
   */
  contar?: { pmoc: boolean } | null;
  /** A marca do que já foi gravado (lib/execucao/marca-retrato): a OS em dupla confere por ela. Ausente = retrato antigo */
  marca?: string | null;
  geradoEm: string;
}

/** A24 (item 11): o que o retrato leva para o técnico corrigir o cadastro do equipamento sem sinal */
export interface CorrecaoRetrato {
  modo: ModoNaFolha;
  /** Só sem o cadastro em campo no retrato (senão valem `cadastro.tipos` e `cadastro.sugestaoTipo`) */
  tipos?: TipoCadastro[];
  sugestaoTipo?: ConhecimentoTipos | null;
}

export type EstadoOperacao = "pendente" | "erro" | "enviada";
/** Operação na fila do aparelho */
export type OperacaoFila = Operacao & {
  seq?: number;
  criadoEm: string;
  estado: EstadoOperacao;
  tentativas: number;
  erro?: string | null;
  status?: number | null;
  /** Quando o servidor confirmou (fica aplicada na tela até chegar um retrato mais novo) */
  enviadaEm?: number | null;
  /** Só no aparelho (não sobe): a OS como a pessoa escolheu ("OS-4440"), para dizer qual é mesmo se ela sair do dia */
  osNumero?: string | null;
  /**
   * Só no aparelho (não sobe): item 12 + A24/A30 — a correção dos dados da unidade externa vale na tela na hora (a
   * empresa estava "com conferência" quando o técnico salvou). Ausente = não muda a tela (só sugere, ou outra correção)
   */
  correcaoNaTela?: boolean;
  /** Só no aparelho (não sobe): `em` já é a hora acertada pela do servidor (ausente = versão anterior do app) */
  acertada?: boolean;
  /** Só no aparelho (não sobe). Item 15 (A26): o vínculo recusado com 409 diz onde cada equipamento já conta */
  conflitos?: ConflitoNaFila[] | null;
};

/** Distribui o Omit pelos membros da união (o Omit comum junta tudo e perde o "tipo"). */
export type SemControle<T> = T extends unknown ? Omit<T, "id" | "em"> : never;
export type NovaOperacao = SemControle<Operacao> & Pick<OperacaoFila, "osNumero" | "correcaoNaTela">;

export interface RelatorioRetrato { link: string; empresa: string; osNumero: string }
