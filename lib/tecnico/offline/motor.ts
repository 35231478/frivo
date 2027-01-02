/**
 * Motor de SINCRONIZAÇÃO do app do técnico. Cada gravação entra na fila do aparelho na hora (a tela
 * já mostra) e sobe sozinha quando dá: ao gravar com sinal, quando o sinal volta, quando o app volta
 * para a frente e a cada 30 s enquanto houver fila. Regras:
 *  - nunca perde: a operação só sai da fila depois que o servidor confirmou E chegou um retrato novo
 *    da atividade (que já a contém); recusa do servidor fica na fila, visível, com o motivo;
 *  - nunca duplica: cada operação tem id próprio e o servidor ignora o que já aplicou;
 *  - em ordem: lotes na ordem em que o técnico gravou (o servidor segura o resto da atividade se uma falhar);
 *  - lotes pequenos (o corpo da requisição tem limite): fotos já vão comprimidas;
 *  - nunca fica preso: toda requisição tem prazo. Rede que "pendura" conta como falha de rede (a fila
 *    fica no aparelho e tenta de novo, com espera crescente) e, depois de uma falha, sobe UMA gravação
 *    por vez — em rede ruim cada confirmação já fica garantida antes da próxima.
 */
import { agoraMs, registrarHoraDoServidor } from "@/lib/tecnico/relogio";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import type { NovaOperacao, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { exigenciasVistas } from "@/lib/tecnico/exigencias-vistas";
import { CABECALHO_APARELHO, CABECALHO_FILA, comGravacaoNaFila } from "@/lib/tecnico/saiu-do-dia";
import { FECHAM_ATIVIDADE, MAX_TENTATIVAS_SEGURANDO, NAO_TRAVAM, STATUS_JA_CONCLUIDA, STATUS_TECNICO_TROCADO, esperaRecusada, falhaPassageira, seguraOFechamento } from "@/lib/tecnico/offline/trava";
import type { ConflitoNaFila } from "@/lib/tecnico/continuidade";
import { CHAVE_CONTATO, situacaoContato, type Contato, type SituacaoContato } from "@/lib/tecnico/offline/contato";
import { CHAVE_ENVIADOS, comEnviados } from "@/lib/veiculos/pedido-fotos";

export type Situacao = "offline" | "sincronizando" | "pendente" | "sincronizado" | "erro" | "sessao" | "recusado";
export interface EstadoSync {
  situacao: Situacao;
  /** Operações ainda não confirmadas pelo servidor */
  pendentes: number;
  /** Recusadas pelo servidor (ficam guardadas, com o motivo) */
  erros: number;
  /**
   * B3 (auditoria 05/12): o servidor respondeu, mas recusou o ENVIO inteiro (sem permissão, erro do servidor) — não é
   * falta de sinal. O motivo, para o técnico (antes: "Offline" com sinal, para sempre, sem dizer por quê).
   */
  recusaEnvio?: string | null;
  ultimoSync: number | null;
  /**
   * Celular ruim (3ª rodada): durante o envio, quantas desta rodada o servidor já confirmou, de quantas. No 3G uma fila
   * de 200 gravações leva minutos; antes, o número ficava parado até o fim e o técnico não sabia o que já tinha ido.
   */
  envio?: { enviadas: number; total: number } | null;
  /** Muda a cada alteração da fila/retratos (a tela relê o banco) */
  versao: number;
  /** Os dias sem falar com o servidor (null = o app não confere: ver abrirContato) */
  contato?: SituacaoContato | null;
}

export const LIMITE_LOTE_BYTES = 3_000_000;
export const MAX_LOTE = 40;
const INTERVALO_MS = 30_000;
const ESPERA_MAX_MS = 5 * 60_000;
/** A marca do último contato é regravada no aparelho no máximo a cada 10 min */
const MARCA_CONTATO_MS = 10 * 60_000;
/** Prazo de um envio da fila (um lote) e de uma leitura (retrato, Meu dia): passou disso, é falha de rede */
export const PRAZO_ENVIO_MS = 90_000;
export const PRAZO_LEITURA_MS = 30_000;
/** A20 — com quantos dias o que já subiu (e a cópia da OS fora do dia e da Agenda) sai do aparelho */
export const DIAS_FAXINA = 3;
/** g1-07: a OS guardada há menos que isto não é rebaixada a cada volta ao app (abrir a OS sempre busca a nova) */
export const RETRATO_RECENTE_MS = 10 * 60_000;
/** g1-07: o catálogo de materiais (só para lançar sem sinal) é rebaixado uma vez por dia */
export const CATALOGO_RECENTE_MS = 24 * 3_600_000;
/** P-13: `agenda:+14`, `agenda:-7`… são os trechos "Ver mais 14 dias" e "Dias anteriores" (lib/tecnico/agenda) */
export type ChaveLista = "meuDia" | "agenda" | `agenda:${string}` | "catalogo" | "despesas" | "conversas" | `conversas:${string}` | "perfil";
export type ListaBaixada<T> = { dados: T | null; baixadoEm: number | null; doAparelho: boolean; erro?: string };
/** Pergunta por que a sessão acabou (POST: o service worker nunca guarda a resposta) */
export const URL_SESSAO_DO_APP = "/api/tecnico/sessao";
/**
 * N5/N6/N11 — no banco do aparelho: as gravações que SAÍRAM num envio sem resposta certa (rede caiu, prazo, erro do
 * servidor): o servidor pode tê-las aplicado. Ficam aqui até um envio seguinte trazer o resultado delas.
 */
export const CHAVE_ENVIOS_INCERTOS = "enviosIncertos";

export function novoId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = c?.getRandomValues ? c.getRandomValues(new Uint8Array(16)) : Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Id curto gerado no aparelho para foto/áudio/adicional (o servidor usa para não duplicar). */
export const novoClientId = () => novoId().replace(/-/g, "");

/** Menor lote por bytes quando a rede é lenta (cerca de uma foto e meia) */
export const LOTE_MIN_BYTES = 300_000;
/**
 * Celular ruim (3ª rodada): o lote que cabe na rede medida. O lote de 3 MB só sobe no prazo de 90 s com 33 KB/s ou mais;
 * com sinal fraco, ele estourava o prazo (o técnico esperava 90 s e o envio caía para uma gravação por vez). Com a
 * velocidade do último envio grande, o lote mira um terço do prazo, entre LOTE_MIN_BYTES e LIMITE_LOTE_BYTES.
 */
export function limiteDoLote(vazaoBytesPorMs: number | null, prazoMs = PRAZO_ENVIO_MS): number {
  if (!vazaoBytesPorMs || !Number.isFinite(vazaoBytesPorMs)) return LIMITE_LOTE_BYTES;
  return Math.round(Math.min(LIMITE_LOTE_BYTES, Math.max(LOTE_MIN_BYTES, (vazaoBytesPorMs * prazoMs) / 3)));
}

/** Divide a fila em lotes (ordem mantida) que caibam no limite do corpo da requisição. */
export function emLotes<T>(ops: T[], tamanho: (o: T) => number = (o) => JSON.stringify(o).length, maxPorLote = MAX_LOTE, limiteBytes = LIMITE_LOTE_BYTES): T[][] {
  const lotes: T[][] = [];
  let atual: T[] = [];
  let bytes = 0;
  for (const op of ops) {
    const n = tamanho(op);
    if (atual.length && (bytes + n > limiteBytes || atual.length >= maxPorLote)) { lotes.push(atual); atual = []; bytes = 0; }
    atual.push(op); bytes += n;
  }
  if (atual.length) lotes.push(atual);
  return lotes;
}

interface ResultadoServidor { id: string; ok: boolean; status: number; erro?: string; adiada?: boolean; repetida?: boolean; dados?: unknown; extra?: Record<string, unknown> }

/**
 * Uma recusa trava as próximas gravações da mesma atividade (não se conclui por cima de uma resposta que não entrou)
 * — menos o que está em NAO_TRAVAM (lib/tecnico/offline/trava): a leitura de QR e a mensagem do chat.
 */
export const travaAtividade = (o: Pick<OperacaoFila, "estado" | "tipo">) => o.estado === "erro" && !NAO_TRAVAM.has(o.tipo);

/**
 * B6 (auditoria 05/12): as gravações que ESPERAM uma recusada (não subiram, mesma atividade, gravadas depois) — o que
 * "Descartar todas desta OS" leva junto. Fora o chat (NAO_ESPERAM: sobe normalmente) e, sem OS ou recusa que não trava
 * (NAO_TRAVAM), nada: antes, o descarte apagava TUDO o que não tinha subido da atividade — inclusive mensagens do chat e,
 * no grupo "sem OS", despesas e mensagens sem relação com a recusada.
 */
// N9: a recusa por "atividade já concluída" (STATUS_JA_CONCLUIDA) não segura a foto e a resposta — elas não esperam
export function queEsperam<T extends Pick<OperacaoFila, "seq" | "atividadeId" | "tipo" | "estado"> & { status?: number | null }>(fila: readonly T[], recusada: T): T[] {
  if (recusada.atividadeId === SEM_OS || !travaAtividade(recusada)) return [];
  return fila.filter((o) => o.atividadeId === recusada.atividadeId && o.seq! > recusada.seq! && o.estado !== "enviada" && esperaRecusada(o.tipo, recusada.status));
}

/**
 * A sessão acabou? 401 do servidor ou — sessão vencida num servidor que ainda redireciona — a resposta que veio do
 * /login (HTML 200): tratar como "Entre de novo", e não como dado (o JSON quebraria) nem como falta de sinal.
 */
export const sessaoAcabou = (r: Pick<Response, "status" | "redirected" | "url">) => {
  if (r.status === 401) return true;
  if (!r.redirected) return false;
  try { return new URL(r.url, "http://x").pathname === "/login"; } catch { return false; }
};

/**
 * C2/C3 (auditoria 05/12): o servidor RESPONDEU, mas com erro (ex.: o líder saiu da equipe, erro 500) — o motivo dele
 * (`{ erro }`), ou o código. Não é falta de sinal: a tela diz o que aconteceu, e não "Sem sinal".
 */
export async function motivoDaRespostaLista(r: Pick<Response, "status" | "json">): Promise<string> {
  try {
    const j = (await r.json()) as { erro?: unknown; error?: unknown } | null;
    const m = typeof j?.erro === "string" ? j.erro : typeof j?.error === "string" ? j.error : "";
    if (m.trim()) return m.trim();
  } catch { /* corpo sem JSON */ }
  return "Sem resposta do escritório.";
}

/** Recusa definitiva (fica com erro até o técnico tentar de novo ou descartar)? 4xx menos sessão/limite. */
const definitiva = (status: number) => status >= 400 && status < 500 && ![401, 408, 429].includes(status);

/**
 * B3 (auditoria 05/12): o envio INTEIRO voltou com erro do servidor (não é falta de sinal). O texto para o técnico, com o
 * motivo que o servidor deu (ex.: "Sem permissão para esta ação"). 408/429 e o que não é 4xx/5xx seguem como falha de rede.
 */
export function motivoRecusaEnvio(status: number, erroServidor?: string | null): string | null {
  // Só o motivo: o que fazer vem da frase do app (senão "Tente de novo" brigaria com "o app tenta de novo")
  const motivo = erroServidor?.trim().replace(/\. (Fale|Confira|Tente|Atualize|Entre|Escolha|Informe|Peça|Use|Envie) .*$/, "").replace(/\.$/, "");
  if (status === 403) return `${motivo || "Sem permissão"}: o acesso não permite este envio. Nada foi perdido; fale com o escritório.`;
  if (status === 413) return "Envio grande demais: o app tenta de novo, uma gravação por vez. Nada foi perdido.";
  if (definitiva(status)) return `O escritório não recebeu${motivo ? ` (${motivo})` : ""}. Nada foi perdido; o app tenta de novo.`;
  if (status >= 500 && status < 600) return "O Frivo está fora do ar agora. Nada foi perdido; o app tenta de novo.";
  return null;
}

export interface OpcoesMotor {
  /** O login dono deste banco: a lista que vier de outro (entraram com outra conta neste navegador) não é guardada nele */
  usuarioId?: string;
  fetch?: typeof fetch;
  online?: () => boolean;
  agora?: () => number;
  /** Prazos das requisições (os testes encurtam) */
  prazoEnvioMs?: number;
  prazoLeituraMs?: number;
}

/**
 * Item 7 (ficha do equipamento): as fotos do cadastro dos equipamentos da OS entram no cache de imagens do app
 * (service worker, "frivo-imagens") assim que o retrato chega — a ficha abre com a foto mesmo sem sinal. Só no
 * navegador com o service worker no controle (sem ele não há onde guardar; nos testes, não faz nada).
 */
export function preCarregarFotosDaFicha(r: Pick<RetratoAtividade, "fichas"> & Partial<Pick<RetratoAtividade, "execucao" | "equipamentosUnidade">>): number {
  if (typeof window === "undefined" || typeof Image === "undefined" || typeof navigator === "undefined" || !navigator.serviceWorker?.controller) return 0;
  // Item 12 (A30+A31): e as fotos da unidade externa dos equipamentos da OS e das condensadoras a que eles estão ligados
  const daOs = r.execucao?.equipamentos.map((q) => q.equipamento) ?? [];
  const ligadas = new Set(daOs.map((e) => e.ligadaAId).filter(Boolean));
  const externas = [...daOs, ...(r.equipamentosUnidade ?? []).filter((u) => ligadas.has(u.id))].flatMap((e) => (e.fotosExterna ?? []).map((f) => f.src));
  const urls = [...new Set([...Object.values(r.fichas ?? {}).map((f) => f.foto), ...externas].filter((u): u is string => !!u && !u.startsWith("data:")))];
  for (const u of urls) { const img = new Image(); img.decoding = "async"; img.src = u; }
  return urls.length;
}

/** A requisição passou do prazo (rede pendurada): tratada como falha de rede. */
class PrazoEsgotado extends Error { constructor() { super("prazo esgotado"); } }

export class MotorSync {
  private ouvintes = new Set<(e: EstadoSync) => void>();
  /** O progresso da rodada em andamento (EstadoSync.envio) */
  private progresso: EstadoSync["envio"] = null;
  private estado: EstadoSync = { situacao: "sincronizado", pendentes: 0, erros: 0, ultimoSync: null, versao: 0 };
  private rodando: Promise<void> | null = null;
  private deNovo = false;
  private forcado = false;
  private semRede = false;
  private sessaoExpirada = false;
  /** B3: o servidor recusou o envio inteiro (o motivo); null = não */
  private recusaEnvio: string | null = null;
  private falhas = 0;
  private proximaTentativa = 0;
  /** Depois de uma falha de rede: uma gravação por lote até um envio dar certo */
  private umPorVez = false;
  /** Celular ruim: a velocidade de subida medida no último envio grande (bytes por ms; null = ainda não medida) */
  private vazao: number | null = null;
  /** N5/N6/N11: os ids do lote que está subindo AGORA (o servidor pode já estar aplicando) */
  private emEnvio = new Set<string>();
  /** N5/N6/N11: as que o técnico retirou da fila: o laço de envio nunca as manda, mesmo tendo lido a fila antes */
  private retiradas = new Set<string>();
  /** Muda quando um lote sai e quando ele volta: quem leu a fila antes disso lê de novo */
  private marcaEnvio = 0;
  /** CHAVE_ENVIOS_INCERTOS, lida uma vez do aparelho e mantida aqui */
  private incertos: Promise<Set<string>> | null = null;
  /** Velocidade (g1-06): os pedidos de leitura em curso — o segundo pedido igual recebe a mesma resposta, sem outra ida */
  private leiturasEmCurso = new Map<string, Promise<unknown>>();
  private umaSoVez<T>(chave: string, fazer: () => Promise<T>): Promise<T> {
    const emCurso = this.leiturasEmCurso.get(chave) as Promise<T> | undefined;
    if (emCurso) return emCurso;
    const p = fazer().finally(() => { this.leiturasEmCurso.delete(chave); });
    this.leiturasEmCurso.set(chave, p);
    return p;
  }
  /** A tela liga aqui para mostrar o que o servidor tem a dizer sobre uma gravação que subiu (só aviso) */
  aoAvisar: ((texto: string) => void) | null = null;
  /** Avisado a cada gravação que entra na fila (o rastreio lê a posição nos momentos-chave) */
  aoRegistrar: ((ops: OperacaoFila[]) => void) | null = null;
  /** Avisado quando uma rodada de sincronização subiu alguma gravação */
  aoSincronizar: (() => void) | null = null;
  /** O acesso foi encerrado pela empresa e as cópias já saíram do aparelho: a tela fecha */
  aoEncerrar: (() => void) | null = null;
  /** A sessão deste navegador já é de outro login: a tela sai da página guardada de antes */
  aoTrocarDeDono: (() => void) | null = null;
  /** A tela diz se dá para fechar agora (há texto digitado e não gravado? espera a gravação) */
  podeTravar: (() => boolean) | null = null;
  private contato: Contato | null = null;
  /** 7 dias sem contato: nada sobe nem desce até a nova entrada (gravar continua valendo, e nada se apaga) */
  private travado = false;
  private usuarioId: string | null;
  private prazoEnvioMs: number;
  private prazoLeituraMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private desligar: (() => void) | null = null;
  private fetch: typeof fetch;
  private online: () => boolean;
  private agora: () => number;
  /** 24/12: a hora que vai em cada gravação e no envio, acertada pela do servidor (esperas e idades seguem o relógio do aparelho) */
  private horaCerta: () => number;

  /** O resumo da conclusão é obrigatório, como a tela aberta cobra (components/tecnico/contexto); ausente = ainda não se sabe */
  exigeResumo?: boolean;

  constructor(readonly banco: BancoTecnico, op: OpcoesMotor = {}) {
    this.fetch = op.fetch ?? ((...a) => globalThis.fetch(...a));
    this.online = op.online ?? (() => typeof navigator === "undefined" || navigator.onLine !== false);
    this.agora = op.agora ?? Date.now;
    this.horaCerta = op.agora ?? agoraMs;
    this.usuarioId = op.usuarioId ?? null;
    this.prazoEnvioMs = op.prazoEnvioMs ?? PRAZO_ENVIO_MS;
    this.prazoLeituraMs = op.prazoLeituraMs ?? PRAZO_LEITURA_MS;
    // N5/N6/N11: já deixa lida a lembrança dos envios sem resposta certa (a 1ª rodada não espera por ela)
    void this.lerIncertos();
  }

  /**
   * `fetch` com PRAZO: aborta a requisição e, mesmo que a rede não responda ao abort, desiste dela.
   * Sem isto, um envio pendurado deixava o app em "Sincronizando…" indefinidamente, sem tentar de novo.
   */
  /** D11 — o id deste aparelho (criado na 1ª vez, guardado no banco do aparelho) */
  private idAparelho: Promise<string | null> | null = null;
  private aparelho(): Promise<string | null> {
    this.idAparelho ??= (async () => {
      const ja = await this.banco.ler<string>("aparelhoId").catch(() => null);
      if (ja) return ja;
      const novo = novoId();
      await this.banco.gravar("aparelhoId", novo).catch(() => {});
      return novo;
    })().catch(() => null);
    return this.idAparelho;
  }
  /** D11 — no Meu dia e no envio, o aparelho conta ao servidor quantas gravações ainda tem na fila */
  private async comNoticia(url: string, init: RequestInit): Promise<RequestInit> {
    if (!url.startsWith("/api/tecnico/meu-dia") && url !== "/api/tecnico/sync") return init;
    const id = await this.aparelho();
    if (!id) return init;
    const pendentes = (await this.banco.fila().catch(() => [])).filter((o) => o.estado !== "enviada").length;
    return { ...init, headers: { ...(init.headers as Record<string, string> | undefined), [CABECALHO_APARELHO]: id, [CABECALHO_FILA]: String(pendentes) } };
  }

  private async pedir(url: string, init0: RequestInit, prazoMs: number): Promise<Response> {
    const init = await this.comNoticia(url, init0);
    const controle = typeof AbortController !== "undefined" ? new AbortController() : null;
    let relogio: ReturnType<typeof setTimeout> | null = null;
    const prazo = new Promise<never>((_, falha) => { relogio = setTimeout(() => { controle?.abort(); falha(new PrazoEsgotado()); }, prazoMs); });
    try {
      const resp = await Promise.race([this.fetch(url, { ...init, ...(controle && { signal: controle.signal }) }), prazo]);
      // O relógio do aparelho acertado pela hora do servidor (marca d'água da foto, horários do Concluir)
      registrarHoraDoServidor(resp?.headers?.get?.("date"));
      return resp;
    } finally {
      if (relogio) clearTimeout(relogio);
    }
  }

  /* ── estado observável ── */
  get atual() { return this.estado; }
  assinar(fn: (e: EstadoSync) => void) { this.ouvintes.add(fn); fn(this.estado); return () => { this.ouvintes.delete(fn); }; }
  private publicar(parcial: Partial<EstadoSync> = {}, mudouDados = false) {
    const base = { ...this.estado, ...parcial, recusaEnvio: this.recusaEnvio, envio: this.rodando ? this.progresso : null, versao: this.estado.versao + (mudouDados ? 1 : 0) };
    const situacao: Situacao = this.rodando ? "sincronizando"
      : this.sessaoExpirada ? "sessao"
        : !this.online() || this.semRede ? "offline"
          : this.recusaEnvio && base.pendentes ? "recusado"
            : base.erros ? "erro"
              : base.pendentes ? "pendente" : "sincronizado";
    this.estado = { ...base, situacao };
    for (const f of this.ouvintes) f(this.estado);
  }
  private async recontar(mudouDados = false) {
    const fila = await this.banco.fila();
    this.publicar({ pendentes: fila.filter((o) => o.estado !== "enviada").length, erros: fila.filter((o) => o.estado === "erro").length }, mudouDados);
  }

  /**
   * O servidor não reconhece mais a sessão. Vencida, o app segue com o que está no aparelho até a pessoa entrar de novo;
   * acesso ENCERRADO (login bloqueado, colaborador desligado, empresa inativa), as cópias saem do aparelho e a tela
   * fecha (aoEncerrar). O que não subiu fica guardado e sobe se o acesso voltar.
   */
  private sessaoAcabouAgora() {
    this.sessaoExpirada = true;
    this.publicar();
    void this.umaSoVez("sessao", async () => {
      const r = await this.pedir(URL_SESSAO_DO_APP, { method: "POST", cache: "no-store" }, this.prazoLeituraMs);
      const d = r.ok ? ((await r.json().catch(() => null)) as { encerrado?: unknown } | null) : null;
      if (d?.encerrado !== true) return;
      await this.banco.esquecerCopias();
      await this.recontar(true);
      this.aoEncerrar?.();
    }).catch(() => { /* sem resposta: a próxima recusa pergunta de novo */ });
  }

  /* ── 7 dias sem contato pede nova entrada (lib/tecnico/offline/contato) ── */
  /**
   * Ao abrir o app, antes de `ligar`: `entrada` é o login da página. Um login mais novo que o guardado é a nova entrada:
   * o prazo recomeça e a fila sobe sozinha. A página guardada no aparelho traz o login de antes e não destrava.
   */
  async abrirContato(entrada: number | null): Promise<void> {
    const agora = this.agora();
    // A fila é contada junto: o "Sair" tocado logo na abertura já sabe o que está no aparelho
    const [c] = await Promise.all([this.banco.ler<Contato>(CHAVE_CONTATO), this.recontar()]);
    const nova = !c || (entrada !== null && entrada > (c.entrada ?? 0));
    this.contato = nova ? { em: agora, entrada: entrada ?? c?.entrada ?? null, visto: agora } : c;
    if (nova) void this.guardarContato(this.contato!);
    await this.conferirContato();
  }
  async conferirContato(): Promise<void> {
    if (!this.contato) return;
    const agora = this.agora();
    const s = situacaoContato(this.contato, agora);
    if (s.fase === "entrada" && !this.travado && (this.podeTravar?.() ?? true)) this.travado = true;
    const antes = this.estado.contato;
    if (antes?.dias !== s.dias || antes?.travado !== this.travado) this.publicar({ contato: { ...s, travado: this.travado } });
    if (agora - this.contato.visto > MARCA_CONTATO_MS) await this.guardarContato({ ...this.contato, visto: agora });
  }
  /** O servidor respondeu a esta sessão */
  private houveContato() {
    if (!this.contato || this.travado) return;
    const agora = this.agora();
    const avisava = this.estado.contato?.fase !== "ok";
    if (!avisava && Math.abs(agora - this.contato.em) < MARCA_CONTATO_MS) return;
    void this.guardarContato({ ...this.contato, em: agora, visto: agora }).then(() => this.conferirContato());
  }
  private async guardarContato(c: Contato) {
    this.contato = c;
    await this.banco.gravar(CHAVE_CONTATO, c).catch(() => { /* banco fechado: vale a memória */ });
  }

  /** Espera a rodada em andamento (se houver) terminar. */
  aguardar(): Promise<void> { return this.rodando ?? Promise.resolve(); }

  /* ── gravar ── */
  /** Põe operações na fila (a tela já mostra) e tenta subir logo. */
  async registrar(novas: NovaOperacao[]): Promise<OperacaoFila[]> {
    const feitas: OperacaoFila[] = [];
    for (let n of novas) {
      // A conclusão leva a hora do retrato que o técnico viu e o que ele cobrava: o que mudou depois não a segura
      if (n.tipo === "concluir" || n.tipo === "naoConcluida") {
        const r = (await this.banco.retrato(n.atividadeId).catch(() => null))?.retrato;
        if (r?.geradoEm) n = { ...n, ...(n.tipo === "concluir" && { vistoEm: r.geradoEm }), visto: exigenciasVistas(r, n.tipo, this.exigeResumo) };
      }
      const op = { ...n, id: novoId(), em: new Date(this.horaCerta()).toISOString(), criadoEm: new Date(this.horaCerta()).toISOString(), acertada: true, estado: "pendente", tentativas: 0 } as OperacaoFila;
      feitas.push(await this.banco.enfileirar(op));
    }
    // D-79: terminou a visita que o servidor disse estar com outro técnico: o que voltou por isso sobe de novo com ela
    const terminou = new Set(novas.filter((n) => n.tipo === "concluir").map((n) => n.atividadeId));
    if (terminou.size) {
      const voltam = (await this.banco.fila()).filter((o) => o.estado === "erro" && o.status === STATUS_TECNICO_TROCADO && terminou.has(o.atividadeId) && !this.retiradas.has(o.id));
      if (voltam.length) await this.banco.atualizar(voltam.map((o) => ({ ...o, estado: "pendente" as const })));
    }
    await this.recontar(true);
    try { this.aoRegistrar?.(feitas); } catch { /* quem escuta nunca atrapalha a gravação */ }
    void this.sincronizar();
    return feitas;
  }

  /** O técnico manda tentar de novo as recusadas (ex.: o escritório reabriu a atividade). */
  async tentarDeNovo() {
    const fila = await this.banco.fila();
    await this.banco.atualizar(fila.filter((o) => o.estado === "erro" && !this.retiradas.has(o.id)).map((o) => ({ ...o, estado: "pendente" as const })));
    this.sessaoExpirada = false; this.semRede = false; this.recusaEnvio = null; this.proximaTentativa = 0;
    await this.recontar(true);
    await this.sincronizar(true);
  }

  /** Descarta UMA operação recusada (decisão explícita do técnico). */
  async descartar(seq: number) {
    const op = (await this.banco.fila()).find((o) => o.seq === seq);
    if (!op || op.estado !== "erro") return false;
    await this.banco.remover([seq]);
    await this.recontar(true);
    return true;
  }

  private lerIncertos(): Promise<Set<string>> {
    this.incertos ??= (async () => new Set((await this.banco.ler<string[]>(CHAVE_ENVIOS_INCERTOS)) ?? []))().catch(() => new Set<string>());
    return this.incertos;
  }
  /**
   * Guarda a lista no aparelho SEM segurar o envio: quem confere é a lista da memória (a mesma); o banco só serve para
   * o app reaberto. As gravações saem na ordem em que foram pedidas (a última leva a lista mais nova).
   */
  private gravarIncertos(): void {
    void this.lerIncertos().then((s) => this.banco.gravar(CHAVE_ENVIOS_INCERTOS, [...s])).catch(() => { /* banco fechado: vale a memória */ });
  }

  /**
   * N5/N6/N11 — o ÚNICO jeito de tirar da fila uma gravação que ainda NÃO SUBIU, por decisão do técnico (cancelar a
   * mensagem "Enviando…", desfazer o cadastro de equipamento, refazer a assinatura do cliente). Tudo ou nada: se alguma
   * já subiu (confirmada), está subindo agora (no lote em envio) ou saiu num envio que não teve resposta certa (o
   * servidor pode tê-la aplicado), nada sai e volta `false` — o que já foi para o servidor não se cancela no aparelho.
   * Retirada, ela nunca mais sobe (o laço de envio que já tinha lido a fila a pula).
   */
  async retirarPendentes(seqs: number[]): Promise<boolean> {
    if (!seqs.length) return true;
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const marca = this.marcaEnvio;
      const [fila, incertos] = await Promise.all([this.banco.fila(), this.lerIncertos()]);
      // Um lote saiu (ou voltou) enquanto lia: a fila lida pode estar velha — lê de novo
      if (marca !== this.marcaEnvio) continue;
      const ops = seqs.map((s) => fila.find((o) => o.seq === s));
      if (ops.some((o) => !o || o.estado === "enviada" || this.emEnvio.has(o.id) || incertos.has(o.id))) return false;
      // Daqui até o laço de envio ler `retiradas` não há espera: ele nunca manda o que entrou aqui
      for (const o of ops) this.retiradas.add(o!.id);
      await this.banco.remover(seqs);
      await this.recontar(true);
      return true;
    }
    return false;
  }

  /**
   * Descarta a recusada E as que esperam por ela na mesma atividade (ex.: OS cancelada pelo escritório depois do
   * trabalho feito sem sinal) — antes, uma a uma, cada uma voltando recusada. O que já subiu (enviada) fica.
   */
  async descartarDaAtividade(seqRecusada: number) {
    const fila = await this.banco.fila();
    const recusada = fila.find((o) => o.seq === seqRecusada);
    if (!recusada || recusada.estado !== "erro") return 0;
    const seqs = [recusada.seq!, ...queEsperam(fila, recusada).map((o) => o.seq!)];
    if (!seqs.length) return 0;
    await this.banco.remover(seqs);
    await this.recontar(true);
    return seqs.length;
  }

  /**
   * A17: o escritório tirou o equipamento da OS — o que o técnico gravou nele e ainda não subiu daria 404 um a um
   * (e seguraria a OS). Descarta de uma vez só o DESTE equipamento nesta atividade; o que já subiu fica.
   */
  async descartarDoEquipamento(atividadeId: string, equipamentoId: string) {
    const seqs = (await this.banco.fila())
      .filter((o) => o.atividadeId === atividadeId && o.estado !== "enviada" && "equipamentoId" in o && o.equipamentoId === equipamentoId)
      .map((o) => o.seq!);
    if (!seqs.length) return 0;
    await this.banco.remover(seqs);
    await this.recontar(true);
    return seqs.length;
  }

  /**
   * Item 15 (A26): o vínculo (ou o QR lido) que o servidor recusou porque o equipamento já conta em outra atividade da
   * OS — a decisão do técnico, NO LUGAR da recusada (a mesma posição na fila: o que gravou depois nele continua atrás):
   *  - "refazer": entra de novo de propósito ("Atender de novo (refazer)"); o QR vira o vínculo pela lista, com refazer;
   *  - "deixar": os equipamentos em conflito saem (o resto do vínculo segue) e o que estava no aparelho para eles também.
   * Volta false se a recusada não está mais lá (outro toque, outra aba).
   */
  async resolverConflito(seq: number, decisao: "refazer" | "deixar"): Promise<boolean> {
    const fila = await this.banco.fila();
    const op = fila.find((o) => o.seq === seq);
    if (!op || op.estado !== "erro" || (op.tipo !== "vincular" && op.tipo !== "scan") || !op.conflitos?.length) return false;
    const ids = [...new Set(op.conflitos.map((c) => c.equipamentoId))];
    // A posição e o controle da recusada ficam; o resultado dela sai (o id nunca foi aplicado no servidor: recusado)
    const controle = {
      id: op.id, em: op.em, atividadeId: op.atividadeId, seq: op.seq, criadoEm: op.criadoEm, tentativas: op.tentativas, osNumero: op.osNumero,
      estado: "pendente" as const, erro: null, status: null, conflitos: null,
    };
    if (decisao === "refazer") {
      const nova: OperacaoFila = op.tipo === "vincular"
        ? { ...controle, tipo: "vincular", equipamentoIds: op.equipamentoIds, ...(op.origem && { origem: op.origem }), refazer: [...new Set([...(op.refazer ?? []), ...ids])] }
        : { ...controle, tipo: "vincular", equipamentoIds: ids, origem: "qr", refazer: ids };
      await this.banco.atualizar([nova]);
    } else {
      const fica = op.tipo === "vincular" ? op.equipamentoIds.filter((id) => !ids.includes(id)) : [];
      const refazer = op.tipo === "vincular" ? (op.refazer ?? []).filter((id) => fica.includes(id)) : [];
      if (op.tipo === "vincular" && fica.length) {
        await this.banco.atualizar([{ ...controle, tipo: "vincular", equipamentoIds: fica, ...(op.origem && { origem: op.origem }), ...(refazer.length ? { refazer } : {}) }]);
      } else await this.banco.remover([seq]);
      const deles = fila.filter((o) => o.seq !== seq && o.atividadeId === op.atividadeId && o.estado !== "enviada" && "equipamentoId" in o && ids.includes(o.equipamentoId as string));
      await this.banco.remover(deles.map((o) => o.seq!));
    }
    await this.recontar(true);
    void this.sincronizar(true);
    return true;
  }

  /**
   * A20 (auditoria 05/12): o que já não serve no aparelho. A foto enviada só saía da fila quando chegava uma cópia nova
   * da OS; se a cópia falhava e a OS saía do dia, ficava para sempre (até "sem espaço"). Aqui, com mais de
   * `DIAS_FAXINA` dias, saem: as gravações JÁ CONFIRMADAS pelo servidor de OS que não estão em `manter` (o dia e a
   * Agenda), e a cópia dessas OS — só se nada delas ainda espera para subir (pendente ou recusada nunca sai daqui).
   */
  async faxina(manter: Iterable<string>, dias = DIAS_FAXINA): Promise<{ gravacoes: number; copias: number }> {
    const limite = this.agora() - dias * 86_400_000;
    const fica = new Set(manter);
    const fila = await this.banco.fila();
    const vivas = new Set(fila.filter((o) => o.estado !== "enviada").map((o) => o.atividadeId));
    const fora = (atividadeId: string) => atividadeId !== SEM_OS && !fica.has(atividadeId) && !vivas.has(atividadeId);
    const velhas = fila.filter((o) => o.estado === "enviada" && fora(o.atividadeId) && (o.enviadaEm ?? Infinity) < limite).map((o) => o.seq!);
    await this.banco.remover(velhas);
    let copias = 0;
    for (const r of await this.banco.retratos()) {
      if (!fora(r.atividadeId) || r.salvoEm >= limite) continue;
      // Sem a cópia, as confirmadas que sobraram desta OS não têm sobre o que se mostrar
      await this.banco.remover(fila.filter((o) => o.atividadeId === r.atividadeId && o.estado === "enviada").map((o) => o.seq!).filter((s) => !velhas.includes(s)));
      await this.banco.apagarRetrato(r.atividadeId);
      copias++;
    }
    if (velhas.length || copias) await this.recontar(true);
    return { gravacoes: velhas.length, copias };
  }

  /* ── baixar ── */
  baixarRetrato(atividadeId: string): Promise<RetratoAtividade | null> {
    return this.umaSoVez(`retrato ${atividadeId}`, () => this.baixarRetratoAgora(atividadeId));
  }
  /**
   * Depois de um envio: a leitura que já estava em curso (a OS aberta logo depois do "Cheguei") saiu ANTES de o servidor
   * gravar e traz o retrato velho. Juntar-se a ela deixava a tela sem o que acabou de subir até a próxima ida (o aviso
   * ficava "no aparelho" em vez de "avisado às…"). Espera ela terminar e pede o retrato de novo.
   */
  private async baixarRetratoDepoisDoEnvio(atividadeId: string): Promise<RetratoAtividade | null> {
    const emCurso = this.leiturasEmCurso.get(`retrato ${atividadeId}`);
    if (emCurso) await emCurso.catch(() => null);
    return this.baixarRetrato(atividadeId);
  }
  /**
   * 23/12: as OS que o servidor disse que passaram para outro técnico (403 com `foraDoEscopo`). Com a OS aberta, a tela
   * seguia oferecendo "Cheguei"; o técnico pausava o que fazia e só depois via a recusa. Vale enquanto o app está aberto:
   * o Meu dia (com sinal) já não traz a OS, e a cópia guardada fica até o que foi gravado nela subir.
   */
  readonly passaramParaOutro = new Set<string>();
  private async conferirSePassou(atividadeId: string, r: Response) {
    if (r.status !== 403 || this.passaramParaOutro.has(atividadeId)) return;
    const c = await r.json().catch(() => null) as { foraDoEscopo?: boolean } | null;
    if (!c?.foraDoEscopo) return;
    this.passaramParaOutro.add(atividadeId);
    await this.recontar(true);
  }

  private async baixarRetratoAgora(atividadeId: string): Promise<RetratoAtividade | null> {
    if (!this.online() || this.travado) { this.publicar(); return null; }
    const pedidoEm = this.agora();
    try {
      const r = await this.pedir(`/api/tecnico/atividades/${encodeURIComponent(atividadeId)}`, { cache: "no-store" }, this.prazoLeituraMs);
      if (sessaoAcabou(r)) { this.sessaoAcabouAgora(); return null; }
      if (!r.ok) { await this.conferirSePassou(atividadeId, r); return null; }
      this.passaramParaOutro.delete(atividadeId);
      const retrato: RetratoAtividade = await r.json();
      await this.banco.guardarRetrato(retrato, pedidoEm);
      this.semRede = false;
      this.houveContato();
      await this.recontar(true);
      preCarregarFotosDaFicha(retrato);
      return retrato;
    } catch {
      this.semRede = true; this.publicar();
      return null;
    }
  }

  /**
   * 23/12, a OS aberta (em dupla ou alterada pelo escritório): pergunta só a marca do que já foi gravado (poucos bytes) e baixa a OS
   * inteira quando ela mudou. Retrato antigo (sem marca): nada a comparar.
   */
  conferirRetrato(atividadeId: string): Promise<void> {
    return this.umaSoVez(`marca ${atividadeId}`, async () => {
      if (!this.online() || this.travado || this.rodando) return;
      const guardada = (await this.banco.retrato(atividadeId).catch(() => null))?.retrato.marca;
      if (!guardada) return;
      try {
        const r = await this.pedir(`/api/tecnico/atividades/${encodeURIComponent(atividadeId)}?marca=1`, { cache: "no-store" }, this.prazoLeituraMs);
        if (sessaoAcabou(r)) { this.sessaoAcabouAgora(); return; }
        if (!r.ok) await this.conferirSePassou(atividadeId, r);
        else if (((await r.json()) as { marca?: string }).marca !== guardada) await this.baixarRetrato(atividadeId);
      } catch { this.semRede = true; this.publicar(); }
    });
  }

  /** Baixa uma lista (Meu dia / Agenda / Chat), guarda no aparelho e devolve; sem sinal, devolve a guardada. */
  /**
   * `cabecalhos`: fixos, ou calculados a partir da lista que já está guardada (D9: os ids que o aparelho tinha hoje) —
   * a mesma leitura do começo, sem uma ida a mais ao banco do aparelho antes de pedir.
   */
  baixarLista<T>(
    chave: ChaveLista, url: string,
    cabecalhos?: Record<string, string> | ((guardada: T | null) => Record<string, string> | undefined),
  ): Promise<ListaBaixada<T>> {
    // g1-06: o guia do primeiro acesso, o Meu dia e o porteiro pediam o mesmo dia ao mesmo tempo (2 a 3 idas iguais)
    return this.umaSoVez(`lista ${chave} ${url}`, () => this.baixarListaAgora<T>(chave, url, cabecalhos));
  }

  /**
   * g1-07: a lista guardada há menos de `idadeMs` vale (sem ida ao servidor); mais velha, ou nenhuma, baixa de novo.
   * Para o que muda pouco e só serve sem sinal (o catálogo de materiais).
   */
  async listaRecente<T>(chave: ChaveLista, url: string, idadeMs: number): Promise<ListaBaixada<T>> {
    const guardada = await this.banco.ler<{ dados: T; baixadoEm: number }>(chave).catch(() => null);
    const idade = guardada ? this.agora() - guardada.baixadoEm : Infinity;
    if (guardada && idade >= 0 && idade < idadeMs) return { dados: guardada.dados, baixadoEm: guardada.baixadoEm, doAparelho: true };
    return this.baixarLista<T>(chave, url);
  }

  private async baixarListaAgora<T>(
    chave: ChaveLista, url: string,
    cabecalhos?: Record<string, string> | ((guardada: T | null) => Record<string, string> | undefined),
  ): Promise<ListaBaixada<T>> {
    // O banco do aparelho fechado (sessão encerrada, a tela saindo): sem a cópia guardada — nunca uma rejeição solta
    const guardada = await this.banco.ler<{ dados: T; baixadoEm: number }>(chave).catch(() => null);
    // C2/C3: o servidor respondeu com erro — vai junto com a cópia guardada (a tela diz o motivo, não "Sem sinal")
    let erro: string | undefined;
    // A lista vale pelo instante em que foi PEDIDA: o que sobe enquanto ela vem não está nela (lib/tecnico/chegada)
    const baixadoEm = this.agora();
    if (!this.online() || this.travado) this.publicar(); // o indicador já mostra "Offline"
    else {
      try {
        const extra = typeof cabecalhos === "function" ? cabecalhos(guardada?.dados ?? null) : cabecalhos;
        const r = await this.pedir(url, { cache: "no-store", ...(extra && { headers: extra }) }, this.prazoLeituraMs);
        if (sessaoAcabou(r)) { this.sessaoAcabouAgora(); }
        else if (r.ok) {
          let dados: T = await r.json();
          // Troca de técnico no mesmo aparelho: a sessão do navegador já é de outra pessoa e esta tela ainda é a de antes.
          // O dia do outro não entra neste banco nem nesta tela: o app abre a página de quem está com a sessão
          const dono = (dados as { usuarioId?: unknown } | null)?.usuarioId;
          if (this.usuarioId && typeof dono === "string" && dono !== this.usuarioId) {
            this.sessaoAcabouAgora();
            this.aoTrocarDeDono?.();
            return { dados: guardada?.dados ?? null, baixadoEm: guardada?.baixadoEm ?? null, doAparelho: true };
          }
          // A OS de ontem com gravação que ainda não subiu continua no Meu dia (lib/tecnico/saiu-do-dia)
          if (chave === "meuDia") dados = comGravacaoNaFila(dados, guardada?.dados, await this.banco.fila().catch(() => []));
          await this.banco.gravar(chave, { dados, baixadoEm }).catch(() => { /* banco fechado: a lista vale só agora */ });
          this.semRede = false; this.publicar();
          this.houveContato();
          return { dados, baixadoEm, doAparelho: false };
        } else erro = await motivoDaRespostaLista(r);
      } catch { this.semRede = true; this.publicar(); }
    }
    return { dados: guardada?.dados ?? null, baixadoEm: guardada?.baixadoEm ?? null, doAparelho: true, ...(erro && { erro }) };
  }

  /**
   * Deixa no aparelho o retrato de cada atividade (para abrir sem sinal), 2 por vez. g1-07: com `recenteMs`, pula a OS
   * guardada há menos que isso (cada volta ao app rebaixava todas). Abrir a OS sempre busca a cópia nova (contexto).
   */
  async prepararSemSinal(atividadeIds: string[], { recenteMs = 0 }: { recenteMs?: number } = {}) {
    let ids = [...new Set(atividadeIds)];
    if (recenteMs > 0) {
      const agora = Date.now(); // o mesmo relógio de `salvoEm` (banco do aparelho)
      const guardados = await Promise.all(ids.map((id) => this.banco.retrato(id).catch(() => null)));
      ids = ids.filter((_, i) => {
        const idade = guardados[i] ? agora - guardados[i]!.salvoEm : Infinity;
        return !(idade >= 0 && idade < recenteMs);
      });
    }
    const fila = ids;
    const trabalhar = async () => { for (let id = fila.shift(); id; id = fila.shift()) await this.baixarRetrato(id); };
    await Promise.all([trabalhar(), trabalhar()]);
  }

  /* ── sincronizar ── */
  /** Sobe a fila. `forcar` ignora a espera entre tentativas (botão "Sincronizar agora"). */
  sincronizar(forcar = false): Promise<void> {
    // Já rodando: pede mais uma volta ao final (o que entrou na fila no meio também sobe)
    if (this.rodando) { this.deNovo = true; this.forcado ||= forcar; return this.rodando; }
    // Sem sinal não há o que tentar: o indicador fica em "Offline" (antes piscava "Sincronizando…" a cada toque)
    if (!this.online() || this.travado) return this.recontar();
    if (!forcar && this.agora() < this.proximaTentativa) return Promise.resolve();
    this.rodando = (async () => {
      try {
        do { this.deNovo = false; this.forcado = false; await this.rodar(); }
        while (this.deNovo && (this.forcado || (!this.semRede && !this.sessaoExpirada && !this.recusaEnvio)));
      } finally {
        this.rodando = null;
        this.progresso = null;
        this.publicar();
      }
    })();
    this.publicar();
    return this.rodando;
  }

  private async rodar() {
    if (!this.online()) { await this.recontar(); return; }
    // N5/N6/N11: a lembrança dos envios sem resposta certa é lida junto com a fila (sem espera a mais na rodada)
    const [todaLida, incertos] = await Promise.all([this.banco.fila(), this.lerIncertos()]);
    const toda = todaLida.sort((a, b) => a.seq! - b.seq!);
    // Em ordem POR ATIVIDADE: depois de uma recusada, as seguintes da mesma atividade esperam o técnico
    // resolver (tentar de novo ou descartar) — não se conclui por cima de uma resposta que não entrou
    // N9: a recusa por "atividade já concluída" trava à parte — a foto e a resposta gravadas depois dela ainda sobem
    const travada = new Map<string, number>();
    const travadaConcluida = new Map<string, number>();
    const travadaTroca = new Map<string, number>(); // 23/12: a do técnico trocado, idem (o que é do equipamento sobe)
    const travar = (atividadeId: string, seq: number, status?: number | null) => {
      const m = status === STATUS_JA_CONCLUIDA ? travadaConcluida : status === STATUS_TECNICO_TROCADO ? travadaTroca : travada;
      if (!(m.get(atividadeId)! <= seq)) m.set(atividadeId, seq);
    };
    for (const o of toda) if (travaAtividade(o)) travar(o.atividadeId, o.seq!, o.status);
    const passou = (m: Map<string, number>, o: OperacaoFila) => m.has(o.atividadeId) && o.seq! > m.get(o.atividadeId)!;
    const espera = (o: OperacaoFila) => (esperaRecusada(o.tipo) && passou(travada, o))
      || (esperaRecusada(o.tipo, STATUS_JA_CONCLUIDA) && passou(travadaConcluida, o))
      || (esperaRecusada(o.tipo, STATUS_TECNICO_TROCADO) && passou(travadaTroca, o));
    const fila = toda.filter((o) => o.estado === "pendente" && !espera(o));
    // 23/12: a falha passageira de uma gravação que não entra depois de concluída segura o Concluir (e o que vem depois
    // dele) nos próximos lotes desta rodada; dentro do mesmo envio, quem segura é o servidor
    const seguraFechamento = new Set<string>();
    const fechamentoEspera = (o: OperacaoFila) => {
      if (!FECHAM_ATIVIDADE.has(o.tipo) || !seguraFechamento.has(o.atividadeId)) return false;
      travar(o.atividadeId, o.seq!);
      return true;
    };
    const daFila = new Map(fila.map((o) => [o.id, o]));
    const concluidas = new Set(toda.filter((o) => o.tipo === "concluir" && o.estado !== "enviada" && !this.retiradas.has(o.id)).map((o) => o.atividadeId));
    const enviadas = new Set<string>();
    // 23/12: OS que o servidor disse estar com outro técnico; a tela dela muda na hora, sem esperar a próxima consulta
    const trocadas = new Set<string>();
    /** Os tipos que subiram sem OS (SEM_OS): despesa fora de OS e, no CHAT-1, a mensagem sem OS */
    const semOs = new Set<string>();
    /** Fotos do veículo pelo app: os pedidos cujas fotos o servidor confirmou nesta rodada */
    const pedidosFotos: string[] = [];
    let falhouRede = false;
    let recusa: string | null = null;
    // O que é da própria pessoa (primeiro acesso, assinatura, fotos do veículo) sai primeiro: quem só consulta OS tem o envio de OS recusado
    // por inteiro, e a recusa encerra a rodada — atrás de uma fila de OS, a ciência da LGPD e a assinatura não sairiam
    const daPessoa = (o: OperacaoFila) => o.tipo === "primeiroAcesso" || o.tipo === "minhaAssinatura" || o.tipo === "fotosVeiculo";
    // A gravação da versão anterior do app tem a hora do aparelho: vai com a mesma correção do resto do envio
    const desvio = this.horaCerta() - this.agora();
    const paraEnviar = [...fila.filter(daPessoa), ...fila.filter((o) => !daPessoa(o))].map(({ seq: _s, criadoEm: _c, estado: _e, tentativas: _t, erro: _er, status: _st, enviadaEm: _en, osNumero: _os, correcaoNaTela: _ct, conflitos: _cf, acertada, ...op }) => (acertada || !desvio || !op.em ? op : { ...op, em: new Date(Date.parse(op.em) + desvio).toISOString() }));
    // N5/N6/N11: o que saiu num envio sem resposta certa e já não está na fila não precisa mais ser lembrado
    const naFila = new Set(toda.map((o) => o.id));
    const antes = incertos.size;
    for (const id of incertos) if (!naFila.has(id)) incertos.delete(id);
    if (incertos.size !== antes) this.gravarIncertos();
    this.progresso = paraEnviar.length ? { enviadas: 0, total: paraEnviar.length } : null;
    if (this.progresso) this.publicar(); // "Enviadas 0 de N" já no 1º lote (no 3G, ele leva o tempo da subida inteira)
    // Celular ruim: um lote por vez, do tamanho que a rede medida aguenta (a medida muda no meio da rodada)
    // (depois de uma falha de rede, a rodada inteira sobe uma por vez, como antes)
    const maxPorLote = this.umPorVez ? 1 : MAX_LOTE;
    let resto = paraEnviar;
    while (resto.length) {
      const [lote0] = emLotes(resto, undefined, maxPorLote, limiteDoLote(this.vazao, this.prazoEnvioMs));
      resto = resto.slice(lote0.length);
      // B4 (auditoria 05/12): o servidor só segura o resto da atividade DENTRO do mesmo envio. A recusa (ou o adiamento)
      // num lote anterior desta rodada também segura as seguintes da mesma atividade aqui — antes, o "concluir" do lote 3
      // concluía por cima de uma resposta recusada no lote 1, e ela não entrava mais.
      // N5/N6/N11: o que o técnico retirou depois de a fila ser lida não sobe; o lote vira "em envio" já aqui, SEM espera
      // entre a conferência e a marca (retirarPendentes confere a mesma marca)
      const lote = lote0.filter((l) => !espera(daFila.get(l.id)!) && !fechamentoEspera(daFila.get(l.id)!) && !this.retiradas.has(l.id));
      if (!lote.length) continue;
      for (const l of lote) { this.emEnvio.add(l.id); incertos.add(l.id); }
      this.marcaEnvio++;
      try {
        // Antes de sair: se o app fechar no meio, o aparelho ainda sabe que estas podem ter chegado ao servidor
        this.gravarIncertos();
        let res: Response;
        // D-79: a visita já feita inteira (a conclusão está na fila) vai marcada desde a primeira parte do envio
        const feitas = [...concluidas].filter((id) => lote.some((l) => l.atividadeId === id));
        const corpo = JSON.stringify({ operacoes: lote, agora: new Date(this.horaCerta()).toISOString(), ...(feitas.length && { concluidas: feitas }) });
        const saiuEm = this.agora();
        try {
          res = await this.pedir("/api/tecnico/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo, cache: "no-store" }, this.prazoEnvioMs);
        } catch { falhouRede = true; break; }
        // Só envio grande mede a rede (no pequeno, o tempo é quase todo a ida e volta, não a subida)
        if (res.ok && corpo.length >= 100_000) this.vazao = corpo.length / Math.max(1, this.agora() - saiuEm);
        // Sessão vencida ou envio recusado por inteiro (4xx): o servidor não aplicou nada deste lote
        const naoAplicou = () => { for (const l of lote) incertos.delete(l.id); this.gravarIncertos(); };
        if (sessaoAcabou(res)) { this.sessaoAcabouAgora(); naoAplicou(); break; }
        if (!res.ok) {
          // B3 (auditoria 05/12): o servidor respondeu e recusou o envio (sem permissão, erro dele): NÃO é falta de sinal
          const erro = await res.json().then((d: { erro?: unknown } | null) => d?.erro, () => null).catch(() => null);
          recusa = motivoRecusaEnvio(res.status, typeof erro === "string" ? erro : null);
          if (!recusa) falhouRede = true;
          if (definitiva(res.status)) naoAplicou();
          break;
        }
        // Resposta que não é a do sync (proxy, portal de Wi-Fi): tenta de novo mais tarde, sem estourar
        let resultados: ResultadoServidor[];
        try { ({ resultados } = (await res.json()) as { resultados: ResultadoServidor[] }); } catch { falhouRede = true; break; }
        this.houveContato();
        const porId = new Map(resultados.map((r) => [r.id, r]));
        const mudadas: OperacaoFila[] = [];
        const recusouNoLote = new Set<string>();
        for (const op of fila.filter((o) => lote.some((l) => l.id === o.id))) {
          const r = porId.get(op.id);
          // Com o resultado dela (gravada, recusada ou adiada), já não há dúvida se chegou
          if (r) incertos.delete(op.id);
          // B4: o que não entrou (recusado, adiado, erro do servidor) segura o resto da atividade nos próximos lotes. N9: a
          // adiada espera uma recusada DESTE envio, que já travou do jeito dela (a "já concluída" não segura foto e resposta)
          if (!r?.ok && !NAO_TRAVAM.has(op.tipo) && !(r?.adiada && recusouNoLote.has(op.atividadeId))) travar(op.atividadeId, op.seq!, r?.status);
          if (r && !r.ok && !r.adiada && !NAO_TRAVAM.has(op.tipo)) recusouNoLote.add(op.atividadeId);
          if (!r || r.adiada) continue;
          // Falha sem fim numa gravação que não trava: vira recusada (à vista, com "Tentar de novo") e o Concluir segue
          const desistiu = !r.ok && NAO_TRAVAM.has(op.tipo) && falhaPassageira(r.status) && op.tentativas + 1 >= MAX_TENTATIVAS_SEGURANDO;
          if (!r.ok && !desistiu && seguraOFechamento(op.tipo, r.status)) seguraFechamento.add(op.atividadeId);
          if (r.ok) {
            mudadas.push({ ...op, estado: "enviada", enviadaEm: this.agora(), erro: null, status: r.status }); enviadas.add(op.atividadeId);
            if (op.atividadeId === SEM_OS) semOs.add(op.tipo);
            if (op.tipo === "fotosVeiculo") pedidosFotos.push(op.dados.pedidoId);
            // O servidor gravou, mas tem algo a dizer ao técnico (ex.: a série já existia em outro equipamento)
            const aviso = !r.repetida && r.dados && typeof r.dados === "object" ? (r.dados as { aviso?: unknown }).aviso : null;
            if (typeof aviso === "string" && aviso) this.aoAvisar?.(aviso);
          }
          // "A caminho" de uma OS que já é de outro técnico: não há o que resolver (nada foi avisado), sai da fila
          else if (r.status === STATUS_TECNICO_TROCADO && op.tipo === "avisoCliente" && op.dados.evento === "A_CAMINHO") {
            trocadas.add(op.atividadeId);
            await this.banco.remover([op.seq!]);
          }
          else if (definitiva(r.status) || desistiu) {
            if (r.status === STATUS_TECNICO_TROCADO || r.status === 403) trocadas.add(op.atividadeId);
            // Item 15 (A26): o vínculo recusado guarda onde cada equipamento já conta (a tela oferece o "Atender de novo")
            const conflitos = Array.isArray(r.extra?.conflitos) ? r.extra.conflitos as ConflitoNaFila[] : null;
            mudadas.push({ ...op, estado: "erro", erro: r.erro ?? "O escritório não recebeu. Tente de novo.", status: r.status, tentativas: op.tentativas + 1, ...(conflitos?.length ? { conflitos } : {}) });
          }
          else mudadas.push({ ...op, erro: r.erro ?? null, status: r.status, tentativas: op.tentativas + 1 });
        }
        // Primeiro o estado de cada uma (a confirmada vira "enviada"), depois a dúvida sai: nunca uma janela em que a
        // confirmada pareça "pendente e sem dúvida" (retirável)
        await this.banco.atualizar(mudadas);
        this.gravarIncertos();
        this.umPorVez = false; // um envio deu certo: a rede aguenta lotes de novo
        // Celular ruim: o número desce a cada lote confirmado (antes, só no fim da rodada)
        const confirmadas = mudadas.filter((m) => m.estado === "enviada").length;
        if (this.progresso) this.progresso = { ...this.progresso, enviadas: Math.min(this.progresso.total, this.progresso.enviadas + confirmadas) };
        await this.recontar();
      } finally {
        for (const l of lote) this.emEnvio.delete(l.id);
        this.marcaEnvio++;
      }
    }
    this.semRede = falhouRede;
    this.recusaEnvio = recusa;
    if (falhouRede || recusa) {
      // 413 (envio grande demais): como na rede ruim, uma gravação por vez
      if (falhouRede || recusa === motivoRecusaEnvio(413)) this.umPorVez = true;
      this.falhas += 1;
      this.proximaTentativa = this.agora() + Math.min(ESPERA_MAX_MS, 5_000 * 2 ** (this.falhas - 1));
    } else if (!this.sessaoExpirada) {
      this.falhas = 0; this.proximaTentativa = 0;
      this.estado = { ...this.estado, ultimoSync: this.agora() };
    }
    // Retrato novo de cada atividade que subiu: a tela passa a mostrar o que o servidor gravou. Sem OS não há retrato:
    // a mensagem sem OS (CHAT-1) sai da fila assim que o servidor confirma (a tela Chat segura o "Enviando…" até a
    // conversa trazê-la — baixar a conversa aqui a marcaria como lida); a despesa fora de OS baixa "Minhas despesas" e
    // sai da fila o que já subiu antes de a lista ser pedida
    for (const atividadeId of enviadas) {
      if (atividadeId !== SEM_OS) { await this.baixarRetratoDepoisDoEnvio(atividadeId); continue; }
      const pedidoEm = this.agora();
      if (semOs.has("comentario")) await this.banco.limparEnviadas(SEM_OS, pedidoEm, "comentario");
      // A13: o registro do primeiro acesso confirmado sai da fila (o aparelho guarda o "feito" à parte)
      if (semOs.has("primeiroAcesso")) await this.banco.limparEnviadas(SEM_OS, pedidoEm, "primeiroAcesso");
      // Fotos do veículo pelo app: as fotos confirmadas saem da fila (são pesadas) e o aparelho guarda só o pedido
      // atendido — o cartão do Meu dia não volta antes de a lista do dia nova chegar sem ele
      if (semOs.has("fotosVeiculo")) {
        await this.banco.gravar(CHAVE_ENVIADOS, comEnviados(await this.banco.ler<string[]>(CHAVE_ENVIADOS), pedidosFotos));
        await this.banco.limparEnviadas(SEM_OS, pedidoEm, "fotosVeiculo");
      }
      // P-25: a assinatura confirmada sai da fila (a tela "Minha assinatura" passa a mostrá-la como a gravada)
      if (semOs.has("minhaAssinatura")) await this.banco.limparEnviadas(SEM_OS, pedidoEm, "minhaAssinatura");
      if (!semOs.has("despesa") && !semOs.has("despesaEditar") && !semOs.has("despesaExcluir") && !semOs.has("despesaReenviar")) continue;
      const r = await this.baixarLista("despesas", "/api/tecnico/despesas");
      if (!r.doAparelho) await this.banco.limparEnviadas(SEM_OS, pedidoEm);
    }
    for (const atividadeId of trocadas) if (atividadeId !== SEM_OS && !enviadas.has(atividadeId)) await this.baixarRetratoDepoisDoEnvio(atividadeId);
    await this.recontar(true);
    if (enviadas.size) { try { this.aoSincronizar?.(); } catch { /* idem */ } }
  }

  /* ── gatilhos ── */
  ligar() {
    if (this.desligar || typeof window === "undefined") return;
    const conferirESubir = () => { void this.conferirContato().then(() => this.sincronizar()); };
    const aoVoltar = () => { this.semRede = false; this.proximaTentativa = 0; conferirESubir(); };
    const aoCair = () => this.publicar();
    const aoMostrar = () => { if (document.visibilityState === "visible") conferirESubir(); };
    window.addEventListener("online", aoVoltar);
    window.addEventListener("offline", aoCair);
    document.addEventListener("visibilitychange", aoMostrar);
    this.timer = setInterval(() => { void this.conferirContato().then(() => { if (this.estado.pendentes) return this.sincronizar(); }); }, INTERVALO_MS);
    this.desligar = () => {
      window.removeEventListener("online", aoVoltar);
      window.removeEventListener("offline", aoCair);
      document.removeEventListener("visibilitychange", aoMostrar);
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    };
    void this.recontar().then(() => this.sincronizar());
  }
  parar() { this.desligar?.(); this.desligar = null; }
}
