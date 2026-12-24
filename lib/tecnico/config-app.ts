/**
 * App do colaborador (modo técnico): as permissões/autorizações do app, por empresa.
 * Este módulo é PURO (sem Prisma) — serve ao servidor (carrega de Configuracao) e ao app
 * (tipo + padrões), e trafega nas props da página do técnico (offline-first).
 *
 * Os padrões aqui espelham os @default do schema (prisma/schema.prisma, model Configuracao):
 * esconder valores, marca d'água (com o identificador da OS) e um dispositivo já vêm LIGADOS.
 */

import { ALERTA_HORAS_PADRAO, limiteHoras } from "@/lib/tecnico/andamento";
import { FOTOS_GERAIS_PADRAO, limiteFotosGerais } from "@/lib/tecnico/fotos-gerais";
import { RAIO_CHEGADA_PADRAO, limiteRaioChegada } from "@/lib/tecnico/chegada-gps";

import { lerRegrasApp, REGRAS_PADRAO, type RegrasApp } from "@/lib/push/regras-app";
import { lerReembolsoConfig, type ReembolsoConfig } from "@/lib/reembolso/config";
import { modoSimultaneas, SIMULTANEAS_PADRAO, type ModoSimultaneas } from "@/lib/tecnico/simultaneas";
import { lerRegrasPrimeiroAcesso, regrasNoPadrao, type RegrasPrimeiroAcesso } from "@/lib/tecnico/primeiro-acesso";
import { LOCAIS_EXTERNA_PADRAO, lerLocaisExterna, locaisNoPadrao } from "@/lib/tecnico/unidade-externa";
import { MODO_CORRECAO_PADRAO, modoCorrecao, type ModoCorrecao } from "@/lib/equipamento/alteracoes-campo";
import { lerRegrasSituacao, regrasSituacaoNoPadrao, type RegrasSituacao } from "@/lib/tecnico/regras-situacao";

/**
 * REEMBOLSO — a parte da política das despesas de campo que o app usa ao lançar: o limite por categoria (só avisa),
 * "exige OS" e "exige foto" (o app bloqueia; o servidor confere de novo). Vem de `configuracoes.reembolso_config`;
 * nula = o padrão (sem limites, sem exigir OS, foto obrigatória — como sempre foi). Não é editada pela tela do App do
 * colaborador (vai por Financeiro › Despesas de campo).
 */
export type PoliticaDespesasApp = Pick<ReembolsoConfig, "limites" | "exigeOs" | "exigeFoto">;
export function politicaDoApp(json: unknown): PoliticaDespesasApp {
  const c = lerReembolsoConfig(json);
  return { limites: c.limites, exigeOs: c.exigeOs, exigeFoto: c.exigeFoto };
}

