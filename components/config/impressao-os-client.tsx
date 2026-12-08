"use client";

import { useState } from "react";
import { Eye, FileText, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { cn } from "@/lib/utils";
import {
  CONFIG_RELATORIO_PADRAO, mostraSecao, SECOES_ATIVIDADE, SECOES_RELATORIO, type ConfigRelatorioOs, type SecaoAtividadeId, type SecaoRelatorioId,
} from "@/lib/relatorio-os/config";
import { MAX_METODO_HIGIENIZACAO, MAX_TEXTO_HIGIENIZACAO, MODELOS_NA_TELA, MODELOS_RELATORIO, type DadosHigienizacao } from "@/lib/relatorio-os/modelos";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { OPCOES_FOTOS_POR_EQUIPAMENTO } from "@/lib/relatorio-os/fotos";

export interface TipoOsModelo { id: string; nome: string; modeloRelatorio: string | null; relatorioFotosPorEquipamento?: number | null }

/**
 * R4: o relatório da ATIVIDADE (o que o cliente recebe pelo link e no PDF) por tipo de OS. Cada tipo escolhe o
 * modelo (padrão, vistoria, higienização); as seções de todos os tipos e as de cada modelo ligam e desligam aqui; e o
 * padrão da higienização da empresa (a OS que não informa outro usa este).
 */
function RelatorioAtividadePorTipo({ tipos, modelos, fotos, cfg, hig, podeEditar, onModelo, onFotos, onSecao, onHig }: {
  tipos: TipoOsModelo[]; modelos: Record<string, string | null>; fotos: Record<string, number | null>; cfg: ConfigRelatorioOs; hig: DadosHigienizacao; podeEditar: boolean;
  onModelo: (tipoId: string, modelo: string | null) => void; onFotos: (tipoId: string, limite: number | null) => void; onSecao: (id: SecaoAtividadeId, ativo: boolean) => void;
  onHig: (campo: keyof DadosHigienizacao, valor: string) => void;
}) {
  // O modelo sem seção própria para ligar (a vistoria usa só as de todos os tipos) não ganha um título vazio
  const grupos = [
    { chave: "todos", titulo: "Todos os tipos de OS", secoes: SECOES_ATIVIDADE.filter((s) => s.modelo === null) },
    ...MODELOS_NA_TELA.map((m) => ({ chave: m.id, titulo: m.nome, secoes: SECOES_ATIVIDADE.filter((s) => s.modelo === m.id) })),
  ].filter((g) => g.secoes.length > 0);
  return (
    <div className="card overflow-hidden" data-relatorio-atividade-tipos>
      <div className="px-4 py-3 border-b border-surface-border bg-surface-alt/40 flex items-center gap-2 text-sm">
        <FileText className="w-4 h-4 text-ink-muted" />
        <span className="font-semibold text-ink">Relatório da atividade por tipo de OS</span>
        <Dica texto="O relatório que o cliente recebe pelo link e em PDF. O modelo define o título e as seções. Vistoria: resumo de defeitos e sem fotos de antes e depois. Higienização: produto aplicado e método. Fotos por equipamento: o padrão é todas; com um limite, cada equipamento leva primeiro uma foto de antes e uma de depois." rotulo="Relatório da atividade" lado="direita" />
      </div>
      <div className="p-4 space-y-5">
        {tipos.length === 0 ? (
          <p className="text-sm text-ink-muted">Nenhum tipo de OS ativo.</p>
        ) : (
          <ul className="divide-y divide-surface-border" data-modelos-tipos>
            {tipos.map((t) => (
              <li key={t.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2" data-tipo-os={t.id}>
                <span className="text-sm text-ink break-words min-w-0">{t.nome}</span>
                <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                  <Select aria-label={`Modelo do relatório de ${t.nome}`} className="sm:w-48" disabled={!podeEditar}
                    value={modelos[t.id] && MODELOS_RELATORIO[modelos[t.id] as keyof typeof MODELOS_RELATORIO]?.implementado ? modelos[t.id]! : ""}
                    onChange={(e) => onModelo(t.id, e.target.value || null)}>
                    <option value="">Padrão</option>
                    {MODELOS_NA_TELA.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </Select>
                  {/* Revisão do relatório ao cliente: o limite de fotos de cada equipamento (padrão: todas) */}
                  <Select aria-label={`Fotos por equipamento de ${t.nome}`} className="sm:w-44" disabled={!podeEditar} data-fotos-por-equipamento={t.id}
                    value={fotos[t.id] ? String(fotos[t.id]) : ""} onChange={(e) => onFotos(t.id, e.target.value ? Number(e.target.value) : null)}>
                    <option value="">Todas as fotos</option>
                    {OPCOES_FOTOS_POR_EQUIPAMENTO.map((n) => <option key={n} value={n}>Até {n} por equipamento</option>)}
                  </Select>
                </div>
              </li>
            ))}
          </ul>
        )}

        {grupos.map((g) => (
          <div key={g.chave} data-grupo-secoes={g.chave}>
            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">{g.titulo}</p>
            <div className="divide-y divide-surface-border">
              {g.secoes.map((s) => (
                <div key={s.id} data-secao-atividade={s.id}>
                  <ToggleSwitch label={s.label} dica={s.dica} checked={cfg[s.id].ativo} disabled={!podeEditar} onChange={(v) => onSecao(s.id, v)} />
                </div>
              ))}
            </div>
            {g.chave === "HIGIENIZACAO" && (
              <div className="mt-2 space-y-3" data-higienizacao-padrao>
                {/* A17: o padrão é o plano B; o produto sai primeiro dos materiais lançados com registro */}
                <p className="text-sm font-semibold text-ink flex items-center gap-1.5" data-higienizacao-plano-b>
                  Padrão da empresa <Dica texto="Vale quando a atividade não tem produto com registro nos materiais." rotulo="Padrão da empresa" lado="direita" />
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField label="Produto"><Input value={hig.produto ?? ""} maxLength={MAX_TEXTO_HIGIENIZACAO} disabled={!podeEditar} onChange={(e) => onHig("produto", e.target.value)} /></FormField>
                  <FormField label="Fabricante"><Input value={hig.fabricante ?? ""} maxLength={MAX_TEXTO_HIGIENIZACAO} disabled={!podeEditar} onChange={(e) => onHig("fabricante", e.target.value)} /></FormField>
                  <FormField label="Registro"><Input value={hig.registro ?? ""} maxLength={MAX_TEXTO_HIGIENIZACAO} placeholder="Ex.: registro na Anvisa" disabled={!podeEditar} onChange={(e) => onHig("registro", e.target.value)} /></FormField>
                </div>
                <FormField label="Método"><Textarea value={hig.metodo ?? ""} maxLength={MAX_METODO_HIGIENIZACAO} disabled={!podeEditar} onChange={(e) => onHig("metodo", e.target.value)} /></FormField>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Configuração de impressão da OS: liga/desliga cada seção do relatório e escolhe quem vê —
 * "Cliente vê" (sai na versão do cliente e na interna) ou "Só interno" (só na versão interna).
 * Salvou: toast. Sem Configurações › gerenciar: só leitura, sem os botões.
 */
export function ImpressaoOsClient({ inicial, especialidadesInicial = true, podeEditar, tiposOs, higienizacaoInicial }: {
  inicial: ConfigRelatorioOs; especialidadesInicial?: boolean; podeEditar: boolean;
  /** R4: os tipos de OS ativos com o modelo do relatório (ausente: sem o cartão do relatório da atividade) */
  tiposOs?: TipoOsModelo[];
  /** R4: o padrão da higienização da empresa */
  higienizacaoInicial?: DadosHigienizacao;
}) {
  const [cfg, setCfg] = useState<ConfigRelatorioOs>(inicial);
  // Leva J: as especialidades do técnico junto ao nome (OS, relatório e portal)
  const [especialidades, setEspecialidades] = useState(especialidadesInicial);
  // R4: modelo por tipo de OS e o padrão da higienização
  const [modelos, setModelos] = useState<Record<string, string | null>>(() => Object.fromEntries((tiposOs ?? []).map((t) => [t.id, t.modeloRelatorio])));
  const [fotos, setFotos] = useState<Record<string, number | null>>(() => Object.fromEntries((tiposOs ?? []).map((t) => [t.id, t.relatorioFotosPorEquipamento ?? null])));
  const [hig, setHig] = useState<DadosHigienizacao>(higienizacaoInicial ?? { produto: null, fabricante: null, registro: null, metodo: null });
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const mudar = (id: SecaoRelatorioId, parte: Partial<ConfigRelatorioOs[SecaoRelatorioId]>) => {
    setCfg((c) => ({ ...c, [id]: { ...c[id], ...parte } }));
    setMsg(null);
  };
  const conta = (v: "cliente" | "interna") => SECOES_RELATORIO.filter((s) => mostraSecao(cfg, s.id, v)).length;

  async function salvar() {
    setSalvando(true); setMsg(null);
    try {
      const r = await fetch("/api/configuracoes/impressao-os", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...cfg, mostrarEspecialidadesTecnico: especialidades, ...(tiposOs && { modelosPorTipo: modelos, fotosPorTipo: fotos, higienizacao: hig }) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.erro ?? "Não foi possível salvar."); return; }
      toast("Configuração salva. Vale para os próximos relatórios abertos ou impressos.");
    } catch {
      setMsg("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-resumo-versoes>
        <div className="card p-4 flex items-start gap-3">
          <div className="p-2 rounded-lg bg-primary-50"><Eye className="w-4 h-4 text-primary-600" /></div>
          <div>
            <p className="text-sm font-semibold text-ink">Versão do cliente</p>
            <p className="text-xs text-ink-muted">Link público e PDF enviados ao cliente · <strong data-conta="cliente">{conta("cliente")}</strong> seções + cabeçalho</p>
          </div>
        </div>
        <div className="card p-4 flex items-start gap-3">
          <div className="p-2 rounded-lg bg-surface-linha"><Lock className="w-4 h-4 text-ink-muted" /></div>
          <div>
            <p className="text-sm font-semibold text-ink">Versão interna</p>
            <p className="text-xs text-ink-muted">Só para quem tem login (aba Relatórios da OS) · <strong data-conta="interna">{conta("interna")}</strong> seções + cabeçalho</p>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-surface-border bg-surface-alt/40 flex items-center gap-2 text-sm">
          <FileText className="w-4 h-4 text-ink-muted" />
          <span className="font-semibold text-ink">Cabeçalho</span>
          <Dica texto="Empresa, número da OS, tipo, situação e datas. Impresso sempre, nas duas versões. Seção desligada não é impressa; seção sem dados na OS é omitida." rotulo="Cabeçalho" lado="direita" />
        </div>
        <ul className="divide-y divide-surface-border">
          {SECOES_RELATORIO.map((s) => {
            const c = cfg[s.id];
            return (
              <li key={s.id} data-secao={s.id} className={cn("px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3", !c.ativo && "bg-surface-alt/40")}>
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <button
                    type="button" role="switch" aria-checked={c.ativo} aria-label={`Incluir ${s.label}`} disabled={!podeEditar}
                    onClick={() => mudar(s.id, { ativo: !c.ativo })}
                    className={cn("relative mt-0.5 inline-flex h-[22px] w-[40px] shrink-0 rounded-full transition-colors disabled:opacity-60", c.ativo ? "bg-success-500" : "bg-surface-border")}
                  >
                    <span className={cn("inline-block h-[18px] w-[18px] mt-[2px] rounded-full bg-white shadow transition-transform", c.ativo ? "translate-x-[20px]" : "translate-x-[2px]")} />
                  </button>
                  <div className="min-w-0">
                    <p className={cn("text-sm font-semibold flex items-center gap-1.5", c.ativo ? "text-ink" : "text-ink-muted")}>
                      <span className={cn(!c.ativo && "line-through")}>{s.label}</span> <Dica texto={s.dica} rotulo={s.label} />
                    </p>
                  </div>
                </div>
                <div role="radiogroup" aria-label={`Quem vê ${s.label}`} className={cn("grid grid-cols-2 gap-1 p-1 bg-surface-alt rounded-lg sm:w-64 shrink-0", !c.ativo && "opacity-50")}>
                  {([[true, "Cliente vê", Eye], [false, "Só interno", Lock]] as const).map(([v, rot, Icone]) => (
                    <button
                      key={rot} type="button" role="radio" aria-checked={c.cliente === v} disabled={!podeEditar || !c.ativo}
                      onClick={() => mudar(s.id, { cliente: v })} data-quem={v ? "cliente" : "interno"}
                      className={cn("inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors",
                        c.cliente === v ? (v ? "bg-white text-primary-700 shadow-sm" : "bg-white text-ink shadow-sm") : "text-ink-muted hover:text-ink")}
                    ><Icone className="w-3.5 h-3.5" /> {rot}</button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {tiposOs && (
        <RelatorioAtividadePorTipo
          tipos={tiposOs} modelos={modelos} fotos={fotos} cfg={cfg} hig={hig} podeEditar={podeEditar}
          onModelo={(id, m) => { setModelos((x) => ({ ...x, [id]: m })); setMsg(null); }}
          onFotos={(id, n) => { setFotos((x) => ({ ...x, [id]: n })); setMsg(null); }}
          onSecao={(id, ativo) => mudar(id, { ativo })}
          onHig={(c, v) => { setHig((h) => ({ ...h, [c]: v })); setMsg(null); }}
        />
      )}

      <div className="card p-4" data-config-especialidades>
        <ToggleSwitch
          label="Mostrar especialidades do técnico" checked={especialidades} disabled={!podeEditar}
          onChange={(v) => { setEspecialidades(v); setMsg(null); }}
          dica="Junto ao nome do técnico na OS, no relatório (PDF) e no portal do cliente: “João Silva — especialista em VRF e Chiller”. As especialidades vêm do cadastro do colaborador."
        />
      </div>

      {msg && <p role="alert" className="text-sm font-medium text-atrasado">{msg}</p>}
      {podeEditar ? (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => { setCfg(CONFIG_RELATORIO_PADRAO); setEspecialidades(true); setMsg(null); }}>Restaurar padrão</Button>
          <Button type="button" onClick={salvar} loading={salvando}>Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
  );
}
