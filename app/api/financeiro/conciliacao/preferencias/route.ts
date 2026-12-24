import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { preferenciasDaEmpresa, salvarPreferencias } from "@/lib/financeiro/conciliacao-server";

const schema = z.object({ exata: z.boolean(), aproximada: z.boolean(), conciliarExata: z.boolean().optional(), conciliarAproximada: z.boolean().optional() });

/** GET e PUT — Configurar conciliação › Preferências da empresa (docs/fluxo-extrato/proposta.md, Parte 7) */
export async function GET() {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  return NextResponse.json(await preferenciasDaEmpresa(g.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const envio = await lerEnvioDaRota(req);
  const parsed = schema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { dados, recusa } = conferirConfig(envio, parsed.data, await preferenciasDaEmpresa(g.session.user!.empresaId),
    {}, (v) => schema.safeParse(v).data);
  if (recusa) return recusa;
  const u = g.session.user!;
  await salvarPreferencias(u.empresaId, u.id ?? null, dados);
  return NextResponse.json(dados);
}
