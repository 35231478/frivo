"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PointerEventReact, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, GripVertical, RotateCcw, CirclePlus, Settings2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import { posicaoFlutuante, type PosicaoFlutuante } from "@/lib/ui/flutuante";
import { cliqueAbreLinha, destinoDoClique, teclaAbreLinha } from "@/lib/listagem/abrir-linha";
import { PLANILHA } from "@/lib/planilha";
import { pisoDoConteudo } from "@/lib/listagem/caber";
import { BarraCartoes } from "@/components/listagem/barra-cartoes";
import { useLinhasSelecionadas } from "@/components/listagem/selecao-linhas";
import { ALTURA_BARRA, colunasPresas, deslocamentoBarra, fundoVisivel } from "@/lib/listagem/rolagem-horizontal";
import { colunasQueSaem, folgaParaQuemCorta, LARGURA_ELASTICA, larguraQueSobra, sobraParaQuemCorta, largurasQueCabem, ordemDeSaida, pisoDaColuna, pisoDoTitulo, pisoMedidoDoTitulo } from "@/lib/listagem/caber";
import { deslocamentoCabecalho, ID_ROLAGEM, VAR_TOPO_PRESO } from "@/lib/listagem/barra-presa";
import { useSobraEspalhada } from "@/components/listagem/espalhar-sobra";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import {
  ajustarPreferencia, chaveTabela, colunasVistas, LARGURA_MIN, lerPreferenciaTabela, moverColuna, ocultasEfetivas, ordenarColunas, PREFERENCIA_VAZIA,
  preferenciaVazia, type PreferenciaTabela,
} from "@/lib/preferencias";

/**
 * A tabela profissional das telas de lista (PR B): UM componente para Orçamentos, OS, Contas a
 * Receber/Pagar, Notas fiscais, Medições e os cadastros.
 *
 * - Colunas declaradas (id, título, alinhamento, largura, mínima, obrigatória, escondida por padrão).
 * - Cabeçalho com a borda arrastável (ponteiro; respeita a mínima; duplo clique volta ao padrão).
 * - Menu "Colunas": mostrar/esconder (as obrigatórias ficam travadas), REORDENAR (arrastar a alça com o
 *   mouse ou o dedo, ou as setas ↑ ↓ do teclado na alça) e "Restaurar padrão" (larguras, colunas e ordem).
 *   As colunas fixas (checkbox, ações) não se movem.
 * - Estilo PLANILHA único (lib/planilha): 13px em tudo, cabeçalho 10px maiúsculo, R$ à direita com
 *   números tabulares, código com a mesma fonte em todas as telas, nome só em peso.
 * - Preferência POR USUÁRIO (larguras + colunas + ordem) pela rota /api/preferencias/tabela:<tela>, com o
 *   localStorage como reserva enquanto carrega ou se a API falhar.
 * - No celular não há tabela: a tela passa os seus cartões em `cartoes`, e a barra Selecionar a página e Ordenar vem
 *   em cima deles. Com os cartões fora daqui, ela entra no `<LugarBarraCartoes tela>` que a tela puser acima deles.
 *
 * As células chegam prontas (ReactNode): a página do servidor monta os links e pílulas como sempre fez
 * e o componente cuida só de larguras, colunas visíveis e estilo. Uma coluna SEM `largura` é a
 * elástica (ocupa o que sobra); cada tela precisa de pelo menos uma, senão o navegador estica todas.
 *
 * A LINHA INTEIRA abre o registro quando a tela dá o `href` da linha (lib/listagem/abrir-linha):
 * clique em qualquer célula, menos nos controles (checkbox, ações, links, campos) e nas colunas
 * fixas; Ctrl/⌘ + clique e o botão do meio abrem em nova aba; a linha entra no Tab e abre no Enter.
 * O link do número/nome continua existindo (botão direito › abrir em nova aba).
 */
/**
 * O texto que não quebra nem tem reticências próprias para na borda da coluna, e não por cima da vizinha. No papel sai inteiro.
 * As reticências contam até o respiro da direita: sem ele (a vizinha tem o dela), a data que passava 4 px continua inteira.
 * A cópia que mede as colunas (medirColunas) não tem a marca e guarda o respiro: as larguras não mudam.
 */
const NA_COLUNA = "overflow-x-clip text-ellipsis print:overflow-visible";
const ATE_A_BORDA = "[table[data-tabela-planilha]_&]:pr-0";
/**
 * Coluna presa à direita: fundo sólido (o conteúdo que rola por baixo não aparece) acompanhando a zebra, o realce do
 * mouse e a seleção da linha, com uma sombra fina na borda esquerda.
 */
const GRUDADA_TD = "sticky right-0 z-[1] bg-white group-even/linha:bg-surface-alt group-hover/linha:bg-primary-50 group-data-[selecionada]/linha:bg-primary-50 shadow-[-6px_0_6px_-6px_rgb(0_0_0/0.18)]";
const GRUDADA_TH = "sticky right-0 z-[2] bg-surface-alt shadow-[-6px_0_6px_-6px_rgb(0_0_0/0.18)]";
/**
 * Coluna presa à esquerda (a primeira de dados, e a caixa de seleção antes dela): o mesmo fundo sólido da grudada, com
 * a sombra fina na borda direita só na última presa. O `left` de cada uma vai no style (lib/listagem/rolagem-horizontal).
 */
const PRESA_TD = "sticky z-[1] bg-white group-even/linha:bg-surface-alt group-hover/linha:bg-primary-50 group-data-[selecionada]/linha:bg-primary-50";
const PRESA_TH = "sticky z-[2] bg-surface-alt";
/**
 * A barra desenhada (não a do sistema): no Mac a barra nativa é sobreposta e some sozinha — a flutuante tem de estar
 * SEMPRE à vista. Trilho claro, alça na cor do texto apagado; no Firefox, a fina com as mesmas cores.
 */
const BARRA_DESENHADA = "[scrollbar-width:thin] [scrollbar-color:rgb(0_0_0/0.3)_transparent] [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar-track]:bg-surface-alt [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-ink/30 hover:[&::-webkit-scrollbar-thumb]:bg-ink/50";
/**
 * O cabeçalho preso no alto (`cabecalhoPreso`): a distância vem da barra presa da lista (lib/listagem/barra-presa). Sem
 * a barra, encosta no topo: desconta o respiro da área que rola (p-4 sm:p-6), senão uma linha passa por cima dele.
 */
const TH_NO_ALTO = "sticky z-[4] top-[var(--topo-preso,-1rem)] sm:top-[var(--topo-preso,-1.5rem)] bg-surface-alt shadow-[inset_0_-1px_0_rgb(0_0_0/0.1)] print:static print:shadow-none";
/** O título das colunas nas listas do financeiro e do comercial: letra normal, como no Conta Azul (as operacionais, em maiúsculas) */
const TH_CONTA_AZUL = "text-xs normal-case tracking-normal py-1.5";
const PRESA_SOMBRA = "shadow-[6px_0_6px_-6px_rgb(0_0_0/0.18)]";

