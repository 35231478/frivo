/**
 * Leva de campo 05/12 (T2, item 22): a ASSINATURA DO COLABORADOR, desenhada uma vez no Perfil do app ("Minha
 * assinatura") e refeita quando ele quiser. Fica em `tecnicos.assinatura_url` (data URL PNG do traço, recortada como a
 * do aceite) e é a do bloco "Executado por" do relatório. A conclusão da OS não pede assinatura do técnico.
 */
import { z } from "zod";
import { ASSINATURA_MAX_BYTES, bytesDoDataUrl } from "@/lib/os/aceite";

export const MSG_MINHA_ASSINATURA = "Assine no quadro.";
export const MSG_ASSINATURA_GRANDE = "Assinatura grande demais: limpe o quadro e assine de novo.";
export const MSG_SEM_SINAL_ASSINATURA = "Sem sinal: a assinatura fica para quando o sinal voltar.";

export const assinaturaTecnicoSchema = z.object({
  assinatura: z.string({ required_error: MSG_MINHA_ASSINATURA, invalid_type_error: MSG_MINHA_ASSINATURA })
    .refine((v) => /^data:image\/png;base64,[A-Za-z0-9+/=]{100,}$/.test(v), MSG_MINHA_ASSINATURA)
    .refine((v) => bytesDoDataUrl(v) <= ASSINATURA_MAX_BYTES, MSG_ASSINATURA_GRANDE),
}).strict();
