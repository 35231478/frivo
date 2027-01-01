/**
 * Relatório da OS (layout por equipamento) — dados. Carrega a OS com tudo o que o relatório usa
 * e MONTA (função pura, testável) a estrutura do documento:
 *   cabeçalho · resultado · cliente/local · equipe/veículo · um bloco por equipamento (local,
 *   equipamento + TAG, checklist e fotos DAQUELE equipamento) · formulário geral · não atendidos ·
 *   horários · observações · assinaturas.
 * O que mostrar é decidido na tela, pela configuração (uma versão só, a mesma para a empresa e o cliente).
 *
 * Fonte de cada parte:
 *  - checklist do TIPO por equipamento: checklist_respostas (OK / Atenção / Não se aplica + observação;
 *    medição = número + unidade, sem avaliação; áudio só sinalizado, na versão interna);
 *  - fotos por equipamento: fotos_atendimento (as DELE: antes → itens/gerais → depois) + as do formulário do tipo;
 *  - serviços ADICIONAIS (pedidos na visita): servicos_adicionais da OS, destacados (a cobrança é do adm);
 *  - formulário do tipo por equipamento: respostas_formulario_equipamento (atividade × equipamento × campo);
 *  - formulário geral: atividade_respostas (respostas da atividade, sem equipamento);
 *  - equipamentos: SÓ os ATENDIDOS na OS (atividade_equipamentos.feito), e de cada um só o que foi
 *    registrado nas atividades em que ele foi atendido. OS antiga concluída sem nenhum vínculo: o
 *    equipamento principal da OS conta como atendido (era assim que se registrava).
 */
