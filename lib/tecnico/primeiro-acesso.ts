/**
 * A13 — PRIMEIRO ACESSO GUIADO no app do técnico (segunda rodada, item 6). Regras PURAS (aparelho, servidor e testes).
 *
 * Um passo a passo só com o que FALTA, em ordem: primeiro os itens obrigatórios, depois os recomendados.
 *  - Obrigatórios de fábrica: conferir os dados (só leitura, com "Avisar o escritório"), a senha própria (a troca da
 *    senha provisória já é exigida pelo sistema antes de o app abrir: lib/acesso/troca-obrigatoria), a assinatura, a
 *    localização, a câmera e a ciência da LGPD. A localização só entra quando a empresa a usa, e obrigatória só no
 *    "Acompanhar no mapa" (P-01, modoItemLocalizacao).
 *  - Recomendados de fábrica: notificações, instalar na tela inicial e foto de perfil.
 *  - Dados de pagamento (Pix): só para quem tem comissão ou reembolso de despesas; recomendado de fábrica.
 *
 * MULTIEMPRESA: cada empresa escolhe, por item, Obrigatório / Recomendado / Desligado e pode desligar o guia inteiro
 * (`configuracoes.app_primeiro_acesso`, JSON; nulo = o padrão de fábrica abaixo). A senha provisória não entra aqui:
 * é regra de segurança do sistema para todas as empresas (o guia só mostra o estado dela no Perfil).
 *
 * NÃO INTERROMPE: o guia só abre no Meu dia, sem atividade em andamento no aparelho e fora das travas (localização
 * exigida, checklist do veículo). Atividade em andamento: espera ela ser pausada ou concluída.
 */
import { z } from "zod";
import type { ModoLocalizacao } from "@/lib/tecnico/localizacao-modo";

export const ITENS_PRIMEIRO_ACESSO = ["dados", "senha", "assinatura", "localizacao", "camera", "lgpd", "pix", "notificacoes", "instalar", "foto"] as const;
export type ItemPrimeiroAcesso = (typeof ITENS_PRIMEIRO_ACESSO)[number];
/** Os itens que a empresa configura (a senha provisória é do sistema, sempre exigida) */
export const ITENS_CONFIGURAVEIS = ["dados", "assinatura", "localizacao", "camera", "lgpd", "pix", "notificacoes", "instalar", "foto"] as const satisfies readonly ItemPrimeiroAcesso[];
export type ItemConfiguravel = (typeof ITENS_CONFIGURAVEIS)[number];

export type ModoItem = "OBRIGATORIO" | "RECOMENDADO" | "DESLIGADO";
export const MODOS_ITEM: readonly ModoItem[] = ["OBRIGATORIO", "RECOMENDADO", "DESLIGADO"];
export const ROTULO_MODO: Record<ModoItem, string> = { OBRIGATORIO: "Obrigatório", RECOMENDADO: "Recomendado", DESLIGADO: "Desligado" };

export interface RegrasPrimeiroAcesso {
  /** O guia existe nesta empresa (desligado: não abre e a linha do Perfil some) */
  ativo: boolean;
  itens: Record<ItemConfiguravel, ModoItem>;
  /** Texto próprio da empresa, acrescentado à ciência da LGPD (nulo = só o de fábrica, montado pelo que o app usa) */
  textoLgpd: string | null;
}

/** O padrão de fábrica (empresa nova e quem nunca configurou: a coluna nula) */
export const REGRAS_PRIMEIRO_ACESSO_PADRAO: RegrasPrimeiroAcesso = {
  ativo: true,
  itens: {
    dados: "OBRIGATORIO", assinatura: "OBRIGATORIO", localizacao: "OBRIGATORIO", camera: "OBRIGATORIO", lgpd: "OBRIGATORIO",
    pix: "RECOMENDADO", notificacoes: "RECOMENDADO", instalar: "RECOMENDADO", foto: "RECOMENDADO",
  },
  textoLgpd: null,
};

export const TEXTO_LGPD_MAX = 2000;

