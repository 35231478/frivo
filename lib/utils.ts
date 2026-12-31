import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { documentoComLetras } from "@/lib/documento";
import { chaveDiaCivil, ehDiaCivil, relogioBR } from "@/lib/fuso";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Data/hora SEMPRE no relógio de Brasília, qualquer que seja o fuso de quem roda (servidor em UTC,
 * navegador em qualquer país). Dia civil gravado (meia-noite UTC: vencimento, validade…) mostra o
 * próprio dia, nunca a véspera. Ver lib/fuso.ts.
 */
export function formatarData(data: Date | string | null | undefined, mascara = "dd/MM/yyyy"): string {
  if (!data) return "—";
  const d = new Date(data);
  if (Number.isNaN(d.getTime())) return "—";
  return format(relogioBR(d), mascara, { locale: ptBR });
}

/**
 * Data/hora de uma coluna que é SEMPRE um instante (a visita agendada, a sessão da licitação). A meia-noite UTC aqui é
 * 21:00 da véspera em Brasília, e não um dia sem hora: vale para o que foi gravado antes de `instanteBR` marcar as 21:00.
 */
export function formatarInstante(data: Date | string | null | undefined, mascara = "dd/MM/yyyy"): string {
  if (!data) return "—";
  const d = new Date(data);
  return formatarData(ehDiaCivil(d) ? new Date(d.getTime() + 1) : d, mascara);
}

export function formatarDataHora(data: Date | string | null | undefined): string {
  return formatarData(data, "dd/MM/yyyy 'às' HH:mm");
}

// Um formatador só: montar um a cada valor custava, no celular simples, ~170 ms numa lista de lançamentos
const MOEDA = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarMoeda(valor: number | null | undefined): string {
  if (valor == null) return "—";
  // Abaixo de meio centavo é zero: "-R$ 0,00" (total de saída zerado, resto de arredondamento) vira "R$ 0,00".
  return MOEDA.format(Math.abs(valor) < 0.005 ? 0 : valor);
}

export function formatarCpfCnpj(valor: string | null | undefined): string {
  const comLetras = documentoComLetras(valor);
  if (comLetras) return comLetras;
  // CPF/CNPJ não é obrigatório no cadastro (tela única, 22/12): sem documento, nada
  const numeros = (valor ?? "").replace(/\D/g, "");
  if (!numeros) return "";
  if (numeros.length === 11) {
    return numeros.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  }
  return numeros.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
}

export function formatarTelefone(valor: string): string {
  const numeros = valor.replace(/\D/g, "");
  if (numeros.length === 11) {
    return numeros.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
  }
  return numeros.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
}

export const MESES_PT = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export function nomeMes(mes: number | null | undefined): string {
  if (mes == null || mes < 1 || mes > 12) return "—";
  return MESES_PT[mes - 1];
}

export function sanitizarNumero(valor: string | null | undefined): string {
  return (valor ?? "").replace(/\D/g, "");
}

