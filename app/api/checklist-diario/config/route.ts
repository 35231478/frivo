import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { diasValidos } from "@/lib/checklist-diario/regras";
import { carregarConfigDiario, ErroEnvioDiario, salvarConfigDiario } from "@/lib/checklist-diario/servidor";

/**
 * Configuração do checklist obrigatório no app (Configurações › Checklists de veículo): ligar, dias da semana, modelo
 * e quem é obrigado. Ler: quem vê Configurações ou Frota; gravar: a mesma permissão que edita os modelos de checklist
 * (Configurações › gerenciar ou Frota › gerenciar). Frota desligada: o portão de módulo da rota responde.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["configuracoes", "visualizar"], ["veiculos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await carregarConfigDiario(guard.session.user!.empresaId));
}

const corpo = z.object({
  ativo: z.boolean(),
  dias: z.array(z.number().int().min(0).max(6)).max(7),
  templateId: z.string().min(1).max(64).nullable(),
  todos: z.boolean(),
  tecnicos: z.array(z.string().min(1).max(64)).max(500),
}).strict();

export async function PUT(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["configuracoes", "gerenciar"], ["veiculos", "gerenciar"]]);
  if (guard.erro) return guard.resposta;
  // FR 13: com a Frota desligada, nem quem gerencia Configurações cria ou muda modelo/config do checklist
  const semFrota = await exigirModuloNaApi(guard.session.user!.empresaId, "veiculos");
  if (semFrota) return semFrota;
  const envio = await lerEnvioDaRota(req);
  const parsed = corpo.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const { dados, recusa } = conferirConfig(envio, parsed.data, await carregarConfigDiario(guard.session.user!.empresaId),
    { dias: "Dias da semana", templateId: "Modelo", tecnicos: "Colaboradores" }, (v) => corpo.safeParse(v).data);
  if (recusa) return recusa;
  const c = dados;
  try {
    const salva = await salvarConfigDiario(guard.session.user!.empresaId, { ...c, dias: diasValidos(c.dias), tecnicos: [...new Set(c.tecnicos)] });
    return NextResponse.json(salva);
  } catch (e) {
    if (e instanceof ErroEnvioDiario) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
