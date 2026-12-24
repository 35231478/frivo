"use client";

/**
 * GARANTIA NO TOPO DA OS (lote 8 da auditoria de padrão Field). O escritório vê de cara, ao abrir a OS:
 *  - o selo ao lado do número: "Em garantia" (OS de garantia, sem cobrar) ou "Serviço anterior em garantia";
 *  - a linha embaixo do topo: o serviço original e o técnico, a garantia do equipamento e das peças, o custo da
 *    garantia (quem vê custo) e o botão "Marcar como garantia" / "Cobrar normalmente";
 *  - fora do prazo, para quem tem "Dar garantia fora do prazo": "Garantia por cortesia", com o motivo.
 * As ações ficam à direita da primeira linha no computador e no fim do quadro no celular.
 * A regra (prazo, quando pode marcar) é a do servidor (lib/garantia); a tela só mostra e pede.
 */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ShieldCheck, ShieldAlert } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { DICA_COMISSAO_GARANTIA, MSG_GARANTIA_COM_FATURA, MOTIVO_CORTESIA_MAX, MOTIVO_CORTESIA_MIN, mostrarServicoAnterior, nomesDosTecnicos, textoDepoisDaOsOriginal, textoPeca } from "@/lib/garantia/regras";
import type { GarantiaNaOs } from "@/lib/garantia/servidor";
import { Dica } from "@/components/ui/dica";

// No celular o selo quebra em duas linhas: numa só, passava por baixo dos botões do topo
const SELO = "inline-flex items-center gap-1 text-[11px] leading-tight font-semibold px-2 py-0.5 rounded-lg sm:rounded-full sm:whitespace-nowrap [&>svg]:shrink-0";

/** O selo ao lado do número da OS */
export function SeloGarantiaOs({ garantia }: { garantia: GarantiaNaOs | null | undefined }) {
  if (!garantia) return null;
  if (garantia.emGarantia) {
    return <span className={cn(SELO, "text-ok-texto bg-ok-claro")} data-selo-garantia-os="garantia"><ShieldCheck className="w-3 h-3" aria-hidden /> Em garantia</span>;
  }
  const s = garantia.servico;
  if (s && s.situacao === "vigente") {
    return <span className={cn(SELO, "text-atencao-texto bg-atencao-claro")} data-selo-garantia-os="servico-anterior"><ShieldAlert className="w-3 h-3" aria-hidden /> Serviço anterior em garantia</span>;
  }
  const eq = garantia.equipamentos.find((e) => e.situacao !== "vencida");
  if (eq) return <span className={cn(SELO, "text-ok-texto bg-ok-claro")} data-selo-garantia-os="equipamento"><ShieldCheck className="w-3 h-3" aria-hidden /> Equipamento em garantia</span>;
  return null;
}

