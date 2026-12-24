import { trilhaDoVeiculo } from "@/lib/veiculos/trilha-server";
import { veiculoComPlaca } from "@/lib/veiculos/placa-repetida";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { validarDocumentoDataUrl, validarFotos } from "@/lib/anexos-server";
import { veiculoSchema } from "@/lib/validations";
import { multaDoDocumento } from "@/lib/veiculos/despesas";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { organizarFotosVeiculo } from "@/lib/veiculo-fotos";
import { ehTecnicoPuro } from "@/lib/tecnico/modo";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { impactoVeiculo, lerMotivo } from "@/lib/inativacao-server";
import { inativarVeiculo, reativarVeiculo, statusHttp } from "@/lib/acoes-massa/regras";
import { extrasDocumentoSchema, extrasDoDocumento, vencimentoDoSeguro } from "@/lib/veiculos/despesas";
import { contasDosDocumentos, sincronizarDespesasDoVeiculo } from "@/lib/veiculos/despesas-server";
import { comOQueFica, conferirCadastro } from "@/lib/ao-mesmo-tempo/cadastro";
import { corpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { CAMPOS_DO_VEICULO, comAContaJaGerada, resumoDasFotos, resumoDosDocumentos, type DocumentoDoVeiculo } from "@/lib/veiculos/edicao-simultanea";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  // Detalhe com documentos e manutenções: exige ver veículos; id de outra empresa = 404
  const guard = await exigirPermissao("veiculos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const veiculo = await prisma.veiculo.findFirst({
    where: { id, empresaId },
    include: {
      documentos: { orderBy: { criadoEm: "asc" } },
      manutencoes: { orderBy: { dataRealizacao: "desc" } },
    },
  });
  if (!veiculo) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  // O perfil técnico nunca recebe valor: o custo da manutenção e a despesa do documento ficam no escritório
  if (ehTecnicoPuro(guard.session.user!.role, guard.session.user!.permissoes)) return NextResponse.json({
    ...veiculo, documentos: veiculo.documentos.map((d) => ({ ...d, valor: null })), manutencoes: veiculo.manutencoes.map((m) => ({ ...m, custo: null })),
  });
  return NextResponse.json(veiculo);
}