export interface ConfigApp {
  /** Mostra nome/endereço/descrição do cliente no app */
  exibirDadosCliente: boolean;
  /**
   * Os contatos do cliente (telefone, e-mail, WhatsApp) no app. App de campo, item 2 (Edione, 19/12): SEMPRE
   * desligado — o técnico não vê o número nem o e-mail do cliente, e a API do app não os manda. O escritório
   * continua vendo. No futuro volta pelo chat do Frivo integrado ao WhatsApp da empresa (só o nome do contato).
   */
  exibirContatosCliente: false;
  /** Esconde qualquer valor de produtos/serviços no app */
  esconderValores: boolean;
  /** Carimba as fotos com marca d'água (data/hora sempre) */
  marcaDagua: boolean;
  /** Marca d'água inclui o identificador da OS */
  marcaDaguaOs: boolean;
  /** Marca d'água inclui o endereço da OS */
  marcaDaguaEndereco: boolean;
  /** Marca d'água inclui as coordenadas (GPS do aparelho) */
  marcaDaguaCoordenadas: boolean;
  /** Exige localização ativa (GPS) para usar o app. P-01: só vale no "Acompanhar no mapa" (lib/tecnico/localizacao-modo) */
  exigirLocalizacao: boolean;
  /** Foto somente pela câmera (bloqueia a galeria) */
  fotoSomenteCamera: boolean;
  /** T2: quantas fotos GERAIS (sem equipamento) o app envia por OS; as do equipamento não contam */
  fotosGeraisLimite: number;
  /** Exige preencher o campo de conclusão (resumo) para concluir */
  conclusaoObrigatoria: boolean;
  /** Apenas um dispositivo ativo por colaborador */
  umDispositivo: boolean;
  /** O técnico pode cadastrar equipamento em campo (desligado: o botão nem aparece e o servidor recusa) */
  cadastrarEquipamento: boolean;
  /** T5: o técnico desvincula da OS o equipamento vinculado em campo (desligado: a ação some e o servidor recusa) */
  desvincularEquipamento: boolean;
  /**
   * P-08: o "Atendimento anterior" procura também em outras OS da mesma unidade (últimos 90 dias, com algum dos mesmos
   * equipamentos) quando a OS não tem anterior própria. Desligado: só a mesma OS, como antes
   */
  anteriorOutrasOs: boolean;
  /**
   * A24/A30: "O técnico corrige dados do equipamento" (lib/equipamento/alteracoes-campo): com conferência do escritório
   * (padrão de fábrica), só sugere ou não (o app não oferece e o servidor recusa)
   */
  corrigirEquipamento: ModoCorrecao;
  /** O técnico avisa o cliente ("A caminho" / "Cheguei"); desligado: os botões não aparecem e nada é enviado */
  avisarCliente: boolean;
  /** "O que levar": mostra os materiais previstos das OS (por OS e somados por dia); desligado, nem saem do servidor */
  oQueLevar: boolean;
  /**
   * Rastrear a localização dos técnicos (Operações › Mapa). DESLIGADO por padrão (dado sensível, LGPD):
   * desligado, o app não captura nem envia posição e o servidor recusa o que chegar
   */
  rastrearLocalizacao: boolean;
  /**
   * Chegada pelo GPS: o raio (m) em que o app pergunta "Chegou a <unidade>?". P-01: com o rastrear desligado (ou sem o
   * Mapa), raio maior que zero é a escolha "Só na chegada" (lib/tecnico/localizacao-modo).
   * 0 = sem a pergunta; 30 a 1000 (lib/tecnico/chegada-gps). Padrão de fábrica 150
   */
  raioChegadaM: number;
  /** Atividade esquecida em andamento: depois de quantas horas o app avisa o técnico e o sino avisa o gestor (1 a 24) */
  alertaAndamentoHoras: number;
  /** O colaborador lança despesas de campo pelo app (foto do cupom; o escritório aprova). Desligado: o botão some e o servidor recusa */
  lancarDespesas: boolean;
  /**
   * A9: com duas pessoas ou mais na atividade, o app pergunta uma vez "Quem está com você hoje?" (a equipe já marcada) e
   * as horas valem para os presentes. Desligado: a pergunta some e contam todos os da atividade, como antes
   */
  perguntarPresentes: boolean;
  /** Assumir visita (24/12): o técnico assume, pelo app, a visita de hoje ainda não iniciada de um colega da mesma equipe */
  assumirVisita: boolean;
  /** OS simultâneas (lib/tecnico/simultaneas): uma por vez, mais de uma só no mesmo local (padrão) ou sem restrição */
  osSimultaneas: ModoSimultaneas;
  /** Notificações do colaborador definidas pela gestão: por aviso, Obrigatório / Opcional / Desligado (lib/push/regras-app) */
  pushRegras: RegrasApp;
  /**
   * A13 (segunda rodada, item 6): o primeiro acesso guiado — liga/desliga e, por item, Obrigatório / Recomendado /
   * Desligado, e o texto próprio da empresa na ciência da LGPD (lib/tecnico/primeiro-acesso)
   */
  primeiroAcesso: RegrasPrimeiroAcesso;
  /**
   * Item 9 (2ª rodada, A22+A33): a Situação do equipamento no app — obrigatória (padrão), opcional ou desligada, e se a
   * foto do problema (Atenção/Parado) é opcional com um lembrete (padrão) ou obrigatória (lib/tecnico/situacao-equipamento)
   */
  situacaoEquipamento: RegrasSituacao;
  /**
   * Métricas do app (item 9 da 2ª rodada): o app mede o próprio uso e envia (lib/metricas-app/uso). Desligado: o app não
   * mede nem envia, e o servidor descarta o que chegar
   */
  medirUso: boolean;
  /** REEMBOLSO: a política das despesas no lançamento (limite por categoria, exige OS, exige foto) */
  politicaDespesas: PoliticaDespesasApp;
  /**
   * A31 (segunda rodada, item 12): as opções rápidas do Local da unidade externa (Telhado, Fachada...). Por empresa; nulo
   * no banco = o padrão de fábrica, lista vazia = sem opções rápidas (o campo continua livre) — lib/tecnico/unidade-externa
   */
  locaisExterna: string[];
}

