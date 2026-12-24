"use client";

import { useEffect, useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { Eraser, Loader2, PenLine } from "lucide-react";
import { CARTAO, LEGENDA } from "@/components/tecnico/grade";
import { useTecnicoOpcional } from "@/components/tecnico/contexto";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { toast } from "@/components/ui/avisos";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { exportarAssinatura, useAssinaturaPreservada } from "@/lib/assinatura-quadro";
import { MSG_ASSINATURA_TECNICO as MSG_MINHA_ASSINATURA } from "@/lib/colaborador/assinatura";
import { SEM_OS } from "@/lib/tecnico/despesas";
import type { MotorSync } from "@/lib/tecnico/offline/motor";
import {
  MSG_GUARDADA, MSG_NAO_GUARDADA, MSG_SALVA, ROTULO_NAO_ENVIADA, TIPO_OP_ASSINATURA, assinaturaNaFila, assinaturaNaTela, gravadaAoSumir,
  type AssinaturaNaFila,
} from "@/lib/tecnico/minha-assinatura-fila";
import { neutro } from "@/lib/ui/tokens";
import { cn } from "@/lib/utils";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const URL_ASSINATURA = "/api/tecnico/assinatura";
/** P-25: a última assinatura que o servidor mostrou, guardada no aparelho (a tela abre sem sinal com ela) */
export const CHAVE_ASSINATURA_GRAVADA = "minhaAssinatura:gravada";
const LEGENDA_ASSINATURA = "Vai no relatório, em “Executado por”.";
/** g4-35: sem a fila do aparelho (fora do app), o salvar é só com sinal; o desenho fica no quadro para tentar de novo */
export const MSG_SEM_SINAL_ASSINATURA = "Sem sinal. Tente de novo quando o sinal voltar.";
/** g4-36: o mesmo "Sem sinal" do resto do app */
export const MSG_SEM_SINAL_VER_ASSINATURA = "Sem sinal.";
const semSinal = () => typeof navigator !== "undefined" && navigator.onLine === false;

/**
 * g4-35: o desenho ainda não salvo (o técnico saiu da tela antes de salvar) fica na memória do app e volta ao quadro
 * quando a tela abre de novo. Salvou: some. Recarregar o app limpa.
 */
let rascunhoAssinatura: unknown[] | null = null;
/** Os testes limpam o rascunho entre um caso e outro */
export function esquecerRascunhoAssinatura() { rascunhoAssinatura = null; }

/**
 * A op de assinatura mais nova da fila do aparelho, relida a cada mudança da fila (undefined = ainda não lida; sem a
 * fila: null). Quando a que esperava some da fila (o servidor confirmou), `aoSubir` recebe o desenho: é a gravada.
 */
function useAssinaturaNaFila(motor: MotorSync | null, versao: number, aoSubir: (assinatura: string) => void) {
  const [op, setOp] = useState<AssinaturaNaFila | null | undefined>(motor ? undefined : null);
  const antes = useRef<AssinaturaNaFila | null>(null);
  const subiu = useRef(aoSubir);
  subiu.current = aoSubir;
  // Cada leitura da fila tem o seu número: a que começou antes de a tela pôr a assinatura na fila não vale para ela
  const leituras = useRef(0);
  const lembradaNa = useRef(0);
  const [reler, setReler] = useState(0);
  useEffect(() => {
    if (!motor) { setOp(null); return; }
    let vivo = true;
    const n = ++leituras.current;
    motor.banco.fila()
      .then((fila) => {
        if (!vivo || n <= lembradaNa.current) return;
        const agora = assinaturaNaFila(fila);
        const gravada = gravadaAoSumir(antes.current, agora);
        if (gravada) subiu.current(gravada);
        antes.current = agora;
        setOp(agora);
      })
      .catch(() => { if (vivo) setOp(null); });
    return () => { vivo = false; };
  }, [motor, versao, reler]);
  /** A que a tela acabou de pôr na fila: aparece já, e se sumir (com sinal, sobe antes da próxima leitura) é a gravada */
  const lembrar = (nova: AssinaturaNaFila) => {
    antes.current = nova; lembradaNa.current = leituras.current; setOp(nova); setReler((r) => r + 1);
  };
  return [op, lembrar] as const;
}

/**
 * T2 (22) — Perfil › "Minha assinatura": o colaborador desenha a assinatura UMA vez (e refaz quando quiser). É a mesma
 * da ficha do escritório e do "Executado por" (R1): cada gravação vira uma linha nova do histórico. A conclusão da OS
 * não pede a assinatura dele; o aceite do cliente continua como é.
 * P-25 (g4-35): no app, salvar põe a assinatura na fila do aparelho (com ou sem sinal), como as outras gravações: ela
 * aparece na hora com "No aparelho", sobe sozinha e, recusada pelo servidor, mostra "Não enviada" e o motivo.
 */
export function MinhaAssinatura({ onSalva }: {
  /** A13: o primeiro acesso guiado acompanha (a assinatura salva marca o passo como feito) */
  onSalva?: () => void;
} = {}) {
  const ctx = useTecnicoOpcional();
  const motor = ctx?.motor ?? null;
  const [estado, setEstado] = useState<{ carregando: boolean; erro: boolean; atual: string | null }>({ carregando: true, erro: false, atual: null });
  const [tentativa, setTentativa] = useState(0);
  const [refazendo, setRefazendo] = useState(false);
  const [naFila, lembrarNaFila] = useAssinaturaNaFila(motor, ctx?.estado.versao ?? 0, (assinatura) => {
    setEstado({ carregando: false, erro: false, atual: assinatura });
    void motor?.banco.gravar(CHAVE_ASSINATURA_GRAVADA, { assinatura }).catch(() => undefined);
  });
  useEffect(() => {
    let vivo = true;
    setEstado({ carregando: true, erro: false, atual: null });
    buscarComPrazo(URL_ASSINATURA, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { assinatura: string | null }) => {
        if (!vivo) return;
        setEstado({ carregando: false, erro: false, atual: d.assinatura });
        // P-25: a última lida fica no aparelho (sem sinal, a tela mostra a que já conhecia)
        void motor?.banco.gravar(CHAVE_ASSINATURA_GRAVADA, { assinatura: d.assinatura }).catch(() => undefined);
      })
      .catch(async () => {
        const guardada = motor ? await motor.banco.ler<{ assinatura: string | null }>(CHAVE_ASSINATURA_GRAVADA).catch(() => null) : null;
        if (!vivo) return;
        setEstado(guardada ? { carregando: false, erro: false, atual: guardada.assinatura } : { carregando: false, erro: true, atual: null });
      });
    return () => { vivo = false; };
  }, [tentativa, motor]);

  // Pela fila, a tela segue a fila (a op nova aparece com "No aparelho"); sem ela, a gravada é a que voltou do PUT
  const salvaNaTela = (assinatura: string, seqNaFila: number | null) => {
    if (seqNaFila === null) setEstado({ carregando: false, erro: false, atual: assinatura });
    else lembrarNaFila({ seq: seqNaFila, estado: "pendente", assinatura, erro: null });
    setRefazendo(false); onSalva?.();
  };

  // A da fila é mais nova que a do servidor: aparece mesmo sem sinal para ler a do servidor
  if (naFila === undefined || (estado.carregando && !naFila)) return <section className={cn(CARTAO, "p-4")}><Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" /></section>;
  if (estado.erro && !naFila) {
    const semSinalVer = (
      <section className={CARTAO}><ErroAoCarregar compacto onde="app" oque="a assinatura" motivo={MSG_SEM_SINAL_VER_ASSINATURA} onTentar={() => setTentativa((n) => n + 1)} data-minha-assinatura-erro /></section>
    );
    if (!motor) return semSinalVer;
    // P-25: no app, dá para assinar mesmo sem ver a atual (vai para a fila e sobe sozinha, como o Refazer)
    return (
      <div className="space-y-3">
        {semSinalVer}
        <QuadroMinhaAssinatura motor={motor} recusada={null} onSalva={salvaNaTela} noGuia={!!onSalva} />
      </div>
    );
  }
  const tela = assinaturaNaTela(estado.atual, naFila);
  if (tela.assinatura && !refazendo) {
    return (
      <section className={cn(CARTAO, "p-4 space-y-3")} data-minha-assinatura data-assinatura-estado={naFila?.estado ?? "gravada"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={tela.assinatura} alt="Minha assinatura" className="max-h-32 max-w-full mx-auto" data-assinatura-atual />
        {tela.rotulo && (
          <div className="space-y-1">
            <p className="text-sm"><PontoEstado tom={tela.rotulo === ROTULO_NAO_ENVIADA ? "atrasada" : "neutra"} rotulo={tela.rotulo} data-assinatura-situacao={tela.rotulo} /></p>
            {tela.motivo && <p role="alert" className="text-sm text-atrasado-texto" data-assinatura-motivo>{tela.motivo}</p>}
          </div>
        )}
        <p className={LEGENDA}>{LEGENDA_ASSINATURA}</p>
        <button type="button" onClick={() => setRefazendo(true)} data-refazer-assinatura
          className="w-full rounded-card border border-surface-border bg-white text-ink min-h-[48px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 touch-target">
          <PenLine className="w-5 h-5" aria-hidden /> Refazer
        </button>
      </section>
    );
  }
  return (
    <QuadroMinhaAssinatura motor={motor} recusada={naFila?.estado === "erro" ? naFila.seq : null} onCancelar={tela.assinatura ? () => setRefazendo(false) : undefined}
      onSalva={salvaNaTela} noGuia={!!onSalva} />
  );
}

function QuadroMinhaAssinatura({ motor, recusada, onSalva, onCancelar, noGuia }: {
  motor: MotorSync | null;
  /** A recusada que esta assinatura substitui (sai da fila ao salvar a nova) */
  recusada: number | null;
  /** `seqNaFila`: a op que ficou na fila do aparelho (null = gravada pelo PUT, fora do app) */
  onSalva: (assinatura: string, seqNaFila: number | null) => void; onCancelar?: () => void;
  /** No primeiro acesso, a tela seguinte já responde: "Assinatura salva." cobria o título dela */
  noGuia: boolean;
}) {
  const quadro = useRef<SignatureCanvas | null>(null);
  useAssinaturaPreservada(quadro);
  const [vazio, setVazio] = useState(rascunhoAssinatura === null);
  // g4-35: volta o desenho não salvo; ao sair da tela, guarda o que estiver no quadro (salvo: nada a guardar)
  const salvou = useRef(false);
  useEffect(() => {
    const q = quadro.current;
    if (q && rascunhoAssinatura?.length) {
      try { q.fromData(rascunhoAssinatura as ReturnType<SignatureCanvas["toData"]>); } catch { rascunhoAssinatura = null; setVazio(true); }
    }
    return () => {
      try { if (q) rascunhoAssinatura = salvou.current || q.isEmpty() ? null : q.toData(); } catch { /* quadro já desmontado */ }
    };
  }, []);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  function salva(assinatura: string, seqNaFila: number | null, aviso: string) {
    salvou.current = true;
    rascunhoAssinatura = null;
    if (!noGuia || aviso !== MSG_SALVA) toast(aviso);
    onSalva(assinatura, seqNaFila);
  }
  async function salvar() {
    const q = quadro.current;
    if (!q || q.isEmpty()) { setErro(MSG_MINHA_ASSINATURA); return; }
    setGravando(true); setErro(null);
    const assinatura = exportarAssinatura(q);
    // P-25: no app, a fila do aparelho (sobe sozinha, com ou sem sinal), como as outras gravações
    if (motor) {
      let seq: number;
      try {
        const [feita] = await motor.registrar([{ tipo: TIPO_OP_ASSINATURA, atividadeId: SEM_OS, dados: { assinatura } }]);
        seq = feita?.seq ?? 0;
      } catch { setErro(MSG_NAO_GUARDADA); setGravando(false); return; }
      // A recusada que esta substitui não fica esperando na Sincronização
      if (recusada !== null) await motor.descartar(recusada).catch(() => false);
      setGravando(false);
      salva(assinatura, seq, semSinal() ? MSG_GUARDADA : MSG_SALVA);
      return;
    }
    try {
      const r = await fetch(URL_ASSINATURA, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assinatura }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? MSG_MINHA_ASSINATURA); return; }
      salva(assinatura, null, MSG_SALVA);
    } catch {
      setErro(MSG_SEM_SINAL_ASSINATURA);
    } finally { setGravando(false); }
  }
  return (
    <section className={cn(CARTAO, "p-4 space-y-3")} data-quadro-minha-assinatura>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-ink">Assine com o dedo</span>
        <button type="button" onClick={() => { quadro.current?.clear(); setVazio(true); }} className="text-sm text-ink-muted inline-flex items-center gap-1 min-h-[44px]" data-limpar-minha-assinatura>
          <Eraser className="w-4 h-4" aria-hidden /> Limpar
        </button>
      </div>
      <div className="rounded-lg border border-surface-border overflow-hidden touch-none">
        <SignatureCanvas ref={quadro} clearOnResize={false} penColor={neutro.texto} onEnd={() => { setVazio(false); setErro(null); }}
          canvasProps={{ className: "w-full h-44 bg-white", "aria-label": "Quadro da minha assinatura" } as React.CanvasHTMLAttributes<HTMLCanvasElement>} />
      </div>
      <p className={LEGENDA}>{LEGENDA_ASSINATURA}</p>
      {erro && <p role="alert" className="text-sm text-atrasado" data-erro-minha-assinatura>{erro}</p>}
      <div className={cn("grid gap-2", onCancelar ? "grid-cols-2" : "grid-cols-1")}>
        {onCancelar && (
          <button type="button" onClick={() => { quadro.current?.clear(); onCancelar(); }} disabled={gravando} className="rounded-card border border-surface-border bg-white text-ink min-h-[48px] py-3 text-base font-semibold touch-target">Cancelar</button>
        )}
        <button type="button" onClick={salvar} disabled={gravando || vazio} data-salvar-minha-assinatura
          className="rounded-card bg-primary-600 text-white min-h-[48px] py-3 text-base font-bold disabled:opacity-40 touch-target">Salvar assinatura</button>
      </div>
    </section>
  );
}
