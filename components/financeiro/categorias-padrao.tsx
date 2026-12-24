"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Info, RotateCcw, X, Zap } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { categoriaSugerida, OPERACOES_DA_TELA, type CategoriaPlano, type SecaoOperacao } from "@/lib/financeiro/plano-categorias";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const SECOES: { id: SecaoOperacao; titulo: string; texto: string; aviso?: string }[] = [
  { id: "FINANCEIRA", titulo: "Operações financeiras", texto: "A categoria de cada operação, quando ela for registrada no recebimento ou no pagamento.",
    aviso: "A troca muda também a DRE dos meses passados, com o que já foi registrado." },
  { id: "FRIVO", titulo: "Receitas automáticas", texto: "A conta a receber que o Frivo cria sozinho já nasce com esta categoria." },
  { id: "FRIVO_DESPESA", titulo: "Despesas automáticas", texto: "A conta a pagar que o Frivo cria sozinho já nasce com esta categoria." },
];

/**
 * Configurar categorias financeiras padrão: para cada operação, a categoria que entra sozinha. Sem
 * nada gravado, a operação vem com a sugestão do plano padrão (a categoria de mesmo nome), com o raio dentro do campo,
 * para revisar; trocada ou limpa, a seta traz a sugestão de volta. As operações do Conta Azul vêm primeiro. Salvar grava o que está na tela. Vazio = a conta nasce sem categoria, como antes.
 */
export function ConfigurarCategoriasPadrao({ aberto, onFechar, itens, podeEditar }: {
  aberto: boolean; onFechar: () => void; itens: CategoriaPlano[]; podeEditar: boolean;
}) {
  const [gravados, setGravados] = useState<Record<string, string> | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [avisoDre, setAvisoDre] = useState(true);

  useEffect(() => {
    if (!aberto) return;
    setGravados(null); setFalhou(null);
    void (async () => {
      const r = await fetch("/api/categorias-financeiras/padrao", { cache: "no-store" }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (!r?.ok) { setFalhou(d?.erro ?? "Sem conexão. Tente de novo."); return; }
      const g = (d?.padroes ?? {}) as Record<string, string>;
      setGravados(g);
      setValores(Object.fromEntries(OPERACOES_DA_TELA.map((o) => [o.id, g[o.id] ?? categoriaSugerida(o, itens)?.id ?? ""])));
    })();
  }, [aberto, itens, tentativa]);

  const mudou = useMemo(() => !!gravados && OPERACOES_DA_TELA.some((o) => (valores[o.id] ?? "") !== (gravados[o.id] ?? "")), [gravados, valores]);

  const salvar = async () => {
    setSalvando(true);
    try {
      const r = await fetch("/api/categorias-financeiras/padrao", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ padroes: Object.fromEntries(OPERACOES_DA_TELA.map((o) => [o.id, valores[o.id] || null])) }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      setGravados(d.padroes);
      toast("Categorias padrão salvas.");
      onFechar();
    } finally { setSalvando(false); }
  };

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar} titulo="Configurar categorias financeiras padrão" largura="w-full sm:max-w-2xl" setaVoltar alteracoesNaoSalvas={mudou}
      rodape={
        <div className="flex justify-between gap-2 w-full">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          {podeEditar && <Button onClick={salvar} loading={salvando} disabled={!gravados} data-salvar-padrao>Salvar</Button>}
        </div>
      }
    >
      {!gravados ? (
        falhou ? <ErroAoCarregar oque="as categorias padrão" motivo={falhou} onTentar={() => setTentativa((n) => n + 1)} /> : <p className="text-sm text-ink-muted p-4">Carregando…</p>
      ) : (
        <div className="space-y-6" data-categorias-padrao>
          {avisoDre && (
            <div className="flex items-start gap-2 rounded-lg border border-acento/30 bg-acento-claro px-3 py-2.5 text-sm text-ink" data-aviso-dre>
              <Info className="w-4 h-4 mt-0.5 shrink-0 text-acento" aria-hidden />
              <p className="min-w-0 flex-1">
                <strong className="block">A categoria só aparece na DRE pela linha a que está vinculada</strong>
                Confira o vínculo de cada uma em <Link href="/financeiro/relatorios/dre/configurar" className="font-medium text-acento underline">DRE Gerencial › Configurar DRE</Link>.
              </p>
              <button type="button" onClick={() => setAvisoDre(false)} aria-label="Fechar aviso" className="p-1 -m-1 text-ink-muted hover:text-ink"><X className="w-4 h-4" /></button>
            </div>
          )}
          {SECOES.map((s) => (
            <section key={s.id} className="space-y-2">
              <div>
                <h3 className="text-sm font-semibold text-ink">{s.titulo}</h3>
                <p className="text-xs text-ink-muted">{s.texto}</p>
                {s.aviso && <p className="text-xs text-atencao-texto" data-aviso-passado>{s.aviso}</p>}
              </div>
              <div className="border border-surface-border rounded-lg overflow-hidden">
                <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 px-3 py-2 bg-surface-alt text-xs font-medium text-ink-muted">
                  <span>Operação</span><span>Vincular à categoria</span>
                </div>
                {OPERACOES_DA_TELA.filter((o) => o.secao === s.id).map((o) => {
                  const sugestao = categoriaSugerida(o, itens);
                  const sugerida = !!sugestao && valores[o.id] === sugestao.id;
                  const usar = (v: string) => setValores((x) => ({ ...x, [o.id]: v }));
                  return (
                    <div key={o.id} data-operacao={o.id} className="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1.5 sm:gap-3 sm:items-center px-3 py-2.5 border-t border-surface-border first:border-t-0">
                      <span className="text-sm text-ink flex items-center gap-1.5">{o.rotulo} <Dica rotulo={o.rotulo} texto={o.ajuda} /></span>
                      <SeletorCategoria
                        tipo={o.tipo} valor={valores[o.id] || null} itens={itens as ItemCadastro[]} vazio="Sem categoria" semCriar disabled={!podeEditar} onChange={usar}
                        selo={sugerida ? <Zap className="w-3.5 h-3.5 text-acento" aria-label="Categoria sugerida" data-sugerida />
                          : sugestao && podeEditar ? (
                            <span role="button" tabIndex={-1} title={`Voltar à sugestão: ${sugestao.nome}`} aria-label={`Voltar à sugestão: ${sugestao.nome}`} data-voltar-sugestao={o.id}
                              className="p-0.5 -m-0.5 rounded text-acento hover:text-acento-hover" onClick={(e) => { e.stopPropagation(); usar(sugestao.id); }}>
                              <RotateCcw className="w-3.5 h-3.5" />
                            </span>
                          ) : undefined}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </Drawer>
  );
}
