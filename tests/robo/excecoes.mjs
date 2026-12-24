// ROBÔ DE VARREDURA — achados JÁ CONHECIDOS E ACEITOS (tests/robo/README.md).
// Um achado que casa com uma exceção sai da lista principal e vai para a seção "Aceitos" do relatório, com o motivo.
// Toda exceção precisa de motivo e de quem aceitou. Campos (todos opcionais, menos motivo; os presentes têm de casar):
//   tipo     — o tipo do achado (checagens.mjs, TIPOS): "erro-console", "botao-sem-acao", "rolagem-horizontal"...
//   rota     — o padrão da rota ("/clientes/[id]") ou uma RegExp sobre ele
//   perfil   — "admin", "financeiro", "tecnico", "portal-admin", "portal-local", "publico"
//   tela     — "1440" ou "390"
//   detalhe  — RegExp sobre o texto do achado (para botão: o nome do botão)
/** @typedef {{ tipo?: string, rota?: string | RegExp, perfil?: string, tela?: string, detalhe?: RegExp, motivo: string, aceitoPor?: string }} Excecao */

/** @type {Excecao[]} */
export const EXCECOES = [
  { tipo: "nao-encontrada", rota: "/configuracoes/assinatura", detalhe: /P[áa]gina n[ãa]o encontrada/i, motivo: "Plano e faturamento só existe com a cobrança do Frivo ligada para a empresa; sem isso, a página responde não encontrada de propósito e o menu não mostra o link", aceitoPor: "robô, conferido no código (23/12/2026)" },
  { tipo: "botao-sem-acao", rota: "/tecnico", detalhe: /^Frivo Técnico, Meu dia\b/, motivo: "o logotipo do app leva ao Meu dia: sem efeito quando a tela já é o Meu dia (previsto)", aceitoPor: "robô, 1ª rodada (18/12/2026)" },
  // "Buscar pelo endereço" consulta ViaCEP e BrasilAPI (lib/nfse/municipio), que o robô bloqueia; sem resposta, a rota
  // devolve 404 com o motivo, e a tela o mostra ("Código IBGE não encontrado… ou digite o código"). O console registra o 404.
  { tipo: "requisicao-com-erro", rota: "/configuracoes/dados-fiscais", detalhe: /^GET \/api\/fiscal\/municipio → 404\b/, motivo: "a busca do código IBGE depende de ViaCEP/BrasilAPI, bloqueados pelo robô; o 404 vem com o motivo e a tela o mostra", aceitoPor: "robô, conferido no código (19/12/2026)" },
  { tipo: "erro-console", rota: "/configuracoes/dados-fiscais", detalhe: /status of 404 \(Not Found\)( \[\/api\/fiscal\/municipio\])? \(depois de um clique\)$/, motivo: "o mesmo 404 da busca do código IBGE (ViaCEP/BrasilAPI bloqueados pelo robô), registrado pelo navegador", aceitoPor: "robô, conferido no código (19/12/2026)" },
  // Notas fiscais › Dados fiscais › Série e numeração (components/fiscal/numeracao-nfse › carregar): o aviso vem do 409
  { tipo: "requisicao-com-erro", rota: /^\/(financeiro\/notas-fiscais$|configuracoes\/)/, detalhe: /^GET \/api\/fiscal\/numeracao → 409\b/, motivo: "sem a emissão de NFS-e configurada, a consulta da numeração responde 409 com o motivo, e a tela o mostra no lugar da lista (previsto)", aceitoPor: "robô, conferido no código (24/12/2026)" },
  { tipo: "erro-console", rota: /^\/(financeiro\/notas-fiscais$|configuracoes\/)/, detalhe: /status of 409 \(Conflict\) \[\/api\/fiscal\/numeracao\]/, motivo: "o mesmo 409 da numeração, registrado pelo navegador", aceitoPor: "robô, conferido no código (24/12/2026)" },
  // Competência › "Editar lançamento" de uma conta paga ou cancelada: abre a edição, que responde 409 com o motivo
  // ("Conta já paga não muda…") e o mostra; Voltar cai no detalhe (components/financeiro/competencia-view › editarLinha)
  { tipo: "requisicao-com-erro", rota: "/financeiro/competencia", detalhe: /^GET \/api\/contas-pagar\/[^/]+\/editar → 409\b/, motivo: "conta paga ou cancelada: o 409 traz o motivo (\"Conta já paga não muda\") e a edição o mostra (previsto)", aceitoPor: "robô, conferido no código (19/12/2026)" },
  // Exemplo (não ativo):
  // { tipo: "rolagem-horizontal", rota: /^\/financeiro\/relatorios\//, tela: "390", motivo: "relatórios largos: a gestão é só desktop (rolagem na tabela)", aceitoPor: "Edione, 18/12/2026" },
];

const casa = (valor, filtro) => filtro === undefined || (filtro instanceof RegExp ? filtro.test(valor ?? "") : filtro === valor);

/**
 * A exceção que aceita o achado, ou undefined.
 * @param {{ tipo: string, padrao: string, perfil: string, tela: string, detalhe?: string }} achado
 * @param {Excecao[]} [excecoes]
 * @returns {Excecao | undefined}
 */
export function excecaoDe(achado, excecoes = EXCECOES) {
  return excecoes.find((e) =>
    casa(achado.tipo, e.tipo) && casa(achado.padrao, e.rota) && casa(achado.perfil, e.perfil) && casa(achado.tela, e.tela) &&
    (e.detalhe === undefined || e.detalhe.test(achado.detalhe ?? "")));
}
