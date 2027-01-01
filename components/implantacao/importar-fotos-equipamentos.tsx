"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Image as ImageIcon, Loader2, QrCode, Upload, type LucideIcon } from "lucide-react";
import { ACEITA_PLANILHA } from "@/lib/folha/aceita";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { NOME_FOTOS, ROTULO_SITUACAO_FOTO, TAMANHO_LOTE_FOTOS, type LinhaFoto, type SituacaoFoto } from "@/lib/importacao/fotos-equipamentos-regras";
import { NOME_ETIQUETAS, ROTULO_SITUACAO_ETIQUETA, TAMANHO_LOTE_ETIQUETAS, type LinhaEtiqueta, type SituacaoEtiqueta } from "@/lib/importacao/etiquetas-equipamentos-regras";
import { lugar, type LugarDaLinha } from "@/lib/importacao/planilha-equipamentos";

type Resultado = { linha: number; ok: boolean; erro?: string };
type Linha = LugarDaLinha & { situacao: string; motivo?: string; chave: string; equipamento?: string };
type Analise = { linhas: Linha[]; resumo: Record<string, number>; colunasIgnoradas: string[]; puladas: number; abasIgnoradas: string[] };
type Situacao = { id: string; rotulo: string; cor: string };

/** O que muda entre as duas planilhas; o resto do assistente é o mesmo */
interface Tipo {
  /** Nos data-* e no endereço da API (`/api/importacao/<id>-equipamentos`) */
  id: "fotos" | "etiquetas";
  titulo: string;
  um: string;
  varios: string;
  icone: LucideIcon;
  porLote: number;
  situacoes: Situacao[];
  gravando: string;
  dica: string;
  colunas: ReactNode;
  valor: (l: Linha) => string;
}
const situacoes = <S extends string>(rotulos: Record<S, string>, cores: Record<S, string>): Situacao[] => (Object.keys(cores) as S[]).map((id) => ({ id, rotulo: rotulos[id], cor: cores[id] }));

const FOTOS: Tipo = {
  id: "fotos", titulo: NOME_FOTOS.titulo, um: "foto", varios: "fotos", icone: ImageIcon, porLote: TAMANHO_LOTE_FOTOS, gravando: "Baixando e gravando as fotos…",
  situacoes: situacoes<SituacaoFoto>(ROTULO_SITUACAO_FOTO, { achado: "text-success-700", nao_achado: "text-ink-muted", repetido: "text-atencao-texto", link_erro: "text-atrasado-texto", sem_espaco: "text-atencao-texto" }),
  dica: "Cada imagem tem até 5 MB e entra no equipamento com o mesmo número de série ou patrimônio. Até 5 fotos por equipamento. A nova vira a capa e as antigas continuam. A planilha de equipamentos exportada do sistema anterior também serve.",
  colunas: <>Uma linha por foto: <strong>numero_serie</strong> (ou <strong>patrimonio</strong>) e <strong>url_foto</strong>, o link público da imagem.</>,
  valor: (l) => (l as LinhaFoto).url,
};
const ETIQUETAS: Tipo = {
  id: "etiquetas", titulo: NOME_ETIQUETAS.titulo, um: "etiqueta", varios: "etiquetas", icone: QrCode, porLote: TAMANHO_LOTE_ETIQUETAS, gravando: "Gravando as etiquetas…",
  situacoes: situacoes<SituacaoEtiqueta>(ROTULO_SITUACAO_ETIQUETA, { achado: "text-success-700", nao_achado: "text-ink-muted", repetido: "text-atencao-texto", ja_tem: "text-ink-muted", em_uso: "text-atencao-texto", invalido: "text-atrasado-texto" }),
  dica: "A etiqueta já colada passa a abrir o equipamento com o mesmo número de série ou patrimônio. O equipamento que já tem etiqueta fica como está. A planilha de equipamentos exportada do sistema anterior também serve.",
  colunas: <>Uma linha por etiqueta: <strong>numero_serie</strong> (ou <strong>patrimonio</strong>) e <strong>qr_code</strong>, o link ou o código da etiqueta.</>,
  valor: (l) => (l as LinhaEtiqueta).qr,
};

/**
 * Implantação › "Fotos dos equipamentos" e "Etiquetas QR dos equipamentos": modelo → planilha → PRÉVIA (cada linha numa
 * situação; nada baixado nem gravado) → gravar em LOTES, com o progresso (cada lote o servidor analisa de novo; todos
 * vão para a mesma importação, que se desfaz na lista de importações). Parar no meio guarda o que já foi feito; enviar
 * de novo a mesma planilha não duplica.
 */
