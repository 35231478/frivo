"use client";

/**
 * Parte 18e — MARCADORES e CONTRATANTE do orçamento, na aba Geral (as "Etiquetas" e o "Contratante" do Field).
 * Marcadores: as pílulas (bolinha na cor e o nome) e "+ Adicionar", que abre a lista da empresa com "Pesquisar".
 * Contratante: outro cliente cadastrado que contrata e paga; "Definir" abre a busca de clientes e "Tirar" limpa.
 * Cada mudança grava na hora e entra na linha do tempo do orçamento.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { toast } from "@/components/ui/avisos";
import { pesquisarPorNome } from "@/lib/os/ficha/dados-novos-field";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

export interface MarcadorOrc { id: string; nome: string; cor: string }

function Pilula({ m, onRemover }: { m: MarcadorOrc; onRemover?: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white pl-2 pr-1 py-0.5 text-xs font-medium text-ink" data-marcador-orcamento={m.id}>
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.cor }} aria-hidden />
      <span className="truncate max-w-[12rem]">{m.nome}</span>
      {onRemover
        ? <button type="button" onClick={onRemover} aria-label={`Remover o marcador ${m.nome}`} title="Remover" data-remover-marcador={m.id}
            className="w-5 h-5 rounded-full inline-flex items-center justify-center text-ink-subtle hover:bg-surface-page hover:text-ink"><X className="w-3 h-3" aria-hidden /></button>
        : <span className="w-1" />}
    </span>
  );
}

export function MarcadoresOrcamento({ orcamentoId, iniciais, opcoes, podeEditar }: {
  orcamentoId: string; iniciais: MarcadorOrc[]; opcoes: MarcadorOrc[]; podeEditar: boolean;
}) {
  const router = useRouter();
  const [marcados, setMarcados] = useState<MarcadorOrc[]>(iniciais);
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false); };
    // ROBO-36: o Esc fecha a lista e devolve o foco ao "Adicionar" (ia para o início da página)
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(false); botao.current?.focus(); } };
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  async function gravar(novos: MarcadorOrc[]) {
    setOcupado(true);
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}/marcadores`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: novos.map((m) => m.id) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar os marcadores. Tente de novo.", "erro"); return; }
      setMarcados(Array.isArray(d.marcadores) ? d.marcadores : novos);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(false); }
  }

  const alternar = (m: MarcadorOrc) => void gravar(marcados.some((x) => x.id === m.id) ? marcados.filter((x) => x.id !== m.id) : [...marcados, m]);
  const achados = pesquisarPorNome(opcoes, busca);

  return (
    <div data-marcadores-orcamento>
      <div className="relative flex flex-wrap items-center gap-1.5" ref={caixa}>
        {marcados.map((m) => <Pilula key={m.id} m={m} onRemover={podeEditar ? () => void gravar(marcados.filter((x) => x.id !== m.id)) : undefined} />)}
        {!marcados.length && !podeEditar && <span className="text-ink-muted">Sem marcadores</span>}
        {podeEditar && (
          <button type="button" ref={botao} onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-adicionar-marcador
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-acento px-2.5 py-0.5 text-xs font-semibold text-acento hover:bg-acento-claro">
            <Plus className="w-3.5 h-3.5" aria-hidden /> Adicionar
          </button>
        )}
        {aberto && (
          <div className="absolute left-0 top-full mt-1 z-20 w-72 max-w-[calc(100vw-3rem)] rounded-lg border border-surface-border bg-white shadow-card-hover p-2" data-lista-marcadores>
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar marcadores" autoFocus />
            <ul className="mt-2 max-h-56 overflow-y-auto">
              {!achados.length && (
                <li>{opcoes.length ? <SemResultado compacto frase="Nenhum marcador com esse nome." onLimpar={() => setBusca("")} data-sem-marcador /> : <PrimeiraVez compacto frase="Nenhum marcador cadastrado." data-sem-marcador />}</li>
              )}
              {achados.map((m) => {
                const marcado = marcados.some((x) => x.id === m.id);
                return (
                  <li key={m.id}>
                    <button type="button" onClick={() => alternar(m)} disabled={ocupado} aria-pressed={marcado} data-opcao-marcador={m.id}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-left hover:bg-surface-page disabled:opacity-60">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.cor }} aria-hidden />
                      <span className="flex-1 truncate">{m.nome}</span>
                      {marcado && <Check className="w-4 h-4 text-acento" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <LinkSePode semAcesso={null} href="/configuracoes/marcadores" className="mt-2 block border-t border-surface-linha pt-2 px-2 text-xs font-semibold text-acento hover:underline" data-gerenciar-marcadores>
              Gerenciar marcadores
            </LinkSePode>
          </div>
        )}
      </div>
    </div>
  );
}

export function ContratanteOrcamento({ orcamentoId, clienteId, inicial, podeEditar }: {
  orcamentoId: string; clienteId: string; inicial: { id: string; nome: string } | null; podeEditar: boolean;
}) {
  const router = useRouter();
  const [contratante, setContratante] = useState(inicial);
  const [escolhendo, setEscolhendo] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function gravar(contratanteId: string | null) {
    setOcupado(true);
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}/contratante`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contratanteId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar o contratante. Tente de novo.", "erro"); return; }
      setContratante(d.contratante ?? null);
      setEscolhendo(false);
      toast(d.contratante ? "Contratante definido." : "Contratante retirado.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(false); }
  }

  if (escolhendo) {
    return (
      <div className="space-y-2" data-escolher-contratante>
        <ClienteCombobox value="" excluirId={clienteId} onChange={(id) => { if (id) void gravar(id); }} />
        <button type="button" onClick={() => setEscolhendo(false)} disabled={ocupado} className="text-xs font-semibold text-ink-muted hover:underline" data-cancelar-contratante>
          Cancelar
        </button>
      </div>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2" data-contratante-orcamento={contratante?.id ?? ""}>
      {contratante ? <span>{contratante.nome}</span> : <span className="text-ink-muted">O próprio cliente</span>}
      {podeEditar && (
        <>
          <button type="button" onClick={() => setEscolhendo(true)} disabled={ocupado} className="text-xs font-semibold text-acento hover:underline" data-definir-contratante>
            {contratante ? "Trocar" : "Definir"}
          </button>
          {contratante && (
            <button type="button" onClick={() => void gravar(null)} disabled={ocupado} className="text-xs font-semibold text-ink-muted hover:underline" data-tirar-contratante>
              Tirar
            </button>
          )}
        </>
      )}
    </span>
  );
}
