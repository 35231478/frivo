"use client";

/**
 * A MOLDURA da tela da OS no app do técnico: o topo enxuto, a faixa de aviso (uma só), o rodapé com UM botão
 * principal (muda conforme o momento) e o menu "Mais ações". O corpo (equipamentos, materiais, fotos, extras)
 * fica entre eles. As regras do botão e da faixa estão em lib/tecnico/acao-os.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Car, ClipboardCheck, Hourglass, Images, Info, MapPin, MoreHorizontal, PlayCircle } from "lucide-react";
import { cn, LABELS_PRIORIDADE } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { irPara, useTecnico, voltarPara } from "@/components/tecnico/contexto";
import { BARRA_DIVIDIDA } from "@/components/tecnico/grade";
import { ACAO_VERTICAL, BotaoRota, RotaSemEndereco } from "@/components/tecnico/rota";
import { OQueLevarDaOs } from "@/components/tecnico/o-que-levar";
import { ChegadaNaOs } from "@/components/tecnico/aviso-cliente";
import { BotaoComentarios } from "@/components/tecnico/comentarios";
import { BotaoLancarDespesa } from "@/components/tecnico/despesas";
import { BotaoPausar, FaixaPausa, podePausar } from "@/components/tecnico/pausa";
import { BotaoPrecisaOrcamento } from "@/components/tecnico/precisa-orcamento";
import { FaixaAndamento } from "@/components/tecnico/andamento";
import { SeloPrazo } from "@/components/tecnico/meu-dia";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { estadoDaLinha, identidadeDaOs, semTravessao, textoQr } from "@/lib/tecnico/linha-os";
import { BarraTipo, LinhasIdentidadeOs } from "@/components/tecnico/identidade-os";
import { partesCurtas, textoDaLinha, textoPosicao, type DestinoProximo, type LinhaEquipamento } from "@/lib/tecnico/equipamento-na-lista";
import { BarraInterna, tituloDaBarra } from "@/components/tecnico/barra-interna";
import { COM_ROTULO, RotuloDaBarra, useRotulosNaBarra } from "@/components/tecnico/rotulo-barra";
import type { EstadoCartao } from "@/lib/tecnico/chegada";
import { descricaoParaApp } from "@/lib/tecnico/cartao";
import { detalhesDaOs, PRIORIDADE_DESTAQUE } from "@/lib/tecnico/topo-os";
import { MSG_CONCLUIDA, faixaSomenteLeitura, type OrigemConclusao } from "@/lib/tecnico/somente-leitura";
import { rotuloConferir, textoRecusada, type AcaoOs, type FaixaOs } from "@/lib/tecnico/acao-os";
import type { SituacaoAndamento } from "@/lib/tecnico/andamento";
import { textoAgendadaPara } from "@/lib/tecnico/aviso-cliente";
import type { ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

type Registrar = (ops: NovaOperacao[]) => Promise<void>;

/** O status da atividade como o estado da linha (lib/tecnico/linha-os): o topo da OS fala igual ao Meu dia */
const ESTADO_DO_STATUS: Record<string, EstadoCartao> = { AGENDADA: "antes", EM_ANDAMENTO: "em-andamento", CONCLUIDA: "concluida", CANCELADA: "cancelada" };
/** Rótulo de seção ("O que fazer", "Endereço"): sem maiúsculas gritadas (docs/padrao-visual-app-tecnico.md) */
const ROTULO_SECAO = "text-sm font-semibold text-ink-muted";
/** A barra de ações do topo da OS: a barra dividida (grade.tsx), cada ação com toque de 56 px */
const BARRA_ACOES_OS = BARRA_DIVIDIDA;

/** A altura da barra de navegação do app inteira (medida na casca), com a área do indicador de início */
const ALTURA_DA_BARRA = "var(--tec-barra, calc(4rem + var(--area-segura-baixo, 0px)))";
/** A posição do que fica logo acima da barra de navegação (app-08: a barra fica inteira dentro da área do app) */
export const ACIMA_DA_BARRA = { bottom: ALTURA_DA_BARRA } as const;
/**
 * O rodapé fixo da OS e do equipamento sobre a barra em cápsula: o FUNDO vai até o fim da área do app (por trás da
 * cápsula, sem a faixa por onde a lista apareceria cortada) e os BOTÕES ficam logo acima da barra.
 */
