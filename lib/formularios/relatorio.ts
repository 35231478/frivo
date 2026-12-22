/**
 * Formulários, modelo único: como o relatório único lê os formulários preenchidos de uma OS (combinado com a sessão
 * do relatório). Entrega `FormularioLido[]` (lib/relatorio-os/formulario-lido.ts):
 *  - com a cópia feita para a empresa, de formulario_preenchimentos / formulario_respostas (ref `fr:<id>`);
 *    sem ela, das tabelas de hoje (atividade_respostas, ref `ra:`; respostas_formulario_equipamento, ref `re:`);
 *  - só o formulário configurável: o checklist de equipamento continua lido pelo caminho dele até a troca dele;
 *  - só as respostas preenchidas, na ordem das perguntas; rótulo = texto da pergunta na hora da resposta;
 *  - formulário Interno não entra; o card marcado Privado na OS também não (mesmas chaves de lib/relatorio-os/privados);
 *  - toda consulta filtra pela empresa.
 * A troca do relatório para esta função é da sessão do relatório; os arquivos de lib/relatorio-os não mudam aqui.
 */
import { prisma } from "@/lib/prisma";
import type { CampoLido, FormularioLido } from "@/lib/relatorio-os/formulario-lido";
import { refFoto } from "@/lib/relatorio-os/foto-link";
import { chavesPrivadas } from "@/lib/relatorio-os/privados-server";
import { chaveChecklist, chaveFormularioAtividade, chaveFormularioEquipamento } from "@/lib/os/ficha/formularios-field";
import { modeloNovoAtivo, SO_FORMULARIO } from "@/lib/formularios/modelo-novo";

export const refRespostaFormulario = (id: string) => `fr:${id}`;

export interface PreenchimentoParaLer {
  atividadeId: string | null;
  equipamentoId: string | null;
  formularioId: string;
  formulario: { nome: string; visibilidade: string; origemLegado?: string | null };
  respostas: {
    id: string; valor: string | null; arquivos: unknown; textoPergunta: string | null; ref?: string;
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
        valor: r.valor?.trim() ? r.valor : null, arquivoUrl: urlDoArquivo(r.arquivos), ref: r.ref ?? refRespostaFormulario(r.id),
      }))
      .filter((c) => c.valor !== null || c.arquivoUrl !== null);
    if (campos.length) lidos.push({ nome: p.formulario.nome, atividadeId: p.atividadeId, equipamentoId: p.equipamentoId, campos });
  }
  // Mesma ordem pelos dois caminhos: por atividade; o formulário da atividade antes dos de equipamento
  return lidos.sort((a, b) => a.atividadeId.localeCompare(b.atividadeId)
    || Number(!!a.equipamentoId) - Number(!!b.equipamentoId) || (a.equipamentoId ?? "").localeCompare(b.equipamentoId ?? ""));
}

/** Os formulários preenchidos da OS, no formato do relatório. OS de outra empresa: lista vazia. */
export async function formulariosLidosDaOs(osId: string, empresaId: string): Promise<FormularioLido[]> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { ordemServicoId: osId, empresaId, ordemServico: { empresaId } }, select: { id: true },
  });
  if (!atividades.length) return [];
  const ids = atividades.map((a) => a.id);
  const [preenchimentos, privadas] = await Promise.all([
    (await modeloNovoAtivo(empresaId)) ? doModeloNovo(empresaId, ids) : dasTabelasDeHoje(empresaId, ids),
    chavesPrivadas(osId, empresaId),
  ]);
  return lerPreenchimentos(preenchimentos, privadas);
}

const CAMPO = { select: { label: true, tipo: true, ordem: true } } as const;
const FORM = { select: { nome: true, visibilidade: true } } as const;

async function doModeloNovo(empresaId: string, atividadeIds: string[]): Promise<PreenchimentoParaLer[]> {
  return prisma.formularioPreenchimento.findMany({
    where: { empresaId, atividadeId: { in: atividadeIds }, formulario: { empresaId, ...SO_FORMULARIO } },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: {
      atividadeId: true, equipamentoId: true, formularioId: true,
      formulario: { select: { nome: true, visibilidade: true, origemLegado: true } },
      respostas: { select: { id: true, valor: true, arquivos: true, textoPergunta: true, campo: CAMPO } },
    },
  });
}

/** Sem a cópia: as respostas de hoje, agrupadas como preenchimentos (formulário da atividade primeiro) */
async function dasTabelasDeHoje(empresaId: string, atividadeIds: string[]): Promise<PreenchimentoParaLer[]> {
  const [daAtividade, porEquipamento] = await Promise.all([
    prisma.atividadeResposta.findMany({
      where: { atividadeId: { in: atividadeIds }, formulario: { empresaId } },
      select: { id: true, atividadeId: true, formularioId: true, resposta: true, arquivoUrl: true, campo: CAMPO, formulario: FORM },
    }),
    prisma.respostaFormularioEquipamento.findMany({
      where: { empresaId, atividadeId: { in: atividadeIds }, formulario: { empresaId } },
      orderBy: [{ respondidoEm: "asc" }, { id: "asc" }],
      select: { id: true, atividadeId: true, equipamentoId: true, formularioId: true, resposta: true, arquivoUrl: true, campo: CAMPO, formulario: FORM },
    }),
  ]);
  const grupos = new Map<string, PreenchimentoParaLer>();
  const juntar = (r: (typeof daAtividade)[number] & { equipamentoId?: string }, origem: "ra" | "re") => {
    const equipamentoId = r.equipamentoId ?? null;
    const chave = `${r.atividadeId}|${equipamentoId ?? ""}|${r.formularioId}`;
    const p: PreenchimentoParaLer = grupos.get(chave)
      ?? { atividadeId: r.atividadeId, equipamentoId, formularioId: r.formularioId, formulario: r.formulario, respostas: [] };
    p.respostas.push({
      id: r.id, valor: r.resposta, arquivos: r.arquivoUrl ? [{ url: r.arquivoUrl }] : null, textoPergunta: null,
      ref: refFoto(origem, r.id), campo: r.campo,
    });
    grupos.set(chave, p);
  };
  daAtividade.forEach((r) => juntar(r, "ra"));
  porEquipamento.forEach((r) => juntar(r, "re"));
  return [...grupos.values()];
}