import { responsavelDoLocal, SELECT_RESPONSAVEL_LOCAL, type ContatoDoLocal } from "@/lib/localizacoes/responsavel";
import { variosLocais } from "@/lib/listagem/em-lotes";
import { SELECT_PMOC_DA_OS, pmocDaOs, rtDoRelatorio, type PmocDaOs, type RtRelatorio } from "@/lib/pmoc-rt-relatorio";
import { prisma } from "@/lib/prisma";
import { comLocalDaEpoca } from "@/lib/equipamento/local-na-data-server";
import { comConteudo, conteudoComoDataUrl, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { resolverFotosAtendimento, SELECT_LEITURA_FOTO_ATENDIMENTO, type LinhaFotoAtendimento } from "@/lib/arquivos/foto-atendimento";
import { notaDoAceite } from "@/lib/os/aceite";
import { LABELS_STATUS_OS , comparaNatural } from "@/lib/utils";
import { resumoDoTecnico, resumoParaRelatorio } from "@/lib/os/resumo-final";
import { comoNoResumo } from "@/lib/os/resumo-desatualizado-server";
import { ambienteEquipamento, descricaoEquipamento, fabricanteModelo, marcaPadronizada } from "@/lib/equipamento-descricao";
import { textoTecnicosAtividade } from "@/lib/atividade-equipe";
import { situacaoValida, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
import { ordemDosEquipamentos } from "@/lib/relatorio-os/resumo-equipamentos";
import { semFormulariosPrivados } from "@/lib/relatorio-os/privados";
import { ROTULO_ESTADO_ATIVIDADE } from "@/lib/os/estado-atividade";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { chavesPrivadas } from "@/lib/relatorio-os/privados-server";
import { assinaturasDosFormularios, checklistDosFormularios, formulariosDasRespostas, fotosDosFormularios } from "@/lib/relatorio-os/formulario-lido";
import { enderecoStr, type ClienteInfo, type ContratoInfo, type EmpresaInfo } from "@/components/relatorio/cabecalho-relatorio";
import type { StatusItem } from "@/lib/execucao/pendencias";
import { refFoto } from "@/lib/relatorio-os/foto-link";
import { fotoNoRelatorio, limitarFotosPorEquipamento, semAntesDepois } from "@/lib/relatorio-os/fotos";
import { montarConteudoAtividade, type ConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { higienizacaoSalva, modeloEmUso, type DadosHigienizacao, type MaterialComRegistro } from "@/lib/relatorio-os/modelos";
import type { ConfigRelatorioOs } from "@/lib/relatorio-os/config";
import { comTiposAplicados, configDaOs } from "@/lib/relatorio-os/modelo-server";
import { revisaoRtDaOs } from "@/lib/relatorio-os/revisao-rt-server";
import type { AssinaturaRt } from "@/lib/relatorio-os/revisao-rt";
import { blocoConformeModelo, type ItensDoModelo } from "@/lib/relatorio-os/modelo-empresa";
import { quemAtendeuNaOs, type PresentesDaAtividade } from "@/lib/relatorio-os/executado-por-server";
import { iconeDoTipo, type IconeEquipamento } from "@/lib/equipamento/icones";
import { totaisDaOs, type LinhaTotal, type TotaisRelatorio } from "@/lib/relatorio-os/totais";
import { avisoPrevistoVinculado, equipamentosVinculados } from "@/lib/os/previsto-executado";

/* ───────── Tipos do documento ───────── */
export interface ItemChecklist { label: string; tipo: string; valor: string }
export interface GrupoChecklist { formulario: string; atividade: string; itens: ItemChecklist[] }
/**
 * Uma foto do relatório. `momento`: antes/depois do serviço (fotos do equipamento; as faixas do documento saem
 * daqui, lib/relatorio-os/fotos). `ref`: de onde veio, para servir a miniatura e a foto cheia por rota sem mandar o
 * arquivo inteiro na página ("fa:<id>" = fotos_atendimento); sem ref, só a `url`.
 */
export interface FotoRelatorio {
  url: string; legenda: string; momento?: "ANTES" | "DEPOIS" | null; ref?: string;
  /** A foto do tamanho de impressão pela rota do link (o visualizador abre esta); sem ela, abre a `url` */
  urlCheia?: string;
  /**
   * R4: o item do checklist em que a foto foi tirada. As fotos do mesmo item saem juntas numa faixa com o nome do item
   * (uma vez só), sem repetir o nome embaixo de cada foto (lib/relatorio-os/fotos)
   */
  item?: string | null;
}
export interface ItemChecklistTipo {
  texto: string; status: StatusItem | null; observacao: string | null;
  /** Medição capturada pelo técnico (número + unidade), com a faixa esperada do momento e se ficou fora dela */
  medicao: { valor: number; unidade: string | null; faixa?: { min: number | null; max: number | null } | null; fora?: boolean } | null;
  /** Tem observação em áudio (ouve-se na OS; no papel, só a marca na versão interna) */
  audio: boolean;
}
export interface ChecklistTipoRelatorio { atividade: string; itens: ItemChecklistTipo[] }
export interface BlocoEquipamento {
  id: string;
  /** Onde está: ambiente (principal) + setor (complemento) + unidade */
  local: { principal: string | null; complemento: string | null; unidade: string | null };
  titulo: string;
  descricao: string;
  fabricante: string;
  tag: string | null;
  numeroSerie: string | null;
  /** R4: o código da etiqueta QR do equipamento (a ativa); null/ausente = sem etiqueta */
  qr?: string | null;
  /** R4: o ícone do tipo de equipamento (lib/equipamento/icones › iconeDoTipo), na miniatura quando não há foto do cadastro */
  icone?: IconeEquipamento;
  /** R4: a foto do cadastro (a capa, equipamentos.fotos[0]) na miniatura do cabeçalho; ref "eq:<id>"; ausente = sem foto */
  fotoCadastro?: FotoRelatorio | null;
  /** R4: a situação ao fim do atendimento (a da última atividade que informou); null/ausente = não informada */
  situacao?: SituacaoEquipamento | null;
  /** R4: o que o equipamento precisa (da mesma atividade da situação, ou a última que escreveu) */
  necessidade?: string | null;
  /** Checklist do tipo do equipamento, por atividade em que ele foi atendido */
  checklistTipo: ChecklistTipoRelatorio[];
  /** Contagem das respostas do checklist do tipo */
  resumoChecklist: { ok: number; atencao: number; naoSeAplica: number; medicoes: number; foraDaFaixa?: number };
  /** Formulário do tipo (tipo de OS × tipo de equipamento) */
  checklist: GrupoChecklist[];
  fotos: FotoRelatorio[];
  /** Observação do técnico sobre ESTE equipamento */
  observacoes: string[];
}
/** Serviço a mais pedido na visita: mesma OS, mesmo relatório, destacado (a cobrança o escritório decide) */
export interface AdicionalRelatorio {
  id: string; descricao: string; atividade: string; equipamento: string | null; fotos: FotoRelatorio[];
  statusCobranca: "A_AVALIAR" | "COBRAR" | "NAO_COBRAR"; criadoPor: string | null;
}
export interface AssinaturaColetada { rotulo: string; url: string; nome: string | null; data: Date | null }
/** O aceite do cliente na conclusão da OS: quem confirmou, quando e como. O endereço IP não entra no relatório (24/12) */
export interface AceiteRelatorio {
  nome: string | null; confirmadoEm: Date | null; metodo: string | null;
  /** Assinatura desenhada (só no aceite no local) */
  assinatura: string | null; colhidoPor: string | null;
  /** A ressalva que o cliente registrou ao confirmar (null = confirmou sem ressalva) */
  ressalva: string | null;
  /** A avaliação do cliente: nota de 1 a 5 e o comentário dela (null = confirmou sem avaliar) */
  avaliacao: number | null; avaliacaoComentario: string | null;
}
export interface AtendimentoRelatorio {
  titulo: string; tipo: string | null; status: string; situacao: string; observacao: string | null;
  data: Date | null; inicio: Date | null; fim: Date | null; duracaoMin: number | null; real: boolean;
  colaborador: string | null; veiculo: string | null; conclusao: string | null;
}

/**
 * Relatório único (a2): cada atividade (visita) é uma seção do relatório da OS, com o que aconteceu nela: a
 * informação de atendimento, os equipamentos atendidos nela, os adicionais, o formulário da atividade e as
 * assinaturas colhidas nela.
 */
export interface MaterialDaVisita { id: string; descricao: string; quantidade: number; unidade: string; equipamento: string | null }
export interface SecaoAtividadeRelatorio {
  numero: number;
  atividadeId: string;
  atendimento: AtendimentoRelatorio;
  equipamentos: BlocoEquipamento[];
  adicionais: AdicionalRelatorio[];
  geral: { checklist: GrupoChecklist[]; fotos: FotoRelatorio[] };
  assinaturas: AssinaturaColetada[];
  /**
   * As seções que nasceram no relatório da atividade (Configurações › Impressão da OS), montadas pela mesma regra do
   * PDF (lib/relatorio-os/conteudo-atividade): quem acompanhou, o produto aplicado e o método, a conclusão e o próximo
   * passo. O documento esconde a que estiver desligada.
   */
  acompanhante: ConteudoAtividade["acompanhante"];
  higienizacao: ConteudoAtividade["higienizacao"];
  conclusao: ConteudoAtividade["conclusao"];
  /** Os materiais lançados na visita, sem valores (modelos da empresa: lib/relatorio-os/modelo-empresa). Vazio: a seção não aparece */
  materiais: MaterialDaVisita[];
  /** "Foto de quem atendeu": os presentes na visita, com a foto de perfil de quem tem (sem foto, as iniciais) */
  quem: { pessoas: { tecnicoId: string; nome: string; foto: FotoRelatorio | null }[]; fotoEquipe: FotoRelatorio | null } | null;
}

/** O que a empresa configurou e quem esteve em cada visita (a carga do servidor; ausente: o padrão, sem fotos de perfil) */
export interface OpcoesMontagem {
  especialidades?: boolean;
  config?: ConfigRelatorioOs;
  higienizacaoPadrao?: DadosHigienizacao | null;
  presentes?: Map<string, PresentesDaAtividade>;
  /** O modelo da empresa que vale para a OS (null = o padrão) e se os materiais aparecem */
  modelo?: ItensDoModelo | null;
  materiais?: boolean;
}

export interface RelatorioOsDados {
  empresa: EmpresaInfo;
  numeroOs: string;
  numeroRelatorio: string | null;
  tipos: string[];
  status: string;
  situacao: string;
  datas: { abertura: Date; inicio: Date | null; conclusao: Date | null; previsao: Date | null };
  solicitacao: string;
  cliente: ClienteInfo;
  contrato: ContratoInfo | null;
  /** O plano PMOC de que a OS veio (o nome; o RT e a ART dele vão em assinaturas.responsavel) */
  pmoc: { nome: string } | null;
  /** `responsavel`: o contato responsável pelo local, com o cargo (null = não informado) */
  local: { nome: string; endereco: string; responsavel?: string | null } | null;
  equipe: { atividade: string; tecnicos: string | null; veiculo: string | null }[];
  /** `relato`: o texto do técnico que vai no fim do `texto` (o relatório em outro idioma remonta os números e o põe depois) */
  resultado: { texto: string; relato?: string; atendidos: number; totalEquipamentos: number; atividades: number; concluidas: number };
  /** OS igual ao Field (parte 7): o Resumo da OS (o da IA ou o escrito à mão), no alto, junto do Resumo */
  resumoOs?: string | null;
  /** A25: "Previstos 16, vinculados 15" (null = sem previsto na OS, ou o previsto bate com os vinculados) */
  previstoVinculado: { previsto: number; vinculados: number; aviso: string } | null;
  equipamentos: BlocoEquipamento[];
  naoAtendidos: { id: string; titulo: string; local: string | null }[];
  adicionais: AdicionalRelatorio[];
  geral: { checklist: GrupoChecklist[]; fotos: FotoRelatorio[] };
  /**
   * "Fotos do serviço" tiradas no app que NÃO são de um equipamento atendido: as gerais da OS
   * (fachada, quadro elétrico…) e as de equipamento que não chegou a ser atendido. As de equipamento
   * atendido saem dentro do bloco dele.
   */
  fotosServico: FotoRelatorio[];
  /** Serviços + produtos = total, como no Field (lib/relatorio-os/totais); null = a OS não tem linha de valor */
  totais?: TotaisRelatorio | null;
  /** DOC-24: `real` = início e fim registrados pelo app; senão, o agendado e a duração prevista */
  tempos: { atividade: string; status: string; inicio: Date | null; fim: Date | null; duracaoMin: number | null; real: boolean }[];
  /**
   * OS igual ao Field (parte 6): as "Informações de atendimento", uma por atividade — a situação, a observação, os
   * cinco quadros (Data, Início, Fim, Duração e Colaborador) e a descrição da conclusão (o texto do técnico)
   */
  atendimentos: AtendimentoRelatorio[];
  /** Relatório único (a2): uma seção por atividade, na ordem das atividades */
  secoes: SecaoAtividadeRelatorio[];
  /** D1: as pausas do técnico — SÓ a versão interna mostra (o cliente nunca vê almoço nem impedimento) */
  pausas: { atividade: string; motivo: string; impedimento: boolean; inicio: Date; fim: Date | null; naoConcluida: boolean; observacao: string | null }[];
  observacoes: string[];
  /** responsavel: o RT e a ART da regra única (lib/pmoc-rt-relatorio): do PMOC quando a OS veio de um plano; senão, do contrato */
  assinaturas: { coletadas: AssinaturaColetada[]; responsavel: RtRelatorio | null; clienteNome: string; /** O modelo exige e o RT já revisou e assinou */ revisao?: AssinaturaRt | null };
  /** O aceite do cliente, quando ele já confirmou (null = sem aceite ou ainda pendente) */
  aceite: AceiteRelatorio | null;
  /** Para o botão "Enviar" do link público (e-mail/WhatsApp de faturamento do cliente) */
  envio: { email: string | null; whatsapp: string | null };
}

/* ───────── Entrada (o que o banco devolve; campos mínimos) ───────── */
type Campo = { label: string; tipo: string; ordem?: number | null };
type Resposta = { id?: string; resposta: string | null; arquivoUrl: string | null; campo: Campo; formulario?: { nome: string } | null; formularioId?: string };
type Equip = {
  id: string; tipo: string; marca: string; modelo: string; numeroSerie: string | null; patrimonio: string | null; nome: string | null;
  capacidade: string | null; setor: string | null; localizacao: string | null;
  tipoEquipamento?: { nome: string; icone?: string | null; chaveEnum?: string | null } | null;
  /** O local do equipamento: vai ao relatório só quando a OS atendeu mais de um */
  unidade?: { nome: string } | null;
  /** R4: a etiqueta QR (ausente em quem monta sem carregá-la) */
  qrcode?: { codigo: string; ativo: boolean; canceladoEm?: Date | null } | null;
};
export type AtividadeParaBlocos = Atividade;
type Atividade = {
  /** D1: pausas do técnico (opcional: chamadas antigas/testes sem o include) */
  pausas?: { motivo: string; impedimento: boolean; inicio: Date; fim: Date | null; naoConcluida: boolean; observacao: string | null }[];
  id: string; titulo: string; status: string; criadoEm: Date; dataAgendada: Date | null; duracaoMin: number | null;
  /** DOC-24: a visita real (o app grava ao iniciar e ao concluir); vazio em atividade antiga */
  iniciadaEm?: Date | null; concluidaEm?: Date | null;
  observacao: string | null; relatorioTexto?: string | null; resumo: string | null;
  /** Os campos do "Conteúdo do relatório" (aba Relatórios da OS) */
  acompanhanteNome?: string | null; acompanhanteFuncao?: string | null; relatorioConclusao?: string | null; relatorioProximoPasso?: string | null;
  higienizacaoProduto?: string | null; higienizacaoFabricante?: string | null; higienizacaoRegistro?: string | null; higienizacaoMetodo?: string | null;
  /** A17: os materiais lançados na atividade, com o registro do produto (o "Produto aplicado") */
  materiaisCampo?: (MaterialLancado & { produto: MaterialComRegistro | null })[];
  tipoOs?: { nome: string; modeloRelatorio?: string | null; relatorioFotosPorEquipamento?: number | null } | null; tecnico?: { nome: string; especialidades?: string[] } | null; equipe?: { nome: string } | null;
  tecnicosEquipe?: { tecnico: { nome: string; especialidades?: string[] } }[];
  veiculo?: { placa: string; modelo: string; marca: string | null } | null;
  respostas: Resposta[];
  equipamentos: { feito: boolean; observacao?: string | null; situacao?: string | null; necessidade?: string | null; equipamento: Equip }[];
  respostasEquipamento: (Resposta & { equipamentoId: string })[];
  checklistRespostas?: {
    equipamentoId: string; status: string | null; observacao: string | null; textoItem: string; item?: { ordem: number } | null;
    id?: string; valor?: { toNumber(): number } | number | null; unidade?: string | null; audio?: boolean;
    faixaMin?: { toNumber(): number } | number | null; faixaMax?: { toNumber(): number } | number | null; foraDaFaixa?: boolean;
  }[];
  /** `url` ausente: carga só por referência (a página do link busca a foto pela rota) */
  fotosAtendimento?: { id: string; equipamentoId: string; url?: string; momento?: "ANTES" | "DEPOIS" | null; legenda?: string | null; item?: { texto: string } | null }[];
  servicosAdicionais?: AdicionalEntrada[];
  /** "Fotos do serviço" tiradas no app NESTA atividade (galeria da OS, com legenda); do escritório não vem */
  anexosOs?: FotoServicoEntrada[];
  /** CHAT-1.1: as fotos do chat que o escritório pôs no relatório (por referência), escritas NESTA atividade */
  comentarios?: { texto: string; foto: { id?: string; conteudo?: string; tipo?: string | null; equipamentoId: string | null; equipamento?: Equip | null } | null }[];
};
/** `conteudo` ausente: carga só por referência (o tipo, já filtrado como imagem na consulta, basta) */
type FotoServicoEntrada = { id?: string; conteudo?: string; tipo?: string | null; legenda: string | null; equipamentoId: string | null; equipamento?: Equip | null; noRelatorio?: boolean | null };
type AdicionalEntrada = {
  id: string; descricao: string; statusCobranca: "A_AVALIAR" | "COBRAR" | "NAO_COBRAR"; criadoPor?: { nome: string } | null;
  equipamento: Equip | null; fotos: { id?: string; url?: string; legenda?: string | null }[];
};
export interface OsParaRelatorio {
  numero: string; status: string; descricao: string; observacoes: string | null;
  /** Parte 7: o Resumo da OS (ausente em quem monta o relatório sem carregá-lo) */
  resumo?: string | null;
  /** G3: quando o resumo foi feito e se foi escrito à mão (o relatório nunca mostra o da IA de antes da conclusão) */
  resumoEm?: Date | null;
  resumoEditado?: boolean;
  /** As linhas das abas Serviços e Produtos (ausente em quem monta o relatório sem carregá-las) */
  itensOrcamento?: LinhaTotal[];
  criadoEm: Date; dataInicio: Date | null; dataConclusao: Date | null; previsaoConclusao: Date | null;
  /** A25: quantos equipamentos a OS deve atender (ausente em quem monta o relatório sem carregá-lo) */
  quantidadePrevista?: number | null;
  empresa: EmpresaInfo;
  cliente: ClienteInfo & { email?: string | null; emailsFaturamento?: string[] | null; celular?: string | null; whatsappFaturamento?: string | null };
  unidade: { nome: string; logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; estado: string | null; cep: string | null; contatoResponsavel?: ContatoDoLocal } | null;
  contrato: ContratoInfo | null;
  /** O plano PMOC de que a OS veio (ausente em quem monta o relatório sem carregá-lo) */
  pmoc?: PmocDaOs | null;
  equipamento: Equip | null;
  atividades: Atividade[];
  /** Aceite do cliente (ausente em quem monta o relatório sem carregá-lo) */
  aceite?: {
    situacao: string; nome: string | null; confirmadoEm: Date | null; metodo: string | null;
    assinatura: string | null; ressalva: string | null; colhidoPor: { nome: string } | null;
    avaliacao?: number | null; avaliacaoComentario?: string | null;
  } | null;
}
export interface RelatorioRef { numero: string; observacao: string | null; assinaturaUrl: string | null; assinadoPor: string | null; assinadoEm: Date | null }

/* ───────── Montagem (pura) ───────── */
// Relatório único (a2): o relatório lê os formulários por FormularioLido (lib/relatorio-os/formulario-lido); o
// adaptador de hoje monta a partir das respostas. O modelo unificado de formulários só precisa entregar o mesmo formato.
export { valorResposta } from "@/lib/relatorio-os/formulario-lido";
const ehImagem = (url: string | null) => !!url && /^data:image\//.test(url);
/** Os formulários de uma atividade: os da atividade (sem equipamento) e os do equipamento */
export const formulariosDaAtividade = (a: { id: string; respostas: Resposta[] }) => formulariosDasRespostas(a.id, a.respostas, "ra");
const formulariosDoEquipamento = (a: { id: string }, rs: (Resposta & { equipamentoId: string })[]) => formulariosDasRespostas(a.id, rs, "re");
/** O veículo da visita: "ABC1D23 — Fiat Fiorino" */
export const veiculoDaAtividade = (v: { placa: string | null; marca?: string | null; modelo?: string | null } | null | undefined): string | null =>
  v ? [v.placa, [v.marca, v.modelo].filter(Boolean).join(" ")].filter(Boolean).join(" — ") : null;
/** As assinaturas colhidas nos formulários de uma visita (os da atividade e os do equipamento) */
export const assinaturasDaAtividade = (a: { id: string; respostas: Resposta[]; respostasEquipamento: (Resposta & { equipamentoId: string })[] }) =>
  assinaturasDosFormularios([...formulariosDaAtividade(a), ...formulariosDoEquipamento(a, a.respostasEquipamento)]);

/**
 * O tipo no documento do cliente sem o complemento entre parênteses do cadastro ("Split Hi-Wall (parede) — 12.000
 * BTU/h" → "Split Hi-Wall — 12.000 BTU/h"; revisão do REL-4453). O cadastro continua como a empresa escreveu.
 */
export const semComplementoDoTipo = (descricao: string) => descricao.replace(/\s*\([^)]*\)/g, "").replace(/\s{2,}/g, " ").trim() || descricao;

/** A identificação do equipamento no relatório (local, título, descrição, fabricante, TAG, série, QR, ícone) */
export function blocoEquipamento(e: Equip, unidade: string | null): Omit<BlocoEquipamento, "checklist" | "fotos" | "checklistTipo" | "resumoChecklist" | "observacoes" | "situacao" | "necessidade"> {
  const amb = ambienteEquipamento(e, null);
  const descricao = semComplementoDoTipo(descricaoEquipamento(e));
  return {
    id: e.id,
    local: { principal: amb.principal, complemento: amb.complemento, unidade },
    titulo: (e.nome ?? "").trim() || descricao,
    descricao,
    // R4: a marca escrita de um jeito só ("AGRATTO" e "Agratto" saem iguais)
    fabricante: fabricanteModelo({ marca: marcaPadronizada(e.marca), modelo: e.modelo }),
    tag: (e.patrimonio ?? "").trim() || null,
    numeroSerie: (e.numeroSerie ?? "").trim() || null,
    // R4: a etiqueta QR que vale (ativa e não cancelada)
    qr: e.qrcode && e.qrcode.ativo && !e.qrcode.canceladoEm ? e.qrcode.codigo : null,
    icone: iconeDoTipo(e.tipoEquipamento, e.tipo),
  };
}
const localTexto = (l: BlocoEquipamento["local"]) => [l.principal, l.complemento].filter(Boolean).join(" · ") || null;
const STATUS_VALIDOS: StatusItem[] = ["OK", "ATENCAO", "NAO_SE_APLICA"];
const numero = (v: { toNumber(): number } | number | null | undefined) => (v === null || v === undefined ? null : typeof v === "number" ? v : v.toNumber());
/** Antes do serviço → fotos dos itens/gerais → depois do serviço */
const ORDEM_MOMENTO = { ANTES: 0, NENHUM: 1, DEPOIS: 2 } as const;
/** A legenda escrita na aba Relatórios vence; sem ela, a do sistema */
const legendaFoto = (f: { legenda?: string | null; momento?: "ANTES" | "DEPOIS" | null; item?: { texto: string } | null }) =>
  f.legenda?.trim() ? f.legenda.trim() : f.momento === "ANTES" ? "Antes do serviço" : f.momento === "DEPOIS" ? "Depois do serviço" : f.item?.texto ?? "Foto do equipamento";

/**
 * O item do checklist do tipo que só pede a foto de antes/depois do serviço ("Foto antes", "Fotos depois do serviço",
 * "Registro fotográfico antes e depois"). Não existe um tipo de item "foto" (TipoRespostaChecklist é só OK/Atenção/
 * Não se aplica ou medição): o item é reconhecido pelo TEXTO, sem acento e sem caixa, começando por foto/fotos/
 * fotografia/registro fotográfico e com antes e/ou depois, só com palavras de ligação no resto. "Foto do dreno antes"
 * NÃO conta (fala de outra coisa). Devolve os momentos que o item pede; vazio = não é item de foto antes/depois.
 */
const PALAVRAS_LIGACAO = new Set(["do", "da", "de", "dos", "das", "o", "a", "e", "no", "na", "servico", "equipamento", "limpeza", "manutencao", "atendimento", "higienizacao", "intervencao", "trabalho"]);
export function momentosDoItemFoto(texto: string | null | undefined): ("ANTES" | "DEPOIS")[] {
  const p = (texto ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const ini = p[0] === "registro" && p[1] === "fotografico" ? 2 : ["foto", "fotos", "fotografia", "fotografias"].includes(p[0]) ? 1 : 0;
  if (!ini) return [];
  const resto = p.slice(ini);
  if (!resto.every((w) => w === "antes" || w === "depois" || PALAVRAS_LIGACAO.has(w))) return [];
  return (["ANTES", "DEPOIS"] as const).filter((m) => resto.includes(m.toLowerCase()));
}
/** O momento da foto do atendimento: o gravado; sem ele, a foto do ITEM "Foto antes"/"Foto depois" vale como antes/depois */
function momentoDaFoto(f: { momento?: "ANTES" | "DEPOIS" | null; item?: { texto: string } | null }): "ANTES" | "DEPOIS" | null {
  if (f.momento) return f.momento;
  const m = momentosDoItemFoto(f.item?.texto);
  return m.length === 1 ? m[0] : null;
}

/** Os serviços adicionais das atividades (menos as canceladas), com o equipamento e as fotos de cada um. */
export function adicionaisDe(ativs: Atividade[]): AdicionalRelatorio[] {
  return ativs.filter((a) => a.status !== "CANCELADA").flatMap((a) => (a.servicosAdicionais ?? []).map((s) => {
    const eq = s.equipamento ? blocoEquipamento(s.equipamento, null) : null;
    return {
      id: s.id, descricao: s.descricao, atividade: a.titulo, statusCobranca: s.statusCobranca, criadoPor: s.criadoPor?.nome ?? null,
      equipamento: eq ? [eq.titulo, eq.tag && `TAG ${eq.tag}`].filter(Boolean).join(" · ") : null,
      fotos: s.fotos.map((f, i) => ({ url: f.url ?? "", legenda: f.legenda?.trim() || `Adicional, foto ${i + 1}`, ...(f.id && { ref: refFoto("sa", f.id) }) })),
    };
  }));
}

export const LEGENDA_FOTO_SERVICO = "Foto do serviço";

/**
 * As "Fotos do serviço" que o técnico tirou no app (fora do checklist, com legenda) — a prova que o
 * cliente quer ver. Só as de atividade não cancelada. `doEquipamento`: as de cada equipamento
 * ATENDIDO (vão para o bloco dele, mesmo tiradas em outra atividade da OS); `gerais`: as "Geral da
 * OS" e as de equipamento não atendido (a legenda leva o nome dele). Foto enviada pelo escritório
 * (sem atividade) nunca chega aqui: quem carrega só traz as do app.
 */
export function fotosServicoDe(ativs: Atividade[], atendidos: Set<string>) {
  const doEquipamento = new Map<string, FotoRelatorio[]>();
  const gerais: FotoRelatorio[] = [];
  for (const a of ativs) {
    if (a.status === "CANCELADA") continue;
    const doChat = (a.comentarios ?? []).flatMap((c) => (c.foto
      ? [{ ...c.foto, legenda: c.texto || null, ref: c.foto.id ? refFoto("cf", c.foto.id) : undefined }] : []));
    // Relatório ao cliente: a foto do serviço que o escritório tirou não entra; a geral da OS só entra marcada
    const anexos = (a.anexosOs ?? []).filter(fotoNoRelatorio).map((f) => ({ ...f, ref: f.id ? refFoto("ax", f.id) : undefined }));
    for (const f of [...anexos, ...doChat]) {
      // Carga completa: a imagem embutida; carga por referência (sem conteúdo): o tipo, já filtrado na consulta
      if (f.conteudo !== undefined ? !ehImagem(f.conteudo) : !(f.ref && (f.tipo ?? "").startsWith("image/"))) continue;
      const legenda = (f.legenda ?? "").trim() || LEGENDA_FOTO_SERVICO;
      const base = { url: f.conteudo ?? "", ...(f.ref && { ref: f.ref }) };
      if (f.equipamentoId && atendidos.has(f.equipamentoId)) {
        doEquipamento.set(f.equipamentoId, [...(doEquipamento.get(f.equipamentoId) ?? []), { ...base, legenda }]);
      } else {
        const de = f.equipamento ? blocoEquipamento(f.equipamento, null).titulo : null;
        gerais.push({ ...base, legenda: de ? `${legenda} — ${de}` : legenda });
      }
    }
  }
  return { doEquipamento, gerais };
}

/**
 * Os equipamentos ATENDIDOS (um bloco cada) e os vinculados que não foram atendidos. De cada
 * atendido, só o que foi registrado nas atividades em que ELE foi atendido: checklist do tipo, as
 * fotos dele, a observação dele e o formulário do tipo. Usado no relatório da OS e no da atividade.
 */
export function blocosAtendidos(ativs: Atividade[], unidade: string | null, principal: Equip | null = null, legado = false) {
  const equips = new Map<string, { e: Equip; atividades: Set<string> }>();
  for (const a of ativs) for (const v of a.equipamentos) {
    const x = equips.get(v.equipamento.id) ?? { e: v.equipamento, atividades: new Set<string>() };
    if (v.feito && a.status !== "CANCELADA") x.atividades.add(a.id); // atividade cancelada não atendeu ninguém
    equips.set(v.equipamento.id, x);
  }
  // OS antiga (concluída sem nenhum equipamento vinculado): o principal era o atendido
  if (principal && !equips.has(principal.id))
    equips.set(principal.id, { e: principal, atividades: new Set(legado && equips.size === 0 ? ["*", ...ativs.map((a) => a.id)] : []) });

  // OS em várias lojas: a "Sala 01" existe em todas. O local entra no lugar do setor ("Loja 01 · Bloco A"), que já sai no
  // resumo, na ordem, no cartão e no PDF de cada relatório
  const comLocal = variosLocais([...equips.values()].map((x) => x.e.unidade?.nome));
  const identificar = (e: Equip) => {
    const b = blocoEquipamento(e, unidade);
    if (!comLocal || !e.unidade) return b;
    return { ...b, local: { principal: b.local.principal ?? b.titulo, complemento: [e.unidade.nome, b.local.complemento].filter(Boolean).join(" · "), unidade: e.unidade.nome } };
  };

  const servico = fotosServicoDe(ativs, new Set([...equips.values()].filter((x) => x.atividades.size).map((x) => x.e.id)));

  const blocos: BlocoEquipamento[] = [...equips.values()].filter((x) => x.atividades.size).map(({ e, atividades }) => {
    const checklist: GrupoChecklist[] = [], fotos: FotoRelatorio[] = [], checklistTipo: ChecklistTipoRelatorio[] = [], observacoes: string[] = [];
    const resumoChecklist: BlocoEquipamento["resumoChecklist"] = { ok: 0, atencao: 0, naoSeAplica: 0, medicoes: 0 };
    const ativsDele = ativs.filter((x) => atividades.has(x.id));
    // R4: a situação e o que precisa, da última atividade (em que ele foi atendido) que informou
    let situacao: SituacaoEquipamento | null = null, necessidade: string | null = null;
    // R1 (item 8): com foto de antes (depois) no bloco, o item "Foto antes" ("Foto depois") do checklist sai do
    // relatório e da contagem: as fotos já estão na faixa "Antes do serviço" ("Depois do serviço")
    const momentos = new Set(ativsDele.flatMap((a) => (a.fotosAtendimento ?? []).filter((f) => f.equipamentoId === e.id).map(momentoDaFoto)));
    const itemFotoCoberto = (texto: string) => { const m = momentosDoItemFoto(texto); return m.length > 0 && m.every((x) => momentos.has(x)); };
    for (const a of ativsDele) {
      const itens: ItemChecklistTipo[] = (a.checklistRespostas ?? [])
        .filter((r) => r.equipamentoId === e.id && !itemFotoCoberto(r.textoItem) && (r.status || (r.observacao ?? "").trim() || numero(r.valor) !== null || r.audio))
        .sort((x, y) => (x.item?.ordem ?? 0) - (y.item?.ordem ?? 0))
        .map((r) => {
          const valor = numero(r.valor);
          const [min, max] = [numero(r.faixaMin), numero(r.faixaMax)];
          return {
            texto: r.textoItem, status: STATUS_VALIDOS.includes(r.status as StatusItem) ? (r.status as StatusItem) : null, observacao: (r.observacao ?? "").trim() || null,
            // A faixa (e se ficou fora) só quando havia faixa no momento da resposta
            medicao: valor === null ? null : { valor, unidade: r.unidade ?? null, ...((min !== null || max !== null) && { faixa: { min, max }, fora: !!r.foraDaFaixa }) },
            audio: !!r.audio,
          };
        });
      for (const it of itens) {
        if (it.status === "OK") resumoChecklist.ok++;
        else if (it.status === "ATENCAO") resumoChecklist.atencao++;
        else if (it.status === "NAO_SE_APLICA") resumoChecklist.naoSeAplica++;
        else if (it.medicao) resumoChecklist.medicoes++;
        if (it.medicao?.fora) resumoChecklist.foraDaFaixa = (resumoChecklist.foraDaFaixa ?? 0) + 1;
      }
      if (itens.length) checklistTipo.push({ atividade: a.titulo, itens });
      fotos.push(...(a.fotosAtendimento ?? []).filter((f) => f.equipamentoId === e.id)
        .map((f, i) => ({ f: { ...f, momento: momentoDaFoto(f) }, i })).sort((x, y) => ORDEM_MOMENTO[x.f.momento ?? "NENHUM"] - ORDEM_MOMENTO[y.f.momento ?? "NENHUM"] || x.i - y.i)
        // a foto do item "Foto antes" entra na faixa de antes com a legenda da faixa (não a do item)
        .map(({ f }) => {
          const itemFoto = momentosDoItemFoto(f.item?.texto).length > 0;
          // R4: o item do checklist (menos o "Foto antes/depois", que já é a faixa): as fotos dele saem juntas sob o nome dele
          const item = itemFoto ? null : (f.item?.texto ?? "").trim() || null;
          return {
            url: f.url ?? "", legenda: legendaFoto(f.momento && itemFoto ? { ...f, item: null } : f), momento: f.momento ?? null, ref: refFoto("fa", f.id),
            ...(item && { item }),
          };
        }));
      const rs = a.respostasEquipamento.filter((r) => r.equipamentoId === e.id);
      const fs = formulariosDoEquipamento(a, rs);
      checklist.push(...checklistDosFormularios(fs, a.titulo));
      fotos.push(...fotosDosFormularios(fs));
      const vinculo = a.equipamentos.find((v) => v.equipamento.id === e.id);
      const obs = (vinculo?.observacao ?? "").trim();
      if (obs && !observacoes.includes(obs)) observacoes.push(obs);
      const sit = situacaoValida(vinculo?.situacao), nec = (vinculo?.necessidade ?? "").trim() || null;
      if (sit) { situacao = sit; necessidade = nec; } else if (nec) necessidade = nec;
    }
    // Por último, as "Fotos do serviço" deste equipamento (com a legenda que o técnico escreveu)
    fotos.push(...(servico.doEquipamento.get(e.id) ?? []));
    return { ...identificar(e), checklistTipo, resumoChecklist, checklist, fotos, observacoes, situacao, necessidade };
  }).sort(ordemDosEquipamentos); // setor, sala e nome (a mesma ordem do resumo do Concluir no app)

  const naoAtendidos = [...equips.values()].filter((x) => !x.atividades.size).map(({ e }) => {
    const b = identificar(e);
    return { id: e.id, titulo: b.titulo, local: localTexto(b.local) };
  }).sort((a, b) => comparaNatural(a.titulo, b.titulo));

  const ids = new Set(blocos.map((b) => b.id));
  const equipamentosAtendidos = [...equips.values()].filter((x) => ids.has(x.e.id)).map((x) => x.e);
  return { blocos, naoAtendidos, total: equips.size, equipamentosAtendidos, fotosServico: servico.gerais };
}

// A contagem dos atendidos é regra pura (também usada na tela): mora em lib/os/equipamentos-atendidos
export { contarEquipamentosAtendidos } from "@/lib/os/equipamentos-atendidos";

type MaterialLancado = { id?: string; descricao?: string; quantidade?: { toNumber(): number } | number; unidade?: string; equipamento?: { nome: string | null; modelo: string } | null };
/** Os materiais lançados, sem valores (o relatório vai para o cliente) */
export const materiaisDaVisita = (ms: MaterialLancado[]): MaterialDaVisita[] => ms.map((m, i) => ({
  id: m.id ?? String(i), descricao: m.descricao ?? "", quantidade: typeof m.quantidade === "object" ? m.quantidade.toNumber() : m.quantidade ?? 0,
  unidade: m.unidade ?? "", equipamento: m.equipamento ? m.equipamento.nome || m.equipamento.modelo : null,
}));
/** O material lançado em campo; o produto com fabricante e registro é o "Produto aplicado" da higienização (A17) */
export const SELECT_MATERIAL_CAMPO = {
  id: true, descricao: true, quantidade: true, unidade: true, equipamento: { select: { nome: true, modelo: true } },
  produto: { select: { nome: true, fabricante: true, registro: true } },
} as const;

export function montarRelatorioOs(os: OsParaRelatorio, relatorio: RelatorioRef | null, op: OpcoesMontagem = {}): RelatorioOsDados {
  const unidade = os.unidade?.nome ?? null;
  const ativs = os.atividades;

  const { blocos, naoAtendidos, total, fotosServico } = blocosAtendidos(ativs, unidade, os.equipamento, os.status === "CONCLUIDA");

  const concluidas = ativs.filter((a) => a.status === "CONCLUIDA").length;
  // Relato do técnico (texto livre da atividade). O `resumo` NÃO entra: é o despejo automático das
  // respostas do formulário geral ("Campo: valor"), que já sai na seção do formulário.
  const relatos = ativs.map((a) => textoDoTecnico(a)).filter(Boolean); // R4: o texto do técnico por uma função só
  const situacao = LABELS_STATUS_OS[os.status] ?? os.status;
  // DOC-21: a situação já está no cabeçalho ("Situação: Concluída"); o resultado começa pelos números
  const partes = [
    total ? `${blocos.length} de ${total} equipamento${total === 1 ? "" : "s"} atendido${total === 1 || blocos.length === 1 ? "" : "s"}` : null,
    ativs.length ? `${concluidas} de ${ativs.length} atividade${ativs.length === 1 ? "" : "s"} concluída${ativs.length === 1 || concluidas === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  const texto = [partes.join(" · "), relatos.join(" ").slice(0, 280)].filter(Boolean).join(". ");
  // A25: o previsto da OS contra os vinculados, pela mesma conta da central da OS (lib/os/previsto-executado)
  const vinculados = equipamentosVinculados(os).size;
  const avisoPrevisto = avisoPrevistoVinculado(os.quantidadePrevista, vinculados);

  // Equipe: uma linha por atividade (sem repetir linhas iguais)
  const equipe: RelatorioOsDados["equipe"] = [];
  for (const a of ativs) {
    const linha = {
      // Leva J: "João Silva — especialista em VRF e Chiller" (Configurações › Impressão da OS, padrão ligado)
      atividade: a.titulo, tecnicos: textoTecnicosAtividade(a, { especialidades: op.especialidades }),
      veiculo: veiculoDaAtividade(a.veiculo),
    };
    if ((linha.tecnicos || linha.veiculo) && !equipe.some((x) => x.tecnicos === linha.tecnicos && x.veiculo === linha.veiculo)) equipe.push(linha);
  }

  // Assinaturas coletadas nos formulários (a mesma imagem replicada por equipamento conta uma vez)
  const coletadas: AssinaturaColetada[] = [];
  const vistas = new Set<string>();
  const add = (a: AssinaturaColetada) => { if (!vistas.has(a.url)) { vistas.add(a.url); coletadas.push(a); } };
  for (const a of ativs) for (const x of assinaturasDaAtividade(a)) add({ ...x, data: null });
  if (relatorio?.assinaturaUrl) add({ rotulo: "Aprovação do cliente", url: relatorio.assinaturaUrl, nome: relatorio.assinadoPor, data: relatorio.assinadoEm });

  const atendimentoDe = (a: Atividade): AtendimentoRelatorio => {
    const real = !!a.iniciadaEm;
    const inicio = a.iniciadaEm ?? null;
    const fim = a.concluidaEm ?? null;
    return {
      titulo: a.titulo, tipo: a.tipoOs?.nome ?? null, status: a.status,
      situacao: (ROTULO_ESTADO_ATIVIDADE as Record<string, string>)[a.status] ?? a.status,
      observacao: (a.observacao ?? "").trim() || null,
      data: a.iniciadaEm ?? a.dataAgendada ?? null, inicio, fim, real,
      duracaoMin: inicio && fim ? Math.max(0, Math.round((fim.getTime() - inicio.getTime()) / 60_000)) : real ? null : a.duracaoMin,
      colaborador: textoTecnicosAtividade(a, { especialidades: op.especialidades }),
      veiculo: veiculoDaAtividade(a.veiculo),
      conclusao: textoDoTecnico(a) || null,
    };
  };

  // Relatório único (a2): uma seção por visita. Os equipamentos da seção são os atendidos NELA (o mesmo aparelho
  // atendido em duas visitas aparece nas duas, cada uma com o que foi feito nela). OS antiga sem equipamento
  // vinculado: o principal vai na primeira visita.
  // Passo (b): o relatório nasce na primeira atividade concluída e cresce: com a OS ainda aberta, só as visitas já
  // concluídas viram seção (cada uma com o número dela na OS); concluída a OS, todas (as canceladas dizem "Cancelada").
  const osConcluida = os.status === "CONCLUIDA";
  const secoes: SecaoAtividadeRelatorio[] = ativs.flatMap((a, i) => {
    if (!osConcluida && a.status !== "CONCLUIDA") return [];
    const vistasDaVisita = new Set<string>();
    const atendidosNela = blocosAtendidos([a], unidade, i === 0 && blocos.length && !ativs.some((x) => x.equipamentos.length) ? os.equipamento : null, os.status === "CONCLUIDA").blocos;
    // O modelo e o limite de fotos do tipo de OS valem aqui como no PDF: a vistoria sem as faixas de antes e depois
    const modelo = modeloEmUso(a.tipoOs);
    const conteudo = montarConteudoAtividade({
      tipoOs: a.tipoOs ?? null, atividade: a, cliente: os.cliente, unidade: os.unidade, blocos: atendidosNela, config: op.config,
      higienizacaoPadrao: op.higienizacaoPadrao, materiaisLancados: (a.materiaisCampo ?? []).flatMap((m) => (m.produto ? [m.produto] : [])),
    });
    // A conclusão automática sai do que foi feito na visita: só na visita concluída
    const conclusao = a.status === "CONCLUIDA" ? conteudo.conclusao : null;
    const presentes = op.presentes?.get(a.id);
    return [{
      numero: i + 1, atividadeId: a.id, atendimento: atendimentoDe(a),
      // O modelo da empresa tira o checklist ou as leituras daqui; o topo (d.equipamentos) segue com a situação inteira
      equipamentos: atendidosNela.map((b) => blocoConformeModelo({
        ...b, fotos: limitarFotosPorEquipamento(modelo && !modelo.antesDepois ? semAntesDepois(b.fotos) : b.fotos, a.tipoOs?.relatorioFotosPorEquipamento),
      }, op.modelo ?? null)),
      acompanhante: conteudo.acompanhante, higienizacao: conteudo.higienizacao, conclusao,
      materiais: op.materiais ? materiaisDaVisita(a.materiaisCampo ?? []) : [],
      quem: presentes?.pessoas.length ? {
        pessoas: presentes.pessoas.map((p) => ({ tecnicoId: p.tecnicoId, nome: p.nome, foto: p.foto ? { url: "", legenda: p.nome, ref: refFoto("tc", p.tecnicoId) } : null })),
        fotoEquipe: presentes.equipeComFoto ? { url: "", legenda: "", ref: refFoto("tm", presentes.equipeComFoto) } : null,
      } : null,
      adicionais: adicionaisDe([a]),
      geral: { checklist: checklistDosFormularios(formulariosDaAtividade(a), a.titulo), fotos: fotosDosFormularios(formulariosDaAtividade(a)) },
      assinaturas: assinaturasDaAtividade(a).filter((x) => !vistasDaVisita.has(x.url) && vistasDaVisita.add(x.url)).map((x) => ({ ...x, data: null })),
    }];
  });

  return {
    empresa: os.empresa,
    numeroOs: os.numero,
    numeroRelatorio: relatorio?.numero ?? null,
    tipos: [...new Set(ativs.map((a) => a.tipoOs?.nome).filter(Boolean) as string[])],
    status: os.status,
    situacao,
    // G8 (teste de campo 19/12): o início com a hora de verdade: a primeira atividade iniciada (o app grava a hora do
    // toque, mesmo sem sinal); sem ela, a da OS (que nasce quando o status muda, às vezes só na sincronização)
    datas: { abertura: os.criadoEm, inicio: primeiraData([...ativs.map((a) => a.iniciadaEm), os.dataInicio]), conclusao: os.dataConclusao, previsao: os.previsaoConclusao },
    solicitacao: os.descricao,
    cliente: os.cliente,
    contrato: os.contrato,
    pmoc: os.pmoc ? { nome: os.pmoc.nome } : null,
    local: os.unidade ? {
      nome: os.unidade.nome,
      endereco: enderecoStr({ endereco: os.unidade.logradouro, numero: os.unidade.numero, bairro: os.unidade.bairro, cidade: os.unidade.cidade, estado: os.unidade.estado, cep: os.unidade.cep }),
      responsavel: responsavelDoLocal(os.unidade.contatoResponsavel),
    } : null,
    equipe,
    resultado: { texto, relato: relatos.join(" ").slice(0, 280), atendidos: blocos.length, totalEquipamentos: total, atividades: ativs.length, concluidas },
    // G3: nunca o resumo da IA de antes da conclusão; nesse caso, o do técnico (lib/os/resumo-final)
    resumoOs: os.resumo === undefined ? null : resumoParaRelatorio(
      { status: os.status, dataConclusao: os.dataConclusao, resumo: os.resumo, resumoEm: os.resumoEm ?? null, resumoEditado: !!os.resumoEditado },
      resumoDoTecnico(ativs),
    ),
    totais: totaisDaOs(os.itensOrcamento),
    previstoVinculado: avisoPrevisto && os.quantidadePrevista != null ? { previsto: os.quantidadePrevista, vinculados, aviso: avisoPrevisto } : null,
    equipamentos: blocos,
    // com a OS aberta, o que está numa visita ainda por fazer vai ser atendido: entram só os das visitas já concluídas
    naoAtendidos: osConcluida ? naoAtendidos : naoAtendidos.filter((e) => ativs.some((a) => a.status === "CONCLUIDA" && a.equipamentos.some((v) => v.equipamento.id === e.id))),
    adicionais: adicionaisDe(ativs),
    geral: {
      checklist: ativs.flatMap((a) => checklistDosFormularios(formulariosDaAtividade(a), a.titulo)),
      fotos: ativs.flatMap((a) => fotosDosFormularios(formulariosDaAtividade(a))),
    },
    fotosServico,
    tempos: ativs.map((a) => a.iniciadaEm
      ? {
          atividade: a.titulo, status: a.status, inicio: a.iniciadaEm, fim: a.concluidaEm ?? null, real: true,
          duracaoMin: a.concluidaEm ? Math.max(0, Math.round((a.concluidaEm.getTime() - a.iniciadaEm.getTime()) / 60_000)) : null,
        }
      : { atividade: a.titulo, status: a.status, inicio: a.dataAgendada ?? a.criadoEm, fim: null, duracaoMin: a.duracaoMin, real: false }),
    atendimentos: ativs.map(atendimentoDe),
    secoes,
    pausas: ativs.flatMap((a) => (a.pausas ?? []).map((p) => ({ atividade: a.titulo, motivo: p.motivo, impedimento: p.impedimento, inicio: p.inicio, fim: p.fim, naoConcluida: p.naoConcluida, observacao: p.observacao }))),
    observacoes: [os.observacoes, relatorio?.observacao].map((x) => (x ?? "").trim()).filter((x, i, arr) => x && arr.indexOf(x) === i),
    // Só o aceite CONFIRMADO entra no relatório (o pendente não é prova de nada)
    aceite: os.aceite?.situacao === "CONFIRMADO" ? {
      nome: os.aceite.nome, confirmadoEm: os.aceite.confirmadoEm, metodo: os.aceite.metodo,
      assinatura: os.aceite.assinatura, colhidoPor: os.aceite.colhidoPor?.nome ?? null, ressalva: (os.aceite.ressalva ?? "").trim() || null,
      avaliacao: notaDoAceite(os.aceite), avaliacaoComentario: notaDoAceite(os.aceite) ? (os.aceite.avaliacaoComentario ?? "").trim() || null : null,
    } : null,
    assinaturas: {
      coletadas,
      responsavel: rtDoRelatorio(os),
      clienteNome: nomeExibido(os.cliente),
    },
    envio: {
      email: os.cliente.emailsFaturamento?.[0] ?? os.cliente.email ?? null,
      whatsapp: os.cliente.whatsappFaturamento ?? os.cliente.celular ?? null,
    },
  };
}

/* ───────── Carga ───────── */
const SELECT_EQUIP = {
  id: true, tipo: true, marca: true, modelo: true, numeroSerie: true, patrimonio: true, nome: true, capacidade: true,
  setor: true, localizacao: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true } },
  // R4: a etiqueta QR do equipamento (o código sai junto da TAG)
  qrcode: { select: { codigo: true, ativo: true, canceladoEm: true } },
} as const;
const CAMPO ={ select: { label: true, tipo: true, ordem: true } } as const;
export const SELECT_CHECKLIST = { select: { id: true, equipamentoId: true, status: true, observacao: true, textoItem: true, valor: true, unidade: true, faixaMin: true, faixaMax: true, foraDaFaixa: true, item: { select: { ordem: true } } } } as const;
// R1: com chave, `url` vem vazia — `resolverFotosServico` lê do armazenamento (lib/arquivos/foto-atendimento)
/** Relatório ao cliente: a foto que o escritório tirou do relatório (no_relatorio = false) não vem; vazia ou true, vem */
const NAO_TIRADA = { OR: [{ noRelatorio: null }, { noRelatorio: true }] };
export const SELECT_FOTOS = { where: NAO_TIRADA, orderBy: { criadoEm: "asc" }, select: { id: true, equipamentoId: true, ...SELECT_LEITURA_FOTO_ATENDIMENTO, momento: true, legenda: true, item: { select: { texto: true } } } } as const;
export const SELECT_ADICIONAIS = {
  orderBy: { criadoEm: "asc" },
  select: {
    id: true, descricao: true, statusCobranca: true, criadoPor: { select: { nome: true } },
    // Fotos fora do banco (b): com chave, `url` vem vazia — `resolverFotosServico` lê do armazenamento
    equipamento: { select: SELECT_EQUIP }, fotos: { where: NAO_TIRADA, orderBy: { criadoEm: "asc" }, select: { id: true, ...SELECT_LEITURA_FOTO_ATENDIMENTO, legenda: true } },
  },
} as const;

/**
 * "Fotos do serviço" do app, dentro de cada atividade (a relação já filtra por atividade: a foto
 * enviada pelo escritório não tem atividade e por isso não entra). Só imagem; documento fica de fora.
 */
export const SELECT_FOTOS_SERVICO = {
  where: { tipo: { startsWith: "image/" } },
  orderBy: { criadoEm: "asc" },
  // ARQUIVOS FORA DO BANCO: com chave, `conteudo` vem vazio — `resolverFotosServico` lê do armazenamento
  // Relatório ao cliente: a marca do escritório (vazia = a regra de fábrica: a geral da OS só entra marcada)
  select: { id: true, conteudo: true, chaveArquivo: true, tipo: true, legenda: true, equipamentoId: true, noRelatorio: true, equipamento: { select: SELECT_EQUIP } },
} as const;

/**
 * CHAT-1.1: as fotos do chat que o escritório pôs no relatório, escritas na atividade (o técnico pelo app). Por
 * REFERÊNCIA: o relatório lê a foto da própria mensagem — nada é copiado. Entram como as "Fotos do serviço" (no bloco do
 * equipamento atendido; senão, gerais com o nome dele).
 */
export const SELECT_FOTOS_CHAT = {
  // só a conversa principal (varredura do chat: a foto do setor ou do encarregado nunca vai para o cliente)
  where: { canal: "PRINCIPAL", foto: { is: { noRelatorio: true, tipo: { startsWith: "image/" } } } },
  orderBy: { criadoEm: "asc" },
  select: { texto: true, foto: { select: { id: true, conteudo: true, chaveArquivo: true, tipo: true, equipamentoId: true, equipamento: { select: SELECT_EQUIP } } } },
} as const;

/**
 * R1 (teste de campo 05/12) — CARGA POR REFERÊNCIA, para a página do link: as fotos vêm sem o arquivo (só id, momento,
 * legenda, equipamento); a página aponta cada uma para a rota de foto do link (lib/relatorio-os/foto-link). Nada é lido
 * do armazenamento aqui. O PDF e a versão do escritório continuam na carga completa ("conteudo").
 */
export type CargaFotos = "conteudo" | "referencia";
const SELECT_FOTOS_REF = { where: SELECT_FOTOS.where, orderBy: SELECT_FOTOS.orderBy, select: { id: true, equipamentoId: true, momento: true, legenda: true, item: { select: { texto: true } } } } as const;
const SELECT_ADICIONAIS_REF = {
  orderBy: SELECT_ADICIONAIS.orderBy,
  select: { ...SELECT_ADICIONAIS.select, fotos: { where: NAO_TIRADA, orderBy: { criadoEm: "asc" }, select: { id: true, legenda: true } } },
} as const;
const SELECT_FOTOS_SERVICO_REF = {
  where: SELECT_FOTOS_SERVICO.where, orderBy: SELECT_FOTOS_SERVICO.orderBy,
  select: { id: true, tipo: true, legenda: true, equipamentoId: true, noRelatorio: true, equipamento: { select: SELECT_EQUIP } },
} as const;
const SELECT_FOTOS_CHAT_REF = {
  where: SELECT_FOTOS_CHAT.where, orderBy: SELECT_FOTOS_CHAT.orderBy,
  select: { texto: true, foto: { select: { id: true, tipo: true, equipamentoId: true, equipamento: { select: SELECT_EQUIP } } } },
} as const;
const SELECTS_FOTOS_COMPLETO = { fotosAtendimento: SELECT_FOTOS, servicosAdicionais: SELECT_ADICIONAIS, anexosOs: SELECT_FOTOS_SERVICO, comentarios: SELECT_FOTOS_CHAT };
/**
 * As relações de foto da atividade para cada carga. O tipo é o da carga completa (os consumidores tratam o arquivo
 * ausente: `url`/`conteudo` opcionais em `blocosAtendidos`); na carga por referência o arquivo simplesmente não vem.
 */
export function selectsFotos(carga: CargaFotos = "conteudo"): typeof SELECTS_FOTOS_COMPLETO {
  if (carga === "conteudo") return SELECTS_FOTOS_COMPLETO;
  return { fotosAtendimento: SELECT_FOTOS_REF, servicosAdicionais: SELECT_ADICIONAIS_REF, anexosOs: SELECT_FOTOS_SERVICO_REF, comentarios: SELECT_FOTOS_CHAT_REF } as unknown as typeof SELECTS_FOTOS_COMPLETO;
}

type ComFotosServico = {
  empresaId?: string; anexosOs?: LinhaArquivo[]; comentarios?: { foto: LinhaArquivo | null }[]; fotosAtendimento?: LinhaFotoAtendimento[];
  servicosAdicionais?: { fotos: LinhaFotoAtendimento[] }[];
};

/**
 * ARQUIVOS FORA DO BANCO (Fase 1): as "Fotos do serviço" e as fotos do chat que já moram no armazenamento chegam com
 * `conteudo` vazio; aqui viram data URL de novo (o PDF/HTML do relatório usa a imagem embutida). Sem chave, nada muda
 * (nenhuma leitura). Indisponível agora: a foto fica de fora desta vez (nunca quebra o relatório).
 * R1: as fotos do atendimento (fotos_atendimento) também, só com chave da empresa da atividade.
 */
export async function resolverFotosServico<T extends ComFotosServico>(atividades: T[]): Promise<T[]> {
  await Promise.all(atividades.map(async (a) => {
    if (a.fotosAtendimento?.some((f) => f.chaveArquivo)) a.fotosAtendimento = await resolverFotosAtendimento(a.empresaId ?? "", a.fotosAtendimento);
    // Fotos fora do banco (b): as fotos do serviço adicional também (mesmo leitor da foto do atendimento)
    await Promise.all((a.servicosAdicionais ?? []).map(async (s) => {
      if (s.fotos.some((f) => f.chaveArquivo)) s.fotos = await resolverFotosAtendimento(a.empresaId ?? "", s.fotos);
    }));
    if (a.anexosOs?.some((f) => f.chaveArquivo)) a.anexosOs = await comConteudo(a.anexosOs);
    await Promise.all((a.comentarios ?? []).map(async (c) => {
      if (!c.foto?.chaveArquivo) return;
      const url = await conteudoComoDataUrl(c.foto);
      c.foto = url ? { ...c.foto, conteudo: url } : null;
    }));
  }));
  return atividades;
}

/** Marca as respostas que têm áudio (sem carregar o áudio: ele é servido à parte). */
export async function marcarAudios<T extends { checklistRespostas?: { id?: string; audio?: boolean }[] }>(atividades: T[]): Promise<T[]> {
  const ids = atividades.flatMap((a) => (a.checklistRespostas ?? []).map((r) => r.id).filter((x): x is string => !!x));
  if (!ids.length) return atividades;
  const com = new Set((await prisma.checklistResposta.findMany({ where: { id: { in: ids }, audioUrl: { not: null } }, select: { id: true } })).map((r) => r.id));
  for (const a of atividades) for (const r of a.checklistRespostas ?? []) r.audio = !!r.id && com.has(r.id);
  return atividades;
}

/** OS da empresa (empresa SEMPRE da sessão, ou do relatório no link público). null = não existe nela. */
export async function carregarOsParaRelatorio(osId: string, empresaId: string, op: { fotos?: CargaFotos } = {}): Promise<OsParaRelatorio | null> {
  const carga = op.fotos ?? "conteudo";
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    include: {
      empresa: true,
      cliente: true,
      unidade: { select: { nome: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true, cep: true, contatoResponsavel: SELECT_RESPONSAVEL_LOCAL } },
      contrato: { select: { numero: true, artNumero: true, responsavelTecnico: { select: { nome: true, crea: true } } } },
      ...SELECT_PMOC_DA_OS, // o RT e a ART do plano, quando a OS veio de um PMOC
      equipamento: { select: SELECT_EQUIP },
      itensOrcamento: { select: { tipo: true, valorTotal: true } },
      aceite: { select: { situacao: true, nome: true, confirmadoEm: true, metodo: true, assinatura: true, ressalva: true, avaliacao: true, avaliacaoComentario: true, colhidoPor: { select: { nome: true } } } },
      atividades: {
        orderBy: { criadoEm: "asc" },
        include: {
          // D1: as pausas (só a versão interna mostra)
          pausas: { orderBy: { inicio: "asc" }, select: { motivo: true, impedimento: true, inicio: true, fim: true, naoConcluida: true, observacao: true } },
          tipoOs: { select: { nome: true, modeloRelatorio: true, relatorioFotosPorEquipamento: true } },
          materiaisCampo: { where: { removidoEm: null }, orderBy: { criadoEm: "asc" }, select: SELECT_MATERIAL_CAMPO },
          tecnico: { select: { nome: true, especialidades: true } },
          equipe: { select: { nome: true } },
          tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
          veiculo: { select: { placa: true, modelo: true, marca: true } },
          respostas: { include: { campo: CAMPO, formulario: { select: { nome: true } } } },
          equipamentos: { orderBy: { criadoEm: "asc" }, include: { equipamento: { select: SELECT_EQUIP } } },
          respostasEquipamento: { include: { campo: CAMPO, formulario: { select: { nome: true } } } },
          checklistRespostas: SELECT_CHECKLIST,
          ...selectsFotos(carga),
        },
      },
    },
  });
  // Por referência, nenhum arquivo é lido (nem do armazenamento): a página busca cada foto pela rota do link
  if (os) await comLocalDaEpoca(empresaId, os.atividades, os);
  if (os) await Promise.all([marcarAudios(os.atividades), carga === "conteudo" ? resolverFotosServico(os.atividades) : null]);
  if (os) os.atividades = await comoNoResumo(os.atividades); // resumo desatualizado: o relatório espera o escritório
  return (os ? { ...os, pmoc: pmocDaOs(os) } : null) as unknown as OsParaRelatorio | null;
}

/** Leva J: as especialidades do técnico junto ao nome (Configurações › Impressão da OS; sem a linha, o padrão: ligado) */
export async function mostrarEspecialidades(empresaId: string): Promise<boolean> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { mostrarEspecialidadesTecnico: true } });
  return c?.mostrarEspecialidadesTecnico ?? true;
}

/** A OS com o formato dos tipos da emissão, o que a empresa configurou e quem esteve em cada visita: o mesmo que o PDF usa */
async function montar(os: OsParaRelatorio, rel: RelatorioRef | null, osId: string, empresaId: string) {
  const [c, presentes] = await Promise.all([configDaOs(osId, empresaId), quemAtendeuNaOs(osId, empresaId)]);
  const dados = montarRelatorioOs({ ...os, atividades: comTiposAplicados(os.atividades, c.tipos) }, rel, {
    especialidades: c.especialidades, config: c.config, higienizacaoPadrao: c.higienizacaoPadrao, presentes, modelo: c.modelo, materiais: c.materiais,
  });
  // Modelo sem assinatura: nenhuma sai, nem a do aceite (quem confirmou e quando continuam)
  if (c.modelo && !c.modelo.assinatura && dados.aceite) dados.aceite = { ...dados.aceite, assinatura: null };
  const rt = c.modelo?.exigeRt ? await revisaoRtDaOs(osId, empresaId) : null;
  if (rt?.situacao === "ASSINADO") dados.assinaturas.revisao = rt.assinatura;
  return { dados, config: c.config, rt };
}

const SELECT_REL = { numero: true, observacao: true, assinaturaUrl: true, assinadoPor: true, assinadoEm: true } as const;

/**
 * Versão interna (logado): OS da empresa da sessão + o relatório geral dela, se já existir. `fotos: "referencia"`
 * (DOC-23: a impressão interna e a página do aceite): as fotos vêm sem o arquivo e a página aponta cada uma para a rota
 * de foto dela.
 */
/** `cliente`: a prévia do que o cliente vê (sem os formulários privados); sem ele, a versão interna inteira */
export async function relatorioInterno(osId: string, empresaId: string, op: { fotos?: CargaFotos; atualizarResumo?: boolean } = {}) {
  if (op.atualizarResumo) await resumoEmDia(osId, empresaId);
  const carregada = await carregarOsParaRelatorio(osId, empresaId, op);
  if (!carregada) return null;
  // Relatório único (decisão do Edione, 21/12): o formulário Privado não entra no relatório para ninguém (continua na OS)
  const os = semFormulariosPrivados(carregada, await chavesPrivadas(osId, empresaId));
  const rel = await prisma.relatorioOs.findFirst({ where: { ordemServicoId: osId, empresaId, escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, select: SELECT_REL });
  return { empresaId, ...(await montar(os, rel, osId, empresaId)) };
}

/**
 * G3: o cliente abriu o relatório (aceite ou link): refaz o resumo da OS se ela mudou desde o último, esperando até
 * RESUMO_LIMITE_MS. Não deu: o relatório sai com o resumo do técnico (resumoParaRelatorio), nunca o velho.
 */
const RESUMO_LIMITE_MS = 12_000;
async function resumoEmDia(osId: string, empresaId: string) {
  try {
    // Importado aqui: o relatório interno, o PDF e as outras telas não carregam a IA
    const { atualizarResumoDaOs } = await import("@/lib/ia/resumo-os");
    await atualizarResumoDaOs(osId, empresaId, { origem: "link do cliente", limiteMs: RESUMO_LIMITE_MS });
  }
  catch (e) { console.error("[os-resumo-ia] falha ao conferir o resumo no link do cliente", e); }
}

/** Versão do cliente (link público): pelo token do relatório; a empresa vem do próprio relatório. Sem os formulários privados. */
export async function relatorioPorToken(token: string, op: { fotos?: CargaFotos; atualizarResumo?: boolean } = {}) {
  const rel = await prisma.relatorioOs.findUnique({ where: { tokenPublico: token }, select: { ...SELECT_REL, ordemServicoId: true, empresaId: true } });
  if (!rel) return null;
  if (op.atualizarResumo) await resumoEmDia(rel.ordemServicoId, rel.empresaId);
  const carregada = await carregarOsParaRelatorio(rel.ordemServicoId, rel.empresaId, op);
  if (!carregada) return null;
  const os = semFormulariosPrivados(carregada, await chavesPrivadas(rel.ordemServicoId, rel.empresaId));
  return { empresaId: rel.empresaId, osId: rel.ordemServicoId, ...(await montar(os, rel, rel.ordemServicoId, rel.empresaId)) };
}

/** A data mais cedo da lista (null quando não há nenhuma) */
export function primeiraData(datas: (Date | null | undefined)[]): Date | null {
  const validas = datas.filter((d): d is Date => d instanceof Date && !Number.isNaN(d.getTime()));
  return validas.length ? new Date(Math.min(...validas.map((d) => d.getTime()))) : null;
}
