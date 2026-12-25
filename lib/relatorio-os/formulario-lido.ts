/**
 * Como o relatório lê um formulário preenchido (relatório único, passo a2).
 *
 * O relatório não lê mais as tabelas de resposta direto: lê `FormularioLido`. Hoje um adaptador monta esse formato
 * a partir das respostas da atividade (`respostas`, formulário da atividade) e das do equipamento
 * (`respostasEquipamento`). O modelo unificado de formulários (no padrão do Field, sessão do PMOC) só precisa
 * entregar o mesmo formato, e o relatório continua igual.
 *
 * Regras (decisão do Edione, item 2 da jornada): o relatório mostra o que o formulário da empresa tem, campo por
 * campo, na ordem dos campos, sem regra especial para nenhum campo (nada de psi, A ou °C fixo aqui). Os
 * formulários marcados Privado já chegam fora (lib/relatorio-os/privados, na carga): não entram para ninguém.
 */
import type { FotoRelatorio, GrupoChecklist } from "@/lib/relatorio-os/dados";
import { desenhoDaAssinatura, nomeDaAssinatura } from "@/lib/formularios/assinatura-resposta";
import { valorSimNao } from "@/lib/formularios/perguntas";
import { refFoto } from "@/lib/relatorio-os/foto-link";

/** Um campo respondido. `arquivoUrl`: foto ou assinatura; `ref`: de onde veio a foto (a rota do link a serve) */
export interface CampoLido {
  rotulo: string;
  tipo: string;
  ordem: number;
  valor: string | null;
  arquivoUrl: string | null;
  ref?: string;
}

/** Um formulário preenchido numa visita (atividade), de um equipamento ou da atividade toda (`equipamentoId` null) */
export interface FormularioLido {
  nome: string;
  atividadeId: string;
  equipamentoId: string | null;
  campos: CampoLido[];
}

/** O que o banco devolve hoje (campos mínimos) */
type RespostaHoje = {
  id?: string; resposta: string | null; arquivoUrl: string | null;
  campo: { label: string; tipo: string; ordem?: number | null };
  formulario?: { nome: string } | null; formularioId?: string; equipamentoId?: string;
};

const NOME_SEM_FORMULARIO = "Checklist";

/**
 * Adaptador do modelo de hoje: as respostas de uma atividade viram formulários lidos, um por formulário (e por
 * equipamento, no formulário do equipamento). `origem`: "ra" = formulário da atividade, "re" = do equipamento.
 */
export function formulariosDasRespostas(atividadeId: string, respostas: RespostaHoje[], origem: "ra" | "re"): FormularioLido[] {
  const porChave = new Map<string, FormularioLido>();
  for (const r of respostas) {
    const nome = r.formulario?.nome ?? NOME_SEM_FORMULARIO;
    const equipamentoId = origem === "re" ? r.equipamentoId ?? null : null;
    const chave = `${equipamentoId ?? ""}|${r.formularioId ?? nome}`;
    const f = porChave.get(chave) ?? { nome, atividadeId, equipamentoId, campos: [] };
    f.campos.push({
      rotulo: r.campo.label, tipo: r.campo.tipo, ordem: r.campo.ordem ?? 0, valor: r.resposta, arquivoUrl: r.arquivoUrl,
      ...(r.id && { ref: refFoto(origem, r.id) }),
    });
    porChave.set(chave, f);
  }
  return [...porChave.values()];
}

const ehImagem = (url: string | null) => !!url && /^data:image\//.test(url);
/** Campo de foto (ou um arquivo de imagem num campo que não é assinatura) */
export const campoEhFoto = (c: CampoLido) => !!c.arquivoUrl && (c.tipo === "FOTO" || (c.tipo !== "ASSINATURA" && ehImagem(c.arquivoUrl)));
const daAssinatura = (c: CampoLido) => ({ resposta: c.valor, arquivoUrl: c.arquivoUrl });
/** A assinatura desenhada; a resposta antiga, só com o nome, entra como texto na lista de perguntas */
export const campoEhAssinatura = (c: CampoLido) => c.tipo === "ASSINATURA" && !!desenhoDaAssinatura(daAssinatura(c));

/** Valor da resposta para leitura humana: Sim/Não/Atenção, data dd/mm/aaaa, lista "a, b". */
export function valorResposta(tipo: string, resposta: string | null): string {
  const v = (resposta ?? "").trim();
  if (tipo === "SIM_NAO") return valorSimNao(v);
  if (tipo === "DATA") { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v); if (m) return `${m[3]}/${m[2]}/${m[1]}`; }
  if (tipo === "MULTIPLA_ESCOLHA" && v.startsWith("[")) { try { const a = JSON.parse(v); if (Array.isArray(a)) return a.join(", "); } catch { /* texto */ } }
  return v;
}

/**
 * Os campos de texto (um grupo por formulário, na ordem dos campos). Foto e assinatura vão para as suas seções;
 * resposta em branco não entra. Formulários com o mesmo nome na mesma visita viram um grupo só.
 */
export function checklistDosFormularios(formularios: FormularioLido[], atividade: string): GrupoChecklist[] {
  const grupos = new Map<string, { formulario: string; atividade: string; campos: CampoLido[] }>();
  for (const f of formularios) for (const c of f.campos) {
    if (campoEhFoto(c) || c.tipo === "FOTO" || campoEhAssinatura(c) || !(c.valor ?? "").trim()) continue;
    const g = grupos.get(f.nome) ?? { formulario: f.nome, atividade, campos: [] };
    g.campos.push(c);
    grupos.set(f.nome, g);
  }
  return [...grupos.values()].map(({ campos, ...g }) => ({
    ...g,
    itens: campos.map((c, i) => ({ c, i })).sort((a, b) => a.c.ordem - b.c.ordem || a.i - b.i)
      .map(({ c }) => ({ label: c.rotulo, tipo: c.tipo, valor: valorResposta(c.tipo, c.valor) })),
  }));
}

/** As fotos dos formulários, com o nome do campo como legenda */
export const fotosDosFormularios = (formularios: FormularioLido[]): FotoRelatorio[] =>
  formularios.flatMap((f) => f.campos.filter(campoEhFoto).map((c) => ({ url: c.arquivoUrl!, legenda: c.rotulo, ...(c.ref && { ref: c.ref }) })));

/** As assinaturas colhidas nos formulários (rótulo = nome do campo), com o nome de quem assinou quando informado */
export const assinaturasDosFormularios = (formularios: FormularioLido[]) =>
  formularios.flatMap((f) => f.campos.filter(campoEhAssinatura).map((c) => ({ rotulo: c.rotulo, url: c.arquivoUrl!, nome: nomeDaAssinatura(daAssinatura(c)) })));
