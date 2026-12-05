/**
 * R1 "Executado por": a ASSINATURA DO COLABORADOR (regras puras: tela, servidor e testes).
 *
 * Desenhada uma vez: na ficha do colaborador, no escritório, ou no Perfil do app do técnico. Os dois gravam no MESMO
 * campo (`tecnicos.assinatura_url` / `assinatura_chave`) pela mesma função (lib/colaborador/assinatura-server). O
 * formato é o do aceite do cliente: PNG recortado (lib/assinatura-quadro › exportarAssinatura), em data URL, até
 * 300 KB. Não confundir com a assinatura do CLIENTE (aceite) nem com a do responsável técnico do PMOC/ART.
 */
import { z } from "zod";
import { ASSINATURA_MAX_BYTES, bytesDoDataUrl } from "@/lib/os/aceite";

/** O mesmo teto do aceite: o desenho recortado fica bem abaixo disso */
export const ASSINATURA_TECNICO_MAX_BYTES = ASSINATURA_MAX_BYTES;
export const MSG_ASSINATURA_TECNICO = "Assine dentro do quadro.";
export const MSG_ASSINATURA_GRANDE = "Assinatura grande demais. Limpe o quadro e assine de novo.";

/** PNG em data URL base64 (o que o quadro exporta) */
export const ehPngDataUrl = (v: string) => /^data:image\/png;base64,[A-Za-z0-9+/=]{100,}$/.test(v);

/** Corpo do PUT: { assinatura: "data:image/png;base64,..." } (nada além disso) */
export const assinaturaTecnicoSchema = z.object({
  assinatura: z.string({ required_error: MSG_ASSINATURA_TECNICO, invalid_type_error: MSG_ASSINATURA_TECNICO })
    .refine(ehPngDataUrl, MSG_ASSINATURA_TECNICO)
    .refine((v) => bytesDoDataUrl(v) <= ASSINATURA_TECNICO_MAX_BYTES, MSG_ASSINATURA_GRANDE),
}).strict();
