import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { soEscritorio } from "@/lib/execucao/despesas";
import { configDaEmpresa, salvarConfigReembolso } from "@/lib/reembolso/servidor";
import { reembolsoConfigSchema } from "@/lib/reembolso/config";

/** GET — a política das despesas de campo e "Quando reembolsar" (padrão: sem limites, junto com o salário). */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  return NextResponse.json({ config: await configDaEmpresa(guard.session.user.empresaId) }, { headers: { "Cache-Control": "private, no-store" } });
}

/** PUT — grava (quem lança contas a pagar: Financeiro › Fluxo de caixa). Vale para as próximas aprovações. */
/** Os campos que não são liga e desliga, com o nome que a tela mostra */
const ROTULOS = {
  quando: "Quando reembolsar", salario: "Dia do salário", diaSemana: "Dia da semana do reembolso", nDias: "A cada quantos dias", base: "Data-base",
  antecedenciaDias: "Dias de antecedência", limites: "Limites", diasAtrasoSinal: "Dias para o sinal de lançada depois",
  formaPagamento: "Forma de pagamento do reembolso", centroCustoId: "Centro de custo do reembolso",
};

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const envio = await lerEnvioDaRota(req);
  const parsed = reembolsoConfigSchema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { dados, recusa } = conferirConfig(envio, parsed.data, await configDaEmpresa(guard.session.user.empresaId),
    ROTULOS, (v) => reembolsoConfigSchema.safeParse(v).data);
  if (recusa) return recusa;
  const r = await salvarConfigReembolso(guard.session.user.empresaId, dados);
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