// Iniciais a partir do nome (1 ou 2 letras maiúsculas)
export function iniciais(nome: string | null | undefined): string {
  // Só palavras com letra ou número, sem a pontuação da frente: "Diego Silva (apelido)" → "DA", não "D("
  const partes = (nome ?? "").trim().split(/\s+/).map((p) => p.replace(/^[^\p{L}\p{N}]+/u, "")).filter(Boolean);
  if (partes.length === 0) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

// Avatares (sistema de design): tons da identidade, sem cor de status (verde/vermelho têm função).
// Cada item traz fundo E texto; o nome sempre escolhe o mesmo tom.
export const CORES_AVATAR = [
  "bg-acento-claro text-acento-hover", "bg-acento text-white", "bg-previsto-claro text-previsto-texto",
];

// Cor consistente para o mesmo nome (hash simples da string)
export function corAvatar(nome: string | null | undefined): string {
  const s = nome ?? "";
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
  return CORES_AVATAR[Math.abs(hash) % CORES_AVATAR.length];
}

/** Sem número que o WhatsApp aceite (vazio ou sem DDD), abre com a mensagem pronta para a pessoa escolher o contato */
export function whatsappLink(telefone: string | null | undefined, mensagem: string): string {
  // O 0 da frente é de discagem ("062 ..."): com ele o número não existe no WhatsApp
  const num = sanitizarNumero(telefone).replace(/^0+/, "");
  if (num.length < 10) return `https://wa.me/?text=${encodeURIComponent(mensagem)}`;
  const comDdi = num.length >= 12 ? num : `55${num}`;
  return `https://wa.me/${comDdi}?text=${encodeURIComponent(mensagem)}`;
}

export const LABELS_STATUS_OS: Record<string, string> = {
  ABERTA: "Aberta",
  AGUARDANDO_ATENDIMENTO: "Aguardando Atendimento",
  AGENDADA: "Agendada",
  EM_ANDAMENTO: "Em Andamento",
  PAUSADA: "Pausada",
  AGUARDANDO_PECA: "Aguardando Peça",
  CONCLUIDA: "Concluída",
  CANCELADA: "Cancelada",
};

export const LABELS_PRIORIDADE: Record<string, string> = {
  BAIXA: "Baixa",
  NORMAL: "Normal",
  ALTA: "Alta",
  URGENTE: "Urgente",
  CRITICO: "Crítico",
};

export const LABELS_ORIGEM_OS: Record<string, string> = {
  MANUAL: "Manual",
  RECORRENTE: "Recorrente",
  PORTAL_CLIENTE: "Portal do Cliente",
  WHATSAPP: "WhatsApp",
};

export const PERMISSOES_PORTAL = [
  { chave: "verOS", label: "Ver histórico de OS" },
  { chave: "abrirChamados", label: "Abrir chamados" },
  { chave: "verDocumentos", label: "Ver documentos (PMOC, ART, contratos)" },
  { chave: "verEquipamentos", label: "Ver equipamentos" },
  { chave: "verFinanceiro", label: "Ver financeiro" },
  { chave: "verBoletos", label: "Ver e baixar boletos" },
  { chave: "aprovarMedicoes", label: "Aprovar faturas" },
  { chave: "verValores", label: "Ver valores financeiros" },
  // PC-2: o comprador vê o que aguarda o pedido de compra e anexa o pedido (o "Contato de compras" da ficha já vê)
  { chave: "enviarPedidoCompra", label: "Enviar pedido de compra" },
] as const;

export type PermissaoPortal = (typeof PERMISSOES_PORTAL)[number]["chave"];

export const LABELS_TIPO_SERVICO: Record<string, string> = {
  INSTALACAO: "Instalação",
  MANUTENCAO_PREVENTIVA: "Manutenção Preventiva",
  MANUTENCAO_CORRETIVA: "Manutenção Corretiva",
  LIMPEZA: "Limpeza",
  RECARGA_GAS: "Recarga de fluido refrigerante",
  VISITA_TECNICA: "Visita Técnica",
  GARANTIA: "Garantia",
  ORCAMENTO: "Orçamento",
  DESMONTAGEM: "Desmontagem",
  OUTRO: "Outro",
};

export const LABELS_TIPO_EQUIPAMENTO: Record<string, string> = {
  AR_CONDICIONADO_SPLIT: "Split Hi-Wall (parede)",
  AR_CONDICIONADO_JANELA: "Ar-cond. Janela",
  AR_CONDICIONADO_CENTRAL: "Ar-cond. Central",
  AR_CONDICIONADO_PORTATIL: "Ar-cond. Portátil",
  CHILLER: "Chiller",
  TORRE_RESFRIAMENTO: "Torre de Resfriamento",
  CAMARA_FRIA: "Câmara Fria/Refrigeração",
  CAMARA_CLIMATIZADA: "Câmara Climatizada",
  REFRIGERADOR_COMERCIAL: "Refrigerador Comercial",
  CONGELADOR_COMERCIAL: "Congelador Comercial",
  VRF: "VRF/VRV",
  FANCOIL: "Fancoil",
  CONDENSADORA: "Condensadora",
  EVAPORADORA: "Evaporadora",
  OUTRO: "Outro",
  PISO_TETO: "Piso-Teto",
  CASSETE: "Cassete",
  SELF_CONTAINED: "Self-Contained",
};

export const LABELS_SEGMENTO: Record<string, string> = {
  INDUSTRIA: "Indústria",
  COMERCIO: "Comércio",
  SAUDE: "Saúde",
  EDUCACAO: "Educação",
  HOTELARIA: "Hotelaria",
  ALIMENTACAO: "Alimentação",
  CORPORATIVO: "Corporativo",
  RESIDENCIAL: "Residencial",
  OUTRO: "Outro",
};

export const LABELS_ORIGEM: Record<string, string> = {
  INDICACAO: "Indicação",
  GOOGLE: "Google",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  LINKEDIN: "LinkedIn",
  PROSPECCAO_ATIVA: "Prospecção Ativa",
  SITE: "Site",
  OUTRO: "Outro",
};

export const LABELS_STATUS_FINANCEIRO: Record<string, string> = {
  ADIMPLENTE: "Adimplente",
  INADIMPLENTE: "Inadimplente",
  EM_NEGOCIACAO: "Em Negociação",
  AGUARDANDO_VENCIMENTO: "Aguard. Vencimento",
};

export const COR_STATUS_FINANCEIRO: Record<string, string> = {
  ADIMPLENTE: "bg-success-50 text-success-700",
  INADIMPLENTE: "bg-atrasado-claro text-atrasado-texto",
  EM_NEGOCIACAO: "bg-atencao-claro text-atencao-texto",
  AGUARDANDO_VENCIMENTO: "bg-atencao-claro text-atencao-texto",
};

export const LABELS_TIPO_CONTATO: Record<string, string> = {
  FINANCEIRO: "Financeiro",
  OPERACIONAL: "Operacional / Chamados",
  TECNICO: "Técnico",
  DIRETORIA: "Diretoria",
  CONTRATUAL: "Contratual",
  OUTRO: "Outro",
};

// Tipos de contato usados na aba "Comunicação" (roteamento de e-mails por área).
export const TIPOS_COMUNICACAO = ["OPERACIONAL", "FINANCEIRO", "CONTRATUAL"] as const;
export type TipoComunicacao = (typeof TIPOS_COMUNICACAO)[number];

export const LABELS_TIPO_COMUNICACAO: Record<TipoComunicacao, string> = {
  OPERACIONAL: "Operacional",
  FINANCEIRO: "Financeiro",
  CONTRATUAL: "Contratual",
};

// Preferências de comunicação (aba Comunicação do cliente): seções e canais.
export const LABELS_CANAL_COMUNICACAO: Record<string, string> = {
  EMAIL: "E-mail",
  WHATSAPP: "WhatsApp",
  AMBOS: "Ambos",
};

export const SECOES_COMUNICACAO = [
  {
    tipo: "ORDENS",
    titulo: "Ordens de Serviço e Agendamentos",
    descricao: "Recebem notificações de OS, agendamentos, PMOC e relatórios de serviço.",
  },
  {
    tipo: "ORCAMENTOS",
    titulo: "Orçamentos",
    descricao: "Recebem orçamentos e propostas.",
  },
  {
    tipo: "FINANCEIRO",
    titulo: "Notas Fiscais e Boletos",
    descricao: "Recebem notas, faturas, boletos, cobranças, lembretes de vencimento e cartas de reajuste.",
  },
] as const;

// Cores dos badges por tipo de contato (cobre todos os valores de TipoContato).
export const COR_TIPO_CONTATO: Record<string, string> = {
  // Categoria (não é status): neutro, com o acento só no que é operacional
  OPERACIONAL: "bg-acento-claro text-acento-hover",
  FINANCEIRO: "bg-previsto-claro text-previsto-texto",
  CONTRATUAL: "bg-previsto-claro text-previsto-texto",
  TECNICO: "bg-previsto-claro text-previsto-texto",
  DIRETORIA: "bg-previsto-claro text-previsto-texto",
  OUTRO: "bg-previsto-claro text-previsto-texto",
};

export const LABELS_TIPO_INTERACAO: Record<string, string> = {
  LIGACAO: "Ligação",
  VISITA: "Visita",
  EMAIL: "E-mail",
  WHATSAPP: "WhatsApp",
  REUNIAO: "Reunião",
};

export const LABELS_STATUS_ORCAMENTO: Record<string, string> = {
  RASCUNHO: "Rascunho",
  ENVIADO: "Enviado",
  APROVADO: "Aprovado",
  REPROVADO: "Recusado",
  CANCELADO: "Cancelado",
  CONVERTIDA: "Convertida",
};

export const CLASSE_STATUS_ORCAMENTO: Record<string, string> = {
  RASCUNHO: "badge-orc-rascunho",
  ENVIADO: "badge-orc-enviado",
  APROVADO: "badge-orc-aprovado",
  REPROVADO: "badge-orc-reprovado",
  CANCELADO: "badge-orc-cancelado",
  CONVERTIDA: "badge-base bg-primary-50 text-primary-700",
};

export const LABELS_TIPO_ORCAMENTO: Record<string, string> = {
  COMUM: "Orçamento",
  PROPOSTA_CONTRATO: "Proposta de Contrato",
};

export const CLASSE_TIPO_ORCAMENTO: Record<string, string> = {
  COMUM: "badge-base bg-primary-50 text-primary-700",
  PROPOSTA_CONTRATO: "badge-base bg-success-50 text-success-700",
};

/** Variáveis disponíveis no termo de referência da proposta de contrato. */
export const VARIAVEIS_TERMO = [
  "{{cliente_nome}}",
  "{{valor_mensal}}",
  "{{vigencia}}",
  "{{frequencia}}",
  "{{data_inicio}}",
  "{{responsavel_tecnico}}",
  "{{art_numero}}",
] as const;

/**
 * Calcula a data fim somando `meses` à data de início — MENOS um dia (CO4):
 * 12 meses a partir de 01/01 terminam em 31/12, e a cobrança é de 12 competências,
 * não 13 (o aniversário é o primeiro dia FORA da vigência).
 */
export function calcularDataFimContrato(inicio: Date | string | null | undefined, meses: number | null | undefined): Date | null {
  if (!inicio || !meses) return null;
  const d = new Date(inicio);
  if (isNaN(d.getTime())) return null;
  // Dia civil: soma meses no dia GRAVADO (sem fuso) e volta um dia
  const [a, m, dia] = chaveDiaCivil(d).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + meses, dia - 1));
}

