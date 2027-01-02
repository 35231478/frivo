"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ClipboardList, FileText, MinusCircle, Timer, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { OsNovoOrcamento } from "@/components/os/os-novo-orcamento";
import { atualizarSino } from "@/lib/ui/sino";
import { CLASSE_STATUS_ORCAMENTO, LABELS_STATUS_ORCAMENTO, cn, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { MOTIVO_MAX, MOTIVO_MIN, MSG_MOTIVO, ROTULO_ESTADO_PENDENCIA, type EstadoPendencia } from "@/lib/orcamentos/pendencia";
import { LinkSePode } from "@/components/ui/link-se-pode";

/** O que GET /api/ordens/[id]/pendencia-orcamento devolve (lib/orcamentos/pendencia-server › pendenciaDaOs) */
export interface PendenciaDaOsTela {
  pendencia: {
    id: string; origem: string; situacao: string; estado: EstadoPendencia; prazoEm: string; prazo: string; criadoEm: string;
    resolvidaEm: string | null; dispensaMotivo: string | null; dispensadaPor: string | null;
    orcamento: { id: string; codigo: string } | null; origemTexto: string; pedidoTecnico: string | null;
  } | null;
  orcamentos: { id: string; codigo: string; nome: string; status: string; totalGeral: number; /** Venda recorrente: o valor é o de cada cobrança */ porCobranca?: boolean; enviadoEm: string | null; criadoEm: string; osGerada: { id: string; numero: string } | null }[];
  podeAgir?: boolean;
}

const ESTILO: Record<EstadoPendencia, { caixa: string; texto: string; Icone: typeof Timer }> = {
  ABERTA: { caixa: "bg-atencao-claro border-atencao/20", texto: "text-atencao-texto", Icone: Timer },
  VENCIDA: { caixa: "bg-atrasado-claro border-atrasado/20", texto: "text-atrasado-texto", Icone: Timer },
  ORCADA: { caixa: "bg-ok-claro border-ok/20", texto: "text-ok-texto", Icone: CheckCircle2 },
  DISPENSADA: { caixa: "bg-surface-page border-surface-border", texto: "text-ink", Icone: MinusCircle },
};

/**
 * R5: o "Orçamento a fazer" na OS. Aberta (ou vencida): de onde veio, o pedido do técnico, o prazo e, para quem faz
 * orçamento, "Criar orçamento" (o construtor já preenchido, com as notas da OS ao lado) e "Dispensar" (com motivo).
 * Resolvida: quem e quando. E o rastro: os orçamentos que nasceram desta OS e a OS de execução de cada um.
 * Não trava nada da OS: é só o lembrete do comercial.
 */
export function OsPendenciaOrcamento({ osId, numero, statusOs, sinal }: {
  osId: string; numero: string; statusOs: string;
  /** Muda quando a OS ganha orçamento por outro caminho (a aba Comercial): o cartão relê */
  sinal?: number;
}) {
  const { pode } = usePermissoes();
  const [dados, setDados] = useState<PendenciaDaOsTela | null>(null);
  const [dispensando, setDispensando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const res = await fetch(`/api/ordens/${osId}/pendencia-orcamento`);
      if (!res.ok) return;
      const d = await res.json().catch(() => null);
      // Só desenha com a resposta esperada (uma resposta fora do formato não derruba a tela da OS)
      if (d && Array.isArray(d.orcamentos)) setDados(d as PendenciaDaOsTela);
    } catch { /* sem conexão: o cartão não aparece */ }
  }, [osId]);
  // Relê quando o status da OS muda (concluir abre a pendência) e quando a aba Comercial cria um orçamento
  useEffect(() => { void carregar(); }, [carregar, statusOs, sinal]);

  if (!dados) return null;
  return <CartaoPendenciaOrcamento dados={dados} osId={osId} numero={numero}
    podeAgir={!!dados.podeAgir && pode("orcamentos", "criar")}
    dispensando={dispensando} setDispensando={setDispensando}
    aoMudar={async () => { await carregar(); atualizarSino(); }} />;
}

