import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { validarRegraIss } from "@/lib/fiscal/iss-municipio";
import { regraComMunicipio } from "@/lib/fiscal/iss-municipio-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { diferencas, valorDaTrilha } from "@/lib/auditoria/trilha";

/** ISS por município — editar (PUT) ou tirar da tabela (DELETE) uma cidade. Só a da empresa da sessão (outra = 404). */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const atual = await prisma.issMunicipio.findFirst({ where: { id, empresaId } });
  if (!atual) return NextResponse.json({ erro: "Cidade não encontrada. Atualize a página." }, { status: 404 });
  const validada = validarRegraIss(await req.json().catch(() => ({})));
  if (!validada.ok) return NextResponse.json({ erro: validada.erro }, { status: 400 });
  // A cidade sai da lista nacional (IBGE): nome oficial e código
  const v = await regraComMunicipio(validada.dados);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const outra = await prisma.issMunicipio.findFirst({ where: { empresaId, chave: v.dados.chave, id: { not: id } }, select: { id: true } });
  if (outra) return NextResponse.json({ erro: `${v.dados.cidade}/${v.dados.uf} já está na tabela.` }, { status: 409 });
  await prisma.issMunicipio.update({ where: { id }, data: v.dados });
  const mudancas = diferencas([{ key: "cidade", label: "Cidade" }, { key: "aliquotaISS", label: "Alíquota de ISS", formato: "percentual" }, { key: "issRetido", label: "ISS retido", formato: "simnao" }], atual, v.dados);
  await registrarTrilha({ empresaId, usuarioId: guard.session.user!.id, grupo: "NOTA", acao: "Alterou o ISS da cidade", nome: `${atual.cidade}/${atual.uf}`, mudancas });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  // Tirar a cidade da tabela só volta ao padrão (o cadastro do serviço); nota e fatura já feitas não mudam
  const { empresaId, id: usuarioId } = guard.session.user!;
  const era = await prisma.issMunicipio.findFirst({ where: { id, empresaId } });
  const r = await prisma.issMunicipio.deleteMany({ where: { id, empresaId } });
  if (!r.count) return NextResponse.json({ erro: "Cidade não encontrada. Atualize a página." }, { status: 404 });
  if (era) await registrarTrilha({
    empresaId, usuarioId, grupo: "NOTA", acao: "Excluiu o ISS da cidade", nome: `${era.cidade}/${era.uf}`,
    mudancas: era.aliquotaISS == null ? [] : [`Alíquota de ISS: ${valorDaTrilha(era.aliquotaISS, "percentual")}`],
  });
  return NextResponse.json({ ok: true });
}
