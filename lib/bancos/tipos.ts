/**
 * A interface única de banco (docs/boletos/levantamento.md, PR 2). Todo banco que emite boleto pelo Frivo entra como
 * um adaptador com estas operações; a emissão, a conferência, o PDF, o link e o cancelamento só falam com o adaptador
 * do banco do boleto (`contas_receber.boleto_banco`; vazio = Inter, os boletos de antes).
 */
import type { IdBancoCobranca } from "@/lib/bancos/registro";
import type { Conferencia } from "@/lib/financeiro/boleto-situacao";

export interface PagadorBoleto {
  nome: string;
  cpfCnpj: string;
  tipoPessoa: "FISICA" | "JURIDICA";
  cep?: string; endereco?: string; numero?: string; bairro?: string; cidade?: string; uf?: string;
}

export interface DadosEmissao {
  /** Referência interna (o número da conta a receber) */
  seuNumero: string;
  valorNominal: number;
  /** AAAA-MM-DD */
  dataVencimento: string;
  mensagem?: string;
  descontoValor?: number;
  multaPercentual?: number;
  jurosPercentualMes?: number;
  pagador: PagadorBoleto;
}

export interface CodigosBoleto {
  nossoNumero: string | null;
  linhaDigitavel: string | null;
  codigoBarras: string | null;
  /** Pix do boleto (copia e cola); null quando o banco não deu */
  pixCopiaECola: string | null;
  /** O identificador do Pix do boleto; o banco que não informa deixa sem */
  txid?: string | null;
}

export interface BoletoEmitido extends CodigosBoleto {
  /** O identificador do boleto no banco (vai em contas_receber.boleto_id) */
  codigoSolicitacao: string;
}

/** A consulta do boleto no banco, já lida */
export interface LeituraBoleto {
  /** A situação como o banco escreve (maiúsculas; vazia = nenhuma) */
  situacaoBanco: string;
  /** O que a conta faz com ela */
  conferencia: Conferencia;
  codigos: CodigosBoleto;
  /** O dia do pagamento informado pelo banco (sem: a data de reserva de quem chamou) */
  dataPagamento: (reserva: Date) => Date;
  /** O que o banco recebeu de verdade (com juros ou desconto); null = não informou */
  valorRecebido: number | null;
}

export interface AdaptadorBanco {
  id: IdBancoCobranca;
  nome: string;
  /** A integração da empresa está ligada e completa (pode emitir e consultar) */
  ativo(empresaId: string): Promise<boolean>;
  /** Por que não emite agora (certificado vencido, por exemplo); null = pode */
  bloqueioDeEmissao(empresaId: string): Promise<string | null>;
  emitir(empresaId: string, d: DadosEmissao): Promise<BoletoEmitido>;
  /** A resposta crua do banco (para a leitura e o log) */
  consultar(empresaId: string, boletoId: string): Promise<unknown>;
  ler(consulta: unknown): LeituraBoleto;
  cancelar(empresaId: string, boletoId: string, motivo?: string): Promise<void>;
  alterarVencimento(empresaId: string, boletoId: string, vencimento: string): Promise<void>;
  /** O PDF do boleto como data URL (data:application/pdf;base64,...) */
  pdf(empresaId: string, boletoId: string): Promise<string>;
  /** A conta do Frivo em que o dinheiro do boleto entra; null = a da própria conta a receber */
  contaDeRecebimento(empresaId: string): Promise<string | null>;
  /** As empresas com a integração ligada (conferência agendada) */
  empresasLigadas(): Promise<string[]>;
}
