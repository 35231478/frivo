/**
 * O "Editar" de várias contas (Ações em lote de Contas a receber e a pagar, e a Competência, que junta as duas), como no Conta Azul: cada conta passa pela
 * gravação do Editar dela (PUT com SÓ os campos preenchidos), então valem as mesmas travas, permissões e histórico.
 * O que não gravou volta com o motivo do servidor.
 */
import { resumoLote, soOMotivo, type TipoLista } from "@/lib/financeiro/acoes-lote";

export interface CamposEditarLote { pessoaId: string; competencia: string; categoriaId: string; centroCustoId: string; observacao: string }
export interface ResultadoEditarLote {
  feitas: { id: string; numero: string }[];
  /** As contas em que algo não gravou (nada, ou só o anexo), com o motivo */
  ignoradas: { id: string; numero: string; motivo: string }[];
  /** Alguma conta mudou: a lista relê */
  mudou: boolean;
}

/** Quantas contas gravam ao mesmo tempo */
const JUNTAS = 4;

/** O corpo do PUT: só o que foi preenchido */
export function camposDoEditarLote(tipo: TipoLista, f: CamposEditarLote): Record<string, string | null> {
  const c: Record<string, string | null> = {};
  if (f.pessoaId && tipo === "receber") c.clienteId = f.pessoaId;
  // Com `tecnicoId`, o servidor confere a trava da conta da nota, do reembolso e da comissão, como no Editar comum
  if (f.pessoaId && tipo === "pagar") { c.fornecedorId = f.pessoaId; c.tecnicoId = null; }
  if (f.competencia) c.dataCompetencia = f.competencia;
  if (f.categoriaId) c.categoriaId = f.categoriaId;
  if (f.centroCustoId) c.centroCustoId = f.centroCustoId;
  if (f.observacao.trim()) c.observacao = f.observacao.trim();
  return c;
}

export async function editarContas(tipo: TipoLista, contas: readonly { id: string; numero: string }[], f: CamposEditarLote, arquivos: readonly File[], aoAndar?: (feitas: number) => void): Promise<ResultadoEditarLote> {
  const campos = camposDoEditarLote(tipo, f);
  const rota = `/api/contas-${tipo}`;
  /** null = gravou */
  const pedir = async (url: string, init: RequestInit): Promise<string | null> => {
    try {
      const r = await fetch(url, init);
      if (r.ok) return null;
      const j = await r.json().catch(() => ({}));
      return j.erro ?? "Não foi possível salvar. Tente de novo.";
    } catch { return "Sem conexão. Tente de novo."; }
  };
  const saida: ({ motivo: string | null; mudou: boolean })[] = [];
  let proxima = 0, prontas = 0;
  const trabalhar = async () => {
    while (proxima < contas.length) {
      const i = proxima++;
      const id = contas[i].id;
      let motivo = Object.keys(campos).length
        ? await pedir(`${rota}/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(campos) }) : null;
      let mudou = !motivo && Object.keys(campos).length > 0;
      // A conta que recusou a mudança não recebe o arquivo: ela fica como estava
      for (const a of motivo ? [] : arquivos) {
        const corpo = new FormData();
        corpo.append("arquivo", a);
        const erro = await pedir(`${rota}/${id}/anexos`, { method: "POST", body: corpo });
        if (erro) motivo = `Anexo “${a.name}”: ${erro}`; else mudou = true;
      }
      saida[i] = { motivo, mudou };
      aoAndar?.(++prontas);
    }
  };
  await Promise.all(Array.from({ length: Math.min(JUNTAS, contas.length) }, trabalhar));
  const linha = (i: number) => ({ id: contas[i].id, numero: contas[i].numero });
  return {
    feitas: saida.flatMap((s, i) => (s.motivo ? [] : [linha(i)])),
    ignoradas: saida.flatMap((s, i) => (s.motivo ? [{ ...linha(i), motivo: s.motivo }] : [])),
    mudou: saida.some((s) => s.mudou),
  };
}

/** As contas de um lado. A Competência manda os dois; Contas a receber e a pagar, só o delas */
export interface ParteEditarLote { tipo: TipoLista; contas: readonly { id: string; numero: string }[] }

/** Cada lado com os campos dele; o lado em que nada foi preenchido fica fora (e não conta como editado) */
export async function editarPartes(partes: readonly ParteEditarLote[], campos: Record<TipoLista, CamposEditarLote>, arquivos: readonly File[], aoAndar?: (feitas: number) => void): Promise<ResultadoEditarLote> {
  const saida: ResultadoEditarLote = { feitas: [], ignoradas: [], mudou: false };
  let antes = 0;
  for (const p of partesComMudanca(partes, campos, arquivos.length)) {
    const r = await editarContas(p.tipo, p.contas, campos[p.tipo], arquivos, (n) => aoAndar?.(antes + n));
    antes += p.contas.length;
    saida.feitas.push(...r.feitas);
    saida.ignoradas.push(...r.ignoradas);
    saida.mudou ||= r.mudou;
  }
  return saida;
}
export const partesComMudanca = (partes: readonly ParteEditarLote[], campos: Record<TipoLista, CamposEditarLote>, arquivos: number) =>
  partes.filter((p) => p.contas.length && (arquivos || Object.keys(camposDoEditarLote(p.tipo, campos[p.tipo])).length));

/** O aviso do canto depois do Editar em lote (sem janela para fechar): quantas mudaram e quantas ficaram com aviso, e por quê */
export function avisoDoEditarLote(r: ResultadoEditarLote): { texto: string; tipo: "sucesso" | "info"; temIgnoradas: boolean } {
  const n = r.feitas.length, i = r.ignoradas.length;
  const { porMotivo } = resumoLote(r.ignoradas.map((x) => ({ ...x, saldo: 0 })));
  const editadas = n ? `${n} ${n === 1 ? "conta editada" : "contas editadas"}.` : "Nenhuma conta editada.";
  return { texto: i ? `${editadas}\n${i} com aviso: ${porMotivo.map((m) => `${m.n > 1 ? `${m.n} × ` : ""}${soOMotivo(m.motivo)}`).join(" · ")}.` : editadas, tipo: n ? "sucesso" : "info", temIgnoradas: i > 0 };
}
