"use client";

import { useCallback, useEffect, useState } from "react";
import { BotaoVoltar, BOTAO_PRINCIPAL, CARTAO, TITULO_GRUPO } from "@/components/tecnico/grade";
import { AlertTriangle, CheckCircle2, Loader2, ScanLine } from "lucide-react";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { cn, formatarData } from "@/lib/utils";
import { toast } from "@/components/ui/avisos";
import dynamic from "next/dynamic";
// Velocidade (g1-09): o leitor de QR (com a biblioteca jsQR) só carrega quando o técnico toca em "Ler QR"
const ScannerQR = dynamic(() => import("@/components/os/scanner-qr").then((m) => m.ScannerQR), { ssr: false });
import { irPara, useTecnico, voltarPara } from "@/components/tecnico/contexto";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { destinoDoQr, MSG_CHECKLIST_SEM_SINAL, MSG_FICHA_SEM_SINAL, type AtendimentoFicha, type AtividadeDoDia, type DestinoQr, type FichaEquipamento } from "@/lib/tecnico/qr-campo";
import { useAvisoDeInativo } from "@/components/tecnico/etiqueta-inativo";
import { TITULO_INATIVO } from "@/lib/tecnico/etiqueta-inativo";
import { SEM_OS } from "@/lib/tecnico/despesas";
import type { NovaOperacao } from "@/lib/tecnico/offline/tipos";
import { urlChecklistDoVeiculo } from "@/lib/veiculos/qrcode";
import { toqueLeve } from "@/lib/haptico";
import { SeloGarantia } from "@/components/tecnico/garantia";
import { PrimeiraVez, SemPermissao, ErroAoCarregar } from "@/components/ui/sem-dado";

/** Para onde o QR lido leva, com as OS do dia guardadas no aparelho (funciona sem sinal). */
export function useDestinoQr() {
  const { motor } = useTecnico();
  return async (valor: string, atividadeIds: string[]): Promise<DestinoQr> => {
    if (!motor) return destinoDoQr(valor, []);
    const [guardados, fila] = await Promise.all([Promise.all([...new Set(atividadeIds)].map((id) => motor.banco.retrato(id))), motor.banco.fila()]);
    const dia: AtividadeDoDia[] = guardados.flatMap((g) => {
      if (!g) return [];
      const x = estadoDaAtividade(g.retrato, fila);
      return [{ retrato: g.retrato, status: x.atividade.status, vinculados: x.equipamentos.map((e) => e.equipamento.id), passadas: x.etiquetasPassadas }];
    });
    return destinoDoQr(valor, dia);
  };
}

/** Leva o técnico ao destino do QR. Ficha sem sinal: avisa e fica onde está. */
export function irParaDestino(d: DestinoQr, online = typeof navigator === "undefined" || navigator.onLine !== false) {
  if (d.tipo === "naAtividade") { irPara({ ver: "os", a: d.atividadeId, e: d.equipamentoId }); return true; }
  if (d.tipo === "naUnidade") { irPara({ ver: "os", a: d.atividadeId, inc: d.equipamentoId }); return true; }
  if (d.tipo === "inativa") { irPara({ ver: "os", a: d.atividadeId, etq: d.valor }); return true; }
  if (d.tipo === "veiculo") {
    if (!online) { toast(MSG_CHECKLIST_SEM_SINAL, "info"); return false; }
    window.location.assign(urlChecklistDoVeiculo(d.veiculoId));
    return true;
  }
  if (!online) { toast(MSG_FICHA_SEM_SINAL, "info"); return false; }
  irPara({ ver: "equipamento", q: d.valor });
  return true;
}

/** Nova tela inicial: o rótulo do leitor no "+" do Meu dia (o título da câmera é o mesmo) */
export const ROTULO_ESCANEAR = "Escanear etiqueta";

/**
 * "Escanear etiqueta" no "+" do Meu dia: aponta a câmera e o app abre o equipamento certo (na OS de hoje, na unidade
 * ou a ficha). A gaveta do "+" fecha antes e o leitor abre sozinho (components/tecnico/inicio-dia).
 */
export function LeitorQrDoDia({ atividadeIds, onFechar }: { atividadeIds: string[]; onFechar: () => void }) {
  const destino = useDestinoQr();
  async function ler(valor: string) {
    onFechar();
    toqueLeve();
    irParaDestino(await destino(valor, atividadeIds));
  }
  return <ScannerQR titulo={ROTULO_ESCANEAR} onFechar={onFechar} onLer={ler} />;
}

