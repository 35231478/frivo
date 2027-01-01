/**
 * ACEITE DO CLIENTE na conclusão da OS — regras puras (tela, app do técnico e servidor; sem banco).
 *
 * A OS concluída fica "aguardando a confirmação do cliente" até o aceite. O status da OS não muda
 * (continua Concluída): o aceite é uma CONFIRMAÇÃO registrada, não trava o faturamento.
 *
 * Dois caminhos para o mesmo aceite:
 *  - NO LOCAL: o responsável do cliente assina na tela do técnico (nome + assinatura desenhada);
 *  - REMOTO: o link público vai por WhatsApp e e-mail e fica pendente no portal; quem confirma
 *    informa o nome, e o sistema grava o IP e a data/hora (o mesmo mecanismo do orçamento).
 *
 * Portal: as confirmações pendentes aparecem quando o cliente vai abrir um chamado. Por padrão só
 * avisam; a empresa pode torná-las obrigatórias — e mesmo assim existe a saída de emergência.
 */
import { z } from "zod";
import { relogioBR } from "@/lib/fuso";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { saudacao } from "@/lib/mensagens/saudacao";
import { rotuloDaOs } from "@/lib/os/rotulo";

export const SITUACOES_ACEITE = ["PENDENTE", "CONFIRMADO"] as const;
export type SituacaoAceite = (typeof SITUACOES_ACEITE)[number];
export const METODOS_ACEITE = ["LOCAL", "REMOTO"] as const;
export type MetodoAceite = (typeof METODOS_ACEITE)[number];
export const ROTULO_METODO: Record<MetodoAceite, string> = { LOCAL: "No local", REMOTO: "Pelo link" };
export const CANAIS_PEDIDO = ["WHATSAPP", "EMAIL", "WHATSAPP_EMAIL", "LINK"] as const;
export type CanalPedido = (typeof CANAIS_PEDIDO)[number];

export const NOME_MIN = 3, NOME_MAX = 120, RESSALVA_MIN = 5, RESSALVA_MAX = 1000;
/** A assinatura é um desenho pequeno (PNG do traço): 300 KB sobra — e cabe na fila do aparelho */
export const ASSINATURA_MAX_BYTES = 300 * 1024;
export const MSG_NOME = "Informe o nome completo de quem confirma.";
export const MSG_ASSINATURA = "Peça para o cliente assinar no quadro.";
export const MSG_RESSALVA = "Descreva a ressalva em poucas palavras.";
/** A avaliação do serviço: nota em estrelas, com um comentário opcional (que não é a ressalva) */
export const AVALIACAO_MIN = 1, AVALIACAO_MAX = 5, AVALIACAO_COMENTARIO_MAX = 1000;
export const NOTAS = [1, 2, 3, 4, 5] as const;
export const MSG_AVALIACAO = "A avaliação vai de 1 a 5 estrelas.";
export const ROTULO_NOTA: Record<number, string> = { 1: "Péssimo", 2: "Ruim", 3: "Regular", 4: "Bom", 5: "Excelente" };
export const MSG_OS_NAO_CONCLUIDA = "A OS ainda não está concluída.";
export const MSG_OS_CANCELADA = "Esta OS foi cancelada.";
export const MSG_JA_CONFIRMADO = "Este serviço já foi confirmado. Atualize a página.";

/* ───────── o que chega ───────── */

const nome = z.string({ required_error: MSG_NOME, invalid_type_error: MSG_NOME }).trim().min(NOME_MIN, MSG_NOME).max(NOME_MAX, `O nome vai até ${NOME_MAX} caracteres.`);
/** Bytes de um data URL base64 (sem decodificar) */
export const bytesDoDataUrl = (v: string) => Math.floor(((v.length - v.indexOf(",") - 1) * 3) / 4);
const assinatura = z.string({ required_error: MSG_ASSINATURA, invalid_type_error: MSG_ASSINATURA })
  .refine((v) => /^data:image\/png;base64,[A-Za-z0-9+/=]{100,}$/.test(v), MSG_ASSINATURA)
  .refine((v) => bytesDoDataUrl(v) <= ASSINATURA_MAX_BYTES, "Assinatura grande demais: limpe o quadro e assine de novo.");

