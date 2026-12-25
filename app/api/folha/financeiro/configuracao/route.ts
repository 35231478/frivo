import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaRefEmpresa } from "@/lib/ref-empresa";
import { DESTINOS_ENCARGO, DIAS_AVISO_PADRAO, MAX_DIAS_AVISO, ITENS_FOLHA, PAGO_EM, type ConfigFolha, type ItemFolha } from "@/lib/folha/financeiro";
import { configDaFolha, salvarConfigDaFolha } from "@/lib/folha/financeiro-server";

/** Folha no financeiro: o que vira conta, com categoria, centro, fornecedor e vencimento. Financeiro › Custo de pessoal */
const ID = z.string().trim().min(1).max(60).nullable();
const itemSchema = z.object({
  conta: z.boolean(), categoriaId: ID, centroCustoId: ID, fornecedorId: ID,
  vencimento: z.object({ mes: z.enum(["MESMO", "SEGUINTE"]), tipo: z.enum(["DIA", "UTIL"]), dia: z.number().int().min(1, "Escolha um dia de 1 a 31.").max(31, "Escolha um dia de 1 a 31.") })
    .refine((v) => v.tipo === "DIA" || v.dia <= 15, "Escolha até o 15º dia útil."),
  pagoEm: z.enum(PAGO_EM).optional(),
}).strict();
const corpoSchema = z.object({
  itens: z.object(Object.fromEntries(ITENS_FOLHA.map((i) => [i, itemSchema])) as Record<ItemFolha, typeof itemSchema>).strict(),
  categoriaHoraExtraId: ID, categoriaBonusId: ID,
  encargos: z.record(z.string().max(120), z.enum(DESTINOS_ENCARGO)),
  diasAviso: z.number().int().min(0, "Escolha de 0 a 15 dias.").max(MAX_DIAS_AVISO, "Escolha de 0 a 15 dias.").default(DIAS_AVISO_PADRAO),
}).strict();

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const envio = await lerEnvioDaRota(req);
  const parsed = corpoSchema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { dados, recusa } = conferirConfig(envio, parsed.data, (await configDaFolha(guard.session.user.empresaId)).config,
    { itens: "Itens da folha", categoriaHoraExtraId: "Categoria da hora extra", categoriaBonusId: "Categoria do bônus", encargos: "Encargos", diasAviso: "Avisar no sino" }, (v) => corpoSchema.safeParse(v).data);
  if (recusa) return recusa;
  try {
    await salvarConfigDaFolha(guard.session.user.empresaId, dados as ConfigFolha);
  } catch (e) {
    const r = respostaRefEmpresa(e); if (r) return r; throw e;
  }
  return NextResponse.json({ ok: true });
}
