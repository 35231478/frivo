/**
 * PAINEL DE PENDÊNCIAS — o catálogo puro (servidor, tela e testes).
 *
 * O que precisa de ação hoje, por área. Não há contagem nem regra aqui: os números vêm de `contarSino`
 * (lib/alertas/sino-server), os mesmos do sino; quem pode ver cada item é o escopo do sino
 * (lib/alertas/sino › escopoDoSino). Este arquivo só diz, para cada item, o rótulo, o tom, o ícone e o
 * destino do toque — e o sino lê daqui o rótulo e o destino dos mesmos itens, para não haver dois.
 *
 * O toque leva para onde o item se resolve: com um registro só (e o id dele), abre o registro; com vários,
 * a lista já filtrada. O total (o número do sino, a aba e a tela) é o de lib/alertas/resumo.
 */
import { urlConversaEscritorio } from "@/lib/chat/regras";
import type { EscopoDoSino } from "@/lib/alertas/sino";
import { ehAvisoDoNumero, type AvisoDoNumero } from "@/lib/alertas/lidos";
import { FILTRO_SEM_TECNICO } from "@/lib/os/sem-tecnico";
import { FILTRO_AGUARDANDO_PEDIDO, FILTRO_CONFERIR_PEDIDO } from "@/lib/pedido-cliente/where";
import { reais } from "@/lib/pedido-cliente/regra";
import { FILTRO_VENCENDO } from "@/lib/orcamentos/ciclo";
import { FILTRO_MATERIAL_CONFERIR } from "@/lib/contratos/materiais-campo";
import { FILTRO_ORCAMENTO_A_FAZER } from "@/lib/orcamentos/pendencia";
import { urlDoAvisoOs } from "@/lib/listas/avisos-os";
import { ROTULO_MATERIAIS_A_CONFERIR, URL_MATERIAIS_A_CONFERIR } from "@/lib/materiais/regras";
import { urlConferirOs } from "@/lib/os/painel-conferir";
import { ROTULO_OS_A_FATURAR, URL_OS_A_FATURAR, urlDaOsAFaturar } from "@/lib/os/a-faturar";
import { ROTULO_PENDENCIA_AVISO_CHEGADA, URL_AVISOS_CHEGADA } from "@/lib/os/aviso-chegada";
import { urlPendenciaAtividade } from "@/lib/atividades/pendencias";
import { hrefSolicitacoesPendentes, textoUrgentes } from "@/lib/solicitacoes";
import { URL_CLIENTES_SEM_CONTATO_RELATORIO } from "@/lib/relatorio-envio/pendencia";
import { DIAS_AVISO_CERTIFICADO } from "@/lib/nfse/regras";
import { hrefDocumentosVencendo, hrefRevisoes } from "@/lib/alertas/destinos-sino";
import { ROTULO_PENDENCIA_RETORNO, urlConfirmarRetorno } from "@/lib/retornos/regras";
import { ROTULO_PENDENCIA_DUPLICADAS, URL_DESPESAS_DUPLICADAS } from "@/lib/financeiro/despesas-duplicadas";
import { hrefFolhaDoMes, ROTULO_PENDENCIA_FOLHA } from "@/lib/folha/destino";
import { hrefReceitasSemNfse, ROTULO_PENDENCIA_SEM_NFSE } from "@/lib/financeiro/receitas-sem-nfse";

/** R5: a lista das OS com orçamento a fazer (o filtro da lista de OS) */
export const URL_ORCAMENTOS_A_FAZER = `/ordens?orcamento=${FILTRO_ORCAMENTO_A_FAZER}&periodo=todos`;

export type TomPendencia = "atrasado" | "atencao" | "acento";
export type AreaPendencia = "operacao" | "comercial" | "financeiro" | "estoque";
/** A chave do ícone (a tela traduz para o componente: components/alertas/icones-pendencia) */
export type IconePendencia = "solicitacao" | "art" | "semTecnico" | "atrasada" | "esquecida" | "impedimento" | "comentario" | "pmoc" | "orcamento" | "despesa" | "pagar" | "receber" | "estoque" | "pedidoCliente" | "semNotificacao" | "obra" | "whatsapp" | "relatorio" | "documento" | "contrato" | "veiculo" | "equipamento" | "licitacao" | "retorno" | "duplicada" | "semNfse" | "rotina" | "exportacao" | "folha";

