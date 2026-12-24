import { lerEnvio } from "@/lib/ao-mesmo-tempo/config";
import { conferirConfig } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { atorDa, corpo, invalido } from "@/lib/desempenho/api";
import { ajustesSchema } from "@/lib/desempenho/regras";
import { configuracaoDoDesempenho, responder, salvarAjustes } from "@/lib/desempenho/servidor";

/** A configuração do Desempenho (abre o módulo na primeira vez). Exige "Desempenho › Gerenciar". */
export async function GET() {
  const guard = await exigirPermissao("desempenho", "gerenciar");
  if (guard.erro) return guard.resposta;
  return responder(() => configuracaoDoDesempenho(guard.session.user.empresaId));
}

/** Ajustes gerais: prazo do retorno e tipos de OS que contam como corretiva. */
export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("desempenho", "gerenciar");
  if (guard.erro) return guard.resposta;
  const envio = lerEnvio(await corpo(req));
  const parsed = ajustesSchema.safeParse(envio.corpo);
  if (!parsed.success) return invalido(parsed.error);
  const gravado = envio.antes && (await configuracaoDoDesempenho(guard.session.user.empresaId)).ajustes;
  const { dados, recusa } = conferirConfig(envio, parsed.data, gravado ? { ...gravado, tiposRetorno: [...gravado.tiposRetorno].sort() } : {},
    { retornoDias: "Prazo do retorno (dias)", tiposRetorno: "Tipos de OS que contam como retorno" });
  if (recusa) return recusa;
  return responder(() => salvarAjustes(atorDa(guard.session), dados));
}