/** O que veio do banco ou da API, sem confiar: só itens conhecidos e só os 3 modos; o resto vale o padrão. */
export function lerRegrasPrimeiroAcesso(valor: unknown): RegrasPrimeiroAcesso {
  const r: RegrasPrimeiroAcesso = { ...REGRAS_PRIMEIRO_ACESSO_PADRAO, itens: { ...REGRAS_PRIMEIRO_ACESSO_PADRAO.itens } };
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return r;
  const v = valor as Record<string, unknown>;
  if (typeof v.ativo === "boolean") r.ativo = v.ativo;
  const itens = v.itens && typeof v.itens === "object" && !Array.isArray(v.itens) ? (v.itens as Record<string, unknown>) : {};
  for (const i of ITENS_CONFIGURAVEIS) {
    const m = itens[i];
    if (typeof m === "string" && (MODOS_ITEM as readonly string[]).includes(m)) r.itens[i] = m as ModoItem;
  }
  if (typeof v.textoLgpd === "string" && v.textoLgpd.trim()) r.textoLgpd = v.textoLgpd.trim().slice(0, TEXTO_LGPD_MAX);
  return r;
}

export function regrasNoPadrao(r: RegrasPrimeiroAcesso): boolean {
  const p = REGRAS_PRIMEIRO_ACESSO_PADRAO;
  return r.ativo === p.ativo && r.textoLgpd === p.textoLgpd && ITENS_CONFIGURAVEIS.every((i) => r.itens[i] === p.itens[i]);
}

/** O que a API de configurações aceita (PUT /api/configuracoes, `appPrimeiroAcesso`); nulo = volta ao padrão de fábrica */
const modo = z.enum(["OBRIGATORIO", "RECOMENDADO", "DESLIGADO"]).optional();
export const regrasPrimeiroAcessoSchema = z.object({
  ativo: z.boolean(),
  itens: z.object({
    dados: modo, assinatura: modo, localizacao: modo, camera: modo, lgpd: modo, pix: modo, notificacoes: modo, instalar: modo, foto: modo,
  } satisfies Record<ItemConfiguravel, typeof modo>).strict(),
  textoLgpd: z.string().trim().max(TEXTO_LGPD_MAX, `O texto da LGPD vai até ${TEXTO_LGPD_MAX} caracteres.`).nullable().optional(),
}).strict();

/* ───────── os itens na tela ───────── */

export const ROTULO_ITEM: Record<ItemPrimeiroAcesso, string> = {
  dados: "Meus dados", senha: "Senha própria", assinatura: "Assinatura", localizacao: "Localização", camera: "Câmera",
  lgpd: "Privacidade (LGPD)", pix: "Dados de pagamento", notificacoes: "Notificações", instalar: "App na tela inicial", foto: "Foto de perfil",
};

/** O título do passo no guia */
export const TITULO_PASSO: Record<ItemPrimeiroAcesso, string> = {
  dados: "Confira seus dados", senha: "Senha própria", assinatura: "Sua assinatura", localizacao: "Permita a localização", camera: "Permita a câmera",
  lgpd: "Privacidade", pix: "Dados de pagamento", notificacoes: "Ative as notificações", instalar: "Instale o app", foto: "Foto de perfil",
};

/** O porquê de cada passo (vai na ajuda ⓘ, nunca no meio da tela) */
export const PORQUE_PASSO: Record<ItemPrimeiroAcesso, string> = {
  dados: "Dados do cadastro na empresa. A correção é feita pelo escritório.",
  senha: "A senha recebida do escritório é trocada no primeiro login.",
  assinatura: "Desenhada uma vez, vai no relatório ao cliente, em “Executado por”. Pode ser refeita em Minha assinatura, no Perfil.",
  localizacao: "Usada para registrar a chegada no local e, se a empresa usar, no mapa da equipe e nas fotos. O que é guardado está em Privacidade.",
  camera: "As fotos dos equipamentos, o leitor de QR Code e a leitura da etiqueta usam a câmera dentro do app.",
  lgpd: "A empresa informa quais dados pessoais o app usa e para quê. A ciência fica registrada com a data e o texto lido.",
  pix: "É para onde vai o reembolso das despesas e a comissão. Quem cadastra e muda é o escritório.",
  notificacoes: "Avisa na hora de OS nova, reagendada ou cancelada e de mensagem do escritório, mesmo com o app fechado.",
  instalar: "Instalado, o app abre mais rápido, funciona melhor sem sinal e, no iPhone, só assim recebe notificação.",
  foto: "Aparece para o escritório no chat e no mapa da equipe.",
};

