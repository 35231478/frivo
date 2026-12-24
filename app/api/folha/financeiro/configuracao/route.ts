import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaRefEmpresa } from "@/lib/ref-empresa";
import { DESTINOS_ENCARGO, ITENS_FOLHA, type ConfigFolha, type ItemFolha } from "@/lib/folha/financeiro";
import { salvarConfigDaFolha } from "@/lib/folha/financeiro-server";

/** Folha no financeiro: o que vira conta, com categoria, centro, fornecedor e vencimento. Financeiro › Custo de pessoal */
const ID = z.string().trim().min(1).max(60).nullable();
const itemSchema = z.object({
  conta: z.boolean(), categoriaId: ID, centroCustoId: ID, fornecedorId: ID,
  vencimento: z.object({ mes: z.enum(["MESMO", "SEGUINTE"]), tipo: z.enum(["DIA", "UTIL"]), dia: z.number().int().min(1, "Escolha um dia de 1 a 31.").max(31, "Escolha um dia de 1 a 31.") })
    .refine((v) => v.tipo === "DIA" || v.dia <= 15, "Escolha até o 15º dia útil."),
}).strict();
const corpoSchema = z.object({
  itens: z.object(Object.fromEntries(ITENS_FOLHA.map((i) => [i, itemSchema])) as Record<ItemFolha, typeof itemSchema>).strict(),
  categoriaHoraExtraId: ID, categoriaBonusId: ID,
  encargos: z.record(z.string().max(120), z.enum(DESTINOS_ENCARGO)),
}).strict();

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    await salvarConfigDaFolha(guard.session.user.empresaId, parsed.data as ConfigFolha);
  } catch (e) {
    const r = respostaRefEmpresa(e); if (r) return r; throw e;
  }
  return NextResponse.json({ ok: true });
}