/**
 * A AVALIAÇÃO que acompanha o aceite — sempre opcional: quem confirma sem avaliar manda vazio. O
 * comentário é DA avaliação: sem nota, não há comentário (não se guarda texto solto).
 */
const avaliacao = z.number({ invalid_type_error: MSG_AVALIACAO }).int(MSG_AVALIACAO).min(AVALIACAO_MIN, MSG_AVALIACAO).max(AVALIACAO_MAX, MSG_AVALIACAO).optional().nullable();
const avaliacaoComentario = z.string().trim().max(AVALIACAO_COMENTARIO_MAX, `O comentário da avaliação vai até ${AVALIACAO_COMENTARIO_MAX} caracteres.`).optional().nullable();
const comAvaliacao = (d: { avaliacao?: number | null; avaliacaoComentario?: string | null }) =>
  ({ avaliacao: d.avaliacao ?? null, avaliacaoComentario: d.avaliacao ? d.avaliacaoComentario || null : null });

/** No local: nome de quem recebeu + a assinatura desenhada (+ a avaliação, se o cliente quiser dar) */
export const aceiteLocalSchema = z.object({ nome, assinatura, avaliacao, avaliacaoComentario }).strict()
  .transform((d) => ({ nome: d.nome, assinatura: d.assinatura, ...comAvaliacao(d) }));
export type AceiteLocal = z.infer<typeof aceiteLocalSchema>;

/**
 * O cliente estava no local e NÃO ASSINOU: o técnico registra o motivo (um da lista, com o detalhe se houver). O aceite
 * continua pendente, o link continua valendo e o escritório vê o motivo na OS.
 */
export const MOTIVOS_SEM_ASSINATURA = ["Prefere não assinar", "Discorda do serviço", "Quer falar com a empresa", "Sem autorização para assinar"] as const;
export const RECUSA_MAX = 300;
export const MSG_MOTIVO_RECUSA = "Escolha ou escreva o motivo.";
export const recusaLocalSchema = z.object({
  motivo: z.string({ required_error: MSG_MOTIVO_RECUSA, invalid_type_error: MSG_MOTIVO_RECUSA }).trim().min(3, MSG_MOTIVO_RECUSA).max(RECUSA_MAX, `O motivo vai até ${RECUSA_MAX} caracteres.`),
}).strict();
export type RecusaLocal = z.infer<typeof recusaLocalSchema>;
/** O motivo da lista e o detalhe, num texto só: "Discorda do serviço: a sala 2 não gela" */
export const motivoDaRecusa = (motivo: string | null, detalhe: string) => [motivo ?? "", detalhe.trim()].filter(Boolean).join(": ").slice(0, RECUSA_MAX);
/**
 * CLIENTE AUSENTE (24/12): não havia ninguém do cliente para assinar. O escritório registra com o próprio nome, no mesmo
 * lugar do "Cliente não assinou"; a confirmação segue pendente. Ninguém assina como se fosse o cliente.
 */
export const MOTIVO_AUSENTE = "Cliente ausente";
const OBSERVACAO_AUSENTE_MAX = RECUSA_MAX - MOTIVO_AUSENTE.length - 2;
export const clienteAusenteSchema = z.object({
  observacao: z.string().trim().max(OBSERVACAO_AUSENTE_MAX, `A observação vai até ${OBSERVACAO_AUSENTE_MAX} caracteres.`).optional().nullable(),
}).strict();
export type ClienteAusente = z.infer<typeof clienteAusenteSchema>;
export const foiAusencia = (r: Pick<RecusaDaOs, "motivo">) => r.motivo === MOTIVO_AUSENTE || r.motivo.startsWith(`${MOTIVO_AUSENTE}:`);
/** A última recusa registrada na OS (só enquanto o cliente não confirma) */
export interface RecusaDaOs { motivo: string; em: string; por: string | null }