/** Os números que o catálogo usa (o retorno de contarSino tem todos) */
export interface DadosPendencias {
  osSemTecnico: number; osSemTecnicoId: string | null;
  atendimentosAtraso: number;
  /** Solicitações de clientes (portal, QR Code, WhatsApp) que ninguém aceitou nem recusou */
  chamadosPortal?: number;
  /** Destas, as urgentes (já contadas acima): vão escritas sob o rótulo */
  chamadosUrgentes?: number; chamadoPortalId?: string | null;
  atividadesEsquecidas: number; atividadeEsquecidaOsId: string | null;
  /** D1: pausa por impedimento em aberto; visita encerrada como "Não concluída" esperando nova data */
  impedimentosAbertos?: number; impedimentoOsId?: string | null;
  visitasNaoConcluidas?: number; naoConcluidaOsId?: string | null;
  /** Visita atrasada e não iniciada que ficou com uma equipe inativa: alguém assume (lib/equipes/visitas-da-equipe-inativa) */
  visitasEquipeInativa?: number; visitaEquipeInativaOsId?: string | null;
  comentariosCampo: number; comentarioCampoOsId: string | null;
  pmocsVencendo: number;
  /** Varredura operacional, PR 6: veículos com documento ou despesa vencida ou vencendo (e o veículo, quando é um só) */
  documentosVencendo?: number; documentoVencendoVeiculoId?: string | null;
  /** Veículos com a revisão vencida ou próxima (e o veículo, quando é um só) */
  revisoesVeiculo?: number; revisaoVeiculoId?: string | null;
  /** PMOC PR C (C3): o laudo da qualidade do ar vencendo e vencido, e o mais urgente de cada (o local e o cliente) */
  laudosVencendo?: number; laudosVencidos?: number;
  laudoVencendo?: AvisoDoLaudo | null; laudoVencido?: AvisoDoLaudo | null;
  /** PMOC: ocorrência automática nova, Alta ou Crítica (a mais recente e o plano dela) */
  ocorrenciasNovas?: number; ocorrenciaNovaId?: string | null; ocorrenciaNovaPmocId?: string | null;
  /** A34: as ocorrências abertas que estão com a pessoa (e a mais recente) */
  ocorrenciasComigo?: number; ocorrenciaComigoId?: string | null; ocorrenciaComigoAba?: string | null;
  orcamentosVencendo: number; orcamentoVencendoId: string | null;
  /** Desconto acima do limite esperando a decisão desta pessoa, e o pedido mais recente */
  descontosAAprovar?: number; descontoAAprovarId?: string | null;
  /** R5: orçamento a fazer (OS concluída que pede orçamento), no prazo e vencido; a OS mais urgente de cada */
  orcamentosAFazer?: number; orcamentoAFazerOsId?: string | null;
  orcamentosAFazerVencidos?: number; orcamentoAFazerVencidoOsId?: string | null;
  despesasCampo: number;
  estoqueNegativoCampo: number;
  /** PJ4.2 (item 17): material de campo esperando a conferência do escritório (e a OS, se for uma só) */
  materiaisConferir?: number; materialConferirOsId?: string | null;
  /** Atendimento WhatsApp (PR 5): conversas sem resposta e sem OS além do tempo da empresa (e a mais recente de cada) */
  whatsappSemResposta?: number; whatsappSemRespostaId?: string | null;
  whatsappSemOs?: number; whatsappSemOsId?: string | null;
  /** Licitações, PR C: data crítica que passou sem concluir e a que chega em até 3 dias (o cartão e o nome da mais urgente) */
  licitacaoDatasAtrasadas?: number; licitacaoDataAtrasadaId?: string | null; licitacaoDataAtrasada?: AvisoDaDataLicitacao | null;
  licitacaoDatasProximas?: number; licitacaoDataProximaId?: string | null; licitacaoDataProxima?: AvisoDaDataLicitacao | null;
  /** PC-2: pedidos de compra do portal esperando a conferência */
  pedidosConferir?: number; pedidoConferirOsId?: string | null; pedidoConferirOrcamentoId?: string | null;
  /** OS a conferir (a fila da conferência; parte 5c: também no sino, fora do número) e a OS, quando é uma só */
  materiaisAConferir?: number; materialAConferirOsId?: string | null;
  /** Ficha da OS, parte 5b: a fila A faturar — quantas OS, o valor somado e a OS, quando é uma só (lib/os/a-faturar) */
  osAFaturar?: number; osAFaturarTotal?: number; osAFaturarOsId?: string | null;
  /** Faturar o mês (PR4): a geração automática dos últimos dias (lib/faturamento/faturar-mes-auto-server) */
  faturasAuto?: { faturas: number; total: number; erro?: string } | null;
  /** Cobrança C5: grupos de despesas possivelmente duplicadas (a tela de conferência) e as faturas de serviço com o
   * pedido recebido e sem NFS-e (o valor somado e a mais antiga) — no sino, fora do número, e no painel */
  despesasDuplicadas?: number;
  receitasSemNfse?: number; receitasSemNfseTotal?: number; receitaSemNfseMedicaoId?: string | null;
  /** Rotinas: as rotinas automáticas com falha na empresa e a frase da mais recente (o problema e o que fazer) */
  rotinasComFalha?: number; rotinaComFalha?: { texto: string; href: string } | null;
  /** LGPD: exportação completa gerada por outro administrador nos últimos dias, e a frase da mais recente */
  exportacoesCompletas?: number; exportacaoCompletaId?: string | null; exportacaoCompletaTexto?: string | null;
  foraDoNumero?: {
    contasPagarHoje: number; contasReceberHoje: number; pedidosAguardando?: number; pedidosAguardandoTotal?: number;
    /** Lacunas do Conta Azul: as contas a pagar e a receber vencidas (de qualquer data) */
    contasPagarVencidas?: number; contasReceberVencidas?: number;
    /** Colaboradores com aviso obrigatório e sem notificações no celular (um só: a ficha dele) */
    semNotificacoes?: number; semNotificacaoTecnicoId?: string | null;
    /** PMOC B-2: OS de PMOC com manutenção atrasada (um plano só: ele) */
    pmocOsAtrasadas?: number; pmocAtrasadoId?: string | null;
    /** Mesa do RT: meses devolvidos (para quem edita o PMOC) e, para o RT, os do último mês que esperam a aprovação dele */
    pmocDevolvidos?: number; pmocParaAprovar?: number;
    /** Decisão 2 do PR C: locais com plano vigente e nenhum laudo da qualidade do ar (e o primeiro deles) */
    locaisSemLaudo?: number; localSemLaudo?: AvisoDoLaudo | null;
    /** Projetos (O-1, PR B): obras atrasadas (uma só: ela) */
    obrasAtrasadas?: number; obraAtrasadaId?: string | null;
    /** Projetos (O-4, PR C): medições a emitir (uma obra só: ela) e enviadas sem aprovação há mais que os dias da obra */
    medicoesAEmitir?: number; medicaoAEmitirObraId?: string | null;
    medicoesAguardando?: number; medicaoAguardandoObraId?: string | null; medicaoAguardandoId?: string | null;
    /** Projetos (O-3, PR C): os avisos de custo (quem vê o custo da obra) — OS de obra concluída sem material, nota de
     * compra sem obra, obra com o custo real acima do orçado num capítulo */
    osObraSemMaterial?: number; osObraSemMaterialObraId?: string | null;
    notasSemObra?: number; notaSemObraId?: string | null;
    obrasCustoAcima?: number; obraCustoAcimaId?: string | null;
    /** Anotações 01/12 (D2): ART individual ou ITEM de ART múltipla vencendo (nos dias de aviso da empresa) e vencida; o mais urgente de cada */
    artsVencendo?: number; artsVencidas?: number;
    artVencendo?: AvisoDaArt | null; artVencida?: AvisoDaArt | null;
    /** 30/12: a ART (ou o item da múltipla) que não cobre mais nenhum plano vigente, esperando Encerrar ou Manter */
    artsSemUso?: number; artSemUso?: Omit<AvisoDaArt, "dias"> | null;
    /** Leva 05/12 (R2): clientes sem contato marcado para receber relatório, com OS concluída esperando o envio
     * (o primeiro deles, e o nome quando é um só) */
    relatoriosSemContato?: number; relatorioSemContatoClienteId?: string | null; relatorioSemContatoCliente?: string | null;
    /** Licitações, fase 1: documento da empresa vencendo (nos dias de aviso dela) e vencido; o mais urgente de cada
     * (só com o módulo "Documentos da empresa" ligado) */
    documentosVencendo?: number; documentosVencidos?: number;
    documentoVencendo?: AvisoDoDocumento | null; documentoVencido?: AvisoDoDocumento | null;
    /** Licitações, PR C: cartões abertos com documento que vence antes da sessão (só com os dois módulos ligados) */
    licitacoesDocumentoAntes?: number; licitacaoDocumentoAntes?: AvisoDaDataLicitacao | null;
    /** OS esperando a conferência dos materiais (a fila; uma só: ela) */
    /** Pedido da sessão App: OS com "Cheguei" que não avisou o cliente e sem "Ciente" (a mais recente) */
    avisosChegada?: number; avisoChegadaOsId?: string | null;
    /** Boletos A5: dias até o certificado da integração bancária vencer (negativo = venceu; null = sem certificado) */
    certificadoBancoDias?: number | null;
    /** Certificado digital A1 (o da nota fiscal, em Dados fiscais): dias até vencer (negativo = venceu; null = sem certificado) */
    certificadoDigitalDias?: number | null;
    /** Proposta 5.4: contrato ativo com o fim da vigência nos dias de aviso da empresa (um só: ele) */
    contratosVencendo?: number; contratoVencendoId?: string | null;
    /** O contrato ativo que passou do fim da vigência (um só: ele) */
    contratosVencidos?: number; contratoVencidoId?: string | null;
    /** Locais com plano ativo que o contrato não cobre (de um contrato só: ele) */
    locaisForaDoContrato?: number; localForaContratoId?: string | null;
    /** Anotação do Edione: equipamentos com dado alterado em campo, a conferir (um só: ele) */
    cadastrosAConferir?: number; cadastroAConferirEquipamentoId?: string | null;
    /** Retorno programado: a manutenção combinada chegando, a confirmar com o cliente (um só: ele) */
    retornosAConfirmar?: number; retornoAConfirmarId?: string | null;
    /** Folha do mês sem gerar perto do dia do salário: o mês e os dias que faltam (nunca nome nem valor) */
    folhaAGerar?: { competencia: string; dias: number };
  };
}

