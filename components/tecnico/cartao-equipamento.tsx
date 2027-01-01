"use client";
/**
 * Item 17 (pedido do Edione) — o EQUIPAMENTO em lista, um jeito só em todo o app:
 *  - CartaoEquipamento: um cartão por equipamento (8 px entre eles), a SALA como título e, embaixo, em letra menor e
 *    sem repetir, "Split 9.000 · Consul · QR-1522"; o chip do estado à direita (ChipEstado);
 *  - ListaPorBloco: os cartões agrupados por bloco, cada grupo com o cabeçalho preso no topo ao rolar e, quando a lista
 *    tem andamento, o progresso do bloco ("Bloco ADM · 2 de 6"); sem bloco cadastrado, "Sem setor";
 *  - SeletorEquipamento: a pesquisa (sala, TAG, QR, bloco) e a lista por bloco para ESCOLHER um equipamento.
 * Não depende da tela de execução: recebe o equipamento como o aparelho guarda (EquipamentoInfo), então serve à OS, ao
 * Concluir, à conferência das fotos e a qualquer tela que precise escolher um equipamento.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Minus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARTAO } from "@/components/tecnico/grade";
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";
import { LOTE } from "@/lib/listagem/em-lotes";
import { cabecalhoDoBloco, gruposPorBloco, linhaDoEquipamento, partesCurtas, rotuloDoGrupo, temVariosLocais, type GrupoDaLista } from "@/lib/tecnico/equipamento-na-lista";
import { ROTULO_ESTADO_EQUIPAMENTO, type EstadoEquipamento } from "@/lib/tecnico/estado-do-equipamento";
import { equipamentoBateBusca } from "@/lib/tecnico/abas-os";

/**
 * O chip do estado, cor = significado (tokens do tema, letra escura sobre o fundo claro, AA): A fazer neutro, Em
 * andamento azul (o acento), Feito verde com ✓, Atenção âmbar, Parado vermelho, Não atendido cinza.
 */
export const CHIP_ESTADO: Record<EstadoEquipamento, string> = {
  "a-fazer": "bg-white border border-surface-border text-ink-muted",
  andamento: "bg-acento-claro text-acento-hover",
  feito: "bg-ok-claro text-ok-texto",
  atencao: "bg-atencao-claro text-atencao-texto",
  parado: "bg-atrasado-claro text-atrasado-texto",
  "nao-atendido": "bg-previsto-claro text-previsto-texto",
};

/**
 * Varredura g2-01: o atendido que ainda não é "Feito" mostra no chip O QUE FALTA ("Falta 1", "Sem foto de antes e de
 * depois"), em neutro (é aviso, não falha: docs/padrao-visual-app-tecnico.md, fotos mínimas) — antes dizia "Em andamento"
 */
export const CHIP_PENDENTE = "bg-surface-alt border border-surface-border text-ink";

export function ChipEstado({ estado, rotulo }: { estado: EstadoEquipamento; /** g2-01: o que falta, no lugar de "Em andamento" */ rotulo?: string | null }) {
  const pendente = !!rotulo && estado === "andamento";
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", pendente ? CHIP_PENDENTE : CHIP_ESTADO[estado])}
      data-chip-estado={pendente ? "pendente" : estado}>
      {estado === "feito" && <Check className="w-3.5 h-3.5" aria-hidden />}
      {pendente ? rotulo : ROTULO_ESTADO_EQUIPAMENTO[estado]}
    </span>
  );
}

type InfoDoCartao = Pick<EquipamentoInfo, "id" | "titulo" | "descricao" | "tag" | "local" | "marca" | "setor" | "ambiente"> & Partial<Pick<EquipamentoInfo, "tipo" | "capacidade" | "unidade">>;

/**
 * Força-tarefa do app (direção A): na lista da OS, o estado vira um MARCADOR à esquerda — vazio (falta), com o ponto
 * (em andamento), cheio com o ✓ (feito), âmbar (atenção), vermelho (parado), tracejado (não atendido). O texto do
 * estado continua para o leitor de tela.
 */
