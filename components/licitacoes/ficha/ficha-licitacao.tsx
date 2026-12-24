"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MoveRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { FormLicitacao, valorParaCampo } from "@/components/licitacoes/form-licitacao";
import { FormEtapa } from "@/components/licitacoes/acoes-licitacao";
import { LeituraLicitacao } from "@/components/licitacoes/leitura-licitacao";
import { DatasDoCartao } from "@/components/licitacoes/datas-licitacao";
import { formatarMoeda } from "@/lib/utils";
import { ROTULO_ETAPA } from "@/lib/licitacoes/regras";
import { pedeAcao } from "@/lib/licitacoes/habilitacao";
import { Bloco, Dado, Origem, enviarAcao, type Ficha, type PropsAba } from "@/components/licitacoes/ficha/comum";
import { AbaEdital } from "@/components/licitacoes/ficha/aba-edital";
import { AbaHabilitacao } from "@/components/licitacoes/ficha/aba-habilitacao";
import { AbaPlanilha } from "@/components/licitacoes/ficha/aba-planilha";
import { AbaDisputa } from "@/components/licitacoes/ficha/aba-disputa";
import { AbaExecucao } from "@/components/licitacoes/ficha/aba-execucao";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const TOM_ETAPA: Record<string, TomStatus> = { GANHA: "ok", PERDIDA: "atrasado", DESISTIDA: "previsto" };
const ABAS = ["resumo", "edital", "habilitacao", "planilha", "disputa", "execucao"] as const;
type Aba = (typeof ABAS)[number];

