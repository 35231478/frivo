"use client";

/**
 * MATERIAL PADRÃO no "Concluir atividade" (leva campo 05/12, item 16). Sem material lançado na atividade, a lista
 * pronta (material padrão × equipamentos concluídos), com a quantidade editável e cada linha removível: "Lançar
 * material" grava pelo MESMO caminho do lançamento de material (fila do aparelho, baixa no servidor). Sem lançar, a
 * conclusão segue e o servidor deixa "Material sugerido, a conferir" no histórico da OS, sem baixar estoque.
 */
import { useMemo, useState } from "react";
import { PackageCheck, X } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { QTD_MAX } from "@/lib/tecnico/materiais";
import { arred } from "@/lib/estoque/regras";
import { lerNumero } from "@/components/tecnico/equipamento";
import {
  DICA_MATERIAL_PADRAO, TITULO_MATERIAL_PADRAO, sugerirAoConcluir, sugestaoDeMaterial, type LinhaSugerida, type MaterialPadraoRetrato,
} from "@/lib/tecnico/material-padrao";
import type { ExecucaoTela } from "@/lib/tecnico/offline/tipos";

// A mesma leitura do número do "Materiais usados" (lib do app): "0,5" e "2"; a quantidade aparece sem separador de milhar
const lerQtd = (v: string) => lerNumero(v) ?? Number.NaN;
const qtdOk = (n: number) => Number.isFinite(n) && n > 0 && n <= QTD_MAX;
const mostrarQtd = (n: number) => String(n).replace(".", ",");

/** A lista que o app mostraria agora (vazia = nada a mostrar) */
export function sugestaoDaTela(x: ExecucaoTela, mp: MaterialPadraoRetrato | null | undefined): LinhaSugerida[] {
  const concluidos = (x.equipamentos ?? []).filter((e) => e.feito).map((e) => ({ id: e.equipamento.id, titulo: e.equipamento.titulo }));
  const linhas = sugestaoDeMaterial(mp, concluidos);
  return sugerirAoConcluir((x.materiais ?? []).length, linhas) ? linhas : [];
}

export function MaterialPadraoNaConclusao({ x, mp, onLancar }: {
  x: ExecucaoTela; mp: MaterialPadraoRetrato | null | undefined;
  /** Grava as linhas como materiais lançados (o mesmo caminho do "Materiais usados") */
  onLancar: (linhas: LinhaSugerida[]) => Promise<void>;
}) {
  const base = useMemo(() => sugestaoDaTela(x, mp), [x, mp]);
  const [qtds, setQtds] = useState<Record<string, string>>({});
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [gravando, setGravando] = useState(false);
  if (!base.length) return null;
  const linhas = base.filter((l) => !fora.has(l.chave)).map((l) => ({ ...l, texto: qtds[l.chave] ?? mostrarQtd(l.quantidade) }));
  const invalida = linhas.some((l) => !qtdOk(lerQtd(l.texto)));
  async function lancar() {
    if (!linhas.length || invalida) return;
    setGravando(true);
    try {
      await onLancar(linhas.map(({ texto, ...l }) => ({ ...l, quantidade: arred(lerQtd(texto)) })));
      toast(linhas.length === 1 ? "Material lançado." : `${linhas.length} materiais lançados.`);
    } finally { setGravando(false); }
  }
  // Agrupado por equipamento, na ordem da lista
  const grupos = linhas.reduce<{ id: string; nome: string; linhas: typeof linhas }[]>((gs, l) => {
    const g = gs.find((x) => x.id === l.equipamentoId);
    if (g) g.linhas.push(l); else gs.push({ id: l.equipamentoId, nome: l.equipamento, linhas: [l] });
    return gs;
  }, []);
  return (
    <section className="rounded-card border border-surface-border bg-white p-3 space-y-3" data-material-padrao>
      <div>
        <h3 className="text-sm font-semibold text-ink">{TITULO_MATERIAL_PADRAO}</h3>
        <p className="text-xs text-ink-muted" data-dica-material-padrao>{DICA_MATERIAL_PADRAO}</p>
      </div>
      {grupos.map((g) => (
        <div key={g.id} className="space-y-1" data-material-padrao-equip={g.id}>
          <p className="text-sm font-medium text-ink">{g.nome}</p>
          <ul className="space-y-1">
            {g.linhas.map((l) => {
              const ruim = !qtdOk(lerQtd(l.texto));
              return (
                <li key={l.chave} className="flex items-center gap-2" data-linha-material-padrao={l.chave}>
                  <span className="flex-1 min-w-0 text-sm text-ink truncate">{l.nome}</span>
                  <input inputMode="decimal" autoComplete="off" aria-label={`Quantidade de ${l.nome} em ${l.equipamento}`} value={l.texto}
                    onChange={(e) => setQtds((q) => ({ ...q, [l.chave]: e.target.value }))} aria-invalid={ruim || undefined} data-qtd-material-padrao
                    className={`w-20 rounded-card border bg-surface px-2 py-2 text-base text-right tabular-nums ${ruim ? "border-atrasado ring-1 ring-atrasado" : "border-surface-border"}`} />
                  <span className="w-8 text-sm text-ink-muted">{l.unidade}</span>
                  <button type="button" onClick={() => setFora((f) => new Set(f).add(l.chave))} aria-label={`Tirar ${l.nome} de ${l.equipamento}`} data-tirar-material-padrao
                    className="w-10 h-10 inline-flex items-center justify-center rounded-card text-ink-muted active:bg-surface-alt touch-target">
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {!linhas.length && <p className="text-sm text-ink-muted" data-material-padrao-vazio>Nenhum material na lista.</p>}
      {invalida && <p className="text-xs text-atrasado-texto" data-qtd-material-padrao-invalida>Informe quantidades maiores que zero, como 1 ou 0,5.</p>}
      <button type="button" onClick={lancar} disabled={gravando || invalida || !linhas.length} data-lancar-material-padrao
        className="w-full rounded-card border border-primary-200 bg-primary-50 text-primary-700 min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 touch-target">
        <PackageCheck className="w-5 h-5" aria-hidden /> Lançar material ({linhas.length})
      </button>
    </section>
  );
}
