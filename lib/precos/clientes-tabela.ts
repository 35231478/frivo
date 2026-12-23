/** Um cliente na tela "Clientes desta tabela" (lib/precos/clientes-tabela-server) */
export type ClienteDaTabela = {
  id: string; nome: string; nomeFantasia: string | null; cpfCnpj: string | null; ativo: boolean;
  /** A tabela em que o cliente está hoje (na busca: escolher aqui o tira de lá) */
  tabelaAtual: { id: string; nome: string } | null;
};

/** A lista mudou desde que carregou (a ordem não conta) */
export const assinaturaClientes = (cs: { id: string }[]) => cs.map((c) => c.id).sort().join(",");

/** Quantos clientes a busca da tabela devolve por vez (a tela avisa quando chega nele) */
export const LIMITE_BUSCA_CLIENTES = 30;
