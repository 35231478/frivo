"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cpu, Link2, Link2Off, Loader2, Repeat, X } from "lucide-react";
import { BuscaSelect } from "@/components/ui/busca-select";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez } from "@/components/ui/sem-dado";

/**
 * A24/A30: a UNIDADE EXTERNA na ficha do equipamento (Ficha técnica).
 *  - unidade interna (split, evaporadora, cassete, piso-teto) ou já ligada: o cartão "Unidade externa" com Ligar
 *    unidade externa, Trocar e Desligar (a condensadora do mesmo cliente) e os dados da externa do próprio cadastro;
 *  - condensadora: "Evaporadoras ligadas", com Ligar evaporadora e Desligar em cada uma.
 * Mudar é de quem tem Equipamentos › Editar (o servidor confere: PUT /api/equipamentos/[id]/ligacao).
 */
export interface LigacaoNaFicha { id: string; rotulo: string }

interface Props {
  equipamentoId: string;
  /** É a condensadora (ehUnidadeExterna) */
  externo: boolean;
  /** É uma unidade interna (ehUnidadeInterna): mostra o cartão mesmo sem nada ligado */
  interno: boolean;
  ligadaA: LigacaoNaFicha | null;
  internas: LigacaoNaFicha[];
  externa: { marca: string | null; modelo: string | null; numeroSerie: string | null; local: string | null };
  unidadeId: string;
  podeEditar: boolean;
}

type Opcao = { id: string; rotulo: string; ligadaA: string | null };

