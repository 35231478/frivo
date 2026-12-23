"use client";

import { useRef, useState } from "react";
import { BookOpen, FileSpreadsheet, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { cn, formatarData } from "@/lib/utils";
import { formatarUsd } from "@/lib/ia/uso";
import { hrefDaFonte } from "@/lib/manuais/regras";
import type { ManualNaLista } from "@/lib/manuais/servidor";

/**
 * Frivo IA › Equipamentos › Manuais (o servidor carrega; aqui o envio e a lista). O envio leva marca, modelo (vazio =
 * todos os modelos da marca) e o arquivo; o PDF é lido na hora e a lista mostra o custo de cada leitura.
 */
const AJUDA = "O técnico consulta no app, dentro do equipamento, pelo código do erro ou pelo assunto. A resposta sai só destes arquivos, com o documento e a página. Tabela em CSV: colunas código e descrição; causa, solução, marca e modelo são opcionais.";

const SITUACAO: Record<string, string> = {
  SEM_CODIGOS: "Sem tabela de códigos achada. A busca usa o texto das páginas.",
  SO_TEXTO: "Códigos não lidos: Frivo IA indisponível. A busca usa o texto das páginas.",
};

const tamanho = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function ManuaisClient({ inicial, podeEnviar, podeExcluir }: { inicial: ManualNaLista[]; podeEnviar: boolean; podeExcluir: boolean }) {
  const [manuais, setManuais] = useState(inicial);
  const [marca, setMarca] = useState("");
  const [modelo, setModelo] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const custoTotal = manuais.reduce((s, m) => s + m.custoUsd, 0);

  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!arquivo) { setErro("Escolha o arquivo do manual."); return; }
    if (!marca.trim()) { setErro("Informe a marca."); return; }
    setEnviando(true); setErro(null);
    const form = new FormData();
    form.set("marca", marca); form.set("modelo", modelo); form.set("arquivo", arquivo);
    try {
      const r = await fetch("/api/manuais", { method: "POST", body: form });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Manual não gravado. Tente de novo."); return; }
      const novos: ManualNaLista[] = d.manuais ?? [];
      setManuais((m) => [...novos, ...m.filter((x) => !novos.some((n) => n.id === x.id))]);
      const n = novos[0];
      const custo = novos.reduce((s, x) => s + x.custoUsd, 0);
      toast(n?.tipo === "PDF"
        ? `Manual guardado: ${n.paginas} páginas, ${n.codigos} códigos. Leitura: ${formatarUsd(custo)}.`
        : `Tabela guardada: ${novos.reduce((s, x) => s + x.codigos, 0)} códigos.`);
      setArquivo(null); setModelo("");
      if (entrada.current) entrada.current.value = "";
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
    } finally { setEnviando(false); }
  }

  async function excluir(m: ManualNaLista) {
    if (!(await confirmar({ titulo: "Excluir manual", mensagem: `${m.nome} sai das consultas do app.`, confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/manuais/${m.id}`, { method: "DELETE" });
    if (!r.ok) { toast("Manual não excluído. Tente de novo.", "erro"); return; }
    setManuais((l) => l.filter((x) => x.id !== m.id));
    toast("Manual excluído.");
  }

  return (
    <div className="space-y-4" data-manuais>
      <CabecalhoLista titulo="Manuais" total={manuais.length} atualizarSozinha={false}
        ajuda={<Dica rotulo="Manuais" lado="direita" texto={AJUDA} />} />

      {podeEnviar && (
        <form onSubmit={enviar} className="bg-white rounded-card border border-surface-border p-4 space-y-3" data-manuais-envio>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-ink">Marca</span>
              <input className="input-base" value={marca} onChange={(e) => setMarca(e.target.value)} maxLength={80} placeholder="LG" data-manual-marca />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-ink inline-flex items-center gap-1">Modelo
                <Dica rotulo="Modelo" texto="Vazio vale para todos os modelos da marca. Vários modelos: separe com barra (ATNQ18 / ATNQ24). O início do modelo vale para a série." />
              </span>
              <input className="input-base" value={modelo} onChange={(e) => setModelo(e.target.value)} maxLength={120} placeholder="Todos os modelos" data-manual-modelo />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-ink">Arquivo (PDF até 4 MB ou CSV)</span>
              <input ref={entrada} type="file" accept=".pdf,.csv,application/pdf,text/csv" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-ink file:mr-3 file:btn-secondary file:py-2" data-manual-arquivo />
            </label>
            <button type="submit" className="btn-primary" disabled={enviando} data-manual-enviar>
              {enviando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Upload className="w-4 h-4" aria-hidden />}
              {enviando ? "Lendo o manual" : "Enviar manual"}
            </button>
          </div>
          {erro && <p className="text-sm text-atrasado" role="alert" data-manual-erro>{erro}</p>}
        </form>
      )}

      {manuais.length === 0 ? (
        <div className="bg-white rounded-card border border-surface-border p-6 text-center text-sm text-ink-muted" data-manuais-vazio>
          <BookOpen className="w-8 h-8 mx-auto mb-2 text-ink-subtle" aria-hidden />
          Nenhum manual enviado.
        </div>
      ) : (
        <ul className="bg-white rounded-card border border-surface-border divide-y divide-surface-border" data-manuais-lista>
          {manuais.map((m) => (
            <li key={m.id} className="flex items-start gap-3 px-4 py-3" data-manual={m.id}>
              {m.tipo === "PDF" ? <FileText className="w-5 h-5 mt-0.5 shrink-0 text-ink-subtle" aria-hidden /> : <FileSpreadsheet className="w-5 h-5 mt-0.5 shrink-0 text-ink-subtle" aria-hidden />}
              <div className="min-w-0 flex-1">
                <a href={hrefDaFonte(m.id, null, m.tipo)} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-ink hover:text-acento break-words">{m.nome}</a>
                <p className="text-sm text-ink-muted break-words">
                  {m.marca} · {m.modelo || "Todos os modelos"}
                </p>
                <p className="text-xs text-ink-muted flex flex-wrap gap-x-3">
                  <span>{m.tipo === "PDF" ? `${m.paginas} páginas` : "Tabela CSV"}</span>
                  <span data-manual-codigos>{m.codigos} códigos</span>
                  <span>{tamanho(m.arquivoTamanho)}</span>
                  <span data-manual-custo>Leitura {m.tipo === "PDF" ? formatarUsd(m.custoUsd) : "sem custo"}</span>
                  <span>{[m.criadoPor, formatarData(m.criadoEm)].filter(Boolean).join(", ")}</span>
                </p>
                {SITUACAO[m.situacao] && <p className="text-xs text-atencao-texto" data-manual-situacao={m.situacao}>{SITUACAO[m.situacao]}</p>}
              </div>
              {podeExcluir && (
                <button type="button" onClick={() => excluir(m)} className="btn-ghost px-2 py-2" aria-label={`Excluir ${m.nome}`} data-manual-excluir>
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {manuais.length > 0 && (
        <p className={cn("text-xs text-ink-muted px-1")} data-manuais-custo-total>Custo das leituras: {formatarUsd(custoTotal)}</p>
      )}
    </div>
  );
}
