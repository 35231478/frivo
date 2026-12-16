import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { retornosAConfirmar } from "@/lib/retornos/pendencia-server";

/** RETORNO PROGRAMADO: os retornos da pendência "Confirmar manutenção". Retorno › gerenciar (o módulo desligado barra). */
export async function GET() {
  const guard = await exigirPermissao("retornos", "gerenciar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ retornos: await retornosAConfirmar(guard.session.user!.empresaId) });
}