const MARCADOR: Record<EstadoEquipamento, string> = {
  "a-fazer": "border-2 border-ink-subtle bg-white",
  andamento: "border-2 border-acento bg-white",
  feito: "bg-success-600 text-white",
  atencao: "border-2 border-atencao bg-atencao-claro",
  parado: "border-2 border-atrasado bg-atrasado-claro",
  "nao-atendido": "border-2 border-dashed border-ink-subtle bg-white text-ink-subtle",
};
const PONTO_MARCADOR: Partial<Record<EstadoEquipamento, string>> = { andamento: "bg-acento", atencao: "bg-atencao", parado: "bg-atrasado" };

export function MarcadorEstado({ estado }: { estado: EstadoEquipamento }) {
  return (
    <span className={cn("shrink-0 mt-0.5 w-6 h-6 rounded-full inline-flex items-center justify-center", MARCADOR[estado])} aria-hidden data-marcador-estado={estado}>
      {estado === "feito" && <Check className="w-4 h-4" strokeWidth={3} />}
      {estado === "nao-atendido" && <Minus className="w-3.5 h-3.5" />}
      {PONTO_MARCADOR[estado] && <span className={cn("w-2.5 h-2.5 rounded-full", PONTO_MARCADOR[estado])} />}
    </span>
  );
}

/** O miolo do cartão: a sala grande, a linha curta embaixo e o chip à direita (o que envolve decide se é botão ou não) */
export function MioloEquipamento({ equipamento, qr, estado, extra, falta, marcador, destaque }: {
  equipamento: InfoDoCartao; qr?: string | null; estado?: EstadoEquipamento | null; /** Linhas a mais (garantia, comissão) */ extra?: ReactNode;
  /**
   * g2-01: o que falta no atendido ainda não feito (lib/tecnico/estado-do-equipamento › faltaNoAtendido). A primeira vai
   * no chip, no lugar de "Em andamento"; a outra (ou todas, quando o chip é Atenção ou Parado) numa linha embaixo
   */
  falta?: readonly string[];
  /** Direção A (lista da OS): o marcador do estado à esquerda; "A fazer" e "Feito" ficam só no marcador */
  marcador?: boolean;
  /** Direção A: o rótulo em cima da sala ("Próximo"), no equipamento destacado */
  destaque?: string | null;
}) {
  const l = linhaDoEquipamento(equipamento);
  const partes = partesCurtas(l, qr);
  const noChip = estado === "andamento" && falta?.length ? falta[0] : null;
  const linhas = (falta ?? []).filter((t) => t !== noChip);
  // A frase ("Sem foto de antes e de depois") vai embaixo do nome, que fica com a linha inteira; o curto ("Falta 1") segue à direita
  const embaixo = !!noChip && noChip.length > 12;
  // Com o marcador, o chip sobra só quando diz algo a mais (o que falta, atenção, parado, não atendido)
  const chipSoNoMarcador = !!marcador && !noChip && (estado === "a-fazer" || estado === "feito");
  const feitoApagado = !!marcador && estado === "feito";
  return (
    <>
      {marcador && estado && <span className="mr-3 self-start"><MarcadorEstado estado={estado} /></span>}
      <span className="min-w-0 flex-1 leading-snug">
        {destaque && <span className="block text-xs font-semibold text-primary-700" data-destaque-na-lista>{destaque}</span>}
        <span className={cn("block text-base font-bold break-words", feitoApagado ? "text-ink-muted" : "text-ink")} data-nome-equip data-sala-equip title={equipamento.titulo}>{l.sala}</span>
        {partes.length > 0 && (
          <span className="block text-sm text-ink-muted break-words" data-ident-equip>
            {/* o QR e a TAG nunca quebram no meio ("QR-" numa linha e "1513" na outra); g2-09: sem tabular-nums (código, não número) */}
            {partes.map(([k, v], i) => <span key={k}>{i > 0 ? " · " : ""}<span className={k === "qr" || k === "tag" ? "whitespace-nowrap" : undefined} {...{ [`data-${k}-equip`]: "" }}>{v}</span></span>)}
          </span>
        )}
        {linhas.map((t) => <span key={t} className="block text-sm font-semibold text-ink" data-falta-equip>{t}</span>)}
        {embaixo && estado && <span className="block mt-1.5" data-situacao-texto><ChipEstado estado={estado} rotulo={noChip} /></span>}
        {extra}
      </span>
      {estado && !embaixo && <span className={chipSoNoMarcador ? "sr-only" : "shrink-0 self-center ml-3"} data-situacao-texto><ChipEstado estado={estado} rotulo={noChip} /></span>}
    </>
  );
}