export const LABELS_TIPO_DESCONTO: Record<string, string> = {
  VALOR: "R$",
  PERCENTUAL: "%",
};

// ─────────────────────────────────────────────
// FINANCEIRO
// ─────────────────────────────────────────────

export const LABELS_PERFIL_FATURAMENTO: Record<string, string> = {
  COM_APROVACAO: "Com aprovação (licitação/corporativo)",
  AUTOMATICO: "Automático (privado simples)",
  FATURA_UNICA: "Fatura única (agrupa tudo)",
};

export const LABELS_TIPO_MEDICAO: Record<string, string> = {
  MENSAL_FIXO: "Mensal fixo",
  ADICIONAL: "Adicional",
  FATURA_UNICA: "Fatura única",
};

export const LABELS_STATUS_MEDICAO: Record<string, string> = {
  RASCUNHO: "Rascunho",
  AGUARDANDO_APROVACAO: "Aguardando aprovação",
  APROVADA: "Aprovada",
  // Pedido do cliente (lib/pedido-cliente): o "PC" da fatura é o pedido do cliente
  AGUARDANDO_PC: "Aguardando pedido",
  PC_RECEBIDO: "Pedido recebido",
  NF_EMITIDA: "NF emitida",
  BOLETO_GERADO: "Boleto gerado",
  PAGO: "Pago",
  CANCELADA: "Cancelada",
};