/**
 * Remoto (link público): nome de quem confirma e, se houver, a RESSALVA — o serviço fica confirmado,
 * mas o cliente registra o que ficou pendente ou diferente do combinado, e o escritório é avisado.
 */
export const aceitePublicoSchema = z.object({
  nome,
  ressalva: z.string({ invalid_type_error: MSG_RESSALVA }).trim().max(RESSALVA_MAX, `A ressalva vai até ${RESSALVA_MAX} caracteres.`)
    .refine((v) => !v || v.length >= RESSALVA_MIN, MSG_RESSALVA).optional().nullable(),
  // Como o campo se chamava na primeira versão da página: uma aba aberta antes da atualização ainda manda assim
  observacao: z.string().trim().max(RESSALVA_MAX).optional().nullable(),
  avaliacao, avaliacaoComentario,
}).strict().transform((d) => ({ nome: d.nome, ressalva: d.ressalva || d.observacao || null, ...comAvaliacao(d) }));
export type AceitePublico = z.infer<typeof aceitePublicoSchema>;

/* ───────── o estado ───────── */

export interface AceiteResumo {
  situacao: string; metodo?: string | null; nome?: string | null; confirmadoEm?: Date | string | null;
  ip?: string | null; ressalva?: string | null; colhidoPor?: string | null;
  /** Quando o escritório viu a confirmação (vazio = o aviso ainda está no sino) */
  vistoEm?: Date | string | null;
  /** A nota do cliente (1 a 5) e o comentário dela; vazio = confirmou sem avaliar */
  avaliacao?: number | null; avaliacaoComentario?: string | null;
  enviadoEm?: Date | string | null; enviadoPara?: string | null; envios?: number | null;
}

/**
 * - NAO_SE_APLICA: OS que não está concluída, ou concluída antes de existir o aceite (sem registro);
 * - AGUARDANDO: OS concluída com o aceite pendente — "concluída, aguardando confirmação do cliente";
 * - CONFIRMADO: o cliente aceitou (vale mesmo que a OS seja reaberta depois).
 */
export type EstadoAceite = "NAO_SE_APLICA" | "AGUARDANDO" | "CONFIRMADO";
export function estadoDoAceite(statusOs: string, aceite: Pick<AceiteResumo, "situacao"> | null | undefined): EstadoAceite {
  if (!aceite) return "NAO_SE_APLICA";
  if (aceite.situacao === "CONFIRMADO") return "CONFIRMADO";
  return statusOs === "CONCLUIDA" ? "AGUARDANDO" : "NAO_SE_APLICA";
}
export const ROTULO_ESTADO: Record<Exclude<EstadoAceite, "NAO_SE_APLICA">, string> = {
  AGUARDANDO: "Aguardando confirmação do cliente", CONFIRMADO: "Confirmada pelo cliente",
};

/** O que falta na OS aguardando o aceite: sempre a confirmação do cliente */
export const FALTA_CONFIRMAR = "Falta o cliente confirmar o recebimento.";
/** A OS concluída antes de existir o aceite (sem pedido registrado) */
export const TEXTO_SEM_REGISTRO = "OS concluída antes do aceite existir. A confirmação pode ser pedida agora.";

/**
 * QA-67: a frase do cartão "Aguardando confirmação do cliente" acompanha o financeiro da OS.
 * Faturada e paga não diz mais "pode ser faturada"; a empresa sem o módulo Financeiro (ou a OS sem
 * nada a cobrar) não lê sobre faturar.
 */
export function textoAguardandoAceite(d: {
  semRegistro?: boolean;
  /** A OS já entrou numa medição ou fatura válida (estágio "Faturada") */
  faturada?: boolean;
  /** Situação das contas a receber da OS (lib/os/central › situacaoPagamento) */
  pagamento?: string | null;
  /** Módulo Financeiro desligado na Loja de Módulos */
  semFinanceiro?: boolean;
  /** Nada a cobrar (coberto pelo contrato, valor zero) */
  nadaACobrar?: boolean;
}): string {
  if (d.semRegistro) return TEXTO_SEM_REGISTRO;
  if (d.semFinanceiro || (d.nadaACobrar && !d.faturada)) return `A OS está concluída. ${FALTA_CONFIRMAR}`;
  if (d.faturada) return d.pagamento === "PAGO" ? `Faturada e paga. ${FALTA_CONFIRMAR}` : `A OS está faturada. ${FALTA_CONFIRMAR}`;
  return `A OS está concluída e pode ser faturada. ${FALTA_CONFIRMAR}`;
}

