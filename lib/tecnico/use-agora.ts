"use client";

import { useAgora as useAgoraDoAparelho } from "@/lib/ui/use-agora";
import { acertarMs } from "@/lib/tecnico/relogio";

/**
 * O relógio das telas do app do colaborador: o do aparelho acertado pela hora do servidor. Com o celular um dia atrasado,
 * a OS de hoje parecia de amanhã e o "Cheguei" não aparecia.
 */
export const useAgora = (): number => acertarMs(useAgoraDoAparelho());
