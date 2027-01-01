import { veCobrancaDaOs } from "@/lib/os/valores-visiveis";
import { NextRequest, NextResponse } from "next/server";
import { nomesTecnicosAtividade, textoTecnicosAtividade } from "@/lib/atividade-equipe";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { relatorioSchema } from "@/lib/validations";
import { linkRelatorioAtividade } from "@/lib/relatorio-atividade-link";
import { comNumero } from "@/lib/numeracao-server";
import { contarEquipamentosAtendidos } from "@/lib/relatorio-os/dados";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { horasReais, textoPeriodoExecucao, textoQuandoFeita } from "@/lib/relatorio-os/horas";
import { textoDaRevisao } from "@/lib/relatorio-os/revisao-rt";
import { revisaoRtDaOs } from "@/lib/relatorio-os/revisao-rt-server";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { aplicadoParaNovo } from "@/lib/relatorio-os/modelo-server";

type Params = { params: Promise<{ id: string }> };

function ehFoto(arquivoUrl: string | null, tipoCampo: string): boolean {
  if (!arquivoUrl) return false;
  return tipoCampo === "FOTO" || /^data:image\//.test(arquivoUrl);
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId },
    include: {
      atividades: {
        orderBy: { criadoEm: "asc" },
        include: {
          tipoOs: { select: { nome: true, cor: true } },
          tecnico: { select: { nome: true } },
          equipe: { select: { nome: true } },
          tecnicosEquipe: { select: { tecnico: { select: { nome: true } } }, orderBy: { criadoEm: "asc" } },
          respostas: { include: { campo: { select: { label: true, tipo: true } } } },
          equipamentos: { select: { feito: true, equipamento: { select: { id: true } } } },
          // DOC-32/41: as horas reais da visita (o "Cheguei" e as pausas), as mesmas do relatório
          avisosCliente: { where: { evento: "CHEGOU" }, orderBy: { registradoEm: "asc" }, select: { evento: true, registradoEm: true } },
          pausas: { orderBy: { inicio: "asc" }, select: { inicio: true, fim: true } },
        },
      },
      relatorios: { orderBy: { criadoEm: "desc" } },
    },
  });
  if (!os) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  // Equipamentos ATENDIDOS nesta OS — a mesma regra do relatório (antes contava todos os ativos da
  // unidade do cliente, atendidos ou não: o card dizia 30 numa OS que atendeu 2)
  const equipamentos = contarEquipamentosAtendidos(os.atividades, os.equipamentoId, os.status === "CONCLUIDA");

  // Fotos = só as da EXECUÇÃO, as que o técnico tirou na visita: checklist (antes/depois/item), "Fotos
  // do serviço" do app, formulário e serviço adicional. As enviadas pelo escritório (anexo sem
  // atividade) continuam na galeria "Fotos & Anexos", mas não entram nesta conta nem no relatório.
  const [porExecucao, porAdicional, anexosFoto] = await Promise.all([
    prisma.fotoAtendimento.groupBy({ by: ["atividadeId"], where: { empresaId, atividade: { ordemServicoId: id } }, _count: { _all: true } }),
    prisma.servicoAdicionalFoto.findMany({ where: { empresaId, servico: { ordemServicoId: id } }, select: { servico: { select: { atividadeId: true } } } }),
    prisma.osAnexo.findMany({ where: { ordemServicoId: id, atividadeId: { not: null }, tipo: { startsWith: "image/" } }, select: { atividadeId: true } }),
  ]);
  // Medições fora da faixa esperada, por atividade (destaque no cartão)
  const foraDaFaixa = new Map((await prisma.checklistResposta.groupBy({
    by: ["atividadeId"], where: { empresaId, foraDaFaixa: true, atividade: { ordemServicoId: id } }, _count: { _all: true },
  })).map((g) => [g.atividadeId, g._count._all]));
  const fotosDaAtividade = new Map<string | null, number>();
  const somar = (atividadeId: string | null, n = 1) => fotosDaAtividade.set(atividadeId, (fotosDaAtividade.get(atividadeId) ?? 0) + n);
  for (const g of porExecucao) somar(g.atividadeId, g._count._all);
  for (const f of porAdicional) somar(f.servico.atividadeId);
  for (const a of anexosFoto) somar(a.atividadeId);

  const tecnicos = new Set<string>();
  const horasDe: ReturnType<typeof horasReais>[] = [];
  let totalFotos = 0;
  const atividades = os.atividades.map((a) => {
    nomesTecnicosAtividade(a).forEach((n) => tecnicos.add(n));
    const fotos = a.respostas.filter((r) => ehFoto(r.arquivoUrl, r.campo.tipo)).length + (fotosDaAtividade.get(a.id) ?? 0);
    totalFotos += fotos;
    const respostasPreenchidas = a.respostas.filter((r) => (r.resposta ?? "").trim()).length;
    const base = (a.observacao || a.resumo || "").trim();
    const primeira = a.respostas.find((r) => (r.resposta ?? "").trim());
    const resumo = base ? base.slice(0, 150) : primeira ? `${primeira.campo.label}: ${primeira.resposta}`.slice(0, 150) : "";
    // DOC-32/41 (QA 07/12): quando foi feita e quanto tempo levou, pelo app; nunca a criação nem a duração planejada
    const h = horasReais(a);
    horasDe.push(h);
    return {
      id: a.id, titulo: a.titulo, status: a.status, quando: textoQuandoFeita(h), tempoMin: h.duracaoMin,
      tipoOsNome: a.tipoOs?.nome ?? null, tipoOsCor: a.tipoOs?.cor ?? null, tecnicoNome: textoTecnicosAtividade(a),
      resumo, fotos, respostas: respostasPreenchidas, foraDaFaixa: foraDaFaixa.get(a.id) ?? 0, linkRelatorio: linkRelatorioAtividade(a),
    };
  });


  const rt = await revisaoRtDaOs(id, empresaId);
  const souEle = rt?.situacao === "PENDENTE" && rt.osConcluida && !!rt.rt && (await tecnicoDaSessao(session))?.id === rt.rt.id;

  return NextResponse.json({
    revisaoRt: rt && { situacao: rt.situacao, texto: textoDaRevisao(rt), assinar: souEle },
    // O valor do relatório é da cobrança: só para quem vê a aba Cobrança
    relatorios: veCobrancaDaOs(session.user!) ? os.relatorios : os.relatorios.map((r) => ({ ...r, valorFinanceiro: null })),
    resumo: {
      statusOs: os.status,
      totalAtividades: os.atividades.length,
      totalTecnicos: tecnicos.size,
      totalFotos,
      totalEquipamentos: equipamentos,
      periodo: textoPeriodoExecucao(horasDe),
      atividades,
    },
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId },
    select: { id: true, contratoId: true },
  });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });

  const parsed = relatorioSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo.", detalhes: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;

  // Número pelo contador da empresa (rótulo = ano de referência), sob trava, na transação do INSERT
  const relatorio = await comNumero(empresaId, "relatorio_os", async (numero, tx) => tx.relatorioOs.create({
    data: {
      empresaId,
      ordemServicoId: id,
      contratoId: os.contratoId,
      numero,
      tipo: data.tipo,
      mesReferencia: data.mesReferencia,
      anoReferencia: data.anoReferencia,
      valorFinanceiro: data.valorFinanceiro ?? null,
      observacao: data.observacao ?? null,
      status: "RASCUNHO",
      tokenPublico: crypto.randomUUID(),
      modeloAplicado: await aplicadoParaNovo(id, empresaId, tx),
    },
  }));

  return NextResponse.json(relatorio, { status: 201 });
}