export const RODAPE_SOBRE_A_BARRA = { bottom: "0px", paddingBottom: ALTURA_DA_BARRA } as const;

/**
 * T1 (última linha cortada): o fim da tela com rodapé fixo (OS, equipamento) fica ACIMA dele, qualquer que seja a
 * altura do rodapé (o botão com o nome do próximo equipamento é mais alto). O rodapé mede a própria altura em
 * `--tec-rodape` (useMedirRodape); o <main> já soma a barra de baixo e uma folga, então aqui entra só a diferença.
 */
export const FIM_SOBRE_O_RODAPE = { paddingBottom: "calc(var(--tec-rodape, 10rem) - var(--tec-barra, 0px))" } as const;

/** Mede o rodapé fixo em `--tec-rodape` (some quando o rodapé sai da tela) */
export function useMedirRodape() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!el) return;
    const raiz = document.documentElement;
    const medir = () => raiz.style.setProperty("--tec-rodape", `${el.getBoundingClientRect().height}px`);
    medir();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); raiz.style.removeProperty("--tec-rodape"); };
  }, [el]);
  return setEl;
}

/* ═════════════════════════ topo ═════════════════════════ */

/**
 * A Rota no topo antes de iniciar e com a OS em andamento (P-19: depois de iniciar ela continua; o técnico sai para buscar
 * peça e volta). Concluída ou cancelada, não. O endereço escondido pela empresa segue a regra de "Exibir dados do cliente".
 */
export const rotaNoTopo = (status: string) => status === "AGENDADA" || status === "EM_ANDAMENTO";

