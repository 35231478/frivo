import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { gerarXlsx } from "@/lib/folha/planilha";
import { XLSX, anexo } from "@/lib/importacao/rotas";
import { formatarData } from "@/lib/utils";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { linhasDaPlanilha, nomeDoArquivo, type PreenchimentoPlanilha } from "@/lib/formularios/exportacao";

type Params = { params: Promise<{ id: string }> };

/**
 * Exportar para Excel (padrão do Field): as respostas do formulário, uma linha por preenchimento (OS + equipamento)
 * e uma coluna por pergunta. A pergunta que mudou depois de respondida aparece também na versão anterior.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const form = await prisma.formularioTemplate.findFirst({
    where: { id, empresaId },
    select: { nome: true, campos: { orderBy: [{ ordem: "asc" }, { id: "asc" }], select: { id: true, label: true, tipo: true, ativo: true } } },
  });
  if (!form) return NextResponse.json({ erro: "Formulário não encontrado. Atualize a página." }, { status: 404 });

  const respostas = await prisma.respostaFormularioEquipamento.findMany({
    where: { empresaId, formularioId: id },
    orderBy: { respondidoEm: "desc" },
    take: 50_000,
    select: {
      atividadeId: true, equipamentoId: true, campoId: true, resposta: true, arquivoUrl: true, respondidoEm: true,
      equipamento: { select: { nome: true, marca: true, modelo: true, capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } } } },
      respondidoPor: { select: { nome: true } },
      atividade: { select: { ordemServico: { select: { numero: true, cliente: { select: { nome: true } } } } } },
    },
  });

  const porSessao = new Map<string, PreenchimentoPlanilha>();
  const respondidos = new Set<string>();
  for (const r of respostas) {
    const k = `${r.atividadeId}|${r.equipamentoId}`;
    let p = porSessao.get(k);
    if (!p) {
      // a lista vem da mais recente: a 1ª resposta da sessão dá a data e o técnico
      p = {
        os: r.atividade.ordemServico.numero, cliente: r.atividade.ordemServico.cliente?.nome ?? "",
        equipamento: nomeDoEquipamento(r.equipamento), tecnico: r.respondidoPor?.nome ?? "",
        respondidoEm: formatarData(r.respondidoEm, "dd/MM/yyyy HH:mm"), respostas: new Map(),
      };
      porSessao.set(k, p);
    }
    p.respostas.set(r.campoId, { resposta: r.resposta, arquivoUrl: r.arquivoUrl });
    respondidos.add(r.campoId);
  }

  // as perguntas de hoje e, depois delas, as versões anteriores que têm resposta
  const colunas = [
    ...form.campos.filter((c) => c.ativo),
    ...form.campos.filter((c) => !c.ativo && respondidos.has(c.id)).map((c) => ({ ...c, label: `${c.label} (versão anterior)` })),
  ];
  const linhas = linhasDaPlanilha(colunas, [...porSessao.values()]);
  const xlsx = gerarXlsx([{ nome: "Respostas", linhas, larguras: [12, 28, 28, 22, 18, ...colunas.map(() => 28)] }]);
  return anexo(new Uint8Array(xlsx), XLSX, nomeDoArquivo(form.nome, "xlsx"));
}
