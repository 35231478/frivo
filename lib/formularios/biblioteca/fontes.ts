/**
 * As fontes da biblioteca. Só entra documento público que foi aberto e lido (23/12/2026). Uma faixa sem fonte aqui
 * não entra em modelo nenhum (tests/unit/formularios-biblioteca.test.ts confere).
 */
export const FONTES = {
  INSS_2026: {
    titulo: "INSS, Plano e rotinas de manutenções preventivas (split, piso-teto e cassete), TR-Maranhão 02/2026, Anexo XIII",
    url: "https://www.gov.br/inss/pt-br/centrais-de-conteudo/publicacoes/contratos-e-licitacoes/superintendencia-regional-nordeste/PlanoManutenoPreventivaSEIn24737607020.pdf",
  },
  INSS_PMOC: {
    titulo: "INSS, PMOC publicado no processo SEI 35663.000221/2019-87 (condicionadores, dutos, casa de máquinas, torre e bombas)",
    url: "https://www.gov.br/inss/pt-br/centrais-de-conteudo/publicacoes/contratos-e-licitacoes/superintendencia-regional-sudeste-iii-rio-de-janeiro/sei-35663-000221-2019-87/sei35663-000221201987_00035.pdf",
  },
  CGU_2023: {
    titulo: "CGU, Procedimentos e rotinas de manutenção (chiller, fan coil, bombas e torre), Pregão 2/2023",
    url: "https://www.gov.br/cgu/pt-br/acesso-a-informacao/licitacoes-e-contratos/licitacoes/pregao/2023/pregao-eletronico-ndeg-2-2023/11-11-1-5-apendice-do-anexo-i-2013-procedimentos-e-rotinas-de-manutencao.pdf",
  },
  MS_REDE_FRIO: {
    titulo: "Ministério da Saúde, Manual de manutenção de equipamentos da rede de frio (2007), câmara frigorífica",
    url: "https://www.gov.br/saude/pt-br/vacinacao/manuais/manual_manutencao_equipamentos_rede_frio.pdf",
  },
  MMA_SPLIT: {
    titulo: "Ministério do Meio Ambiente, Boas práticas em ar condicionado do tipo janela e mini-split (2017)",
    url: "https://www.gov.br/mma/pt-br/composicao/smc/dpmi/ozonio/repositorio/publicacoes/treinamento-e-capacitao-para-boas-prticas-em-sistemas-de-ar-condicionado-do-tipo-janela-e-mini-split.pdf",
  },
} as const satisfies Record<string, { titulo: string; url: string }>;

export type FonteId = keyof typeof FONTES;