/** A nota do cliente, quando ele avaliou (1 a 5; só existe no aceite confirmado) — senão null */
export function notaDoAceite(a: Pick<AceiteResumo, "situacao" | "avaliacao"> | null | undefined): number | null {
  const n = a?.situacao === "CONFIRMADO" ? a.avaliacao : null;
  return typeof n === "number" && Number.isInteger(n) && n >= AVALIACAO_MIN && n <= AVALIACAO_MAX ? n : null;
}
/** "4 de 5 estrelas" / "1 de 5 estrelas" — a nota por extenso (leitor de tela, histórico e PDF sem cor) */
export const textoDaAvaliacao = (nota: number) => `${nota} de ${AVALIACAO_MAX} estrelas`;
/** "1 estrela" / "3 estrelas" — o nome de cada opção de nota */
export const nomeDaNota = (nota: number) => `${nota} ${nota === 1 ? "estrela" : "estrelas"}`;

/** O cliente confirmou COM ressalva? (a ressalva só existe no aceite confirmado) */
export const temRessalva = (a: Pick<AceiteResumo, "situacao" | "ressalva"> | null | undefined): boolean =>
  a?.situacao === "CONFIRMADO" && !!(a.ressalva ?? "").trim();
export const ROTULO_COM_RESSALVA = "Confirmada pelo cliente, com ressalva";
/** O rótulo do estado na OS: a ressalva aparece no próprio rótulo */
export const rotuloDoAceite = (estado: Exclude<EstadoAceite, "NAO_SE_APLICA">, comRessalva: boolean) =>
  (estado === "CONFIRMADO" && comRessalva ? ROTULO_COM_RESSALVA : ROTULO_ESTADO[estado]);

/**
 * O aviso que o aceite acende no SINO do escritório: o cliente confirmou (com ou sem ressalva) e
 * ninguém com "OS › Editar" abriu a OS ainda. Um aviso por confirmação; some quando é visto.
 */
export type AvisoAceite = "RESSALVA" | "CONFIRMADO";
export function avisoDoAceite(a: Pick<AceiteResumo, "situacao" | "ressalva" | "vistoEm"> | null | undefined): AvisoAceite | null {
  if (!a || a.situacao !== "CONFIRMADO" || a.vistoEm) return null;
  return temRessalva(a) ? "RESSALVA" : "CONFIRMADO";
}

/** O que impede colher ou pedir o aceite agora (null = pode) */
export function motivoSemAceite(statusOs: string, aceite: Pick<AceiteResumo, "situacao"> | null | undefined): string | null {
  if (statusOs === "CANCELADA") return MSG_OS_CANCELADA;
  if (aceite?.situacao === "CONFIRMADO") return MSG_JA_CONFIRMADO;
  if (statusOs !== "CONCLUIDA") return MSG_OS_NAO_CONCLUIDA;
  return null;
}

/** O que o retrato da atividade leva para o app do técnico decidir se oferece o aceite */
export interface AceiteRetrato {
  /** null = a OS ainda não tem aceite (não concluiu no servidor) */
  situacao: string | null; nome: string | null; confirmadoEm: string | null;
  osConcluida: boolean;
  /** Esta é a última atividade em aberto da OS: concluir aqui conclui a OS — é a hora do aceite */
  ultimaDaOs: boolean;
  /** A empresa pede a avaliação do cliente no aceite (ausente em retratos antigos = não pede) */
  pedirAvaliacao?: boolean;
  /** O cliente não assinou no local: o motivo registrado (ausente em retratos antigos) */
  recusa?: RecusaDaOs | null;
  /** O modelo de relatório da OS mostra a assinatura: o app diz isso no cartão (ausente em retratos antigos) */
  noRelatorio?: boolean;
}
export const MSG_ASSINATURA_NO_RELATORIO = "O relatório deste cliente mostra a assinatura. Sem ela, registre o motivo.";

