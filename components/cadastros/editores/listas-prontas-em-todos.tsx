"use client";
/**
 * Configurações › Tipos de equipamento › Aplicar listas prontas: cria de uma vez o checklist de instalação, corretiva,
 * desinstalação, limpeza química e vistoria nos tipos de equipamento. Em cima, a lista de cada tipo de OS (já sugerida);
 * embaixo, a PRÉVIA do que cada tipo de equipamento recebe e do que fica como está. Só grava no botão.
 */
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { NOME_SERVICO_PRONTO, SERVICOS_PRONTOS, type ServicoPronto } from "@/lib/checklist/prontos";
import { modelosNovos, planejarProntos, totalDeModelos, type EscolhasProntas, type TipoEquipamentoDaPrevia } from "@/lib/checklist/prontos-em-todos";

interface Dados { tiposOs: { id: string; nome: string; sugestao: ServicoPronto | null }[]; tiposEquipamento: TipoEquipamentoDaPrevia[] }
const ROTA = "/api/tipos-equipamento/listas-prontas";
const SEM_CONEXAO = "Sem conexão. Tente de novo.";

export function ListasProntasEmTodos({ onFechar, onAplicado }: { onFechar: () => void; onAplicado: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [escolhas, setEscolhas] = useState<EscolhasProntas>({});
  const [fora, setFora] = useState<ReadonlySet<string>>(new Set());
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const r = await fetch(ROTA);
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok || !d) { setErro(d?.erro ?? "Não foi possível abrir as listas. Tente de novo."); return; }
        setDados(d);
        setEscolhas(Object.fromEntries((d as Dados).tiposOs.flatMap((t) => (t.sugestao ? [[t.id, t.sugestao]] : []))));
      } catch { if (vivo) setErro(SEM_CONEXAO); }
    })();
    return () => { vivo = false; };
  }, []);

  const plano = useMemo(() => planejarProntos(dados?.tiposEquipamento ?? [], escolhas), [dados, escolhas]);
  const marcados = plano.filter((p) => p.novos.length && !fora.has(p.tipoEquipamentoId));
  const total = totalDeModelos(marcados);

  function escolher(tipoOsId: string, v: string) {
    setEscolhas(({ [tipoOsId]: _antes, ...resto }) => (v ? { ...resto, [tipoOsId]: v as ServicoPronto } : resto));
  }
  function alternar(id: string) {
    setFora((f) => { const n = new Set(f); if (!n.delete(id)) n.add(id); return n; });
  }
  async function aplicar() {
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(ROTA, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escolhas, tiposEquipamentoIds: marcados.map((p) => p.tipoEquipamentoId) }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível aplicar as listas. Tente de novo."); return; }
      toast(d.criados ? `${modelosNovos(d.criados)} de checklist ${d.criados === 1 ? "criado" : "criados"} em ${d.tipos === 1 ? "1 tipo" : `${d.tipos} tipos`} de equipamento.` : "Nenhum modelo novo: tudo já estava montado.");
      onAplicado();
    } catch { setErro(SEM_CONEXAO); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto titulo="Aplicar listas prontas" tamanho="media" onFechar={onFechar}>
      <div className="space-y-5" data-listas-prontas>
        {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-listas>{erro}</p>}
        {!dados && !erro && <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ink-subtle" aria-label="Carregando" /></div>}
        {dados && (
          <>
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-ink inline-flex items-center gap-1.5">Lista por tipo de OS
                <Dica rotulo="Lista por tipo de OS" texto="Cada lista vira um modelo de checklist, que pode ser ajustado depois. A OS já iniciada segue com o checklist dela." /></h3>
              <ul className="divide-y divide-surface-border rounded-card border border-surface-border">
                {dados.tiposOs.map((t) => (
                  <li key={t.id} className="flex max-sm:flex-col sm:items-center justify-between gap-1 sm:gap-3 px-3 py-2 sm:py-1.5">
                    <span className="min-w-0 text-sm text-ink break-words">{t.nome}</span>
                    <Select aria-label={`Lista de ${t.nome}`} value={escolhas[t.id] ?? ""} onChange={(e) => escolher(t.id, e.target.value)} className="w-full sm:w-56 shrink-0" data-lista-do-tipo-os={t.id}>
                      <option value="">Checklist atual</option>
                      {SERVICOS_PRONTOS.map((s) => <option key={s} value={s}>{NOME_SERVICO_PRONTO[s]}</option>)}
                    </Select>
                  </li>
                ))}
              </ul>
            </section>
            <section className="space-y-2" data-previa-listas>
              <h3 className="text-sm font-semibold text-ink">Prévia</h3>
              <p className="text-sm text-ink-muted" data-resumo-listas>{total ? `${modelosNovos(total)} de checklist a criar. Os modelos da empresa não mudam.` : "Nenhum modelo a criar com esta escolha."}</p>
              <ul className="divide-y divide-surface-border rounded-card border border-surface-border">
                {plano.map((p) => (
                  <li key={p.tipoEquipamentoId} data-previa-tipo={p.tipoEquipamentoId}>
                    <label className="flex items-start gap-3 px-3 py-2.5 min-h-[44px] cursor-pointer">
                      <input type="checkbox" className="mt-0.5 w-4 h-4 accent-primary-600" checked={p.novos.length > 0 && !fora.has(p.tipoEquipamentoId)} disabled={!p.novos.length} onChange={() => alternar(p.tipoEquipamentoId)} />
                      <span className="min-w-0 text-sm">
                        <span className="block font-medium text-ink">{p.nome}</span>
                        {p.novos.length > 0 && <span className="block text-ink-muted" data-novos>Novos: {p.novos.map((n) => n.nome).join(", ")}</span>}
                        {p.mantidos.length > 0 && <span className="block text-ink-muted" data-mantidos>Já montados: {p.mantidos.map((m) => `${m.nome}${m.ativo ? "" : " (inativo)"}`).join(", ")}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
        <RodapeJanela>
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" onClick={() => void aplicar()} loading={salvando} disabled={!total} data-aplicar-listas>{total ? `Criar ${modelosNovos(total)}` : "Criar modelos"}</Button>
        </RodapeJanela>
      </div>
    </Modal>
  );
}
