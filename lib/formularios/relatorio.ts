/**
 * Formulários, modelo único: como o relatório único lê os formulários preenchidos de uma OS (combinado com a sessão
 * do relatório). Entrega `FormularioLido[]` (lib/relatorio-os/formulario-lido.ts) a partir de
 * formulario_preenchimentos / formulario_respostas:
 *  - só as respostas preenchidas, na ordem das perguntas;
 *  - o rótulo é o texto da pergunta na hora da resposta (a pergunta pode ter mudado depois);
 *  - formulário Interno não entra; o card marcado Privado na OS também não (mesmas chaves de lib/relatorio-os/privados);
 *  - toda consulta filtra pela empresa; `ref = fr:<id da resposta>` (a rota da foto serve por ele).
 * A troca do relatório para esta função é da sessão do relatório; os arquivos de lib/relatorio-os não mudam aqui.
 */
import { prisma } from "@/lib/prisma";
import type { CampoLido, FormularioLido } from "@/lib/relatorio-os/formulario-lido";
import { chavesPrivadas } from "@/lib/relatorio-os/privados-server";
import { chaveChecklist, chaveFormularioAtividade, chaveFormularioEquipamento } from "@/lib/os/ficha/formularios-field";

export const refRespostaFormulario = (id: string) => `fr:${id}`;

export interface PreenchimentoParaLer {
  atividadeId: string | null;
  equipamentoId: string | null;
  formularioId: string;
  formulario: { nome: string; visibilidade: string; origemLegado?: string | null };
  respostas: {
    id: string; valor: string | null; arquivos: unknown; textoPergunta: string | null;
    campo: { label: string; tipo: string; ordem: number };
  }[];
}

/** A primeira imagem ou arquivo da resposta ([{ url }]); a foto copiada do checklist ([{ fotoAtendimentoId }]) não tem url aqui */
export function urlDoArquivo(arquivos: unknown): string | null {
  if (!Array.isArray(arquivos)) return null;
  for (const a of arquivos) if (a && typeof a === "object" && typeof (a as { url?: unknown }).url === "string") return (a as { url: string }).url;
  return null;
}

/** A chave do card na aba Formulários da OS (o Privado é gravado por ela) */
export function chaveDoCard(p: Pick<PreenchimentoParaLer, "atividadeId" | "equipamentoId" | "formularioId" | "formulario">): string | null {
  if (!p.atividadeId) return null;
  if (!p.equipamentoId) return chaveFormularioAtividade(p.atividadeId, p.formularioId);
  // o checklist copiado do legado continua no card "Checklist" do equipamento
  if (p.formulario.origemLegado?.startsWith("checklist_")) return chaveChecklist(p.atividadeId, p.equipamentoId);
  return chaveFormularioEquipamento(p.atividadeId, p.equipamentoId, p.formularioId);
}

/** Regra pura: preenchimentos → formulários lidos */
export function lerPreenchimentos(preenchimentos: readonly PreenchimentoParaLer[], privadas: ReadonlySet<string>): FormularioLido[] {
  const lidos: FormularioLido[] = [];
  for (const p of preenchimentos) {
    if (!p.atividadeId || p.formulario.visibilidade === "INTERNO") continue;
    const chave = chaveDoCard(p);
    if (chave && privadas.has(chave)) continue;
    const campos: CampoLido[] = [...p.respostas]
      .sort((a, b) => a.campo.ordem - b.campo.ordem)
      .map((r) => ({
        rotulo: r.textoPergunta?.trim() || r.campo.label, tipo: r.campo.tipo, ordem: r.campo.ordem,
        valor: r.valor?.trim() ? r.valor : null, arquivoUrl: urlDoArquivo(r.arquivos), ref: refRespostaFormulario(r.id),
      }))
      .filter((c) => c.valor !== null || c.arquivoUrl !== null);
    if (campos.length) lidos.push({ nome: p.formulario.nome, atividadeId: p.atividadeId, equipamentoId: p.equipamentoId, campos });
  }
  return lidos;
}

/** Os formulários preenchidos da OS, no formato do relatório. OS de outra empresa: lista vazia. */
export async function formulariosLidosDaOs(osId: string, empresaId: string): Promise<FormularioLido[]> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, ordemServico: { empresaId } }, select: { id: true },
  });
  if (!atividades.length) return [];
  const [preenchimentos, privadas] = await Promise.all([
    prisma.formularioPreenchimento.findMany({
      where: { empresaId, atividadeId: { in: atividades.map((a) => a.id) } },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: {
        atividadeId: true, equipamentoId: true, formularioId: true,
        formulario: { select: { nome: true, visibilidade: true, origemLegado: true } },
        respostas: {
          select: { id: true, valor: true, arquivos: true, textoPergunta: true, campo: { select: { label: true, tipo: true, ordem: true } } },
        },
      },
    }),
    chavesPrivadas(osId, empresaId),
  ]);
  return lerPreenchimentos(preenchimentos, privadas);
}