/**
 * N12 — quem COLHE o aceite do cliente (vê o cartão no app, colhe a assinatura no local e manda o link): quem edita
 * OU quem conclui OS. Um jeito só para o retrato do app, a fila (operação "aceite") e o "Enviar ao cliente". O resto
 * do aceite (ver: visualizar; registrar pelo escritório e o "visto": editar) não muda.
 */
export const PERMISSOES_COLHER_ACEITE: readonly (readonly ["ordens", Acao])[] = [["ordens", "editar"], ["ordens", "concluir"]];
export const podeColherAceite = (permissoes: Permissoes | null | undefined, role?: string) =>
  PERMISSOES_COLHER_ACEITE.some(([m, a]) => pode(permissoes, m, a, role));

/**
 * O app oferece o aceite? Só com a atividade concluída no aparelho, quando ela fecha a OS (ou a OS já
 * está concluída), e enquanto ninguém confirmou. `aceiteLocal`: já foi colhido neste aparelho.
 */
export type AceiteNoApp = "NAO_OFERECE" | "OFERECE" | "COLHIDO_NO_APARELHO" | "CONFIRMADO";
export function aceiteNoApp(d: { atividadeConcluida: boolean; retrato: AceiteRetrato | null | undefined; aceiteLocal?: { nome: string } | null }): AceiteNoApp {
  if (!d.retrato || !d.atividadeConcluida) return "NAO_OFERECE";
  if (d.retrato.situacao === "CONFIRMADO") return "CONFIRMADO";
  if (d.aceiteLocal) return "COLHIDO_NO_APARELHO";
  return d.retrato.osConcluida || d.retrato.ultimaDaOs ? "OFERECE" : "NAO_OFERECE";
}

/** O relatório do cliente mostra a assinatura, e a OS concluída está sem ela e sem o motivo */
export const faltaAssinatura = (d: { atividadeConcluida: boolean; retrato: AceiteRetrato | null | undefined; aceiteLocal?: { nome: string } | null; recusaLocal?: unknown }): boolean =>
  !!d.retrato?.noRelatorio && aceiteNoApp(d) === "OFERECE" && !d.recusaLocal && !d.retrato.recusa;
export const MSG_FALTA_ASSINATURA = "Falta a assinatura do cliente";

/** N11: o toque em "Refazer assinatura" chegou tarde — a primeira já subiu (o servidor mantém a primeira) */
export const MSG_ASSINATURA_JA_SUBIU = "A assinatura já foi enviada e não pode ser refeita. Para corrigir, fale com o escritório.";

/**
 * N11: as gravações da assinatura colhida neste aparelho que AINDA NÃO SUBIRAM (pendentes ou recusadas) — enquanto
 * houver alguma e nenhuma tiver subido, "Refazer assinatura" as troca por uma nova. Uma que já subiu: nada (o servidor
 * fica com a primeira).
 */
export function aceitesParaRefazer<T extends { tipo: string; atividadeId: string; estado: string }>(fila: readonly T[], atividadeId: string): T[] {
  const doAceite = fila.filter((o) => o.tipo === "aceite" && o.atividadeId === atividadeId);
  return doAceite.some((o) => o.estado === "enviada") ? [] : doAceite;
}

/* ───────── textos ───────── */

const dataHoraBR = (d: Date | string) => {
  const r = relogioBR(new Date(d));
  const p = (n: number) => String(n).padStart(2, "0");
  return { dia: `${p(r.getDate())}/${p(r.getMonth() + 1)}/${r.getFullYear()}`, curto: `${p(r.getDate())}/${p(r.getMonth() + 1)}`, hora: `${p(r.getHours())}:${p(r.getMinutes())}` };
};

