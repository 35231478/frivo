import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { prisma } from "@/lib/prisma";
import { qrPeloCodigoDigitado, WHERE_QR_VALIDO } from "@/lib/qrcode-server";
import { temModulo } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { apresentarEquipamento, SELECT_EQUIP_EXECUCAO } from "@/lib/execucao/dados";
import { soAsOsDaAgenda, type QuemVe } from "@/lib/escopo/proprios";
import { carregarHistoricoEquipamento } from "@/lib/equipamento-historico";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { inicioHojeBR } from "@/lib/fuso";
import { chegadasAbertas } from "@/lib/os/em-curso-server";
import { lerValorQr, MSG_QR_NAO_RECONHECIDO, paraFicha, type FichaEquipamento } from "@/lib/tecnico/qr-campo";

/**
 * A FICHA do equipamento pelo QR lido no app (Meu dia), para o equipamento que não está em nenhuma OS do
 * técnico hoje. Só lê: nada é criado. Respeita a permissão (Equipamentos › Visualizar), o módulo QR Codes,
 * a empresa da sessão e "Exibir dados do cliente". Nunca manda valores (ver `paraFicha`).
 * Também diz se o equipamento está numa atividade DELE hoje (ex.: vinculado vindo de outra unidade do
 * cliente, que o aparelho não reconhece sozinho) — aí o app abre a OS em vez da ficha.
 */
export async function GET(req: NextRequest) {
  // A14 (auditoria 05/12): a porta de entrada é ver OS OU ver equipamentos. O técnico com perfil só de OS lê o QR de um
  // equipamento da OS DELE de hoje (o aparelho ainda não tinha baixado a OS, sinal ruim) e cai nela; a FICHA (fora das
  // OS de hoje) continua exigindo Equipamentos › Visualizar, conferido mais abaixo — nada além disso fica aberto.
  const guard = await exigirAlgumaPermissao([["equipamentos", "visualizar"], ["ordens", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const user = guard.session.user;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const empresaId = guard.session.user.empresaId;
  if (!(await temModulo(empresaId, "qrcodes"))) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO("qrcodes") }, { status: 403 });
  // A ficha: a permissão do usuário E o módulo Equipamentos da empresa (o mesmo que o exigirPermissao conferia)
  const veFicha = !soAsOsDaAgenda(user as QuemVe) && pode(user.permissoes as Permissoes, "equipamentos", "visualizar", user.role) && (await temModulo(empresaId, "equipamentos"));
  const valor = (req.nextUrl.searchParams.get("valor") ?? "").slice(0, 500);
  const { token, codigo } = lerValorQr(valor);
  if (!token) return NextResponse.json({ erro: MSG_QR_NAO_RECONHECIDO }, { status: 400 });
  // Só etiqueta que vale: inativa ou CANCELADA não é reconhecida
  const qr = await prisma.qrcode.findFirst({ where: { empresaId, ...WHERE_QR_VALIDO, OR: [{ tokenPublico: token }, { codigo }] }, select: { equipamentoId: true } })
    ?? await qrPeloCodigoDigitado(empresaId, codigo);
  if (!qr?.equipamentoId) return NextResponse.json({ erro: MSG_QR_NAO_RECONHECIDO }, { status: 404 });
  const eq = await prisma.equipamento.findFirst({
    where: { id: qr.equipamentoId, empresaId },
    select: { ...SELECT_EQUIP_EXECUCAO, unidade: { select: { nome: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
  });
  if (!eq) return NextResponse.json({ erro: MSG_QR_NAO_RECONHECIDO }, { status: 404 });

  // Uma atividade DELE, aberta, de hoje (ou começada antes e não concluída), com este equipamento vinculado
  const inicio = inicioHojeBR();
  const fim = inicioHojeBR(new Date(), 1);
  // …ou em que ele já chegou quando o dia virou (lib/os/em-curso-server)
  const chegou = [...(await chegadasAbertas({ empresaId, equipamentos: { some: { equipamentoId: eq.id } } })).keys()];
  const hoje = await prisma.atividadeOs.findFirst({
    where: {
      // Escopo e janela de hoje em AND: os dois usam OR (um não pode sobrescrever o outro)
      empresaId, equipamentos: { some: { equipamentoId: eq.id } },
      AND: [
        filtroEscopo(escopoDaSessao(guard.session)),
        { OR: [{ status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, dataAgendada: { gte: inicio, lt: fim } }, { status: "EM_ANDAMENTO", dataAgendada: { lt: inicio } }, { status: "EM_ANDAMENTO", dataAgendada: null }, { id: { in: chegou } }] },
      ],
    },
    orderBy: [{ status: "asc" }, { dataAgendada: "asc" }],
    select: { id: true },
  });
  // Sem Equipamentos › Visualizar: só o caminho para a OS dele de hoje (o id do equipamento e a atividade), sem a ficha
  if (!veFicha) {
    if (!hoje) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
    return NextResponse.json({ equipamento: { id: eq.id }, atividadeHoje: { atividadeId: hoje.id, vinculado: true } }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const [config, eventos, prazos] = await Promise.all([carregarConfigApp(empresaId), carregarHistoricoEquipamento(empresaId, eq.id), prazosAvisoDaEmpresa(empresaId)]);
  const base = apresentarEquipamento(eq);
  const cli = eq.unidade?.cliente;
  const ficha: FichaEquipamento = {
    equipamento: {
      id: base.id, titulo: base.titulo, fabricante: base.fabricante, tag: base.tag, numeroSerie: base.numeroSerie, local: base.local, ativo: base.ativo,
      tipo: base.tipo?.nome ?? null, garantiaAte: base.garantiaAte, garantiaAvisoDias: prazos.garantiaEquipamento,
      // "Exibir dados do cliente" desligado: nem o cliente nem a unidade saem do servidor
      unidade: config.exibirDadosCliente ? base.unidade : null,
      cliente: config.exibirDadosCliente ? ((cli?.nomeFantasia || cli?.nome) ?? null) : null,
    },
    atividadeHoje: hoje ? { atividadeId: hoje.id, vinculado: true } : null,
    historico: paraFicha(eventos),
  };
  return NextResponse.json(ficha, { headers: { "Cache-Control": "private, no-store" } });
}