export function UnidadeExternaLigacao({ equipamentoId, externo, interno, ligadaA, internas, externa, unidadeId, podeEditar }: Props) {
  // Cadastrar a condensadora pede Equipamentos › Criar (sem ela a página nova volta para a lista); ao salvar, volta a esta ficha
  const podeCriar = usePermissoes().pode("equipamentos", "criar");
  const router = useRouter();
  const [escolhendo, setEscolhendo] = useState(false);
  const [opcoes, setOpcoes] = useState<Opcao[] | null>(null);
  const [escolhido, setEscolhido] = useState("");
  const [salvando, setSalvando] = useState(false);
  const temDadosExterna = !!(externa.marca || externa.modelo || externa.numeroSerie || externa.local);

  async function abrirEscolha() {
    setEscolhendo(true);
    setEscolhido("");
    setOpcoes(null);
    try {
      const r = await fetch(`/api/equipamentos/${equipamentoId}/ligacao`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível carregar os equipamentos. Tente de novo.", "erro"); setEscolhendo(false); return; }
      setOpcoes(Array.isArray(d.opcoes) ? d.opcoes : []);
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
      setEscolhendo(false);
    }
  }

  async function gravar(corpo: Record<string, unknown>, sucesso: string) {
    setSalvando(true);
    try {
      const r = await fetch(`/api/equipamentos/${equipamentoId}/ligacao`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast(sucesso);
      setEscolhendo(false);
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setSalvando(false);
    }
  }

  async function desligarDaCondensadora() {
    if (!ligadaA) return;
    const ok = await confirmar({ titulo: "Desligar a unidade externa", mensagem: `Este equipamento deixa de estar ligado a ${ligadaA.rotulo}. Os dois cadastros continuam.`, confirmarTexto: "Desligar" });
    if (ok) gravar({ ligadaAId: null }, "Unidade externa desligada.");
  }

  async function desligarEvaporadora(i: LigacaoNaFicha) {
    const ok = await confirmar({ titulo: "Desligar a evaporadora", mensagem: `${i.rotulo} deixa de estar ligada a esta condensadora. Os dois cadastros continuam.`, confirmarTexto: "Desligar" });
    if (ok) gravar({ remover: [i.id] }, "Evaporadora desligada.");
  }

  const escolha = escolhendo && (
    <div className="mt-3 rounded-lg border border-primary-200 bg-primary-50/40 p-3 space-y-2" data-escolher-ligacao>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink">{externo ? "Ligar evaporadora" : ligadaA ? "Trocar a unidade externa" : "Ligar unidade externa"}</p>
        <button type="button" onClick={() => setEscolhendo(false)} aria-label="Fechar" className="p-1 text-ink-muted hover:text-ink"><X className="w-4 h-4" /></button>
      </div>
      {opcoes === null ? (
        <p className="text-sm text-ink-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>
      ) : opcoes.length === 0 ? (
        <PrimeiraVez compacto frase={externo ? "Nenhuma unidade interna deste cliente para ligar." : "Nenhuma condensadora cadastrada neste cliente."} data-sem-opcoes
          acao={!externo && podeCriar && <AcaoVazio rotulo="Nova condensadora" data-cadastrar-condensadora href={`/equipamentos/novo?unidadeId=${unidadeId}&de=${encodeURIComponent(`/equipamentos/${equipamentoId}`)}`} />} />
      ) : (
        <div className="flex flex-col sm:flex-row gap-2">
          <BuscaSelect
            className="flex-1 min-w-0"
            value={escolhido}
            onChange={setEscolhido}
            options={opcoes.map((o) => ({ value: o.id, label: o.ligadaA ? `${o.rotulo} (hoje ligada a ${o.ligadaA})` : o.rotulo }))}
            placeholder={externo ? "Escolha a evaporadora…" : "Escolha a condensadora…"}
          />
          <button
            type="button" disabled={!escolhido || salvando} data-confirmar-ligacao
            onClick={() => gravar(externo ? { adicionar: [escolhido] } : { ligadaAId: escolhido }, externo ? "Evaporadora ligada." : "Unidade externa ligada.")}
            className="inline-flex items-center justify-center gap-1.5 bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white text-sm font-semibold rounded-lg px-4 py-2"
          >
            {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />} Ligar
          </button>
        </div>
      )}
    </div>
  );

  // ── A condensadora: as evaporadoras ligadas ──
  if (externo) {
    return (
      <section className="bg-white rounded-card border border-surface-border p-4" data-internas-ligadas>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><Cpu className="w-4 h-4 text-primary-500" /> Evaporadoras ligadas ({internas.length})</h3>
          {podeEditar && !escolhendo && (
            <button type="button" onClick={abrirEscolha} data-ligar-evaporadora className="text-xs font-medium text-primary-600 hover:text-primary-700 inline-flex items-center gap-1"><Link2 className="w-3.5 h-3.5" /> Ligar evaporadora</button>
          )}
        </div>
        {internas.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhuma evaporadora ligada." />
        ) : (
          <ul className="divide-y divide-surface-border">
            {internas.map((i) => (
              <li key={i.id} className="py-2 flex items-center justify-between gap-2">
                <Link href={`/equipamentos/${i.id}`} className="text-sm text-primary-600 hover:text-primary-700 min-w-0 break-words">{i.rotulo}</Link>
                {podeEditar && (
                  <button type="button" onClick={() => desligarEvaporadora(i)} disabled={salvando} data-desligar-evaporadora={i.id} className="shrink-0 text-xs text-ink-muted hover:text-atrasado inline-flex items-center gap-1"><Link2Off className="w-3.5 h-3.5" /> Desligar</button>
                )}
              </li>
            ))}
          </ul>
        )}
        {escolha}
      </section>
    );
  }

  // ── A unidade interna: a condensadora ligada e os dados da externa ──
  if (!interno && !ligadaA && !temDadosExterna) return null;
  const itens = [
    { label: "Marca", valor: externa.marca },
    { label: "Modelo", valor: externa.modelo },
    { label: "Nº de série", valor: externa.numeroSerie, mono: true },
    { label: "Local", valor: externa.local },
  ].filter((i) => i.valor);
  return (
    <section className="bg-white rounded-card border border-surface-border p-4" data-unidade-externa>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><Cpu className="w-4 h-4 text-primary-500" /> Unidade externa</h3>
        {podeEditar && !escolhendo && (
          <div className="flex items-center gap-3">
            {ligadaA ? (
              <>
                <button type="button" onClick={abrirEscolha} data-trocar-externa className="text-xs font-medium text-primary-600 hover:text-primary-700 inline-flex items-center gap-1"><Repeat className="w-3.5 h-3.5" /> Trocar</button>
                <button type="button" onClick={desligarDaCondensadora} disabled={salvando} data-desligar-externa className="text-xs font-medium text-ink-muted hover:text-atrasado inline-flex items-center gap-1"><Link2Off className="w-3.5 h-3.5" /> Desligar</button>
              </>
            ) : (
              <button type="button" onClick={abrirEscolha} data-ligar-externa className="text-xs font-medium text-primary-600 hover:text-primary-700 inline-flex items-center gap-1"><Link2 className="w-3.5 h-3.5" /> Ligar unidade externa</button>
            )}
          </div>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <div className="min-w-0 col-span-2">
          <dt className="text-[11px] text-ink-muted uppercase tracking-wide">Ligada a</dt>
          <dd className={cn("text-sm mt-0.5 break-words", ligadaA ? "font-medium" : "text-ink-subtle")}>
            {ligadaA
              ? <Link href={`/equipamentos/${ligadaA.id}`} className="text-primary-600 hover:text-primary-700" data-ligada-a-ficha>{ligadaA.rotulo}</Link>
              : "Sem condensadora ligada"}
          </dd>
        </div>
        {itens.map((i) => (
          <div key={i.label} className="min-w-0">
            <dt className="text-[11px] text-ink-muted uppercase tracking-wide">{i.label}</dt>
            <dd className={cn("text-sm text-ink font-medium mt-0.5 break-words", i.mono && "font-mono text-[13px]")}>{i.valor}</dd>
          </div>
        ))}
      </dl>
      {escolha}
    </section>
  );
}
