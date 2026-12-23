"use client";

/**
 * MEDIDAS DA VISTORIA no app do técnico: na OS cujo tipo pede orçamento ao concluir, o cartão com os ambientes medidos
 * (área, capacidade, metros de tubulação, aparelhos) e a observação para o orçamento. Cada gravação vai para a fila (sem
 * sinal também), pela mesma operação do "Precisa de orçamento", com a lista inteira; o orçamento que nasce da OS já abre
 * com elas (lib/orcamentos/vistoria). As regras estão em lib/tecnico/medidas.
 */
import { useState } from "react";
import { ChevronRight, Ruler } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { confirmar } from "@/components/ui/avisos";
import { CARTAO } from "@/components/tecnico/grade";
import { CabecalhoSecao } from "@/components/tecnico/abas-os";
import { CampoObservacao } from "@/components/tecnico/precisa-orcamento";
import { obsOrcamento } from "@/lib/tecnico/precisa-orcamento";
import { AMBIENTE_MAX, MAX_AMBIENTES, detalheDaMedida, lerNumero, medidaSchema, type MedidaAmbiente } from "@/lib/tecnico/medidas";
import { CAPACIDADES } from "@/lib/leads/btu";
import type { ExecucaoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

type Registrar = (ops: NovaOperacao[]) => Promise<void>;

const CAMPO = "w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base min-h-[48px]";
const LINHA = "w-full text-left px-4 py-2.5 min-h-[56px] leading-snug flex items-center gap-3 active:bg-surface-alt touch-target";

export function MedidasDaVistoria({ x, so, registrar }: { x: ExecucaoTela; /** só leitura */ so: boolean; registrar: Registrar }) {
  const [aberto, setAberto] = useState<number | "novo" | "observacao" | null>(null);
  const medidas = x.orcamento?.medidas ?? [];
  const observacao = x.orcamento?.observacao ?? null;
  if (!x.orcamento?.aoConcluir || (so && !medidas.length && !observacao)) return null;

  async function gravar(novas: MedidaAmbiente[], obs: string | null) {
    await registrar([{ tipo: "precisaOrcamento", atividadeId: x.atividade.id, dados: { marcado: !!(novas.length || obs), observacao: obs, medidas: novas } }]);
    setAberto(null);
  }
  const editando = typeof aberto === "number" ? medidas[aberto] : null;
  return (
    <section className="space-y-2" data-medidas-vistoria={medidas.length}>
      <CabecalhoSecao titulo="Medidas para o orçamento" contagem={medidas.length > 0 && <span>{medidas.length}</span>} />
      <div className={cn(CARTAO, "overflow-hidden divide-y divide-surface-border")}>
        {medidas.map((m, i) => (
          <button key={i} type="button" disabled={so} onClick={() => setAberto(i)} data-medida={i} className={LINHA}>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-ink break-words">{m.ambiente}</span>
              <span className="block text-sm text-ink-muted">{detalheDaMedida(m)}</span>
            </span>
            {!so && <ChevronRight className="w-5 h-5 text-ink-muted shrink-0" aria-hidden />}
          </button>
        ))}
        {(!so || observacao) && (
          <button type="button" disabled={so} onClick={() => setAberto("observacao")} data-observacao-vistoria className={LINHA}>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-ink">Observação para o orçamento</span>
              <span className="block text-sm text-ink-muted whitespace-pre-wrap break-words">{observacao ?? "Nenhuma"}</span>
            </span>
            {!so && <ChevronRight className="w-5 h-5 text-ink-muted shrink-0" aria-hidden />}
          </button>
        )}
      </div>
      {!so && medidas.length < MAX_AMBIENTES && (
        <button type="button" onClick={() => setAberto("novo")} data-adicionar-ambiente
          className="w-full rounded-card border border-primary-200 bg-white text-primary-700 min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 active:bg-primary-50 touch-target">
          <Ruler className="w-5 h-5" aria-hidden /> Medir ambiente
        </button>
      )}
      {(aberto === "novo" || editando) && (
        <ModalMedida medida={editando} onFechar={() => setAberto(null)}
          onSalvar={(m) => gravar(editando ? medidas.map((y, i) => (i === aberto ? m : y)) : [...medidas, m], observacao)}
          onExcluir={editando ? () => gravar(medidas.filter((_, i) => i !== aberto), observacao) : undefined} />
      )}
      {aberto === "observacao" && <ModalObservacao inicial={observacao} onFechar={() => setAberto(null)} onSalvar={(o) => gravar(medidas, o)} />}
    </section>
  );
}

const paraCampo = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));