export async function PUT(req: NextRequest, { params }: Params) {
  // Cadastrar/editar veículo exige "veiculos.gerenciar" (antes bastava estar logado)
  const guard = await exigirPermissao("veiculos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const existente = await prisma.veiculo.findFirst({ where: { id, empresaId }, include: { documentos: { orderBy: { criadoEm: "asc" } } } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = veiculoSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error);
  // 35ª volta: duas pessoas no mesmo veículo. O que esta tela não mexeu fica como está (a quilometragem do checklist, o
  // IPVA que a outra pessoa incluiu); o que as duas mudaram, pergunta
  const organizadas = organizarFotosVeiculo(existente.fotos, existente.fotosRotulos);
  const gravado: Record<string, unknown> = {
    ...existente, documentos: resumoDosDocumentos(existente.documentos), fotos: resumoDasFotos(organizadas.fotos, organizadas.fotosRotulos),
  };
  const enviado: Record<string, unknown> = {
    ...parsed.data, documentos: resumoDosDocumentos((body?.documentos ?? []) as DocumentoDoVeiculo[]),
    fotos: body?.fotosMexidas === false ? body?.antes?.fotos : resumoDasFotos(parsed.data.fotos, parsed.data.fotosRotulos),
  };
  const juntas = conferirCadastro({ antes: body?.antes, enviado, gravado, campos: CAMPOS_DO_VEICULO });
  if (body?.gravarPorCima !== true && juntas.conflitos.length) {
    const resp = juntas.conflitos.find((c) => c.campo === "responsavelId");
    if (resp && existente.responsavelId) resp.agora = (await prisma.tecnico.findFirst({ where: { id: existente.responsavelId, empresaId }, select: { nome: true } }))?.nome ?? resp.agora;
    return NextResponse.json(corpoMudou(null, juntas.conflitos), { status: 409 });
  }
  const ficam = { documentos: juntas.fica.includes("documentos"), fotos: juntas.fica.includes("fotos") };
  parsed.data = comOQueFica(parsed.data, gravado, juntas.fica.filter((c) => c !== "documentos" && c !== "fotos"));

  const placa = parsed.data.placa.toUpperCase().trim();
  if (placa !== existente.placa) {
    const dup = await veiculoComPlaca(empresaId, placa, id);
    if (dup) return NextResponse.json({ erro: "Placa já cadastrada. Confira a placa." }, { status: 409 });
  }

  const { documentos, responsavelId, equipeId, proximaRevisaoData, seguroVencimento, fotos: fotosBrutas, fotosRotulos: rotulosBrutos, ...rest } = parsed.data;
  // Responsável e equipe precisam ser da empresa (antes, um id de outra empresa era gravado)
  try {
    await validarRefEmpresa("tecnico", responsavelId, empresaId, "Responsável");
    await validarRefEmpresa("equipe", equipeId, empresaId, "Equipe");
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // Fotos e documentos: tipo decidido pelos BYTES; grava o data URL normalizado
  const fotosValidadas = validarFotos(fotosBrutas);
  if (!fotosValidadas.ok) return NextResponse.json({ erro: fotosValidadas.erro }, { status: 400 });
  const docsValidados: { tipo: typeof documentos[number]["tipo"]; nome: string; arquivoUrl: string | null; dataVencimento?: string | null }[] = [];
  for (const d of documentos) {
    const r = validarDocumentoDataUrl(d.arquivoUrl, d.nome);
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 });
    docsValidados.push({ ...d, arquivoUrl: r.conteudo });
  }
  // Despesa do documento (PR 6): o valor e a conta a pagar já gerada (só uma conta que já era deste veículo)
  const extras = extrasDocumentoSchema.parse(comAContaJaGerada((Array.isArray(body?.documentos) ? body.documentos : []) as DocumentoDoVeiculo[], existente.documentos));
  try {
    await validarRefsEmpresa("tecnico", extras.map((e) => e.condutorId), empresaId, "Condutor");
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  const contasDoVeiculo = await contasDosDocumentos(id);
  const dataDoSeguro = vencimentoDoSeguro(seguroVencimento, ficam.documentos ? existente.documentos : docsValidados);
  // Frente primeiro (capa), depois traseira, laterais e outros
  const { fotos, fotosRotulos } = organizarFotosVeiculo(fotosValidadas.fotos, rotulosBrutos);
  // Status "Inativo" no formulário = inativar pela MESMA função do botão e da ação em massa: exige
  // "excluir", respeita o bloqueio do impacto e anota o motivo nas observações (como o colaborador)
  const virandoInativo = rest.status === "INATIVO" && existente.status !== "INATIVO";
  if (virandoInativo) {
    if (!pode(session.user!.permissoes, "veiculos", "excluir", session.user!.role))
      return NextResponse.json({ erro: "Sem permissão para inativar veículos. Fale com o administrador." }, { status: 403 });
    const impacto = await impactoVeiculo(id, empresaId);
    if (impacto?.bloqueio) return NextResponse.json({ erro: impacto.bloqueio }, { status: 409 });
  }

  const trilha = await trilhaDoVeiculo({ empresaId, usuarioId: session.user!.id }, [id]);
  const veiculo = await prisma.veiculo.update({
    where: { id },
    data: {
      ...rest,
      // o status INATIVO quem grava é inativarVeiculo, logo abaixo (com a anotação)
      ...(virandoInativo && { status: existente.status }),
      ...(!ficam.fotos && { fotos, fotosRotulos }),
      placa,
      responsavelId: responsavelId || null,
      // Anotação do Edione (varredura operacional, PR 6): a tela do veículo não escolhe mais a equipe (o vínculo é no
      // cadastro da equipe); sem o campo no pedido, a equipe gravada fica como está
      ...(equipeId !== undefined && { equipeId: equipeId || null }),
      proximaRevisaoData: proximaRevisaoData ? new Date(proximaRevisaoData) : null,
      seguroVencimento: dataDoSeguro ? new Date(dataDoSeguro) : null,
      ...(!ficam.documentos && { documentos: {
        deleteMany: {},
        create: docsValidados.map((d, i) => ({
          tipo: d.tipo,
          nome: d.nome,
          arquivoUrl: d.arquivoUrl,
          dataVencimento: d.dataVencimento ? new Date(d.dataVencimento) : null,
          ...extrasDoDocumento(d.tipo, extras[i], new Set(contasDoVeiculo.keys())),
          ...multaDoDocumento(d.tipo, extras[i]),
        })),
      } }),
    },
  });
  await trilha.gravar();
  const despesas = await sincronizarDespesasDoVeiculo(id, empresaId, contasDoVeiculo).catch((e) => { console.error("[veiculos] despesas", e); return null; });

  if (virandoInativo) {
    const u = session.user!;
    const r = await inativarVeiculo(id, { empresaId, usuarioId: u.id, usuarioNome: u.name ?? "usuário", motivo: lerMotivo({ motivo: body?.motivoInativacao }) });
    if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
    return NextResponse.json({ ...(await prisma.veiculo.findUnique({ where: { id } })), despesas });
  }
  return NextResponse.json({ ...veiculo, despesas });
}

/**
 * Inativa o veículo — soft-delete (status INATIVO). Antes era exclusão física, que
 * apagava junto (cascade) checklists, manutenções e documentos. Body opcional: { motivo }.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("veiculos", "excluir");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;

  const motivo = lerMotivo(await req.json().catch(() => ({})));
  // Mesma regra da ação em massa (lib/acoes-massa/regras.ts)
  const r = await inativarVeiculo(id, { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name ?? "usuário", motivo });
  if (!r.ok) return NextResponse.json({ erro: r.codigo === "nao_encontrado" ? "Registro não encontrado. Atualize a página." : r.motivo }, { status: statusHttp(r) });
  return NextResponse.json({ ok: true });
}

/** Reativa o veículo (status ATIVO). Exige "gerenciar". Body: { ativo: true } */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("veiculos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  if ((await req.json().catch(() => ({})))?.ativo !== true) return NextResponse.json({ erro: "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });

  const r = await reativarVeiculo(id, { empresaId, usuarioId: guard.session.user!.id, usuarioNome: guard.session.user!.name ?? "usuário" });
  if (!r.ok) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: statusHttp(r) });
  return NextResponse.json({ ok: true });
}