export const CLASSE_STATUS_MEDICAO: Record<string, string> = {
  RASCUNHO: "badge-med-rascunho",
  AGUARDANDO_APROVACAO: "badge-med-aguardando",
  APROVADA: "badge-med-aprovada",
  AGUARDANDO_PC: "badge-med-aguardando-pc",
  PC_RECEBIDO: "badge-med-pc",
  NF_EMITIDA: "badge-med-nf",
  BOLETO_GERADO: "badge-med-boleto",
  PAGO: "badge-med-pago",
  CANCELADA: "badge-med-cancelada",
};

export const LABELS_STATUS_CONTA_RECEBER: Record<string, string> = {
  PREVISTO: "Previsto",
  A_RECEBER: "Em aberto",
  RECEBIDO: "Recebido",
  CANCELADO: "Cancelado",
  ATRASADO: "Atrasado",
  PARCELADO: "Parcelado",
  PERDA: "Perda",
  RENEGOCIADO: "Renegociada",
};

export const CLASSE_STATUS_CONTA_RECEBER: Record<string, string> = {
  PREVISTO: "badge-base bg-surface-linha text-ink-muted",
  A_RECEBER: "badge-base bg-primary-50 text-primary-700",
  RECEBIDO: "badge-base bg-success-50 text-success-700",
  CANCELADO: "badge-base bg-surface-linha text-ink-muted",
  ATRASADO: "badge-base bg-atrasado-claro text-atrasado-texto",
  PARCELADO: "badge-base bg-acento-claro text-acento",
  PERDA: "badge-base bg-ink/10 text-ink",
  RENEGOCIADO: "badge-base bg-acento-claro text-acento",
};