/** g2-06/g2-07: dois textos que dizem o mesmo (sem caixa, acento, pontuação e espaços) */
export function mesmoTexto(a: string | null | undefined, b: string | null | undefined): boolean {
  const n = (t: string | null | undefined) => (t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").replace(/[^\p{L}\p{N}]+/gu, "");
  return !!n(a) && n(a) === n(b);
}

/**
 * Topo da OS (T1, itens 1, 14 e 19): a barra fina fixa (voltar, título ao rolar, sincronização e o chat da OS); a
 * identidade da OS — o tipo com a cor dele, a localização inteira, o cliente e os equipamentos —; o estado, o prazo e
 * o nº da OS; o que fazer, inteiro; e as ações de um toque (Rota, Ligar, WhatsApp). "Detalhes" é um
 * ícone pequeno ao lado do tipo.
 */
export const ESTADO_NAO_CONCLUIDA = { tom: "neutra", rotulo: "Não concluída", pulsa: false } as const;

export function TopoOs({ r, x, agora, previa, acoes }: {
  /** `registrar` ficou sem uso no topo (P-09: o "Comentários" abre o Chat, que grava pela fila dele) */
  r: RetratoAtividade; x: ExecucaoTela; agora: number; registrar?: Registrar; previa: boolean;
  /** A18: a câmera rápida e o "Mais ações" na barra fina (o rodapé fica com o botão principal na largura toda) */
  acoes?: React.ReactNode;
}) {
  const { config } = useTecnico();
  const [detalhes, setDetalhes] = useState(false);
  const c = r.cartao;
  const status = x.atividade.status;
  // O estado em texto com o ponto de cor (sem pílula), na mesma regra da linha do Meu dia. A18: "Em andamento" verde
  // com o ponto pulsando só com o cronômetro correndo; "Pausada" em cinza com o motivo; o prazo no texto dele
  const pausada = !!x.pausa && status === "EM_ANDAMENTO";
  // g2-36: a visita encerrada sem concluir volta a AGENDADA no aparelho — o topo dizia "A fazer". Agora "Não
  // concluída", em cinza (o âmbar é do prazo; a faixa logo abaixo diz o motivo e que aguarda reagendamento)
  const est = x.naoConcluida ? ESTADO_NAO_CONCLUIDA : estadoDaLinha({ estado: ESTADO_DO_STATUS[status] ?? "antes", status, pausada, prazo: c.prazo, agora });
  const problema = descricaoParaApp(c.descricao, config);
  const rotaVisivel = config.exibirDadosCliente && (!!c.rota || !!c.cliente) && rotaNoTopo(status);
  // App de campo, item 2 (19/12): sem Ligar e sem WhatsApp — o técnico não vê o telefone do cliente (o escritório vê)
  // T1 (14): a mesma identidade da linha do Meu dia (o tipo e os equipamentos como a tela os tem agora)
  // g2-05: o número de equipamentos fica só no contador da aba (no topo, o "5 equip." repetia)
  const id = { ...identidadeDaOs({ ...c, tipoOs: x.atividade.tipoOs ?? c.tipoOs, titulo: x.atividade.titulo || c.titulo, equipamentos: x.equipamentos.length }, { verDados: config.exibirDadosCliente }), equip: null };
  // g2-06: o "O que fazer" igual ao título que está logo acima não se repete
  const oQueFazer = problema && !mesmoTexto(problema, id.tipo) ? problema : null;
  // g2-08: as ações com a largura de uma coluna (a Rota sozinha não ocupa a barra toda)
  const nAcoes = [rotaVisivel].filter(Boolean).length;
  return (
    <header className="-mx-4 -mt-4 px-4 pt-3 pb-3 bg-white border-b border-surface-border space-y-2" data-topo-os>
      {/* G10 (teste de campo 19/12, OS-4479): o título "Higieniz… · OS-4479" fica sempre na barra (antes só aparecia
          depois de rolar e, no alto, sobravam os ícones sem nome); o corte continua no tipo, com o nº da OS inteiro
          (g1-24, QA-43). Os ícones ganham o rótulo curto embaixo (Enviado, Câmera, Mais, Chat) */}
      <BarraInterna voltar={{ rotulo: "Meu dia", onClick: () => voltarPara({ ver: "dia" }) }} titulo={tituloDaBarra(id.tipo, c.osNumero)} data-voltar-os
        tituloFixo rotulos direita={<>{acoes}<BotaoComentarios x={x} className="w-11 h-11" /></>} />
      <div className="flex items-start gap-1">
        {/* A18: a cor do tipo de OS é a barra fina ao lado da identidade (não mais o ponto) */}
        <div className="min-w-0 flex-1 flex gap-3">
          <BarraTipo cor={id.cor} solta />
          <div className="min-w-0 flex-1 space-y-1">
          <LinhasIdentidadeOs id={id} grande titulo={x.atividade.titulo || undefined} />
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm" data-estado-topo>
            {/* g2-34: o motivo da pausa fica só na faixa ("Pausada há 26 min · motivo"), não repetido aqui */}
            <PontoEstado tom={est.tom} rotulo={est.rotulo} pulsa={est.pulsa} className="self-center" data-status={status} />
            <SeloPrazo prazo={c.prazo} status={status} agora={agora} />
            {/* A18: a urgência em texto escuro com peso (o vermelho é do atrasado) */}
            {PRIORIDADE_DESTAQUE.has(c.prioridade) && <span className="font-semibold text-ink" data-prioridade-topo={c.prioridade}>{LABELS_PRIORIDADE[c.prioridade]}</span>}
            {/* g2-09: o nº da OS é código, não número — sem tabular-nums (os hífens ficavam espaçados) */}
            <span className="ml-auto text-ink-muted" data-os-topo>{c.osNumero}</span>
          </p>
          </div>
        </div>
        {/* T1 (1): "Detalhes" é um ícone pequeno (o resto do dado de escritório continua lá dentro) */}
        <button type="button" onClick={() => setDetalhes(true)} aria-label="Detalhes da OS" title="Detalhes da OS" data-abrir-detalhes
          className="shrink-0 -mr-2 inline-flex items-center justify-center rounded-full text-ink-muted active:bg-surface-alt touch-target">
          <Info className="w-5 h-5" aria-hidden />
        </button>
      </div>
      {/* O que fazer: o problema relatado (ou a descrição do serviço) INTEIRO — antes, cortado em 2 linhas com reticências */}
      {oQueFazer && (
        <section data-problema>
          <h2 className={ROTULO_SECAO}>{c.chamado ? "Problema relatado" : "O que fazer"}</h2>
          <p className="text-base text-ink whitespace-pre-line break-words" data-descricao>{oQueFazer}</p>
        </section>
      )}
      {/* Rota (antes de iniciar e em andamento): a barra de atalhos (como os do Meu dia). g2-08: cada ação com a largura de um
          terço, alinhadas à esquerda. App de campo, item 2: Ligar e WhatsApp saíram */}
      {nAcoes > 0 && (
        <nav className={cn(BARRA_ACOES_OS, nAcoes === 1 ? "w-1/3" : nAcoes === 2 ? "w-2/3" : "w-full")} aria-label="Contato e rota" data-acoes-topo>
          {rotaVisivel && (c.rota ? <BotaoRota rota={c.rota} vertical /> : <RotaSemEndereco vertical />)}
        </nav>
      )}
      {detalhes && <DetalhesOs r={r} x={x} previa={previa} onFechar={() => setDetalhes(false)} />}
    </header>
  );
}

/** "Detalhes": o texto inteiro do pedido, o endereço, o dado de escritório, a chegada de hoje e o que levar. */
function DetalhesOs({ r, x, previa, onFechar }: { r: RetratoAtividade; x: ExecucaoTela; previa: boolean; onFechar: () => void }) {
  const { config } = useTecnico();
  const c = r.cartao;
  const problema = descricaoParaApp(c.descricao, config);
  // g2-07: o (i) não repete o topo — "O que fazer" já está lá, inteiro; a "Atividade" (o título) só quando diz algo que
  // o topo não diz (nem o tipo, nem o que fazer)
  const titulo = x.atividade.titulo || c.titulo;
  const tipoNoTopo = (x.atividade.tipoOs?.nome ?? c.tipoOs?.nome ?? "").trim() || titulo;
  const tituloNovo = titulo && !mesmoTexto(titulo, tipoNoTopo) && !mesmoTexto(titulo, problema) ? titulo : null;
  const detalhes = detalhesDaOs(c, { titulo: tituloNovo, verDados: config.exibirDadosCliente });
  return (
    <Modal aberto folha titulo="Detalhes da OS" onFechar={onFechar}>
      <div className="space-y-4" data-detalhes-os>
        {/* Nada escrito pelo cliente nem pelo escritório: diz isso (o técnico não fica procurando) */}
        {!problema && !detalhes.some((d) => d.rotulo === "Orientação do escritório") && <p className="text-base text-ink-muted" data-sem-detalhes>Sem descrição nem orientação do escritório.</p>}
        {config.exibirDadosCliente && c.endereco && (
          <section>
            <h3 className={ROTULO_SECAO}>Endereço</h3>
            <p className="text-base text-ink" data-endereco-topo>{semTravessao(c.endereco)}</p>
          </section>
        )}
        {detalhes.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-base">
            {detalhes.map((d) => (
              <div key={d.rotulo} className="contents" data-detalhe={d.rotulo}>
                <dt className="text-ink-muted">{d.rotulo}</dt>
                <dd className="text-ink whitespace-pre-line break-words" {...(d.rotulo === "Orientação do escritório" && { "data-orientacao": "" })}>{d.valor}</dd>
              </div>
            ))}
          </dl>
        )}
        {!previa && <ChegadaNaOs r={r} x={x} />}
        <OQueLevarDaOs c={c} className="rounded-lg bg-surface-alt px-3 py-2" />
      </div>
    </Modal>
  );
}

