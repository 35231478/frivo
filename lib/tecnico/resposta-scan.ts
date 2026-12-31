import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

/**
 * A21 (auditoria 05/12): o QR lido na OS que o aparelho não reconhece (equipamento de outra unidade, cadastro novo) é
 * conferido pelo servidor. COM sinal, o app espera a resposta antes de dizer o que aconteceu — antes, "QR enviado: o
 * escritório confere ao sincronizar" aparecia mesmo quando o servidor recusava (etiqueta desconhecida, outro cliente),
 * e o técnico só descobria no Perfil.
 */
export type RespostaScan = { estado: "ok" } | { estado: "recusado"; motivo: string; /** Na fila, para descartar */ seq?: number } | { estado: "aEnviar" };

interface MotorDoScan {
  sincronizar(forcar?: boolean): Promise<void>;
  banco: { fila(): Promise<OperacaoFila[]> };
}

/** Sobe a fila agora (foi um toque do técnico) e diz o que o servidor respondeu à gravação mais nova que `ehEla` acha */
export async function respostaDaFila(motor: MotorDoScan, ehEla: (o: OperacaoFila) => boolean): Promise<RespostaScan> {
  await motor.sincronizar(true).catch(() => {});
  const fila = await motor.banco.fila().catch(() => [] as OperacaoFila[]);
  const op = fila.filter(ehEla).sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0))[0];
  // Saiu da fila (o retrato novo já chegou) ou foi confirmada: gravado
  if (!op || op.estado === "enviada") return { estado: "ok" };
  if (op.estado === "erro") return { estado: "recusado", motivo: op.erro?.trim() || "O escritório não recebeu o QR code. Leia de novo.", seq: op.seq };
  return { estado: "aEnviar" }; // a rede falhou no meio (ou a atividade espera outra gravação): sobe depois
}

/** O que o servidor respondeu à leitura mais nova deste QR na atividade */
export const respostaDoScan = (motor: MotorDoScan, atividadeId: string, valor: string) =>
  respostaDaFila(motor, (o) => o.tipo === "scan" && o.atividadeId === atividadeId && o.valor === valor);

export const MSG_SCAN_ENVIAR = "QR guardado no celular: o escritório confere o equipamento ao sincronizar.";

/** O aviso para o técnico: [texto, tipo do toast] */
export function textoDoScan(r: RespostaScan | null): [string, "sucesso" | "erro" | "info"] {
  if (!r || r.estado === "aEnviar") return [MSG_SCAN_ENVIAR, "info"];
  if (r.estado === "ok") return ["QR conferido: equipamento vinculado a esta OS.", "sucesso"];
  return [`QR não vinculado: ${r.motivo.replace(/\.$/, "")}. Para tirar o aviso, descarte em Perfil › Sincronização.`, "erro"];
}