export interface ColunaPro {
  id: string;
  /** Texto do cabeçalho (e do menu "Colunas") */
  titulo: string;
  /** O que a coluna é, quando o título curto não diz tudo (dica ao passar o mouse no cabeçalho e no menu "Colunas") */
  dica?: string;
  /** A `dica` também fica num ⓘ ao lado do título (as colunas que têm a ajuda no Conta Azul) */
  dicaVisivel?: boolean;
  /** Conteúdo do cabeçalho no lugar do título (ex.: o checkbox de selecionar a página); o título vai para o leitor de tela */
  cabecalho?: ReactNode;
  /** Cabeçalho visualmente vazio (coluna de ações): o título fica só para o leitor de tela */
  semTitulo?: boolean;
  alinhar?: "esquerda" | "direita" | "centro";
  /** Largura padrão em px. Sem largura = coluna elástica */
  largura?: number;
  /** Largura mínima ao arrastar (px) */
  minimo?: number;
  /** Coluna elástica: o espaço que as outras deixam para ela quando falta largura (padrão: LARGURA_ELASTICA) */
  reserva?: number;
  /** Não pode ser escondida */
  obrigatoria?: boolean;
  /** Escondida por padrão (o usuário liga no menu) */
  oculta?: boolean;
  /** Coluna acrescentada depois, com `oculta`: não aparece sozinha para quem já escolheu as colunas (lib/preferencias) */
  nova?: boolean;
  /**
   * Sai quando a tabela não cabe na tela (1 sai primeiro; lib/listagem/caber), para não rolar na horizontal. Só para
   * quem não escolheu as colunas: a coluna continua no menu "Colunas", desmarcada, e quem a liga passa a vê-la sempre.
   * Sem ordem declarada, a coluna sai na ordem automática (ordemDeSaida): texto antes de valor, da direita para a
   * esquerda; a declarada vem antes da automática.
   */
  saiSemEspaco?: number;
  /**
   * false: a coluna não encolhe quando falta espaço (lib/listagem/caber, largurasQueCabem). Por padrão encolhem todas,
   * cada uma até o seu piso (pisoDaColuna: o valor fica inteiro); coluna sem título e coluna fixa nunca encolhem.
   */
  encolhe?: boolean;
  /** Com `larguraReal`: a coluna que fica com o espaço que sobra numa tela larga (a largura declarada é o mínimo dela) */
  cresce?: boolean;
  /** Coluna de serviço (checkbox, ações): não redimensiona, não entra no menu e é sempre visível */
  fixa?: boolean;
  /**
   * Fica presa à direita quando a tabela rola na horizontal (ex.: as ações da linha, que numa gaveta estreita
   * sumiriam depois da última coluna)
   */
  grudada?: boolean;
  /** Chave de ordenação (o cabeçalho vira botão quando a tabela recebe `ordenacao`) */
  ordenar?: string;
  /** Classes extras do <td> (ex.: "truncate") */
  classe?: string;
}

export interface LinhaPro {
  id: string;
  celulas: Record<string, ReactNode>;
  /** Classes extras do <tr> (ex.: linha vermelha de atrasado) */
  classe?: string;
  /** Atributos extras do <tr> (data-*) */
  atributos?: Record<string, string | undefined>;
  /** title de cada célula (o texto inteiro no hover de uma célula truncada) */
  titulos?: Record<string, string | undefined>;
  /**
   * O registro que a linha inteira abre (sem ele e sem `aoAbrir` a linha é só leitura; quem não tem permissão não
   * recebe nenhum dos dois)
   */
  href?: string;
  /**
   * O que abrir a linha faz nesta aba, no lugar de ir ao `href` (ex.: a visualização rápida numa gaveta).
   * Ctrl/⌘ + clique e o botão do meio continuam abrindo o `href` em nova aba. Sem `href` (ex.: o cadastro que edita
   * numa gaveta), a linha abre só pelo `aoAbrir`, nesta aba.
   */
  aoAbrir?: () => void;
  /**
   * O grupo da linha (ex.: o mês dos Retornos). Quando ele muda de uma linha para a seguinte, a tabela põe antes uma linha
   * de título na largura inteira, com o `titulo` à esquerda e o `resumo` à direita. As linhas chegam já na ordem dos grupos.
   */
  grupo?: GrupoLinhaPro;
}

export interface GrupoLinhaPro { chave: string; titulo: ReactNode; resumo?: ReactNode }

export interface OrdenacaoPro { ativa: string | null; dir: "asc" | "desc"; onOrdenar: (k: string) => void }

export interface TabelaProProps {
  /** Só no papel: o total, na folha da última linha */
  fechoImpresso?: ReactNode;
  /** Identifica a tela na preferência ("orcamentos", "cadastro-produtos") */
  tela: string;
  colunas: ColunaPro[];
  linhas: LinhaPro[];
  ordenacao?: OrdenacaoPro;
  /** Os cartões do celular (a tabela some abaixo da quebra) */
  cartoes?: ReactNode;
  /** O que vai à esquerda na faixa de cima da tabela (contador, totais…); o botão "Colunas" fica à direita */
  barra?: ReactNode;
  /** O que vai à direita da faixa, antes do "Colunas" (ex.: a troca lista/cartões) */
  barraDireita?: ReactNode;
  /** Quebra entre cartões e tabela: "md" (listas) ou "sm" (cadastros) */
  quebra?: "sm" | "md";
  className?: string;
  /** Sem linhas, o cabeçalho continua e isto entra no lugar delas, na largura toda (como no Conta Azul) */
  vazia?: ReactNode;
  /** Atributos extras do <table> (data-* que os testes de cada tela já usam) */
  atributos?: Record<string, string | boolean | undefined>;
  /**
   * Onde a preferência (larguras, colunas, ordem) fica: "usuario" (padrão: a rota do usuário do painel + o navegador) ou
   * "navegador" (só o localStorage — fora do painel, como o portal do cliente, que não tem o usuário interno).
   */
  preferencia?: "usuario" | "navegador";
  /**
   * A tela mudou de nome porque as colunas mudaram (ids novos): sem preferência na tela nova, a da tela antiga é lida
   * uma vez, passa pelo `migrar` (null = nada a trazer) e fica gravada na nova. A antiga fica como estava.
   */
  preferenciaAntiga?: PreferenciaAntiga;
  /**
   * O id do elemento, no alto da tela, onde o botão "Colunas" fica (como no Field: Colunas ao lado de Filtrar e
   * Nova OS). Sem ele, o botão fica na faixa de cima da tabela.
   */
  slotColunas?: string;
  /**
   * Como no Field (pedido do Edione, 23/12): cada coluna fica com a largura declarada. Nenhuma encolhe nem some por falta
   * de espaço: a tabela rola para o lado, com a primeira coluna e a de ações presas nas pontas.
   */
  larguraReal?: boolean;
  /**
   * O cabeçalho fica à vista ao rolar a página, embaixo da barra presa da lista (components/listagem/barra-presa).
   * A tabela que cabe usa `sticky`; a que rola na horizontal desce o cabeçalho a cada rolagem.
   */
  cabecalhoPreso?: boolean;
  /**
   * Como no Conta Azul: escolher as colunas é um ⊕ no fim do cabeçalho da tabela (na última coluna de serviço, a de
   * ações), no lugar do botão "Colunas" da faixa de cima. Sem coluna de serviço no fim, entra uma estreita só para ele.
   * É o padrão das listas do financeiro e do comercial; as operacionais (OS, equipamentos…) seguem o Field, sem isto.
   */
  colunasNoCabecalho?: boolean;
}

export interface PreferenciaAntiga { tela: string; migrar: (p: PreferenciaTabela) => PreferenciaTabela | null }

const ALINHAR = { esquerda: "text-left", direita: "text-right", centro: "text-center" } as const;
/**
 * A reserva no navegador é de cada usuário (navegador compartilhado: um não vê nem sobe as colunas do outro).
 * Sem o usuário (a tabela montada fora do painel), a chave de antes.
 */
export const chaveLocalTabela = (chave: string, usuarioId?: string | null) => (usuarioId ? `frivo:${chave}:${usuarioId}` : `frivo:${chave}`);

/**
 * A preferência da tabela: o localStorage responde na hora (sem piscar depois do carregamento) e a
 * rota do usuário vem por trás. Quando o servidor tem a preferência, ela vence e atualiza a reserva;
 * quando ele não tem nada e o navegador tem, a do navegador sobe (quem já ajustou não perde).
 * Cada mudança grava nos dois: no navegador na hora e no servidor depois de uma pausa curta.
 */
