import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prepararFotosEquipamento } from "@/lib/arquivos/foto-equipamento-gravar";
import { idsManter } from "@/lib/cadastros/manter";
import { criarComArquivo } from "@/lib/arquivos/servidor";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { faixaTrocada, MSG_FAIXA_TROCADA } from "@/lib/equipamento/temperatura";
import { gerarQrCodeEquipamento } from "@/lib/qrcode-server";
import { temModulo } from "@/lib/modulos/servidor";
import { equipamentoSchema } from "@/lib/validations";
import { resolverTipoEquipamento } from "@/lib/tipo-equipamento";
import { colunasDaExterna } from "@/lib/equipamento-externa";
import { ligacaoDoFormulario } from "@/lib/equipamento-externa-server";
import { registrarAlteracaoEquipamento } from "@/lib/equipamento/historico-cadastro-server";

/**
 * Lista equipamentos ativos. Além de quem visualiza o módulo, libera a leitura para
 * quem usa os seletores de equipamento na OS (ordens), no orçamento (orcamentos) e no plano PMOC (pmoc).
 *
 * Equipamentos desligado: a LEITURA devolve lista vazia em vez de 403 — quem chama aqui também é
 * a OS e o orçamento, que são do núcleo e não podem quebrar por um módulo opcional. A tela de
 * Equipamentos já é barrada antes, na rota, e tudo o que ESCREVE equipamento passa por
 * `exigirPermissao("equipamentos", …)`, que recusa.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  // A lista da empresa inteira é do escritório; no app, o colaborador chega ao cliente e ao equipamento pela OS dele
  const painel = bloqueioPainelTecnico(session);
  if (painel) return painel;
  const { permissoes, role } = session.user!;
  if (!["equipamentos", "ordens", "orcamentos", "pmoc"].some((m) => pode(permissoes, m, "visualizar", role)))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

  const empresaId = session.user!.empresaId;
  if (!(await temModulo(empresaId, "equipamentos"))) return NextResponse.json([]);
  const { searchParams } = new URL(req.url);
  const unidadeId = searchParams.get("unidadeId");
  const clienteId = searchParams.get("clienteId");
  const manter = idsManter(searchParams);

  const where = {
    empresaId,
    // manter=: o equipamento que o registro em edição já usa vem junto, mesmo inativo
    ...(manter.length ? { OR: [{ ativo: true }, { id: { in: manter } }] } : { ativo: true }),
    ...(unidadeId && { unidadeId }),
    ...(clienteId && { unidade: { clienteId } }),
  };

  // ?resumo=1: só o que um seletor precisa (sem as fotos em base64, que pesam na lista)
  if (searchParams.get("resumo") === "1") {
    const resumo = await prisma.equipamento.findMany({
      where,
      select: {
        id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, potencia: true, patrimonio: true, numeroSerie: true,
        setor: true, localizacao: true, ativo: true, unidadeId: true,
        unidade: { select: { id: true, nome: true } },
        tipoEquipamento: { select: { id: true, nome: true } },
      },
      orderBy: { criadoEm: "desc" },
    });
    return NextResponse.json(resumo);
  }

  const equipamentos = await prisma.equipamento.findMany({
    where,
    include: {
      unidade: {
        select: {
          id: true,
          nome: true,
          cidade: true,
          cliente: { select: { id: true, nome: true, nomeFantasia: true } },
        },
      },
      tipoEquipamento: { select: { id: true, nome: true } },
    },
    orderBy: { criadoEm: "desc" },
  });

  return NextResponse.json(equipamentos);
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "criar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;

  const empresaId = session.user!.empresaId;
  const body = await req.json();
  const parsed = equipamentoSchema.safeParse(body);

  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }

  // Garante que a unidade pertence à empresa
  const unidade = await prisma.unidade.findFirst({
    where: { id: parsed.data.unidadeId, empresaId },
  });
  if (!unidade) return NextResponse.json({ erro: "Local não encontrado. Atualize a página." }, { status: 404 });


  const { dataInstalacao, dataFabricacao, garantiaInicio, garantiaAte, tipoEquipamentoId: tipoCustomId, externaMarca, externaModelo, externaNumeroSerie, externaLocal, ligadaAId: ligadaPedida, ...resto } = parsed.data;
  if (garantiaInicio && garantiaAte && garantiaInicio > garantiaAte)
    return NextResponse.json({ erro: "O início da garantia deve ser anterior ao fim." }, { status: 400 });
  if (faixaTrocada(resto.temperaturaMin, resto.temperaturaMax)) return NextResponse.json({ erro: MSG_FAIXA_TROCADA }, { status: 400 });
  // T3 (17): a unidade externa (opcional) e o "Ligada a" — só uma condensadora do mesmo cliente
  const ligacao = await ligacaoDoFormulario(empresaId, unidade.clienteId, ligadaPedida);
  if (!ligacao.ok) return NextResponse.json({ erro: ligacao.erro }, { status: 400 });
  const externa = colunasDaExterna({ marca: externaMarca, modelo: externaModelo, numeroSerie: externaNumeroSerie, local: externaLocal });
  const tipoResolvido = await resolverTipoEquipamento(empresaId, resto.tipo, tipoCustomId);
  if ("erro" in tipoResolvido) return NextResponse.json({ erro: tipoResolvido.erro }, { status: 400 });
  // Fotos: tipo pelos BYTES (HTML/SVG disfarçado é recusado); as novas são reduzidas e guardadas fora do banco
  // (lib/arquivos/foto-equipamento-gravar); as que o equipamento já tinha ficam como estão, nos dois formatos
  const fotosValidadas = await prepararFotosEquipamento(empresaId, parsed.data.fotos, []);
  if (!fotosValidadas.ok) return NextResponse.json({ erro: fotosValidadas.erro }, { status: 400 });
  const equipamento = await criarComArquivo(fotosValidadas.guardados, () => prisma.equipamento.create({
    data: {
      ...resto, marca: resto.marca?.trim() ?? "", modelo: resto.modelo?.trim() ?? "",
      ...externa,
      ...(ligacao.ligadaAId !== undefined && { ligadaAId: ligacao.ligadaAId }),
      fotos: fotosValidadas.fotos,
      tipo: tipoResolvido.tipo as any,
      empresaId,
      tipoEquipamentoId: tipoResolvido.tipoEquipamentoId,
      dataInstalacao: dataInstalacao ? new Date(dataInstalacao) : null,
      dataFabricacao: dataFabricacao ? new Date(dataFabricacao) : null,
      garantiaInicio: garantiaInicio ? new Date(garantiaInicio) : null,
      garantiaAte: garantiaAte ? new Date(garantiaAte) : null,
    },
  }));
  // Histórico do cadastro (como no Field): "Equipamento cadastrado por …"
  await registrarAlteracaoEquipamento(equipamento.id, "CRIADO", { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name }, null, equipamento);

  // Cadastro pela foto da etiqueta pede o QR já na criação (mesma geração da aba "QR Code").
  // Com o módulo QR Codes desligado o equipamento nasce sem etiqueta — e nasce assim mesmo:
  // recusar o cadastro inteiro por causa de um módulo opcional seria perder o equipamento.
  if (body?.gerarQrCode === true && (await temModulo(empresaId, "qrcodes"))) {
    try {
      const qrcode = await gerarQrCodeEquipamento(empresaId, equipamento.id);
      return NextResponse.json({ ...equipamento, qrcode: { id: qrcode.id, codigo: qrcode.codigo } }, { status: 201 });
    } catch (e) {
      // O equipamento já foi salvo: não desfaz o cadastro por causa do QR
      console.error("Falha ao gerar QR do equipamento", e);
      return NextResponse.json({ ...equipamento, qrcode: null, avisoQr: "O equipamento foi salvo, mas o QR Code não pôde ser gerado agora. Gere pela ficha do equipamento (botão \"QR Code\")." }, { status: 201 });
    }
  }

  return NextResponse.json(equipamento, { status: 201 });
}
