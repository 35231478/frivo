"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookOpen, FileSpreadsheet, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { AndamentoDoManual, useEnvioDeManual } from "@/components/equipamentos/envio-manual";
import { EscolherAnexos, ListaAnexos } from "@/components/financeiro/lancamento/bloco-anexos";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { formatarData } from "@/lib/utils";
import { MSG, hrefDaFonte } from "@/lib/manuais/regras";
import type { ManualNaLista } from "@/lib/manuais/servidor";

/**
 * Frivo IA › Equipamentos › Manuais (o servidor carrega; aqui o envio e a lista). O envio leva marca, modelo (vazio =
 * todos os modelos da marca) e o arquivo, com a barra de andamento; o PDF é lido na hora. O custo da leitura não aparece
 * aqui: é do painel do dono do Frivo.
 */
const AJUDA = "O técnico consulta no app, dentro do equipamento, pelo código do erro ou pelo assunto. A resposta sai só destes arquivos, com o documento e a página. Tabela em CSV: colunas código e descrição; causa, solução, marca e modelo são opcionais.";

const SITUACAO: Record<string, string> = {
  SEM_CODIGOS: "Sem tabela de códigos achada. A busca usa o texto das páginas.",
  SO_TEXTO: "Códigos não lidos: Frivo IA indisponível. A busca usa o texto das páginas.",
};

const tamanho = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function ManuaisClient({ inicial, podeEnviar, podeExcluir }: { inicial: ManualNaLista[]; podeEnviar: boolean; podeExcluir: boolean }) {
  const router = useRouter();
  const [manuais, setManuais] = useState(inicial);
  const [marca, setMarca] = useState("");
  const [modelo, setModelo] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const envio = useEnvioDeManual(({ manuais: novos, repetido }) => {
    setManuais((m) => [...novos, ...m.filter((x) => !novos.some((n) => n.id === x.id))]);
    const n = novos[0];
    toast(repetido ? `${n.nome} já estava na lista.`
      : n?.tipo === "PDF" ? `Manual guardado: ${n.paginas} páginas, ${n.codigos} códigos.`
        : `Tabela guardada: ${novos.reduce((s, x) => s + x.codigos, 0)} códigos.`);
    setArquivo(null); setModelo("");
    router.refresh();
  });
  const { enviando } = envio;

  function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    if (!marca.trim()) { envio.avisar(MSG.marca); return; }
    if (!arquivo) { envio.avisar(MSG.escolha); return; }
    void envio.enviar(arquivo, marca, modelo);
  }

  async function excluir(m: ManualNaLista) {
    if (!(await confirmar({ titulo: "Excluir manual", mensagem: `${m.nome} sai das consultas do app.`, confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/manuais/${m.id}`, { method: "DELETE" });
    if (!r.ok) { toast("Manual não excluído. Tente de novo.", "erro"); return; }
    setManuais((l) => l.filter((x) => x.id !== m.id));
    toast("Manual excluído.");
    router.refresh();
  }

  return (
    <div className="space-y-4" data-manuais>
      <CabecalhoLista titulo="Manuais" total={manuais.length} atualizarSozinha={false}
        ajuda={<Dica rotulo="Manuais" lado="direita" texto={AJUDA} />} />

      {podeEnviar && (
        <form onSubmit={enviar} className="bg-white rounded-card border border-surface-border p-4 space-y-3" data-manuais-envio>
          <div className="grid gap-3 sm:grid-cols-2">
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
          </div>
          {arquivo
            ? <ListaAnexos itens={[{ chave: "manual", nome: arquivo.name, tamanho: arquivo.size, tipo: arquivo.type }]}
                onRemover={enviando ? undefined : () => { setArquivo(null); envio.avisar(null); }} />
            : <EscolherAnexos um aceita=".pdf,.csv,application/pdf,text/csv" legenda="PDF até 50 MB ou tabela em CSV"
                onEscolher={([f]) => { setArquivo(f); envio.avisar(null); }} />}
          <AndamentoDoManual envio={envio} />
          <div className="flex justify-end">
            <button type="submit" className="btn-primary" disabled={enviando} data-manual-enviar>
              {enviando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Upload className="w-4 h-4" aria-hidden />}
              Enviar manual
            </button>
          </div>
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
    </div>
  );
}
