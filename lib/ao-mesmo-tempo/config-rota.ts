/** A conferência de lib/ao-mesmo-tempo/config dentro da rota: a recusa já vem pronta (409) */
import { NextResponse } from "next/server";
import { juntarConfig, lerEnvio, type EnvioDaConfig } from "@/lib/ao-mesmo-tempo/config";

export async function lerEnvioDaRota(req: Request): Promise<EnvioDaConfig> {
  return lerEnvio(await req.json().catch(() => null));
}

/** `ler`: o mesmo schema do que a tela grava, para o que ela abriu entrar no mesmo formato ("10" vira 10, vazio vira nulo) */
export function conferirConfig<T extends object>(envio: EnvioDaConfig, lido: T, gravado: object, rotulos: Record<string, string> = {}, ler?: (v: unknown) => T | null | undefined) {
  const { dados, mudou } = juntarConfig({ envio, lido, antesLido: envio.antes && ler?.(envio.antes), gravado, rotulos });
  return { dados, recusa: mudou ? NextResponse.json(mudou, { status: 409 }) : null };
}
