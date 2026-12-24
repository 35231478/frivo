import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ambienteEquipamento, nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { SITUACOES_EQUIPAMENTO, situacaoValida } from "@/lib/relatorio-os/situacao";
import { MAX_METODO_HIGIENIZACAO, MAX_TEXTO_HIGIENIZACAO, higienizacaoSalva, modeloDoTipo, produtoUsadoDosMateriais } from "@/lib/relatorio-os/modelos";
import { MAX_TEXTO_RELATORIO, correcaoDoTexto } from "@/lib/relatorio-os/texto-atividade";
import { carregarAtividade } from "@/lib/relatorio-server";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

/** Os textos curtos (nome, função, produto) e os longos (conclusão, método) */
const MAX_CURTO = 120, MAX_LONGO = 2000;
const texto = (max: number) => z.string().max(max).nullable().optional()
  .transform((v) => (v === undefined ? undefined : (v ?? "").trim() || null));

const corpoSchema = z.object({
  acompanhanteNome: texto(MAX_CURTO),
  acompanhanteFuncao: texto(MAX_CURTO),
  relatorioConclusao: texto(MAX_LONGO),
  relatorioProximoPasso: texto(MAX_LONGO),
  higienizacaoProduto: texto(MAX_TEXTO_HIGIENIZACAO),
  higienizacaoFabricante: texto(MAX_TEXTO_HIGIENIZACAO),
  higienizacaoRegistro: texto(MAX_TEXTO_HIGIENIZACAO),
  higienizacaoMetodo: texto(MAX_METODO_HIGIENIZACAO),
  /** O texto do técnico corrigido ("Revisar e enviar"). Vazio ou igual ao original: volta a valer o original */
  relatorioTexto: texto(MAX_TEXTO_RELATORIO),
  equipamentos: z.array(z.object({
    equipamentoId: z.string().min(1),
    situacao: z.enum(SITUACOES_EQUIPAMENTO as [string, ...string[]]).nullable(),
    necessidade: texto(MAX_LONGO),
  }).strict()).max(500).optional(),
}).strict();

const SELECT_CONTEUDO = {
  id: true, acompanhanteNome: true, acompanhanteFuncao: true, relatorioConclusao: true, relatorioProximoPasso: true,
  higienizacaoProduto: true, higienizacaoFabricante: true, higienizacaoRegistro: true, higienizacaoMetodo: true,
  // o texto do técnico: o original (nunca muda) e a correção do escritório, com quem e quando
  observacao: true, relatorioTexto: true, relatorioTextoPor: true, relatorioTextoEm: true,
  tipoOs: { select: { nome: true, modeloRelatorio: true } },
  equipamentos: {
    select: {
      equipamentoId: true, situacao: true, necessidade: true,
      equipamento: { select: { nome: true, marca: true, modelo: true, capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } }, localizacao: true, setor: true } },
    },
    orderBy: { criadoEm: "asc" as const },
  },
} as const;

/** A atividade DESTA OS e desta empresa (a de outra empresa: a mesma 404 da inexistente) */
const daEmpresa = (empresaId: string, ordemServicoId: string, atividadeId: string) =>
  prisma.atividadeOs.findFirst({ where: { id: atividadeId, ordemServicoId, empresaId }, select: SELECT_CONTEUDO });

