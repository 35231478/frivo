/** Importar contracheques: o que a tela e o servidor trocam, e as frases. Sem Prisma */
export const MAX_BYTES_CONTRACHEQUES = 4 * 1024 * 1024;
export const MAX_ARQUIVOS_CONTRACHEQUES = 50;

export const MSG_SEM_TEXTO = "O PDF é uma imagem e não dá para ler. Peça ao contador o PDF gerado pelo sistema da folha.";
export const MSG_SEM_CONTRACHEQUE = "Nenhum contracheque reconhecido neste PDF. Envie a Folha Mensal do contador.";
export const MSG_FOLHA_FECHADA = "A folha deste mês já foi fechada. Reabra o mês para importar os contracheques.";
export const MSG_CONFERENCIA_MUDOU = "A folha mudou depois da conferência. Confira de novo.";
export const MSG_NENHUM_ESCOLHIDO = "Nenhum contracheque para importar.";

/** A escolha da tela por página ("arquivo:página"). `colaboradorId` vazio = não importar */
export interface EscolhaDaPagina { colaboradorId?: string; /** A página que não fecha entra mesmo assim */ mesmoAssim?: boolean }
export type Escolhas = Record<string, EscolhaDaPagina>;

export interface PaginaDaPrevia {
  chave: string;
  pagina: number;
  codigo: string;
  /** Como veio no arquivo */
  nome: string;
  cargo: string | null;
  colaboradorId: string | null;
  /** Os nomes parecidos, para a lista de escolha */
  parecidos: string[];
  /** Entra ao confirmar */
  entra: boolean;
  /** A pessoa disse para não importar */
  pulada: boolean;
  /** Por que a página não fecha */
  problemas: string[];
  /** Não entra sozinha, mas a pessoa pode mandar entrar */
  aceitaMesmoAssim: boolean;
  /** Não entra de jeito nenhum: o motivo */
  recusa: string | null;
  liquido: number | null;
  /** O valor da folha no Frivo sem o contracheque, sem os itens que o contador não conhece */
  frivo: number | null;
  /** O que o contador não sabe e soma ao líquido */
  somam: { nome: string; valor: number }[];
  /** O adiantamento de salário do Frivo que sai do líquido */
  adiantamento: number;
  aPagar: number | null;
  /** Salário, admissão e o mais que está diferente */
  diferencas: string[];
}
export interface PreviaContracheques {
  competencia: string;
  paginas: PaginaDaPrevia[];
  /** Quem a tela oferece: entra na folha deste mês */
  pessoas: { id: string; nome: string }[];
  /** CLT com salário no Frivo e sem contracheque */
  soNoFrivo: { id: string; nome: string; valor: number }[];
  /** Com contracheque de antes e fora deste arquivo */
  anteriores: { id: string; nome: string }[];
  /** Páginas sem contracheque (o resumo da folha, por exemplo) */
  semContracheque: number[];
  guias: { nome: string; antes: number; depois: number }[];
  resumo: { entram: number; perguntas: number; naoFecham: number; total: number };
}
