import { NextRequest, NextResponse } from "next/server";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { SOLICITACAO_PENDENTE, ehOrigemSolicitacao, separarDescricao } from "@/lib/solicitacoes";
import { textoUrgenciaCliente } from "@/lib/portal/chamado-urgencia";
import { contratoDoChamado } from "@/lib/contratos/contrato-do-chamado-server";
import { rotuloContrato } from "@/lib/contratos/contrato-do-chamado";
import { temModulo } from "@/lib/modulos/servidor";
import { sugestaoDoChamado } from "@/lib/despacho/sugestao-do-chamado-server";
import { pode } from "@/lib/permissoes";

type Params = { params: Promise<{ id: string }> };

/**
 * Portal rodada 2 (PR D): o que o aceite NA GAVETA de Solicitações precisa para abrir já preenchido.
 *  - a prioridade que veio da urgência do cliente (Urgente → Alta, gravada no chamado) e o texto "Urgente — motivo";
 *  - o tipo que a OS já tem e, sem ele, o sugerido pelo tipo do problema (só o tipo de OS ativo);
 *  - o equipamento que o cliente vinculou e os equipamentos do local (ou do cliente, sem local) para trocar;
 *  - o CONTRATO pela regra única (lib/contratos/contrato-do-chamado): travado / escolher com sugestão / sem contrato.
 *  - com `?sugestao=1`, quem pode ir e quando (lib/despacho/sugestao-do-chamado), para a solicitação aberta na tela.
 * Só leitura; quem aceita é a rota de sempre (POST ./aceitar). Exige Ordens › editar (o mesmo do aceite).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const barrado = bloqueioPainelTecnico(guard.session); // a caixa é do escritório: o app do técnico não a usa
  if (barrado) return barrado;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const os = await prisma.ordemServico.findFirst({
    where: comEscopo({ id, empresaId }, filtroOrdens(guard.session.user)),
    select: {
      id: true, numero: true, chamadoNumero: true, status: true, origem: true, prioridade: true, descricao: true, observacoes: true, chamadoAbertoEm: true,
      clienteId: true, unidadeId: true, equipamentoId: true, urgenciaCliente: true, motivoUrgenciaCliente: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      tipoOs: { select: { id: true, nome: true, ativo: true } },
      unidade: { select: { nome: true } },
      tipoProblema: { select: { nome: true, tipoOs: { select: { id: true, nome: true, ativo: true } } } },
    },
  });
  if (!os || !ehOrigemSolicitacao(os.origem)) return NextResponse.json({ erro: "Solicitação não encontrada. Atualize a página." }, { status: 404 });
  if (os.status !== SOLICITACAO_PENDENTE.status)
    return NextResponse.json({ erro: "Esta solicitação já foi tratada (aceita ou recusada) por outra pessoa. Atualize a página." }, { status: 409 });

  // Loja de Módulos: sem Contratos, o aceite não oferece contrato (a rota de aceitar também o ignora)
  const comContratos = await temModulo(empresaId, "contratos");
  const [equipamentos, contrato] = await Promise.all([
    prisma.equipamento.findMany({
      where: { empresaId, ativo: true, unidade: { clienteId: os.clienteId }, ...(os.unidadeId ? { unidadeId: os.unidadeId } : {}) },
      select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, setor: true, localizacao: true, tipoEquipamento: { select: { nome: true } } },
      orderBy: [{ nome: "asc" }, { marca: "asc" }],
    }),
    comContratos ? contratoDoChamado(empresaId, os.clienteId, os.unidadeId) : null,
  ]);
  // O equipamento do cliente fica na lista mesmo se for de outro local
  const vinculado = os.equipamentoId && !equipamentos.some((e) => e.id === os.equipamentoId)
    ? await prisma.equipamento.findFirst({ where: { id: os.equipamentoId, empresaId }, select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, setor: true, localizacao: true, tipoEquipamento: { select: { nome: true } } } })
    : null;
  const rotulo = (e: (typeof equipamentos)[number]) => { const onde = [e.setor, e.localizacao].filter(Boolean).join(" · "); return `${nomeDoEquipamento(e)}${onde ? ` (${onde})` : ""}`; };
  const { texto } = separarDescricao(os.descricao);
  const doProblema = os.tipoProblema?.tipoOs?.ativo ? os.tipoProblema.tipoOs : null;
  const daOs = os.tipoOs?.ativo ? os.tipoOs : null;
  const tipoOs = daOs ?? doProblema;
  const u = guard.session.user!;
  const sugestao = req.nextUrl.searchParams.get("sugestao") === "1"
    ? await sugestaoDoChamado({ empresaId, os, tipoOs, contratoId: contrato?.contratoId ?? null, verPosicao: pode(u.permissoes, "equipes", "gerenciar", u.role) }) : null;

  return NextResponse.json({
    id: os.id,
    numero: os.chamadoNumero ?? os.numero,
    cliente: nomeExibido(os.cliente),
    unidadeId: os.unidadeId,
    unidade: os.unidade?.nome ?? null,
    descricao: texto,
    // O texto inteiro (com o contato do QR Code, quando veio por lá): é o que volta no aceite, para nada se perder
    descricaoOriginal: os.descricao,
    observacoes: os.observacoes,
    // A prioridade gravada no chamado: a que a urgência do cliente pediu (Urgente → Alta); os de antes, a que tiverem
    prioridade: os.prioridade,
    urgenciaCliente: textoUrgenciaCliente(os.urgenciaCliente, os.motivoUrgenciaCliente),
    tipoProblema: os.tipoProblema?.nome ?? null,
    tipoOsSugeridoId: tipoOs?.id ?? null,
    // "Sugerido por" só quando foi o problema que sugeriu, e não o tipo que alguém pôs na OS
    tipoOsDoProblema: !!doProblema && tipoOs?.id === doProblema.id,
    equipamentoId: os.equipamentoId,
    equipamentos: [...(vinculado ? [vinculado] : []), ...equipamentos].map((e) => ({ id: e.id, nome: rotulo(e) })),
    contrato: contrato && { modo: contrato.modo, contratoId: contrato.contratoId, opcoes: contrato.opcoes.map((c) => ({ id: c.id, numero: rotuloContrato(c) })) },
    ...(sugestao && { sugestao }),
  });
}
