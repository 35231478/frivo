"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MSG_SEM_CONEXAO_ENVIO, enviarArquivo, prepararArquivo, type OpcoesPreparar, type Preparado, type ResultadoEnvio } from "@/lib/anexos-enviar";
import { plural } from "@/lib/texto/plural";

interface Falha { arquivo: File; erro: string; tentar: boolean; campos: Record<string, string> }

/**
 * Enviar um ou vários arquivos, um por pedido: o que falha não derruba os outros, fica na lista com o motivo e pode ser
 * tentado de novo. Sem conexão, os que faltam esperam na lista e saem sozinhos quando ela volta.
 * `aoEnviar` recebe a resposta da rota a cada arquivo gravado.
 */
export function useEnvioAnexos<T = any>({ url, preparar, conferir, mandar, aoEnviar, aoTerminar, vagas }: {
  url: string; preparar?: OpcoesPreparar;
  /** No lugar do preparo comum: a tela com limite próprio (vídeo e documento grande da OS) */
  conferir?: (arquivo: File) => Promise<Preparado>;
  /** No lugar do envio num pedido só: em partes, com o andamento em % */
  mandar?: (arquivo: File, andamento: (porcento: number) => void) => Promise<ResultadoEnvio>;
  aoEnviar: (dados: T, arquivo: File) => void; aoTerminar?: (enviados: number) => void;
  /** Quantos ainda cabem (sem valor, sem limite) */
  vagas?: { restam: number; maximo: number };
}) {
  const [progresso, setProgresso] = useState<{ feito: number; total: number; nome?: string; porcento?: number } | null>(null);
  const [falhas, setFalhas] = useState<Falha[]>([]);
  const [repetidos, setRepetidos] = useState<string[]>([]);
  const ocupado = useRef(false);
  const atual = useRef({ url, preparar, conferir, mandar, aoEnviar, aoTerminar, vagas });
  atual.current = { url, preparar, conferir, mandar, aoEnviar, aoTerminar, vagas };

  const rodar = useCallback(async (itens: { arquivo: File; campos: Record<string, string>; pronto?: boolean }[]) => {
    if (ocupado.current || !itens.length) return;
    ocupado.current = true;
    const ruins: Falha[] = [], iguais: string[] = [];
    let enviados = 0, semRede = false;
    const limite = atual.current.vagas;
    setProgresso({ feito: 0, total: itens.length });
    try {
      for (const [i, { arquivo, campos }] of itens.entries()) {
        if (limite && enviados >= limite.restam) {
          ruins.push({ arquivo, campos, tentar: false, erro: `Não coube: o limite é de ${limite.maximo} anexos.` });
        } else if (semRede) {
          ruins.push({ arquivo, campos, tentar: true, erro: MSG_SEM_CONEXAO_ENVIO });
        } else {
          const { conferir, mandar } = atual.current;
          const p = conferir ? await conferir(arquivo) : await prepararArquivo(arquivo, atual.current.preparar);
          if (!p.ok) ruins.push({ arquivo, campos, tentar: false, erro: p.erro });
          else {
            const r = mandar
              ? await mandar(p.arquivo, (porcento) => setProgresso({ feito: i, total: itens.length, nome: p.arquivo.name, porcento }))
              : await enviarArquivo<any>(atual.current.url, p.arquivo, campos);
            if (!r.ok) {
              ruins.push({ arquivo, campos, tentar: r.tentarDeNovo, erro: r.erro });
              semRede = r.erro === MSG_SEM_CONEXAO_ENVIO && typeof navigator !== "undefined" && navigator.onLine === false;
            } else if ((Array.isArray(r.dados) ? r.dados[0] : r.dados)?.repetido) iguais.push(arquivo.name);
            else { enviados++; atual.current.aoEnviar(r.dados, p.arquivo); }
          }
        }
        setProgresso({ feito: i + 1, total: itens.length });
      }
    } finally {
      ocupado.current = false;
      setProgresso(null); setFalhas((fs) => [...fs, ...ruins]); setRepetidos(iguais);
      atual.current.aoTerminar?.(enviados);
    }
  }, []);

  const enviar = useCallback((arquivos: readonly File[], campos: Record<string, string> = {}) => {
    setFalhas((fs) => fs.filter((f) => f.tentar)); // o recusado de antes sai; o que caiu espera o "Tentar de novo"
    return rodar(arquivos.map((arquivo) => ({ arquivo, campos })));
  }, [rodar]);
  const pendentes = useRef(falhas); pendentes.current = falhas;
  const tentarDeNovo = useCallback(async () => {
    if (ocupado.current) return;
    const lista = pendentes.current;
    setFalhas(lista.filter((f) => !f.tentar));
    await rodar(lista.filter((f) => f.tentar));
  }, [rodar]);
  const esperando = falhas.some((f) => f.erro === MSG_SEM_CONEXAO_ENVIO);
  useEffect(() => {
    if (!esperando) return;
    const voltou = () => { void tentarDeNovo(); };
    window.addEventListener("online", voltou);
    return () => window.removeEventListener("online", voltou);
  }, [esperando, tentarDeNovo]);

  return { enviar, enviando: !!progresso, progresso, falhas, repetidos, tentarDeNovo, dispensar: () => { setFalhas([]); setRepetidos([]); } };
}