type Props = { rotulo?: string; variante?: "primary" | "secondary"; onConcluido?: () => void };
export const ImportarFotosEquipamentos = (p: Props) => <Importar tipo={FOTOS} {...p} />;
export const ImportarEtiquetasEquipamentos = (p: Props) => <Importar tipo={ETIQUETAS} {...p} />;

function Importar({ tipo, rotulo = `Importar ${tipo.varios}`, variante = "secondary", onConcluido }: Props & { tipo: Tipo }) {
  const [aberto, setAberto] = useState(false);
  const roteador = useRouter();
  const gravou = useRef(false);
  const Icone = tipo.icone;
  // A tela recarrega ao fechar: antes, a etapa feita tira este botão do lugar e a janela com o resultado some junto
  function fechar() {
    setAberto(false);
    if (gravou.current) { gravou.current = false; roteador.refresh(); }
  }
  return (
    <>
      <Button type="button" variant={variante} onClick={() => setAberto(true)} className="shrink-0" data-acao={`importar-${tipo.id}-equipamentos`}>
        <Icone className="w-4 h-4" /> {rotulo}
      </Button>
      <Drawer aberto={aberto} onFechar={fechar} titulo={`Importar ${tipo.titulo[0].toLowerCase()}${tipo.titulo.slice(1)}`}>
        {aberto && <Assistente tipo={tipo} onConcluido={() => { gravou.current = true; onConcluido?.(); }} />}
      </Drawer>
    </>
  );
}

