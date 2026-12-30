import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { competenciaValida } from "@/lib/folha/calculo";
import { MAX_ARQUIVOS_CONTRACHEQUES, MAX_BYTES_CONTRACHEQUES } from "@/lib/folha/contracheque/previa";
import { importarContracheques, previaContracheques } from "@/lib/folha/contracheques-server";

/**
 * Importar os contracheques do contador (PDF) na Folha do mês. Permissão: Financeiro › Custo de pessoal; a empresa é a da
 * sessão.
 *   etapa=previa: lê, confere o CNPJ e o mês e devolve o que vai mudar (nada é gravado);
 *   etapa=confirmar: lê de novo e grava, tudo ou nada; `total` é o que a pessoa conferiu.
 */
export const maxDuration = 60;

const pedido = z.object({
  competencia: z.string().refine(competenciaValida, "Competência inválida (use AAAA-MM)."),
  manterAnteriores: z.boolean().default(true),
  escolhas: z.record(z.string().regex(/^\d{1,2}:\d{1,3}$/), z.object({ colaboradorId: z.string().max(60).optional(), mesmoAssim: z.boolean().optional() }).strict()).default({}),
  total: z.number().optional(),
}).strict();

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user;
  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivo") ?? []).filter((a): a is File => a instanceof File);
  if (!form || !arquivos.length) return NextResponse.json({ erro: "Escolha o PDF dos contracheques." }, { status: 400 });
  if (arquivos.length > MAX_ARQUIVOS_CONTRACHEQUES) return NextResponse.json({ erro: `Envie até ${MAX_ARQUIVOS_CONTRACHEQUES} arquivos por vez.` }, { status: 400 });
  if (arquivos.reduce((s, a) => s + a.size, 0) > MAX_BYTES_CONTRACHEQUES) return NextResponse.json({ erro: "Os arquivos passam de 4 MB. Envie em partes." }, { status: 400 });
  let corpo: unknown;
  try { corpo = JSON.parse(String(form.get("pedido") ?? "")); } catch { corpo = null; }
  const lido = pedido.safeParse(corpo);
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { total, ...dados } = lido.data;
  return comRecusaDaConta(async () => {
    const p = { empresaId: user.empresaId, ...dados, arquivos: await Promise.all(arquivos.map(async (a) => new Uint8Array(await a.arrayBuffer()))) };
    if (form.get("etapa") !== "confirmar") return NextResponse.json({ previa: await previaContracheques(p) });
    if (total === undefined) return NextResponse.json({ erro: "Confira os contracheques antes de importar." }, { status: 400 });
    return NextResponse.json(await importarContracheques({ ...p, total, quem: { id: user.id!, nome: user.name || "Usuário" } }), { status: 201 });
  });
}
