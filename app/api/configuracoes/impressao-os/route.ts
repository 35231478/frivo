import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { configRelatorioSchema } from "@/lib/relatorio-os/config";
import { getConfigRelatorio } from "@/lib/relatorio-os/config-server";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { z } from "zod";
import { limiteFotosValido } from "@/lib/relatorio-os/fotos";
import { MAX_METODO_HIGIENIZACAO, MAX_TEXTO_HIGIENIZACAO, valorModeloValido } from "@/lib/relatorio-os/modelos";

/** R4: { [tipoOsId]: modelo | null } (só os modelos com tela; null = o relatório padrão) */
const modelosSchema = z.record(z.string().min(1), z.unknown().refine((v) => valorModeloValido(v)).transform((v) => v as string | null))
  .refine((r) => Object.keys(r).length <= 500);
/** Revisão do relatório ao cliente: { [tipoOsId]: limite de fotos por equipamento | null } (null = todas, o padrão) */
const fotosSchema = z.record(z.string().min(1), z.unknown().refine((v) => limiteFotosValido(v)).transform((v) => v as number | null))
  .refine((r) => Object.keys(r).length <= 500);
/** R4: o padrão da higienização da empresa (vazio = sem padrão) */
const campoHig = (max: number) => z.string().max(max).nullable().transform((v) => (v ?? "").trim() || null);
const higienizacaoSchema = z.object({
  produto: campoHig(MAX_TEXTO_HIGIENIZACAO), fabricante: campoHig(MAX_TEXTO_HIGIENIZACAO), registro: campoHig(MAX_TEXTO_HIGIENIZACAO), metodo: campoHig(MAX_METODO_HIGIENIZACAO),
}).strict();

/**
 * Configuração de impressão do relatório da OS — da empresa da sessão.
 * GET: Configurações › visualizar. PUT: Configurações › gerenciar (todas as seções, { ativo, cliente }, e, opcional,
 * `mostrarEspecialidadesTecnico` — Leva J).
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  // A mesma forma que o PUT devolve: as seções + a chave das especialidades (Leva J; sem a linha, o padrão: ligada)
  const [secoes, mostrarEspecialidadesTecnico] = await Promise.all([getConfigRelatorio(empresaId), mostrarEspecialidades(empresaId)]);
  return NextResponse.json({ ...secoes, mostrarEspecialidadesTecnico });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const corpo = await req.json().catch(() => null);
  // Leva J: "Mostrar especialidades do técnico" vai junto das seções (opcional; sem ele, fica como está)
  const { mostrarEspecialidadesTecnico: esp, modelosPorTipo: modelosBrutos, fotosPorTipo: fotosBrutas, higienizacao: higBruta, ...secoes } = corpo && typeof corpo === "object" ? corpo as Record<string, unknown> : {} as Record<string, unknown>;
  if (esp !== undefined && typeof esp !== "boolean") return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = configRelatorioSchema.safeParse(secoes);
  if (!parsed.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  // R4 (opcionais): o modelo do relatório de cada tipo de OS e o padrão da higienização
  const modelos = modelosBrutos === undefined ? null : modelosSchema.safeParse(modelosBrutos);
  if (modelos && !modelos.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const fotos = fotosBrutas === undefined ? null : fotosSchema.safeParse(fotosBrutas);
  if (fotos && !fotos.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const hig = higBruta === undefined ? null : higienizacaoSchema.safeParse(higBruta);
  if (hig && !hig.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const modelosPorTipo = modelos?.data ?? null, fotosPorTipo = fotos?.data ?? null, higienizacao = hig?.data ?? null;
  // O tipo de OS precisa ser desta empresa (o de outra: recusa inteira, nada grava)
  const idsTipos = [...new Set([...Object.keys(modelosPorTipo ?? {}), ...Object.keys(fotosPorTipo ?? {})])];
  if (idsTipos.length && (await prisma.tipoOs.count({ where: { id: { in: idsTipos }, empresaId } })) !== idsTipos.length)
    return NextResponse.json({ erro: "Tipo de OS inválido. Escolha outro." }, { status: 400 });

  const extra = esp === undefined ? {} : { mostrarEspecialidadesTecnico: esp };
  const gravar = { relatorioOsConfig: parsed.data, ...extra, ...(higienizacao ? { relatorioHigienizacao: higienizacao } : {}) };
  await prisma.$transaction([
    prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...gravar }, update: gravar }),
    ...Object.entries(modelosPorTipo ?? {}).map(([id, modelo]) =>
      prisma.tipoOs.updateMany({ where: { id, empresaId }, data: { modeloRelatorio: modelo } })),
    ...Object.entries(fotosPorTipo ?? {}).map(([id, limite]) =>
      prisma.tipoOs.updateMany({ where: { id, empresaId }, data: { relatorioFotosPorEquipamento: limite } })),
  ]);
  return NextResponse.json({ ...parsed.data, ...extra, ...(modelosPorTipo ? { modelosPorTipo } : {}), ...(fotosPorTipo ? { fotosPorTipo } : {}), ...(higienizacao ? { higienizacao } : {}) });
}