/** A caixa do cartão: o cartão do app (components/tecnico/grade › CARTAO), mais compacto que a linha antiga */
export const CAIXA_CARTAO = cn(CARTAO, "w-full text-left flex items-start px-3 py-2.5");

/** O cartão do equipamento; com `onClick`, é um botão (toque abre ou escolhe) */
export function CartaoEquipamento({ equipamento, qr, estado, extra, onClick, className, ...dados }: {
  equipamento: InfoDoCartao; qr?: string | null; estado?: EstadoEquipamento | null; extra?: ReactNode; onClick?: () => void; className?: string;
} & Record<`data-${string}`, string | boolean | undefined>) {
  const miolo = <MioloEquipamento equipamento={equipamento} qr={qr} estado={estado} extra={extra} />;
  if (!onClick) return <div className={cn(CAIXA_CARTAO, className)} {...dados}>{miolo}</div>;
  return (
    <button type="button" onClick={onClick} className={cn(CAIXA_CARTAO, "min-h-[56px] active:bg-surface-alt touch-target", className)} {...dados}>
      {miolo}
    </button>
  );
}

/**
 * Os cartões agrupados por bloco (ordem natural de bloco e sala). O cabeçalho de cada grupo fica preso no topo ao rolar:
 * na página, logo abaixo do topo do app (--tec-topo); dentro de um modal, no topo dele (`noModal`). `feitos`: com
 * andamento, o progresso do bloco ("BLOCO ADM · 2 de 6"); sem, só o nome do bloco.
 * OS grande (mais de LOTE equipamentos) em mais de um grupo: cada grupo abre e fecha no toque; começa aberto o do
 * `atual` (o próximo a fazer) e, sem ele, o primeiro. Na pesquisa (`aberta`), todos ficam abertos.
 */
export function ListaPorBloco<T extends { equipamento: InfoDoCartao }>({ itens, feitos, noModal, comLocal, atual, aberta, children }: {
  itens: readonly T[]; feitos?: (itens: readonly T[]) => number; noModal?: boolean;
  /** A lista vem filtrada de uma com vários locais: o grupo continua dizendo o local */ comLocal?: boolean;
  /** O equipamento do próximo passo: o grupo dele começa aberto */ atual?: string | null;
  /** Mostra todos os grupos abertos (há uma pesquisa) */ aberta?: boolean;
  /** Um item da lista (o `li` em volta já existe) */ children: (item: T) => ReactNode;
}) {
  const grupos = gruposPorBloco(itens, { comLocal });
  const recolhe = !aberta && grupos.length > 1 && itens.length > LOTE;
  // O que a pessoa abriu ou fechou vale mais que o começo
  const [mexidos, setMexidos] = useState<Record<string, boolean>>({});
  const chaveDe = (g: GrupoDaLista<T>) => `${g.local ?? ""}|${g.bloco ?? ""}`;
  const doAtual = grupos.find((g) => g.itens.some((e) => e.equipamento.id === atual)) ?? grupos[0];
  return (
    <div className="space-y-3" data-lista-por-bloco>
      {grupos.map((g) => {
        const k = chaveDe(g);
        const aberto = !recolhe || (mexidos[k] ?? g === doAtual);
        const rotulo = feitos ? cabecalhoDoBloco(g.bloco, feitos(g.itens), g.itens.length, g.local) : rotuloDoGrupo(g);
        return (
        <section key={k} data-grupo-bloco={g.bloco ?? ""} data-grupo-local={g.local ?? undefined} data-aberto={recolhe ? String(aberto) : undefined}>
          {/* g2-12: o rótulo de grupo em texto normal com peso, sem maiúsculas gritadas (padrão visual, TITULO_GRUPO) */}
          <h3 className={cn("sticky z-10 -mx-1 px-1 py-1.5 text-sm font-semibold text-ink-muted bg-surface-page", noModal ? "top-0 bg-white" : "top-[var(--tec-topo,0px)]")}
            data-rotulo-bloco>
            {recolhe ? (
              <button type="button" onClick={() => setMexidos((m) => ({ ...m, [k]: !aberto }))} aria-expanded={aberto} data-abrir-grupo
                className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left touch-target">
                <span className="min-w-0 break-words">{rotulo}</span>
                <ChevronDown className={cn("w-5 h-5 shrink-0 transition-transform", aberto && "rotate-180")} aria-hidden />
              </button>
            ) : rotulo}
          </h3>
          {aberto && (
            <ul className="space-y-2" data-lista-equipamentos>
              {g.itens.map((e) => <li key={e.equipamento.id} className="relative" data-item-bloco={e.equipamento.id}>{children(e)}</li>)}
            </ul>
          )}
        </section>
        );
      })}
    </div>
  );
}

