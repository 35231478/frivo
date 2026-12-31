"use client";

/**
 * CHEGADA PELO GPS (segunda rodada do app, item 5): "Chegou a <unidade>?" com "Registrar chegada" e "Agora não".
 *
 * Só existe com a "Localização do técnico" em "Só na chegada" ou "Acompanhar no mapa" e o raio da pergunta maior que
 * zero (P-01, lib/tecnico/localizacao-modo; Equipes › App do colaborador; lib/tecnico/chegada-gps). Enquanto alguma OS de HOJE espera o "Cheguei", o app acompanha a
 * posição do aparelho (só com a localização já permitida: não pede permissão aqui) e compara, no próprio aparelho, com
 * o local da OS. Nada dessa comparação é guardado nem enviado. Sem OS esperando, o GPS nem é lido por aqui.
 *
 * Dentro do raio:
 *  - no app aberto: a folha no rodapé (uma linha com a pergunta e os dois botões);
 *  - com o app em segundo plano e as notificações do aparelho permitidas: também a notificação do sistema (pelo
 *    service worker do PWA); o toque nela traz o app, onde a mesma folha está. Sem permissão ou sem suporte: só a folha.
 * "Registrar chegada" é o MESMO "Cheguei" do card (useAcoesDeChegada): as mesmas perguntas, a mesma fila (sem sinal
 * também) e a mesma entrada na OS. "Agora não" vale para aquela atividade naquele dia (guardado no aparelho).
 */
import { inicioBloqueado, osJaComecou } from "@/lib/tecnico/assinatura-pendente";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTecnico, useVista } from "@/components/tecnico/contexto";
import { emAndamentoAgora } from "@/components/tecnico/meu-dia";
import { RotuloCheguei, useAcoesDeChegada, useAgora } from "@/components/tecnico/aviso-cliente";
import { chaveDiaBR } from "@/lib/fuso";
import { situacaoDoCartao, guardadoDoRetrato, visitaEncerradaAqui, type Guardado } from "@/lib/tecnico/chegada";
import { observarPosicao, permissaoLocalizacao, type Coordenadas } from "@/lib/tecnico/geo";
import {
  ACAO_AGORA_NAO, ACAO_REGISTRAR_CHEGADA, CHAVE_RECUSAS_CHEGADA, EVENTO_DIA_GUARDADO, candidatasChegada, chegadaPerto, recusar, recusasDeHoje, tituloChegada,
  type RecusasChegada,
} from "@/lib/tecnico/chegada-gps";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { raioNoAparelho } from "@/lib/tecnico/localizacao-modo";

/** Os testes trocam o GPS, a permissão e a notificação do sistema */
export interface OpcoesChegada {
  observar?: (aoLer: (c: Coordenadas) => void) => () => void;
  permissao?: () => Promise<PermissionState | "indisponivel">;
  notificar?: (titulo: string, atividadeId: string) => Promise<boolean>;
  visivel?: () => boolean;
  /** De quanto em quanto tempo a lista guardada do dia é relida (o Meu dia baixa e guarda; aqui só se lê) */
  releituraMs?: number;
}

const ICONE = "/icons/icon-192.png";

/** A notificação do sistema (PWA): só com a permissão JÁ dada e o service worker ativo. Nunca pede permissão. */
export async function notificarChegada(titulo: string, atividadeId: string): Promise<boolean> {
  if (typeof window === "undefined" || typeof Notification === "undefined" || Notification.permission !== "granted" || !("serviceWorker" in navigator)) return false;
  try {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
    if (!reg) return false;
    await reg.showNotification(titulo, {
      body: ACAO_REGISTRAR_CHEGADA, tag: `chegada-${atividadeId}`, icon: ICONE, badge: ICONE, data: { url: "/tecnico" },
      // o toque (na notificação ou na ação) só traz o app: a pergunta está lá, e o registro é sempre o "Cheguei" do app
      actions: [{ action: "abrir", title: ACAO_REGISTRAR_CHEGADA }],
    } as NotificationOptions);
    return true;
  } catch {
    return false;
  }
}

interface ListaGuardada { dados: { atividades?: CartaoTela[] } | null; baixadoEm: number }