/** O mesmo leitor, aberto da ficha: procura nas OS guardadas no aparelho (sem sinal também) */
function LeitorDeNovo({ onFechar }: { onFechar: () => void }) {
  const { motor } = useTecnico();
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { void motor?.banco.retratos().then((rs) => setIds(rs.map((r) => r.atividadeId))).catch(() => {}); }, [motor]);
  return <LeitorQrDoDia atividadeIds={ids} onFechar={onFechar} />;
}

type Estado = { fase: "carregando" } | { fase: "ok"; ficha: FichaEquipamento } | { fase: "erro"; texto: string; semSinal?: boolean; tentar?: boolean };

/** A FICHA do equipamento (fora das OS de hoje): identificação e histórico, só leitura, sem valores. */
export function VistaFichaEquipamento({ valor }: { valor: string }) {
  const [e, setE] = useState<Estado>({ fase: "carregando" });
  const [tentativa, setTentativa] = useState(0);
  const [lendo, setLendo] = useState(false);
  useEffect(() => {
    let vivo = true;
    setE({ fase: "carregando" });
    if (typeof navigator !== "undefined" && navigator.onLine === false) { setE({ fase: "erro", texto: MSG_FICHA_SEM_SINAL, semSinal: true, tentar: true }); return; }
    // A13 (auditoria 05/12): com prazo — sinal ruim não deixa o spinner rodando minutos
    buscarComPrazo(`/api/tecnico/equipamentos/qr?valor=${encodeURIComponent(valor)}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!vivo) return;
        // Erro do servidor (5xx) passa: "Tentar de novo". Recusa (QR desconhecido, sem permissão) não muda tentando
        if (!r.ok) { setE({ fase: "erro", texto: j?.erro ?? "Não foi possível abrir a ficha agora. Tente de novo.", tentar: r.status >= 500 }); return; }
        const ficha = j as FichaEquipamento;
        // Está numa OS dele hoje (o aparelho não sabia): abre o equipamento dentro dela
        if (ficha.atividadeHoje) { irPara({ ver: "os", a: ficha.atividadeHoje.atividadeId, e: ficha.equipamento.id }, true); return; }
        setE({ fase: "ok", ficha });
      })
      .catch(() => { if (vivo) setE({ fase: "erro", texto: MSG_FICHA_SEM_SINAL, semSinal: true, tentar: true }); });
    return () => { vivo = false; };
  }, [valor, tentativa]);

  return (
    <div className="space-y-4" data-vista="ficha-equipamento">
      <BotaoVoltar rotulo="Meu dia" onClick={() => voltarPara({ ver: "dia" })} />
      {e.fase === "carregando" && <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-ink-subtle" /></div>}
      {e.fase === "erro" && (
        <div className={CARTAO}>
          {e.tentar ? <ErroAoCarregar onde="app" oque="a ficha" motivo={e.texto} onTentar={() => setTentativa((n) => n + 1)} data-ficha-erro={e.semSinal ? "sem-sinal" : "erro"} />
            : /^Sem permissão/.test(e.texto) ? <SemPermissao onde="app" oque="os equipamentos" data-ficha-erro="erro" />
            : <p role="alert" className="p-6 text-center font-semibold text-ink" data-ficha-erro="erro">{e.texto}</p>}
        </div>
      )}
      {/* 23/12: a etiqueta que não abriu (código errado, outra etiqueta) se lê de novo daqui, sem voltar ao "+" do Meu dia */}
      {e.fase === "erro" && (
        <button type="button" onClick={() => setLendo(true)} className={BOTAO_PRINCIPAL} data-escanear-de-novo>
          <ScanLine className="w-5 h-5" aria-hidden /> {ROTULO_ESCANEAR}
        </button>
      )}
      {lendo && <LeitorDeNovo onFechar={() => setLendo(false)} />}
      {e.fase === "ok" && <Ficha f={e.ficha} valor={valor} />}
    </div>
  );
}

const ROTULO_STATUS: Record<string, string> = { CONCLUIDA: "Concluída", EM_ANDAMENTO: "Em andamento", AGENDADA: "Agendada", CANCELADA: "Cancelada", ABERTA: "Aberta" };

function Ficha({ f, valor }: { f: FichaEquipamento; valor: string }) {
  // 31/12: fora das OS de hoje a etiqueta não troca (a mesma regra de colar): o escritório é avisado
  const { motor } = useTecnico();
  const registrar = useCallback(async (ops: NovaOperacao[]) => { await motor?.registrar(ops); }, [motor]);
  const aviso = useAvisoDeInativo(!f.equipamento.ativo, SEM_OS, valor, registrar);
  const q = f.equipamento;
  // g3-36: o tipo só quando o nome não o traz ("Split" acima de "Split Sala 301" repetia)
  const tipo = q.tipo && !(q.titulo ?? "").toLowerCase().includes(q.tipo.toLowerCase()) ? q.tipo : null;
  return (
    <>
      <header className="bg-white rounded-card border border-surface-border p-4 space-y-1.5" data-ficha={q.id}>
        {tipo && <p className="text-sm font-semibold text-ink-muted" data-ficha-tipo>{tipo}</p>}
        <h1 className="text-xl font-bold text-ink leading-tight">{q.titulo}</h1>
        <p className="text-sm text-ink-muted">{[q.fabricante, q.tag && `TAG ${q.tag}`, q.numeroSerie && `Série ${q.numeroSerie}`].filter(Boolean).join(" · ")}</p>
        {(q.cliente || q.unidade || q.local) && <p className="text-sm text-ink" data-ficha-local>{[q.cliente, q.unidade, q.local].filter(Boolean).join(" · ")}</p>}
        {q.garantiaAte && <p className="text-sm"><SeloGarantia fim={q.garantiaAte} avisoDias={q.garantiaAvisoDias} texto /></p>}
        {!q.ativo && (
          <div className="rounded-card border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-inativo>
            <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {TITULO_INATIVO}</p>
            {aviso && <p role="status" data-aviso-escritorio>{aviso}</p>}
          </div>
        )}
        <p className="text-xs text-ink-muted pt-1" data-fora-das-os>Fora das suas OS de hoje.</p>
      </header>
      {/* g3-36: o mesmo título e o mesmo vazio da ficha aberta na OS */}
      <section className="space-y-2" data-ficha-historico>
        <h2 className={TITULO_GRUPO}>Últimos atendimentos</h2>
        {!f.historico.length && <div className={CARTAO}><PrimeiraVez compacto frase="Nenhum atendimento anterior." /></div>}
        <ul className="space-y-2">
          {f.historico.map((h) => <LinhaAtendimento key={h.chave} h={h} />)}
        </ul>
      </section>
    </>
  );
}

/**
 * Um atendimento do histórico do equipamento (sem valores): a data e o serviço, a OS e o técnico, o checklist, as
 * medições, a observação e o serviço extra. Item 7: um desenho só — a ficha pelo QR e a ficha dentro da OS usam este.
 */
export function LinhaAtendimento({ h }: { h: AtendimentoFicha }) {
  return (
    <li className="rounded-card bg-white border border-surface-border p-3 space-y-1" data-atendimento>
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-bold text-ink">{formatarData(h.data)} · {h.tipoServico ?? h.titulo}</span>
        <span className={cn("text-xs font-semibold shrink-0", h.status === "CONCLUIDA" ? "text-success-700" : "text-ink-muted")} data-status-atendimento={h.status}>{ROTULO_STATUS[h.status] ?? h.status}</span>
      </div>
      <p className="text-xs text-ink-muted">{[h.osNumero, h.tecnico].filter(Boolean).join(" · ")}</p>
      {h.checklist && (
        <p className="text-sm text-ink inline-flex items-center gap-1.5">
          {h.checklist.atencao ? <AlertTriangle className="w-4 h-4 text-atencao" /> : <CheckCircle2 className="w-4 h-4 text-success-600" />}
          {h.checklist.ok} OK{h.checklist.atencao ? ` · ${h.checklist.atencao} atenção` : ""}
        </p>
      )}
      {h.checklist?.itensAtencao.length ? <p className="text-xs text-atencao-texto">{h.checklist.itensAtencao.join(" · ")}</p> : null}
      {h.medicoes.length > 0 && <p className="text-xs text-ink">{h.medicoes.map((m) => `${m.texto}: ${String(m.valor).replace(".", ",")}${m.unidade ? ` ${m.unidade}` : ""}`).join(" · ")}</p>}
      {h.observacao && <p className="text-sm text-ink whitespace-pre-line">{h.observacao}</p>}
      {h.adicionais.length > 0 && <p className="text-xs text-ink-muted">Serviço extra: {h.adicionais.join("; ")}</p>}
    </li>
  );
}