function ModalMedida({ medida, onFechar, onSalvar, onExcluir }: {
  medida: MedidaAmbiente | null; onFechar: () => void; onSalvar: (m: MedidaAmbiente) => Promise<void>; onExcluir?: () => Promise<void>;
}) {
  const [f, setF] = useState({ ambiente: medida?.ambiente ?? "", area: paraCampo(medida?.area), btu: medida?.btu ? String(medida.btu) : "", metros: paraCampo(medida?.metros), aparelhos: String(medida?.aparelhos ?? 1) });
  const [erro, setErro] = useState<{ campo: string; msg: string } | null>(null);
  const [gravando, setGravando] = useState(false);
  const mudar = (k: keyof typeof f) => (e: { target: { value: string } }) => { setErro(null); setF((v) => ({ ...v, [k]: e.target.value })); };
  async function salvar() {
    const r = medidaSchema.safeParse({ ambiente: f.ambiente, area: lerNumero(f.area), btu: f.btu ? Number(f.btu) : null, metros: lerNumero(f.metros), aparelhos: lerNumero(f.aparelhos) ?? 1 });
    if (!r.success) { setErro({ campo: String(r.error.issues[0].path[0]), msg: r.error.issues[0].message }); return; }
    setGravando(true);
    try { await onSalvar(r.data); } finally { setGravando(false); }
  }
  const capacidades = medida?.btu && !(CAPACIDADES as readonly number[]).includes(medida.btu) ? [medida.btu, ...CAPACIDADES] : [...CAPACIDADES];
  const campo = (k: "area" | "metros" | "aparelhos", rotulo: string, modo: "decimal" | "numeric") => (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-ink">{rotulo}</span>
      <input inputMode={modo} autoComplete="off" value={f[k]} onChange={mudar(k)} data-campo-medida={k} aria-invalid={erro?.campo === k || undefined}
        className={cn(CAMPO, erro?.campo === k && "border-atrasado")} />
    </label>
  );
  return (
    <Modal aberto titulo={medida ? "Editar ambiente" : "Medir ambiente"} onFechar={onFechar} folha>
      <div className="space-y-4" data-modal-medida>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">Ambiente <span className="text-atrasado-texto" aria-hidden>*</span></span>
          <input value={f.ambiente} onChange={mudar("ambiente")} maxLength={AMBIENTE_MAX} autoComplete="off" data-campo-medida="ambiente" required
            aria-invalid={erro?.campo === "ambiente" || undefined} placeholder="Ex.: Sala de reunião" className={cn(CAMPO, erro?.campo === "ambiente" && "border-atrasado")} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {campo("area", "Área (m²)", "decimal")}
          <label className="block space-y-1">
            <span className="text-sm font-medium text-ink">Capacidade (BTU/h)</span>
            <select value={f.btu} onChange={mudar("btu")} data-campo-medida="btu" className={CAMPO}>
              <option value="">A definir</option>
              {capacidades.map((c) => <option key={c} value={c}>{c.toLocaleString("pt-BR")}</option>)}
            </select>
          </label>
          {campo("metros", "Tubulação (m)", "decimal")}
          {campo("aparelhos", "Aparelhos", "numeric")}
        </div>
        {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-medida={erro.campo}>{erro.msg}</p>}
        <button type="button" disabled={gravando} onClick={salvar} data-salvar-medida
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">Salvar ambiente</button>
        {onExcluir && (
          <button type="button" disabled={gravando} data-excluir-medida onClick={async () => { if (await confirmar({ mensagem: `Excluir ${medida!.ambiente}?`, confirmarTexto: "Excluir", perigo: true })) await onExcluir(); }}
            className="w-full rounded-card border border-surface-border py-3 font-semibold touch-target disabled:opacity-40">Excluir</button>
        )}
      </div>
    </Modal>
  );
}

function ModalObservacao({ inicial, onFechar, onSalvar }: { inicial: string | null; onFechar: () => void; onSalvar: (o: string | null) => Promise<void> }) {
  const [valor, setValor] = useState(inicial ?? "");
  const [gravando, setGravando] = useState(false);
  return (
    <Modal aberto titulo="Observação para o orçamento" onFechar={onFechar} folha>
      <div className="space-y-4" data-modal-observacao-vistoria>
        <CampoObservacao valor={valor} onChange={setValor} />
        <button type="button" disabled={gravando} data-salvar-observacao-vistoria onClick={async () => { setGravando(true); try { await onSalvar(obsOrcamento(valor)); } finally { setGravando(false); } }}
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">Salvar observação</button>
      </div>
    </Modal>
  );
}
