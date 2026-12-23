import { NextRequest } from "next/server";
import { z } from "zod";
import { schemaConfigDre } from "@/lib/financeiro/dre-config";
import { salvarConfigDre } from "@/lib/financeiro/dre-config-server";
import { json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

const corpo = z.object({ base: z.enum(["competencia", "caixa"]), config: schemaConfigDre }).strict();

/**
 * Configurar DRE e Configurar Visão de caixa: grava a estrutura e o lugar das categorias. A permissão é a de editar o
 * plano de categorias; só a empresa de quem chama.
 * PUT { base: "competencia" | "caixa", config } → { ok: true }
 */
export async function PUT(req: NextRequest) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    const d = corpo.parse(await req.json().catch(() => null));
    await salvarConfigDre(s.empresaId, d.base, d.config, s.usuarioId);
    return json({ ok: true });
  } catch (e) { return respostaErro(e); }
}
