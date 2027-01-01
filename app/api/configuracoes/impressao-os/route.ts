import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { configRelatorioSchema, SECOES_ATIVIDADE, SECOES_RELATORIO } from "@/lib/relatorio-os/config";
import { getConfigRelatorio } from "@/lib/relatorio-os/config-server";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { z } from "zod";
import { congelarEmitidos } from "@/lib/relatorio-os/modelo-server";
import { respostaRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { limiteFotosValido } from "@/lib/relatorio-os/fotos";
import { MAX_METODO_HIGIENIZACAO, MAX_TEXTO_HIGIENIZACAO, valorModeloValido } from "@/lib/relatorio-os/modelos";

/** R4: { [tipoOsId]: modelo | null } (só os modelos com tela; null = o relatório padrão) */
const modelosSchema = z.record(z.string().min(1), z.unknown().refine((v) => valorModeloValido(v)).transform((v) => v as string | null))
  .refine((r) => Object.keys(r).length <= 500);
/** Revisão do relatório ao cliente: { [tipoOsId]: limite de fotos por equipamento | null } (null = todas, o padrão) */
const fotosSchema = z.record(z.string().min(1), z.unknown().refine((v) => limiteFotosValido(v)).transform((v) => v as number | null))
  .refine((r) => Object.keys(r).length <= 500);
const modelosEmpresaSchema = z.record(z.string().min(1), z.string().min(1).nullable()).refine((r) => Object.keys(r).length <= 500);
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

/** As seções, sem o que vai junto delas no mesmo envio */
function soSecoes(v: unknown) {
  const { mostrarEspecialidadesTecnico: _esp, modelosPorTipo: _mod, fotosPorTipo: _fot, modelosEmpresaPorTipo: _emp, higienizacao: _hig, ...secoes } = (v ?? {}) as Record<string, unknown>;
  return secoes;
}
/** Só as linhas que esta pessoa mudou (sem `antes`, todas) */
function soMudadas<T>(novas: Record<string, T> | null, antes: unknown): Record<string, T> | null {
  if (!novas || !antes || typeof antes !== "object") return novas;
  return Object.fromEntries(Object.entries(novas).filter(([id, v]) => (antes as Record<string, unknown>)[id] !== v));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const envio = await lerEnvioDaRota(req);
  const corpo = envio.corpo;
  // Leva J: "Mostrar especialidades do técnico" vai junto das seções (opcional; sem ele, fica como está)
  const { mostrarEspecialidadesTecnico: esp, modelosPorTipo: modelosBrutos, fotosPorTipo: fotosBrutas, modelosEmpresaPorTipo: empresaBrutos, higienizacao: higBruta, ...secoes } = corpo && typeof corpo === "object" ? corpo as Record<string, unknown> : {} as Record<string, unknown>;
  if (esp !== undefined && typeof esp !== "boolean") return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = configRelatorioSchema.safeParse(secoes);
  if (!parsed.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  // R4 (opcionais): o modelo do relatório de cada tipo de OS e o padrão da higienização
  const modelos = modelosBrutos === undefined ? null : modelosSchema.safeParse(modelosBrutos);
  if (modelos && !modelos.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const fotos = fotosBrutas === undefined ? null : fotosSchema.safeParse(fotosBrutas);
  if (fotos && !fotos.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  // O modelo de relatório da empresa de cada tipo de OS (null = o padrão da empresa)
  const daEmpresa = empresaBrutos === undefined ? null : modelosEmpresaSchema.safeParse(empresaBrutos);
  if (daEmpresa && !daEmpresa.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const hig = higBruta === undefined ? null : higienizacaoSchema.safeParse(higBruta);
  if (hig && !hig.success) return NextResponse.json({ erro: "Configuração inválida. Confira os campos e tente de novo." }, { status: 400 });
  const modelosPorTipo = soMudadas(modelos?.data ?? null, envio.antes?.modelosPorTipo), fotosPorTipo = soMudadas(fotos?.data ?? null, envio.antes?.fotosPorTipo),
    modelosEmpresaPorTipo = soMudadas(daEmpresa?.data ?? null, envio.antes?.modelosEmpresaPorTipo);
  const higAntes = envio.antes ? higienizacaoSchema.safeParse(envio.antes.higienizacao) : null;
  const higienizacao = hig && !(higAntes?.success && JSON.stringify(higAntes.data) === JSON.stringify(hig.data)) ? hig.data : null;
  // O tipo de OS precisa ser desta empresa (o de outra: recusa inteira, nada grava)
  const idsTipos = [...new Set([...Object.keys(modelosPorTipo ?? {}), ...Object.keys(fotosPorTipo ?? {}), ...Object.keys(modelosEmpresaPorTipo ?? {})])];
  if (idsTipos.length && (await prisma.tipoOs.count({ where: { id: { in: idsTipos }, empresaId } })) !== idsTipos.length)
    return NextResponse.json({ erro: "Tipo de OS inválido. Escolha outro." }, { status: 400 });
  try { await validarRefsEmpresa("relatorioModelo", Object.values(modelosEmpresaPorTipo ?? {}), empresaId, "Modelo de relatório"); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  const { dados, recusa } = conferirConfig(envio, parsed.data, await getConfigRelatorio(empresaId),
    Object.fromEntries([...SECOES_RELATORIO, ...SECOES_ATIVIDADE].map((s) => [s.id, s.label])), (v) => configRelatorioSchema.safeParse(soSecoes(v)).data);
  if (recusa) return recusa;
  const extra = esp === undefined || esp === envio.antes?.mostrarEspecialidadesTecnico ? {} : { mostrarEspecialidadesTecnico: esp };
  const gravar = { relatorioOsConfig: dados, ...extra, ...(higienizacao ? { relatorioHigienizacao: higienizacao } : {}) };
  const mudancas = new Map<string, { modeloRelatorio?: string | null; relatorioFotosPorEquipamento?: number | null; relatorioModeloId?: string | null }>();
  const doTipo = (id: string, d: NonNullable<ReturnType<typeof mudancas.get>>) => mudancas.set(id, { ...mudancas.get(id), ...d });
  for (const [id, modelo] of Object.entries(modelosPorTipo ?? {})) doTipo(id, { modeloRelatorio: modelo });
  for (const [id, limite] of Object.entries(fotosPorTipo ?? {})) doTipo(id, { relatorioFotosPorEquipamento: limite });
  for (const [id, modeloId] of Object.entries(modelosEmpresaPorTipo ?? {})) doTipo(id, { relatorioModeloId: modeloId });
  await prisma.$transaction(async (tx) => {
    // O relatório já emitido não muda: antes de trocar, o que ainda não guarda a configuração dele fica com a de agora
    await congelarEmitidos(empresaId, tx);
    await tx.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...gravar }, update: gravar });
    for (const [id, data] of mudancas) await tx.tipoOs.updateMany({ where: { id, empresaId }, data });
  }, { timeout: 30_000 });
  return NextResponse.json({ ...dados, ...extra, ...(modelosPorTipo ? { modelosPorTipo } : {}), ...(fotosPorTipo ? { fotosPorTipo } : {}), ...(modelosEmpresaPorTipo ? { modelosEmpresaPorTipo } : {}), ...(higienizacao ? { higienizacao } : {}) });
}