/** "Confirmado por Maria Souza em 05/11/2026 às 14:32" */
export function textoDoAceite(a: Pick<AceiteResumo, "nome" | "confirmadoEm">): string {
  const quando = a.confirmadoEm ? dataHoraBR(a.confirmadoEm) : null;
  return `Confirmado por ${(a.nome ?? "").trim() || "cliente"}${quando ? ` em ${quando.dia} às ${quando.hora}` : ""}`;
}

/** "Discorda do serviço · 23/12/2026 às 16:05 · Caio" */
export function textoDaRecusa(r: RecusaDaOs): string {
  const q = dataHoraBR(r.em);
  return [r.motivo, `${q.dia} às ${q.hora}`, r.por ?? ""].filter(Boolean).join(" · ");
}

/** Como o cliente confirmou, em uma linha, para o relatório (o mesmo para o cliente e a empresa): nunca com o IP */
export function comoFoiOAceite(a: Pick<AceiteResumo, "metodo" | "colhidoPor">): string {
  return a.metodo === "LOCAL" ? `no local, com assinatura${a.colhidoPor ? ` colhida por ${a.colhidoPor}` : ""}` : "pelo link de confirmação";
}

/**
 * A prova, em uma linha, no comprovante do aceite DENTRO da OS (só o escritório): como foi e, no aceite pelo link, o
 * endereço IP de quem confirmou. O IP não vai para o relatório nem para a página do cliente (decisão do Edione, 24/12):
 * fica aqui e no histórico da OS (lib/os/aceite-server). No aceite no local, o IP é o do celular de quem colheu, não o
 * do cliente (21/12): só no histórico.
 */
export function provaDoAceite(a: Pick<AceiteResumo, "metodo" | "ip" | "colhidoPor">): string {
  return [comoFoiOAceite(a), a.ip && a.metodo !== "LOCAL" ? `IP ${a.ip}` : ""].filter(Boolean).join(" · ");
}

/** O link público de confirmação (sem login: quem tem o token confirma) */
export const caminhoPublicoAceite = (token: string) => `/relatorio/aceite/${encodeURIComponent(token)}`;

