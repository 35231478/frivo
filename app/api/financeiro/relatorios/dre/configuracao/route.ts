import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { schemaConfigDre } from "@/lib/financeiro/dre-config";
import { configDreDaEmpresa, salvarConfigDre } from "@/lib/financeiro/dre-config-server";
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
    const envio = await lerEnvioDaRota(req);
    const d = corpo.parse(envio.corpo);
    // A estrutura vale inteira: a linha de uma pessoa com o lugar das categorias da outra não é a DRE de ninguém
    const plano = await prisma.categoriaFinanceira.findMany({ where: { empresaId: s.empresaId } });
    const { recusa } = conferirConfig(envio, d, { config: await configDreDaEmpresa(s.empresaId, d.base, plano) }, { config: "Estrutura" }, (v) => corpo.safeParse(v).data);
    if (recusa) return recusa;
    await salvarConfigDre(s.empresaId, d.base, d.config, s.usuarioId);
    return json({ ok: true });
  } catch (e) { return respostaErro(e); }
}
