"use client";

import { agoraMs } from "@/lib/tecnico/relogio";
import { useAgora } from "@/lib/tecnico/use-agora-certa";
import { inicioBloqueado } from "@/lib/tecnico/assinatura-pendente";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { confirmar, toast } from "@/components/ui/avisos";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { toqueLeve } from "@/lib/haptico";
import { useLiberarParaIniciar } from "@/components/tecnico/simultaneas";
import { TITULO_LONGE, coordDaRota, distanciaLonge, textoLonge, type Longe } from "@/lib/tecnico/chegada-longe";
import { permissaoLocalizacao, posicaoDaChegada } from "@/lib/tecnico/geo";
import { leituraServeParaLocal, type PosicaoLocal } from "@/lib/tecnico/chegada-gps";
import { modoNoAparelho } from "@/lib/tecnico/localizacao-modo";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";
import { chaveDiaBR } from "@/lib/fuso";
import { EVENTOS_AVISO, avisoDoDia, ehDiaFuturo, rotuloAviso, type AvisoTela, type EventoAviso, type TomAviso } from "@/lib/tecnico/aviso-cliente";
import type { ExecucaoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const TOM: Record<TomAviso, string> = {
  ok: "bg-success-50 border-success-200 text-success-800",
  // A18: esperando o envio é cinza (o âmbar é só do prazo)
  espera: "bg-surface-alt border-surface-border text-ink",
  neutro: "bg-surface-alt border-surface-border text-ink-muted",
};

// O relógio das telas do app, acertado pela hora do servidor (lib/tecnico/use-agora-certa.ts); quem já importava daqui continua funcionando
export { useAgora };

/**
 * O TOQUE de "A caminho" / "Cheguei" — o gatilho fica no card da OS (Meu dia / Agenda); a regra é a de
 * sempre: o toque registra o horário na OS e o cliente recebe um e-mail curto (se houver sinal na
 * hora). Um toque de cada por dia. Sem sinal, o horário fica no aparelho e sobe depois; o aviso só
 * sai se o sinal voltar dentro da janela. Devolve true quando o aparelho guardou o toque.
 */
export function useToqueAviso(atividadeId: string) {
  const { motor } = useTecnico();
  const [tocando, setTocando] = useState<EventoAviso | null>(null);
  // Dois toques no mesmo instante (antes de a tela redesenhar) contam como um só — por dia: o app
  // que ficou aberto de um dia para o outro volta a aceitar o toque
  const tocados = useRef(new Set<string>());

  const tocar = useCallback(async (evento: EventoAviso, longe?: Longe | null, posicaoLocal?: PosicaoLocal | null): Promise<boolean> => {
    const marca = `${evento}|${chaveDiaBR(agoraMs())}`;
    if (!motor || tocados.current.has(marca)) return false;
    tocados.current.add(marca);
    setTocando(evento);
    try {
      await motor.registrar([{ tipo: "avisoCliente", atividadeId, dados: { evento, ...(longe && { longe }), ...(posicaoLocal && { posicaoLocal }) } }]);
      // QA-07: sem sinal, nada sobre o aviso ao cliente (é do escritório); o horário fica no aparelho e o topo conta o que sobe
      return true;
    } catch {
      // O aparelho não guardou (sem espaço, armazenamento bloqueado): o botão volta a valer
      tocados.current.delete(marca);
      toast(MSG_SEM_ESPACO, "erro");
      return false;
    } finally {
      setTocando(null);
    }
  }, [motor, atividadeId]);

  return { tocar, tocando };
}

const diaMes = (dia: string) => dia.split("-").reverse().slice(0, 2).join("/");

/**
 * A chegada está longe do endereço da OS? Só com a localização JÁ permitida (não abre pedido de permissão no "Cheguei")
 * e com as coordenadas do local na rota do cartão; leitura curta, para não segurar o toque. null = perto ou sem saber.
 */
async function chegadaLonge(rota: string | null | undefined): Promise<Longe | null> {
  const os = coordDaRota(rota);
  if (!os || (await permissaoLocalizacao()) !== "granted") return null;
  const pos = await posicaoDaChegada(4000);
  const distanciaM = distanciaLonge(pos, os);
  return pos && distanciaM !== null ? { distanciaM, lat: pos.lat, lng: pos.lng, precisao: pos.precisao } : null;
}

/**
 * Chegada pelo GPS (segunda rodada, item 5): a unidade da OS está sem posição no cadastro — a leitura do aparelho na
 * hora do "Cheguei" vai junto do toque e o servidor grava na unidade (se ela ainda estiver sem). Só com "Rastrear
 * localização dos técnicos" ligado e a localização JÁ permitida; leitura curta e só se o GPS for bom o bastante.
 */
async function posicaoParaOLocal(rastrear: boolean, semPosicao: boolean | undefined): Promise<PosicaoLocal | null> {
  if (!rastrear || !semPosicao || (await permissaoLocalizacao()) !== "granted") return null;
  const pos = await posicaoDaChegada(4000);
  return leituraServeParaLocal(pos) ? { lat: pos.lat, lng: pos.lng, precisao: pos.precisao } : null;
}

/**
 * "A caminho" e "Cheguei" — os mesmos toques no card do Meu dia/Agenda e no rodapé da OS aberta antes de chegar.
 * N4 (decisão do Edione): OS de DIA FUTURO não tem os dois (`futuro`: a tela não mostra os botões; o toque, se vier,
 * não grava nada; o servidor também recusa). OS de dia passado (atrasada) pergunta antes (um toque por engano avisaria
 * o cliente). "Cheguei" registra a chegada e entra na OS: sem destino do QR, segue direto para o primeiro equipamento.
 */
export function useAcoesDeChegada(c: { atividadeId: string; dia?: string | null; rota?: string | null; localSemPosicao?: boolean }, depoisDeChegar?: { e?: string | null; inc?: string | null },
  /** Assinatura do Frivo em atraso: só a OS que já começou tem os botões (lib/tecnico/assinatura-pendente) */ comecou = true) {
  const agora = useAgora();
  const { config, usuario } = useTecnico();
  const { tocar, tocando } = useToqueAviso(c.atividadeId);
  // OS simultâneas (leva campo, item 18): "A caminho" já conta — a regra da empresa confere antes do toque
  const liberar = useLiberarParaIniciar();
  const futuro = ehDiaFuturo(c.dia, agora);
  // Do toque até a OS abrir há a leitura do GPS (até 4 s): o botão responde na hora e o segundo toque não conta
  const [chegando, setChegando] = useState(false);
  const emCurso = useRef(false);
  async function confirmarOutroDia(pergunta: string) {
    if (futuro) return false;
    if (!c.dia || c.dia === chaveDiaBR(agora)) return true;
    return confirmar({ titulo: `OS agendada para ${diaMes(c.dia)}`, mensagem: pergunta, confirmarTexto: "Sim" });
  }
  async function chegar() {
    if (emCurso.current) return;
    emCurso.current = true;
    try { await registrarChegada(); } finally { emCurso.current = false; setChegando(false); }
  }
  async function registrarChegada() {
    if (!(await confirmarOutroDia("Registrar a chegada agora?"))) return;
    if (!(await liberar(c.atividadeId))) return;
    setChegando(true);
    // Longe do endereço da OS: avisa com a distância e pergunta (não bloqueia); confirmado, vai para o histórico da OS
    const longe = await chegadaLonge(c.rota);
    if (longe && !(await confirmar({ titulo: TITULO_LONGE, mensagem: textoLonge(longe.distanciaM), confirmarTexto: "Registrar chegada", cancelarTexto: "Voltar" }))) return;
    // Unidade sem posição no cadastro: a do aparelho vai junto (só no "Acompanhar no mapa", como antes da P-01)
    const posicaoLocal = await posicaoParaOLocal(modoNoAparelho(config) === "ACOMPANHAR", c.localSemPosicao);
    toqueLeve();
    // Entrar na OS é local: o toque fica no aparelho e a OS abre, com ou sem sinal
    if (await tocar("CHEGOU", longe, posicaoLocal)) irPara({ ver: "os", a: c.atividadeId, ...(depoisDeChegar?.e || depoisDeChegar?.inc ? depoisDeChegar : { primeiro: true }) });
  }
  async function aCaminho() {
    if (!(await confirmarOutroDia("Avisar o cliente agora?"))) return;
    if (!(await liberar(c.atividadeId))) return;
    toqueLeve();
    await tocar("A_CAMINHO");
  }
  // Só OS › Visualizar: sem "Cheguei" nem "A caminho" (a fila não conseguiria enviar; varredura do app, 22/12)
  const bloqueado = inicioBloqueado(usuario.assinaturaPendente, comecou);
  return { chegar, aCaminho, tocando: tocando ?? (chegando ? "CHEGOU" as const : null), futuro, podeRegistrar: usuario.podeGravar && !bloqueado, inicioBloqueado: bloqueado };
}

/** O nome do botão "Cheguei", ou "Registrando..." do toque até a OS abrir */
export function RotuloCheguei({ registrando }: { registrando: boolean }) {
  if (!registrando) return <>Cheguei</>;
  return <span role="status" className="inline-flex items-center justify-center gap-2" data-registrando><Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" aria-hidden /> Registrando...</span>;
}

/*
 * App de campo, item 2 (Edione, 19/12): o toque manual "Avisar pelo WhatsApp" saiu — o link levava o número do
 * cliente. "A caminho" e "Cheguei" continuam, e o aviso sai pelo Frivo (o servidor manda o e-mail). No futuro volta
 * pelo chat do Frivo integrado ao WhatsApp da empresa.
 */

/** O registro de um toque já feito: o evento e "avisado às 14:02" (ou o horário e por que não avisou). Só leitura. */
export function RegistroAviso({ evento, aviso, agora, className, linha }: {
  evento: EventoAviso; aviso: AvisoTela; agora: number; className?: string;
  /** Na linha da OS do Meu dia: texto simples, sem caixa nem ícone (o padrão de lista) */ linha?: boolean;
}) {
  const { config } = useTecnico();
  const rotulo = rotuloAviso(evento, aviso, agora, config.avisarCliente);
  if (linha) {
    return (
      <p role="status" aria-label={rotulo.texto} data-aviso={evento} data-aviso-feito={aviso.status ?? "no-aparelho"} className={cn("min-w-0 text-xs leading-snug text-ink-muted", className)}>
        <span><span className="font-semibold text-ink">{rotulo.titulo}</span> <span>{rotulo.detalhe}</span></span>
      </p>
    );
  }
  return (
    <p role="status" aria-label={rotulo.texto} data-aviso={evento} data-aviso-feito={aviso.status ?? "no-aparelho"}
      className={cn("rounded-card border px-3 py-2 inline-flex items-center gap-2 min-w-0", TOM[rotulo.tom], className)}>
      {rotulo.tom === "ok" ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <Clock className="w-5 h-5 shrink-0" />}
      <span className="min-w-0">
        <span className="block text-sm font-semibold leading-tight">{rotulo.titulo}</span>
        <span className="block text-xs leading-tight">{rotulo.detalhe}</span>
      </span>
    </p>
  );
}

/**
 * Dentro da OS o técnico JÁ CHEGOU (é o "Cheguei" do card que abre a porta): aqui não há botão, só o
 * registro de hoje — "A caminho" (se tocou) e "Cheguei", com o horário e o que aconteceu com o aviso.
 * OS que continua de outro dia, sem toque hoje: nada aparece.
 */
export function ChegadaNaOs({ r, x }: { r: RetratoAtividade; x: ExecucaoTela }) {
  const agora = useAgora();
  const feitos = EVENTOS_AVISO.flatMap((evento) => { const a = avisoDoDia(x.avisos, evento, agora); return a ? [{ evento, a }] : []; });
  // Atividade encerrada (só leitura): o registro fica no histórico da OS, não aqui
  if (x.bloqueada || !feitos.length) return null;
  return (
    <section className="space-y-2" aria-label="Chegada" data-aviso-cliente>
      <div className={cn("grid gap-2", feitos.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
        {feitos.map(({ evento, a }) => <RegistroAviso key={evento} evento={evento} aviso={a} agora={agora} />)}
      </div>
    </section>
  );
}