/** Feito, falta, bloqueado no aparelho (permissão negada) ou indisponível (o aparelho não tem / o servidor não usa) */
export type SituacaoItem = "feito" | "falta" | "bloqueado" | "indisponivel";
export const ROTULO_SITUACAO: Record<SituacaoItem, string> = { feito: "Feito", falta: "Falta", bloqueado: "Bloqueada", indisponivel: "Indisponível" };

export interface ItemNaLista { item: ItemPrimeiroAcesso; modo: Exclude<ModoItem, "DESLIGADO">; situacao: SituacaoItem }

/**
 * P-01: o item Localização segue a escolha "Localização do técnico" (lib/tecnico/localizacao-modo). Não usar: o item
 * sai (o app não pede o que não usa). Só na chegada: no máximo Recomendado (com "Agora não"). Acompanhar no mapa: o
 * que a empresa escolheu para o item (de fábrica, Obrigatório).
 */
export function modoItemLocalizacao(escolhido: ModoItem, localizacao: ModoLocalizacao): ModoItem {
  if (localizacao === "NAO_USAR") return "DESLIGADO";
  if (localizacao === "SO_CHEGADA" && escolhido === "OBRIGATORIO") return "RECOMENDADO";
  return escolhido;
}

/**
 * A lista do primeiro acesso deste colaborador, na ordem: obrigatórios e depois recomendados (cada grupo na ordem de
 * ITENS_PRIMEIRO_ACESSO). Fica de fora o item desligado pela empresa e o Pix de quem não tem comissão nem reembolso.
 * `aplica.localizacao` (P-01): a escolha da empresa para a localização; ausente, vale só o modo do item.
 * Item sem situação conhecida ainda (o aparelho está lendo) conta como "falta".
 */
export function listaPrimeiroAcesso(
  regras: RegrasPrimeiroAcesso, situacoes: Partial<Record<ItemPrimeiroAcesso, SituacaoItem>>, aplica: { pix: boolean; localizacao?: ModoLocalizacao },
): ItemNaLista[] {
  const lista: ItemNaLista[] = [];
  for (const item of ITENS_PRIMEIRO_ACESSO) {
    const escolhido: ModoItem = item === "senha" ? "OBRIGATORIO" : regras.itens[item];
    const modo = item === "localizacao" && aplica.localizacao ? modoItemLocalizacao(escolhido, aplica.localizacao) : escolhido;
    if (modo === "DESLIGADO") continue;
    if (item === "pix" && !aplica.pix) continue;
    lista.push({ item, modo, situacao: situacoes[item] ?? "falta" });
  }
  return [...lista.filter((i) => i.modo === "OBRIGATORIO"), ...lista.filter((i) => i.modo === "RECOMENDADO")];
}

const pendente = (i: ItemNaLista) => i.situacao === "falta" || i.situacao === "bloqueado";

/**
 * Os passos que o guia mostra AGORA:
 *  - obrigatório que falta ou está bloqueado no aparelho, menos os adiados nesta abertura do app (o passo que
 *    precisava de sinal e não teve, ou a permissão negada: "Fazer depois");
 *  - recomendado que falta e que o técnico ainda não dispensou ("Agora não", guardado no aparelho). Recomendado
 *    bloqueado não volta ao guia (o Perfil mostra).
 *  - instalar vem ANTES de tudo: no iPhone o app instalado é outro lugar (outra entrada, outras permissões), e quem
 *    permitia a câmera e a localização no Safari fazia tudo de novo no app. `semPush`: no Safari do iPhone não há como
 *    ativar as notificações; o passo recomendado só aparece no app instalado.
 */
