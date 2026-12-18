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
  { tipo: "botao-sem-acao", rota: "/tecnico", detalhe: /^Frivo Técnico, Meu dia\b/, motivo: "o logotipo do app leva ao Meu dia: sem efeito quando a tela já é o Meu dia (previsto)", aceitoPor: "robô, 1ª rodada (18/12/2026)" },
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