/** O cartão em si (sem buscar nada): separado para a tela e para os testes */
export function CartaoPendenciaOrcamento({ dados, osId, numero, podeAgir, dispensando, setDispensando, aoMudar }: {
  dados: PendenciaDaOsTela; osId: string; numero: string; podeAgir: boolean;
  dispensando: boolean; setDispensando: (v: boolean) => void; aoMudar: () => void | Promise<void>;
}) {
  const { pendencia: p, orcamentos } = dados;
  if (!p && !orcamentos.length) return null;
  const estado: EstadoPendencia = p?.estado ?? "ORCADA";
  const aberta = !!p && (p.estado === "ABERTA" || p.estado === "VENCIDA");
  const { caixa, texto, Icone } = p ? ESTILO[estado] : { caixa: "bg-white border-surface-border", texto: "text-ink", Icone: FileText };

  return (
    <section className={cn("border rounded-card px-4 py-3 space-y-2", caixa)} data-pendencia-orcamento={p ? estado : "RASTRO"}>
      {/* O cartão mora na coluna estreita da OS (cerca de 380 px): o texto ocupa a largura toda e os botões vêm
          numa linha própria, abaixo (lado a lado, o texto era espremido a uma palavra por linha) */}
      <div className="flex items-start gap-3">
        <Icone className={cn("w-5 h-5 shrink-0 mt-0.5", texto)} aria-hidden />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className={cn("text-sm font-semibold", texto)} data-pendencia-titulo>{p ? ROTULO_ESTADO_PENDENCIA[estado] : "Orçamentos desta OS"}</p>
          {p && aberta && (
            <>
              <p className="text-sm text-ink" data-pendencia-origem>{p.origemTexto}</p>
              {p.pedidoTecnico && <p className="text-sm text-ink whitespace-pre-wrap break-words" data-pendencia-pedido>O técnico escreveu: “{p.pedidoTecnico}”</p>}
              <p className={cn("text-xs", p.estado === "VENCIDA" ? "text-atrasado-texto font-semibold" : "text-ink-muted")} data-pendencia-prazo>
                Prazo: {p.prazo}.{p.estado === "VENCIDA" ? " Venceu." : ""} Não trava a OS nem o faturamento.
              </p>
            </>
          )}
          {p?.situacao === "ORCADA" && (
            <p className="text-sm text-ink" data-pendencia-orcada>
              {p.orcamento ? <>Orçamento <LinkSePode href={`/orcamentos/${p.orcamento.id}`} className="font-mono font-semibold text-primary-600 hover:underline">{p.orcamento.codigo}</LinkSePode> criado</> : "Orçamento criado"}
              {p.resolvidaEm ? ` em ${formatarDataHora(p.resolvidaEm)}` : ""}.
            </p>
          )}
          {p?.situacao === "DISPENSADA" && (
            <p className="text-sm text-ink whitespace-pre-wrap break-words" data-pendencia-dispensada>
              Dispensado{p.dispensadaPor ? ` por ${p.dispensadaPor}` : ""}{p.resolvidaEm ? ` em ${formatarDataHora(p.resolvidaEm)}` : ""}. Motivo: {p.dispensaMotivo}
            </p>
          )}
        </div>
      </div>
      {aberta && podeAgir && (
        <div className="flex items-center gap-2 flex-wrap pl-8" data-acoes-pendencia>
          <OsNovoOrcamento origem osId={osId} numeroOs={numero} onCriado={() => void aoMudar()} />
          <Button type="button" size="sm" variant="secondary" onClick={() => setDispensando(true)} data-dispensar-pendencia>
            <XCircle className="w-4 h-4" aria-hidden /> Dispensar
          </Button>
        </div>
      )}

      {orcamentos.length > 0 && (
        <ul className="divide-y divide-surface-linha border-t border-surface-linha pt-1" data-orcamentos-nascidos>
          {orcamentos.map((o) => (
            <li key={o.id} className="flex items-center gap-2 flex-wrap py-1.5 text-sm" data-orcamento-nascido={o.id}>
              <ClipboardList className="w-4 h-4 text-primary-600 shrink-0" aria-hidden />
              <LinkSePode href={`/orcamentos/${o.id}`} className="font-mono font-semibold text-primary-600 hover:underline">{o.codigo}</LinkSePode>
              <span className="text-ink truncate min-w-0 max-w-[16rem]">{o.nome}</span>
              <span className={cn("text-xs", CLASSE_STATUS_ORCAMENTO[o.status])}>{LABELS_STATUS_ORCAMENTO[o.status] ?? o.status}</span>
              <span className="text-xs text-ink-muted tabular-nums">{formatarMoeda(o.totalGeral)}{o.porCobranca && " por cobrança"}</span>
              {o.osGerada && (
                <span className="text-xs text-ink-muted" data-os-execucao={o.osGerada.id}>
                  OS de execução <Link href={`/ordens/${o.osGerada.id}`} className="font-mono font-semibold text-primary-600 hover:underline">{o.osGerada.numero}</Link>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal aberto={dispensando} onFechar={() => setDispensando(false)} titulo="Dispensar o orçamento">
        {dispensando && <FormDispensa osId={osId} aoCancelar={() => setDispensando(false)} aoDispensar={async () => { setDispensando(false); toast("Orçamento dispensado."); await aoMudar(); }} />}
      </Modal>
    </section>
  );
}

function FormDispensa({ osId, aoCancelar, aoDispensar }: { osId: string; aoCancelar: () => void; aoDispensar: () => void | Promise<void> }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (motivo.trim().length < MOTIVO_MIN) { setErro(MSG_MOTIVO); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch(`/api/ordens/${osId}/pendencia-orcamento`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "dispensar", motivo: motivo.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível dispensar. Tente de novo."); return; }
      await aoDispensar();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <form onSubmit={enviar} className="space-y-3" data-form-dispensa noValidate>
      <p className="text-sm text-ink-muted">A pendência sai do sino e da lista. O motivo fica no histórico da OS.</p>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-ink">Motivo <span className="text-atrasado" aria-hidden="true">*</span></span>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={MOTIVO_MAX} rows={3} required aria-required="true" autoFocus
          aria-invalid={!!erro} placeholder="Ex.: cliente não quer o serviço agora" data-motivo-dispensa />
      </label>
      {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-dispensa>{erro}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={aoCancelar}>Cancelar</Button>
        <Button type="submit" loading={salvando} data-confirmar-dispensa>Dispensar</Button>
      </div>
    </form>
  );
}