export function passosDoGuia(lista: readonly ItemNaLista[], op: { dispensados?: Iterable<string>; adiados?: Iterable<string>; semPush?: boolean } = {}): ItemNaLista[] {
  const dispensados = new Set(op.dispensados ?? []);
  const adiados = new Set(op.adiados ?? []);
  const passos = lista.filter((i) => (i.modo === "OBRIGATORIO"
    ? pendente(i) && !adiados.has(i.item)
    : i.situacao === "falta" && !dispensados.has(i.item) && !adiados.has(i.item) && !(op.semPush && i.item === "notificacoes")));
  return [...passos.filter((i) => i.item === "instalar"), ...passos.filter((i) => i.item !== "instalar")];
}

/**
 * O guia abre? Só com o guia ligado pela empresa, com passo a mostrar, no Meu dia, fora das travas e SEM atividade em
 * andamento no aparelho (`emAndamento` null = ainda lendo: não abre, para nunca cobrir quem está trabalhando).
 */
export function guiaAbre(p: { ativo: boolean; passos: readonly ItemNaLista[]; emAndamento: boolean | null; noMeuDia: boolean; travado: boolean }): boolean {
  return p.ativo && p.passos.length > 0 && p.emAndamento === false && p.noMeuDia && !p.travado;
}

/**
 * O valor da linha do Perfil: "Falta 2" (obrigatórios contam primeiro), "Completo" ou nada (lista vazia). Vermelho
 * (`alerta`) só para falha: um obrigatório BLOQUEADO no aparelho; o que só falta fica neutro (padrão visual, A18).
 */
export function resumoDoPerfil(lista: readonly ItemNaLista[]): { texto: string; alerta: boolean } | null {
  if (!lista.length) return null;
  const obrigatorios = lista.filter((i) => i.modo === "OBRIGATORIO" && pendente(i)).length;
  const todos = lista.filter(pendente).length;
  if (!todos) return { texto: "Completo", alerta: false };
  const n = obrigatorios || todos;
  return { texto: n === 1 ? "Falta 1" : `Faltam ${n}`, alerta: lista.some((i) => i.modo === "OBRIGATORIO" && i.situacao === "bloqueado") };
}

export const MSG_INSTALADO = "Frivo instalado. O ícone está na tela inicial.";

/** Como instalar sem o botão do navegador, com a entrada que o iPhone pede de novo no app instalado */
export function comoInstalar(iphone: boolean): string {
  return iphone ? "No Safari, toque em Compartilhar (o quadrado com a seta) › Adicionar à Tela de Início. Depois, abra o Frivo pelo ícone e entre com o e-mail e a senha."
    : "No menu do navegador (os três pontos), toque em Instalar app ou Adicionar à tela inicial.";
}

/* ───────── permissões do aparelho (localização e câmera) ───────── */

/**
 * A permissão do aparelho vira situação. O iPhone pergunta de novo a cada abertura do app instalado (o estado volta a
 * "prompt"): quem já permitiu NESTE aparelho (guardado ao permitir) conta como feito; só a recusa volta ao guia.
 */
export function situacaoDaPermissao(estado: PermissionState | "indisponivel" | "sem-suporte", jaPermitiu: boolean): SituacaoItem {
  if (estado === "sem-suporte") return "indisponivel";
  if (estado === "granted") return "feito";
  if (estado === "denied") return "bloqueado";
  return jaPermitiu ? "feito" : "falta";
}

/**
 * G11 (teste de campo de 19/12): o aviso "Localização permitida." / "Câmera permitida." só quando a permissão MUDOU pelo
 * toque do técnico (estava por perguntar ou negada e ficou permitida). Já permitida antes do toque (ou já feita neste
 * aparelho): sem aviso, a linha do passo já diz "Permitida".
 */
export function avisoDaPermissao(tipo: "localizacao" | "camera", antes: { estado: string; situacao: SituacaoItem }, permitiu: boolean): string | null {
  if (!permitiu || antes.estado === "granted" || antes.situacao === "feito") return null;
  return tipo === "localizacao" ? "Localização permitida." : "Câmera permitida.";
}