function AbaResumo({ f, podeEditar, acao, recarregar }: PropsAba) {
  const l = f.licitacao;
  const [editando, setEditando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const resumoAceito = f.achados.find((a) => a.tipo === "RESUMO" && a.situacao === "ACEITO");
  const riscos = f.achados.filter((a) => a.tipo === "RISCO" && a.situacao === "ACEITO");
  const pendentes = f.exigencias.filter((e) => pedeAcao(e.situacao)).length;
  const paraRevisar = f.achados.filter((a) => a.situacao === "SUGERIDO").length;
  return (
    <div className="space-y-4" data-aba-resumo>
      <dl className="grid grid-cols-2 gap-3 rounded-lg border border-surface-border bg-surface-card p-4 sm:grid-cols-4" data-indicadores>
        <Dado rotulo="Proposta da planilha" dado="ind-proposta">{f.itens.length && !f.totais.semCusto ? formatarMoeda(f.totais.proposta) : "—"}</Dado>
        <Dado rotulo="Exigências pendentes" dado="ind-exigencias">{f.exigencias.length ? pendentes : "—"}</Dado>
        <Dado rotulo="Achados para revisar" dado="ind-achados">{paraRevisar}</Dado>
        <Dado rotulo="Lances" dado="ind-lances">{f.lances.length}</Dado>
      </dl>
      <Bloco titulo="Resumo do edital" dado="resumo"
        acoes={podeEditar ? <Button size="sm" variant="ghost" onClick={() => setEditando(l.resumo ?? "")} data-editar-resumo><Pencil className="w-4 h-4" aria-hidden /> Editar</Button> : null}>
        {l.resumo
          ? <p className="text-sm text-ink whitespace-pre-line" data-resumo-texto>{l.resumo}</p>
          : <p className="text-sm text-ink-muted">Sem resumo. Escreva aqui ou aceite o resumo lido do edital.</p>}
        {resumoAceito && l.resumo === resumoAceito.texto && <Origem pagina={resumoAceito.pagina} trecho={resumoAceito.trecho} licitacaoId={l.id} />}
      </Bloco>
      {riscos.length > 0 && (
        <Bloco titulo={`Riscos (${riscos.length})`} dado="riscos">
          <ul className="space-y-2">
            {riscos.map((r) => (
              <li key={r.id} className="space-y-0.5" data-risco={r.id}>
                <p className="text-sm text-ink">{r.texto}</p>
                <Origem pagina={r.pagina} trecho={r.trecho} licitacaoId={l.id} />
              </li>
            ))}
          </ul>
        </Bloco>
      )}
      <Bloco titulo="Dados" dado="dados">
        <LeituraLicitacao l={l} podeEditar={false} onEditar={() => {}} onFechar={() => {}} semRodape />
      </Bloco>
      <Bloco titulo="Datas" dado="datas">
        <DatasDoCartao licitacaoId={l.id} podeEditar={podeEditar} onMudou={() => void recarregar()} />
      </Bloco>
      <Modal aberto={editando != null} onFechar={() => setEditando(null)} titulo="Resumo do edital" tamanho="lg">
        {editando != null && (
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setOcupado(true); const r = await acao({ acao: "resumo", resumo: editando }, "Resumo salvo."); setOcupado(false); if (r) setEditando(null); }}>
            <Textarea value={editando} onChange={(e) => setEditando(e.target.value)} rows={8} maxLength={4000} data-campo-resumo />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditando(null)} disabled={ocupado}>Cancelar</Button>
              <Button type="submit" size="sm" loading={ocupado}>Salvar</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/**
 * Licitações › a FICHA de uma licitação, de ponta a ponta: Resumo, Edital (a leitura com página e revisão),
 * Habilitação, Planilha (custos, BDI e proposta), Disputa (lances e resultado) e, na ganha, Execução (cliente,
 * contrato, OS, ata, saldo e pedidos). A aba fica na URL (?aba=).
 */
export function FichaLicitacaoTela({ id, abaInicial, podeEditar, temIA, podeCriarContrato, podeCriarOS, podeCriarObra = false, podeEditarCliente = false }: {
  id: string; abaInicial?: string; podeEditar: boolean; temIA: boolean; podeCriarContrato: boolean; podeCriarOS: boolean; podeCriarObra?: boolean;
  /** Clientes › Editar: marcar o órgão já cadastrado como órgão público */
  podeEditarCliente?: boolean;
}) {
  const [f, setF] = useState<Ficha | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>((ABAS as readonly string[]).includes(abaInicial ?? "") ? (abaInicial as Aba) : "resumo");
  const [modal, setModal] = useState<"editar" | "mover" | null>(null);

  const recarregar = useCallback(async () => {
    const r = await fetch(`/api/licitacoes/${id}/ficha`, { cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r) { setErro("Sem conexão: a licitação não foi carregada. Tente de novo."); return; }
    if (!r.ok || !d?.licitacao) { setErro(d?.erro ?? "Não foi possível carregar a licitação. Tente de novo."); return; }
    setErro(null); setF(d as Ficha);
  }, [id]);
  useEffect(() => { void recarregar(); }, [recarregar]);
  const trocarAba = (a: string) => {
    setAba(a as Aba);
    const u = new URL(window.location.href); u.searchParams.set("aba", a); window.history.replaceState(null, "", u.toString());
  };
  const acao: PropsAba["acao"] = async (corpo, msg, op) => {
    const r = await enviarAcao(id, corpo, msg, op?.campos);
    if (r) await recarregar();
    return r;
  };

  if (erro) return <ErroAoCarregar oque="a licitação" motivo={erro} onTentar={() => void recarregar()} />;
  if (!f) return <p className="py-10 text-center text-sm text-ink-muted" role="status" data-carregando-ficha>Carregando a licitação</p>;
  const l = f.licitacao;
  const ganha = l.etapa === "GANHA";
  const encerrada = l.encerradaEm != null;
  const abaAtiva = aba === "execucao" && !ganha ? "resumo" : aba;
  const props: PropsAba = { f, podeEditar, acao, recarregar };
  const abas = [
    { id: "resumo", label: "Resumo" },
    { id: "edital", label: "Edital", badge: f.achados.filter((a) => a.situacao === "SUGERIDO").length || undefined },
    { id: "habilitacao", label: "Habilitação", badge: f.exigencias.filter((e) => pedeAcao(e.situacao)).length || undefined },
    { id: "planilha", label: "Planilha" },
    { id: "disputa", label: "Disputa" },
    ...(ganha ? [{ id: "execucao", label: "Execução" }] : []),
  ];

  return (
    <div className="space-y-4" data-ficha-licitacao={l.id}>
      <div className="space-y-2">
        <Link href="/licitacoes" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden /> Licitações</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-ink">
              {l.numero}
              <StatusPill tom={TOM_ETAPA[l.etapa] ?? "acento"} tamanho="sm" data-etapa-ficha={l.etapa}>{ROTULO_ETAPA[l.etapa as keyof typeof ROTULO_ETAPA] ?? l.etapa}</StatusPill>
            </h1>
            <p className="text-sm text-ink-muted line-clamp-2">{l.orgao}</p>
          </div>
          {podeEditar && (
            <div className="flex gap-2">
              {!encerrada && <Button size="sm" variant="secondary" onClick={() => setModal("mover")} data-mover-ficha><MoveRight className="w-4 h-4" aria-hidden /> Mover</Button>}
              <Button size="sm" variant="secondary" onClick={() => setModal("editar")} data-editar-ficha><Pencil className="w-4 h-4" aria-hidden /> Editar</Button>
            </div>
          )}
        </div>
      </div>

      <Tabs tabs={abas} active={abaAtiva} onChange={trocarAba}>
        {(a) => (
          <div className="pt-4">
            {a === "resumo" && <AbaResumo {...props} />}
            {a === "edital" && <AbaEdital {...props} temIA={temIA} />}
            {a === "habilitacao" && <AbaHabilitacao {...props} />}
            {a === "planilha" && <AbaPlanilha key={`${f.licitacao.id}-${JSON.stringify(f.bdi)}`} {...props} />}
            {a === "disputa" && <AbaDisputa {...props} />}
            {a === "execucao" && ganha && <AbaExecucao {...props} podeCriarContrato={podeCriarContrato} podeCriarOS={podeCriarOS} podeCriarObra={podeCriarObra} podeEditarCliente={podeEditarCliente} />}
          </div>
        )}
      </Tabs>

      <Modal aberto={modal === "editar"} onFechar={() => setModal(null)} titulo="Editar licitação" tamanho="lg">
        {modal === "editar" && (
          <FormLicitacao pessoas={f.pessoas} onCancelar={() => setModal(null)}
            onSalvo={async () => { setModal(null); toast("Licitação salva."); await recarregar(); }}
            inicial={{
              id: l.id, numero: l.numero, orgao: l.orgao, objeto: l.objeto, modalidade: l.modalidade ?? "", regulamento: l.regulamento ?? "",
              portal: l.portal ?? "", linkEdital: l.linkEdital ?? "", valorEstimado: valorParaCampo(l.valorEstimado), valorProposta: valorParaCampo(l.valorProposta),
              sessaoEm: l.sessaoEm ?? "", etapa: l.etapa, responsavelId: l.responsavelId ?? "", observacao: l.observacao ?? "", arquivoNome: l.arquivo?.nome ?? null,
            }} />
        )}
      </Modal>
      <Modal aberto={modal === "mover"} onFechar={() => setModal(null)} titulo={`Mover ${l.numero}`} tamanho="sm">
        {modal === "mover" && <FormEtapa l={l} tipo="mover" onCancelar={() => setModal(null)} onFeito={async (m) => { setModal(null); toast(m); await recarregar(); }} />}
      </Modal>
    </div>
  );
}
