"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Image as ImageIcon, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import {
  NOME_FOTOS, ROTULO_SITUACAO_FOTO, TAMANHO_LOTE_FOTOS, type AnaliseFotos, type SituacaoFoto,
} from "@/lib/importacao/fotos-equipamentos-regras";

type Resultado = { linha: number; ok: boolean; erro?: string };
const ORDEM: SituacaoFoto[] = ["achado", "nao_achado", "repetido", "link_erro", "sem_espaco"];
const COR: Record<SituacaoFoto, string> = {
  achado: "text-success-700", nao_achado: "text-ink-muted", repetido: "text-atencao-texto", link_erro: "text-atrasado-texto", sem_espaco: "text-atencao-texto",
};

/**
 * Implantação › "Fotos dos equipamentos": modelo → planilha → PRÉVIA (achados / não achados / repetidos / link com erro
 * / sem espaço; nada baixado nem gravado) → gravar em LOTES de poucas linhas, com o progresso (cada lote o servidor
 * analisa de novo, baixa, reduz e prende; todos vão para a mesma importação, que se desfaz na lista de importações).
 * Parar no meio guarda o que já foi feito; enviar de novo a mesma planilha não duplica (as já importadas viram "repetido").
 */
const DICA_COMO_ENTRA = "O sistema baixa cada imagem (até 5 MB), reduz para identificação e prende no equipamento desta empresa com a mesma chave (sem diferença de hífen, espaço ou maiúscula). No máximo 5 fotos por equipamento; as que ele já tem nunca saem."

export function ImportarFotosEquipamentos({ rotulo = "Importar fotos", variante = "secondary" }: { rotulo?: string; variante?: "primary" | "secondary" }) {
  const [aberto, setAberto] = useState(false);
  const roteador = useRouter();
  return (
    <>
      <Button type="button" variant={variante} onClick={() => setAberto(true)} className="shrink-0" data-acao="importar-fotos-equipamentos">
        <ImageIcon className="w-4 h-4" /> {rotulo}
      </Button>
      <Drawer aberto={aberto} onFechar={() => setAberto(false)} titulo={`Importar ${NOME_FOTOS.titulo.toLowerCase()}`}>
        {aberto && <Assistente onConcluido={() => roteador.refresh()} />}
      </Drawer>
    </>
  );
}

