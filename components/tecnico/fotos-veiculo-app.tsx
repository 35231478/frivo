"use client";

/**
 * FOTOS DO VEÍCULO PELO APP — o lado do app ("Pedir fotos ao responsável", tela do veículo no escritório).
 *
 * - Meu dia: uma faixa por pedido aberto, "Fotos do veículo <placa>" e "Fotografar" (a câmera com um passo por ângulo:
 *   Frente, Traseira, Lateral esquerda, Lateral direita). Não trava nada: o técnico faz quando puder.
 * - Checklist do veículo (o porteiro): quando o pedido é do veículo do checklist, o último passo "Fotos do veículo".
 * - As fotos vão pela fila do app (op `fotosVeiculo`, sem OS): sem sinal, sobem quando o sinal voltar. Recusadas
 *   (pedido cancelado, outro responsável), o motivo aparece na faixa e no Perfil, sem travar nada.
 */
import { useEffect, useRef, useState } from "react";
import { Camera, Check } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { useTecnico } from "@/components/tecnico/contexto";
import type { PassoFoto } from "@/components/tecnico/camera-sequencia";
import dynamic from "next/dynamic";
// Velocidade (g1-09): a câmera só carrega quando o técnico toca para fotografar o veículo
const CameraSequencia = dynamic(() => import("@/components/tecnico/camera-sequencia").then((m) => m.CameraSequencia), { ssr: false });
import { CARTAO, LEGENDA, TITULO_GRUPO } from "@/components/tecnico/grade";
import { cn } from "@/lib/utils";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { novoId, type MotorSync } from "@/lib/tecnico/offline/motor";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { ROTULOS_FOTO_VEICULO, type AnguloVeiculo } from "@/lib/veiculo-fotos";
import {
  CHAVE_ENVIADOS, ROTULO_FOTOS_VEICULO, angulosDoPedido, opDoPedido, passosDoPedido, situacaoDoCartao, textoAngulos,
  type FotosPedidasPorteiro, type PedidoFotosApp,
} from "@/lib/veiculos/pedido-fotos";

export type FotosPorAngulo = Partial<Record<AnguloVeiculo, string>>;

/** Guarda as fotos do pedido na fila do aparelho (sobem sozinhas). Sem foto: nada. */
export async function registrarFotosVeiculo(motor: MotorSync, pedidoId: string, fotos: FotosPorAngulo): Promise<boolean> {
  const lista = angulosDoPedido(Object.keys(fotos)).filter((a) => fotos[a]).map((a) => ({ angulo: a, dataUrl: fotos[a]! }));
  if (!lista.length) return false;
  await motor.registrar([{ tipo: "fotosVeiculo", atividadeId: SEM_OS, dados: { pedidoId, clientId: novoId(), fotos: lista } }]);
  return true;
}