/** O laudo mais urgente (o mesmo de lib/pmoc-laudos-server › AvisoLaudo, sem depender do servidor) */
export interface AvisoDoLaudo { clienteId: string; clienteNome: string; unidadeId: string; unidadeNome: string; pmocId?: string | null; dias: number }
/**
 * O toque leva ao PMOC em vigor do local, onde ficam os laudos dele. "Laudos do ar" saiu da ficha do cliente por
 * enquanto (anotação de 16/12). Sem o plano, vai à lista do PMOC.
 */
export const hrefDoLaudo = (a: AvisoDoLaudo | null | undefined) => (a?.pmocId ? `/pmoc/${encodeURIComponent(a.pmocId)}` : "/pmoc");
const localDoLaudo = (n: number, a: AvisoDoLaudo | null | undefined) => (n === 1 && a ? `${a.clienteNome} · ${a.unidadeNome}` : null);

/** A ART mais urgente (o mesmo de lib/arts/art-server › AvisoArt, sem depender do servidor) */
export interface AvisoDaArt { artId: string; itemId: string | null; clienteNome: string; numero: string; dias: number }
/** O toque leva às ARTs: uma só, aberta na gaveta (com o botão do WhatsApp); várias, a lista */
const hrefDaArt = (n: number, a: AvisoDaArt | null | undefined) => (n === 1 && a ? `/arts?art=${encodeURIComponent(a.artId)}` : "/arts");
const detalheDaArt = (n: number, a: Pick<AvisoDaArt, "numero" | "clienteNome"> | null | undefined) => (n === 1 && a ? `ART ${a.numero} · ${a.clienteNome}` : null);

/** O documento da empresa mais urgente (o mesmo de lib/documentos-empresa/servidor › AvisoDocumento) */
export interface AvisoDoDocumento { id: string; nome: string; dias: number }
export const URL_DOCUMENTOS_EMPRESA = "/documentos-empresa";
const detalheDoDocumento = (n: number, a: AvisoDoDocumento | null | undefined) => (n === 1 && a ? a.nome : null);

/** A data de licitação mais urgente (o mesmo de lib/licitacoes/datas-servidor › AvisoDaData, sem depender do servidor) */
export interface AvisoDaDataLicitacao { licitacaoId: string; numero: string; nome: string }
/** Licitações: um cartão só abre as datas dele; vários, a aba Datas */
export const URL_DATAS_LICITACOES = "/licitacoes?aba=datas";
const hrefDaDataLicitacao = (n: number, a: AvisoDaDataLicitacao | null | undefined) => (n === 1 && a ? `/licitacoes?datas=${encodeURIComponent(a.licitacaoId)}` : URL_DATAS_LICITACOES);
const detalheDaDataLicitacao = (n: number, a: AvisoDaDataLicitacao | null | undefined) => (n === 1 && a ? `${a.numero} · ${a.nome}` : null);

export interface ItemPendencia {
  id: IdPendencia;
  rotulo: string;
  valor: number;
  href: string;
  tom: TomPendencia;
  icone: IconePendencia;
  /** Ao lado do número (ex.: o total em R$ parado) */
  detalhe?: string | null;
}

export const ROTULO_AREA: Record<AreaPendencia, string> = {
  operacao: "Operação", comercial: "Comercial", financeiro: "Financeiro", estoque: "Estoque",
};

/** Atendimento WhatsApp: uma conversa só abre ela; várias, a tela de Atendimento no filtro "Em alarme" */
export const URL_ALARMES_WHATSAPP = "/atendimento?filtro=alarmes";
export const hrefConversa = (valor: number, id: string | null | undefined) => umOuLista(valor, id ?? null, (c) => `/atendimento?c=${encodeURIComponent(c)}`, URL_ALARMES_WHATSAPP);
/** Um registro só e o id dele: abre o registro; senão, a lista filtrada */
const umOuLista = (valor: number, id: string | null, registro: (id: string) => string, lista: string) =>
  valor === 1 && id ? registro(id) : lista;

/** Boletos A5: a integração bancária (Configurações) e os dias do certificado ao lado do item */
const URL_INTEGRACAO_BANCO = "/configuracoes/integracoes/inter";
/** O certificado digital A1 (o da nota fiscal) fica em Dados fiscais (Financeiro › Fiscal) */
const URL_DADOS_FISCAIS = "/financeiro/fiscal";
const textoDiasCertificado = (n: number | null | undefined) =>
  n == null ? null : n < 0 ? `há ${-n} ${n === -1 ? "dia" : "dias"}` : n === 0 ? "hoje" : `em ${n} ${n === 1 ? "dia" : "dias"}`;

/** A URL das contas que vencem hoje (o cartão "Vence hoje" com o período "Hoje"; o mesmo de SP_CONTAS_HOJE) */
export const CONTAS_HOJE = "card=VENCE_HOJE&periodo=hoje";
/** A URL das contas vencidas de qualquer data (o cartão "Vencidos" com o período "Todos"; o mesmo de SP_CONTAS_VENCIDAS) */
export const CONTAS_VENCIDAS = "card=VENCIDO&periodo=todos";

interface DefPendencia {
  area: AreaPendencia;
  rotulo: string;
  tom: TomPendencia;
  icone: IconePendencia;
  /** O grupo do escopo do sino que libera o item (permissão + nunca o técnico no modo técnico) */
  escopo: keyof EscopoDoSino;
  valor: (d: DadosPendencias) => number;
  href: (d: DadosPendencias) => string;
  detalhe?: (d: DadosPendencias) => string | null;
}

