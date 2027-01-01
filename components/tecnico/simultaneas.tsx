"use client";

/**
 * OS SIMULTÂNEAS no app (leva campo 05/12, item 18). Antes de "A caminho", "Cheguei" e "Retomar" numa OS, o app confere
 * a regra da empresa (Equipes › App do colaborador) com o que o APARELHO sabe — sem sinal também:
 *   "A OS-0000 está em andamento em [local]. Pausar e iniciar esta?"  [Pausar e iniciar] [Voltar]
 * "Pausar e iniciar" abre a pausa de sempre (pede o motivo) para a OUTRA OS; pausada, o toque segue. O servidor confere
 * de novo ao sincronizar (lib/execucao/simultaneas-server).
 */
import { rotuloDaOs } from "@/lib/os/rotulo";
import { useCallback, useEffect, useRef, useState } from "react";
import { confirmar, toast } from "@/components/ui/avisos";
import { useTecnico } from "@/components/tecnico/contexto";
import { ModalPausar } from "@/components/tecnico/pausa";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";
import { conflitoSimultanea, textoConflito, type ModoSimultaneas } from "@/lib/tecnico/simultaneas";
import { localNoAparelho, ocupadasNoAparelho, type RetratoGuardado } from "@/lib/tecnico/simultaneas-aparelho";
import type { MotorSync } from "@/lib/tecnico/offline/motor";
import type { CartaoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

interface PedidoPausa { atividadeId: string; /** O número da OS que vai começar */ para?: string | null; /** A OS que para */ os: string; motivos: Pick<RetratoAtividade, "motivosPausa" | "presentes">; resolver: (pausou: boolean) => void }

/** O host da pausa (um só, ao lado dos avisos do app): quem pede espera a resposta */
let pedirPausa: ((p: Omit<PedidoPausa, "resolver">) => Promise<boolean>) | null = null;

interface ListaGuardada { dados: { atividades?: CartaoTela[]; anteriores?: CartaoTela[] } | null; baixadoEm: number | null }

/**
 * Libera (true) ou não (false) começar a atividade agora. Em conflito pergunta; "Pausar e iniciar" pausa a outra OS
 * (com o motivo) e libera. Sem a lista do dia no aparelho, não decide: libera (o servidor confere).
 */
/**
 * O que o aparelho sabe agora (sem sinal também): os cartões (o Meu dia guardado e as OS abertas pela Agenda), os
 * retratos guardados e as OS em andamento SEM pausa. A13: o primeiro acesso guiado usa a mesma leitura para não abrir
 * por cima de atividade em andamento (um jeito só).
 */
export async function leituraDoAparelho(motor: MotorSync) {
  const [lista, retratos, fila] = await Promise.all([
    motor.banco.ler<ListaGuardada>("meuDia").catch(() => null),
    motor.banco.retratos().catch(() => [] as RetratoGuardado[]),
    motor.banco.fila().catch(() => []),
  ]);
  const guardados = new Map<string, RetratoGuardado>(retratos.map((g) => [g.retrato.cartao.atividadeId, g]));
  const daLista = [...(lista?.dados?.anteriores ?? []), ...(lista?.dados?.atividades ?? [])];
  const naLista = new Set(daLista.map((c) => c.atividadeId));
  // A OS aberta pela Agenda (fora do Meu dia) também conta: o cartão vem do retrato guardado
  const cartoes = [...daLista, ...retratos.filter((g) => !naLista.has(g.retrato.cartao.atividadeId)).map((g) => g.retrato.cartao)];
  const ocupadas = ocupadasNoAparelho(cartoes, fila, guardados, lista?.baixadoEm ?? null);
  return { cartoes, guardados, ocupadas };
}

export async function liberarParaIniciar(motor: MotorSync, modo: ModoSimultaneas, atividadeId: string): Promise<boolean> {
  if (modo === "LIVRE") return true;
  const { cartoes, guardados, ocupadas } = await leituraDoAparelho(motor);
  if (ocupadas.some((o) => o.atividadeId === atividadeId)) return true;
  const alvo = cartoes.find((c) => c.atividadeId === atividadeId) ?? null;
  // Registrada depois de feita: completar os dados não ocupa o técnico (o servidor segue a mesma regra)
  if (alvo?.faltaCompletar) return true;
  const conflito = conflitoSimultanea(modo, { atividadeId, local: localNoAparelho(alvo, guardados.get(atividadeId)) }, ocupadas);
  if (!conflito) return true;
  const ok = await confirmar({ titulo: "Outra OS em andamento", mensagem: textoConflito(conflito), confirmarTexto: "Pausar e iniciar", cancelarTexto: "Voltar" });
  if (!ok || !pedirPausa) return false;
  const motivos = guardados.get(conflito.atividadeId)?.retrato ?? guardados.get(atividadeId)?.retrato ?? {};
  return pedirPausa({ atividadeId: conflito.atividadeId, os: conflito.osNumero, motivos, para: alvo?.osNumero ?? null });
}

/**
 * O contexto do app, ou null fora do ProvedorTecnico (peças soltas, como a faixa da pausa). Usa só o `useTecnico` de
 * sempre (a mesma chamada de hook, sempre): os testes que trocam o contexto por um falso continuam valendo.
 */
function useTecnicoSeHouver(): Partial<ReturnType<typeof useTecnico>> | null {
  try { return useTecnico(); } catch { return null; }
}

/** O conferidor das telas: fora do app (peças soltas nos testes) ou sem o aparelho pronto, libera */
export function useLiberarParaIniciar() {
  const t = useTecnicoSeHouver();
  const motor = t?.motor ?? null;
  const modo = t?.config?.osSimultaneas ?? "LIVRE";
  return useCallback(async (atividadeId: string) => (motor ? liberarParaIniciar(motor, modo, atividadeId) : true), [motor, modo]);
}

/** O modal da pausa da OUTRA OS (montado uma vez no app, ao lado dos avisos) */
export function HostSimultaneas() {
  const t = useTecnicoSeHouver();
  const motor = t?.motor ?? null;
  const [pedido, setPedido] = useState<PedidoPausa | null>(null);
  const pausou = useRef(false);
  useEffect(() => {
    pedirPausa = (p) => new Promise<boolean>((resolver) => setPedido({ ...p, resolver }));
    return () => { pedirPausa = null; };
  }, []);
  if (!pedido || !motor) return null;
  const registrar = async (ops: Parameters<MotorSync["registrar"]>[0]) => {
    try { await motor.registrar(ops); } catch (e) { toast(MSG_SEM_ESPACO, "erro"); throw e; }
  };
  return (
    <ModalPausar os={pedido.os} r={pedido.motivos} x={{ atividade: { id: pedido.atividadeId } }} registrar={registrar}
      textoSugerido={pedido.para ? `Atender a ${rotuloDaOs(pedido.para)}` : undefined}
      aoPausar={() => { pausou.current = true; }}
      onFechar={() => { pedido.resolver(pausou.current); pausou.current = false; setPedido(null); }} />
  );
}