/* ═════════════════════════ faixa ═════════════════════════ */

/** UMA faixa de aviso por vez (lib/tecnico/acao-os › faixaDaOs). */
export function FaixaDaOs({ faixa, x, registrar, andamento, aEnviar, origem, recusada }: {
  faixa: FaixaOs; x: ExecucaoTela; registrar: Registrar; andamento: SituacaoAndamento; aEnviar: number;
  /** A26: de onde veio a conclusão (pela fila deste aparelho) — a faixa diz quem concluiu */
  origem?: OrigemConclusao;
  /** B7: as gravações desta OS que o servidor não aceitou (a primeira dá o motivo) */
  recusada?: { n: number; motivo: string | null; conclusao: boolean };
}) {
  if (!faixa) return null;
  if (faixa === "recusada" && recusada) {
    return (
      <div className="rounded-card border border-atrasado/30 bg-atrasado-claro px-4 py-3 space-y-2" role="alert" data-faixa-recusada>
        <p className="text-base font-semibold text-atrasado-texto">{textoRecusada(recusada.n, recusada.motivo, recusada.conclusao)}</p>
        <button type="button" onClick={() => irPara({ ver: "perfil", sec: "sincronizacao" })} data-ver-recusadas
          className="w-full rounded-card border border-atrasado/30 bg-white py-3 text-base font-semibold text-atrasado-texto touch-target">
          Resolver na sincronização
        </button>
      </div>
    );
  }
  if (faixa === "nao-concluida" || faixa === "pausa") return <FaixaPausa x={x} registrar={registrar} semRetomar />;
  if (faixa === "esquecida") return <FaixaAndamento s={andamento} />;
  // Sem ícone de enfeite (docs/padrao-visual-app-tecnico.md, regra 5): o texto é o bloqueio ou o aviso
  const base = "rounded-card border px-4 py-3 text-base font-semibold flex items-start gap-2";
  // g2-15: antes de chegar, sem frase de instrução — o botão "Cheguei" do rodapé já diz o que fazer
  if (faixa === "antes-de-chegar") return null;
  // A18 (varredura): o âmbar é só do prazo — esperar o pedido, esperar o envio e a OS encerrada são faixas neutras
  if (faixa === "aguardando-pedido") {
    return <p className={cn(base, "bg-white border-surface-border text-ink")} data-cartao-aguardando-pedido>Aguardando pedido do cliente: o escritório precisa informar o pedido antes do início.</p>;
  }
  if (faixa === "somente-leitura") {
    const f = faixaSomenteLeitura(x.atividade.status, aEnviar, origem);
    // g2-52: a concluída aqui, sem nada a enviar, não repete o "Concluída" do topo (a falta de botões já diz que é leitura)
    if (f.texto === MSG_CONCLUIDA) return null;
    return (
      <p className={cn(base, f.tom === "ok" ? "bg-success-50 border-success-200 text-success-800" : "bg-surface-alt border-surface-border text-ink")} data-somente-leitura-faixa={f.tom}>
        {f.texto}
      </p>
    );
  }
  // g2-17/g2-18: "a enviar" é o ícone de sincronização da barra fina (com o número); a faixa repetia o mesmo
  return null;
}

