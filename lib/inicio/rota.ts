/**
 * O endereço da TELA INICIAL ("Início"): uma página do servidor que só decide para onde a pessoa vai
 * (lib/inicio/tela-inicial › resolverTelaInicial) e redireciona. Arquivo à parte, sem dependências, porque o
 * middleware (Edge) só precisa do endereço — a decisão mora no servidor, que lê a empresa e a preferência.
 */
export const ROTA_INICIO = "/inicio";
