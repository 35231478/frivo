"use client";

import { confirmar } from "@/components/ui/avisos";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Calculator, ExternalLink, Link2, Unlink, X } from "lucide-react";
import { formatarData, formatarMoeda, cn, LABELS_STATUS_ORCAMENTO, CLASSE_STATUS_ORCAMENTO } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { OsNovoOrcamento } from "@/components/os/os-novo-orcamento";

interface OrcamentoVinculado {
  id: string; // OrcamentoOs.id (relação)
  orcamento: {
    id: string;
    codigo: string;
    nome: string;
    status: string;
    /** Sem Orçamentos › Visualizar (ou de outro vendedor), o servidor não manda o valor nem o link: só o código e a situação */
    semAcesso?: boolean;
    totalGeral?: unknown;
    criadoEm: Date | string;
    validadeEm?: Date | string | null;
    tokenPublico?: string;
  };
}

interface OrcamentoDisponivel {
  id: string;
  codigo: string;
  nome: string;
  status: string;
  totalGeral: unknown;
}

interface OsOrcamentosVinculadosProps {
  osId: string;
  clienteId: string;
  /** Nº da OS (título da gaveta "Criar orçamento") */
  numeroOs?: string;
  vinculados: OrcamentoVinculado[];
}

export function OsOrcamentosVinculados({ osId, clienteId, numeroOs, vinculados: iniciais }: OsOrcamentosVinculadosProps) {
  const router = useRouter();
  const { pode } = usePermissoes();
  // Loja de Módulos: com Orçamentos desligado, as propostas já ligadas continuam na lista (histórico); ligar,
  // desligar e criar nova somem (a API também recusa com o módulo)
  const temOrcamentos = useModulos().tem("orcamentos");
  const podeVincular = pode("ordens", "editar") && pode("orcamentos", "visualizar") && temOrcamentos;
  const [vinculados, setVinculados] = useState(iniciais);
  // Depois de vincular/criar, o router.refresh() traz a lista do servidor: a tela acompanha
  useEffect(() => { setVinculados(iniciais); }, [iniciais]);
  const [mostraVincular, setMostraVincular] = useState(false);
  const [disponiveis, setDisponiveis] = useState<OrcamentoDisponivel[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!mostraVincular) return;
    setCarregando(true);
    fetch(`/api/ordens/${osId}/orcamentos`)
      .then((r) => r.json())
      .then(setDisponiveis)
      .catch(() => {})
      .finally(() => setCarregando(false));
  }, [mostraVincular, osId]);

  async function vincular(orcamentoId: string) {
    setSalvando(orcamentoId); setErro("");
    try {
      const res = await fetch(`/api/ordens/${osId}/orcamentos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orcamentoId }),
      });
      if (res.ok) {
        setMostraVincular(false);
        router.refresh();
      } else {
        setErro((await res.json().catch(() => null))?.erro ?? "Não foi possível vincular o orçamento.");
      }
    } catch { setErro("Erro de conexão. Tente novamente."); } finally {
      setSalvando(null);
    }
  }

  async function desvincular(orcamentoId: string, codigo: string) {
    if (!(await confirmar({ titulo: "Remover da OS?", mensagem: `O orçamento ${codigo} deixa de estar ligado a esta OS. Ele não é apagado: continua em Orçamentos.`, perigo: true, confirmarTexto: "Remover da OS" }))) return;
    setSalvando(orcamentoId); setErro("");
    try {
      const res = await fetch(`/api/ordens/${osId}/orcamentos?orcamentoId=${orcamentoId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setVinculados((prev) => prev.filter((v) => v.orcamento.id !== orcamentoId));
        router.refresh();
      } else {
        setErro((await res.json().catch(() => null))?.erro ?? "Não foi possível remover o orçamento da OS.");
      }
    } catch { setErro("Erro de conexão. Tente novamente."); } finally {
      setSalvando(null);
    }
  }

  // Field: "Adicionar orçamento" abre o construtor do comercial numa gaveta, sem sair da OS (o orçamento já nasce ligado)
  const adicionar = pode("orcamentos", "criar") && temOrcamentos ? (
    <OsNovoOrcamento
      osId={osId} numeroOs={numeroOs ?? "OS"} rotuloField
      onCriado={(orc) => {
        setVinculados((prev) => prev.some((v) => v.orcamento.id === orc.id) ? prev : [...prev, { id: `novo-${orc.id}`, orcamento: orc }]);
        router.refresh();
      }}
    />
  ) : null;
  // Frivo: ligar um orçamento que já existe (do mesmo cliente, em rascunho ou enviado)
  const vincularExistente = podeVincular ? (
    <Button variant="outline" size="sm" onClick={() => setMostraVincular((v) => !v)} aria-expanded={mostraVincular} data-vincular-orcamento>
      <Link2 className="w-4 h-4" /> Vincular existente
    </Button>
  ) : null;

  return (
    <div className="space-y-4" data-aba-orcamentos>
      {erro && <p className="text-sm text-atrasado bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-erro-vinculo>{erro}</p>}
      {/* OS igual ao Field: "Orçamentos (n)" e "Adicionar orçamento" no alto (com a lista); sem nenhum, o vazio com o 0 */}
      {vinculados.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2" data-cabecalho-orcamentos>
          <h3 className="text-base font-semibold text-ink">Orçamentos ({vinculados.length})</h3>
          <div className="flex flex-wrap items-center gap-2">{vincularExistente}{adicionar}</div>
        </div>
      )}
      {vinculados.length === 0 && !mostraVincular && (
        <div className="flex flex-col items-center text-center gap-2 py-8" data-orcamentos-vazio>
          <span className="w-12 h-12 rounded-full bg-surface-page border border-surface-border flex items-center justify-center text-lg font-semibold text-ink-muted">0</span>
          <p className="text-sm font-medium text-ink">Nenhum orçamento adicionado.</p>
          <p className="text-xs text-ink-muted">Os orçamentos ligados a esta OS aparecem aqui.</p>
          {(adicionar || vincularExistente) && <div className="mt-2 flex flex-wrap justify-center gap-2">{adicionar}{vincularExistente}</div>}
        </div>
      )}

      {mostraVincular && (
        <div className="border-2 border-primary-200 bg-primary-50/30 rounded-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-primary-700">Vincular orçamento existente</h4>
            <button
              type="button"
              onClick={() => setMostraVincular(false)}
              className="text-ink-muted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {carregando && <p className="text-sm text-ink-subtle">Carregando...</p>}
          {!carregando && disponiveis.length === 0 && (
            <p className="text-sm text-ink-subtle italic">
              Nenhum orçamento disponível para vincular (este cliente não tem orçamentos em rascunho ou enviados).
            </p>
          )}
          {!carregando && disponiveis.length > 0 && (
            <div className="divide-y divide-surface-border bg-white rounded-lg border border-surface-border max-h-64 overflow-y-auto">
              {disponiveis.map((o) => (
                <div key={o.id} className="flex items-center justify-between p-3 gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-primary-600 text-sm">{o.codigo}</span>
                      <span className={cn("text-[10px]", CLASSE_STATUS_ORCAMENTO[o.status])}>
                        {LABELS_STATUS_ORCAMENTO[o.status]}
                      </span>
                    </div>
                    <p className="text-sm text-ink truncate">{o.nome}</p>
                  </div>
                  <span className="text-sm font-semibold text-ink shrink-0">
                    {formatarMoeda(Number(o.totalGeral))}
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => vincular(o.id)}
                    loading={salvando === o.id}
                  >
                    Vincular
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {vinculados.length > 0 && (
        <div className="divide-y divide-surface-linha border border-surface-border rounded-lg overflow-hidden bg-white" data-lista-orcamentos>
          {vinculados.map((v) => (
            <div key={v.id} className="flex items-center justify-between px-3 py-2.5 gap-3" data-orcamento-os={v.orcamento.id}>
              <LinhaOrcamento href={v.orcamento.semAcesso ? null : `/orcamentos/${v.orcamento.id}`}>
                <Calculator className="w-4 h-4 text-primary-600 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-primary-600">{v.orcamento.codigo}</span>
                    <span className={CLASSE_STATUS_ORCAMENTO[v.orcamento.status]}>
                      {LABELS_STATUS_ORCAMENTO[v.orcamento.status]}
                    </span>
                  </div>
                  <p className="text-sm text-ink truncate">{v.orcamento.nome}</p>
                  <p className="text-xs text-ink-subtle">
                    Criado em {formatarData(v.orcamento.criadoEm)}
                    {v.orcamento.validadeEm && ` · Válido até ${formatarData(v.orcamento.validadeEm)}`}
                  </p>
                </div>
                {!v.orcamento.semAcesso && <ExternalLink className="w-3.5 h-3.5 text-ink-muted shrink-0" />}
              </LinhaOrcamento>
              {!v.orcamento.semAcesso && <span className="text-sm font-semibold text-ink shrink-0">
                {formatarMoeda(Number(v.orcamento.totalGeral))}
              </span>}
              {podeVincular && !v.orcamento.semAcesso && <button
                type="button"
                onClick={() => desvincular(v.orcamento.id, v.orcamento.codigo)}
                disabled={salvando === v.orcamento.id}
                className="p-1.5 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded transition-colors disabled:opacity-50"
                title="Remover da OS (o orçamento não é apagado)" aria-label={`Remover ${v.orcamento.codigo} da OS`} data-remover-orcamento-os
              >
                <Unlink className="w-3.5 h-3.5" />
              </button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** A linha leva ao orçamento; sem acesso a ele, é só texto (o link daria em "Sem permissão") */
function LinhaOrcamento({ href, children }: { href: string | null; children: React.ReactNode }) {
  const classe = "flex items-center gap-3 min-w-0 flex-1 px-2 -mx-2 py-1 rounded-lg";
  return href ? <Link href={href} className={cn(classe, "hover:bg-surface-alt transition-colors")}>{children}</Link> : <div className={classe}>{children}</div>;
}
