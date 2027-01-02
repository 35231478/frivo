/**
 * D-81: o escritório passou a exigir formulário, fotos, material ou resumo com a visita já no celular. Vale a regra do
 * checklist (lib/execucao/checklist-mudou): o que o técnico viu. Estas configurações não guardam a hora em que mudaram;
 * por isso o aparelho diz, junto da conclusão, o que ele cobrou. O servidor só tira o que entrou depois: o que o aparelho
 * já cobrava continua obrigatório, e o que ficou sem preencher vai para o histórico da OS. Versão anterior do app (sem
 * esta lista): vale a exigência de hoje, como antes.
 */
import { z } from "zod";
import type { CampoExecucao, FormularioDaAtividade } from "@/lib/execucao/pendencias";
import { regraDeFotos, type FotosMinimas } from "@/lib/tecnico/fotos-minimas";
import { modoMateriais, previstoAoConcluir, previstosQueTravam } from "@/lib/tecnico/materiais-concluir";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const lado = z.number().int().min(0).max(100);
export const exigenciasVistasSchema = z.object({
  /** O resumo da conclusão era obrigatório */
  resumo: z.boolean().optional(),
  /** O passo Materiais pedia resposta */
  materiais: z.boolean(),
  /** As fotos mínimas por equipamento; null = sem mínimo */
  fotos: z.object({ antes: lado, depois: lado }).strict().nullable(),
  /** As perguntas obrigatórias dos formulários cobradas neste momento */
  campos: z.array(z.string().max(60)).max(5000),
}).strict();
export type ExigenciasVistas = z.infer<typeof exigenciasVistasSchema>;

const obrigatorios = (campos: readonly Pick<CampoExecucao, "id" | "ativo" | "obrigatorio">[]) => campos.filter((c) => c.ativo && c.obrigatorio !== false).map((c) => c.id);

/** O que o aparelho cobra para concluir (ou encerrar sem concluir) com o retrato que tem guardado */
export function exigenciasVistas(r: RetratoAtividade, tipo: "concluir" | "naoConcluida", resumo?: boolean): ExigenciasVistas {
  const { atividade: { tipoOs }, equipamentos, formulariosAtividade } = r.execucao;
  const concluir = tipo === "concluir";
  const daVisita = (f: Pick<FormularioDaAtividade, "obrigatorioIniciar" | "obrigatorioConcluir" | "obrigatorioImpedir">) => (concluir ? f.obrigatorioConcluir || f.obrigatorioIniciar : f.obrigatorioImpedir);
  // Qualquer equipamento pode ser atendido: com material previsto para algum, o passo já era cobrado
  const previstos = previstoAoConcluir(r.materialPadrao, equipamentos.map((e) => ({ id: e.equipamento.id, titulo: e.equipamento.titulo, feito: true }))).length;
  return {
    ...(resumo !== undefined && { resumo }),
    materiais: modoMateriais(tipoOs) === "OBRIGATORIO" || previstosQueTravam(tipoOs, previstos) > 0,
    fotos: regraDeFotos(tipoOs),
    campos: [...new Set([
      ...(formulariosAtividade ?? []).filter(daVisita).flatMap((f) => obrigatorios(f.campos)),
      ...(concluir ? equipamentos.flatMap((e) => (e.formulario?.obrigatorioConcluir ? obrigatorios(e.formulario.campos) : [])) : []),
    ])],
  };
}

/** O mínimo que o técnico conhecia, sem passar do de hoje (o que o escritório diminuiu vale para todos) */
export function fotosDoQueViu(hoje: FotosMinimas | null, vistas: FotosMinimas | null): FotosMinimas | null {
  if (!hoje || !vistas) return null;
  const r = { antes: Math.min(hoje.antes, vistas.antes), depois: Math.min(hoje.depois, vistas.depois) };
  return r.antes || r.depois ? r : null;
}

/** A pergunta que não era cobrada quando a visita desceu deixa de ser obrigatória para esta conclusão */
export const soOsVistos = <F extends { campos: CampoExecucao[] }>(f: F, vistos: ReadonlySet<string>): F =>
  ({ ...f, campos: f.campos.map((c) => (c.obrigatorio === false || vistos.has(c.id) ? c : { ...c, obrigatorio: false })) });