/** Uma seção do seletor ("Nesta OS", "Outros do local"); sem rótulo, a lista vai direto */
export interface SecaoDoSeletor { rotulo?: string; equipamentos: readonly InfoDoCartao[] }

/**
 * Escolher um equipamento: UMA pesquisa (sala, TAG, QR, bloco, tipo, marca) sobre todas as seções e, em cada seção, os
 * cartões por bloco. `qrDe`: o código do QR de cada equipamento (o aparelho tem o da unidade); `estadoDe`: o chip,
 * quando a tela tem andamento.
 */
export function SeletorEquipamento({ secoes, onEscolher, qrDe, estadoDe, noModal = true, vazio = "Nenhum equipamento encontrado" }: {
  secoes: readonly SecaoDoSeletor[]; onEscolher: (id: string) => void; qrDe?: (id: string) => string | null | undefined;
  estadoDe?: (id: string) => EstadoEquipamento | null | undefined; noModal?: boolean; vazio?: string;
}) {
  const [busca, setBusca] = useState("");
  const filtradas = useMemo(() => secoes.map((s) => ({
    rotulo: s.rotulo, itens: s.equipamentos.filter((q) => equipamentoBateBusca(q, busca, qrDe?.(q.id))).map((q) => ({ equipamento: q })),
  })).filter((s) => s.itens.length), [secoes, busca, qrDe]);
  const comLocal = useMemo(() => temVariosLocais(secoes.flatMap((s) => s.equipamentos.map((equipamento) => ({ equipamento })))), [secoes]);
  const total = secoes.reduce((n, s) => n + s.equipamentos.length, 0);
  return (
    <div className="space-y-3" data-seletor-equipamento>
      {total > 1 && (
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input value={busca} onChange={(ev) => setBusca(ev.target.value)} placeholder="Sala, TAG, QR ou bloco" aria-label="Pesquisar equipamento"
            className="w-full rounded-card border border-surface-campo bg-white pl-9 pr-3 py-3 text-base" data-busca-seletor />
        </div>
      )}
      {!filtradas.length && <p className="text-sm text-ink-muted" data-seletor-vazio>{vazio}</p>}
      {filtradas.map((s) => (
        <div key={s.rotulo ?? ""} className="space-y-2" data-secao-seletor={s.rotulo ?? ""}>
          {s.rotulo && <p className="text-sm font-semibold text-ink">{s.rotulo}</p>}
          <ListaPorBloco itens={s.itens} noModal={noModal} comLocal={comLocal} aberta={!!busca.trim()}>
            {(e) => <CartaoEquipamento equipamento={e.equipamento} qr={qrDe?.(e.equipamento.id)} estado={estadoDe?.(e.equipamento.id)}
              onClick={() => onEscolher(e.equipamento.id)} data-opcao-equipamento={e.equipamento.id} />}
          </ListaPorBloco>
        </div>
      ))}
    </div>
  );
}