function Assistente({ tipo, onConcluido }: { tipo: Tipo; onConcluido: () => void }) {
  const api = `/api/importacao/${tipo.id}-equipamentos`;
  const situacao = new Map(tipo.situacoes.map((s) => [s.id, s]));
  const inputRef = useRef<HTMLInputElement>(null);
  const parar = useRef(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [analise, setAnalise] = useState<Analise | null>(null);
  const [etapa, setEtapa] = useState<"escolher" | "analisando" | "previa" | "gravando" | "feito">("escolher");
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState<string>("todas");
  const [feitas, setFeitas] = useState(0);
  const [resultados, setResultados] = useState<Resultado[]>([]);

  async function analisar(f: File) {
    setErro(""); setEtapa("analisando"); setAnalise(null);
    const fd = new FormData();
    fd.append("arquivo", f); fd.append("etapa", "previa");
    try {
      const r = await fetch(api, { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível ler a planilha. Tente de novo."); setEtapa("escolher"); return; }
      setAnalise(d.analise); setFiltro("todas"); setEtapa("previa");
    } catch {
      setErro("Sem conexão. Tente de novo."); setEtapa("escolher");
    }
  }

  function escolher(f: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!f) return;
    setArquivo(f); setResultados([]); setFeitas(0);
    void analisar(f);
  }

  async function gravar() {
    if (!arquivo || !analise) return;
    const linhas = analise.linhas.filter((l) => l.situacao === "achado").map((l) => l.linha);
    parar.current = false;
    setErro(""); setEtapa("gravando"); setFeitas(0); setResultados([]);
    let loteId = "";
    const todos: Resultado[] = [];
    for (let i = 0; i < linhas.length && !parar.current; i += tipo.porLote) {
      const pedaco = linhas.slice(i, i + tipo.porLote);
      const fd = new FormData();
      fd.append("arquivo", arquivo); fd.append("etapa", "gravar"); fd.append("linhas", JSON.stringify(pedaco)); fd.append("loteId", loteId);
      let r: Response | null = null;
      // Uma nova tentativa quando a conexão cai: o servidor não duplica o que já gravou
      for (let t = 0; t < 2 && !r; t++) { try { r = await fetch(api, { method: "POST", body: fd }); } catch { r = null; } }
      const d = await r?.json().catch(() => ({})) ?? {};
      if (!r?.ok) {
        todos.push(...pedaco.map((linha) => ({ linha, ok: false, erro: d.erro ?? "sem conexão" })));
        if (r && r.status < 500) { setErro(d.erro ?? "A importação parou."); break; }
      } else {
        loteId = d.loteId || loteId;
        todos.push(...(d.resultados as Resultado[]));
      }
      setResultados([...todos]); setFeitas(Math.min(linhas.length, i + pedaco.length));
    }
    setEtapa("feito");
    onConcluido();
  }

  const total = analise?.resumo.achado ?? 0;
  const ok = resultados.filter((r) => r.ok).length;
  const comErro = resultados.filter((r) => !r.ok);
  const porLinha = new Map(analise?.linhas.map((l) => [l.linha, l]) ?? []);
  const lista = analise?.linhas.filter((l) => filtro === "todas" || l.situacao === filtro) ?? [];

  const naLinha = (l: Linha) => (
    <>
      <span className={cn("block text-xs font-medium", situacao.get(l.situacao)?.cor)}>{situacao.get(l.situacao)?.rotulo}</span>
      {l.motivo && <span className="block text-xs text-ink-muted break-words">{l.motivo}</span>}
    </>
  );

  return (
    <div className="space-y-5" data-importacao={tipo.id}>
      <section className="card-padded space-y-3">
        <h2 className="card-title">1. Baixe o modelo <Dica rotulo={`Como as ${tipo.varios} entram`} texto={tipo.dica} /></h2>
        <p className="text-sm text-ink-muted">
          {tipo.colunas}
        </p>
        <div className="flex flex-wrap gap-2">
          <a href={`${api}/modelo?formato=xlsx`} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-acao={`baixar-modelo-${tipo.id}`}>
            <Download className="w-4 h-4" /> Modelo Excel (.xlsx)
          </a>
          <a href={`${api}/modelo?formato=csv`} className="btn-secondary inline-flex items-center gap-1.5 text-sm">
            <Download className="w-4 h-4" /> Modelo CSV
          </a>
        </div>
      </section>

      {etapa !== "gravando" && etapa !== "feito" && (
        <section className="card-padded space-y-3">
          <h2 className="card-title">2. Envie a planilha preenchida</h2>
          <input ref={inputRef} type="file" accept={ACEITA_PLANILHA}
            className="hidden" onChange={(e) => escolher(e.target.files?.[0])} data-campo={`arquivo-${tipo.id}`} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} disabled={etapa === "analisando"}>
              <Upload className="w-4 h-4" /> {arquivo ? "Trocar arquivo" : "Escolher arquivo"}
            </Button>
            {arquivo && <span className="flex items-center gap-1.5 text-sm text-ink min-w-0"><FileSpreadsheet className="w-4 h-4 text-ink-muted shrink-0" /><span className="truncate">{arquivo.name}</span></span>}
            {etapa === "analisando" && <span className="flex items-center gap-1.5 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Analisando…</span>}
          </div>
          <p className="text-xs text-ink-muted">Excel (.xlsx ou .xls) ou CSV. Nada é salvo antes da confirmação.</p>
        </section>
      )}
      {erro && <p className="flex items-start gap-2 text-sm text-atrasado" role="alert"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {erro}</p>}

      {analise && etapa === "previa" && (
        <section className="bg-white rounded-card border border-surface-border shadow-card" data-previa={tipo.id}>
          <div className="px-4 py-4 border-b border-surface-border space-y-3">
            <h2 className="card-title">3. Confira a prévia</h2>
            <div className={cn("grid grid-cols-2 gap-2 text-center", tipo.situacoes.length > 5 ? "sm:grid-cols-3" : "sm:grid-cols-5")}>
              {tipo.situacoes.map(({ id: s, rotulo, cor }) => (
                <button key={s} type="button" onClick={() => setFiltro(filtro === s ? "todas" : s)} data-filtro-situacao={s} data-n={analise.resumo[s]}
                  className={cn("rounded-lg border px-2 py-2", filtro === s ? "border-ink bg-surface-alt" : "border-surface-border bg-white hover:bg-surface-page")}>
                  <span className={cn("block text-lg font-bold tabular-nums", cor)}>{analise.resumo[s]}</span>
                  <span className="block text-[11px] text-ink-muted leading-tight">{rotulo}</span>
                </button>
              ))}
            </div>
            {analise.puladas > 0 && <p className="text-xs text-ink-muted" data-puladas={analise.puladas}>{analise.puladas} {analise.puladas === 1 ? "linha" : "linhas"} sem {tipo.um}: {analise.puladas === 1 ? "pulada" : "puladas"}.</p>}
            {analise.abasIgnoradas.length > 0 && <p className="text-xs text-ink-muted">Abas sem as colunas da planilha (ignoradas): {analise.abasIgnoradas.join(", ")}</p>}
            {analise.colunasIgnoradas.length > 0 && <p className="text-xs text-ink-muted">Colunas não reconhecidas (ignoradas): {analise.colunasIgnoradas.join(", ")}</p>}
          </div>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-sm max-sm:table-fixed">
              <thead className="text-xs text-ink-muted bg-surface-alt/60 sticky top-0">
                <tr><th className="max-sm:w-24 text-left px-3 py-2 font-medium">Linha</th><th className="text-left px-3 py-2 font-medium">Equipamento</th><th className="hidden sm:table-cell text-left px-3 py-2 font-medium">Situação</th></tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {lista.slice(0, 500).map((l) => (
                  <tr key={l.linha} data-linha={l.linha} data-situacao={l.situacao}>
                    <td className="px-3 py-2 tabular-nums text-ink-muted align-top">{l.linhaAba ?? l.linha}{l.aba && <span className="block text-xs text-ink-subtle max-w-[7rem] break-words">{l.aba}</span>}</td>
                    <td className="px-3 py-2 align-top min-w-0">
                      <span className="block text-ink break-words">{l.equipamento ?? l.chave ?? "—"}</span>
                      <span className="block text-xs text-ink-subtle truncate sm:max-w-[18rem]" title={tipo.valor(l)}>{tipo.valor(l)}</span>
                      {/* No celular, a situação fica embaixo do equipamento: a 3ª coluna não cabe */}
                      <span className="block sm:hidden mt-1">{naLinha(l)}</span>
                    </td>
                    <td className="hidden sm:table-cell px-3 py-2 align-top">{naLinha(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {lista.length > 500 && <p className="px-3 py-2 text-xs text-ink-muted">Mostrando 500 de {lista.length} linhas.</p>}
          </div>
          <div className="px-4 py-3 border-t border-surface-border flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-xs text-ink-muted">Só os <strong>achados</strong> são salvos. Para as outras linhas, corrija a planilha e envie de novo.</p>
            <Button type="button" variant="primary" onClick={gravar} disabled={total === 0} data-acao={`gravar-${tipo.id}`}>
              {total === 0 ? `Nenhuma ${tipo.um} para importar` : `Importar ${total} ${total === 1 ? tipo.um : tipo.varios}`}
            </Button>
          </div>
        </section>
      )}

      {(etapa === "gravando" || etapa === "feito") && (
        <section className="card-padded space-y-3" data-progresso={feitas} data-total={total}>
          <h2 className="card-title flex items-center gap-2">
            {etapa === "gravando" ? <><Loader2 className="w-4 h-4 animate-spin" /> {tipo.gravando}</> : <><CheckCircle2 className="w-4 h-4 text-success-600" /> Importação concluída</>}
          </h2>
          <div className="h-2 rounded-full bg-surface-alt overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={feitas} aria-label={`Progresso da importação das ${tipo.varios}`}>
            <div className="h-full rounded-full bg-primary-500 transition-all" style={{ width: `${total ? Math.round((feitas / total) * 100) : 100}%` }} />
          </div>
          <p className="text-sm text-ink tabular-nums" data-resultado={ok}>
            {feitas} de {total} · <span className="text-success-700">{ok} {ok === 1 ? `${tipo.um} importada` : `${tipo.varios} importadas`}</span>
            {comErro.length > 0 && <> · <span className="text-atrasado-texto">{comErro.length} com erro</span></>}
          </p>
          {etapa === "gravando" && (
            <Button type="button" variant="secondary" size="sm" onClick={() => { parar.current = true; }} data-acao={`parar-${tipo.id}`}>Parar depois deste lote</Button>
          )}
          {etapa === "feito" && feitas < total && <p className="text-xs text-ink-muted">Parou antes do fim. Envie a mesma planilha para continuar: nada se repete.</p>}
          {comErro.length > 0 && (
            <ul className="text-sm border border-surface-border rounded-lg divide-y divide-surface-border max-h-56 overflow-y-auto" data-erros>
              {comErro.map((r) => (
                <li key={r.linha} className="px-3 py-1.5">
                  <span className="text-ink-muted tabular-nums first-letter:uppercase inline-block">{lugar(porLinha.get(r.linha) ?? r)}</span> · {porLinha.get(r.linha)?.equipamento ?? porLinha.get(r.linha)?.chave}: <span className="text-atrasado-texto">{r.erro}</span>
                </li>
              ))}
            </ul>
          )}
          {etapa === "feito" && <p className="text-xs text-ink-muted">A importação fica na lista desta etapa, onde pode ser desfeita.</p>}
        </section>
      )}
    </div>
  );
}