export const LABELS_FORMA_PAGAMENTO: Record<string, string> = {
  BOLETO: "Boleto",
  PIX: "PIX",
  TRANSFERENCIA: "Transferência",
  DINHEIRO: "Dinheiro",
  CARTAO: "Cartão",
  CHEQUE: "Cheque",
};

// ─────────────────────────────────────────────
// PRAZOS / SLA E COMPRAS
// ─────────────────────────────────────────────

export const LABELS_RESPONSAVEL_PRAZO: Record<string, string> = {
  COMPRADOR: "Comprador",
  GESTOR: "Gestor",
  TECNICO: "Técnico",
  CLIENTE: "Cliente",
};

export const LABELS_CANAL_NOTIFICACAO: Record<string, string> = {
  WHATSAPP: "WhatsApp",
  EMAIL: "E-mail",
  SISTEMA: "Sem aviso",
};

export const LABELS_STATUS_OS_PRAZO: Record<string, string> = {
  ATIVO: "Ativo",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
  ATRASADO: "Atrasado",
};

export const LABELS_STATUS_PRAZO_ETAPA: Record<string, string> = {
  PENDENTE: "Pendente",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDA: "Concluída",
  ATRASADA: "Atrasada",
};

export const LABELS_TIPO_TABELA_PRECO: Record<string, string> = {
  PADRAO: "Padrão",
  CONTRATO: "Contrato",
  PERSONALIZADA: "Personalizada",
};

export const LABELS_TIPO_PRECO_TABELA: Record<string, string> = {
  VALOR_FIXO: "Valor fixo",
  DESCONTO_PERCENTUAL: "Desconto percentual",
};

// ── OS recorrente / Relatórios ──

export const LABELS_PERIODICIDADE: Record<string, string> = {
  SEMANAL: "Semanal",
  QUINZENAL: "Quinzenal",
  MENSAL: "Mensal",
  BIMESTRAL: "Bimestral",
  TRIMESTRAL: "Trimestral",
  SEMESTRAL: "Semestral",
  ANUAL: "Anual",
};

// Frequências válidas para recorrência de OS
export const FREQUENCIAS_RECORRENCIA = ["MENSAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL"] as const;

export const LABELS_TRATAMENTO_FIM_SEMANA: Record<string, string> = {
  MANTER: "Manter na data original",
  ADIANTAR: "Adiantar para o dia útil anterior",
  POSTERGAR: "Postergar para o próximo dia útil",
};

// ── Contratos ──
export const LABELS_TIPO_CONTRATO: Record<string, string> = {
  MANUTENCAO_PREVENTIVA: "Manutenção Preventiva",
  MANUTENCAO_CORRETIVA: "Manutenção Corretiva",
  MANUTENCAO_COMPLETA: "Manutenção Completa",
  INSTALACAO: "Instalação",
  LOCACAO: "Locação",
  ASSISTENCIA_TECNICA: "Assistência Técnica",
};

export const LABELS_STATUS_CONTRATO: Record<string, string> = {
  ATIVO: "Ativo",
  SUSPENSO: "Suspenso",
  ENCERRADO: "Encerrado",
  CANCELADO: "Cancelado",
  VENCIDO: "Vencido",
  AGUARDANDO_ASSINATURA: "Aguardando Assinatura",
  EM_RENOVACAO: "Em renovação",
};