async function resposta(empresaId: string, a: NonNullable<Awaited<ReturnType<typeof daEmpresa>>>) {
  const [cfg, lancados, automatica] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { relatorioHigienizacao: true } }),
    // A17: os produtos lançados nesta atividade (o "Produto usado" sai dos que têm registro)
    prisma.atividadeMaterial.findMany({
      where: { empresaId, atividadeId: a.id, removidoEm: null, produtoId: { not: null } }, orderBy: { criadoEm: "asc" },
      select: { produto: { select: { nome: true, fabricante: true, registro: true } } },
    }),
    // R13: a conclusão e o próximo passo automáticos, das situações: o MESMO conteúdo do relatório que o cliente
    // recebe (as fotos por referência: nenhum arquivo é lido). O token não sai na resposta
    prisma.atividadeOs.findFirst({ where: { id: a.id, empresaId }, select: { tokenRelatorio: true } })
      .then((t) => (t ? carregarAtividade(a.id, t.tokenRelatorio, { fotos: "referencia" }) : null))
      .then((r) => r?.conteudo.conclusaoAutomatica ?? null),
  ]);
  const { equipamentos, tipoOs, ...campos } = a;
  return {
    ...campos,
    modelo: modeloDoTipo(tipoOs?.modeloRelatorio)?.id ?? null,
    higienizacaoPadrao: higienizacaoSalva(cfg?.relatorioHigienizacao),
    higienizacaoDosMateriais: produtoUsadoDosMateriais(lancados.flatMap((l) => (l.produto ? [l.produto] : []))),
    conclusaoAutomatica: automatica,
    equipamentos: equipamentos.map((e) => {
      const local = ambienteEquipamento(e.equipamento);
      return {
        equipamentoId: e.equipamentoId, titulo: nomeDoEquipamento(e.equipamento),
        ambiente: [local.principal, local.complemento].filter(Boolean).join(" · ") || null,
        situacao: situacaoValida(e.situacao), necessidade: e.necessidade,
      };
    }),
  };
}

/**
 * R4 (teste de campo 05/12): o que o ESCRITÓRIO escreve ou corrige no relatório da atividade (aba Relatórios da OS):
 * quem acompanhou no local, a situação e o que precisa de cada equipamento atendido, a higienização (produto,
 * fabricante, registro, método), a conclusão e o próximo passo. E, no "Revisar e enviar", o texto do técnico
 * corrigido (o original fica guardado). Ler pede "ver OS"; gravar pede "editar OS".
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;
  const a = await daEmpresa(empresaId, id, atividadeId);
  if (!a) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(await resposta(empresaId, a));
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;

  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { equipamentos, relatorioTexto, ...campos } = lido.data;

  const atual = await daEmpresa(empresaId, id, atividadeId);
  if (!atual) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  // Só os equipamentos ATENDIDOS nesta atividade (outro id: recusa, nada grava)
  const atendidos = new Set(atual.equipamentos.map((e) => e.equipamentoId));
  if (equipamentos?.some((e) => !atendidos.has(e.equipamentoId)))
    return NextResponse.json({ erro: "Equipamento fora desta atividade." }, { status: 400 });

  const dados: Record<string, unknown> = Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== undefined));
  // O texto do técnico: o original (observacao) nunca muda; a correção fica ao lado, com quem e quando. Sem mudança
  // no texto, nada grava (nem troca o "quem corrigiu")
  if (relatorioTexto !== undefined) {
    const correcao = correcaoDoTexto(atual.observacao, relatorioTexto);
    if (correcao !== (atual.relatorioTexto ?? null)) {
      Object.assign(dados, correcao
        ? { relatorioTexto: correcao, relatorioTextoPor: guard.session.user!.name ?? null, relatorioTextoEm: new Date() }
        : { relatorioTexto: null, relatorioTextoPor: null, relatorioTextoEm: null });
    }
  }
  await prisma.$transaction([
    ...(Object.keys(dados).length ? [prisma.atividadeOs.updateMany({ where: { id: atividadeId, ordemServicoId: id, empresaId }, data: dados })] : []),
    ...(equipamentos ?? []).map((e) => prisma.atividadeEquipamento.updateMany({
      where: { atividadeId, equipamentoId: e.equipamentoId, atividade: { empresaId } },
      data: { situacao: e.situacao, ...(e.necessidade !== undefined && { necessidade: e.necessidade }) },
    })),
  ]);
  const depois = await daEmpresa(empresaId, id, atividadeId);
  return NextResponse.json(await resposta(empresaId, depois!));
}