/* ═════════════════════════ rodapé ═════════════════════════ */

/** A18: o botão principal do rodapé é PLANO (sem sombra) e ocupa a largura toda (o ⋯ e a câmera foram para a barra fina) */
const BOTAO = "w-full min-h-[60px] rounded-card px-4 py-3 text-lg font-bold inline-flex items-center justify-center gap-2 touch-target disabled:opacity-60";
/** O ícone de ação da barra fina (44 px), como o chat ao lado */
export const ICONE_BARRA = "shrink-0 w-11 h-11 inline-flex items-center justify-center rounded-full active:bg-surface-alt touch-target disabled:opacity-40";

/**
 * A18 (pedido do Edione): o conteúdo do botão "Próximo", na OS e no equipamento — o rótulo e o contador "2 de 7" numa
 * linha; a sala em letra grande; embaixo, o bloco, o tipo com a capacidade e a marca (e a TAG). Sem seta, sem
 * travessão e sem reticências: o texto quebra a linha.
 */
export function ConteudoProximo({ rotulo, destino, posicao = true, curta = false }: {
  rotulo: string; destino: DestinoProximo;
  /** g2-04: na OS, sem o "1 de 5" (é a posição na lista e se confundia com o progresso da aba logo acima) */ posicao?: boolean;
  /** g2-13: na OS, a mesma linha curta do cartão da lista ("Split 12.000 · LG · QR-VR1") */ curta?: boolean;
}) {
  const l = destino.linha;
  // o QR e a TAG nunca quebram no meio, como no cartão
  const partes = curta ? partesCurtas(l, destino.qr) : [];
  const linhaCurta = partes.length > 0 && partes.map(([k, v], i) => (
    <span key={k}>{i > 0 ? " · " : ""}<span className={k === "qr" || k === "tag" ? "whitespace-nowrap" : undefined} {...{ [`data-${k}-equip`]: "" }}>{v}</span></span>
  ));
  return (
    <span className="w-full min-w-0 flex flex-col items-stretch gap-0.5 text-left leading-tight" data-conteudo-proximo>
      <span className="flex items-baseline justify-between gap-3 text-sm font-semibold opacity-90">
        <span>{rotulo}</span>
        {posicao && <span className="shrink-0 whitespace-nowrap tabular-nums" data-contador-proximo>{textoPosicao(destino.posicao, destino.total)}</span>}
      </span>
      <span className="text-xl font-bold break-words" data-sala-proximo>{l.sala}</span>
      {curta
        ? linhaCurta && <span className="text-sm font-medium opacity-90 break-words" data-linha-proximo>{linhaCurta}</span>
        : (textoDaLinha(l) || l.tag || destino.qr) && (
          <span className="text-sm font-medium opacity-90 break-words" data-linha-proximo><PartesDoEquipamento l={l} qr={destino.qr} /></span>
        )}
    </span>
  );
}