/** App de campo, item 2: a linha fixa da tela Equipes › App do colaborador, no lugar da antiga chave */
export const TEXTO_CONTATOS_FORA_DO_APP = "Telefone, e-mail e WhatsApp do cliente não aparecem no app do colaborador. O escritório continua vendo.";

export const CONFIG_APP_PADRAO: ConfigApp = {
  exibirDadosCliente: true,
  exibirContatosCliente: false,
  esconderValores: true,
  marcaDagua: true,
  marcaDaguaOs: true,
  marcaDaguaEndereco: false,
  marcaDaguaCoordenadas: false,
  exigirLocalizacao: false,
  fotoSomenteCamera: false,
  fotosGeraisLimite: FOTOS_GERAIS_PADRAO,
  conclusaoObrigatoria: false,
  umDispositivo: true,
  cadastrarEquipamento: true,
  desvincularEquipamento: true,
  anteriorOutrasOs: true,
  corrigirEquipamento: MODO_CORRECAO_PADRAO,
  avisarCliente: true,
  oQueLevar: true,
  rastrearLocalizacao: false,
  raioChegadaM: RAIO_CHEGADA_PADRAO,
  alertaAndamentoHoras: ALERTA_HORAS_PADRAO,
  lancarDespesas: true,
  perguntarPresentes: true,
  assumirVisita: false,
  osSimultaneas: SIMULTANEAS_PADRAO,
  pushRegras: { ...REGRAS_PADRAO },
  primeiroAcesso: lerRegrasPrimeiroAcesso(null),
  situacaoEquipamento: lerRegrasSituacao(null),
  medirUso: true,
  politicaDespesas: politicaDoApp(null),
  locaisExterna: [...LOCAIS_EXTERNA_PADRAO],
};

/** Os campos de Configuracao (snake→camel do Prisma) que alimentam o ConfigApp. */
export interface ConfiguracaoApp {
  appExibirDadosCliente: boolean;
  appExibirContatosCliente: boolean;
  appEsconderValores: boolean;
  appMarcaDagua: boolean;
  appMarcaDaguaOs: boolean;
  appMarcaDaguaEndereco: boolean;
  appMarcaDaguaCoordenadas: boolean;
  appExigirLocalizacao: boolean;
  appFotoSomenteCamera: boolean;
  appFotosGeraisLimite: number;
  appConclusaoObrigatoria: boolean;
  appUmDispositivo: boolean;
  appCadastrarEquipamento: boolean;
  appDesvincularEquipamento: boolean;
  appAnteriorOutrasOs: boolean;
  appCorrigirEquipamento: string;
  appAvisarCliente: boolean;
  appOQueLevar: boolean;
  appRastrearLocalizacao: boolean;
  appRaioChegadaM: number;
  appAlertaAndamentoHoras: number;
  appLancarDespesas: boolean;
  appPerguntarPresentes: boolean;
  appAssumirVisita: boolean;
  appOsSimultaneas: string;
  appPushRegras: unknown;
  /** A13: o primeiro acesso guiado (JSON; nulo = o padrão de fábrica) */
  appPrimeiroAcesso: unknown;
  /** A31: as opções rápidas do Local da unidade externa (JSON; nulo = o padrão de fábrica) */
  appLocaisExterna: unknown;
  /** Item 9: a Situação do equipamento no app (JSON; nulo = o padrão de fábrica) */
  appSituacaoEquipamento: unknown;
  /** Item 9: "Medir o uso do app" (métricas do app) */
  appMedirUso: boolean;
  /** REEMBOLSO: lida (não gravada) pelo app — a política vem de Financeiro › Despesas de campo */
  reembolsoConfig?: unknown;
}

