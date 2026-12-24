"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DatabaseBackup, Download } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { formatarDataHora } from "@/lib/utils";
import { ehParte, ROTULO_PARTE, PARTES, type Parte } from "@/lib/exportacao/arquivos";
import { tamanhoLegivel } from "@/lib/contador/pacote";
import { ExportacaoCompleta } from "@/components/config/exportacao-completa";
import { emAndamento, MSG_SO_QUEM_GEROU, PARTE_COMPLETA, ROTULO_COMPLETA, ROTULO_SITUACAO, VALIDADE_DIAS, type ExportacaoTela, type SituacaoNaTela } from "@/lib/exportacao/segundo-plano-regras";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const URL_LISTA = "/api/configuracoes/exportar-dados";
export const hrefArquivo = (id: string) => `${URL_LISTA}/${id}/arquivo`;
/** De quanto em quanto tempo a tela confere a exportação que está sendo gerada */
export const INTERVALO_MS = 4000;

const TOM: Record<SituacaoNaTela, TomStatus> = {
  NA_FILA: "previsto", GERANDO: "atencao", PRONTA: "ok", FALHOU: "atrasado", VENCIDA: "previsto", NA_HORA: "previsto",
};
/** As partes que têm OS e equipamentos (as fotos só fazem sentido nelas) */
const COM_FOTOS: readonly Parte[] = ["tudo", "operacao"];

/** "Baixado por Ana em 22/12/2026 às 10:15 (3 downloads)" */
function baixadoPor(e: ExportacaoTela): string | null {
  if (!e.downloads.length) return null;
  const d = e.downloads[0];
  const mais = e.downloads.length > 1 ? ` (${e.downloads.length} downloads)` : "";
  return `Baixado por ${d.usuarioNome} em ${formatarDataHora(d.criadoEm)}${mais}`;
}

/**
 * Configurações › Exportar dados (só o administrador): pedir a exportação (tudo ou uma parte, com ou sem fotos), que
 * fica pronta em segundo plano; a lista com a situação de cada uma, o link enquanto vale e quem baixou.
 */
