"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageSquare } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { BotaoFoto, Miniatura } from "@/components/tecnico/captura";
import { BOTAO_SECUNDARIO } from "@/components/tecnico/cadastro-equipamento";
import { useTecnico } from "@/components/tecnico/contexto";
import { UNIDADES_CAPACIDADE, montarCapacidade } from "@/lib/tecnico/cadastro-equipamento";
import { ordenarPorUso, type CadastroLocal } from "@/lib/tecnico/tipo-sugestao";
import { chaveComparacao, grafiaExistente } from "@/lib/texto/comparar";
import {
  MAX_FOTOS_EQUIPAMENTO, MAX_FOTOS_NOVAS_CORRECAO, avisoMesmoModelo, dadosDaCorrecao, montarCorrecao, separarCapacidade, valoresDoEquipamento,
  type CampoCorrecao,
} from "@/lib/tecnico/corrigir-equipamento";
import type { FichaRetrato } from "@/lib/tecnico/ficha-equipamento";
import type { EquipamentoInfo, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const campo = "w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base text-ink";
const rotulo = "text-sm font-semibold text-ink";
const semSinal = () => typeof navigator !== "undefined" && !navigator.onLine;

const DICA: Record<"CONFERENCIA" | "SUGERIR", string> = {
  CONFERENCIA: "A correção vale na hora no cadastro, também sem sinal, e fica marcada para o escritório conferir. Trocar o tipo ensina o modelo para os próximos cadastros. Unidade, PMOC, contrato e QR ficam com o escritório.",
  SUGERIR: "A correção vai como sugestão: o cadastro só muda quando o escritório aceitar. Unidade, PMOC, contrato e QR ficam com o escritório.",
};

/** Os valores do formulário (a capacidade separada em número e unidade, como no cadastro em campo) */
type Form = { tipo: string; ambiente: string; setor: string; marca: string; modelo: string; capacidade: string; unidadeCap: string; numeroSerie: string };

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
 * A24 (segunda rodada, item 11) — CORRIGIR o cadastro pela ficha: tipo, sala, setor, marca, modelo, capacidade, nº de
 * série e fotos. Unidade, PMOC, contrato e QR não aparecem (são do escritório). O que acontece é o modo da empresa
 * (lib/tecnico/corrigir-equipamento): com conferência, vale na hora (sem sinal também); só sugere, vai para o
 * escritório aceitar. "Mesmo modelo cadastrado como outro tipo" é só um aviso, nunca trava. Outro dado (tensão, fluido…)
 * continua pela conversa da OS ("Outro dado").
 */
export function FolhaCorrigirEquipamento({ e, ficha, x, r, registrar, endereco, onFechar, onOutroDado }: {
  e: EquipamentoInfo; ficha: FichaRetrato | null; x: ExecucaoTela; r: RetratoAtividade;
  registrar: (ops: NovaOperacao[]) => Promise<void>; endereco?: string | null;
  onFechar: () => void;
  /** "Outro dado": a mensagem ao escritório pela conversa da OS (o Corrigir de antes) */
  onOutroDado: () => void;
}) {
  const { motor, estado } = useTecnico();
  const modo = r.correcao?.modo === "CONFERENCIA" ? "CONFERENCIA" : "SUGERIR";
  const { tipos, conhecimento } = useMemo(() => dadosDaCorrecao(r), [r]);
  const tiposNaLista = useMemo(() => (conhecimento ? ordenarPorUso(tipos, conhecimento.uso) : tipos), [tipos, conhecimento]);
  const atuais = useMemo(() => valoresDoEquipamento(e, tipos), [e, tipos]);
  const inicial = useMemo<Form>(() => {
    const cap = separarCapacidade(atuais.capacidade);
    return {
      tipo: atuais.tipo ?? "", ambiente: atuais.ambiente ?? "", setor: atuais.setor ?? "", marca: atuais.marca ?? "", modelo: atuais.modelo ?? "",
      capacidade: cap.valor, unidadeCap: cap.unidade, numeroSerie: atuais.numeroSerie ?? "",
    };
  }, [atuais]);
  const [f, setF] = useState<Form>(inicial);
  const muda = (k: keyof Form) => (ev: { target: { value: string } }) => setF((v) => ({ ...v, [k]: ev.target.value }));
  const [novas, setNovas] = useState<string[]>([]);
  const [remover, setRemover] = useState<string[]>([]);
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

  // As fotos do cadastro (a capa primeiro): as do servidor menos as já tiradas neste aparelho; as novas da correção
  // anterior ainda sem envio aparecem como "no aparelho" (sem o X: ainda não têm identificação no servidor)
  const tiradasAntes = new Set(e.correcaoLocal?.fotosRemovidas ?? []);
  const doServidor = (ficha?.fotos ?? []).filter((p) => !tiradasAntes.has(p.ref));
  const naFila = e.correcaoLocal?.modo === "CONFERENCIA" ? e.correcaoLocal.fotosNovas : [];
  const ficam = doServidor.filter((p) => !remover.includes(p.ref)).length + naFila.length;
  const podeFoto = novas.length < MAX_FOTOS_NOVAS_CORRECAO && ficam + novas.length < MAX_FOTOS_EQUIPAMENTO;

  const ambientes = useMemo(() => unicos([...(r.cadastro?.ambientes ?? []), ...r.equipamentosUnidade.map((u) => u.ambiente)]), [r]);
  const setores = useMemo(() => unicos([...(r.cadastro?.setores ?? []), ...r.equipamentosUnidade.map((u) => u.setor)]), [r]);
  // Só o que o técnico mexeu vai (o "12000" sem unidade no cadastro não vira "12000 BTU/h" sozinho). Sala e setor iguais
  // (maiúscula, acento, espaço) a um que a unidade já tem: a grafia que já existe (a mesma regra do servidor)
  const editados = useMemo(() => {
    const d: Partial<Record<CampoCorrecao, string | null>> = {};
    for (const k of ["tipo", "marca", "modelo", "numeroSerie"] as const) if (f[k] !== inicial[k]) d[k] = f[k];
    if (f.ambiente !== inicial.ambiente) d.ambiente = grafiaExistente(f.ambiente, ambientes);
    if (f.setor !== inicial.setor) d.setor = grafiaExistente(f.setor, setores);
    if (f.capacidade !== inicial.capacidade || f.unidadeCap !== inicial.unidadeCap) d.capacidade = montarCapacidade(f.capacidade, f.unidadeCap) ?? null;
    return d;
  }, [f, inicial, ambientes, setores]);
  const correcao = montarCorrecao(modo, atuais, editados, { novas, remover });

  // "Mesmo modelo cadastrado como outro tipo": só quando o tipo, a marca ou o modelo mudam (aviso, nunca trava)
  const mexeuNoModelo = !!correcao && ["tipo", "marca", "modelo"].some((k) => k in correcao.campos);
  const aviso = mexeuNoModelo
    ? avisoMesmoModelo(conhecimento, tipos, { marca: atuais.marca, modelo: atuais.modelo, tipo: atuais.tipo }, { marca: f.marca, modelo: f.modelo, tipo: f.tipo || null }, locais)
    : null;

  // O tipo de hoje fora da lista (ex.: um tipo desativado): continua aparecendo como está
  const tipoForaDaLista = !!atuais.tipo && !tipos.some((t) => t.valor === atuais.tipo);

  async function salvar() {
    if (!correcao) return;
    setSalvando(true);
    try {
      await registrar([{ tipo: "corrigirEquipamento", atividadeId: x.atividade.id, equipamentoId: e.id, dados: correcao } as NovaOperacao]);
      const offline = semSinal();
      toast(modo === "CONFERENCIA"
        ? (offline ? "Correção guardada no aparelho: sobe sozinha quando houver sinal." : "Cadastro corrigido.")
        : (offline ? "Sugestão guardada no aparelho: sobe sozinha quando houver sinal." : "Sugestão enviada ao escritório."));
      onFechar();
    } catch { setSalvando(false); }
  }

  return (
    <Modal aberto folha titulo="Corrigir o cadastro" onFechar={onFechar}>
      <div className="space-y-4" data-folha-corrigir={modo}>
        <p className="flex justify-end -mb-2"><Dica rotulo="Corrigir o cadastro" texto={DICA[modo]} lado="esquerda" /></p>

        {(tipos.length > 0 || tipoForaDaLista) && (
          <div className="space-y-1" data-corrigir-campo="tipo">
            <label htmlFor={`corrigir-tipo-${e.id}`} className={rotulo}>Tipo</label>
            <select id={`corrigir-tipo-${e.id}`} value={f.tipo} onChange={muda("tipo")} data-corrigir-tipo className={campo}>
              {!f.tipo && <option value="">Escolha…</option>}
              {tipoForaDaLista && <option value={atuais.tipo!}>{e.tipo?.nome ?? atuais.tipo}</option>}
              {tiposNaLista.map((t) => <option key={t.valor} value={t.valor}>{t.nome}</option>)}
            </select>
          </div>
        )}
        {aviso && <p role="status" className="text-sm text-ink-muted" data-aviso-mesmo-modelo>{aviso}</p>}

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className={rotulo}>Sala</span>
            <input value={f.ambiente} onChange={muda("ambiente")} maxLength={80} list={`corrigir-ambientes-${e.id}`} aria-label="Sala" data-corrigir-ambiente className={campo} />
          </label>
          <label className="block space-y-1">
            <span className={rotulo}>Setor</span>
            <input value={f.setor} onChange={muda("setor")} maxLength={80} list={`corrigir-setores-${e.id}`} aria-label="Setor" data-corrigir-setor className={campo} />
          </label>
          <datalist id={`corrigir-ambientes-${e.id}`}>{ambientes.map((s) => <option key={s} value={s} />)}</datalist>
          <datalist id={`corrigir-setores-${e.id}`}>{setores.map((s) => <option key={s} value={s} />)}</datalist>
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

        <div className="space-y-2" data-corrigir-fotos>
          <span className={rotulo}>Fotos</span>
          {(doServidor.length > 0 || naFila.length > 0 || novas.length > 0) && (
            <div className="flex flex-wrap gap-3 pt-2">
              {novas.map((src, i) => (
                <Miniatura key={`n${i}`} src={src} alt={`foto nova ${i + 1}`} pendente onRemover={() => setNovas((ns) => ns.filter((_, j) => j !== i))} />
              ))}
              {naFila.map((src, i) => <Miniatura key={`q${i}`} src={src} alt={`foto no aparelho ${i + 1}`} pendente />)}
              {doServidor.filter((p) => !remover.includes(p.ref)).map((p, i) => (
                <Miniatura key={p.ref} src={p.url} alt={i === 0 && !novas.length && !naFila.length ? "foto de capa do cadastro" : `foto ${i + 1} do cadastro`}
                  onRemover={() => setRemover((rs) => [...rs, p.ref])} />
              ))}
            </div>
          )}
          {podeFoto && <BotaoFoto soCamera rotulo="Adicionar foto" marca={{ osNumero: x.os.numero, endereco: endereco ?? null }} onFoto={(d) => setNovas((ns) => [...ns, d])} className={BOTAO_SECUNDARIO} />}
        </div>

        <button type="button" onClick={onOutroDado} data-corrigir-outro-dado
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
}