/** Os campos a selecionar de Configuracao (reuso no servidor). */
export const SELECT_CONFIG_APP = {
  appExibirDadosCliente: true,
  appExibirContatosCliente: true,
  appEsconderValores: true,
  appMarcaDagua: true,
  appMarcaDaguaOs: true,
  appMarcaDaguaEndereco: true,
  appMarcaDaguaCoordenadas: true,
  appExigirLocalizacao: true,
  appFotoSomenteCamera: true,
  appFotosGeraisLimite: true,
  appConclusaoObrigatoria: true,
  appUmDispositivo: true,
  appCadastrarEquipamento: true,
  appDesvincularEquipamento: true,
  appAnteriorOutrasOs: true,
  appCorrigirEquipamento: true,
  appAvisarCliente: true,
  appOQueLevar: true,
  appRastrearLocalizacao: true,
  appRaioChegadaM: true,
  appAlertaAndamentoHoras: true,
  appLancarDespesas: true,
  appPerguntarPresentes: true,
  appAssumirVisita: true,
  appOsSimultaneas: true,
  appPushRegras: true,
  appPrimeiroAcesso: true,
  appLocaisExterna: true,
  appSituacaoEquipamento: true,
  appMedirUso: true,
} as const;

/** ConfigApp (chaves amigáveis) → payload de Configuracao (chaves app*) para o PUT /api/configuracoes. */
export function configAppParaPayload(c: ConfigApp): ConfiguracaoApp {
  return {
    appExibirDadosCliente: c.exibirDadosCliente,
    appExibirContatosCliente: c.exibirContatosCliente,
    appEsconderValores: c.esconderValores,
    appMarcaDagua: c.marcaDagua,
    appMarcaDaguaOs: c.marcaDaguaOs,
    appMarcaDaguaEndereco: c.marcaDaguaEndereco,
    appMarcaDaguaCoordenadas: c.marcaDaguaCoordenadas,
    appExigirLocalizacao: c.exigirLocalizacao,
    appFotoSomenteCamera: c.fotoSomenteCamera,
    appFotosGeraisLimite: limiteFotosGerais(c.fotosGeraisLimite),
    appConclusaoObrigatoria: c.conclusaoObrigatoria,
    appUmDispositivo: c.umDispositivo,
    appCadastrarEquipamento: c.cadastrarEquipamento,
    appDesvincularEquipamento: c.desvincularEquipamento,
    appAnteriorOutrasOs: c.anteriorOutrasOs,
    appCorrigirEquipamento: modoCorrecao(c.corrigirEquipamento),
    appAvisarCliente: c.avisarCliente,
    appOQueLevar: c.oQueLevar,
    appRastrearLocalizacao: c.rastrearLocalizacao,
    appRaioChegadaM: limiteRaioChegada(c.raioChegadaM),
    appAlertaAndamentoHoras: limiteHoras(c.alertaAndamentoHoras),
    appLancarDespesas: c.lancarDespesas,
    appPerguntarPresentes: c.perguntarPresentes,
    appAssumirVisita: c.assumirVisita,
    appOsSimultaneas: modoSimultaneas(c.osSimultaneas),
    appPushRegras: lerRegrasApp(c.pushRegras),
    // A13: igual ao de fábrica fica nulo (a empresa segue o padrão, inclusive se ele mudar)
    appPrimeiroAcesso: regrasNoPadrao(lerRegrasPrimeiroAcesso(c.primeiroAcesso)) ? null : lerRegrasPrimeiroAcesso(c.primeiroAcesso),
    // A31: idem — igual ao de fábrica fica nulo
    appLocaisExterna: locaisNoPadrao(lerLocaisExterna(c.locaisExterna)) ? null : lerLocaisExterna(c.locaisExterna),
    // Item 9: igual ao de fábrica fica nulo (a empresa segue o padrão, inclusive se ele mudar)
    appSituacaoEquipamento: regrasSituacaoNoPadrao(lerRegrasSituacao(c.situacaoEquipamento)) ? null : lerRegrasSituacao(c.situacaoEquipamento),
    appMedirUso: c.medirUso,
  };
}

/**
 * Linha de Configuracao (ou null, quando a empresa ainda não tem) → ConfigApp.
 * Row ausente = todos os padrões (a linha é criada preguiçosamente em outro lugar).
 */