function Assistente({ onConcluido }: { onConcluido: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const parar = useRef(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [analise, setAnalise] = useState<AnaliseFotos | null>(null);
  const [etapa, setEtapa] = useState<"escolher" | "analisando" | "previa" | "gravando" | "feito">("escolher");
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState<SituacaoFoto | "todas">("todas");
  const [feitas, setFeitas] = useState(0);
  const [resultados, setResultados] = useState<Resultado[]>([]);

  async function analisar(f: File) {
    setErro(""); setEtapa("analisando"); setAnalise(null);
    const fd = new FormData();
    fd.append("arquivo", f); fd.append("etapa", "previa");
    try {
      const r = await fetch("/api/importacao/fotos-equipamentos", { method: "POST", body: fd });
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
    for (let i = 0; i < linhas.length && !parar.current; i += TAMANHO_LOTE_FOTOS) {
      const pedaco = linhas.slice(i, i + TAMANHO_LOTE_FOTOS);
      const fd = new FormData();
      fd.append("arquivo", arquivo); fd.append("etapa", "gravar"); fd.append("linhas", JSON.stringify(pedaco)); fd.append("loteId", loteId);
      let r: Response | null = null;
      // Uma nova tentativa quando a conexão cai: o servidor não duplica o que já gravou
      for (let t = 0; t < 2 && !r; t++) { try { r = await fetch("/api/importacao/fotos-equipamentos", { method: "POST", body: fd }); } catch { r = null; } }
      const d = await r?.json().catch(() => ({})) ?? {};
      if (!r?.ok) {
        todos.push(...pedaco.map((linha) => ({ linha, ok: false, erro: d.erro ?? "erro de conexão" })));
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

  return (
    <div className="space-y-5" data-importacao-fotos>
      <section className="card-padded space-y-3">
        <h2 className="card-title">1. Baixe o modelo <Dica rotulo="Como as fotos entram" texto={DICA_COMO_ENTRA} /></h2>
        <p className="text-sm text-ink-muted">
          Uma linha por foto: <strong>numero_serie</strong> (ou <strong>patrimonio</strong>) do equipamento já cadastrado e <strong>url_foto</strong>, o link https da imagem pública.
        </p>
        <p className="text-xs text-ink-muted">Se o equipamento já tem foto, a nova vira a capa e a antiga continua.</p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/importacao/fotos-equipamentos/modelo?formato=xlsx" className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-acao="baixar-modelo-fotos">
            <Download className="w-4 h-4" /> Modelo Excel (.xlsx)
          </a>
          <a href="/api/importacao/fotos-equipamentos/modelo?formato=csv" className="btn-secondary inline-flex items-center gap-1.5 text-sm">
            <Download className="w-4 h-4" /> Modelo CSV
          </a>
        </div>
      </section>

      {etapa !== "gravando" && etapa !== "feito" && (
        <section className="card-padded space-y-3">
          <h2 className="card-title">2. Envie a planilha preenchida</h2>
          <input ref={inputRef} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden" onChange={(e) => escolher(e.target.files?.[0])} data-campo="arquivo-fotos" />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} disabled={etapa === "analisando"}>
              <Upload className="w-4 h-4" /> {arquivo ? "Trocar arquivo" : "Escolher arquivo"}
            </Button>
            {arquivo && <span className="flex items-center gap-1.5 text-sm text-ink min-w-0"><FileSpreadsheet className="w-4 h-4 text-ink-muted shrink-0" /><span className="truncate">{arquivo.name}</span></span>}
            {etapa === "analisando" && <span className="flex items-center gap-1.5 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Analisando…</span>}
          </div>
          <p className="text-xs text-ink-muted">Excel (.xlsx) ou CSV. Nada é baixado nem gravado antes da sua confirmação.</p>
        </section>
      )}
      {erro && <p className="flex items-start gap-2 text-sm text-atrasado" role="alert"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {erro}</p>}

      {analise && etapa === "previa" && (
        <section className="bg-white rounded-card border border-surface-border shadow-card" data-previa-fotos>
          <div className="px-4 py-4 border-b border-surface-border space-y-3">
            <h2 className="card-title">3. Confira a prévia</h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              {ORDEM.map((s) => (
                <button key={s} type="button" onClick={() => setFiltro(filtro === s ? "todas" : s)} data-situacao-foto={s} data-n={analise.resumo[s]}
                  className={cn("rounded-lg border px-2 py-2", filtro === s ? "border-ink bg-surface-alt" : "border-surface-border bg-white hover:bg-surface-page")}>
                  <span className={cn("block text-lg font-bold tabular-nums", COR[s])}>{analise.resumo[s]}</span>
                  <span className="block text-[11px] text-ink-muted leading-tight">{ROTULO_SITUACAO_FOTO[s]}</span>
                </button>
              ))}
            </div>
            {analise.colunasIgnoradas.length > 0 && <p className="text-xs text-ink-muted">Colunas não reconhecidas (ignoradas): {analise.colunasIgnoradas.join(", ")}</p>}
          </div>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-muted bg-surface-alt/60 sticky top-0">
                <tr><th className="text-left px-3 py-2 font-medium">Linha</th><th className="text-left px-3 py-2 font-medium">Equipamento</th><th className="text-left px-3 py-2 font-medium">Situação</th></tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {lista.slice(0, 500).map((l) => (
                  <tr key={l.linha} data-linha-foto={l.linha} data-situacao={l.situacao}>
                    <td className="px-3 py-2 tabular-nums text-ink-muted align-top">{l.linha}</td>
                    <td className="px-3 py-2 align-top min-w-0">
                      <span className="block text-ink break-words">{l.equipamento ?? l.chave ?? "—"}</span>
                      <span className="block text-xs text-ink-subtle truncate max-w-[18rem]" title={l.url}>{l.url}</span>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <span className={cn("block text-xs font-medium", COR[l.situacao])}>{ROTULO_SITUACAO_FOTO[l.situacao]}</span>
                      {l.motivo && <span className="block text-xs text-ink-muted">{l.motivo}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {lista.length > 500 && <p className="px-3 py-2 text-xs text-ink-muted">Mostrando 500 de {lista.length} linhas.</p>}
          </div>
          <div className="px-4 py-3 border-t border-surface-border flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-xs text-ink-muted">Só os <strong>achados</strong> são gravados. As outras linhas ficam de fora (corrija a planilha e envie de novo, se quiser).</p>
            <Button type="button" variant="primary" onClick={gravar} disabled={total === 0} data-acao="gravar-fotos">
              {total === 0 ? "Nenhuma foto para importar" : `Importar ${total} ${total === 1 ? "foto" : "fotos"}`}
            </Button>
          </div>
        </section>
      )}

      {(etapa === "gravando" || etapa === "feito") && (
        <section className="card-padded space-y-3" data-progresso-fotos={feitas} data-total-fotos={total}>
          <h2 className="card-title flex items-center gap-2">
            {etapa === "gravando" ? <><Loader2 className="w-4 h-4 animate-spin" /> Baixando e gravando as fotos…</> : <><CheckCircle2 className="w-4 h-4 text-success-600" /> Importação concluída</>}
          </h2>
          <div className="h-2 rounded-full bg-surface-alt overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={feitas} aria-label="Progresso da importação das fotos">
            <div className="h-full rounded-full bg-primary-500 transition-all" style={{ width: `${total ? Math.round((feitas / total) * 100) : 100}%` }} />
          </div>
          <p className="text-sm text-ink tabular-nums" data-resultado-fotos={ok}>
            {feitas} de {total} · <span className="text-success-700">{ok} {ok === 1 ? "foto importada" : "fotos importadas"}</span>
            {comErro.length > 0 && <> · <span className="text-atrasado-texto">{comErro.length} com erro</span></>}
          </p>
          {etapa === "gravando" && (
            <Button type="button" variant="secondary" size="sm" onClick={() => { parar.current = true; }} data-acao="parar-fotos">Parar depois deste lote</Button>
          )}
          {etapa === "feito" && feitas < total && <p className="text-xs text-ink-muted">Parou antes do fim. Para continuar, envie a mesma planilha: nada é duplicado.</p>}
          {comErro.length > 0 && (
            <ul className="text-sm border border-surface-border rounded-lg divide-y divide-surface-border max-h-56 overflow-y-auto" data-erros-fotos>
              {comErro.map((r) => (
                <li key={r.linha} className="px-3 py-1.5">
                  <span className="text-ink-muted tabular-nums">Linha {r.linha}</span> · {porLinha.get(r.linha)?.equipamento ?? porLinha.get(r.linha)?.chave}: <span className="text-atrasado-texto">{r.erro}</span>
                </li>
              ))}
            </ul>
          )}
          {etapa === "feito" && <p className="text-xs text-ink-muted">A importação aparece na lista desta etapa, onde pode ser desfeita (tira só as fotos que ela pôs).</p>}
        </section>
      )}
    </div>
  );
}
