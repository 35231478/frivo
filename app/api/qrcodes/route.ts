import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { z } from "zod";
import { gerarLoteQrCodes, WHERE_QR_NAO_CANCELADO } from "@/lib/qrcode-server";

const gerarSchema = z.object({
  quantidade: z.number().int().min(1).max(100),
});

export async function GET(req: NextRequest) {
  // Equipamentos › Criar também lê: a ficha oferece "Vincular QR existente" a quem cria, e o vínculo (POST da ficha) já aceita
  const guard = await exigirAlgumaPermissao([["qrcodes", "visualizar"], ["equipamentos", "editar"], ["equipamentos", "criar"]]);
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const { searchParams } = new URL(req.url);
  const vinculado = searchParams.get("vinculado"); // "true" | "false" | null
  const ativo = searchParams.get("ativo"); // "true" | "false" | null

  // Etiqueta CANCELADA nunca aparece aqui (nem como "livre" para vincular: é desta lista que a ficha do equipamento
  // tira as etiquetas que oferece). Canceladas só na tela de QR Codes, no filtro "Canceladas".
  const where: any = { empresaId, ...WHERE_QR_NAO_CANCELADO };
  if (vinculado === "true") where.equipamentoId = { not: null };
  if (vinculado === "false") where.equipamentoId = null;
  if (ativo === "true") where.ativo = true;
  if (ativo === "false") where.ativo = false;

  const qrcodes = await prisma.qrcode.findMany({
    where,
    include: {
      equipamento: { select: { id: true, marca: true, modelo: true, localizacao: true, unidade: { select: { nome: true } } } },
    },
    orderBy: { criadoEm: "desc" },
  });

  return NextResponse.json(qrcodes);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("qrcodes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;

  const parsed = gerarSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }

  // Lote numerado pelo contador da empresa, sob trava (nunca duplica)
  const codigos = await gerarLoteQrCodes(empresaId, parsed.data.quantidade);

  const criados = await prisma.qrcode.findMany({
    where: { empresaId, codigo: { in: codigos } },
  });
  // Ordem numérica (como texto, "QR-10000" viria antes de "QR-9999")
  const seq = (c: string) => Number(c.split("-").pop());
  criados.sort((a, b) => seq(a.codigo) - seq(b.codigo));

  return NextResponse.json(criados, { status: 201 });
}