export function ExportarDadosClient({ inicial, usuarioId, confirmarCom }: { inicial: ExportacaoTela[]; usuarioId: string; confirmarCom: "senha" | "codigo" }) {
  const router = useRouter();
  const [lista, setLista] = useState(inicial);
  const [parte, setParte] = useState<Parte>("tudo");
  const [fotos, setFotos] = useState(true);
  const [pedindo, setPedindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const andando = lista.some((e) => emAndamento(e.situacao));
  const comFotos = fotos && COM_FOTOS.includes(parte);

  async function carregar(): Promise<ExportacaoTela[] | null> {
    try {
      const r = await fetch(URL_LISTA, { cache: "no-store" });
      if (!r.ok) return null;
      const d = await r.json();
      setLista(d.exportacoes);
      return d.exportacoes;
    } catch {
      return null;
    }
  }

  // Enquanto uma estiver na fila ou gerando, confere de tempo em tempo; avisa quando fica pronta ou falha
  useEffect(() => {
    if (!andando) return;
    const antes = new Set(lista.filter((e) => emAndamento(e.situacao)).map((e) => e.id));
    const t = setInterval(async () => {
      const atual = await carregar();
      for (const e of atual ?? []) {
        if (!antes.has(e.id) || emAndamento(e.situacao)) continue;
        if (e.situacao === "PRONTA") toast("Exportação pronta para baixar.");
        else if (e.situacao === "FALHOU") toast(e.erro ?? "A exportação não foi gerada.", "erro");
      }
    }, INTERVALO_MS);
    return () => clearInterval(t);
  }, [andando]); // eslint-disable-line react-hooks/exhaustive-deps

  async function gerar() {
    setPedindo(true); setErro(null);
    try {
      const r = await fetch(URL_LISTA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parte, comFotos }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível pedir a exportação. Tente de novo."); return; }
      await carregar();
      router.refresh();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setPedindo(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 space-y-4" data-exportar-pacote>
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-acento-claro text-acento">
            <DatabaseBackup className="w-5 h-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">Cadastros, operação e financeiro</p>
            <p className="text-xs text-ink-muted mt-0.5">Planilhas de clientes, equipamentos, OS, contratos e contas, sem salários nem documentos pessoais.</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="O que exportar">
          {PARTES.map((p) => (
            <button
              key={p} type="button" role="radio" aria-checked={parte === p} onClick={() => setParte(p)} disabled={pedindo}
              className={`min-h-[44px] rounded-lg border px-3 text-sm ${parte === p ? "border-primary-600 bg-primary-50 text-primary-700 font-medium" : "border-surface-border text-ink"}`}
              data-parte={p}
            >
              {ROTULO_PARTE[p]}
            </button>
          ))}
        </div>
        <label className={`flex items-center gap-2 text-sm min-h-[44px] ${COM_FOTOS.includes(parte) ? "text-ink" : "text-ink-muted"}`}>
          <input type="checkbox" checked={comFotos} onChange={(e) => setFotos(e.target.checked)} disabled={pedindo || !COM_FOTOS.includes(parte)} data-com-fotos />
          Com as fotos das OS e dos equipamentos
        </label>
        <button
          type="button" onClick={gerar} disabled={pedindo || andando}
          className="btn-primary inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full sm:w-auto"
          data-gerar-exportacao
        >
          <DatabaseBackup className="w-4 h-4" aria-hidden /> {pedindo ? "Pedindo…" : andando ? "Gerando…" : "Gerar exportação"}
        </button>
        {erro && <p className="text-sm text-atrasado-texto" role="alert" data-exportar-erro>{erro}</p>}
        <p className="text-xs text-ink-muted">O link para baixar vale {VALIDADE_DIAS} dias. Cada download fica registrado.</p>
      </div>

      <ExportacaoCompleta confirmarCom={confirmarCom} ocupado={pedindo || andando} aoPedir={async () => { await carregar(); router.refresh(); }} />

      <div className="card p-0 overflow-hidden" data-exportar-historico>
        <p className="text-sm font-semibold text-ink px-4 pt-4 pb-2">Exportações</p>
        {lista.length === 0 ? (
          <PrimeiraVez frase="Nenhuma exportação feita." data-exportar-vazio />
        ) : (
          <ul className="divide-y divide-surface-linha">
            {lista.map((e) => {
              const por = baixadoPor(e);
              const completa = e.parte === PARTE_COMPLETA;
              const oQueFaltou = completa ? (e.avisos.length === 1 ? "Um arquivo estava indisponível" : `${e.avisos.length} arquivos estavam indisponíveis`)
                : e.avisos.length === 1 ? "Uma foto estava indisponível" : `${e.avisos.length} fotos estavam indisponíveis`;
              const detalhe = [completa ? ROTULO_COMPLETA : ehParte(e.parte) ? ROTULO_PARTE[e.parte] : e.parte];
              if (e.comFotos) detalhe.push("com fotos");
              if (e.tamanhoBytes) detalhe.push(tamanhoLegivel(e.tamanhoBytes));
              if (e.situacao === "PRONTA" && e.expiraEm) detalhe.push(`vale até ${formatarDataHora(e.expiraEm)}`);
              return (
                <li key={e.id} className="px-4 py-3 space-y-1" data-exportacao={e.id}>
                  <div className="flex items-center gap-3">
                    <p className="min-w-0 flex-1 text-sm text-ink">
                      {formatarDataHora(e.criadoEm)} <span className="text-ink-muted">· {e.usuarioNome}</span>
                    </p>
                    <StatusPill tom={TOM[e.situacao]} tamanho="sm" data-situacao-exportacao={e.situacao}>{ROTULO_SITUACAO[e.situacao]}</StatusPill>
                  </div>
                  <p className="text-xs text-ink-muted" data-exportacao-detalhe>{detalhe.join(" · ")}</p>
                  {por && <p className="text-xs text-ink-muted" data-exportacao-baixado>{por}</p>}
                  {e.situacao === "FALHOU" && e.erro && <p className="text-xs text-atrasado-texto" data-exportacao-erro>{e.erro}</p>}
                  {e.avisos.length > 0 && (
                    <p className="text-xs text-atencao-texto" data-exportacao-avisos>
                      {oQueFaltou} na hora: {e.avisos.slice(0, 3).join("; ")}{e.avisos.length > 3 ? "…" : ""}
                    </p>
                  )}
                  {e.situacao === "PRONTA" && completa && e.usuarioId !== usuarioId && (
                    <p className="text-xs text-ink-muted" data-exportacao-de-outro>{MSG_SO_QUEM_GEROU}</p>
                  )}
                  {e.situacao === "PRONTA" && (!completa || e.usuarioId === usuarioId) && (
                    <a href={hrefArquivo(e.id)} className="btn-secondary inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full sm:w-auto" data-baixar-exportacao={e.id}>
                      <Download className="w-4 h-4" aria-hidden /> Baixar
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