/** O dia guardado no aparelho (a lista do Meu dia, a fila e os retratos): o mesmo que o card usa para saber se já chegou */
function useDiaGuardado(ligado: boolean, releituraMs: number) {
  const { motor, estado } = useTecnico();
  const [dia, setDia] = useState<{ cartoes: CartaoTela[]; fila: OperacaoFila[]; guardados: Map<string, Guardado>; listaEm: number | null; recusas: RecusasChegada }>(
    { cartoes: [], fila: [], guardados: new Map(), listaEm: null, recusas: {} },
  );
  const [volta, setVolta] = useState(0);
  useEffect(() => {
    if (!ligado) return;
    const t = setInterval(() => setVolta((v) => v + 1), releituraMs);
    return () => clearInterval(t);
  }, [ligado, releituraMs]);
  const reler = useCallback(() => setVolta((v) => v + 1), []);
  // O Meu dia acabou de guardar a lista nova: relê já (a OS que entrou no dia pergunta sem esperar a próxima volta)
  useEffect(() => {
    if (!ligado) return;
    window.addEventListener(EVENTO_DIA_GUARDADO, reler);
    return () => window.removeEventListener(EVENTO_DIA_GUARDADO, reler);
  }, [ligado, reler]);
  useEffect(() => {
    if (!ligado || !motor) return;
    let vivo = true;
    void (async () => {
      try {
        const [lista, fila, recusas] = await Promise.all([
          motor.banco.ler<ListaGuardada>("meuDia"), motor.banco.fila(), motor.banco.ler<RecusasChegada>(CHAVE_RECUSAS_CHEGADA),
        ]);
        const cartoes = lista?.dados?.atividades ?? [];
        const retratos = await Promise.all(cartoes.map((c) => motor.banco.retrato(c.atividadeId)));
        const guardados = new Map<string, Guardado>();
        for (const g of retratos) if (g) guardados.set(g.atividadeId, guardadoDoRetrato(g.retrato, g.salvoEm));
        if (vivo) setDia({ cartoes, fila, guardados, listaEm: lista?.baixadoEm ?? null, recusas: recusas ?? {} });
      } catch { /* banco fechado (saindo do app): fica o que havia */ }
    })();
    return () => { vivo = false; };
  }, [ligado, motor, estado.versao, volta]);
  return { ...dia, reler };
}

