"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Circle, Info, ListChecks, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { EstadoPasso, PassoAPassoCidade } from "@/lib/nfse/cidade";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

type Resposta = PassoAPassoCidade & { codigo: string; cidade: { nome: string | null; uf: string | null } | null };

const ICONE: Record<EstadoPasso, { el: typeof Circle; cor: string; rotulo: string }> = {
  feito: { el: CheckCircle2, cor: "text-ok", rotulo: "Feito" },
  falta: { el: Circle, cor: "text-atencao", rotulo: "Falta" },
  aviso: { el: AlertTriangle, cor: "text-atencao", rotulo: "Atenção" },
  info: { el: Info, cor: "text-ink-subtle", rotulo: "Informação" },
};

/**
 * Passo a passo da cidade (22/12), dentro de "Município da emissão": o que a prefeitura pede para emitir a NFS-e (padrão
 * nacional ou sistema da prefeitura, login, senha/token, certificado) e o que já está feito. Lê de /api/fiscal/cidade
 * quando o código IBGE tem 7 dígitos; `versao` muda depois de salvar (refaz a conferência com o que ficou guardado).
 */
export function PassoAPassoCidade({ codigo, versao, nomeInicial }: { codigo: string | null; versao: string; nomeInicial?: string | null }) {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const valido = !!codigo && /^\d{7}$/.test(codigo);

  const carregar = useCallback(async (cod: string, sinal?: AbortSignal) => {
    setCarregando(true); setErro(null);
    try {
      const r = await fetch(`/api/fiscal/cidade?codigo=${cod}`, { signal: sinal, cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (sinal?.aborted) return;
      if (!r.ok) { setDados(null); setErro(d.erro ?? "Não foi possível consultar a cidade. Tente de novo."); return; }
      // resposta fora do formato (não deveria acontecer): não quebra a tela
      if (!Array.isArray(d?.passos)) { setDados(null); setErro("Não foi possível consultar a cidade. Tente de novo."); return; }
      setDados(d as Resposta);
    } catch {
      if (!sinal?.aborted) { setDados(null); setErro("Sem conexão. Tente de novo."); }
    } finally {
      if (!sinal?.aborted) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!valido) { setDados(null); setErro(null); return; }
    const ctrl = new AbortController();
    void carregar(codigo!, ctrl.signal);
    return () => ctrl.abort();
  }, [codigo, valido, versao, carregar]);

  if (!valido) {
    return <p className="text-xs text-ink-muted" data-passo-cidade="sem-codigo">Informe o código IBGE para ver o passo a passo da prefeitura.</p>;
  }
  const nome = dados?.cidade?.nome ? `${dados.cidade.nome}${dados.cidade.uf ? `/${dados.cidade.uf}` : ""}` : nomeInicial || null;
  return (
    <div className="rounded-lg border border-surface-border bg-surface-alt/40 p-3 space-y-2" data-passo-cidade={dados ? (dados.completo ? "completo" : "pendente") : erro ? "erro" : "carregando"}>
      <div className="flex flex-wrap items-center gap-2">
        <ListChecks className="w-4 h-4 text-acento shrink-0" aria-hidden />
        <h4 className="text-sm font-semibold text-ink" data-titulo-cidade>{nome ? `Passo a passo de ${nome}` : "Passo a passo da cidade"}</h4>
        {dados && <span className="text-xs text-ink-muted" data-via-cidade={dados.via ?? "NENHUMA"}>· {dados.rotuloVia}</span>}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => carregar(codigo!)} loading={carregando} disabled={carregando} data-atualizar-cidade>
          {!carregando && <RefreshCw className="w-3.5 h-3.5" aria-hidden />} Atualizar
        </Button>
      </div>
      {erro && <ErroAoCarregar compacto oque="o passo a passo" motivo={erro} onTentar={() => void carregar(codigo!)} data-erro-cidade />}
      {!dados && !erro && <p className="text-xs text-ink-muted">Consultando a prefeitura no emissor…</p>}
      {dados && (
        <ol className="space-y-1.5">
          {dados.passos.map((p) => {
            const I = ICONE[p.estado];
            return (
              <li key={p.id} className="flex items-start gap-2 text-xs" data-passo={p.id} data-estado-passo={p.estado}>
                <I.el className={cn("w-4 h-4 mt-px shrink-0", I.cor)} aria-label={I.rotulo} />
                <span className="min-w-0"><span className="font-medium text-ink">{p.titulo}.</span> <span className="text-ink-muted">{p.texto}</span></span>
              </li>
            );
          })}
        </ol>
      )}
      {dados?.completo && <p className="text-xs text-ok-texto font-medium" data-cidade-completa>Tudo o que a prefeitura pede está informado.</p>}
    </div>
  );
}
