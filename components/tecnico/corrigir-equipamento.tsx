"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageSquare } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { useTecnico } from "@/components/tecnico/contexto";
import { ToqueNaCamada, useFecharComRascunho } from "@/components/tecnico/fechar-com-rascunho";
import { UNIDADES_CAPACIDADE, montarCapacidade } from "@/lib/tecnico/cadastro-equipamento";
import { ordenarPorUso, type CadastroLocal } from "@/lib/tecnico/tipo-sugestao";
import { chaveComparacao, grafiaExistente } from "@/lib/texto/comparar";
import { CampoSugestoes } from "@/components/tecnico/campo-sugestoes";
import { ROTULO_SUGESTOES_SALA, ROTULO_SUGESTOES_SETOR, sugestoesSala, sugestoesSetor, usosDaTela } from "@/lib/tecnico/sugestoes-local";
import {
  avisoMesmoModelo, dadosDaCorrecao, montarCorrecao, separarCapacidade, tiposDaFolha, valorDoTipo, valoresDoEquipamento,
  type CampoDaFolha, type ModoNaFolha,
} from "@/lib/tecnico/corrigir-equipamento";
import type { EquipamentoInfo, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const campo = "w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base text-ink";
const rotulo = "text-sm font-semibold text-ink";
const semSinal = () => typeof navigator !== "undefined" && !navigator.onLine;

const DICA: Record<ModoNaFolha, string> = {
  // g3-43: curto, sem o caminho das telas do escritório
  CONFERENCIA: "Vale na hora, também sem sinal; o escritório confere. Unidade, PMOC, contrato e QR: só o escritório.",
  SUGERE: "Vai como sugestão; o escritório aplica. Unidade, PMOC, contrato e QR: só o escritório.",
};

/** Os valores do formulário (a capacidade separada em número e unidade, como no cadastro em campo) */
type Form = { tipoEquipamentoId: string; localizacao: string; setor: string; marca: string; modelo: string; capacidade: string; unidadeCap: string; numeroSerie: string };

/** Valores sem repetição (a grafia que aparece primeiro), para as sugestões de sala e setor */
function unicos(vs: readonly (string | null | undefined)[]): string[] {
  const vistos = new Map<string, string>();
  for (const v of vs) {
    const t = (v ?? "").trim();
    if (t && !vistos.has(chaveComparacao(t))) vistos.set(chaveComparacao(t), t);
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
 * A24 (segunda rodada, item 11) — CORRIGIR o cadastro pela ficha: tipo, sala, setor, marca, modelo, capacidade e nº de
 * série. Monta a operação `corrigirEquipamento` do #461 (lib/equipamento/alteracoes-campo), com os nomes de campo do
 * cadastro. Unidade, PMOC, contrato, QR e fotos não aparecem. O que acontece é o modo da empresa: com conferência, vale
 * na hora (sem sinal também) e o escritório confere; só sugere, o escritório aplica ou descarta. "Mesmo modelo
 * cadastrado como outro tipo" é só um aviso (A16), nunca trava. Outro dado continua pela conversa da OS ("Outro dado").
 */
export function FolhaCorrigirEquipamento({ e, x, r, registrar, onFechar, onOutroDado }: {
  e: EquipamentoInfo; x: ExecucaoTela; r: RetratoAtividade;
  registrar: (ops: NovaOperacao[]) => Promise<void>;
  onFechar: () => void;
  /** "Outro dado": a mensagem ao escritório pela conversa da OS (o Corrigir de antes) */
  onOutroDado: () => void;
}) {
  const { motor, estado } = useTecnico();
  const modo: ModoNaFolha = r.correcao?.modo === "CONFERENCIA" ? "CONFERENCIA" : "SUGERE";
  const { tipos, conhecimento } = useMemo(() => dadosDaCorrecao(r), [r]);
  const tiposNaLista = useMemo(() => tiposDaFolha(conhecimento ? ordenarPorUso(tipos, conhecimento.uso) : tipos), [tipos, conhecimento]);
  const atuais = useMemo(() => valoresDoEquipamento(e), [e]);
  const inicial = useMemo<Form>(() => {
    const cap = separarCapacidade(atuais.capacidade);
    return {
      tipoEquipamentoId: atuais.tipoEquipamentoId ?? "", localizacao: atuais.localizacao ?? "", setor: atuais.setor ?? "", marca: atuais.marca ?? "",
      modelo: atuais.modelo ?? "", capacidade: cap.valor, unidadeCap: cap.unidade, numeroSerie: atuais.numeroSerie ?? "",
    };
  }, [atuais]);
  const [f, setF] = useState<Form>(inicial);
  const muda = (k: keyof Form) => (ev: { target: { value: string } }) => setF((v) => ({ ...v, [k]: ev.target.value }));
  const [salvando, setSalvando] = useState(false);
  // Os cadastros em campo ainda na fila do aparelho (o mesmo modelo cadastrado agora também conta no aviso)
  const [locais, setLocais] = useState<CadastroLocal[]>([]);
  useEffect(() => {
    if (!motor || !conhecimento) return;
    let vivo = true;
    motor.banco.fila().then((ops) => {
      if (vivo) setLocais(ops.flatMap((o) => (o.tipo === "cadastrarEquipamento" ? [{ marca: o.dados.marca, modelo: o.dados.modelo, tipo: o.dados.tipo, tipoCorrigidoDe: o.dados.tipoCorrigidoDe }] : [])));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [motor, estado.versao, conhecimento]);

  const ambientes = useMemo(() => unicos([...(r.cadastro?.ambientes ?? []), ...r.equipamentosUnidade.map((u) => u.ambiente)]), [r]);
  const setores = useMemo(() => unicos([...(r.cadastro?.setores ?? []), ...r.equipamentosUnidade.map((u) => u.setor)]), [r]);
  // app-07: as sugestões ordenadas pelos usos do local (sem o próprio equipamento)
  const usos = useMemo(() => usosDaTela(r.cadastro?.usos, r.equipamentosUnidade, x.equipamentos, r.cadastro).filter((u) => u.id !== e.id), [r, x.equipamentos, e.id]);
  // o valor que já veio do cadastro não filtra (só o que o técnico digitar)
  const digitadoSala = f.localizacao === inicial.localizacao ? "" : f.localizacao;
  const digitadoSetor = f.setor === inicial.setor ? "" : f.setor;
  const sugSala = useMemo(() => sugestoesSala(usos, digitadoSala, f.setor), [usos, digitadoSala, f.setor]);
  const sugSetor = useMemo(() => sugestoesSetor(usos, digitadoSetor), [usos, digitadoSetor]);
  // Só o que o técnico mexeu vai (o "12000" sem unidade no cadastro não vira "12000 BTU/h" sozinho). Sala e setor iguais
  // (maiúscula, acento, espaço) a um que a unidade já tem: a grafia que já existe
  const editados = useMemo(() => {
    const d: Partial<Record<CampoDaFolha, string | null>> = {};
    for (const k of ["tipoEquipamentoId", "marca", "modelo", "numeroSerie"] as const) if (f[k] !== inicial[k]) d[k] = f[k];
    if (f.localizacao !== inicial.localizacao) d.localizacao = grafiaExistente(f.localizacao, ambientes);
    if (f.setor !== inicial.setor) d.setor = grafiaExistente(f.setor, setores);
    if (f.capacidade !== inicial.capacidade || f.unidadeCap !== inicial.unidadeCap) d.capacidade = montarCapacidade(f.capacidade, f.unidadeCap) ?? null;
    return d;
  }, [f, inicial, ambientes, setores]);
  const correcao = montarCorrecao(atuais, editados);

  // "Mesmo modelo cadastrado como outro tipo": só quando o tipo, a marca ou o modelo mudam (aviso, nunca trava)
  const mexeuNoModelo = !!correcao && ["tipoEquipamentoId", "marca", "modelo"].some((k) => k in correcao.campos);
  const aviso = mexeuNoModelo
    ? avisoMesmoModelo(conhecimento, tipos,
      { marca: atuais.marca, modelo: atuais.modelo, tipo: valorDoTipo(atuais.tipoEquipamentoId, tipos) },
      { marca: f.marca, modelo: f.modelo, tipo: valorDoTipo(f.tipoEquipamentoId || null, tipos) }, locais)
    : null;

  // O tipo de hoje fora da lista (ex.: um tipo desativado): continua aparecendo como está
  const tipoForaDaLista = !!atuais.tipoEquipamentoId && !tiposNaLista.some((t) => t.tipoEquipamentoId === atuais.tipoEquipamentoId);

  // g3-02/g3-03: com correção não salva, o X, o toque fora e o "Outro dado" perguntam antes (a pergunta do voltar do aparelho)
  const { fechar, marcarToque, podeDescartar } = useFecharComRascunho(!!correcao, onFechar);
  const outroDado = async () => { if (await podeDescartar()) onOutroDado(); };
  const comTipo = tiposNaLista.length > 0 || tipoForaDaLista;
  const dica = <Dica rotulo="Corrigir o cadastro" texto={DICA[modo]} lado="esquerda" />;

  async function salvar() {
    if (!correcao) return;
    setSalvando(true);
    try {
      await registrar([{ tipo: "corrigirEquipamento", atividadeId: x.atividade.id, equipamentoId: e.id, dados: correcao, ...(modo === "CONFERENCIA" && { correcaoNaTela: true }) } as NovaOperacao]);
      const offline = semSinal();
      toast(modo === "CONFERENCIA"
        ? (offline ? "Correção guardada no aparelho: sobe quando houver sinal." : "Cadastro corrigido.")
        : (offline ? "Sugestão guardada no aparelho: sobe quando houver sinal." : "Sugestão enviada ao escritório."));
      onFechar();
    } catch { setSalvando(false); }
  }

  const folha = (
    <Modal aberto folha titulo="Corrigir o cadastro" onFechar={fechar}>
      <div className="space-y-4" data-folha-corrigir={modo}>
        {/* g3-21: o (i) ao lado do primeiro rótulo (sozinho numa linha só quando a folha não tem o Tipo) */}
        {!comTipo && <p className="flex justify-end -mb-2">{dica}</p>}

        {comTipo && (
          <div className="space-y-1" data-corrigir-campo="tipoEquipamentoId">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={`corrigir-tipo-${e.id}`} className={rotulo}>Tipo</label>
              {dica}
            </div>
            <select id={`corrigir-tipo-${e.id}`} value={f.tipoEquipamentoId} onChange={muda("tipoEquipamentoId")} data-corrigir-tipo className={campo}>
              {!f.tipoEquipamentoId && <option value="">Escolha…</option>}
              {tipoForaDaLista && <option value={atuais.tipoEquipamentoId!}>{e.tipo?.nome ?? "Tipo atual"}</option>}
              {tiposNaLista.map((t) => <option key={t.tipoEquipamentoId} value={t.tipoEquipamentoId}>{t.nome}</option>)}
            </select>
          </div>
        )}
        {aviso && <p role="status" className="text-sm text-ink-muted" data-aviso-mesmo-modelo>{aviso}</p>}

        {/* app-07: as mesmas sugestões do cadastro (os usados por último no local, a Sala do Setor escolhido) e os chips */}
        <div className="space-y-3">
          <CampoSugestoes id={`corrigir-ambiente-${e.id}`} rotulo="Sala" valor={f.localizacao} onMudar={(v) => muda("localizacao")({ target: { value: v } })}
            sugestoes={sugSala} rotuloChips={ROTULO_SUGESTOES_SALA} maxLength={120} classeCampo={campo} classeRotulo={rotulo} dados="corrigir-localizacao" />
          <CampoSugestoes id={`corrigir-setor-${e.id}`} rotulo="Setor" valor={f.setor} onMudar={(v) => muda("setor")({ target: { value: v } })}
            sugestoes={sugSetor} rotuloChips={ROTULO_SUGESTOES_SETOR} maxLength={120} classeCampo={campo} classeRotulo={rotulo} dados="corrigir-setor" />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className={rotulo}>Marca</span>
            <input value={f.marca} onChange={muda("marca")} maxLength={80} aria-label="Marca" data-corrigir-marca className={campo} />
          </label>
          <label className="block space-y-1">
            <span className={rotulo}>Modelo</span>
            <input value={f.modelo} onChange={muda("modelo")} maxLength={120} aria-label="Modelo" data-corrigir-modelo className={campo} />
          </label>
        </div>

        <div className="space-y-1">
          <span className={rotulo}>Capacidade</span>
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <input value={f.capacidade} onChange={(ev) => setF((v) => ({ ...v, capacidade: ev.target.value.replace(/[^\d.,]/g, "") }))} maxLength={12} inputMode="decimal"
              aria-label="Capacidade" data-corrigir-capacidade className={campo} />
            <select value={f.unidadeCap} onChange={muda("unidadeCap")} aria-label="Unidade da capacidade" className={campo}>
              {UNIDADES_CAPACIDADE.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
        </div>

        <label className="block space-y-1">
          <span className={rotulo}>Nº de série</span>
          <input value={f.numeroSerie} onChange={muda("numeroSerie")} maxLength={80} aria-label="Número de série" data-corrigir-serie autoCapitalize="characters" className={campo} />
        </label>

        <button type="button" onClick={() => void outroDado()} data-corrigir-outro-dado
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 text-sm font-semibold text-primary-700 touch-target">
          <MessageSquare className="w-4 h-4" aria-hidden /> Outro dado: escrever ao escritório
        </button>

        <button type="button" onClick={salvar} disabled={!correcao || salvando} data-corrigir-salvar
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">
          {modo === "CONFERENCIA" ? "Salvar correção" : "Enviar sugestão"}
        </button>
      </div>
    </Modal>
  );
  return <ToqueNaCamada onToque={marcarToque}>{folha}</ToqueNaCamada>;
}
