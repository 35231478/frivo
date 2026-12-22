import type { Pendencia } from "@/lib/nfse/nota";

/** Erro da NF-e de produto com o status HTTP da resposta e, quando cabe, o que falta corrigir (com atalho) */
export class ErroNfe extends Error {
  constructor(message: string, public status = 400, public pendencias: Pendencia[] = []) { super(message); }
}