/** Notificações e instalação (os mesmos estados do D8, lib/tecnico/primeiros-dias): situação de cada item */
export function situacaoDasNotificacoes(push: "ativo" | "inativo" | "bloqueado" | "instalar-iphone" | "sem-suporte" | "desligado"): SituacaoItem {
  if (push === "ativo") return "feito";
  if (push === "bloqueado") return "bloqueado";
  if (push === "sem-suporte" || push === "desligado") return "indisponivel";
  return "falta";
}

/* ───────── o que fica registrado no servidor (fila do aparelho, op "primeiroAcesso") ───────── */

export const ITENS_REGISTRADOS = ["DADOS", "LGPD", "PIX"] as const;
export type ItemRegistrado = (typeof ITENS_REGISTRADOS)[number];
export const RESULTADOS = ["CONFERIDO", "AVISOU", "CIENTE"] as const;
export type ResultadoRegistro = (typeof RESULTADOS)[number];
export const TEXTO_REGISTRO_MAX = 4000;
export const AVISO_MIN = 3;

/**
 * Um registro do primeiro acesso, feito no aparelho (com ou sem sinal) e enviado pela fila:
 *  - DADOS: CONFERIDO ("Está tudo certo") ou AVISOU (com o que o técnico escreveu para o escritório);
 *  - PIX: idem;
 *  - LGPD: CIENTE, com a versão e o texto exato que ele leu (a prova do que foi informado).
 */
export const registroPrimeiroAcessoSchema = z.object({
  clientId: z.string().min(1).max(64),
  item: z.enum(ITENS_REGISTRADOS),
  resultado: z.enum(RESULTADOS),
  versao: z.string().trim().min(1).max(40).optional(),
  texto: z.string().trim().max(TEXTO_REGISTRO_MAX, `No máximo ${TEXTO_REGISTRO_MAX.toLocaleString("pt-BR")} caracteres.`).optional(),
}).strict()
  .refine((d) => (d.item === "LGPD") === (d.resultado === "CIENTE"), { message: "Resultado inválido para o item.", path: ["resultado"] })
  .refine((d) => d.item !== "LGPD" || (!!d.versao && !!d.texto), { message: "A ciência vai com o texto lido.", path: ["texto"] })
  .refine((d) => d.resultado !== "AVISOU" || (d.texto ?? "").length >= AVISO_MIN, { message: "Escreva o que precisa ser corrigido.", path: ["texto"] });
export type RegistroPrimeiroAcesso = z.infer<typeof registroPrimeiroAcessoSchema>;

/** O que o servidor já tem deste colaborador (vai nas props da página: só marcas, nenhum dado pessoal) */
export interface PrimeiroAcessoServidor {
  dados: boolean;
  /** A versão do texto da LGPD de que ele já deu ciência (null = nenhuma) */
  lgpdVersao: string | null;
  pix: boolean;
  assinatura: boolean;
  /** A troca da senha provisória ainda pendente (o app só abre depois dela: sempre false aqui, guardado por coerência) */
  trocarSenha: boolean;
  /** Tem comissão (Desempenho + regra que vale para ele) ou a empresa reembolsa despesas lançadas pelo app */
  pixAplica: boolean;
  /** O login está ligado a um colaborador (sem ele, não há dados do cadastro para conferir nem assinatura) */
  temColaborador: boolean;
}

export const PRIMEIRO_ACESSO_VAZIO: PrimeiroAcessoServidor = { dados: false, lgpdVersao: null, pix: false, assinatura: false, trocarSenha: false, pixAplica: false, temColaborador: false };

/**
 * Varredura g1-33: sem dados de pagamento cadastrados, o app já sabe o recado — "Avisar o escritório" manda este, na
 * hora (sem o campo para digitar), no chat e no registro do primeiro acesso.
 */
export const MSG_SEM_PIX = "Meus dados de pagamento (Pix) não estão cadastrados.";

/** A mensagem que "Avisar o escritório" manda no chat (conversa do técnico com o escritório, sem OS) */
export function mensagemAoEscritorio(item: "DADOS" | "PIX", texto: string): string {
  const oQue = item === "DADOS" ? "Conferi meus dados no app e preciso de correção" : "Conferi meus dados de pagamento no app e preciso de correção";
  return `${oQue}: ${texto.trim()}`;
}