/** O andamento, os que já estavam anexados e os que não foram, com o motivo de cada um */
export function SituacaoDoEnvio({ envio }: { envio: ReturnType<typeof useEnvioAnexos> }) {
  const { progresso, falhas, repetidos } = envio;
  if (progresso?.porcento !== undefined) {
    const { nome, porcento, feito, total } = progresso;
    return (
      <div role="status" data-envio-anexo>
        <p className="flex gap-1 text-sm text-ink"><span className="truncate">Enviando {nome}</span><span className="shrink-0">: {porcento}%{total > 1 && ` (${feito + 1} de ${total})`}</span></p>
        <div className="mt-1 h-2 rounded-full bg-surface-page overflow-hidden" role="progressbar" aria-label="Envio do anexo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcento}>
          <div className="h-full bg-acento transition-all" style={{ width: `${porcento}%` }} />
        </div>
      </div>
    );
  }
  if (progresso) {
    return progresso.total > 1 ? (
      <p className="flex items-center gap-2 text-sm text-ink-muted" role="status" data-envio-andamento>
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Enviando {Math.min(progresso.feito + 1, progresso.total)} de {progresso.total}
      </p>
    ) : null;
  }
  if (!falhas.length && !repetidos.length) return null;
  const tentar = falhas.some((f) => f.tentar);
  return (
    <div className="space-y-2" data-envio-situacao>
      {repetidos.length > 0 && (
        <p className="rounded-lg bg-surface-alt px-3 py-2 text-sm text-ink" role="status" data-envio-repetidos>
          {repetidos.length === 1 ? <>“<span className="break-all">{repetidos[0]}</span>” já estava anexado.</> : `${repetidos.length} arquivos já estavam anexados.`}
        </p>
      )}
      {falhas.length > 0 && (
        <div className="rounded-lg border border-atrasado/20 bg-atrasado-claro px-3 py-2 text-sm text-atrasado-texto" role="alert" data-envio-falhas>
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium">{plural(falhas.length, "arquivo não enviado", "arquivos não enviados")}</p>
            <button type="button" onClick={envio.dispensar} aria-label="Fechar aviso" className="-mr-1 rounded p-1 hover:bg-white/60"><X className="h-4 w-4" aria-hidden /></button>
          </div>
          <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
            {falhas.map((f, i) => <li key={i} data-envio-falha><span className="break-all">“{f.arquivo.name}”</span>: {f.erro}</li>)}
          </ul>
          {tentar && (
            <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={() => void envio.tentarDeNovo()} data-envio-tentar>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Tentar de novo
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
