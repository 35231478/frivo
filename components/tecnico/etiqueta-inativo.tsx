"use client";

/**
 * 31/12: a etiqueta QR lida é de um cadastro INATIVO (caso real: o cadastro estava em dobro). A folha diz isso e, para
 * quem já pode vincular etiqueta em campo, oferece passar a etiqueta para um equipamento ativo do mesmo local, com a
 * confirmação (a etiqueta que ele já tem é dita antes). Quem não pode, ou sem ativo no local: o escritório é avisado
 * sozinho, nas Pendências. Tudo pela fila do aparelho: sem sinal também. Regras: lib/tecnico/etiqueta-inativo.
 */
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO } from "@/components/tecnico/grade";
import { useTecnico } from "@/components/tecnico/contexto";
import {
  ativosParaEtiqueta, ESCOLHER_ATIVO, etiquetaAtual, MSG_AVISO_GUARDADO, MSG_ESCRITORIO_AVISADO, MSG_PASSAGEM_GUARDADA, msgPassada, perguntaPassar, ROTULO_SEM_ETIQUETA,
  textoInativo, TITULO_INATIVO,
} from "@/lib/tecnico/etiqueta-inativo";
import { detalheNaLista, tituloNaLista } from "@/lib/tecnico/lista-unidade";
import { podeColarQr } from "@/lib/tecnico/qr-na-ficha";
import { respostaDaFila } from "@/lib/tecnico/resposta-scan";
import type { EquipamentoUnidade, EtiquetaInativa, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

type Registrar = (ops: NovaOperacao[]) => Promise<unknown>;
const semSinal = () => typeof navigator !== "undefined" && !navigator.onLine;

/** Passa a etiqueta (já confirmada): com sinal, espera a resposta; a recusa volta como texto e sai da fila */
export function usePassarEtiqueta(atividadeId: string, registrar?: Registrar) {
  const { motor } = useTecnico();
  return async (i: EtiquetaInativa, para: { id: string; titulo: string }, valor: string, atual: string | null): Promise<string | null> => {
    if (!registrar) return null;
    await registrar([{ tipo: "passarEtiquetaQr", atividadeId, dados: { valor, deEquipamentoId: i.id, paraEquipamentoId: para.id, etiquetaAtual: atual } }]);
    if (semSinal() || !motor) { toast(MSG_PASSAGEM_GUARDADA, "info"); return null; }
    const r = await respostaDaFila(motor, (o) => o.tipo === "passarEtiquetaQr" && o.atividadeId === atividadeId && o.dados.deEquipamentoId === i.id);
    if (r.estado === "recusado") {
      if (r.seq != null) await motor.descartar(r.seq);
      void motor.baixarRetrato(atividadeId); // o que mudou no escritório
      return r.motivo;
    }
    if (r.estado === "ok") toast(msgPassada(i.qr.codigo, para.titulo));
    else toast(MSG_PASSAGEM_GUARDADA, "info");
    return null;
  };
}

/** Avisa o escritório uma vez, ao abrir (`ligado`). O servidor não duplica o aviso já aberto */
export function useAvisoDeInativo(ligado: boolean, atividadeId: string, valor: string, registrar?: Registrar): string | null {
  const { motor } = useTecnico();
  const [texto, setTexto] = useState<string | null>(null);
  const feito = useRef(false);
  useEffect(() => {
    if (!ligado || feito.current || !motor || !registrar) return;
    feito.current = true;
    void (async () => {
      const meu = (o: { tipo: string; dados?: unknown }) => o.tipo === "avisarEtiquetaInativa" && (o.dados as { valor?: string })?.valor === valor;
      try {
        const naFila = (await motor.banco.fila()).some((o) => meu(o) && o.estado === "pendente");
        if (!naFila) await registrar([{ tipo: "avisarEtiquetaInativa", atividadeId, dados: { valor } }]);
        if (semSinal()) { setTexto(MSG_AVISO_GUARDADO); return; }
        const r = await respostaDaFila(motor, meu);
        setTexto(r.estado === "ok" ? MSG_ESCRITORIO_AVISADO : r.estado === "recusado" ? r.motivo : MSG_AVISO_GUARDADO);
      } catch { /* sem espaço no aparelho: o app já avisou */ }
    })();
  }, [ligado, motor, registrar, atividadeId, valor]);
  return texto;
}

export function FolhaEtiquetaInativa({ r, x, i, valor, registrar, onFechar, onAbrir, onPassada }: {
  r: RetratoAtividade; x: ExecucaoTela; i: EtiquetaInativa; valor: string; registrar: Registrar;
  onFechar: () => void; /** O inativo já está nesta OS (foi inativado depois): abre nele */ onAbrir: (equipamentoId: string) => void;
  onPassada: (para: EquipamentoUnidade) => void;
}) {
  const { usuario } = useTecnico();
  const { pode } = usePermissoes();
  // A lista fica como estava ao abrir: a gravação muda o que o aparelho sabe com a folha ainda aberta
  const [ativos] = useState(() => ativosParaEtiqueta(r, i).map((e) => ({ e, atual: etiquetaAtual(r, x.etiquetasPassadas, e.id)?.codigo ?? null })));
  const troca = ativos.length > 0 && podeColarQr({
    semQr: true, podeGravar: usuario.podeGravar !== false && !x.bloqueada, modulos: r.modulos, permissao: { editar: pode("equipamentos", "editar"), criar: pode("equipamentos", "criar") },
  });
  const aviso = useAvisoDeInativo(!troca, x.atividade.id, valor, registrar);
  const passar = usePassarEtiqueta(x.atividade.id, registrar);
  const [escolhido, setEscolhido] = useState<(typeof ativos)[number] | null>(null);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const naOs = x.equipamentos.some((e) => e.equipamento.id === i.id);

  async function confirmar() {
    if (!escolhido || gravando) return;
    setGravando(true); setErro(null);
    try {
      const recusa = await passar(i, escolhido.e, valor, escolhido.atual);
      if (recusa) { setErro(recusa); return; }
      onPassada(escolhido.e);
    } catch { /* sem espaço no aparelho: o app já avisou */ } finally { setGravando(false); }
  }

  if (escolhido) {
    const p = perguntaPassar(i, escolhido.e.titulo, escolhido.atual);
    return (
      <Modal aberto folha titulo={p.titulo} onFechar={onFechar}>
        <div className="space-y-4" data-confirmar-passagem={escolhido.e.id}>
          <p className="text-base text-ink">{p.mensagem}</p>
          {erro && <p role="alert" className="text-sm font-semibold text-atrasado-texto" data-passagem-erro>{erro}</p>}
          {erro
            ? <button type="button" onClick={onFechar} className={BOTAO_PRINCIPAL}>Fechar</button>
            : (
              <>
                <button type="button" onClick={() => void confirmar()} disabled={gravando} className={BOTAO_PRINCIPAL} data-passar-etiqueta>
                  {gravando && <Loader2 className="w-5 h-5 animate-spin" aria-hidden />} {p.confirmarTexto}
                </button>
                <button type="button" onClick={() => setEscolhido(null)} disabled={gravando} className={BOTAO_SECUNDARIO}>Voltar</button>
              </>
            )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal aberto folha titulo={TITULO_INATIVO} onFechar={onFechar}>
      <div className="space-y-4" data-etiqueta-inativa={i.id}>
        <div className="rounded-card border border-atencao/30 bg-atencao-claro px-3 py-3 text-atencao-texto">
          <p className="flex items-start gap-2 text-base font-semibold"><AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden /> {textoInativo(i.qr.codigo)}</p>
          <p className="mt-1 text-sm">{[i.titulo, i.local].filter(Boolean).join(" · ")}</p>
        </div>
        {troca ? (
          <section className="space-y-2">
            <p className="text-sm text-ink">{ESCOLHER_ATIVO}</p>
            <ul className="divide-y divide-surface-border rounded-card border border-surface-border">
              {ativos.map((a) => (
                <li key={a.e.id}>
                  <button type="button" onClick={() => setEscolhido(a)} data-ativo-para-etiqueta={a.e.id}
                    className="w-full min-h-[56px] flex items-center justify-between gap-3 px-3 py-3 text-left active:bg-surface-alt touch-target">
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink break-words">{tituloNaLista(a.e)}</span>
                      <span className="block text-xs text-ink-muted break-words">{[detalheNaLista(a.e), a.e.setor].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 text-sm text-ink-muted">{a.atual ?? ROTULO_SEM_ETIQUETA}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : aviso && <p role="status" className="text-base text-ink" data-aviso-escritorio>{aviso}</p>}
        {naOs && <button type="button" onClick={() => onAbrir(i.id)} className={BOTAO_PRINCIPAL} data-abrir-inativo>Abrir na OS</button>}
        <button type="button" onClick={onFechar} className={BOTAO_SECUNDARIO}>{troca ? "Cancelar" : "Fechar"}</button>
      </div>
    </Modal>
  );
}
