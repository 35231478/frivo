/**
 * Pilha das camadas abertas (gavetas e modais), para quando uma abre dentro da outra (ex.: o
 * modal de edição de um cadastro dentro da gaveta de Configurações):
 *  - Esc fecha SÓ a camada do topo;
 *  - o fundo fica travado enquanto houver qualquer camada aberta: o body e a área que rola do painel (#conteudo-scroll);
 *  - D15: o VOLTAR do celular (e do navegador) também fecha SÓ a camada do topo — ver registrarVoltar.
 */
const pilha: symbol[] = [];
let overflowAntes = "";
/** A rolagem do conteúdo do painel (app/(dashboard)/layout.tsx): é ela que rola, e não o body */
let conteudoTravado: { el: HTMLElement; overflow: string; gutter: string } | null = null;

/** Trava o fundo: o body e a área que rola do painel (sem a barra de rolagem sumir e a tela pular de lado) */
function travarFundo() {
  overflowAntes = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  const el = document.getElementById("conteudo-scroll");
  if (!el) return;
  conteudoTravado = { el, overflow: el.style.overflow, gutter: el.style.scrollbarGutter };
  if (el.scrollHeight > el.clientHeight) el.style.scrollbarGutter = "stable";
  el.style.overflow = "hidden";
}
function soltarFundo() {
  document.body.style.overflow = overflowAntes;
  if (!conteudoTravado) return;
  conteudoTravado.el.style.overflow = conteudoTravado.overflow;
  conteudoTravado.el.style.scrollbarGutter = conteudoTravado.gutter;
  conteudoTravado = null;
}
const soltarDe = new Map<symbol, () => void>();

/** `voltar`: com `fechar`, o voltar do aparelho fecha esta camada (e só ela); `podeSair` pergunta antes (alteração não salva) */
export function abrirCamada(voltar?: OpcoesVoltar): symbol {
  const id = Symbol("camada");
  if (pilha.length === 0 && typeof document !== "undefined") travarFundo();
  pilha.push(id);
  if (voltar) soltarDe.set(id, registrarVoltar(voltar));
  return id;
}

export function fecharCamada(id: symbol) {
  const i = pilha.indexOf(id);
  if (i >= 0) pilha.splice(i, 1);
  if (pilha.length === 0 && typeof document !== "undefined") soltarFundo();
  soltarDe.get(id)?.();
  soltarDe.delete(id);
}

