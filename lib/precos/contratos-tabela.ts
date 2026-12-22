/** Um contrato na seção "Contratos desta tabela" (lib/precos/contratos-tabela-server) */
export type ContratoDaTabela = {
  id: string; numero: string; ativo: boolean; cliente: string;
  /** A tabela em que o contrato está hoje (na busca: escolher aqui o tira de lá) */
  tabelaAtual: { id: string; nome: string } | null;
};

/** Quantos contratos a busca traz de cada vez; cheia, a lista avisa que há mais */
export const LIMITE_BUSCA_CONTRATOS = 30;
