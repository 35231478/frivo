import type { NextRequest } from "next/server";
import { rotaLote } from "@/lib/financeiro/lote-rota";

export const maxDuration = 60;

/** Ações em lote em Contas a Pagar, as do Conta Azul (P7; lib/financeiro/lote-rota). Também o agendado da linha. */
export const POST = (req: NextRequest) => rotaLote(req, "pagar");