export const COR_STATUS_CONTRATO: Record<string, string> = {
  ATIVO: "bg-success-50 text-success-700",
  SUSPENSO: "bg-atencao-claro text-atencao-texto",
  ENCERRADO: "bg-surface-linha text-ink-muted",
  CANCELADO: "bg-atrasado-claro text-atrasado-texto",
  VENCIDO: "bg-atrasado-claro text-atrasado-texto",
  AGUARDANDO_ASSINATURA: "bg-surface-linha text-ink-muted",
  EM_RENOVACAO: "bg-acento-claro text-acento-hover",
};

// Status oferecidos no formulário/gerenciamento de contrato (subconjunto do enum).
export const STATUS_CONTRATO_FORM = ["ATIVO", "SUSPENSO", "EM_RENOVACAO", "ENCERRADO", "CANCELADO"] as const;

// Ajuste de fins de semana/feriados para o vencimento da parcela.
export const LABELS_AJUSTE_FIM_SEMANA: Record<string, string> = {
  ADIANTAR: "Antecipar para dia útil anterior",
  POSTERGAR: "Postergar para próximo dia útil",
  MANTER: "Manter data original",
};

export const LABELS_TIPO_VENCIMENTO: Record<string, string> = {
  DIAS_APOS_FATURAMENTO: "Dias após o faturamento",
  DIA_FIXO_MES: "Dia fixo do mês",
};

export const LABELS_INDICE_REAJUSTE: Record<string, string> = {
  IPCA: "IPCA",
  IGPM: "IGP-M",
  INPC: "INPC",
  PERCENTUAL_FIXO: "Percentual fixo",
};

export const LABELS_MES: Record<number, string> = {
  1: "Janeiro", 2: "Fevereiro", 3: "Março", 4: "Abril", 5: "Maio", 6: "Junho",
  7: "Julho", 8: "Agosto", 9: "Setembro", 10: "Outubro", 11: "Novembro", 12: "Dezembro",
};

export const LABELS_TIPO_RELATORIO: Record<string, string> = {
  PMOC: "PMOC",
  MANUTENCAO: "Relatório de Manutenção",
  MEDICAO: "Fatura",
};

export const TITULO_RELATORIO: Record<string, string> = {
  PMOC: "RELATÓRIO DE MANUTENÇÃO DO PMOC",
  MANUTENCAO: "RELATÓRIO DE MANUTENÇÃO",
  MEDICAO: "RELATÓRIO DE FATURAMENTO",
};

export const LABELS_STATUS_RELATORIO: Record<string, string> = {
  RASCUNHO: "Rascunho",
  ENVIADO: "Enviado",
  APROVADO: "Aprovado",
  REPROVADO: "Reprovado",
};

export const CLASSE_STATUS_RELATORIO: Record<string, string> = {
  RASCUNHO: "badge-base bg-surface-linha text-ink-muted",
  ENVIADO: "badge-base bg-primary-50 text-primary-700",
  APROVADO: "badge-base bg-success-50 text-success-700",
  REPROVADO: "badge-base bg-atrasado-claro text-atrasado-texto",
};

/** Substitui variáveis {{nome}} em um template de mensagem. */
export function aplicarVariaveis(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, chave) => vars[chave] ?? "");
}

/** Formata uma duração em horas como texto legível (ex.: 30min, 4h, 2d). */
export function formatarPrazoHoras(horas: number): string {
  if (horas < 1) return `${Math.round(horas * 60)}min`;
  if (horas % 24 === 0) return `${horas / 24}d`;
  if (horas < 24) return `${horas}h`;
  const dias = Math.floor(horas / 24);
  const resto = horas % 24;
  return resto ? `${dias}d ${resto}h` : `${dias}d`;
}

/**
 * UX-8 (G3): ordenação NATURAL em pt-BR — "Sala 2" antes de "Sala 10", "Academia 19" antes de
 * "Academia 103" (o localeCompare puro ordena como texto e embaralha números).
 */
export const comparaNatural = (a: string | null | undefined, b: string | null | undefined): number =>
  (a ?? "").localeCompare(b ?? "", "pt-BR", { numeric: true, sensitivity: "base" });