/** A fila do aparelho e os pedidos cujas fotos já subiram (relidos a cada mudança da fila) */
function useFilaEEnviados() {
  const { motor, estado } = useTecnico();
  const [r, setR] = useState<{ fila: OperacaoFila[]; enviados: string[] }>({ fila: [], enviados: [] });
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void Promise.all([motor.banco.fila(), motor.banco.ler<string[]>(CHAVE_ENVIADOS)])
      .then(([fila, enviados]) => { if (vivo) setR({ fila, enviados: enviados ?? [] }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [motor, estado.versao]);
  return r;
}

/** A câmera do pedido: um passo por ângulo; ao fechar, devolve as fotos tiradas (pode ser nenhuma) */
function CameraDoPedido({ angulos, titulo, onFim }: { angulos: AnguloVeiculo[]; titulo: string; onFim: (fotos: FotosPorAngulo) => void }) {
  const fotos = useRef<FotosPorAngulo>({});
  const passos: PassoFoto[] = passosDoPedido(angulos).map((p) => ({ chave: p.chave, rotulo: p.rotulo, onFoto: (d) => { fotos.current[p.chave] = d; } }));
  return <CameraSequencia onde="veiculo" passos={passos} titulo={titulo} onFechar={() => onFim({ ...fotos.current })} />;
}

/** Meu dia: uma faixa por pedido aberto (o que já está na fila ou subiu não aparece) */
export function FotosVeiculoDoDia({ pedidos }: { pedidos: PedidoFotosApp[] | undefined }) {
  const { fila, enviados } = useFilaEEnviados();
  const visiveis = (pedidos ?? []).map((p) => ({ p, s: situacaoDoCartao(fila, p.id, enviados) })).filter((x) => x.s !== "some");
  if (!visiveis.length) return null;
  return (
    <div className="space-y-2" data-fotos-veiculo-dia>
      {visiveis.map(({ p, s }) => (
        <FaixaPedido key={p.id} pedido={p} erro={s === "recusado" ? (opDoPedido(fila, p.id)?.erro ?? "O escritório não recebeu. Tente de novo.") : null} />
      ))}
    </div>
  );
}

function FaixaPedido({ pedido, erro }: { pedido: PedidoFotosApp; erro: string | null }) {
  const { motor } = useTecnico();
  const [aberta, setAberta] = useState(false);
  async function fim(fotos: FotosPorAngulo) {
    setAberta(false);
    if (!motor) return;
    try {
      if (await registrarFotosVeiculo(motor, pedido.id, fotos)) toast("Fotos do veículo guardadas. Sobem sozinhas.");
    } catch { toast("As fotos não puderam ser guardadas. Tire de novo.", "erro"); }
  }
  return (
    <div className={cn(CARTAO, "pl-4 pr-1 py-1")} data-fotos-veiculo={pedido.id}>
      <div className="flex items-center gap-2 min-h-[48px]">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink truncate" data-fotos-veiculo-titulo>{ROTULO_FOTOS_VEICULO} <span className="font-mono">{pedido.placa}</span></p>
          <p className={cn(LEGENDA, "truncate")} data-fotos-veiculo-angulos>{textoAngulos(pedido.angulos)}</p>
        </div>
        <button type="button" onClick={() => setAberta(true)} disabled={!motor} className="shrink-0 inline-flex items-center gap-1.5 px-3 text-sm font-semibold text-primary-700 touch-target disabled:opacity-50" data-fotografar-veiculo>
          <Camera className="w-4 h-4" aria-hidden /> Fotografar
        </button>
      </div>
      {erro && <p role="status" className="pb-2 pr-3 text-xs text-atrasado-texto" data-fotos-veiculo-erro>{erro}</p>}
      {aberta && <CameraDoPedido angulos={pedido.angulos} titulo={`${ROTULO_FOTOS_VEICULO} ${pedido.placa}`} onFim={fim} />}
    </div>
  );
}

/**
 * Checklist do veículo: o último passo "Fotos do veículo" (só quando o escritório pediu fotos DESTE veículo e nada do
 * pedido está na fila ainda). As fotos ficam aqui até o "Enviar checklist" (o porteiro as põe na fila); pular não trava.
 */
export function PassoFotosVeiculo({ pedido, placa, fotos, onFotos }: {
  pedido: FotosPedidasPorteiro; placa: string; fotos: FotosPorAngulo; onFotos: (f: FotosPorAngulo) => void;
}) {
  const { fila, enviados } = useFilaEEnviados();
  const [camera, setCamera] = useState<AnguloVeiculo[] | null>(null);
  const angulos = angulosDoPedido(pedido.angulos);
  if (situacaoDoCartao(fila, pedido.pedidoId, enviados) === "some") return null;
  const faltam = angulos.filter((a) => !fotos[a]);
  return (
    <section className="space-y-1.5" aria-label={ROTULO_FOTOS_VEICULO} data-passo-fotos-veiculo>
      <h2 className={TITULO_GRUPO}>{ROTULO_FOTOS_VEICULO}</h2>
      <div className={cn(CARTAO, "p-3 space-y-3")}>
        <ul className="grid grid-cols-2 gap-2">
          {angulos.map((a) => (
            <li key={a}>
              <button type="button" onClick={() => setCamera([a])} aria-label={`${fotos[a] ? "Tirar de novo" : "Fotografar"}: ${ROTULOS_FOTO_VEICULO[a]}`}
                className="w-full rounded-lg border border-surface-border overflow-hidden text-left" data-angulo-veiculo={a} data-com-foto={fotos[a] ? "" : undefined}>
                <span className="block aspect-[4/3] bg-surface-alt">
                  {fotos[a]
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={fotos[a]} alt="" className="w-full h-full object-cover" />
                    : <span className="flex w-full h-full items-center justify-center text-ink-subtle"><Camera className="w-5 h-5" aria-hidden /></span>}
                </span>
                <span className="flex items-center gap-1 px-2 py-1.5 text-sm font-medium text-ink">
                  {fotos[a] && <Check className="w-4 h-4 text-success-600 shrink-0" aria-hidden />}{ROTULOS_FOTO_VEICULO[a]}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {faltam.length > 0 && (
          <button type="button" onClick={() => setCamera(faltam)} className="w-full inline-flex items-center justify-center gap-2 rounded-card border border-surface-border bg-white text-ink font-semibold touch-target px-3 py-2 text-sm" data-fotografar-veiculo>
            <Camera className="w-5 h-5" aria-hidden /> Fotografar
          </button>
        )}
      </div>
      {camera && <CameraDoPedido angulos={camera} titulo={`${ROTULO_FOTOS_VEICULO} ${placa}`} onFim={(f) => { setCamera(null); onFotos({ ...fotos, ...f }); }} />}
    </section>
  );
}
