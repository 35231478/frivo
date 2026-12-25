import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { gerarQrDataUrl } from "@/lib/portal-server";
import { z } from "zod";
import { statusHttp, type ResultadoItem } from "@/lib/acoes-massa/regras";
import { inativarQrcode, reativarQrcode, vincularQrcode } from "@/lib/qrcodes/regras";

type Params = { params: Promise<{ id: string }> };

function urlPublica(token: string) {
  const base = process.env.NEXTAUTH_URL || "";
  return `${base}/qr/${encodeURIComponent(token)}`;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["qrcodes", "visualizar"], ["equipamentos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const qrcode = await prisma.qrcode.findFirst({
    where: { id, empresaId },
    include: {
      equipamento: { select: { id: true, marca: true, modelo: true, localizacao: true, unidade: { select: { nome: true } } } },
    },
  });
  if (!qrcode) return NextResponse.json({ erro: "QR Code não encontrado. Atualize a página." }, { status: 404 });

  const url = urlPublica(qrcode.tokenPublico);
  const imagem = await gerarQrDataUrl(url);

  return NextResponse.json({ ...qrcode, urlPublica: url, imagem });
}

const patchSchema = z.object({
  equipamentoId: z.string().nullable().optional(),
  ativo: z.boolean().optional(),
  /** Obrigatório para inativar (a mesma regra da ação em massa) */
  motivo: z.string().trim().max(500).optional(),
});

/**
 * Uma etiqueta: vincular/desvincular (`equipamentoId`) e inativar/reativar (`ativo`, com `motivo` para inativar). Tudo
 * pelas regras de lib/qrcodes/regras — as mesmas da ação em massa: etiqueta CANCELADA recusa (409) qualquer mudança.
 * Cancelar é só pela ação em massa (/api/acoes-massa, acao "cancelar"), com confirmação reforçada.
 * Não há DELETE: apagar etiqueta foi substituído por CANCELAR (fica o histórico).
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("qrcodes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const existente = await prisma.qrcode.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!existente) return NextResponse.json({ erro: "QR Code não encontrado. Atualize a página." }, { status: 404 });

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const d = parsed.data;
  const ctx = { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name ?? "usuário", origem: "individual" as const, motivo: d.motivo };

  const passos: (() => Promise<ResultadoItem>)[] = [];
  if (typeof d.ativo === "boolean") passos.push(() => (d.ativo ? reativarQrcode(id, ctx) : inativarQrcode(id, ctx)));
  if (d.equipamentoId !== undefined) passos.push(() => vincularQrcode(id, d.equipamentoId || null, ctx));
  for (const passo of passos) {
    const r = await passo();
    if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
  }

  const qrcode = await prisma.qrcode.findFirst({ where: { id, empresaId } });
  return NextResponse.json(qrcode);
}