/** Os itens, na ordem do painel. */
export const PENDENCIAS = {
  chamadosPortal: {
    area: "operacao", rotulo: "Solicitações de clientes", tom: "acento", icone: "solicitacao", escopo: "osSemTecnico",
    valor: (d) => d.chamadosPortal ?? 0, href: (d) => hrefSolicitacoesPendentes(d.chamadosPortal ?? 0, d.chamadoPortalId), detalhe: (d) => textoUrgentes(d.chamadosUrgentes),
  },
  osSemTecnico: {
    area: "operacao", rotulo: "OS sem técnico", tom: "atencao", icone: "semTecnico", escopo: "osSemTecnico",
    valor: (d) => d.osSemTecnico,
    href: (d) => umOuLista(d.osSemTecnico, d.osSemTecnicoId, (id) => `/ordens/${id}`, `/ordens?tecnico=${FILTRO_SEM_TECNICO}&periodo=todos`),
  },
  whatsappSemResposta: {
    // PR 5: o cliente espera resposta além do tempo da empresa (contado só no horário comercial)
    area: "operacao", rotulo: "WhatsApp sem resposta", tom: "atrasado", icone: "whatsapp", escopo: "whatsapp",
    valor: (d) => d.whatsappSemResposta ?? 0, href: (d) => hrefConversa(d.whatsappSemResposta ?? 0, d.whatsappSemRespostaId),
  },
  whatsappSemOs: {
    // PR 5: a conversa está aberta além do tempo da empresa sem OS nem orçamento ligados
    area: "operacao", rotulo: "WhatsApp sem OS", tom: "atencao", icone: "whatsapp", escopo: "whatsapp",
    valor: (d) => d.whatsappSemOs ?? 0, href: (d) => hrefConversa(d.whatsappSemOs ?? 0, d.whatsappSemOsId),
  },
  osAtrasadas: {
    area: "operacao", rotulo: "OS atrasadas", tom: "atrasado", icone: "atrasada", escopo: "prazos",
    valor: (d) => d.atendimentosAtraso, href: () => "/ordens?prazo=atrasadas&periodo=todos",
  },
  atividadesEsquecidas: {
    area: "operacao", rotulo: "Atividades esquecidas em andamento", tom: "atencao", icone: "esquecida", escopo: "atividadesEsquecidas",
    valor: (d) => d.atividadesEsquecidas,
    href: (d) => umOuLista(d.atividadesEsquecidas, d.atividadeEsquecidaOsId, (id) => `/ordens/${id}`, urlPendenciaAtividade("esquecidas")),
  },
  impedimentosAbertos: {
    area: "operacao", rotulo: "Atividades pausadas por impedimento", tom: "atrasado", icone: "impedimento", escopo: "impedimentos",
    valor: (d) => d.impedimentosAbertos ?? 0,
    href: (d) => umOuLista(d.impedimentosAbertos ?? 0, d.impedimentoOsId ?? null, (id) => `/ordens/${id}`, urlPendenciaAtividade("impedimento")),
  },
  visitasNaoConcluidas: {
    area: "operacao", rotulo: "Visitas não concluídas (reagendar)", tom: "atencao", icone: "impedimento", escopo: "impedimentos",
    valor: (d) => d.visitasNaoConcluidas ?? 0,
    href: (d) => umOuLista(d.visitasNaoConcluidas ?? 0, d.naoConcluidaOsId ?? null, (id) => `/ordens/${id}`, urlPendenciaAtividade("nao_concluida")),
  },
  visitasEquipeInativa: {
    area: "operacao", rotulo: "Visitas atrasadas de equipe inativa", tom: "atrasado", icone: "semTecnico", escopo: "impedimentos",
    valor: (d) => d.visitasEquipeInativa ?? 0,
    href: (d) => umOuLista(d.visitasEquipeInativa ?? 0, d.visitaEquipeInativaOsId ?? null, (id) => `/ordens/${id}`, urlPendenciaAtividade("equipe_inativa")),
  },
  comentariosCampo: {
    // CHAT-1: a mensagem do campo abre a conversa da OS (uma só: ela; várias: a lista de Conversas)
    area: "operacao", rotulo: "Mensagens novas do campo", tom: "acento", icone: "comentario", escopo: "comentariosCampo",
    valor: (d) => d.comentariosCampo, href: (d) => urlConversaEscritorio(d.comentariosCampo === 1 ? d.comentarioCampoOsId : null),
  },
  conferenciaMateriais: {
    // A conferência (a fila, lib/materiais/conferencia-server): uma OS só abre o painel Conferir dela (parte 5c);
    // várias, a lista de OS no filtro "OS a conferir"
    area: "operacao", rotulo: ROTULO_MATERIAIS_A_CONFERIR, tom: "atencao", icone: "estoque", escopo: "conferenciaMateriais",
    valor: (d) => d.materiaisAConferir ?? 0,
    // parte 5c: uma OS só abre com o painel Conferir aberto
    href: (d) => umOuLista(d.materiaisAConferir ?? 0, d.materialAConferirOsId ?? null, urlConferirOs, URL_MATERIAIS_A_CONFERIR),
  },
  cadastrosAConferir: {
    // Anotação do Edione: o dado do equipamento alterado em campo pelo técnico espera o escritório em Conferir cadastro
    // (um equipamento só: a conferência só dele; vários: a lista inteira)
    area: "operacao", rotulo: "Equipamentos com dados alterados em campo", tom: "acento", icone: "equipamento", escopo: "cadastrosAConferir",
    valor: (d) => d.foraDoNumero?.cadastrosAConferir ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.cadastrosAConferir ?? 0, d.foraDoNumero?.cadastroAConferirEquipamentoId ?? null, (id) => `/equipamentos/conferir?equipamentoId=${id}`, "/equipamentos/conferir"),
  },
  retornosAConfirmar: {
    // Retorno programado: a próxima manutenção combinada entra N dias antes (Configurações › Retorno programado). Abre a
    // tela de confirmar (um só: já com ele aberto)
    area: "operacao", rotulo: ROTULO_PENDENCIA_RETORNO, tom: "acento", icone: "retorno", escopo: "retornos",
    valor: (d) => d.foraDoNumero?.retornosAConfirmar ?? 0,
    href: (d) => urlConfirmarRetorno(d.foraDoNumero?.retornosAConfirmar === 1 ? d.foraDoNumero?.retornoAConfirmarId : null),
  },
  relatorioSemContato: {
    // Leva 05/12 (R2): OS concluída esperando o envio do relatório e o cliente sem contato marcado para receber. O toque
    // abre a aba Comunicação do cliente (um só: ele; vários: a lista de clientes só com eles). Na EDIÇÃO:
    // a ficha em consulta não tem a aba Comunicação, e é lá que se marca o contato (varredura 16/12, IN-05)
    area: "operacao", rotulo: "Cliente sem contato para receber relatório", tom: "atencao", icone: "relatorio", escopo: "relatorioSemContato",
    valor: (d) => d.foraDoNumero?.relatoriosSemContato ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.relatoriosSemContato ?? 0, d.foraDoNumero?.relatorioSemContatoClienteId ?? null, (id) => `/clientes/${id}/editar?aba=comunicacao`, URL_CLIENTES_SEM_CONTATO_RELATORIO),
    detalhe: (d) => d.foraDoNumero?.relatorioSemContatoCliente ?? null,
  },
  avisosChegada: {
    // Pedido da sessão App: o "Cheguei" não avisou o cliente (cliente sem e-mail, e-mail da empresa, falha no envio). O
    // toque abre a OS (o aviso está no Resumo, com o "Ciente"); várias: a lista de OS só com elas
    area: "operacao", rotulo: ROTULO_PENDENCIA_AVISO_CHEGADA, tom: "atencao", icone: "semNotificacao", escopo: "avisosChegada",
    valor: (d) => d.foraDoNumero?.avisosChegada ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.avisosChegada ?? 0, d.foraDoNumero?.avisoChegadaOsId ?? null, (id) => `/ordens/${id}`, URL_AVISOS_CHEGADA),
  },
  semNotificacoes: {
    // Aviso obrigatório (Equipes › App do colaborador) e o celular não recebe: a gestão conversa com o colaborador
    area: "operacao", rotulo: "Colaboradores sem notificações no celular", tom: "atencao", icone: "semNotificacao", escopo: "semNotificacoes",
    valor: (d) => d.foraDoNumero?.semNotificacoes ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.semNotificacoes ?? 0, d.foraDoNumero?.semNotificacaoTecnicoId ?? null, (id) => `/colaboradores/${id}/editar`, "/colaboradores?aviso=sem_notificacoes"),
  },
  documentosVencendo: {
    // Varredura operacional, PR 6: documento ou despesa do veículo (seguro, IPVA, licenciamento) vencido ou vencendo nos
    // dias de aviso da empresa (o mesmo número do sino). Um veículo: a ficha dele, aba Documentos; mais: a frota no aviso
    area: "operacao", rotulo: "Documentos de veículo vencendo", tom: "atencao", icone: "veiculo", escopo: "veiculos",
    valor: (d) => d.documentosVencendo ?? 0, href: (d) => hrefDocumentosVencendo(d.documentosVencendo, d.documentoVencendoVeiculoId),
  },
  revisoesVeiculo: {
    // A revisão vencida ou próxima, pela data ou pela quilometragem (lib/veiculos/revisao-aviso)
    area: "operacao", rotulo: "Revisão de veículo vencida ou próxima", tom: "atencao", icone: "veiculo", escopo: "veiculos",
    valor: (d) => d.revisoesVeiculo ?? 0, href: (d) => hrefRevisoes(d.revisoesVeiculo, d.revisaoVeiculoId),
  },
  pmocsVencendo: {
    area: "operacao", rotulo: "PMOC perto de expirar", tom: "atencao", icone: "pmoc", escopo: "pmoc",
    valor: (d) => d.pmocsVencendo, href: () => "/pmoc?status=VENCENDO&semRenovacao=1",
  },
  pmocOsAtrasadas: {
    // PMOC B-2 (B5): a mesma regra do documento e da lista; um plano: o cronograma dele; mais: a lista só com os atrasados
    area: "operacao", rotulo: "OS do PMOC atrasadas", tom: "atrasado", icone: "pmoc", escopo: "pmoc",
    valor: (d) => d.foraDoNumero?.pmocOsAtrasadas ?? 0,
    href: (d) => (d.foraDoNumero?.pmocAtrasadoId ? `/pmoc/${d.foraDoNumero.pmocAtrasadoId}?aba=cronograma` : "/pmoc?atrasadas=1"),
  },
  pmocDevolvidos: {
    // Mesa do RT: o RT devolveu o mês com o motivo; o escritório corrige e reenvia
    area: "operacao", rotulo: "Meses do PMOC devolvidos pelo RT", tom: "atrasado", icone: "pmoc", escopo: "pmoc",
    valor: (d) => d.foraDoNumero?.pmocDevolvidos ?? 0, href: () => "/pmoc/aprovar?mes=todos&situacao=DEVOLVIDO",
  },
  pmocParaAprovar: {
    area: "operacao", rotulo: "Meses do PMOC para aprovar", tom: "atencao", icone: "pmoc", escopo: "pmoc",
    valor: (d) => d.foraDoNumero?.pmocParaAprovar ?? 0, href: () => "/pmoc/aprovar",
  },
  ocorrenciasNovas: {
    // Uma só (ou todas no mesmo plano): a aba Ocorrências do plano; de vários planos, a lista do PMOC
    area: "operacao", rotulo: "Ocorrência nova Alta ou Crítica no PMOC", tom: "atrasado", icone: "pmoc", escopo: "pmoc",
    valor: (d) => d.ocorrenciasNovas ?? 0,
    href: (d) => (d.ocorrenciaNovaPmocId ? `/pmoc/${d.ocorrenciaNovaPmocId}?aba=ocorrencias` : "/pmoc"),
  },
  ocorrenciasComigo: {
    // A34: uma só abre a gaveta dela; mais de uma, o painel Ocorrências
    area: "operacao", rotulo: "Pendências técnicas a tratar", tom: "atencao", icone: "impedimento", escopo: "ocorrencias",
    valor: (d) => d.ocorrenciasComigo ?? 0,
    href: (d) => umOuLista(d.ocorrenciasComigo ?? 0, d.ocorrenciaComigoId ?? null, (id) => `/ocorrencias?id=${id}`,
      `/ocorrencias?minhas=1${d.ocorrenciaComigoAba ? `&aba=${d.ocorrenciaComigoAba}` : ""}`),
  },
  obrasAtrasadas: {
    // Projetos (O-1, PR B): a obra andando com o fim previsto antes de hoje — a regra do filtro "Só atrasadas" da lista
    area: "operacao", rotulo: "Obras atrasadas", tom: "atrasado", icone: "obra", escopo: "projetos",
    valor: (d) => d.foraDoNumero?.obrasAtrasadas ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.obrasAtrasadas ?? 0, d.foraDoNumero?.obraAtrasadaId ?? null, (id) => `/projetos/${id}`, "/projetos?atrasadas=1"),
  },
  artsVencidas: {
    area: "operacao", rotulo: "ART vencida", tom: "atrasado", icone: "art", escopo: "arts",
    valor: (d) => d.foraDoNumero?.artsVencidas ?? 0, href: (d) => hrefDaArt(d.foraDoNumero?.artsVencidas ?? 0, d.foraDoNumero?.artVencida),
    detalhe: (d) => detalheDaArt(d.foraDoNumero?.artsVencidas ?? 0, d.foraDoNumero?.artVencida),
  },
  artsVencendo: {
    area: "operacao", rotulo: "ART vencendo", tom: "atencao", icone: "art", escopo: "arts",
    valor: (d) => d.foraDoNumero?.artsVencendo ?? 0, href: (d) => hrefDaArt(d.foraDoNumero?.artsVencendo ?? 0, d.foraDoNumero?.artVencendo),
    detalhe: (d) => detalheDaArt(d.foraDoNumero?.artsVencendo ?? 0, d.foraDoNumero?.artVencendo),
  },
  artsSemUso: {
    area: "operacao", rotulo: "ART sem plano vigente", tom: "atencao", icone: "art", escopo: "arts",
    valor: (d) => d.foraDoNumero?.artsSemUso ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.artsSemUso ?? 0, d.foraDoNumero?.artSemUso?.artId ?? null, (id) => `/arts?art=${encodeURIComponent(id)}`, "/arts?semUso=1"),
    detalhe: (d) => detalheDaArt(d.foraDoNumero?.artsSemUso ?? 0, d.foraDoNumero?.artSemUso),
  },
  laudosVencidos: {
    area: "operacao", rotulo: "Laudo da qualidade do ar vencido", tom: "atrasado", icone: "pmoc", escopo: "pmoc",
    valor: (d) => d.laudosVencidos ?? 0, href: (d) => hrefDoLaudo(d.laudoVencido), detalhe: (d) => localDoLaudo(d.laudosVencidos ?? 0, d.laudoVencido),
  },
  laudosAusentes: {
    area: "operacao", rotulo: "Sem laudo da qualidade do ar", tom: "atencao", icone: "pmoc", escopo: "pmoc",
    valor: (d) => d.foraDoNumero?.locaisSemLaudo ?? 0, href: (d) => hrefDoLaudo(d.foraDoNumero?.localSemLaudo),
    detalhe: (d) => localDoLaudo(d.foraDoNumero?.locaisSemLaudo ?? 0, d.foraDoNumero?.localSemLaudo),
  },
  laudosVencendo: {
    area: "operacao", rotulo: "Laudo da qualidade do ar vencendo", tom: "atencao", icone: "pmoc", escopo: "pmoc",
    valor: (d) => d.laudosVencendo ?? 0, href: (d) => hrefDoLaudo(d.laudoVencendo), detalhe: (d) => localDoLaudo(d.laudosVencendo ?? 0, d.laudoVencendo),
  },
  descontosAAprovar: {
    // Até a decisão, o orçamento não vai ao cliente: o vendedor está parado esperando
    area: "comercial", rotulo: "Descontos a aprovar", tom: "atencao", icone: "orcamento", escopo: "descontosAAprovar",
    valor: (d) => d.descontosAAprovar ?? 0,
    href: (d) => umOuLista(d.descontosAAprovar ?? 0, d.descontoAAprovarId ?? null, (id) => `/orcamentos/${id}`, "/orcamentos?desconto=AGUARDANDO&periodo=todos"),
  },
  orcamentosVencendo: {
    area: "comercial", rotulo: "Orçamentos vencendo", tom: "atencao", icone: "orcamento", escopo: "orcamentosVencendo",
    valor: (d) => d.orcamentosVencendo,
    href: (d) => umOuLista(d.orcamentosVencendo, d.orcamentoVencendoId, (id) => `/orcamentos/${id}`, `/orcamentos?validade=${FILTRO_VENCENDO}&periodo=todos`),
  },
  orcamentosAFazerVencidos: {
    area: "comercial", rotulo: "Orçamento a fazer com prazo vencido", tom: "atrasado", icone: "orcamento", escopo: "orcamentosAFazer",
    valor: (d) => d.orcamentosAFazerVencidos ?? 0,
    href: (d) => umOuLista(d.orcamentosAFazerVencidos ?? 0, d.orcamentoAFazerVencidoOsId ?? null, (id) => `/ordens/${id}`, urlDoAvisoOs("orcamento-vencido")),
  },
  orcamentosAFazer: {
    area: "comercial", rotulo: "Orçamento a fazer", tom: "atencao", icone: "orcamento", escopo: "orcamentosAFazer",
    valor: (d) => d.orcamentosAFazer ?? 0,
    href: (d) => umOuLista(d.orcamentosAFazer ?? 0, d.orcamentoAFazerOsId ?? null, (id) => `/ordens/${id}`, urlDoAvisoOs("orcamento-no-prazo")),
  },
  contratosVencidos: {
    // Passou do fim e continua ativo: não cobra mais. A pessoa renova ou encerra (o mesmo número do filtro Vencido)
    area: "comercial", rotulo: "Contratos vencidos", tom: "atrasado", icone: "contrato", escopo: "reajustes",
    valor: (d) => d.foraDoNumero?.contratosVencidos ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.contratosVencidos ?? 0, d.foraDoNumero?.contratoVencidoId ?? null, (id) => `/contratos/${id}`, "/contratos?status=VENCIDO"),
  },
  contratosVencendo: {
    // Proposta 5.4: o fim da vigência chegando (os dias de aviso da empresa). Quem decide o contrato (Contratos › Editar)
    // renova pelo botão Renovar da ficha. Um só: a ficha; mais: a lista no filtro Vencendo (o mesmo número)
    area: "comercial", rotulo: "Contratos vencendo", tom: "atencao", icone: "contrato", escopo: "reajustes",
    valor: (d) => d.foraDoNumero?.contratosVencendo ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.contratosVencendo ?? 0, d.foraDoNumero?.contratoVencendoId ?? null, (id) => `/contratos/${id}`, "/contratos?status=VENCENDO"),
  },
  locaisForaDoContrato: {
    // O plano está ativo e o contrato não cobre o local (veio assim da planilha, ou o local saiu). A tela Pendências mostra a
    // lista e o Incluir os locais; do sino, um contrato só abre a ficha dele, vários abrem a lista
    area: "comercial", rotulo: "Locais com plano fora do contrato", tom: "atencao", icone: "contrato", escopo: "reajustes",
    valor: (d) => d.foraDoNumero?.locaisForaDoContrato ?? 0,
    href: (d) => (d.foraDoNumero?.localForaContratoId ? `/contratos/${d.foraDoNumero.localForaContratoId}` : "/pendencias#locais-fora"),
  },
  documentosEmpresaVencidos: {
    area: "comercial", rotulo: "Documento da empresa vencido", tom: "atrasado", icone: "documento", escopo: "documentosEmpresa",
    valor: (d) => d.foraDoNumero?.documentosVencidos ?? 0, href: () => URL_DOCUMENTOS_EMPRESA,
    detalhe: (d) => detalheDoDocumento(d.foraDoNumero?.documentosVencidos ?? 0, d.foraDoNumero?.documentoVencido),
  },
  documentosEmpresaVencendo: {
    area: "comercial", rotulo: "Documento da empresa vencendo", tom: "atencao", icone: "documento", escopo: "documentosEmpresa",
    valor: (d) => d.foraDoNumero?.documentosVencendo ?? 0, href: () => URL_DOCUMENTOS_EMPRESA,
    detalhe: (d) => detalheDoDocumento(d.foraDoNumero?.documentosVencendo ?? 0, d.foraDoNumero?.documentoVencendo),
  },
  licitacaoDatasAtrasadas: {
    area: "comercial", rotulo: "Prazo de licitação vencido", tom: "atrasado", icone: "licitacao", escopo: "licitacoes",
    valor: (d) => d.licitacaoDatasAtrasadas ?? 0, href: (d) => hrefDaDataLicitacao(d.licitacaoDatasAtrasadas ?? 0, d.licitacaoDataAtrasada),
    detalhe: (d) => detalheDaDataLicitacao(d.licitacaoDatasAtrasadas ?? 0, d.licitacaoDataAtrasada),
  },
  licitacaoDatasProximas: {
    area: "comercial", rotulo: "Prazo de licitação chegando", tom: "atencao", icone: "licitacao", escopo: "licitacoes",
    valor: (d) => d.licitacaoDatasProximas ?? 0, href: (d) => hrefDaDataLicitacao(d.licitacaoDatasProximas ?? 0, d.licitacaoDataProxima),
    detalhe: (d) => detalheDaDataLicitacao(d.licitacaoDatasProximas ?? 0, d.licitacaoDataProxima),
  },
  licitacoesDocumentoAntes: {
    area: "comercial", rotulo: "Documento vence antes da sessão", tom: "atencao", icone: "documento", escopo: "licitacoesDocumentos",
    valor: (d) => d.foraDoNumero?.licitacoesDocumentoAntes ?? 0,
    href: (d) => hrefDaDataLicitacao(d.foraDoNumero?.licitacoesDocumentoAntes ?? 0, d.foraDoNumero?.licitacaoDocumentoAntes),
    detalhe: (d) => detalheDaDataLicitacao(d.foraDoNumero?.licitacoesDocumentoAntes ?? 0, d.foraDoNumero?.licitacaoDocumentoAntes),
  },
  pedidosCliente: {
    area: "financeiro", rotulo: "Aguardando pedido do cliente", tom: "atencao", icone: "pedidoCliente", escopo: "pedidosCliente",
    valor: (d) => d.foraDoNumero?.pedidosAguardando ?? 0,
    // a lista de OS só com as que esperam, as mais antigas primeiro
    href: () => `/ordens?pedido=${FILTRO_AGUARDANDO_PEDIDO}&periodo=todos&sort=criadoEm&dir=asc`,
    detalhe: (d) => (d.foraDoNumero?.pedidosAguardandoTotal ? reais(d.foraDoNumero.pedidosAguardandoTotal) : null),
  },
  pedidosConferir: {
    area: "financeiro", rotulo: "Pedidos do cliente para conferir", tom: "acento", icone: "pedidoCliente", escopo: "pedidosCliente",
    valor: (d) => d.pedidosConferir ?? 0,
    // um pedido: a OS dele (a etiqueta abre a conferência) — ou o orçamento, se ele só cobre orçamentos; mais: a lista de OS em conferência
    href: (d) => (d.pedidoConferirOsId ? `/ordens/${d.pedidoConferirOsId}`
      : d.pedidoConferirOrcamentoId ? `/orcamentos/${d.pedidoConferirOrcamentoId}`
      : `/ordens?pedido=${FILTRO_CONFERIR_PEDIDO}&periodo=todos`),
  },
  osAFaturar: {
    // Ficha da OS, parte 5b: a fila de quem fatura, com o valor (uma OS só: a seção Valores dela; várias: a lista filtrada)
    area: "financeiro", rotulo: ROTULO_OS_A_FATURAR, tom: "acento", icone: "receber", escopo: "osAFaturar",
    valor: (d) => d.osAFaturar ?? 0,
    detalhe: (d) => (d.osAFaturarTotal ? reais(d.osAFaturarTotal) : null),
    href: (d) => umOuLista(d.osAFaturar ?? 0, d.osAFaturarOsId ?? null, urlDaOsAFaturar, URL_OS_A_FATURAR),
  },
  faturasAuto: {
    // Faturar o mês (PR4): as faturas que a rotina gerou sozinha (por alguns dias); deu erro, o aviso leva ao Faturar o mês
    area: "financeiro", rotulo: "Faturas geradas sozinhas", tom: "acento", icone: "receber", escopo: "osAFaturar",
    valor: (d) => (d.faturasAuto ? Math.max(d.faturasAuto.faturas, 1) : 0),
    detalhe: (d) => (d.faturasAuto?.erro ? "Não gerou: abra e gere à mão" : d.faturasAuto?.total ? reais(d.faturasAuto.total) : null),
    href: (d) => (d.faturasAuto?.erro ? "/financeiro/faturar" : "/financeiro/contas-receber?fatura=1"),
  },
  materiaisConferir: {
    // PJ4.2 (item 17): o material que o técnico lançou só entra na cobrança depois de conferido (uma OS: ela; mais: a lista filtrada)
    area: "financeiro", rotulo: "Material de campo a conferir", tom: "acento", icone: "estoque", escopo: "materiaisConferir",
    valor: (d) => d.materiaisConferir ?? 0,
    href: (d) => umOuLista(d.materiaisConferir ?? 0, d.materialConferirOsId ?? null, (id) => `/ordens/${id}?aba=produtos`, `/ordens?material=${FILTRO_MATERIAL_CONFERIR}&periodo=todos`),
  },
  despesasCampo: {
    area: "financeiro", rotulo: "Despesas de campo a aprovar", tom: "atencao", icone: "despesa", escopo: "despesasCampo",
    valor: (d) => d.despesasCampo, href: () => "/financeiro/despesas-campo",
  },
  medicoesAEmitir: {
    // Projetos (O-4, PR C): a periodicidade da obra já pede a próxima medição (uma obra: a aba Medições dela; mais: a lista filtrada)
    area: "financeiro", rotulo: "Medição de obra a emitir", tom: "atencao", icone: "obra", escopo: "medicoesObra",
    valor: (d) => d.foraDoNumero?.medicoesAEmitir ?? 0,
    href: (d) => umOuLista(d.foraDoNumero?.medicoesAEmitir ?? 0, d.foraDoNumero?.medicaoAEmitirObraId ?? null, (id) => `/projetos/${id}?aba=medicoes`, "/projetos?medicao=emitir"),
  },
  medicoesAguardando: {
    // Projetos (O-4, PR C): enviada ao cliente há mais que os dias da obra, sem aprovação (uma: ela; mais: a lista filtrada)
    area: "financeiro", rotulo: "Medição de obra aguardando aprovação", tom: "atrasado", icone: "obra", escopo: "medicoesObra",
    valor: (d) => d.foraDoNumero?.medicoesAguardando ?? 0,
    href: (d) => (d.foraDoNumero?.medicaoAguardandoObraId
      ? `/projetos/${d.foraDoNumero.medicaoAguardandoObraId}?aba=medicoes${d.foraDoNumero.medicaoAguardandoId ? `&medicao=${d.foraDoNumero.medicaoAguardandoId}` : ""}`
      : "/projetos?medicao=aguardando"),
  },
  osObraSemMaterial: {
    // Projetos (O-3, PR C): a OS de obra concluída sem material lançado, quando a etapa previa material (uma obra: os materiais dela)
    area: "operacao", rotulo: "OS de obra concluída sem material lançado", tom: "atencao", icone: "obra", escopo: "custoObra",
    valor: (d) => d.foraDoNumero?.osObraSemMaterial ?? 0,
    href: (d) => (d.foraDoNumero?.osObraSemMaterialObraId ? `/projetos/${d.foraDoNumero.osObraSemMaterialObraId}?aba=materiais` : "/projetos"),
  },
  notasSemObra: {
    // Projetos (O-3, PR C): a nota de compra dos últimos 30 dias sem obra, com o que não passa pelo estoque (uma: ela)
    area: "estoque", rotulo: "Nota de compra sem obra", tom: "atencao", icone: "estoque", escopo: "notasSemObra",
    valor: (d) => d.foraDoNumero?.notasSemObra ?? 0,
    href: (d) => (d.foraDoNumero?.notaSemObraId ? `/estoque/notas/${d.foraDoNumero.notaSemObraId}` : "/estoque/notas?semObra=1"),
  },
  obrasCustoAcima: {
    // Projetos (O-3, PR C): a obra com o custo real acima do orçado num capítulo (uma: a aba de custo dela)
    area: "financeiro", rotulo: "Obra com custo acima do orçado", tom: "atrasado", icone: "obra", escopo: "custoObra",
    valor: (d) => d.foraDoNumero?.obrasCustoAcima ?? 0,
    href: (d) => (d.foraDoNumero?.obraCustoAcimaId ? `/projetos/${d.foraDoNumero.obraCustoAcimaId}?aba=custo` : "/projetos"),
  },
  despesasDuplicadas: {
    // Cobrança C5: contas do mesmo fornecedor, com o mesmo valor e o mesmo vencimento (uma em aberto): o toque abre a
    // conferência, onde fica o "Não são duplicadas"
    area: "financeiro", rotulo: ROTULO_PENDENCIA_DUPLICADAS, tom: "atencao", icone: "duplicada", escopo: "despesasDuplicadas",
    valor: (d) => d.despesasDuplicadas ?? 0, href: () => URL_DESPESAS_DUPLICADAS,
  },
  rotinasComFalha: {
    // Rotinas: falhou e não voltou a dar certo (lib/rotinas/servidor › avisosDeRotinas); o detalhe diz o que fazer
    area: "operacao", rotulo: "Rotinas automáticas com falha", tom: "atrasado", icone: "rotina", escopo: "rotinas",
    valor: (d) => d.rotinasComFalha ?? 0,
    detalhe: (d) => d.rotinaComFalha?.texto ?? null,
    href: (d) => d.rotinaComFalha?.href ?? "/pendencias",
  },
  exportacoesCompletas: {
    // LGPD: outro administrador gerou a exportação completa (salário e documentos); o detalhe diz quem e quando
    area: "operacao", rotulo: "Backup da conta gerado", tom: "atencao", icone: "exportacao", escopo: "exportacaoCompleta",
    valor: (d) => d.exportacoesCompletas ?? 0,
    detalhe: (d) => d.exportacaoCompletaTexto ?? null,
    href: () => "/configuracoes?secao=exportar-dados",
  },
  receitasSemNfse: {
    // Cobrança C5: fatura de serviço com o pedido do cliente recebido e ainda sem nota (o card "Em aberto" da central)
    area: "financeiro", rotulo: ROTULO_PENDENCIA_SEM_NFSE, tom: "atencao", icone: "semNfse", escopo: "receitasSemNfse",
    valor: (d) => d.receitasSemNfse ?? 0, href: (d) => hrefReceitasSemNfse(d.receitasSemNfse ?? 0, d.receitaSemNfseMedicaoId),
    detalhe: (d) => (d.receitasSemNfseTotal ? reais(d.receitasSemNfseTotal) : null),
  },
  contasPagarVencidas: {
    // Lacunas do Conta Azul ("Painel da IA": pagamentos em atraso). Quem vê as contas do dia vê as vencidas
    area: "financeiro", rotulo: "Contas a pagar vencidas", tom: "atrasado", icone: "pagar", escopo: "contasPagarHoje",
    valor: (d) => d.foraDoNumero?.contasPagarVencidas ?? 0, href: () => `/financeiro/contas-pagar?${CONTAS_VENCIDAS}`,
  },
  contasReceberVencidas: {
    // Lacunas do Conta Azul ("Painel da IA": recebimentos em atraso); a cobrança de cada cliente fica em Inadimplentes
    area: "financeiro", rotulo: "Contas a receber vencidas", tom: "atrasado", icone: "receber", escopo: "contasReceberHoje",
    valor: (d) => d.foraDoNumero?.contasReceberVencidas ?? 0, href: () => `/financeiro/contas-receber?${CONTAS_VENCIDAS}`,
  },
  contasPagarHoje: {
    area: "financeiro", rotulo: "Contas a pagar vencendo hoje", tom: "acento", icone: "pagar", escopo: "contasPagarHoje",
    valor: (d) => d.foraDoNumero?.contasPagarHoje ?? 0, href: () => `/financeiro/contas-pagar?${CONTAS_HOJE}`,
  },
  certificadoBancoVencido: {
    // Boletos A5: o certificado da integração bancária venceu (os boletos não saem); o toque abre a integração
    area: "financeiro", rotulo: "Certificado do banco vencido", tom: "atrasado", icone: "receber", escopo: "certificadoBanco",
    valor: (d) => ((d.foraDoNumero?.certificadoBancoDias ?? 0) < 0 ? 1 : 0), href: () => URL_INTEGRACAO_BANCO,
    detalhe: (d) => textoDiasCertificado(d.foraDoNumero?.certificadoBancoDias),
  },
  certificadoBancoVencendo: {
    area: "financeiro", rotulo: "Certificado do banco vencendo", tom: "atencao", icone: "receber", escopo: "certificadoBanco",
    valor: (d) => { const n = d.foraDoNumero?.certificadoBancoDias; return n != null && n >= 0 && n <= DIAS_AVISO_CERTIFICADO ? 1 : 0; },
    href: () => URL_INTEGRACAO_BANCO, detalhe: (d) => textoDiasCertificado(d.foraDoNumero?.certificadoBancoDias),
  },
  certificadoDigitalVencido: {
    // O certificado digital A1 (o da nota fiscal) venceu: a NFS-e não sai e a busca das notas recebidas para; o toque abre Dados fiscais
    area: "financeiro", rotulo: "Certificado digital vencido", tom: "atrasado", icone: "documento", escopo: "certificadoDigital",
    valor: (d) => ((d.foraDoNumero?.certificadoDigitalDias ?? 0) < 0 ? 1 : 0), href: () => URL_DADOS_FISCAIS,
    detalhe: (d) => textoDiasCertificado(d.foraDoNumero?.certificadoDigitalDias),
  },
  certificadoDigitalVencendo: {
    area: "financeiro", rotulo: "Certificado digital vencendo", tom: "atencao", icone: "documento", escopo: "certificadoDigital",
    valor: (d) => { const n = d.foraDoNumero?.certificadoDigitalDias; return n != null && n >= 0 && n <= DIAS_AVISO_CERTIFICADO ? 1 : 0; },
    href: () => URL_DADOS_FISCAIS, detalhe: (d) => textoDiasCertificado(d.foraDoNumero?.certificadoDigitalDias),
  },
  folhaAGerar: {
    // Folha do mês: entra nos dias de aviso da empresa (Configurar a folha do mês) e sai quando as contas são geradas
    area: "financeiro", rotulo: ROTULO_PENDENCIA_FOLHA, tom: "atencao", icone: "folha", escopo: "folha",
    valor: (d) => (d.foraDoNumero?.folhaAGerar ? 1 : 0), href: (d) => hrefFolhaDoMes(d.foraDoNumero?.folhaAGerar?.competencia),
    detalhe: (d) => { const f = d.foraDoNumero?.folhaAGerar; return f ? `salário vence ${textoDiasCertificado(f.dias)}` : null; },
  },
  contasReceberHoje: {
    area: "financeiro", rotulo: "Contas a receber vencendo hoje", tom: "acento", icone: "receber", escopo: "contasReceberHoje",
    valor: (d) => d.foraDoNumero?.contasReceberHoje ?? 0, href: () => `/financeiro/contas-receber?${CONTAS_HOJE}`,
  },
  estoqueNegativoCampo: {
    area: "estoque", rotulo: "Saldo negativo por uso em campo", tom: "atrasado", icone: "estoque", escopo: "estoqueNegativoCampo",
    valor: (d) => d.estoqueNegativoCampo, href: () => "/estoque?situacao=negativo",
  },
} satisfies Record<string, DefPendencia>;