/** A linha com os detalhes e a ação, logo abaixo do topo */
export function LinhaGarantiaOs({ osId, garantia, abertaEm, podeEditar }: {
  osId: string; garantia: GarantiaNaOs | null | undefined; abertaEm: string | Date; podeEditar: boolean;
}) {
  const router = useRouter();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [todas, setTodas] = useState(false);
  const [cortesiaAberta, setCortesiaAberta] = useState(false);
  const [motivo, setMotivo] = useState("");
  if (!garantia) return null;
  const s = garantia.servico;
  const verServico = garantia.emGarantia ? !!s : mostrarServicoAnterior(s, new Date(abertaEm));
  const equipamentos = garantia.equipamentos.filter((e) => e.situacao !== "vencida");
  const pecas = (s?.pecas ?? []).filter((p) => p.situacao === "vigente");
  if (!verServico && !equipamentos.length && !pecas.length) return null;
  // Já faturada como cobrança normal: não dá mais para marcar como garantia, e a faixa só ocuparia o alto de cada aba.
  // O selo ao lado do número continua
  if (!garantia.emGarantia && garantia.motivoNaoMarcar === MSG_GARANTIA_COM_FATURA && !equipamentos.length && !pecas.length) return null;

  async function alternar(emGarantia: boolean, motivoCortesia?: string) {
    setErro(""); setSalvando(true);
    try {
      const corpo = motivoCortesia === undefined ? { emGarantia } : { emGarantia, motivo: motivoCortesia };
      const res = await fetch(`/api/ordens/${osId}/garantia`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(data.erro ?? "Não foi possível salvar a garantia."); return; }
      setCortesiaAberta(false); setMotivo("");
      router.refresh();
    } finally {
      setSalvando(false);
    }
  }

  // Uma linha só no alto da OS: com o serviço (ou o primeiro equipamento) à vista, as outras garantias abrem num clique
  const outras = equipamentos.length + pecas.length - (verServico ? 0 : 1);
  const verOutras = outras <= 0 || todas;
  const botaoOutras = outras > 0 && (
    <button type="button" onClick={() => setTodas((v) => !v)} aria-expanded={todas} data-ver-garantias={outras}
      className="inline-flex items-center gap-1 text-xs font-semibold text-acento hover:underline">
      {todas ? "Ver menos" : outras === 1 ? "Mais 1 garantia" : `Mais ${outras} garantias`}
      <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", todas && "rotate-180")} aria-hidden />
    </button>
  );
  const motivoOk = motivo.trim().length >= MOTIVO_CORTESIA_MIN;
  // A ação da linha: no computador à direita da primeira linha, no celular no fim do quadro (a mesma, uma de cada vez)
  const acao = (onde: "linha" | "fim") => {
    if (!podeEditar || !s) return null;
    const cls = onde === "linha" ? "hidden sm:inline-flex ml-auto" : "sm:hidden inline-flex";
    if (garantia.emGarantia) {
      return (
        <button type="button" onClick={() => alternar(false)} disabled={salvando} className={cn(cls, "text-sm font-semibold text-ink-muted hover:text-ink disabled:opacity-60")} data-cobrar-normalmente={onde}>
          Cobrar normalmente
        </button>
      );
    }
    if (s.situacao === "vigente") {
      return (
        <button type="button" onClick={() => alternar(true)} disabled={salvando || !!garantia.motivoNaoMarcar} title={garantia.motivoNaoMarcar ?? undefined}
          className={cn(cls, "btn-secondary items-center gap-1.5 px-3 py-1 text-sm")} data-marcar-garantia={onde}>
          <ShieldCheck className="w-4 h-4" aria-hidden /> Marcar como garantia
        </button>
      );
    }
    if (garantia.podeCortesia && !cortesiaAberta) {
      return (
        <button type="button" onClick={() => setCortesiaAberta(true)} className={cn(cls, "btn-secondary items-center gap-1.5 px-3 py-1 text-sm")} data-garantia-cortesia={onde}>
          <ShieldCheck className="w-4 h-4" aria-hidden /> Garantia por cortesia
        </button>
      );
    }
    return null;
  };

  const tom = garantia.emGarantia ? "border-ok/40 bg-ok-claro/40" : s?.situacao === "vigente" ? "border-atencao/40 bg-atencao-claro/40" : "border-surface-border bg-white";
  return (
    <section className={cn("rounded-card border px-4 py-2.5 text-sm space-y-1.5", tom)} data-linha-garantia-os>
      {verServico && s && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-ink" data-garantia-servico={s.situacao}>
            {garantia.emGarantia && garantia.cortesiaMotivo ? <>OS de garantia por cortesia do serviço da <Link href={`/ordens/${s.osId}`} className="font-semibold text-primary-600 hover:underline" data-garantia-os-original>{s.rotulo}</Link>, sem cobrança. A garantia venceu em {formatarData(s.fim)}.</>
              : garantia.emGarantia ? <>OS de garantia do serviço da <Link href={`/ordens/${s.osId}`} className="font-semibold text-primary-600 hover:underline" data-garantia-os-original>{s.rotulo}</Link>, sem cobrança. Garantia até {formatarData(s.fim)}.</>
              : <><Link href={`/ordens/${s.osId}`} className="font-semibold text-primary-600 hover:underline" data-garantia-os-original>{s.rotulo}</Link>: {textoDepoisDaOsOriginal(s)}</>}
            {s.equipamento && <span className="text-ink-muted"> {s.equipamento}.</span>}
          </p>
          {s.tecnicos.length > 0 && <span className="text-ink-muted" data-garantia-tecnico>Técnico do serviço: <span className="font-medium text-ink">{nomesDosTecnicos(s.tecnicos)}</span>{garantia.comissaoSoDeOutro && <> <Dica rotulo="Comissão na garantia" texto={DICA_COMISSAO_GARANTIA} /></>}</span>}
          {botaoOutras}
          {acao("linha")}
        </div>
      )}
      {garantia.emGarantia && garantia.cortesiaMotivo && (
        <p className="text-ink-muted" data-garantia-cortesia-motivo>Motivo da cortesia: <span className="text-ink">{garantia.cortesiaMotivo}</span></p>
      )}
      {cortesiaAberta && (
        <div className="flex flex-wrap items-end gap-2 pt-1" data-form-cortesia>
          <label className="flex-1 min-w-[14rem] text-ink-muted">
            Motivo da cortesia
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={MOTIVO_CORTESIA_MAX} autoFocus
              className="input-base mt-0.5 w-full !py-1.5" placeholder="Ex.: cliente antigo, defeito no mesmo ponto" data-motivo-cortesia />
          </label>
          <button type="button" onClick={() => alternar(true, motivo)} disabled={salvando || !motivoOk} className="btn-primary px-3 py-1.5 text-sm disabled:opacity-60" data-confirmar-cortesia>
            Dar garantia
          </button>
          <button type="button" onClick={() => { setCortesiaAberta(false); setMotivo(""); setErro(""); }} className="text-sm font-semibold text-ink-muted hover:text-ink" data-cancelar-cortesia>
            Cancelar
          </button>
        </div>
      )}
      {garantia.emGarantia && garantia.custo && (
        <p className="text-ink-muted" data-custo-garantia>
          Custo da garantia <span className="font-bold text-ink tabular-nums">{formatarMoeda(garantia.custo.total)}</span>
          <span className="text-xs"> (peças {formatarMoeda(garantia.custo.materiais)} · despesas {formatarMoeda(garantia.custo.despesas)})</span>{" "}
          <Dica rotulo="Custo da garantia" texto="Peças que saíram do estoque para esta OS, pelo custo de compra, e despesas de campo aprovadas. A mão de obra não entra: o técnico não tem custo por hora no cadastro." />
        </p>
      )}
      {equipamentos.map((e, i) => (verOutras || (!verServico && i === 0)) && (
        <p key={e.id} className="text-ink-muted" data-garantia-equipamento={e.situacao}>
          {e.rotulo}: garantia do fabricante até <span className="font-medium text-ink">{formatarData(e.fim)}</span>
          {!verServico && i === 0 && botaoOutras && <span className="ml-3">{botaoOutras}</span>}
        </p>
      ))}
      {(verOutras || (!verServico && !equipamentos.length)) && pecas.map((p) => <p key={p.nome} className="text-ink-muted" data-garantia-peca>{textoPeca(p)} (usada na {s!.rotulo}).</p>)}
      {verServico && s && acao("fim") && <div className="pt-1 sm:hidden">{acao("fim")}</div>}
      {erro && <p className="text-atrasado font-medium" role="alert" data-erro-garantia>{erro}</p>}
    </section>
  );
}
