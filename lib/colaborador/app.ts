/**
 * O nome do app de quem trabalha em campo (docs/vocabulario.md, aprovado pelo Edione em 09/12/2026): "App do
 * colaborador". "Técnico" fica só como função da pessoa. Um nome só, para tela, aviso e histórico.
 */
export const NOME_APP = "app do colaborador";
export const TITULO_APP = "App do colaborador";

/** O rabicho do registro do histórico feito pelo app: "Foto adicionada: Antes (app do colaborador)" */
export const DO_APP = `(${NOME_APP})`;

/**
 * O rabicho como está gravado: os registros de antes de 09/12/2026 dizem "(app do técnico)" e ficam como estão
 * (nenhum dado muda); quem lê o histórico reconhece os dois.
 */
export const RABICHO_APP = /\s*\(app do (técnico|colaborador)\)\s*$/i;
