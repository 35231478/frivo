"use client";

import { useRouter } from "next/navigation";
import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import Link from "next/link";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useState } from "react";
import { Eye, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { cn } from "@/lib/utils";
import {
  CONFIG_RELATORIO_EMPRESA_NOVA, CONFIG_RELATORIO_PADRAO, mostraSecao, SECOES_ATIVIDADE, SECOES_RELATORIO, type ConfigRelatorioOs, type SecaoAtividadeId, type SecaoRelatorioId,
} from "@/lib/relatorio-os/config";
import { MAX_METODO_HIGIENIZACAO, MAX_TEXTO_HIGIENIZACAO, MODELOS_NA_TELA, MODELOS_RELATORIO, type DadosHigienizacao } from "@/lib/relatorio-os/modelos";
import { PADRAO_DA_EMPRESA, type ModeloNaLista } from "@/lib/relatorio-os/modelo-empresa";
import { ModelosRelatorio } from "@/components/config/modelos-relatorio";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { OPCOES_FOTOS_POR_EQUIPAMENTO } from "@/lib/relatorio-os/fotos";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const SEM_HIGIENIZACAO: DadosHigienizacao = { produto: null, fabricante: null, registro: null, metodo: null };

export interface TipoOsModelo { id: string; nome: string; modeloRelatorio: string | null; relatorioFotosPorEquipamento?: number | null; relatorioModeloId?: string | null }

/** No celular não há cabeçalho de coluna: o rótulo fica acima do campo */
const NoCelular = ({ rotulo, children }: { rotulo: string; children: React.ReactNode }) => (
  <div className="min-w-0"><span className="sm:hidden block mb-1 text-xs text-ink-muted" aria-hidden>{rotulo}</span>{children}</div>
);

/**
 * R4: o relatório da ATIVIDADE (o que o cliente recebe pelo link e no PDF) por tipo de OS. Cada tipo escolhe o
 * modelo de relatório da empresa e o formato (padrão, vistoria, higienização); as seções de todos os tipos e as de cada modelo ligam e desligam aqui; e o
 * padrão da higienização da empresa (a OS que não informa outro usa este).
 */
function RelatorioAtividadePorTipo({ modelosEmpresa, daEmpresa, onDaEmpresa, tipos, modelos, fotos, cfg, hig, podeEditar, onModelo, onFotos, onSecao, onHig }: {
  /** Os modelos de relatório da empresa e o de cada tipo de OS (null = o padrão da empresa) */
  modelosEmpresa: ModeloNaLista[]; daEmpresa: Record<string, string | null>; onDaEmpresa: (tipoId: string, modeloId: string | null) => void;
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
        <Dica texto="O relatório que o cliente recebe pelo link e em PDF. O modelo define o que aparece; o formato, o título e as seções próprias do serviço. Com limite de fotos, cada equipamento leva primeiro uma de antes e uma de depois." rotulo="Relatório da atividade" lado="direita" />
      </div>
      <div className="p-4 space-y-5">
        {tipos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum tipo de OS ativo." acao={<Link href="/configuracoes/tipos-os" className="btn-secondary">Abrir Tipos de OS</Link>} />
        ) : (
          <ul className="divide-y divide-surface-border" data-modelos-tipos>
            <li className="hidden sm:grid pb-1 text-xs font-medium text-ink-muted sm:grid-cols-[minmax(0,1fr)_12rem_11rem_11rem] sm:gap-2" aria-hidden>
              <span>Tipo de OS</span><span>Modelo de relatório</span><span>Formato</span><span>Fotos</span>
            </li>
            {tipos.map((t) => (
              <li key={t.id} className="py-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_11rem_11rem] sm:items-center" data-tipo-os={t.id}>
                <span className="text-sm font-semibold sm:font-normal text-ink break-words min-w-0">{t.nome}</span>
                <NoCelular rotulo="Modelo de relatório">
                  <Select aria-label={`Modelo de relatório de ${t.nome}`} disabled={!podeEditar} data-modelo-empresa={t.id}
                    value={daEmpresa[t.id] ?? ""} onChange={(e) => onDaEmpresa(t.id, e.target.value || null)}>
                    <option value="">{PADRAO_DA_EMPRESA}</option>
                    {modelosEmpresa.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </Select>
                </NoCelular>
                <NoCelular rotulo="Formato">
                  <Select aria-label={`Formato do relatório de ${t.nome}`} disabled={!podeEditar}
                    value={modelos[t.id] && MODELOS_RELATORIO[modelos[t.id] as keyof typeof MODELOS_RELATORIO]?.implementado ? modelos[t.id]! : ""}
                    onChange={(e) => onModelo(t.id, e.target.value || null)}>
                    <option value="">Padrão</option>
                    {MODELOS_NA_TELA.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </Select>
                </NoCelular>
                {/* Revisão do relatório ao cliente: o limite de fotos de cada equipamento (padrão: todas) */}
                <NoCelular rotulo="Fotos">
                  <Select aria-label={`Fotos por equipamento de ${t.nome}`} disabled={!podeEditar} data-fotos-por-equipamento={t.id}
                    value={fotos[t.id] ? String(fotos[t.id]) : ""} onChange={(e) => onFotos(t.id, e.target.value ? Number(e.target.value) : null)}>
                    <option value="">Todas as fotos</option>
                    {OPCOES_FOTOS_POR_EQUIPAMENTO.map((n) => <option key={n} value={n}>Até {n} por equipamento</option>)}
                  </Select>
                </NoCelular>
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
                  <ToggleSwitch label={s.label} dica={s.dica} checked={mostraSecao(cfg, s.id)} disabled={!podeEditar} onChange={(v) => onSecao(s.id, v)} />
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
 * Configuração de impressão da OS: liga/desliga cada seção do relatório. Relatório único (decisão do Edione, 21/12):
 * o relatório é o mesmo para a empresa e para o cliente (tela, link, portal e PDF), então não há "quem vê": a seção
 * aparece ou não. Ligar grava as duas chaves antigas juntas (`ativo` e `cliente`; lib/relatorio-os/config).
 * Salvou: toast. Sem Configurações › gerenciar: só leitura, sem os botões.
 */
export function ImpressaoOsClient({ inicial, especialidadesInicial = true, podeEditar, tiposOs, modelosEmpresa = [], higienizacaoInicial }: {
  inicial: ConfigRelatorioOs; especialidadesInicial?: boolean; podeEditar: boolean;
  /** R4: os tipos de OS ativos com o modelo do relatório (ausente: sem o cartão do relatório da atividade) */
  tiposOs?: TipoOsModelo[];
  /** Os modelos de relatório da empresa */
  modelosEmpresa?: ModeloNaLista[];
  /** R4: o padrão da higienização da empresa */
  higienizacaoInicial?: DadosHigienizacao;
}) {
  const router = useRouter();
  const [cfg, setCfg] = useState<ConfigRelatorioOs>(inicial);
  // Leva J: as especialidades do técnico junto ao nome (OS, relatório e portal)
  const [especialidades, setEspecialidades] = useState(especialidadesInicial);
  // R4: modelo por tipo de OS e o padrão da higienização
  const [modelos, setModelos] = useState<Record<string, string | null>>(() => Object.fromEntries((tiposOs ?? []).map((t) => [t.id, t.modeloRelatorio])));
  const [fotos, setFotos] = useState<Record<string, number | null>>(() => Object.fromEntries((tiposOs ?? []).map((t) => [t.id, t.relatorioFotosPorEquipamento ?? null])));
  const [daEmpresa, setDaEmpresa] = useState<Record<string, string | null>>(() => Object.fromEntries((tiposOs ?? []).map((t) => [t.id, t.relatorioModeloId ?? null])));
  // O modelo excluído com a tela aberta deixa o tipo de OS no padrão
  const existe = new Set(modelosEmpresa.map((m) => m.id));
  const daEmpresaValidos = Object.fromEntries(Object.entries(daEmpresa).map(([t, m]) => [t, m && existe.has(m) ? m : null]));
  const [hig, setHig] = useState<DadosHigienizacao>(higienizacaoInicial ?? SEM_HIGIENIZACAO);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const mudar = (id: SecaoRelatorioId, parte: Partial<ConfigRelatorioOs[SecaoRelatorioId]>) => {
    setCfg((c) => ({ ...c, [id]: { ...c[id], ...parte } }));
    setMsg(null);
  };
  const conta = SECOES_RELATORIO.filter((s) => mostraSecao(cfg, s.id)).length;
  // A seção aparece quando as duas chaves estão ligadas; o interruptor grava as duas juntas
  const liga = (id: SecaoRelatorioId, v: boolean) => mudar(id, { ativo: v, cliente: v });

  const corpo = { ...cfg, mostrarEspecialidadesTecnico: especialidades, ...(tiposOs && { modelosPorTipo: modelos, fotosPorTipo: fotos, modelosEmpresaPorTipo: daEmpresaValidos, higienizacao: hig }) };
  const gravar = useGravarConfig("/api/configuracoes/impressao-os", corpo);

  async function salvar() {
    setSalvando(true); setMsg(null);
    try {
      const r = await gravar(corpo);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      toast("Configuração salva. Vale para os próximos relatórios.");
      router.refresh();
    } catch {
      setMsg("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 flex items-start gap-3" data-resumo-relatorio>
        <div className="p-2 rounded-lg bg-primary-50"><Eye className="w-4 h-4 text-primary-600" /></div>
        <div>
          <p className="text-sm font-semibold text-ink">Relatório da OS</p>
          <p className="text-xs text-ink-muted">O mesmo para a empresa e para o cliente: na OS, no link, no portal e no PDF · <strong data-conta-secoes>{conta}</strong> seções + cabeçalho</p>
          <p className="text-xs text-ink-muted" data-vale-nos-proximos>Vale para os próximos relatórios. O relatório já emitido não muda.</p>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-surface-border bg-surface-alt/40 flex items-center gap-2 text-sm">
          <FileText className="w-4 h-4 text-ink-muted" />
          <span className="font-semibold text-ink">Cabeçalho</span>
          <Dica texto="Empresa, número da OS, tipo, situação e datas; sai sempre. Seção desligada ou sem dados não aparece." rotulo="Cabeçalho" lado="direita" />
        </div>
        <ul className="divide-y divide-surface-border">
          {SECOES_RELATORIO.map((s) => {
            const ligada = mostraSecao(cfg, s.id);
            return (
              <li key={s.id} data-secao={s.id} className={cn("px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3", !ligada && "bg-surface-alt/40")}>
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <button
                    type="button" role="switch" aria-checked={ligada} aria-label={`Incluir ${s.label}`} disabled={!podeEditar}
                    onClick={() => liga(s.id, !ligada)}
                    className={cn("relative mt-0.5 inline-flex h-[22px] w-[40px] shrink-0 rounded-full transition-colors disabled:opacity-60", ligada ? "bg-success-500" : "bg-surface-border")}
                  >
                    <span className={cn("inline-block h-[18px] w-[18px] mt-[2px] rounded-full bg-white shadow transition-transform", ligada ? "translate-x-[20px]" : "translate-x-[2px]")} />
                  </button>
                  <div className="min-w-0">
                    <p className={cn("text-sm font-semibold flex items-center gap-1.5", ligada ? "text-ink" : "text-ink-muted")}>
                      <span className={cn(!ligada && "line-through")}>{s.label}</span> <Dica texto={s.dica} rotulo={s.label} />
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <ModelosRelatorio modelos={modelosEmpresa} podeEditar={podeEditar} />

      {tiposOs && (
        <RelatorioAtividadePorTipo
          modelosEmpresa={modelosEmpresa} daEmpresa={daEmpresaValidos} onDaEmpresa={(id, m) => { setDaEmpresa((x) => ({ ...x, [id]: m })); setMsg(null); }}
          tipos={tiposOs} modelos={modelos} fotos={fotos} cfg={cfg} hig={hig} podeEditar={podeEditar}
          onModelo={(id, m) => { setModelos((x) => ({ ...x, [id]: m })); setMsg(null); }}
          onFotos={(id, n) => { setFotos((x) => ({ ...x, [id]: n })); setMsg(null); }}
          onSecao={(id, ativo) => liga(id, ativo)}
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

      {msg && <p ref={aVista} role="alert" className="text-sm font-medium text-atrasado">{msg}</p>}
      {podeEditar ? (
        <div className="flex justify-end gap-2">
          {/* O padrão da empresa nova: "Horários e duração" ligado, todo tipo de OS no padrão com todas as fotos, sem produto nem método */}
          <VoltarAoPadrao aplicar={() => {
            setCfg({ ...CONFIG_RELATORIO_PADRAO, ...CONFIG_RELATORIO_EMPRESA_NOVA }); setEspecialidades(true);
            const vazios = Object.fromEntries((tiposOs ?? []).map((t) => [t.id, null]));
            setModelos(vazios); setFotos(vazios); setDaEmpresa(vazios); setHig(SEM_HIGIENIZACAO); setMsg(null);
          }} />
          <Button type="button" onClick={salvar} loading={salvando}>Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
  );
}