export type IdPendencia = keyof typeof PENDENCIAS;

/** O grupo do escopo do sino que libera o item (a tela usa como segunda trava, pela mesma regra do servidor) */
export const escopoDoItem = (id: IdPendencia): keyof EscopoDoSino => (PENDENCIAS[id] as DefPendencia).escopo;

/** Um item com o número e o destino de agora (o sino usa para os itens que ele também mostra) */
export function itemPendencia(id: IdPendencia, d: DadosPendencias): ItemPendencia {
  const def: DefPendencia = PENDENCIAS[id];
  // Campo que não veio (resposta de uma versão anterior, no meio de um deploy) conta como zero
  return { id, rotulo: def.rotulo, valor: Number(def.valor(d)) || 0, href: def.href(d), tom: def.tom, icone: def.icone, detalhe: def.detalhe?.(d) ?? null };
}

/** O aviso do número do sino que o item é (a marca de lido, lib/alertas/lidos); as contas do dia não estão no número */
export const avisoDoItem = (id: IdPendencia): AvisoDoNumero | null => (id === "osAtrasadas" ? "atendimentosAtraso" : ehAvisoDoNumero(id) ? id : null);

export interface AreaComPendencias { area: AreaPendencia; rotulo: string; itens: ItemPendencia[] }

/**
 * O painel: as áreas com o que esta pessoa pode ver (escopo do sino) e tem pendente (número > 0), na ordem
 * do catálogo. Área sem nada pendente não aparece; nada pendente = lista vazia.
 */
export function painelDePendencias(d: DadosPendencias, escopo: EscopoDoSino): AreaComPendencias[] {
  const porArea = new Map<AreaPendencia, ItemPendencia[]>();
  for (const id of Object.keys(PENDENCIAS) as IdPendencia[]) {
    const def: DefPendencia = PENDENCIAS[id];
    if (!escopo[def.escopo]) continue;
    const item = itemPendencia(id, d);
    if (item.valor <= 0) continue;
    porArea.set(def.area, [...(porArea.get(def.area) ?? []), item]);
  }
  return (Object.keys(ROTULO_AREA) as AreaPendencia[])
    .filter((a) => porArea.has(a))
    .map((a) => ({ area: a, rotulo: ROTULO_AREA[a], itens: porArea.get(a)! }));
}

/** Quantas pendências ao todo (o resumo do topo do painel) */
export const totalDoPainel = (areas: AreaComPendencias[]) => areas.reduce((s, a) => s + a.itens.reduce((t, i) => t + i.valor, 0), 0);
