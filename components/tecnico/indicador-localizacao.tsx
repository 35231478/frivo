"use client";

import { MapPin, MapPinOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { horaBR } from "@/lib/fuso";
import { raioNoAparelho } from "@/lib/tecnico/localizacao-modo";
import {
  localizacaoNoTopo, ROTULO_FAIXA_LOCALIZACAO, ROTULO_ICONE_LOCALIZACAO, ROTULO_ICONE_LOCALIZACAO_BLOQUEADA, ROTULO_ICONE_LOCALIZACAO_FORA,
} from "@/lib/tecnico/localizacao-topo";
import { COM_ROTULO, RotuloDaBarra, useRotulosNaBarra } from "@/components/tecnico/rotulo-barra";

const abrirDetalhes = () => irPara({ ver: "perfil", sec: "localizacao" });

/**
 * TRANSPARÊNCIA: com "Rastrear localização dos técnicos" ligado na empresa, o técnico vê o tempo todo, no topo do app,
 * que a localização dele está sendo compartilhada. T1 (3): é um ÍCONE no topo (não mais a faixa em todas as telas);
 * tocar abre Perfil › Localização, com o que é lido, quando e a hora da última leitura. Rastreamento desligado: nada.
 */
export function IndicadorLocalizacao() {
  const { rastreio } = useTecnico();
  const topo = localizacaoNoTopo(rastreio);
  if (!rastreio || !topo.icone) return null;
  const bloqueada = topo.faixa === "bloqueada";
  const Icone = bloqueada || rastreio.fora ? MapPinOff : MapPin;
  const rotulo = bloqueada ? ROTULO_ICONE_LOCALIZACAO_BLOQUEADA : rastreio.fora ? ROTULO_ICONE_LOCALIZACAO_FORA : ROTULO_ICONE_LOCALIZACAO;
  const rotulos = useRotulosNaBarra();
  return (
    <button type="button" onClick={abrirDetalhes} data-indicador-localizacao data-leitura={rastreio.leitura} aria-label={rotulo} title={rotulo}
      className={cn("inline-flex items-center justify-center rounded-full touch-target", rotulos && COM_ROTULO, bloqueada ? "text-atrasado-texto" : rastreio.fora ? "text-ink-muted" : "text-acento")}>
      <Icone className="w-5 h-5" aria-hidden />
      {/* G10: o rótulo curto na barra da OS */}
      <RotuloDaBarra texto="Local" />
    </button>
  );
}

/**
 * A FAIXA da localização: só com problema (permissão negada ou o aparelho sem posição), em qualquer tela. Uma linha:
 * o rótulo curto e o botão que abre o porquê (Perfil › Localização).
 */
export function FaixaLocalizacao() {
  const { rastreio } = useTecnico();
  const { faixa } = localizacaoNoTopo(rastreio);
  if (!faixa) return null;
  return (
    // A18: bloqueada é o mesmo vermelho da linha "Localização" do Perfil; sem posição, cinza (o app tenta sozinho)
    <div className={cn("border-b", faixa === "bloqueada" ? "bg-atrasado-claro border-atrasado/20 text-atrasado-texto" : "bg-surface-alt border-surface-border text-ink")} data-faixa-localizacao={faixa}>
      <div className="flex items-center gap-2 pl-4 pr-1 max-w-2xl mx-auto text-sm font-semibold">
        <span className="min-w-0 flex-1 truncate">{ROTULO_FAIXA_LOCALIZACAO[faixa]}</span>{" "}
        <button type="button" onClick={abrirDetalhes} data-faixa-localizacao-ver className="shrink-0 px-3 font-semibold underline underline-offset-2 touch-target">Ver</button>
      </div>
    </div>
  );
}

/** Perfil › Localização: o que é lido, quando, a última leitura e o último envio (antes, o modal da faixa). */
export function DetalhesLocalizacao() {
  const { rastreio, config } = useTecnico();
  if (!rastreio || rastreio.desligado) {
    return <p className="text-base text-ink-muted" data-localizacao-desligada>A empresa não acompanha a localização deste celular.</p>;
  }
  const bloqueada = rastreio.leitura === "sem-permissao";
  const semGps = rastreio.leitura === "sem-gps";
  const hora = (ms: number | null) => (ms ? horaBR(ms) : null);
  return (
    <div className="space-y-3 text-sm text-ink" data-detalhes-localizacao>
      <p>A empresa vê no mapa a última posição deste celular, com o horário e o nível da bateria.</p>
      <p className="text-ink-muted">A leitura só acontece com o app aberto. Com o app fechado, nada é lido.</p>
      <p className="text-ink-muted" data-fora-do-expediente={rastreio.fora ? "agora" : ""}>Fora do expediente, nada é lido nem aparece no mapa. Visita em andamento conta como expediente.</p>
      <p className="text-ink-muted" data-quando-le>Quando: ao abrir, no “Cheguei”, ao iniciar e concluir a OS e a cada 5 minutos.</p>
      {/* Chegada pelo GPS (segunda rodada, item 5): o que mais a posição faz, dito aqui (e não no meio da tela) */}
      {raioNoAparelho(config) > 0 && (
        <p className="text-ink-muted" data-lgpd-chegada>
          Chegada: a até {raioNoAparelho(config)} m do local de uma OS de hoje, o app pergunta pela chegada. A comparação fica no celular.
          Na primeira chegada a um local sem posição no cadastro, a posição do celular passa a ser a do local.
        </p>
      )}
      <dl className="rounded-card border border-surface-border bg-white divide-y divide-surface-border">
        <div className="flex justify-between gap-3 px-3 py-2"><dt className="text-ink-muted">Última leitura</dt><dd className="font-semibold" data-ultima-leitura>{hora(rastreio.ultimaLeituraEm) ?? "—"}</dd></div>
        <div className="flex justify-between gap-3 px-3 py-2"><dt className="text-ink-muted">Último envio</dt><dd className="font-semibold" data-ultimo-envio>{hora(rastreio.ultimoEnvioEm) ?? "—"}</dd></div>
        {rastreio.aEnviar > 0 && <div className="flex justify-between gap-3 px-3 py-2"><dt className="text-ink-muted">No celular, a enviar</dt><dd className="font-semibold" data-posicoes-a-enviar>{rastreio.aEnviar}</dd></div>}
      </dl>
      {bloqueada && <p className="rounded-card bg-atrasado-claro border border-atrasado/20 px-3 py-2 text-atrasado-texto" data-localizacao-bloqueada>A localização está bloqueada neste navegador. Nada é enviado até a permissão ser liberada.</p>}
      {semGps && <p className="rounded-card bg-surface-alt border border-surface-border px-3 py-2 text-ink-muted" data-localizacao-sem-gps>O celular não informou a posição na última tentativa. O app tenta de novo sozinho.</p>}
      <p className="text-xs text-ink-muted">Quem liga e desliga é a empresa, em Configurações › Equipe de campo › App do colaborador.</p>
    </div>
  );
}
