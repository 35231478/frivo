/**
 * OS DO QUE JÁ FOI FEITO: o registro que vai junto da abertura da OS. A OS nasce pelas portas de sempre (a Nova OS do
 * escritório e a do app); o registro só diz que o serviço já tinha sido feito, quem registrou e quando.
 *
 * `chave` nasce no aparelho, uma por serviço: o mesmo registro enviado de novo devolve a mesma OS. Dois serviços iguais
 * têm chaves diferentes e viram duas OS.
 */
import { z } from "zod";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";

export const registroDepoisSchema = z.object({
  chave: z.string().uuid("Registro inválido. Atualize a tela."),
  /** Quando a pessoa confirmou, no relógio do aparelho (sem internet, o envio chega depois) */
  em: z.string().datetime({ offset: true }).optional(),
  /** O relógio do aparelho no envio: acerta o `em` de quem está com a hora errada */
  agora: z.string().datetime({ offset: true }).optional(),
}).strict();
export type RegistroDepois = z.infer<typeof registroDepoisSchema>;

export const MSG_SEM_QUANDO = "Informe a data e a hora do serviço.";
export const MSG_QUANDO_FUTURO = "O serviço já foi feito: a data e a hora não podem ser futuras.";
export const MSG_DE_OUTRA_PESSOA = "Este registro já foi enviado por outra pessoa. Consulte a lista de OS.";
export const ACAO_REGISTRADA_DEPOIS = "Registrada depois do serviço";
/** A folga do relógio do aparelho */
const FOLGA_MS = 5 * 60_000;

/** O dia e a hora do serviço: obrigatórios e nunca no futuro. null = pode gravar */
export function erroDoQuando(quando: Date | string | null | undefined, agora = new Date()): string | null {
  const t = quando ? new Date(quando).getTime() : Number.NaN;
  if (Number.isNaN(t)) return MSG_SEM_QUANDO;
  return t > agora.getTime() + FOLGA_MS ? MSG_QUANDO_FUTURO : null;
}

/** A hora em que a pessoa registrou, acertada pelo relógio do servidor */
export const momentoDoRegistro = (r: RegistroDepois, agora = new Date()) => horarioDoToque(r.em, agora.getTime(), r.agora).registradoEm;
