import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { MSG_QR_CANCELADO, gerarQrCodeEquipamento } from "@/lib/qrcode-server";
import { MSG_QR_JA_VINCULADO } from "@/lib/qrcodes/regras";
import { vincularEtiquetaLida } from "@/lib/qrcodes/etiqueta-lida-server";
import { fecharAvisoDeQrInativo } from "@/lib/equipamento/etiqueta-inativo-server";

type Params = { params: Promise<{ id: string }> };

const postSchema = z.object({
  qrcodeId: z.string().optional(),
  /** A etiqueta lida (ou digitada) na ficha: a livre é ligada; a que não existe pede confirmação (`criar`) */
  valor: z.string().trim().min(1).max(500).optional(),
  criar: z.boolean().optional(),
});

/**
 * Gera um novo QR Code já vinculado ao equipamento, OU vincula um QR existente (pelo id, ou pela etiqueta lida).
 * Aceita "criar" além de "editar": quem cadastra o equipamento precisa poder gerar o QR
 * depois (só acrescenta; trocar/desvincular continua exigindo "editar").
 *
 * Esta rota confere a permissão de EQUIPAMENTOS, mas o que ela cria é do módulo QR Codes: por
 * isso o portão do módulo vem à mão (`exigirModuloNaApi`). O DELETE abaixo não leva portão de
 * propósito — desvincular só limpa um vínculo que já existe, e módulo desligado impede criar
 * coisa nova, não apagar o passado.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["equipamentos", "editar"], ["equipamentos", "criar"]]);
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const semQr = await exigirModuloNaApi(empresaId, "qrcodes");
  if (semQr) return semQr;
  const { id } = await params;

  const equip = await prisma.equipamento.findFirst({
    where: { id, empresaId },
    include: { qrcode: { select: { id: true } } },
  });
  if (!equip) return NextResponse.json({ erro: "Equipamento não encontrado. Atualize a página." }, { status: 404 });
  if (equip.qrcode) return NextResponse.json({ erro: "Equipamento já possui um QR Code vinculado." }, { status: 400 });

  const parsed = postSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  if (parsed.data.valor) {
    const r = await vincularEtiquetaLida(id, parsed.data.valor, { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name ?? "usuário", origem: "individual" }, !!parsed.data.criar);
    if (!r.ok) return NextResponse.json({ erro: r.erro, ...(r.perguntar && { perguntar: true }) }, { status: r.status });
    return NextResponse.json({ id: r.id, codigo: r.codigo }, { status: r.nova ? 201 : 200 });
  }

  // Vincular um QR existente
  if (parsed.data.qrcodeId) {
    const qr = await prisma.qrcode.findFirst({ where: { id: parsed.data.qrcodeId, empresaId } });
    if (!qr) return NextResponse.json({ erro: "QR Code inválido. Atualize a página e tente de novo." }, { status: 400 });
    // As mesmas regras da tela QR Codes (lib/qrcodes/regras): etiqueta cancelada nunca volta a ser vinculada
    if (qr.canceladoEm) return NextResponse.json({ erro: `${MSG_QR_CANCELADO(qr.codigo)} Cancelamento não se desfaz.` }, { status: 400 });
    if (qr.equipamentoId) return NextResponse.json({ erro: MSG_QR_JA_VINCULADO }, { status: 400 });
    // Gravação condicional: duas pessoas vinculando a mesma etiqueta ao mesmo tempo, só uma ganha
    const { count } = await prisma.qrcode.updateMany({ where: { id: qr.id, empresaId, canceladoEm: null, equipamentoId: null }, data: { equipamentoId: id } });
    if (!count) return NextResponse.json({ erro: MSG_QR_JA_VINCULADO }, { status: 400 });
    return NextResponse.json({ ...qr, equipamentoId: id }, { status: 200 });
  }

  // Gerar um novo QR e vincular
  const novo = await gerarQrCodeEquipamento(empresaId, id);
  return NextResponse.json(novo, { status: 201 });
}

/** Desvincula o QR Code do equipamento (mantém o QR no acervo). */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const qr = await prisma.qrcode.findFirst({ where: { equipamentoId: id, empresaId } });
  if (!qr) return NextResponse.json({ erro: "Nenhum QR Code vinculado" }, { status: 404 });

  await prisma.qrcode.update({ where: { id: qr.id }, data: { equipamentoId: null } });
  await fecharAvisoDeQrInativo(empresaId, id, session.user!.id);
  return NextResponse.json({ ok: true });
}