/**
 * A18: a linha de baixo do equipamento (lista, topo do equipamento e botão "Próximo"), um jeito só: o bloco, o nome
 * próprio, o tipo com a capacidade e a marca, separados por " · ", e a TAG em negrito no fim. Cada parte com a sua
 * marca de dados; nunca corta (a linha quebra, mas a TAG e o QR ficam inteiros). Item 17: com `qr`, o QR fica no lugar da
 * TAG (é o que separa duas salas iguais), como no cartão da lista.
 */
export function PartesDoEquipamento({ l, semBloco, classeTag, qr }: { l: LinhaEquipamento; semBloco?: boolean; classeTag?: string; qr?: string | null }) {
  const partes: [string, string][] = [];
  if (l.bloco && !semBloco) partes.push(["bloco", l.bloco]);
  if (l.nome) partes.push(["nome", l.nome]);
  if (l.tipo) partes.push(["tipo", l.tipo]);
  if (l.marca) partes.push(["marca", l.marca]);
  return (
    <>
      {partes.map(([k, v], i) => (
        <span key={k}>{i > 0 ? " · " : ""}<span {...{ [`data-${k}-equip`]: "" }}>{v}</span></span>
      ))}
      {qr
        ? <>{partes.length ? " · " : ""}<span className="whitespace-nowrap" data-qr-equip>{textoQr(qr)}</span></>
        : l.tag && <>{partes.length ? " · " : ""}<span className={cn("font-bold whitespace-nowrap", classeTag)} data-tag-equip>TAG {l.tag}</span></>}
    </>
  );
}

/**
 * A18: a câmera rápida e o "Mais ações" (⋯) na barra fina da OS, ao lado do chat — o rodapé fica só com o botão
 * principal, na largura toda. A folha do "Mais ações" vai para o `body` (fora do cabeçalho fixo, como antes fora do
 * rodapé — B1, auditoria 05/12: os modais que ela abre, Pausar e despesa, não ficam presos).
 */