export function HostChegada(op: OpcoesChegada) {
  const { motor, config, usuario } = useTecnico();
  const raio = raioNoAparelho(config);
  // Só OS › Visualizar: não há "Cheguei" a registrar (varredura do app, 22/12)
  // Dia inteiro simulado (2ª rodada, 22/12): com a tela de uma OS aberta, a folha cobria o "Cheguei" da própria OS e,
  // com várias OS no mesmo local, falava da mais perto — que podia ser outra. Ali vale o "Cheguei" da OS aberta.
  const vista = useVista();
  const ligado = !!motor && raio > 0 && usuario.podeGravar && vista?.ver !== "os";
  const agora = useAgora();
  const hoje = chaveDiaBR(agora);
  const dia = useDiaGuardado(ligado, op.releituraMs ?? 30_000);
  // Varredura do app (22/12): com uma OS em andamento (e não pausada), a pergunta não aparece — ela cobria a tela da OS
  // e o chat enquanto o técnico trabalhava no mesmo local; o "Cheguei" da seguinte continua no Meu dia
  const ocupado = useMemo(() => ligado && dia.cartoes.some((c) => emAndamentoAgora(c, dia.fila, { guardados: dia.guardados, listaEm: dia.listaEm })), [ligado, dia]);
  const candidatas = useMemo(() => (ligado && !ocupado ? candidatasChegada(dia.cartoes, {
    hoje, recusadas: recusasDeHoje(dia.recusas, hoje),
    aindaNaoChegou: (c) => {
      // Encerrada sem concluir neste aparelho (23/12): sem sinal, a lista ainda a traz, mas ela espera o escritório
      if (visitaEncerradaAqui(c.atividadeId, dia.fila, dia.listaEm)) return false;
      const { status, avisos, estado } = situacaoDoCartao(c, dia.fila, { guardado: dia.guardados.get(c.atividadeId), listaEm: dia.listaEm, agora });
      // Assinatura do Frivo em atraso: a OS que ainda não começou não pergunta a chegada
      return estado === "a-caminho" || (estado === "antes" && !inicioBloqueado(usuario.assinaturaPendente, osJaComecou(status, avisos)));
    },
  }) : []), [ligado, ocupado, dia, hoje, agora]);

  // O GPS só é acompanhado enquanto há OS de hoje esperando o "Cheguei" (e com a localização já permitida)
  const [pos, setPos] = useState<Coordenadas | null>(null);
  const esperando = candidatas.length > 0;
  const { observar = observarPosicao, permissao = permissaoLocalizacao } = op;
  useEffect(() => {
    if (!esperando) { setPos(null); return; }
    let parar: (() => void) | null = null;
    let vivo = true;
    void permissao().catch(() => "indisponivel" as const).then((p) => {
      // "Localização bloqueada" ou ainda não respondida: aqui não se pede (a faixa do topo cuida disso)
      if (!vivo || (p !== "granted" && p !== "indisponivel")) return;
      parar = observar((c) => { if (vivo) setPos(c); });
    });
    return () => { vivo = false; parar?.(); };
  }, [esperando, observar, permissao]);

  const perto = chegadaPerto(candidatas, pos, raio);

  // App em segundo plano: a notificação do sistema, uma vez por atividade
  const notificadas = useRef(new Set<string>());
  const { notificar = notificarChegada, visivel = () => typeof document === "undefined" || document.visibilityState === "visible" } = op;
  const alvo = perto?.c.atividadeId ?? null;
  useEffect(() => {
    if (!perto || visivel() || notificadas.current.has(perto.c.atividadeId)) return;
    notificadas.current.add(perto.c.atividadeId);
    void notificar(tituloChegada(perto.nome), perto.c.atividadeId);
    // só quando muda a OS de que se fala
  }, [alvo]); // eslint-disable-line react-hooks/exhaustive-deps

  const agoraNao = useCallback(async (atividadeId: string) => {
    if (!motor) return;
    const novas = recusar(dia.recusas, atividadeId, hoje);
    try { await motor.banco.gravar(CHAVE_RECUSAS_CHEGADA, novas); } catch { /* sem espaço: a pergunta some só agora */ }
    dia.reler();
  }, [motor, dia, hoje]);
  // "Agora não" some na hora, antes de o aparelho reler (o toque não espera o banco)
  const [dispensada, setDispensada] = useState<string | null>(null);

  if (!perto || perto.c.atividadeId === dispensada) return null;
  return <FolhaChegada key={perto.c.atividadeId} c={perto.c} nome={perto.nome} onAgoraNao={() => { setDispensada(perto.c.atividadeId); void agoraNao(perto.c.atividadeId); }} />;
}

/** A pergunta no app: uma linha com o local e os dois botões, presa logo acima da barra de baixo. */
function FolhaChegada({ c, nome, onAgoraNao }: { c: CartaoTela; nome: string; onAgoraNao: () => void }) {
  const { chegar, tocando } = useAcoesDeChegada(c);
  const titulo = tituloChegada(nome);
  return (
    <div role="dialog" aria-label={titulo} data-chegada-gps={c.atividadeId}
      className="fixed inset-x-0 z-40 px-4 pointer-events-none" style={{ bottom: "calc(var(--tec-barra, 6rem) + 0.5rem)" }}>
      <div className="pointer-events-auto max-w-md mx-auto bg-white rounded-card border border-surface-border shadow-lg p-3 space-y-2">
        <p className="text-base font-bold text-ink leading-snug line-clamp-2 break-words" data-chegada-titulo>{titulo}</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void chegar()} disabled={!!tocando} data-chegada-registrar
            className="flex-1 min-h-[44px] rounded-card bg-acento text-white text-sm font-bold active:bg-acento-hover disabled:opacity-60 touch-target">
            {tocando === "CHEGOU" ? <RotuloCheguei registrando /> : ACAO_REGISTRAR_CHEGADA}
          </button>
          <button type="button" onClick={onAgoraNao} disabled={!!tocando} data-chegada-agora-nao
            className="shrink-0 min-h-[44px] px-3 text-sm font-semibold text-ink-muted active:text-ink disabled:opacity-60 touch-target">
            {ACAO_AGORA_NAO}
          </button>
        </div>
      </div>
    </div>
  );
}
