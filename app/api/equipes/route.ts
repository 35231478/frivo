import { trilhaDoVeiculo } from "@/lib/veiculos/trilha-server";
import { erroEquipeRepetida } from "@/lib/equipes/nome-repetido";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { NextRequest, NextResponse } from "next/server";
import { fotoParaGravar } from "@/lib/equipes/foto";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { equipeSchema } from "@/lib/validations";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { aplicarVeiculosEquipe, planejarVeiculosEquipe, validarPessoasEquipe } from "@/lib/equipe-veiculos";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";

export async function GET(req: NextRequest) {
  // Equipes são lidas pela tela de equipes/veículos e pelo seletor de técnicos da OS. PMOC B-1: o resumo (nome e
  // membros, sem fotos) também pelo seletor "quem executa" do plano PMOC e pela Equipe da preventiva do contrato
  const resumo = req.nextUrl.searchParams.get("resumo") === "1";
  const guard = await exigirAlgumaPermissao([["equipes", "visualizar"], ["veiculos", "visualizar"], ["ordens", "editar"], ["ordens", "criar"], ...(resumo ? [["pmoc", "criar"], ["pmoc", "editar"], ["contratos", "criar"], ["contratos", "editar"]] as [string, "criar" | "editar"][] : [])]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;

  // ?resumo=1: só o necessário para o seletor da OS (sem avatares em base64)
  if (resumo) {
    // QA-35: com ?tipoOsId=, só as equipes com ao menos um colaborador ativo com a competência no tipo (o mesmo filtro
    // dos técnicos; a regra de quem entra é lib/pmoc-executor › composicaoDaEquipe)
    const tipoOsId = req.nextUrl.searchParams.get("tipoOsId");
    const equipes = await prisma.equipe.findMany({
      where: { empresaId, status: "ATIVA", ...(tipoOsId ? { membros: { some: { ativo: true, competencias: { some: { id: tipoOsId, empresaId } } } } } : {}) },
      select: { id: true, nome: true, cor: true, liderId: true, membros: { where: { ativo: true }, select: { id: true } } },
      orderBy: { nome: "asc" },
    });
    return NextResponse.json(equipes.map((e) => ({ id: e.id, nome: e.nome, cor: e.cor, liderId: e.liderId, membroIds: e.membros.map((m) => m.id) })));
  }

  const equipes = await prisma.equipe.findMany({
    where: { empresaId },
    include: {
      lider: { select: { id: true, nome: true, atualizadoEm: true } },
      membros: { select: { id: true, nome: true, atualizadoEm: true } },
      veiculos: { select: { id: true, placa: true, modelo: true } },
    },
    orderBy: { nome: "asc" },
  });

  // A foto de cada pessoa vai como endereço, não o base64 (lib/colaborador/foto-server)
  const pessoas = equipes.flatMap((e) => [...(e.lider ? [e.lider] : []), ...e.membros]);
  const fotos = await fotosDosColaboradores(pessoas.map((p) => p.id));
  const comEndereco = ({ atualizadoEm: _versao, ...p }: { id: string; nome: string; atualizadoEm: Date }) =>
    ({ ...p, avatar: fotos.get(p.id) ?? null });
  return NextResponse.json(equipes.map((e) => ({ ...e, lider: e.lider ? comEndereco(e.lider) : null, membros: e.membros.map(comEndereco) })));
}

export async function POST(req: NextRequest) {
  // Criar equipe exige "Equipes / Colaboradores › gerenciar" (antes bastava estar logado)
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;

  const body = await req.json();
  const parsed = equipeSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const { membroIds, veiculoId, veiculoIds, confirmarDesvinculo: _c, liderId, foto: fotoEnviada, ...rest } = parsed.data;
  const repetida = await erroEquipeRepetida(empresaId, rest.nome);
  if (repetida) return erroNoCampo("nome", repetida, 409);
  const foto = fotoParaGravar(fotoEnviada);
  if (!foto.ok) return NextResponse.json({ erro: foto.erro }, { status: 400 });
  if (!(await validarPessoasEquipe(empresaId, membroIds, liderId)))
    return NextResponse.json({ erro: "Colaborador inválido. Escolha outro." }, { status: 400 });
  let plano;
  try { plano = await planejarVeiculosEquipe(empresaId, null, { veiculoIds, veiculoId }); }
  catch { return NextResponse.json({ erro: "Veículo inválido. Escolha outro." }, { status: 400 }); }

  const equipe = await prisma.equipe.create({
    data: {
      ...rest,
      ...(foto.foto && { foto: foto.foto }),
      empresaId,
      liderId: liderId || null,
      membros: { connect: membroIds.map((id) => ({ id })) },
    },
    omit: { foto: true },
  });

  const trilha = await trilhaDoVeiculo({ empresaId, usuarioId: guard.session.user!.id }, [...plano.vincular, ...plano.desvincular.map((v) => v.id)]);
  await aplicarVeiculosEquipe(empresaId, equipe.id, plano);
  await trilha.gravar();

  return NextResponse.json(equipe, { status: 201 });
}