export function AcoesDaBarraOs({ menu, camera, cameraGerais }: {
  /** Conteúdo do "Mais ações"; null = sem o botão */ menu: ((fechar: () => void) => React.ReactNode) | null;
  /** A câmera rápida; ausente = sem câmera (antes de chegar, OS encerrada) */ camera?: () => void;
  /**
   * T2 (20): na aba Fotos, a mesma câmera tira as fotos gerais da OS (um botão de câmera só na tela); no limite fica
   * desligada, com o aviso do limite
   */
  cameraGerais?: { desligada: boolean; aviso: string | null };
}) {
  const [maisAberto, setMaisAberto] = useState(false);
  const fechar = () => setMaisAberto(false);
  // G10: na barra da OS (BarraInterna com `rotulos`), o nome curto embaixo de cada ícone
  const rotulos = useRotulosNaBarra();
  return (
    <>
      {camera && (
        <button type="button" onClick={camera} aria-label={cameraGerais ? cameraGerais.aviso ?? "Fotos gerais da OS" : "Câmera rápida"} title={cameraGerais ? "Fotos gerais da OS" : "Câmera rápida"}
          disabled={cameraGerais?.desligada} data-abrir-camera-rapida data-camera-gerais={cameraGerais ? "" : undefined}
          className={cn(ICONE_BARRA, rotulos && COM_ROTULO, "text-primary-700")}>
          <Camera className="w-6 h-6" aria-hidden />
          {/* G10: com o rótulo à vista, o nome inteiro fica só no aria-label (sem o texto escondido repetido) */}
          {rotulos ? <RotuloDaBarra texto={cameraGerais ? "Fotos" : "Câmera"} /> : <span className="sr-only">{cameraGerais ? "Fotos gerais da OS" : "Câmera rápida"}</span>}
        </button>
      )}
      {menu && (
        <button type="button" onClick={() => setMaisAberto(true)} aria-label="Mais ações" title="Mais ações" data-mais-acoes className={cn(ICONE_BARRA, rotulos && COM_ROTULO, "text-ink")}>
          <MoreHorizontal className="w-6 h-6" aria-hidden />
          <RotuloDaBarra texto="Mais" />
        </button>
      )}
      {maisAberto && menu && typeof document !== "undefined" && createPortal(
        <Modal aberto folha titulo="Mais ações" onFechar={fechar}>
          <div className={LISTA_MENU_OS} data-menu-os>{menu(fechar)}</div>
        </Modal>,
        document.body,
      )}
    </>
  );
}

/**
 * O rodapé fixo: UM botão principal, na largura toda. Antes de chegar, com o "A caminho" ainda por tocar, ele fica ao
 * lado do "Cheguei", discreto — C1 (auditoria 05/12): a mesma ordem da linha do Meu dia.
 */
export function RodapeOs({ acao, tocando, proximo, onAcao }: {
  acao: AcaoOs; tocando: boolean; /** A18: o próximo equipamento (sala, bloco, tipo, marca e a posição "2 de 7") */ proximo?: DestinoProximo | null;
  onAcao: (tipo: AcaoOs["tipo"] | "a-caminho") => void;
}) {
  const medir = useMedirRodape();
  if (acao.tipo === "nenhuma") return null;
  return (
    <div ref={medir} className="fixed inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-surface-border" style={RODAPE_SOBRE_A_BARRA} data-rodape-os>
      <div className="max-w-2xl mx-auto px-4 py-2 flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <BotaoPrincipal acao={acao} tocando={tocando} proximo={proximo} onAcao={onAcao} />
        </div>
        {acao.tipo === "cheguei" && acao.aCaminho && (
          <button type="button" onClick={() => onAcao("a-caminho")} disabled={tocando} data-aviso="A_CAMINHO"
            className="shrink-0 min-h-[60px] px-3 text-base font-semibold text-ink-muted active:text-ink inline-flex items-center gap-1.5 touch-target disabled:opacity-60">
            <Car className="w-5 h-5" aria-hidden /> A caminho
          </button>
        )}
      </div>
    </div>
  );
}