export function normalizarConfigApp(row: Partial<ConfiguracaoApp> | null | undefined): ConfigApp {
  if (!row) return { ...CONFIG_APP_PADRAO, pushRegras: { ...REGRAS_PADRAO }, primeiroAcesso: lerRegrasPrimeiroAcesso(null), situacaoEquipamento: lerRegrasSituacao(null), politicaDespesas: politicaDoApp(null), locaisExterna: lerLocaisExterna(null) };
  const ou = (v: boolean | null | undefined, padrao: boolean) => (typeof v === "boolean" ? v : padrao);
  return {
    exibirDadosCliente: ou(row.appExibirDadosCliente, CONFIG_APP_PADRAO.exibirDadosCliente),
    // App de campo, item 2: o que estiver gravado não vale mais (sempre desligado; a coluna fica, sem SQL)
    exibirContatosCliente: false,
    esconderValores: ou(row.appEsconderValores, CONFIG_APP_PADRAO.esconderValores),
    marcaDagua: ou(row.appMarcaDagua, CONFIG_APP_PADRAO.marcaDagua),
    marcaDaguaOs: ou(row.appMarcaDaguaOs, CONFIG_APP_PADRAO.marcaDaguaOs),
    marcaDaguaEndereco: ou(row.appMarcaDaguaEndereco, CONFIG_APP_PADRAO.marcaDaguaEndereco),
    marcaDaguaCoordenadas: ou(row.appMarcaDaguaCoordenadas, CONFIG_APP_PADRAO.marcaDaguaCoordenadas),
    exigirLocalizacao: ou(row.appExigirLocalizacao, CONFIG_APP_PADRAO.exigirLocalizacao),
    fotoSomenteCamera: ou(row.appFotoSomenteCamera, CONFIG_APP_PADRAO.fotoSomenteCamera),
    fotosGeraisLimite: limiteFotosGerais(row.appFotosGeraisLimite),
    conclusaoObrigatoria: ou(row.appConclusaoObrigatoria, CONFIG_APP_PADRAO.conclusaoObrigatoria),
    umDispositivo: ou(row.appUmDispositivo, CONFIG_APP_PADRAO.umDispositivo),
    cadastrarEquipamento: ou(row.appCadastrarEquipamento, CONFIG_APP_PADRAO.cadastrarEquipamento),
    desvincularEquipamento: ou(row.appDesvincularEquipamento, CONFIG_APP_PADRAO.desvincularEquipamento),
    anteriorOutrasOs: ou(row.appAnteriorOutrasOs, CONFIG_APP_PADRAO.anteriorOutrasOs),
    corrigirEquipamento: modoCorrecao(row.appCorrigirEquipamento),
    avisarCliente: ou(row.appAvisarCliente, CONFIG_APP_PADRAO.avisarCliente),
    oQueLevar: ou(row.appOQueLevar, CONFIG_APP_PADRAO.oQueLevar),
    rastrearLocalizacao: ou(row.appRastrearLocalizacao, CONFIG_APP_PADRAO.rastrearLocalizacao),
    raioChegadaM: limiteRaioChegada(row.appRaioChegadaM),
    alertaAndamentoHoras: limiteHoras(row.appAlertaAndamentoHoras),
    lancarDespesas: ou(row.appLancarDespesas, CONFIG_APP_PADRAO.lancarDespesas),
    perguntarPresentes: ou(row.appPerguntarPresentes, CONFIG_APP_PADRAO.perguntarPresentes),
    assumirVisita: ou(row.appAssumirVisita, CONFIG_APP_PADRAO.assumirVisita),
    osSimultaneas: modoSimultaneas(row.appOsSimultaneas),
    pushRegras: lerRegrasApp(row.appPushRegras),
    primeiroAcesso: lerRegrasPrimeiroAcesso(row.appPrimeiroAcesso),
    situacaoEquipamento: lerRegrasSituacao(row.appSituacaoEquipamento),
    medirUso: ou(row.appMedirUso, CONFIG_APP_PADRAO.medirUso),
    politicaDespesas: politicaDoApp(row.reembolsoConfig),
    locaisExterna: lerLocaisExterna(row.appLocaisExterna),
  };
}