export const noTopo = (id: symbol) => pilha[pilha.length - 1] === id;

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tab/Shift+Tab não saem do painel (foco preso na camada do topo). */
export function prenderFoco(e: KeyboardEvent, painel: HTMLElement | null) {
  if (e.key !== "Tab" || !painel) return;
  const itens = [...painel.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (itens.length === 0) { e.preventDefault(); painel.focus(); return; }
  const primeiro = itens[0], ultimo = itens[itens.length - 1];
  const ativo = document.activeElement as HTMLElement | null;
  if (e.shiftKey && (ativo === primeiro || !painel.contains(ativo))) { e.preventDefault(); ultimo.focus(); }
  else if (!e.shiftKey && (ativo === ultimo || !painel.contains(ativo))) { e.preventDefault(); primeiro.focus(); }
}

/* ───────── D15: o VOLTAR do Android fecha só a camada de cima ───────── */

export interface OpcoesVoltar {
  /** Fecha a camada (o mesmo que o X) */
  fechar: () => void;
  /** Antes de fechar pelo voltar: false = fica (ex.: alteração não salva e a pessoa escolheu continuar) */
  podeSair?: () => boolean | Promise<boolean>;
  /** Cancela a pergunta em andamento (o voltar apertado DE NOVO enquanto ela está na tela = "continuar") */
  cancelarPergunta?: () => void;
}

/**
 * Cada camada aberta (modal, gaveta, tela cheia, câmera, seletor, dica, confirmação) põe UMA entrada no histórico, no
 * MESMO endereço. O voltar do aparelho consome essa entrada: em vez de sair da vista, fecha só a camada do topo
 * (perguntando antes, se ela pedir). Fechar pelo X/Esc/fundo tira a entrada dela (um history.back() que o ouvinte
 * ignora) — e não mexe no histórico se, nesse meio-tempo, a vista já mudou (a entrada do topo não é mais a dela).
 */
interface Volta extends OpcoesVoltar { marca: number; perguntando?: boolean }
const voltas: Volta[] = [];
let proximaMarca = 1;
let ignorar = 0;
let relogioIgnorar: ReturnType<typeof setTimeout> | null = null;
let ouvindo = false;
const CHAVE = "frivoVoltar";
/** Ligado só no app do técnico (o voltar do Android); no escritório (desktop) nada muda */
let ligado = false;
/** O que espera o history.back() de fechar uma camada terminar (ex.: trocar de vista logo depois de fechar) */
const aposVoltar: (() => void)[] = [];

export function ligarVoltar(v: boolean) { ligado = v; }
const esvaziar = () => { for (const f of aposVoltar.splice(0)) f(); };

/**
 * Roda `fn` quando o histórico estiver livre: se uma camada acabou de fechar pelo X (um history.back() ainda a
 * caminho), espera ele chegar — senão o voltar atrasado desfaria a navegação feita logo depois.
 */
export function quandoHistoricoLivre(fn: () => void) {
  if (ignorar > 0) aposVoltar.push(fn); else fn();
}

const historico = () => (typeof window !== "undefined" ? window.history : null);
const marcaAtual = () => {
  const s = historico()?.state as Record<string, unknown> | null | undefined;
  return typeof s?.[CHAVE] === "number" ? (s[CHAVE] as number) : null;
};
function empilharEntrada(marca: number) {
  const h = historico();
  if (!h) return;
  // O estado do Next (e o de quem mais usa o histórico) vai junto: a entrada é a mesma tela
  try { h.pushState({ ...((h.state as object | null) ?? {}), [CHAVE]: marca }, "", window.location.href); } catch { /* sem histórico */ }
}
function voltarIgnorando() {
  const h = historico();
  if (!h) return;
  ignorar++;
  // Se o navegador não disparar o popstate (ex.: não havia para onde voltar), não fica "devendo" um ignorar
  if (relogioIgnorar) clearTimeout(relogioIgnorar);
  relogioIgnorar = setTimeout(() => { ignorar = 0; relogioIgnorar = null; esvaziar(); }, 1500);
  h.back();
}

/**
 * A entrada em que se está é de uma camada que JÁ fechou? Acontece quando duas fecham no mesmo toque ("Mais ações ›
 * Lançar despesa": a folha e a janela aberta por ela): só a do topo tira a própria entrada. A que sobrava era um voltar
 * que não fazia nada e tirava a conta do "Meu dia", que caía em outra OS.
 */
const naEntradaMorta = () => {
  const m = marcaAtual();
  return m !== null && !voltas.some((v) => v.marca === m);
};

function aoVoltar(ev: PopStateEvent) {
  if (ignorar > 0) {
    ignorar--;
    ev.stopImmediatePropagation();
    if (ignorar === 0 && naEntradaMorta()) { voltarIgnorando(); return; }
    if (ignorar === 0) { if (relogioIgnorar) { clearTimeout(relogioIgnorar); relogioIgnorar = null; } esvaziar(); }
    return;
  }
  const topo = voltas[voltas.length - 1];
  if (!topo) {
    // Caiu na entrada de uma camada que já fechou: segue até a tela de verdade (este voltar vale para a vista)
    if (naEntradaMorta()) { ev.stopImmediatePropagation(); historico()?.back(); }
    return;
  }
  // O voltar foi para a camada: a vista (mesmo endereço) e o Next não reagem
  ev.stopImmediatePropagation();
  // Voltar de novo com a pergunta na tela: é "continuar" (a camada fica, com a entrada de volta)
  if (topo.perguntando) { topo.cancelarPergunta?.(); empilharEntrada(topo.marca); return; }
  const r = topo.podeSair ? topo.podeSair() : true;
  if (r === true) {
    voltas.splice(voltas.indexOf(topo), 1);
    topo.fechar();
    if (ignorar === 0 && naEntradaMorta()) voltarIgnorando();
    return;
  }
  // Vai ficar (ou vai perguntar): a entrada volta JÁ — o histórico nunca fica no meio do caminho
  empilharEntrada(topo.marca);
  if (r === false) return;
  topo.perguntando = true;
  void r.then((ok) => {
    topo.perguntando = false;
    if (!ok || !voltas.includes(topo)) return;
    voltas.splice(voltas.indexOf(topo), 1);
    if (marcaAtual() === topo.marca) voltarIgnorando();
    topo.fechar();
  }, () => { topo.perguntando = false; });
}

/**
 * O popstate chega direto na window: ali o navegador chama os ouvintes na ordem em que foram registrados, com captura
 * ou sem. Por isso a pilha se registra ao carregar o módulo, antes de qualquer tela: registrada só na 1ª camada, ela
 * vinha DEPOIS do aviso de sair sem salvar, e fechar um cadastro rápido no celular perguntava "Descartar edições?".
 */
function ouvir() {
  if (ouvindo || typeof window === "undefined") return;
  window.addEventListener("popstate", aoVoltar, true);
  ouvindo = true;
}
ouvir();

/** Liga o voltar a uma camada. Devolve o "soltar" (chamar ao fechar por qualquer caminho). */
export function registrarVoltar(opcoes: OpcoesVoltar): () => void {
  if (typeof window === "undefined" || !ligado) return () => {};
  ouvir();
  const volta: Volta = { ...opcoes, marca: proximaMarca++ };
  voltas.push(volta);
  // A1 (auditoria 05/12): uma camada que FECHOU no mesmo toque (ex.: "Mais ações › Concluir atividade" fecha a folha e
  // abre o Concluir) ainda tem o history.back() dela a caminho — e o navegador já decidiu para onde ele vai. Empilhar
  // agora deixava a entrada desta camada à frente, fora do caminho: o voltar do aparelho saía da OS em vez de fechar o
  // modal. Espera o histórico ficar livre (a camada que fechou antes disso não empilha nada)
  quandoHistoricoLivre(() => { if (voltas.includes(volta)) empilharEntrada(volta.marca); });
  return () => {
    const i = voltas.indexOf(volta);
    if (i < 0) return; // já saiu pelo voltar (a entrada foi consumida)
    voltas.splice(i, 1);
    if (marcaAtual() === volta.marca) voltarIgnorando();
  };
}

/**
 * A entrada do topo do histórico é de uma camada (aberta ou fechando agora)? Trocar de vista nesse momento SUBSTITUI
 * essa entrada (em vez de empilhar por cima dela): fechar pelo X e ir para outra vista no mesmo toque não deixa uma
 * entrada "morta" no histórico (um voltar que não faria nada).
 */
export const entradaDeCamadaNoTopo = () => marcaAtual() !== null;

/** Quantas camadas estão segurando o voltar agora (a raiz do app só trata o voltar quando não há nenhuma) */
export const camadasNoVoltar = () => voltas.length;

/** Só para os testes: zera o estado do módulo */
export function _zerarVoltar() {
  voltas.length = 0; ignorar = 0; proximaMarca = 1; aposVoltar.length = 0; ligado = false;
  if (relogioIgnorar) { clearTimeout(relogioIgnorar); relogioIgnorar = null; }
  if (ouvindo && typeof window !== "undefined") window.removeEventListener("popstate", aoVoltar, true);
  ouvindo = false;
}