/* ───────── a ciência da LGPD ───────── */

export interface EntradaLgpd {
  empresa: string;
  rastrearLocalizacao: boolean;
  exigirLocalizacao: boolean;
  marcaDaguaCoordenadas: boolean;
  lancarDespesas: boolean;
  /** Tem dados de pagamento no app (comissão ou reembolso) */
  pix: boolean;
  /** O texto próprio da empresa (Configurações), acrescentado no fim */
  textoEmpresa: string | null;
}

/**
 * O que o app usa, em linhas de rótulo e valor (a tela mostra assim, sem parágrafo). Montado pelo que a empresa
 * realmente liga: desligado o mapa, a linha da localização não fala de mapa. A empresa acrescenta o texto dela.
 */
export function linhasLgpd(e: EntradaLgpd): { rotulo: string; valor: string }[] {
  const local = [
    e.rastrearLocalizacao ? "Posição do aparelho com o app aberto, no mapa da equipe" : null,
    e.marcaDaguaCoordenadas ? "Coordenadas na marca d'água das fotos" : null,
    e.exigirLocalizacao ? "GPS ligado exigido para usar o app" : null,
    "Na chegada longe do local da OS, a distância vai para a OS",
  ].filter(Boolean).join(". ");
  return [
    { rotulo: "Quem usa", valor: e.empresa || "A empresa" },
    { rotulo: "Cadastro", valor: "Nome, e-mail, telefone, foto de perfil e assinatura" },
    { rotulo: "Serviço", valor: "Fotos, áudios, checklist e horários das atividades, no relatório ao cliente" },
    { rotulo: "Localização", valor: local },
    ...(e.lancarDespesas ? [{ rotulo: "Despesas", valor: "Valores e fotos dos cupons" }] : []),
    ...(e.pix ? [{ rotulo: "Pagamento", valor: "Chave Pix ou conta, para reembolso e comissão" }] : []),
    { rotulo: "Para quê", valor: "Executar e comprovar os serviços, pagar e reembolsar" },
    ...(e.textoEmpresa ? [{ rotulo: "Aviso da empresa", valor: e.textoEmpresa }] : []),
  ];
}

/** O texto inteiro, como foi mostrado (é o que fica registrado na ciência) */
export function textoLgpd(e: EntradaLgpd): string {
  return linhasLgpd(e).map((l) => `${l.rotulo}: ${l.valor}`).join("\n");
}

/**
 * A versão do texto (FNV-1a de 32 bits, em hexadecimal): mudou o texto (a empresa ligou o mapa, escreveu o aviso
 * dela), muda a versão e a ciência é pedida de novo.
 */
export function versaoLgpd(texto: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/* ───────── o que o aparelho guarda (IndexedDB, por usuário) ───────── */

export const CHAVE_PRIMEIRO_ACESSO = "primeiroAcesso";

export interface GuardadoPrimeiroAcesso {
  /** Registros feitos neste aparelho (valem até a página trazer o do servidor) */
  dados?: number;
  pix?: number;
  lgpdVersao?: string;
  assinatura?: number;
  /** Permissões dadas NESTE aparelho (o iPhone volta a "perguntar" a cada abertura) */
  localizacao?: number;
  camera?: number;
  /** Instalado a partir da aba do navegador (ela não vira o app: sem a marca, o passo pedia para instalar de novo) */
  instalado?: number;
  /** Recomendados com "Agora não" no guia */
  dispensados?: string[];
  /** QA-14: o total do "N de M" do guia, fixado na primeira vez que o guia teve passos neste aparelho */
  totalGuia?: number;
}

/**
 * QA-14: o "N de M" do guia. O total é o guardado no aparelho (fixado na primeira abertura) e só cresce se aparecer
 * passo novo (a empresa ligou um item): não muda entre as telas nem ao reabrir o app. N avança com o que sai da lista.
 */
export function contadorDoGuia(totalGuardado: number | undefined, restantes: number): { n: number; total: number } {
  const total = Math.max(totalGuardado ?? 0, restantes);
  return { n: total - restantes + 1, total };
}
