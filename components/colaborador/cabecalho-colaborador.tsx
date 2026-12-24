"use client";

import { ExcluirRegistro } from "@/components/exclusao/excluir-registro";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Loader2, UserX, X } from "lucide-react";
import { usePainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AvisosImpacto, InativarRegistro } from "@/components/ui/inativar-registro";
import { StatusPill } from "@/components/ui/status-pill";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { InputData } from "@/components/ui/input-data";
import { toast } from "@/components/ui/avisos";
import { chaveHojeBR } from "@/lib/fuso";
import { MOTIVO_DEMISSAO_MAX, textoDemitido } from "@/lib/colaborador/demissao";

/**
 * O topo do colaborador como no Field: o nome, a situação e as ações Inativar, Demitir e X (no painel sobre a lista;
 * fora dele, a seta para a lista). Demitir pede a data e o motivo e passa pelas mesmas travas do Inativar; o demitido
 * mostra "Demitido em dd/mm/aaaa" e o botão vira Readmitir.
 */
export function CabecalhoColaborador({ id, nome, ativo, dataDemissao, motivoDemissao }: {
  id: string; nome: string; ativo: boolean; dataDemissao: string | null; motivoDemissao: string | null;
}) {
  const painel = usePainelSobreLista();
  const { pode } = usePermissoes();
  const [demitindo, setDemitindo] = useState(false);
  const demitido = !!dataDemissao;

  return (
    <header className="flex items-start justify-between mb-6 gap-x-3 gap-y-3 flex-wrap" data-cabecalho-colaborador>
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {!painel && (
          <Link href="/colaboradores" aria-label="Voltar" data-voltar className="mt-1 p-2 rounded-lg text-ink-muted hover:text-acento hover:bg-white transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight break-words" data-nome-colaborador>{nome}</h1>
          <div className="flex items-center gap-1.5 flex-wrap mt-1" data-situacao-colaborador>
            {demitido ? (
              <span title={motivoDemissao ?? undefined}><StatusPill tom="atrasado">{textoDemitido(dataDemissao!)}</StatusPill></span>
            ) : !ativo ? (
              <StatusPill tom="previsto">Inativo</StatusPill>
            ) : (
              <StatusPill tom="ok">Ativo</StatusPill>
            )}
          </div>
        </div>
      </div>
      {/* No celular as ações descem para a linha de baixo e o X continua no alto, à direita */}
      <div className="flex items-center gap-2 flex-wrap order-3 w-full sm:order-2 sm:w-auto" data-acoes-colaborador-topo>
        <InativarRegistro url={`/api/tecnicos/${id}`} modulo="equipes" acaoReativar="gerenciar" variante="botao" ativo={ativo} nome={nome} entidade="colaborador"
          className="min-h-[44px]"
          {...(demitido && { rotuloReativar: "Readmitir", textoReativar: "Reativar um demitido é readmitir: a data e o motivo da demissão saem, e ele volta às listas e aos seletores.", avisoConcluido: "Colaborador readmitido." })} />
        {!demitido && pode("equipes", "excluir") && (
          <button type="button" onClick={() => setDemitindo(true)} data-demitir-colaborador
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-atrasado/40 text-atrasado bg-white hover:bg-atrasado-claro text-sm font-medium">
            <UserX className="w-4 h-4" aria-hidden /> Demitir
          </button>
        )}
        <ExcluirRegistro tipo="colaborador" id={id} nome={nome} variante="botao" voltarPara="/colaboradores" />
      </div>
      {painel && (
        <button type="button" onClick={painel.fechar} aria-label="Fechar e voltar à lista" title="Fechar (Esc)" data-fechar-colaborador
          className="order-2 sm:order-3 shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-lg border border-surface-border bg-white text-ink-muted hover:text-ink hover:border-primary-300">
          <X className="w-5 h-5" aria-hidden />
        </button>
      )}
      <DemitirColaborador id={id} nome={nome} aberto={demitindo} onFechar={() => setDemitindo(false)} />
    </header>
  );
}

function DemitirColaborador({ id, nome, aberto, onFechar }: { id: string; nome: string; aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [data, setData] = useState(() => chaveHojeBR());
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  // O mesmo que o Inativar mostra: as OS em aberto, as equipes, os veículos e o usuário de login
  const { pode } = usePermissoes();
  const [impacto, setImpacto] = useState<{ bloqueio: string | null; avisos: string[]; usuarioVinculado: { email: string } | null } | null>(null);
  const [falhaVinculos, setFalhaVinculos] = useState("");
  const [inativarUsuario, setInativarUsuario] = useState(false);
  useEffect(() => {
    if (!aberto) return;
    let vale = true;
    setImpacto(null); setFalhaVinculos(""); setInativarUsuario(false);
    fetch(`/api/tecnicos/${id}/impacto`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (vale) { if (r.ok && d) setImpacto(d); else setFalhaVinculos(d?.erro ?? "Não foi possível verificar os vínculos."); } })
      .catch(() => { if (vale) setFalhaVinculos("Não foi possível verificar os vínculos."); });
    return () => { vale = false; };
  }, [aberto, id]);

  async function demitir() {
    setGravando(true); setErro("");
    try {
      const res = await fetch(`/api/tecnicos/${id}/demitir`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data, motivo, ...(inativarUsuario && { inativarUsuario: true }) }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível demitir. Tente de novo."); return; }
      onFechar();
      if (d.aviso) toast(d.aviso, "erro"); else toast("Colaborador demitido.");
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setGravando(false); }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={`Demitir ${nome}?`}>
      <div className="space-y-4" data-modal-demitir>
        <p className="text-sm text-ink-muted">Sai das listas e volta pelo filtro Demitidos. Nada é apagado; Readmitir desfaz.</p>
        {!impacto && !falhaVinculos && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Verificando vínculos…</p>}
        {falhaVinculos && <p className="text-sm text-atencao-texto" role="alert" data-falha-vinculos>{falhaVinculos}</p>}
        {impacto?.bloqueio
          ? <p className="text-sm text-atrasado-texto bg-atrasado-claro rounded-lg px-3 py-2" role="alert" data-bloqueio>{impacto.bloqueio}</p>
          : <AvisosImpacto avisos={impacto?.avisos} />}
        {!impacto?.bloqueio && impacto?.usuarioVinculado && pode("configuracoes", "gerenciar") && (
          <label className="flex items-start gap-2 text-sm text-ink bg-surface-alt rounded-lg px-3 py-2" data-inativar-usuario>
            <input type="checkbox" checked={inativarUsuario} onChange={(e) => setInativarUsuario(e.target.checked)} className="mt-0.5 w-4 h-4 rounded border-surface-border text-primary-600" />
            <span>Inativar também o usuário de login <strong>{impacto.usuarioVinculado.email}</strong></span>
          </label>
        )}
        <div className="block text-sm font-medium text-ink" data-campo="dataDemissao">
          Data da demissão
          <InputData value={data} onChange={setData} aria-label="Data da demissão" className="mt-1 block w-full sm:w-56" />
        </div>
        <label className="block text-sm font-medium text-ink">
          Motivo <span className="font-normal text-ink-muted">(opcional)</span>
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={MOTIVO_DEMISSAO_MAX} rows={3} data-campo="motivoDemissao"
            className="mt-1 block w-full rounded-lg border border-surface-border px-3 py-2 text-sm" />
        </label>
        {erro && <p className="text-sm text-atrasado" role="alert" data-erro-demitir>{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
          <Button type="button" variant="danger" onClick={demitir} loading={gravando} disabled={!data || (!impacto && !falhaVinculos) || !!impacto?.bloqueio} data-confirmar-demitir>Sim, demitir</Button>
        </div>
      </div>
    </Modal>
  );
}