export function usePreferenciaTabela(tela: string, colunas: ColunaPro[], noServidor = true, antiga?: PreferenciaAntiga) {
  const chave = chaveTabela(tela);
  const { usuarioId } = usePermissoes();
  const local = chaveLocalTabela(chave, usuarioId);
  const [pref, setPref] = useState<PreferenciaTabela>(PREFERENCIA_VAZIA);
  const colunasRef = useRef(colunas);
  colunasRef.current = colunas;
  const antigaRef = useRef(antiga);
  antigaRef.current = antiga;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendente = useRef<PreferenciaTabela | null>(null);

  const gravarLocal = useCallback((p: PreferenciaTabela) => {
    try { localStorage.setItem(local, JSON.stringify(p)); } catch { /* navegador sem storage: segue sem reserva */ }
  }, [local]);
  const enviar = useCallback((p: PreferenciaTabela) => {
    if (!noServidor) return;
    fetch(`/api/preferencias/${chave}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p), keepalive: true }).catch(() => {});
  }, [chave, noServidor]);

  useEffect(() => {
    let doNavegador: PreferenciaTabela | null = null;
    try {
      const raw = localStorage.getItem(local);
      if (raw) { doNavegador = ajustarPreferencia(lerPreferenciaTabela(JSON.parse(raw)), colunasRef.current); setPref(doNavegador); }
    } catch { /* JSON torto ou sem storage: ignora */ }
    let vivo = true;
    // Sem preferência na tela nova: a da tela antiga (navegador e, por cima, o servidor), migrada, vira a da nova
    const trazerDaAntiga = async () => {
      const antiga = antigaRef.current;
      if (!antiga) return;
      let valor: unknown = null;
      try { const raw = localStorage.getItem(chaveLocalTabela(chaveTabela(antiga.tela), usuarioId)); if (raw) valor = JSON.parse(raw); } catch { /* ignora */ }
      if (noServidor) {
        const j = await fetch(`/api/preferencias/${chaveTabela(antiga.tela)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { valor?: unknown } | null;
        if (j?.valor) valor = j.valor;
      }
      if (!vivo || !valor) return;
      const migrada = antiga.migrar(lerPreferenciaTabela(valor));
      if (!migrada) return;
      const p = ajustarPreferencia(migrada, colunasRef.current);
      setPref(p); gravarLocal(p); enviar(p);
    };
    if (!noServidor) {
      if (!doNavegador) void trazerDaAntiga();
      return () => { vivo = false; };
    }
    fetch(`/api/preferencias/${chave}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { valor?: unknown } | null) => {
        if (!vivo || !j) return;
        if (j.valor) {
          const p = ajustarPreferencia(lerPreferenciaTabela(j.valor), colunasRef.current);
          setPref(p); gravarLocal(p);
        } else if (doNavegador && !preferenciaVaziaLocal(doNavegador)) {
          enviar(doNavegador);
        } else if (!doNavegador) {
          void trazerDaAntiga();
        }
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [chave, local, gravarLocal, enviar, noServidor, usuarioId]);

  const gravar = useCallback((p: PreferenciaTabela) => {
    setPref(p); gravarLocal(p);
    if (timer.current) clearTimeout(timer.current);
    pendente.current = p;
    timer.current = setTimeout(() => { timer.current = null; pendente.current = null; enviar(p); }, 600);
  }, [gravarLocal, enviar]);
  // Saiu da tela (ou fechou a aba) antes da espera: grava na hora, senão a escolha se perde e a lista volta como era
  useEffect(() => {
    const descarregar = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const p = pendente.current;
      pendente.current = null;
      if (p) enviar(p);
    };
    window.addEventListener("pagehide", descarregar);
    return () => { window.removeEventListener("pagehide", descarregar); descarregar(); };
  }, [enviar]);

  return { pref, gravar };
}
const preferenciaVaziaLocal = preferenciaVazia;

/**
 * O roteador do App Router, ou nada fora dele (testes de componente montam a tabela sem o Next em
 * volta): a mesma quantidade de hooks nos dois casos, então a ordem não muda.
 */
function useRoteadorSeguro() {
  try { return useRouter(); } catch { return null; }
}

/** Abre o registro da linha: aqui (roteador) ou em nova aba */
export function abrirRegistro(href: string, destino: "mesma-aba" | "nova-aba", roteador: { push: (h: string) => void } | null) {
  if (destino === "nova-aba") { window.open(href, "_blank", "noopener"); return; }
  if (roteador) roteador.push(href); else window.location.assign(href);
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A coluna estreita do ⊕, quando a tabela não termina numa coluna de serviço (`colunasNoCabecalho`) */
const COLUNA_ESCOLHER: ColunaPro = { id: "escolher-colunas", titulo: "Escolher colunas", fixa: true, semTitulo: true, largura: 44, alinhar: "direita" };

export function TabelaPro({ tela, colunas, linhas, ordenacao, cartoes, barra, barraDireita, quebra = "md", className, atributos, preferencia = "usuario", preferenciaAntiga, slotColunas, larguraReal = false, colunasNoCabecalho, cabecalhoPreso, vazia, fechoImpresso }: TabelaProProps) {
  const { pref, gravar } = usePreferenciaTabela(tela, colunas, preferencia === "usuario", preferenciaAntiga);
  // O botão "Colunas" no alto da tela (o elemento com o id `slotColunas`), quando a tela pede
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot(slotColunas ? document.getElementById(slotColunas) : null); }, [slotColunas]);
  const [lugarBarra, setLugarBarra] = useState<Element | null>(null);
  useEffect(() => { setLugarBarra(document.querySelector(`[data-lugar-barra-cartoes="${tela}"]`)); }, [tela]);
  const roteador = useRoteadorSeguro();
  // Linhas marcadas (seleção em massa ou seleção simples da lista em volta): ganham o realce permanente
  const selecionados = useLinhasSelecionadas();
  // Largura ao vivo enquanto arrasta (só grava ao soltar)
  const [arrastando, setArrastando] = useState<{ id: string; px: number } | null>(null);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // O menu "Colunas" abre em portal, fixo na tela (lib/ui/flutuante): nunca recortado pela altura da tabela
  const listaMenuRef = useRef<HTMLDivElement>(null);
  const botaoMenuRef = useRef<HTMLButtonElement>(null);
  const [posMenu, setPosMenu] = useState<PosicaoFlutuante | null>(null);
  const reposicionar = useCallback(() => {
    const r = botaoMenuRef.current?.getBoundingClientRect();
    if (r) setPosMenu(posicaoFlutuante(r, { largura: window.innerWidth, altura: window.innerHeight }, 420));
  }, []);
  useLayoutEffect(() => { if (menu) reposicionar(); else setPosMenu(null); }, [menu, reposicionar]);
  useEffect(() => {
    if (!menu) return;
    // A página rolou (não o próprio menu) ou a janela mudou: o menu acompanha o botão
    const onScroll = (e: Event) => { if (!listaMenuRef.current?.contains(e.target as Node)) reposicionar(); };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", reposicionar);
    return () => { window.removeEventListener("scroll", onScroll, true); window.removeEventListener("resize", reposicionar); };
  }, [menu, reposicionar]);

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (menuRef.current?.contains(alvo) || listaMenuRef.current?.contains(alvo)) return;
      setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [menu]);

  // A ordem do usuário (as fixas não se movem); durante o arraste no menu, a ordem prevista
  const [arrasteColuna, setArrasteColuna] = useState<{ id: string; ordem: string[] } | null>(null);
  const ordenadas = useMemo(() => {
    const lista = ordenarColunas(colunas, arrasteColuna?.ordem ?? pref.ordem);
    const fim = lista.at(-1);
    const semLugar = !!colunasNoCabecalho && !slotColunas && !(fim?.fixa && fim.cabecalho === undefined);
    return semLugar ? [...lista, COLUNA_ESCOLHER] : lista;
  }, [colunas, pref.ordem, arrasteColuna, colunasNoCabecalho, slotColunas]);
  // A largura da área da tabela (medida na rolagem, abaixo): para a tabela caber sem rolar (lib/listagem/caber)
  const [larguraCaixa, setLarguraCaixa] = useState(0);
  // A largura gravada (não a do arraste em curso): a coluna que se arrasta não faz outra sumir nem encolher no meio do gesto
  const larguraDesenho = (c: ColunaPro): number | undefined => pref.larguras[c.id] ?? c.largura;
  // O piso de cada coluna de texto que encolhe (undefined: não encolhe)
  const pisoDe = (c: ColunaPro): number | undefined => {
    const l = larguraDesenho(c);
    if (c.fixa || c.semTitulo || c.encolhe === false || typeof l !== "number") return undefined;
    return pisoDaColuna(c.titulo, l, { ordenavel: !!(c.ordenar && ordenacao), minimo: c.minimo ?? pisoDoConteudo(c.titulo), valor: c.alinhar === "direita" });
  };
  const ocultas = useMemo(() => {
    const base = ocultasEfetivas(pref, colunas);
    if (larguraReal) return base;
    // Quem escolheu as colunas no menu vê exatamente o que escolheu (as de texto ainda encolhem, abaixo)
    if (pref.ocultas) return base;
    const candidatas = ordenadas.filter((c) => c.fixa || !base.has(c.id));
    // Sai coluna só se nem encolhidas as colunas couberem: a ordem da lista (saiSemEspaco) e depois a automática
    // (lib/listagem/caber, ordemDeSaida), para nenhuma lista rolar para o lado
    const fila = ordemDeSaida(candidatas.map((c) => ({
      id: c.id, sai: c.saiSemEspaco, fixa: c.fixa, obrigatoria: c.obrigatoria, semTitulo: c.semTitulo, valor: c.alinhar === "direita",
    })));
    const saem = colunasQueSaem(
      candidatas.map((c) => ({ id: c.id, largura: pisoDe(c) ?? larguraDesenho(c) ?? c.reserva, sai: fila.get(c.id) })),
      larguraCaixa,
    );
    return saem.size ? new Set([...base, ...saem]) : base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pref, colunas, ordenadas, larguraCaixa, larguraReal]);
  const visiveis = useMemo(() => ordenadas.filter((c) => c.fixa || !ocultas.has(c.id)), [ordenadas, ocultas]);
  // As de texto encolhem até a soma caber
  const encolhidas = useMemo(
    () => {
      const medidas = visiveis.map((c) => ({ id: c.id, largura: larguraDesenho(c) ?? c.reserva, piso: pisoDe(c) }));
      if (!larguraReal) return largurasQueCabem(medidas, larguraCaixa);
      // Largura real: ninguém encolhe; o que sobra vai para uma coluna só (a que a pessoa ajustou fica como ela deixou)
      return larguraQueSobra(medidas, quemCresce(visiveis, pref.larguras)?.id, larguraCaixa);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visiveis, pref.larguras, larguraCaixa, larguraReal],
  );
  // A coluna com folga cede para a que corta (lib/listagem/caber, folgaParaQuemCorta), pelo conteúdo desta página
  const [{ conteudo, titulos }, setMedidas] = useState<MedidasDasColunas>(SEM_MEDIDAS);
  const comFolga = useMemo(() => {
    if (!conteudo.size || !(larguraCaixa > 0)) return SEM_MEDIDA;
    const fixada = (c: ColunaPro) => encolhidas.get(c.id) ?? larguraDesenho(c);
    if (larguraReal) {
      // Largura real: ninguém encolhe. O que sobra na tela larga vai antes para a que corta ou quebra linha (Equipe)
      return sobraParaQuemCorta(visiveis.map((c) => ({
        id: c.id, largura: larguraDesenho(c) ?? c.reserva ?? LARGURA_ELASTICA, natural: conteudo.get(c.id) ?? 0,
        parada: !!c.fixa || pref.larguras[c.id] !== undefined,
      })), quemCresce(visiveis, pref.larguras)?.id, larguraCaixa);
    }
    const elasticas = visiveis.filter((c) => fixada(c) === undefined);
    // A coluna de ações (sem título) cede o que sobra ao lado do botão, mas nunca recebe; a de marcar não muda
    const deServico = (c: ColunaPro) => !!c.fixa && (c.cabecalho !== undefined || (conteudo.get(c.id) ?? 0) >= (fixada(c) ?? 0));
    const titulo = (c: ColunaPro) => {
      const t = titulos.get(c.id);
      return t ? pisoMedidoDoTitulo(c.titulo, t.linha, t.palavra) : pisoDoTitulo(c.titulo, !!(c.ordenar && ordenacao));
    };
    const resto = larguraCaixa - visiveis.reduce((s, c) => s + (fixada(c) ?? 0), 0);
    const novas = folgaParaQuemCorta(visiveis.map((c) => ({
      id: c.id, largura: fixada(c) ?? Math.max(c.reserva ?? LARGURA_ELASTICA, Math.floor(resto / elasticas.length)),
      // O título partido no meio da palavra também é corte
      natural: Math.max(conteudo.get(c.id) ?? 0, c.fixa ? 0 : titulo(c)),
      // O conteúdo já está medido: de resto, basta o título caber (a elástica guarda a reserva dela)
      piso: fixada(c) === undefined ? c.reserva ?? LARGURA_ELASTICA : Math.max(c.minimo ?? 0, c.fixa && c.semTitulo ? LARGURA_MIN : titulo(c)),
      // A que a pessoa ajustou e a que a lista não deixa encolher ficam como estão
      parada: !conteudo.has(c.id) || deServico(c) || pref.larguras[c.id] !== undefined || (c.encolhe === false && fixada(c) !== undefined),
    })));
    // Uma elástica fica sem largura, com o que as outras deixam: a maior. Com duas, o navegador daria metade a cada uma,
    // e a que corta (o Veículo do Histórico de viagens) não receberia o que sobra na outra
    const maior = elasticas.reduce<ColunaPro | undefined>((m, c) => (!m || (novas.get(c.id) ?? 0) > (novas.get(m.id) ?? 0) ? c : m), undefined);
    if (novas.size) for (const c of elasticas) if (c !== maior) novas.set(c.id, novas.get(c.id) ?? Math.max(c.reserva ?? LARGURA_ELASTICA, Math.floor(resto / elasticas.length)));
    if (maior) novas.delete(maior.id);
    return novas;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiveis, encolhidas, conteudo, titulos, pref.larguras, larguraCaixa, larguraReal]);
  const largura = (c: ColunaPro): number | undefined => {
    if (arrastando?.id === c.id) return arrastando.px;
    return comFolga.get(c.id) ?? encolhidas.get(c.id) ?? larguraDesenho(c);
  };
  const minimo = (c: ColunaPro) => c.minimo ?? LARGURA_MIN;
  // Soma das larguras fixas (+ um respiro para a elástica): abaixo disso a tabela rola na horizontal
  const minWidth = visiveis.reduce((s, c) => s + (largura(c) ?? c.reserva ?? 160), 0);

  const iniciarArraste = (c: ColunaPro) => (e: PointerEventReact<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const th = e.currentTarget.parentElement as HTMLElement;
    const inicio = th.getBoundingClientRect().width || largura(c) || 160;
    const x0 = e.clientX;
    const alvo = e.currentTarget;
    alvo.setPointerCapture?.(e.pointerId);
    let atual = Math.round(inicio);
    const mover = (ev: PointerEvent) => { atual = Math.max(minimo(c), Math.round(inicio + (ev.clientX - x0))); setArrastando({ id: c.id, px: atual }); };
    const soltar = () => {
      alvo.removeEventListener("pointermove", mover); alvo.removeEventListener("pointerup", soltar); alvo.removeEventListener("pointercancel", soltar);
      setArrastando(null);
      gravar({ ...pref, larguras: { ...pref.larguras, [c.id]: atual } });
    };
    alvo.addEventListener("pointermove", mover); alvo.addEventListener("pointerup", soltar); alvo.addEventListener("pointercancel", soltar);
  };
  const restaurarLargura = (c: ColunaPro) => {
    if (!(c.id in pref.larguras)) return;
    const larguras = { ...pref.larguras }; delete larguras[c.id];
    gravar({ ...pref, larguras });
  };
  const alternar = (c: ColunaPro) => {
    if (c.obrigatoria || c.fixa) return;
    const prox = new Set(ocultas);
    if (prox.has(c.id)) prox.delete(c.id); else prox.add(c.id);
    gravar({ ...pref, ocultas: colunas.filter((x) => prox.has(x.id)).map((x) => x.id), ...colunasVistas(colunas) });
  };
  const restaurar = () => { gravar(PREFERENCIA_VAZIA); setMenu(false); setAviso("Colunas restauradas ao padrão."); };
  const personalizada = !preferenciaVazia(pref);
  const noMenu = ordenadas.filter((c) => !c.fixa);
  // "Pesquisar coluna" (sem acento e sem caixa) e "Todas as colunas" (as obrigatórias ficam sempre)
  const [filtroColunas, setFiltroColunas] = useState("");
  useEffect(() => { if (!menu) setFiltroColunas(""); }, [menu]);
  const noMenuFiltrado = filtroColunas ? noMenu.filter((c) => semAcento(c.titulo).includes(semAcento(filtroColunas.trim()))) : noMenu;
  const escondiveis = noMenu.filter((c) => !c.obrigatoria);
  const todasVisiveis = escondiveis.every((c) => !ocultas.has(c.id));
  const alternarTodas = () => {
    gravar({ ...pref, ocultas: todasVisiveis ? escondiveis.map((c) => c.id) : [], ...colunasVistas(colunas) });
    setAviso(todasVisiveis ? "Só as colunas obrigatórias ficaram." : "Todas as colunas à vista.");
  };

  // ── Reordenar no menu: teclado (setas na alça) e arrastar (mouse ou dedo) ──
  const [aviso, setAviso] = useState("");
  const itensMenu = useRef(new Map<string, HTMLElement>());
  const focarAlca = useRef<string | null>(null);
  useEffect(() => {
    if (!focarAlca.current) return;
    (itensMenu.current.get(focarAlca.current)?.querySelector("[data-mover-coluna]") as HTMLElement | null)?.focus();
    focarAlca.current = null;
  });
  const reordenar = (id: string, para: number) => {
    const ids = noMenu.map((c) => c.id);
    const ordem = moverColuna(ids, id, para);
    if (ordem === ids) return;
    focarAlca.current = id;
    gravar({ ...pref, ordem });
    const c = colunas.find((x) => x.id === id);
    setAviso(`${c?.titulo ?? id}: posição ${ordem.indexOf(id) + 1} de ${ordem.length}.`);
  };
  const teclaAlca = (c: ColunaPro) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = noMenu.findIndex((x) => x.id === c.id);
    const alvo = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : e.key === "Home" ? 0 : e.key === "End" ? noMenu.length - 1 : null;
    if (alvo === null) return;
    e.preventDefault();
    reordenar(c.id, alvo);
  };
  /** Onde o ponteiro está na lista do menu: o índice do item sob ele (pelo meio de cada um) */
  const indiceSob = (y: number, ids: string[]) => {
    let i = 0;
    for (const id of ids) {
      const r = itensMenu.current.get(id)?.getBoundingClientRect();
      if (r && y > r.top + r.height / 2) i++;
    }
    return i;
  };
  const arrastarAlca = (c: ColunaPro) => (e: PointerEventReact<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const alvo = e.currentTarget;
    alvo.setPointerCapture?.(e.pointerId);
    const inicial = noMenu.map((x) => x.id);
    let ordem = inicial;
    setArrasteColuna({ id: c.id, ordem });
    const mover = (ev: PointerEvent) => {
      const semEle = inicial.filter((x) => x !== c.id);
      const para = indiceSob(ev.clientY, semEle);
      ordem = moverColuna(inicial, c.id, para);
      setArrasteColuna({ id: c.id, ordem });
    };
    const soltar = () => {
      alvo.removeEventListener("pointermove", mover); alvo.removeEventListener("pointerup", soltar); alvo.removeEventListener("pointercancel", soltar);
      setArrasteColuna(null);
      if (ordem.some((id, i) => id !== inicial[i])) {
        gravar({ ...pref, ordem });
        setAviso(`${c.titulo}: posição ${ordem.indexOf(c.id) + 1} de ${ordem.length}.`);
      }
    };
    alvo.addEventListener("pointermove", mover); alvo.addEventListener("pointerup", soltar); alvo.addEventListener("pointercancel", soltar);
  };

  // ── Rolagem horizontal (lib/listagem/rolagem-horizontal): a barra no pé da área visível e a 1ª coluna presa ──
  const { rolagemRef, barraRef, conteudoBarraRef, larguraVisivel, transborda } = useRolagemHorizontal(minWidth);
  const grudaNoAlto = !!cabecalhoPreso && !transborda;
  const cabecalhoRef = useCabecalhoPreso(!!cabecalhoPreso && transborda);
  // A largura medida volta para o cálculo das colunas que cabem (antes de pintar, sem piscar a rolagem)
  useLayoutEffect(() => { if (larguraVisivel && larguraVisivel !== larguraCaixa) setLarguraCaixa(larguraVisivel); }, [larguraVisivel, larguraCaixa]);
  // O conteúdo de cada coluna, medido quando as linhas, as colunas ou a letra mudam (e não a cada desenho)
  const medido = useRef("");
  const [letra, setLetra] = useState(0);
  useEffect(() => { let vivo = true; void document.fonts?.ready.then(() => { if (vivo) setLetra(1); }); return () => { vivo = false; }; }, []);
  useLayoutEffect(() => {
    const tabela = rolagemRef.current?.querySelector<HTMLTableElement>(":scope > table");
    if (!tabela || !(larguraCaixa > 0)) return;
    // Largura real: só há o que repartir quando sobra espaço
    if (larguraReal && visiveis.reduce((s, c) => s + (larguraDesenho(c) ?? c.reserva ?? LARGURA_ELASTICA), 0) >= larguraCaixa) return;
    const chave = `${letra}|${visiveis.map((c) => c.id).join()}|${tabela.tBodies[0]?.textContent ?? ""}`;
    if (chave === medido.current) return;
    medido.current = chave;
    setMedidas(medirColunas(tabela));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, visiveis, pref.larguras, larguraCaixa, larguraReal, letra, rolagemRef]);
  const presas = useMemo(
    () => (transborda ? colunasPresas(visiveis, (c) => largura(c as ColunaPro), larguraVisivel) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transborda, visiveis, larguraVisivel, pref.larguras, arrastando],
  );
  const ultimaPresa = presas ? [...presas.keys()].at(-1) : undefined;
  const classePresa = (c: ColunaPro, base: string) => (presas?.has(c.id) ? cn(base, c.id === ultimaPresa && PRESA_SOMBRA) : undefined);
  const estiloPresa = (c: ColunaPro) => (presas?.has(c.id) ? { left: presas.get(c.id) } : undefined);
  // Monitor largo: o que sobra vai para todas as colunas, e não só para uma (lib/listagem/espalhar). Na lista de largura
  // real, a que crescia sozinha (`cresce`) guarda a largura dela e divide a sobra com as outras
  const queCresce = larguraReal ? visiveis.find((c) => c.cresce && pref.larguras[c.id] === undefined) ?? visiveis.filter((c) => !c.fixa).at(-1) : undefined;
  const espalhadas = useSobraEspalhada(rolagemRef, transborda ? 0 : larguraVisivel, linhas, visiveis.map((c) => ({
    id: c.id, largura: largura(c), parada: !!c.fixa || pref.larguras[c.id] !== undefined || arrastando?.id === c.id,
    cresce: larguraReal ? c === queCresce : larguraDesenho(c) === undefined, reserva: larguraReal ? larguraDesenho(c) : c.reserva,
  })));
  const larguraNaTela = (c: ColunaPro) => espalhadas.get(c.id) ?? largura(c);

  // No papel vai sempre a tabela (a folha A4 é mais estreita que o "md" da tela e mostraria os cartões)
  const esconder = quebra === "sm" ? "sm:hidden print:hidden" : "md:hidden print:hidden";
  const mostrar = quebra === "sm" ? "hidden sm:block print:block" : "hidden md:block print:block";
  // Coluna de serviço (caixa de marcar, ações): não vai ao papel
  const naoImprime = (c: ColunaPro) => (c.fixa ? "print:hidden" : undefined);

  const ultimaColuna = visiveis.at(-1);
  const noCabecalho = !!colunasNoCabecalho && !slot && !!ultimaColuna?.fixa && ultimaColuna.cabecalho === undefined;
  const controleColunas = (
          <div ref={menuRef} className="relative shrink-0">
            <button
              ref={botaoMenuRef} type="button" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} data-colunas-menu
              aria-label={noCabecalho ? "Colunas" : undefined}
              className={noCabecalho ? cn("inline-flex items-center justify-center w-7 h-7 rounded-full hover:bg-primary-50", personalizada || menu ? "text-primary-700 bg-primary-50" : "text-primary-600") : cn("inline-flex items-center gap-1.5 rounded-md font-semibold border transition-colors",
                slot ? "h-9 px-3 text-sm rounded-lg" : "h-7 px-2 text-xs",
                menu || personalizada ? "bg-primary-50 border-primary-200 text-primary-700" : slot ? "bg-white border-primary-200 text-primary-700 hover:bg-primary-50" : "bg-white border-surface-border text-ink-muted hover:text-primary-700 hover:bg-primary-50")}
              title="Escolher as colunas e restaurar o padrão"
            >
              {noCabecalho ? <CirclePlus className="w-4 h-4" aria-hidden /> : <><Settings2 className={slot ? "w-4 h-4" : "w-3.5 h-3.5"} aria-hidden /> Colunas</>}
            </button>
            {menu && posMenu && createPortal(
              <div ref={listaMenuRef} role="menu" aria-label="Colunas" style={posMenu}
                className={cn("fixed w-64 overflow-y-auto overscroll-contain bg-white border border-surface-border rounded-lg shadow-elevated py-1", CAMADA.flutuante)} data-menu-colunas>
                {/* Título e contador (como o "Personalizar colunas" do Conta Azul: "7/15 colunas selecionadas") */}
                <div className="px-3 pt-1.5 pb-1">
                  <p className="text-sm font-semibold text-ink">Personalizar colunas</p>
                  <p className="text-xs text-ink-muted" data-contador-colunas aria-live="polite">
                    <strong className="text-ink">{noMenu.filter((c) => !ocultas.has(c.id)).length}/{noMenu.length}</strong> colunas selecionadas
                  </p>
                </div>
                {/* Pesquisar e "Todas as colunas" (como no Field): achar a coluna numa lista longa e ligar ou desligar todas */}
                <div className="px-2 pt-1 pb-1.5">
                  <input
                    type="search" value={filtroColunas} onChange={(e) => setFiltroColunas(e.target.value)} placeholder="Pesquisar coluna…"
                    aria-label="Pesquisar coluna" data-pesquisar-coluna
                    className="w-full h-8 px-2.5 text-sm rounded-md border border-surface-border focus:outline-none focus:ring-2 focus:ring-primary-200"
                  />
                </div>
                {!filtroColunas && escondiveis.length > 1 && (
                  <button
                    type="button" role="menuitemcheckbox" aria-checked={todasVisiveis} onClick={alternarTodas} data-todas-colunas
                    className="w-full flex items-center justify-between gap-2 pl-3 pr-3 py-2 text-sm text-left text-ink font-medium hover:bg-surface-alt border-b border-surface-border mb-1"
                    title={todasVisiveis ? "Esconder as colunas que podem sair" : "Mostrar todas as colunas"}
                  >
                    Todas as colunas
                    <span className={cn("w-4 h-4 rounded border flex items-center justify-center shrink-0",
                      todasVisiveis ? "bg-primary-500 border-primary-500 text-white" : "border-surface-border bg-white")} aria-hidden>
                      {todasVisiveis && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                )}
                {filtroColunas && !noMenuFiltrado.length && <p className="px-3 py-2 text-sm text-ink-muted" data-sem-coluna>Nenhuma coluna com “{filtroColunas}”.</p>}
                {noMenuFiltrado.map((c) => {
                  const visivel = !ocultas.has(c.id);
                  const travada = !!c.obrigatoria;
                  return (
                    <div key={c.id} role="none" data-item-coluna={c.id}
                      ref={(el) => { if (el) itensMenu.current.set(c.id, el); else itensMenu.current.delete(c.id); }}
                      className={cn("flex items-center", arrasteColuna?.id === c.id && "bg-primary-50 ring-1 ring-primary-200")}>
                      <button
                        type="button" role="menuitem" data-mover-coluna={c.id} aria-label={`Mover a coluna ${c.titulo}`}
                        title="Arraste para mudar a ordem (no teclado: setas ↑ ↓)"
                        onKeyDown={teclaAlca(c)} onPointerDown={arrastarAlca(c)}
                        className="pl-2 pr-1 py-2 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none select-none rounded focus-visible:outline-2 focus-visible:outline-primary-500"
                      >
                        <GripVertical className="w-3.5 h-3.5" aria-hidden />
                      </button>
                      <button
                        type="button" role="menuitemcheckbox" aria-checked={visivel} disabled={travada}
                        onClick={() => alternar(c)} data-coluna-opcao={c.id}
                        className={cn("flex-1 min-w-0 flex items-center justify-between gap-2 pl-1 pr-3 py-2 text-sm text-left hover:bg-surface-alt disabled:cursor-default disabled:hover:bg-transparent",
                          visivel ? "text-ink" : "text-ink-muted")}
                        title={travada ? "Esta coluna não pode ser escondida" : c.dica}
                      >
                        <span className="truncate">{c.titulo}</span>
                        <span className={cn("w-4 h-4 rounded border flex items-center justify-center shrink-0",
                          visivel ? "bg-primary-500 border-primary-500 text-white" : "border-surface-border bg-white", travada && "opacity-50")} aria-hidden>
                          {visivel && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    </div>
                  );
                })}
                {/* Fixo no rodapé do menu: à mão mesmo com a lista de colunas rolada */}
                <div className="sticky -bottom-1 bg-white border-t border-surface-border mt-1 pt-1 pb-1">
                  <button type="button" role="menuitem" onClick={restaurar} disabled={!personalizada} data-restaurar-colunas
                    title={personalizada ? undefined : "As colunas já estão no padrão"}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-primary-700 font-medium hover:bg-surface-alt disabled:opacity-40 disabled:hover:bg-transparent">
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden /> Restaurar padrão
                  </button>
                </div>
              </div>,
              document.body,
            )}
            {/* O que mudou na ordem, para o leitor de tela */}
            <span className="sr-only" aria-live="polite" data-aviso-colunas>{aviso}</span>
          </div>
  );

  return (
    <div className={className} data-tabela-pro={tela}>
      {cartoes !== undefined && <div className={esconder}>{linhas.length > 0 && <BarraCartoes colunas={colunas} ordenacao={ordenacao} />}{cartoes}</div>}
      {cartoes === undefined && lugarBarra && createPortal(<BarraCartoes colunas={colunas} ordenacao={ordenacao} />, lugarBarra)}
      <div className={mostrar}>
        {/* Faixa de cima: o que a tela quiser à esquerda; "Colunas" à direita. Com o "Colunas" no alto da tela
            (slotColunas) e sem nada à esquerda, a faixa some */}
        {((!slot && !noCabecalho) || barra || barraDireita) && (
          <div className="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-surface-border print:hidden">
            <div className="min-w-0 text-xs text-ink-muted">{barra}</div>
            {/* Sem nada à direita, o "Colunas" fica direto na faixa (o mesmo DOM de antes nas outras telas) */}
            {barraDireita ? (
              <div className="flex items-center gap-2 shrink-0">
                {barraDireita}
                {!slot && !noCabecalho && controleColunas}
              </div>
            ) : !slot && !noCabecalho && controleColunas}
          </div>
        )}
        {slot && createPortal(controleColunas, slot)}
        {/* A barra nativa some (a flutuante, logo abaixo, faz o papel dela e fica sempre à vista) */}
        <div ref={rolagemRef} className={cn(grudaNoAlto ? "overflow-visible" : "overflow-x-auto", "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden print:overflow-visible")} data-rolagem-tabela>
          <table className={cn(PLANILHA.tabela, "table-fixed print:!min-w-0", arrastando && "select-none")} data-tabela-planilha style={{ minWidth }} {...atributos}>
            <colgroup>
              {visiveis.map((c) => <col key={c.id} data-col={c.id} className={naoImprime(c)} style={larguraNaTela(c) ? { width: larguraNaTela(c) } : undefined} />)}
            </colgroup>
            <thead ref={cabecalhoRef} className={cabecalhoPreso && transborda ? "relative z-[4] print:!transform-none" : undefined}>
              <tr className={PLANILHA.cabecalho}>
                {visiveis.map((c) => {
                  const al = ALINHAR[c.alinhar ?? "esquerda"];
                  const ordenavel = !!(c.ordenar && ordenacao);
                  const ativa = ordenavel && ordenacao!.ativa === c.ordenar;
                  return (
                    <th
                      key={c.id} scope="col" data-coluna={c.id} data-titulo-papel={ordenavel && c.cabecalho === undefined && !c.semTitulo ? c.titulo : undefined}
                      // O título que não cabe quebra em até duas linhas (antes saía cortado com reticências)
                      className={cn(PLANILHA.th, !!colunasNoCabecalho && TH_CONTA_AZUL, al, "relative overflow-hidden", c.semTitulo && "py-0.5", grudaNoAlto && TH_NO_ALTO, cabecalhoPreso && transborda && "bg-surface-alt", c.grudada && GRUDADA_TH, classePresa(c, PRESA_TH), naoImprime(c))}
                      style={estiloPresa(c)} data-presa={presas?.has(c.id) ? "" : undefined}
                      // o título inteiro no passar do mouse: a coluna muito estreita ainda corta a segunda linha
                      title={c.dicaVisivel ? undefined : c.dica ?? (c.cabecalho !== undefined || c.semTitulo ? undefined : c.titulo)}
                      aria-sort={ativa ? (ordenacao!.dir === "asc" ? "ascending" : "descending") : undefined}
                    >
                      {c.cabecalho !== undefined ? (
                        <>{c.cabecalho}<span className="sr-only">{c.titulo}</span></>
                      ) : noCabecalho && c.id === ultimaColuna!.id ? (
                        <span className="flex justify-end normal-case tracking-normal print:hidden"><span className="sr-only">{c.titulo}</span>{controleColunas}</span>
                      ) : c.semTitulo ? (
                        <span className="sr-only">{c.titulo}</span>
                      ) : (<span className={c.dica && c.dicaVisivel ? cn("flex items-center gap-1", c.alinhar === "direita" && "justify-end") : "contents"}>{ordenavel ? (
                        // a célula inteira ordena (não só o título): clicar no meio do cabeçalho não pode ficar sem efeito
                        <button type="button" onClick={() => ordenacao!.onOrdenar(c.ordenar!)} data-ordenar={c.ordenar}
                          className={cn("flex items-center gap-1 hover:text-ink transition-colors", al, c.dicaVisivel ? "min-w-0" : "w-full", !colunasNoCabecalho && "uppercase", ativa && "text-ink", c.alinhar === "direita" && "flex-row-reverse", c.alinhar === "centro" && "justify-center")}>
                          <span className="line-clamp-2 break-words text-balance">{c.titulo}</span>
                          {ativa ? (ordenacao!.dir === "asc" ? <ArrowUp className="w-3 h-3 shrink-0" /> : <ArrowDown className="w-3 h-3 shrink-0" />) : <ArrowUpDown className="w-3 h-3 opacity-40 shrink-0 print:hidden" />}
                        </button>
                      ) : (
                        <span className="block line-clamp-2 break-words text-balance">{c.titulo}</span>
                      )}{c.dica && c.dicaVisivel && <Dica texto={c.dica} rotulo={c.titulo} className="shrink-0 print:hidden" />}</span>)}
                      {!c.fixa && (
                        <span
                          role="separator" aria-orientation="vertical" aria-label={`Redimensionar a coluna ${c.titulo}`} data-redimensionar={c.id}
                          onPointerDown={iniciarArraste(c)} onDoubleClick={() => restaurarLargura(c)}
                          title="Arraste para mudar a largura; duplo clique volta ao padrão"
                          className={cn("absolute top-0 right-0 h-full w-2 cursor-col-resize touch-none select-none hover:bg-primary-300/60 print:hidden", arrastando?.id === c.id && "bg-primary-400")}
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 && vazia !== undefined && <tr data-tabela-vazia=""><td colSpan={visiveis.length}>{vazia}</td></tr>}
              {linhas.map((l, i) => {
                const abre = !!(l.href || l.aoAbrir);
                const abreGrupo = l.grupo && l.grupo.chave !== linhas[i - 1]?.grupo?.chave;
                return (
                <Fragment key={l.id}>
                {abreGrupo && (
                  <tr data-grupo={l.grupo!.chave} className="bg-surface-alt/60">
                    <th scope="colgroup" colSpan={visiveis.length} className="px-3 py-2 text-left font-normal">
                      <span className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="section-title">{l.grupo!.titulo}</span>
                        {l.grupo!.resumo !== undefined && <span className="text-sm text-ink-muted tabular-nums">{l.grupo!.resumo}</span>}
                      </span>
                    </th>
                  </tr>
                )}
                <tr data-linha={l.id} data-abrir={l.href ?? (l.aoAbrir ? "" : undefined)}
                  className={cn("group/linha print:break-inside-avoid", PLANILHA.linha, PLANILHA.linhaHover, abre && PLANILHA.linhaAbre, l.classe, selecionados?.has(l.id) && PLANILHA.linhaSelecionada)}
                  aria-selected={selecionados ? selecionados.has(l.id) : undefined} data-selecionada={selecionados?.has(l.id) ? "" : undefined}
                  tabIndex={abre ? 0 : undefined}
                  onClick={abre ? (e) => {
                    const destino = destinoDoClique(e);
                    if (destino === "nenhum" || !cliqueAbreLinha(e.target as Element, e.currentTarget, window.getSelection()?.toString())) return;
                    if ((destino === "mesma-aba" || !l.href) && l.aoAbrir) { l.aoAbrir(); return; }
                    if (l.href) abrirRegistro(l.href, destino, roteador);
                  } : undefined}
                  onAuxClick={l.href ? (e) => {
                    if (e.button !== 1 || !cliqueAbreLinha(e.target as Element, e.currentTarget)) return;
                    e.preventDefault();
                    abrirRegistro(l.href!, "nova-aba", roteador);
                  } : undefined}
                  onKeyDown={abre ? (e) => {
                    if (!teclaAbreLinha(e)) return;
                    e.preventDefault();
                    const novaAba = (e.ctrlKey || e.metaKey) && !!l.href;
                    if (!novaAba && l.aoAbrir) { l.aoAbrir(); return; }
                    if (l.href) abrirRegistro(l.href, novaAba ? "nova-aba" : "mesma-aba", roteador);
                  } : undefined}
                  {...l.atributos}>
                  {visiveis.map((c) => (
                    <td key={c.id} className={cn(PLANILHA.td, "align-middle", ALINHAR[c.alinhar ?? "esquerda"], c.alinhar === "direita" && "tabular-nums whitespace-nowrap", !c.fixa && !c.grudada && cn(NA_COLUNA, (c.alinhar ?? "esquerda") === "esquerda" && ATE_A_BORDA), c.classe, c.grudada && GRUDADA_TD, classePresa(c, PRESA_TD), naoImprime(c))}
                      style={estiloPresa(c)} data-presa={presas?.has(c.id) ? "" : undefined}
                      title={l.titulos?.[c.id]} data-celula={c.id} data-fixa={c.fixa ? "" : undefined} data-grudada={c.grudada ? "" : undefined}>
                      {l.celulas[c.id]}
                    </td>
                  ))}
                </tr>
                </Fragment>
                );
              })}
              {fechoImpresso && linhas.length > 0 && (
                <tr className="hidden print:table-row break-inside-avoid break-before-avoid" data-fecho-impresso><td colSpan={visiveis.filter((c) => !c.fixa).length} className="p-0">{fechoImpresso}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {/* A barra flutuante: só quando a tabela é mais larga que a área; sobe até o pé do que se vê */}
        <div
          ref={barraRef} aria-hidden data-barra-rolagem={transborda ? "" : undefined}
          className={cn("relative z-[3] overflow-x-auto overflow-y-hidden bg-white/90 border-t border-surface-border print:hidden", BARRA_DESENHADA, !transborda && "hidden")}
          style={{ height: ALTURA_BARRA }}
        >
          <div ref={conteudoBarraRef} style={{ height: 1 }} />
        </div>
      </div>
    </div>
  );
}

/** O cabeçalho da tabela que rola na horizontal (nela o `sticky` não alcança a página): desce junto com a rolagem */
function useCabecalhoPreso(ligado: boolean) {
  const ref = useRef<HTMLTableSectionElement>(null);
  useLayoutEffect(() => {
    const cabecalho = ref.current, area = document.getElementById(ID_ROLAGEM);
    if (!ligado || !cabecalho || !area) return;
    let quadro = 0;
    const posicionar = () => {
      quadro = 0;
      const tabela = cabecalho.parentElement!.getBoundingClientRect();
      const desce = deslocamentoCabecalho({ areaTopo: area.getBoundingClientRect().top, tabelaTopo: tabela.top, tabelaAltura: tabela.height, cabecalhoAltura: cabecalho.offsetHeight, comBarra: !!area.style.getPropertyValue(VAR_TOPO_PRESO) });
      cabecalho.style.transform = desce ? `translateY(${desce}px)` : "";
    };
    const agendar = () => { if (!quadro) quadro = requestAnimationFrame(posicionar); };
    posicionar();
    area.addEventListener("scroll", agendar, { passive: true });
    window.addEventListener("resize", agendar);
    return () => {
      if (quadro) cancelAnimationFrame(quadro);
      area.removeEventListener("scroll", agendar);
      window.removeEventListener("resize", agendar);
      cabecalho.style.transform = "";
    };
  }, [ligado]);
  return ref;
}

const SEM_MEDIDA: Map<string, number> = new Map();
interface MedidasDasColunas { conteudo: Map<string, number>; titulos: Map<string, { linha: number; palavra: number }> }
const SEM_MEDIDAS: MedidasDasColunas = { conteudo: SEM_MEDIDA, titulos: new Map() };
/**
 * A largura que cada coluna pede para mostrar o conteúdo inteiro numa linha, e a do título: uma cópia das linhas e do
 * cabeçalho, fora da vista e sem largura fixa (app/globals.css, [data-medindo-colunas]), medida e tirada antes de a tela
 * ser desenhada. Medir o título, em vez de contar letras, acompanha a letra, a seta e o ⓘ que ele tiver.
 */
/** Com `larguraReal`, a coluna que fica com o espaço que sobra (a que a pessoa ajustou fica como ela deixou) */
const quemCresce = (visiveis: ColunaPro[], larguras: Record<string, number>) =>
  visiveis.find((c) => c.cresce && larguras[c.id] === undefined) ?? visiveis.filter((c) => !c.fixa).at(-1);

function medirColunas(tabela: HTMLTableElement): MedidasDasColunas {
  const pai = tabela.parentElement, corpo = tabela.tBodies[0]?.cloneNode(true) as HTMLElement | undefined;
  if (!pai || !corpo) return SEM_MEDIDAS;
  // Só as linhas de dados
  corpo.querySelectorAll("tr:not([data-linha])").forEach((e) => e.remove());
  const caixa = document.createElement("div");
  caixa.setAttribute("data-medindo-colunas", ""); caixa.setAttribute("aria-hidden", "true"); caixa.inert = true;
  const copiar = (parte: Node | null | undefined, porPalavra = false) => {
    const copia = document.createElement("table"); copia.className = PLANILHA.tabela;
    if (porPalavra) copia.setAttribute("data-por-palavra", "");
    if (parte) copia.append(parte);
    // Sem ids nem nomes repetidos na página
    copia.querySelectorAll("[id], [name]").forEach((e) => { e.removeAttribute("id"); e.removeAttribute("name"); });
    copia.querySelectorAll<HTMLElement>("th").forEach((e) => e.removeAttribute("style"));
    caixa.append(copia);
    return copia;
  };
  const linhas = copiar(corpo), titulo = copiar(tabela.tHead?.cloneNode(true)), palavra = copiar(tabela.tHead?.cloneNode(true), true);
  pai.append(caixa);
  const px = (e: Element) => Math.ceil(e.getBoundingClientRect().width);
  const conteudo = new Map([...(linhas.rows[0]?.cells ?? [])].map((td) => [td.dataset.celula!, px(td)]));
  const porPalavra = [...(palavra.rows[0]?.cells ?? [])].map(px);
  const titulos = new Map([...(titulo.rows[0]?.cells ?? [])].map((th, i) => [th.dataset.coluna!, { linha: px(th), palavra: porPalavra[i] }]));
  caixa.remove();
  return { conteudo, titulos };
}

/**
 * A barra de rolagem horizontal sempre à vista (lib/listagem/rolagem-horizontal): mede se a tabela transborda, espelha
 * a largura do conteúdo na barra flutuante, sincroniza as duas rolagens e, a cada rolagem da página (ou da gaveta) e
 * a cada mudança de tamanho, sobe a barra até o pé da área visível.
 */
function useRolagemHorizontal(minWidth: number) {
  const rolagemRef = useRef<HTMLDivElement>(null);
  const barraRef = useRef<HTMLDivElement>(null);
  const conteudoBarraRef = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState({ larguraVisivel: 0, transborda: false });

  useLayoutEffect(() => {
    const rolagem = rolagemRef.current, barra = barraRef.current, conteudo = conteudoBarraRef.current;
    if (!rolagem || !barra || !conteudo) return;
    let quadro = 0;

    const posicionar = () => {
      quadro = 0;
      // Lê tudo antes de escrever: medir de novo depois de mudar um estilo faz o navegador arrumar a lista inteira outra vez
      const larguraVisivel = rolagem.clientWidth, larguraTotal = `${rolagem.scrollWidth}px`;
      const transborda = rolagem.scrollWidth > larguraVisivel + 1;
      setMedida((m) => (m.transborda === transborda && m.larguraVisivel === larguraVisivel ? m : { larguraVisivel, transborda }));
      if (conteudo.style.width !== larguraTotal) conteudo.style.width = larguraTotal;
      if (!transborda) { if (barra.style.transform) barra.style.transform = ""; return; }
      // Sem o deslocamento atual: o lugar dela de verdade, logo abaixo da tabela
      barra.style.transform = "";
      const r = barra.getBoundingClientRect();
      const sobe = deslocamentoBarra({ barraFundo: r.bottom, visivelFundo: fundoVisivel(barra), tabelaTopo: rolagem.getBoundingClientRect().top });
      barra.style.transform = sobe ? `translateY(-${sobe}px)` : "";
      if (Math.abs(barra.scrollLeft - rolagem.scrollLeft) > 0.5) barra.scrollLeft = rolagem.scrollLeft;
    };
    const agendar = () => { if (!quadro) quadro = requestAnimationFrame(posicionar); };

    // As duas rolagens andam juntas (só escreve quando difere: o eco do outro lado já chega igual e para ali)
    const espelhar = (de: HTMLElement, para: HTMLElement) => () => { if (Math.abs(para.scrollLeft - de.scrollLeft) > 0.5) para.scrollLeft = de.scrollLeft; };
    const daTabela = espelhar(rolagem, barra);
    const daBarra = espelhar(barra, rolagem);
    rolagem.addEventListener("scroll", daTabela, { passive: true });
    barra.addEventListener("scroll", daBarra, { passive: true });
    // Qualquer rolagem vertical (a janela, a <main>, o corpo da gaveta) muda o pé visível: captura no documento
    document.addEventListener("scroll", agendar, { passive: true, capture: true });
    window.addEventListener("resize", agendar);
    const obs = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(agendar);
    obs?.observe(rolagem);
    if (rolagem.firstElementChild) obs?.observe(rolagem.firstElementChild);
    posicionar();
    return () => {
      if (quadro) cancelAnimationFrame(quadro);
      rolagem.removeEventListener("scroll", daTabela);
      barra.removeEventListener("scroll", daBarra);
      document.removeEventListener("scroll", agendar, { capture: true });
      window.removeEventListener("resize", agendar);
      obs?.disconnect();
    };
  }, [minWidth]);

  return { rolagemRef, barraRef, conteudoBarraRef, ...medida };
}