function BotaoPrincipal({ acao, tocando, proximo, onAcao }: { acao: AcaoOs; tocando: boolean; proximo?: DestinoProximo | null; onAcao: (tipo: AcaoOs["tipo"]) => void }) {
  switch (acao.tipo) {
    case "cheguei":
      return <button type="button" onClick={() => onAcao("cheguei")} disabled={tocando} data-aviso="CHEGOU" data-cheguei data-acao-principal="cheguei" className={cn(BOTAO, "bg-acento text-white active:bg-acento-hover")}><MapPin className="w-6 h-6" aria-hidden /> Cheguei</button>;
    case "agendada":
      // N4 (decisão do Edione): dia futuro — sem botão, só a data, discreta
      return <p className="min-h-[60px] px-2 inline-flex w-full items-center justify-center text-base text-ink-muted" data-acao-principal="agendada" data-os-agendada={acao.dia}>{textoAgendadaPara(acao.dia)}</p>;
    case "aguardando-pedido":
      return <button type="button" disabled data-acao-principal="aguardando-pedido" className={cn(BOTAO, "bg-surface-linha text-ink-muted")}><Hourglass className="w-6 h-6" aria-hidden /> Aguardando pedido</button>;
    case "retomar":
      return <button type="button" onClick={() => onAcao("retomar")} disabled={tocando} data-retomar data-acao-principal="retomar" className={cn(BOTAO, "bg-primary-600 text-white active:bg-primary-700")}><PlayCircle className="w-6 h-6" aria-hidden /> Retomar</button>;
    case "conferir":
      // A18: o âmbar é só do prazo — conferir as fotos é a ação da vez, na cor das ações
      return <button type="button" onClick={() => onAcao("conferir")} data-conferir-fotos data-acao-principal="conferir" className={cn(BOTAO, "bg-primary-600 text-white active:bg-primary-700")} aria-label={`${rotuloConferir(acao.fotos)}: fotos a identificar`}><Images className="w-6 h-6" aria-hidden /> {rotuloConferir(acao.fotos)}</button>;
    case "proximo":
      // A18: largura toda, plano, sem seta; a sala do próximo em letra grande e o "2 de 7" numa linha com o rótulo
      return (
        <button type="button" onClick={() => onAcao("proximo")} data-proximo-equipamento={acao.equipamentoId} data-acao-principal="proximo"
          aria-label={proximo ? `Próximo equipamento: ${proximo.linha.sala}` : "Próximo equipamento"}
          className={cn(BOTAO, "bg-primary-600 text-white active:bg-primary-700 py-2.5")}>
          {proximo ? <ConteudoProximo rotulo="Próximo equipamento" destino={proximo} posicao={false} curta /> : "Próximo equipamento"}
        </button>
      );
    case "concluir":
      return <button type="button" onClick={() => onAcao("concluir")} data-concluir-atividade data-acao-principal="concluir" className={cn(BOTAO, acao.pronto ? "bg-success-600 text-white active:bg-success-700" : "bg-primary-600 text-white active:bg-primary-700")}><ClipboardCheck className="w-6 h-6" aria-hidden /> Concluir atividade</button>;
    default:
      return null;
  }
}

/**
 * Uma linha do menu "Mais ações": alvo grande, ícone à esquerda. g2-28: linha de lista simples (a caixa com divisórias
 * é a LISTA_MENU_OS), não um cartão com borda por item
 */
export const ITEM_MENU_OS = "w-full min-h-[56px] rounded-none border-0 bg-white px-4 py-3 text-base font-semibold text-ink inline-flex items-center justify-start gap-3 active:bg-surface-alt touch-target";
/** g2-28: a caixa do menu, uma lista com divisórias (a mesma das outras listas de ação) */
export const LISTA_MENU_OS = "rounded-card border border-surface-border bg-white overflow-hidden divide-y divide-surface-border [&>*]:w-full";

/**
 * O conteúdo do "Mais ações": pausar, "Precisa de orçamento", despesa da OS e, por ÚLTIMO, concluir (quando o botão
 * principal é outro). Item 14 (D3): o Concluir fica no fim — o que encerra a visita não é o primeiro toque do menu; com
 * algo faltando, ele abre a folha "Antes de concluir" (P-07, components/tecnico/faltam-ao-concluir).
 */
export function MenuOs({ r, x, registrar, fechar, concluir, orcamento = false }: {
  r: RetratoAtividade; x: ExecucaoTela; registrar: Registrar; fechar: () => void;
  /** "Concluir atividade" (null = o botão principal já é ele, ou não cabe) */ concluir: (() => void) | null;
  /** Item 23: "Precisa de orçamento" (não na prévia antes de chegar: marcar iniciaria a atividade) */ orcamento?: boolean;
}) {
  return (
    <>
      {podePausar(x) && <BotaoPausar r={r} x={x} registrar={registrar} className={ITEM_MENU_OS} aoFechar={fechar} />}
      {orcamento && <BotaoPrecisaOrcamento x={x} registrar={registrar} className={ITEM_MENU_OS} aoFechar={fechar} />}
      <BotaoLancarDespesa atividadeId={x.atividade.id} osNumero={x.os.numero} className={ITEM_MENU_OS} aoFechar={fechar} />
      {concluir && (
        <button type="button" onClick={() => { fechar(); concluir(); }} data-concluir-atividade data-ultimo-do-menu className={ITEM_MENU_OS}>
          <ClipboardCheck className="w-5 h-5 text-success-700" aria-hidden /> Concluir atividade
        </button>
      )}
    </>
  );
}