/** "Higienização Química PMOC" vira "higienização química PMOC" (a sigla fica), para entrar no meio da frase */
export function servicoNaFrase(servico: string): string {
  return servico.replace(/\p{L}+/gu, (p) => (/^\p{Lu}[\p{Ll}]+$/u.test(p) ? p.toLowerCase() : p));
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * O artigo do serviço pela primeira palavra: "a higienização química", "a preventiva", "o reparo". Sigla ou palavra
 * de gênero incerto: null (a frase fica "o serviço de ...").
 */
export function artigoDoServico(servico: string): "a" | "o" | null {
  const primeira = servico.trim().split(/[\s,]+/)[0] ?? "";
  if (!primeira || primeira === primeira.toUpperCase()) return null;
  const p = semAcento(primeira);
  if (/(cao|sao|gem|dade|a)$/.test(p)) return "a";
  if (/o$/.test(p)) return "o";
  return null;
}

const LOCAL_FEMININO = new Set(["escola", "loja", "unidade", "sede", "filial", "matriz", "clinica", "igreja", "fabrica", "academia", "farmacia", "faculdade",
  "universidade", "creche", "secretaria", "prefeitura", "camara", "agencia", "casa", "sala", "residencia", "fazenda", "padaria", "delegacia", "biblioteca",
  "policlinica", "maternidade", "santa", "associacao", "cooperativa", "fundacao", "superintendencia", "diretoria", "coordenacao", "subestacao", "central",
  "empresa", "industria", "distribuidora", "lanchonete", "pousada", "chacara", "galeria", "torre", "capela", "paroquia", "garagem", "cozinha", "recepcao"]);
const LOCAL_MASCULINO = new Set(["colegio", "hospital", "predio", "bloco", "centro", "condominio", "edificio", "escritorio", "galpao", "shopping", "hotel",
  "restaurante", "supermercado", "instituto", "laboratorio", "ginasio", "forum", "tribunal", "posto", "banco", "apartamento", "mercado", "deposito",
  "armazem", "auditorio", "templo", "museu", "teatro", "cinema", "consultorio", "hipermercado", "atacadao", "anexo", "complexo", "campus",
  "setor", "departamento", "almoxarifado", "refeitorio", "salao", "estudio", "clube", "parque", "terminal", "aeroporto", "quartel", "batalhao", "seminario",
  "conselho", "nucleo", "polo", "abrigo", "asilo", "lar", "sitio", "rancho", "box", "quiosque", "pavilhao", "andar", "pronto-socorro", "cmei", "cei"]);
/** Nomes de local que não dizem onde ("Principal", "Geral"): a frase fica sem o local */
const LOCAL_SEM_NOME = new Set(["principal", "padrao", "unico", "unica", "geral", "-"]);

/**
 * "do Colégio Estadual...", "da Escola...", e "em ..." quando o gênero da primeira palavra não é conhecido (nunca um
 * "do"/"da" errado). null = sem local, ou um nome que não diz onde.
 */
export function localNaFrase(local: string | null | undefined): string | null {
  const nome = (local ?? "").trim();
  if (!nome || LOCAL_SEM_NOME.has(semAcento(nome))) return null;
  const primeira = semAcento(nome.split(/\s+/)[0]);
  if (LOCAL_MASCULINO.has(primeira)) return `do ${nome}`;
  if (LOCAL_FEMININO.has(primeira)) return `da ${nome}`;
  return `em ${nome}`;
}

/**
 * A mensagem que vai pelo WhatsApp (e serve de corpo do e-mail aberto à mão). G6 (teste de campo 19/12), o texto do
 * Edione: "Olá, Maria. Concluímos a higienização química dos aparelhos do Colégio Estadual X (OS-4479).\n\nVeja o
 * relatório e confirme o recebimento:\n<link>". "dos aparelhos" só quando a OS teve equipamento; sem serviço, "o
 * serviço da OS-4479"; sem local, sem o "do ...".
 */
export function mensagemPedido(d: { contato?: string | null; numeroOs: string; empresa: string; url: string; servico?: string | null; local?: string | null; comEquipamentos?: boolean }): string {
  const os = rotuloDaOs(d.numeroOs);
  const servico = d.servico?.trim() ? servicoNaFrase(d.servico.trim()) : "";
  const local = localNaFrase(d.local);
  const artigo = servico ? artigoDoServico(servico) : null;
  const oQue = servico ? (artigo ? `${artigo} ${servico}` : `o serviço de ${servico}`) : "";
  const aparelhos = d.comEquipamentos && servico && !/aparelho|equipamento|ar-condicionado|ares-condicionados/i.test(servico) ? " dos aparelhos" : "";
  const feito = oQue
    ? `${oQue}${aparelhos}${local ? ` ${local}` : ""} (${os})`
    : `o serviço da ${os}${local ? ` ${local}` : ""}`;
  return `${saudacao(d.contato)} Concluímos ${feito}.\n\nVeja o relatório e confirme o recebimento:\n${d.url}\n\n${d.empresa}`;
}
/** "OS-123" fica como está; número puro ganha o "OS" na frente (QA-17: a regra mora em lib/os/rotulo) */
export { rotuloDaOs };

export const ACAO_PEDIDO = "Confirmação do cliente pedida";
export const ACAO_ACEITE = "Serviço confirmado pelo cliente";
export const ACAO_ACEITE_RESSALVA = "Serviço confirmado pelo cliente, com ressalva";
/** O cliente não assinou no local (o motivo vai nos detalhes; a tela da OS e o app leem daqui) */
export const ACAO_RECUSA = "Cliente não assinou";
export const ACAO_EMERGENCIA = "Chamado aberto em emergência";

/** O canal do pedido, pelo que de fato saiu */
export function canalDoPedido(d: { whatsapp: boolean; email: boolean }): CanalPedido {
  return d.whatsapp && d.email ? "WHATSAPP_EMAIL" : d.whatsapp ? "WHATSAPP" : d.email ? "EMAIL" : "LINK";
}
const TEXTO_CANAL: Record<CanalPedido, string> = { WHATSAPP_EMAIL: "por WhatsApp e e-mail", WHATSAPP: "por WhatsApp", EMAIL: "por e-mail", LINK: "link gerado (sem WhatsApp nem e-mail no cadastro)" };
export const textoDoCanal = (c: string | null | undefined) => TEXTO_CANAL[c as CanalPedido] ?? "";

/** O recado para quem clicou em "Enviar ao cliente" */
export function recadoDoPedido(d: { whatsapp: boolean; emailEnviado: boolean; emailPara?: string | null; erroEmail?: string | null }): { tipo: "sucesso" | "info"; texto: string } {
  if (d.emailEnviado && d.whatsapp) return { tipo: "sucesso", texto: `E-mail enviado para ${d.emailPara}. O WhatsApp abriu com a mensagem pronta.` };
  if (d.emailEnviado) return { tipo: "sucesso", texto: `E-mail enviado para ${d.emailPara}.` };
  if (d.whatsapp) return { tipo: "info", texto: `O WhatsApp abriu com a mensagem pronta.${d.erroEmail ? ` E-mail não enviado: ${d.erroEmail}.` : ""}` };
  return { tipo: "info", texto: `Sem WhatsApp nem e-mail do cliente: o link foi copiado. ${d.erroEmail ? `E-mail não enviado: ${d.erroEmail}. ` : ""}A confirmação fica pendente no portal.`.trim() };
}

/* ───────── portal: pendências e o gate do novo chamado ───────── */

export interface PendenciaAceite {
  osId: string; numero: string; token: string;
  /** Data da conclusão */
  concluidaEm: Date | string | null;
  /** O que foi feito, em poucas palavras (tipos de serviço ou a descrição) */
  servico: string;
  /** O local da OS (o Início do cliente com vários locais diz de qual é) */
  local?: string | null;
}

/** "OS-123 · 05/11 · Manutenção preventiva" */
export function rotuloDaPendencia(p: Pick<PendenciaAceite, "numero" | "concluidaEm" | "servico">): string {
  return [rotuloDaOs(p.numero), p.concluidaEm ? dataHoraBR(p.concluidaEm).curto : "", p.servico.trim()].filter(Boolean).join(" · ");
}

/** "1 serviço aguardando sua confirmação" / "3 serviços aguardando sua confirmação" */
export const tituloDasPendencias = (n: number) => `${n} ${n === 1 ? "serviço aguardando" : "serviços aguardando"} sua confirmação`;

/** O serviço em poucas palavras: os tipos de OS das atividades; sem eles, o começo da descrição */
export function servicoDaOs(tipos: (string | null | undefined)[], descricao: string | null | undefined): string {
  const nomes = [...new Set(tipos.map((t) => (t ?? "").trim()).filter(Boolean))];
  if (nomes.length) return nomes.join(", ");
  const texto = (descricao ?? "").replace(/^\[[^\]]*\]\s*/, "").replace(/\s+/g, " ").trim();
  return texto.length > 60 ? `${texto.slice(0, 59).trimEnd()}…` : texto;
}

/**
 * O gate do novo chamado:
 *  - sem pendência, ou com a opção da empresa desligada (padrão): LIVRE — só mostra as pendências;
 *  - opção ligada e há pendência: BLOQUEADO, a menos que o cliente declare EMERGÊNCIA (a saída existe
 *    sempre: climatização parada não espera).
 */
export type Gate = "LIVRE" | "BLOQUEADO" | "EMERGENCIA";
export function gateDoChamado(d: { obrigatorio: boolean; pendentes: number; emergencia?: boolean }): Gate {
  if (!d.obrigatorio || d.pendentes <= 0) return "LIVRE";
  return d.emergencia ? "EMERGENCIA" : "BLOQUEADO";
}
export const MSG_GATE = "Antes de abrir um novo chamado, confirme os serviços pendentes ou abra como emergência.";
