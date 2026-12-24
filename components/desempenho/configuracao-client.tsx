"use client";

import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Copy, ExternalLink, Loader2, Lock, Pencil, Plus, Trash2, Tv, UserPlus } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PLANILHA } from "@/lib/planilha";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import {
  AJUDA_TIPO_PERFIL, MAX_FAIXAS, NOME_PERFIL_MAX, REGRA_SUGERIDA, RETORNO_DIAS_MAX, ROTULO_METRICA, ROTULO_TIPO_PERFIL, TIPOS_PERFIL, competenciaCurta,
  regraSchema, rotuloCompetencia, type Regra, type TipoPerfil,
} from "@/lib/desempenho/regras";
import type { RegraDoMes } from "@/lib/desempenho/painel";
import type { ConfiguracaoDoDesempenho, PerfilNaConfiguracao } from "@/lib/desempenho/servidor";
import { CabecalhoDesempenho, Erro, JSON_HEADERS, type PodeDesempenho } from "./comum";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { numeroDigitado } from "@/lib/forms/erros";
import { AVISO_RETORNO_PASSADO } from "@/lib/comissoes/regras";

// CF-10: um valor só para o prazo do retorno (o mesmo das Comissões)
const HINT_PRAZO_RETORNO = "OS de um tipo de retorno no mesmo equipamento dentro deste prazo, depois de um serviço do colaborador. É o mesmo prazo das Comissões.";

type Cfg = ConfiguracaoDoDesempenho;

async function chamar(url: string, metodo: string, corpo?: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method: metodo, ...(corpo !== undefined && { headers: JSON_HEADERS, body: JSON.stringify(corpo) }) });
    if (r.ok) return null;
    const d = await r.json().catch(() => ({}));
    return (d as { erro?: string }).erro ?? "Não foi possível salvar. Tente de novo.";
  } catch { return "Sem conexão. Tente de novo."; }
}

/**
 * Configuração do Desempenho: perfis (com a regra de cada um e quem participa), ajustes gerais e o
 * link do modo TV. A regra é travada no mês: a primeira vale já; mudança depois vale no mês seguinte.
 */
const AJUDA_PERFIS = "Cada grupo do ranking tem regra própria: pesos, meta mínima, faixas e bônus. Quem não está em nenhum grupo fica fora do ranking, e a mudança na regra vale a partir do mês seguinte.";
const AJUDA_TV = "O ranking numa tela da empresa, sem login e sem valores em reais. Trocar o link desativa o anterior.";

export function ConfiguracaoDesempenho({ pode }: { pode: PodeDesempenho }) {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/desempenho/configuracao");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível carregar a configuração. Tente de novo."); return; }
      setCfg(d); setErro("");
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  return (
    <div className="space-y-4" data-configuracao-desempenho>
      <CabecalhoDesempenho ativa="configuracao" pode={pode} />
      {cfg && <Erro texto={erro} data-erro-configuracao="" />}
      {!cfg ? (erro ? <div className="bg-white border border-surface-border rounded-xl"><ErroAoCarregar oque="a configuração" motivo={erro} onTentar={() => void carregar()} data-erro-configuracao="" /></div> : <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>) : (
        <>
          <Perfis cfg={cfg} aoMudar={carregar} />
          <Ajustes cfg={cfg} aoMudar={carregar} />
          <ModoTv cfg={cfg} aoMudar={carregar} />
        </>
      )}
    </div>
  );
}

/* ───────── perfis, regras e participantes ───────── */

function Perfis({ cfg, aoMudar }: { cfg: Cfg; aoMudar: () => Promise<void> }) {
  const [editando, setEditando] = useState<PerfilNaConfiguracao | "novo" | null>(null);
  const [regraDe, setRegraDe] = useState<PerfilNaConfiguracao | null>(null);
  const [erroPerfil, setErroPerfil] = useState("");
  const fechar = () => { setEditando(null); setRegraDe(null); };
  const aposSalvar = async () => { fechar(); await aoMudar(); };

  /** Excluir o perfil: pergunta antes (a da casa) e avisa por toast; o erro fica na seção. */
  async function excluir(perfil: PerfilNaConfiguracao) {
    const ok = await confirmar({
      titulo: "Excluir grupo do ranking",
      mensagem: `O grupo ${perfil.nome} e as regras dele são excluídos. Esta ação não pode ser desfeita.`,
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    setErroPerfil("");
    const falha = await chamar(`/api/desempenho/perfis/${perfil.id}`, "DELETE");
    if (falha) { setErroPerfil(falha); return; }
    toast("Grupo do ranking excluído.");
    await aoMudar();
  }

  return (
    <section className="space-y-3" data-secao-perfis>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold text-ink flex items-center gap-1.5">Grupos do ranking e regras <Dica texto={AJUDA_PERFIS} rotulo="Grupos do ranking e regras" /></h2>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => setEditando("novo")} data-novo-perfil><Plus className="w-4 h-4" /> Novo grupo do ranking</Button>
      </div>
      <Erro texto={erroPerfil} data-erro-excluir-perfil="" />
      {cfg.perfis.length === 0 && (
        <div className="bg-white border border-surface-border rounded-xl" data-sem-perfis>
          <PrimeiraVez frase="Nenhum grupo do ranking cadastrado." acao={<AcaoVazio rotulo="Novo grupo do ranking" onClick={() => setEditando("novo")} />} />
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {cfg.perfis.map((p) => (
          <CartaoPerfil key={p.id} perfil={p} cfg={cfg} aoMudar={aoMudar} aoEditar={() => setEditando(p)} aoRegra={() => setRegraDe(p)} aoExcluir={() => void excluir(p)} />
        ))}
      </div>
      {editando && <FormularioPerfil key={editando === "novo" ? "novo" : editando.id} perfil={editando === "novo" ? null : editando} aoFechar={fechar} aoSalvar={aposSalvar} />}
      {regraDe && <FormularioRegra key={regraDe.id} perfil={regraDe} cfg={cfg} aoFechar={fechar} aoSalvar={aposSalvar} />}
    </section>
  );
}

function ResumoRegra({ regra, tipo }: { regra: RegraDoMes; tipo: TipoPerfil }) {
  const rotulos = ROTULO_METRICA[tipo];
  const linha = "flex flex-wrap gap-x-2";
  return (
    <dl className="text-sm text-ink space-y-1" data-resumo-regra>
      <div className={linha}><dt className="text-ink-muted">Pesos:</dt>
        <dd data-regra-pesos>{rotulos.prazo} {regra.pesoPrazo}% · {rotulos.relatorio} {regra.pesoRelatorio}% · {rotulos.avaliacao} {regra.pesoAvaliacao}%</dd>
      </div>
      <div className={linha}><dt className="text-ink-muted">Meta mínima:</dt><dd data-regra-meta>{regra.metaMinima}%</dd></div>
      <div className={linha}><dt className="text-ink-muted">Faixas:</dt>
        <dd data-regra-faixas>{regra.faixas.map((f) => `${f.nome} a partir de ${f.minimo}% (${formatarMoeda(f.valor)})`).join(" · ")}</dd>
      </div>
      <div className={linha}><dt className="text-ink-muted">Penalidades:</dt>
        <dd data-regra-penalidades>{regra.penalidadeRetorno} pontos por retorno · {regra.penalidadeReclamacao} por reclamação</dd>
      </div>
      <div className={linha}><dt className="text-ink-muted">Relatório completo:</dt>
        <dd>{regra.exigirFotoAntesDepois ? "checklist do app e foto antes e depois" : "checklist do app"}</dd>
      </div>
    </dl>
  );
}

function CartaoPerfil({ perfil, cfg, aoMudar, aoEditar, aoRegra, aoExcluir }: {
  perfil: PerfilNaConfiguracao; cfg: Cfg; aoMudar: () => Promise<void>; aoEditar: () => void; aoRegra: () => void; aoExcluir: () => void;
}) {
  const [novo, setNovo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  /** Faz a mudança e avisa por toast; o erro fica no cartão do perfil. */
  const fazer = async (url: string, metodo: string, corpo?: unknown, aviso?: string) => {
    setOcupado(true); setErro("");
    const falha = await chamar(url, metodo, corpo);
    if (falha) setErro(falha);
    else { setNovo(""); if (aviso) toast(aviso); await aoMudar(); }
    setOcupado(false);
  };
  const botaoIcone = "p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt";

  return (
    <article className="bg-white border border-surface-border rounded-xl overflow-hidden flex flex-col" data-perfil={perfil.nome} data-perfil-tipo={perfil.tipo}>
      <div className="px-4 py-3 border-b border-surface-border flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-ink break-words">{perfil.nome}</h3>
          <p className="text-xs text-ink-muted">{ROTULO_TIPO_PERFIL[perfil.tipo]} · {AJUDA_TIPO_PERFIL[perfil.tipo]}</p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button type="button" className={botaoIcone} title="Editar grupo do ranking" aria-label={`Editar grupo ${perfil.nome}`} onClick={aoEditar} data-editar-perfil><Pencil className="w-4 h-4" /></button>
          <button type="button" className={cn(botaoIcone, "hover:text-atrasado hover:bg-atrasado-claro")} title="Excluir grupo do ranking" aria-label={`Excluir grupo ${perfil.nome}`} onClick={aoExcluir} data-excluir-perfil>
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="px-4 py-3 border-b border-surface-border space-y-2" data-regra-do-perfil>
        {perfil.vigente ? (
          <>
            <p className="text-xs font-medium text-ink-muted flex items-center gap-1.5" data-regra-vigente={perfil.vigente.vigenteDesde}>
              <Lock className="w-3.5 h-3.5" aria-hidden /> Regra em vigor desde {competenciaCurta(perfil.vigente.vigenteDesde)} (travada neste mês)
            </p>
            <ResumoRegra regra={perfil.vigente} tipo={perfil.tipo} />
          </>
        ) : <p className="text-sm text-atencao-texto" data-perfil-sem-regra>Sem regra: ninguém é medido por este grupo ainda.</p>}
        {perfil.agendada && (
          <div className="rounded-lg border border-atencao/30 bg-atencao-claro/50 px-3 py-2 space-y-1" data-regra-agendada={perfil.agendada.vigenteDesde}>
            <p className="text-xs font-medium text-atencao-texto flex items-center gap-1.5"><CalendarClock className="w-3.5 h-3.5" aria-hidden /> Mudança que vale a partir de {competenciaCurta(perfil.agendada.vigenteDesde)}</p>
            <ResumoRegra regra={perfil.agendada} tipo={perfil.tipo} />
            <button type="button" className="text-xs font-medium text-ink underline disabled:opacity-50" disabled={ocupado} data-descartar-agendada
              onClick={async () => {
                const ok = await confirmar({ titulo: "Descartar a mudança", mensagem: `A regra agendada do grupo ${perfil.nome} é descartada e a regra em vigor continua valendo.`, confirmarTexto: "Descartar", perigo: true });
                if (ok) await fazer(`/api/desempenho/perfis/${perfil.id}/regra`, "DELETE", undefined, "Mudança agendada descartada.");
              }}>Descartar esta mudança</button>
          </div>
        )}
        <Button type="button" size="sm" variant={perfil.vigente ? "secondary" : "primary"} onClick={aoRegra} data-definir-regra>{perfil.vigente ? "Editar regra" : "Definir regra"}</Button>
      </div>

      <div className="px-4 py-3 space-y-2 flex-1" data-participantes>
        <p className="text-xs font-medium text-ink-muted">Colaboradores ({perfil.participantes.length})</p>
        {perfil.participantes.length === 0 && <p className="text-sm text-ink-muted" data-sem-participantes>Ninguém neste grupo.</p>}
        <ul className="space-y-1">
          {perfil.participantes.map((x) => (
            <li key={x.tecnicoId} className="flex items-center gap-2" data-participante={x.nome}>
              <span className="flex-1 min-w-0 text-sm text-ink truncate">{x.nome}</span>
              <Select aria-label={`Grupo do ranking de ${x.nome}`} value={perfil.id} disabled={ocupado} className="w-40 text-xs py-1.5" data-mudar-perfil
                onChange={(e) => fazer("/api/desempenho/participantes", "POST", { tecnicoId: x.tecnicoId, perfilId: e.target.value }, `${x.nome} mudou de grupo.`)}>
                {cfg.perfis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </Select>
              <button type="button" className={cn(botaoIcone, "hover:text-atrasado hover:bg-atrasado-claro")} disabled={ocupado} title="Excluir do ranking" aria-label={`Excluir ${x.nome} do Desempenho`}
                onClick={async () => {
                  const ok = await confirmar({ titulo: "Excluir do ranking", mensagem: `${x.nome} sai do ranking e deixa de ser medido. O histórico dos meses já fechados continua como está.`, confirmarTexto: "Excluir do ranking", perigo: true });
                  if (ok) await fazer(`/api/desempenho/participantes/${x.tecnicoId}`, "DELETE", undefined, `${x.nome} saiu do ranking.`);
                }} data-tirar-participante><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 pt-1">
          <Select aria-label={`Adicionar colaborador ao grupo ${perfil.nome}`} value={novo} onChange={(e) => setNovo(e.target.value)} className="flex-1 text-sm" disabled={ocupado} data-novo-participante>
            <option value="">{cfg.disponiveis.length ? "Adicionar colaborador…" : "Todos os colaboradores ativos já têm grupo"}</option>
            {cfg.disponiveis.map((t) => <option key={t.id} value={t.id}>{t.cargo ? `${t.nome} (${t.cargo})` : t.nome}</option>)}
          </Select>
          <Button type="button" size="sm" variant="outline" disabled={!novo} loading={ocupado && !!novo} data-adicionar-participante
            onClick={() => fazer("/api/desempenho/participantes", "POST", { tecnicoId: novo, perfilId: perfil.id }, "Colaborador adicionado ao grupo.")}><UserPlus className="w-3.5 h-3.5" /> Adicionar</Button>
        </div>
        <Erro texto={erro} data-erro-perfil="" />
      </div>
    </article>
  );
}

interface PropsDialogo { aoFechar: () => void; aoSalvar: () => Promise<void> }

function FormularioPerfil({ perfil, aoFechar, aoSalvar }: PropsDialogo & { perfil: PerfilNaConfiguracao | null }) {
  const [nome, setNome] = useState(perfil?.nome ?? "");
  const [tipo, setTipo] = useState<TipoPerfil>(perfil?.tipo ?? "TECNICO");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const tipoTravado = !!perfil && (!!perfil.vigente || !!perfil.agendada);

  async function salvar() {
    if (nome.trim().length < 2) { setErro("Dê um nome ao grupo (mínimo 2 caracteres)."); return; }
    setSalvando(true);
    const falha = await chamar(perfil ? `/api/desempenho/perfis/${perfil.id}` : "/api/desempenho/perfis", perfil ? "PUT" : "POST", { nome, tipo });
    setSalvando(false);
    if (falha) { setErro(falha); return; }
    toast(perfil ? "Grupo do ranking salvo." : "Grupo do ranking criado.");
    await aoSalvar();
  }

  return (
    <Modal aberto onFechar={aoFechar} titulo={perfil ? "Editar grupo do ranking" : "Novo grupo do ranking"}>
      <div className="space-y-4" data-modal-perfil>
        <FormField label="Nome" required>
          <Input aria-label="Nome do grupo" value={nome} maxLength={NOME_PERFIL_MAX} onChange={(e) => { setNome(e.target.value); setErro(""); }} placeholder="Ex: Preventiva" data-campo-nome />
        </FormField>
        <FormField label="O que o grupo mede" hint={tipoTravado ? "O tipo não muda depois que o grupo tem regra." : undefined}>
          <div className="grid gap-2" role="radiogroup" aria-label="O que o grupo mede">
            {TIPOS_PERFIL.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tipo === t} disabled={tipoTravado} onClick={() => setTipo(t)} data-tipo-opcao={t}
                className={cn("rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-60",
                  tipo === t ? "border-acento bg-acento-claro" : "border-surface-border bg-white hover:bg-surface-alt")}>
                <span className={cn("block text-sm font-medium", tipo === t ? "text-acento" : "text-ink")}>{ROTULO_TIPO_PERFIL[t]}</span>
                <span className="block text-xs text-ink-muted">{AJUDA_TIPO_PERFIL[t]}</span>
              </button>
            ))}
          </div>
        </FormField>
        <Erro texto={erro} data-erro-modal-perfil="" />
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-salvar-perfil>{perfil ? "Salvar" : "Criar grupo"}</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ───────── a regra do perfil ───────── */

const numeroDe = (texto: string) => numeroDigitado(texto) ?? NaN;
const textoDe = (n: number) => String(n).replace(".", ",");

function FormularioRegra({ perfil, cfg, aoFechar, aoSalvar }: PropsDialogo & { perfil: PerfilNaConfiguracao; cfg: Cfg }) {
  // Parte da mudança já agendada, se houver; senão da regra em vigor; senão da sugestão (valores em branco)
  const base: Regra = perfil.agendada ?? perfil.vigente ?? REGRA_SUGERIDA;
  const [f, setF] = useState({
    pesoPrazo: String(base.pesoPrazo), pesoRelatorio: String(base.pesoRelatorio), pesoAvaliacao: String(base.pesoAvaliacao),
    penalidadeRetorno: String(base.penalidadeRetorno), penalidadeReclamacao: String(base.penalidadeReclamacao), metaMinima: String(base.metaMinima),
  });
  const [exigirFoto, setExigirFoto] = useState(base.exigirFotoAntesDepois);
  const [faixas, setFaixas] = useState(base.faixas.map((x) => ({ nome: x.nome, minimo: String(x.minimo), valor: textoDe(x.valor) })));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const set = (campo: keyof typeof f, valor: string) => { setF((x) => ({ ...x, [campo]: valor.replace(/\D/g, "").slice(0, 3) })); setErro(""); };
  const setFaixa = (i: number, campo: "nome" | "minimo" | "valor", valor: string) => { setFaixas((l) => l.map((x, j) => (j === i ? { ...x, [campo]: valor } : x))); setErro(""); };

  const soma = Number(f.pesoPrazo || 0) + Number(f.pesoRelatorio || 0) + Number(f.pesoAvaliacao || 0);
  const primeira = !perfil.vigente;
  const vale = primeira ? cfg.competencia : cfg.competenciaSeguinte;
  const rotulos = ROTULO_METRICA[perfil.tipo];

  async function salvar() {
    const parsed = regraSchema.safeParse({
      pesoPrazo: Number(f.pesoPrazo), pesoRelatorio: Number(f.pesoRelatorio), pesoAvaliacao: Number(f.pesoAvaliacao), exigirFotoAntesDepois: exigirFoto,
      penalidadeRetorno: Number(f.penalidadeRetorno), penalidadeReclamacao: Number(f.penalidadeReclamacao), metaMinima: Number(f.metaMinima),
      faixas: faixas.map((x) => ({ nome: x.nome, minimo: Number(x.minimo === "" ? NaN : x.minimo), valor: numeroDe(x.valor) })),
    });
    if (!parsed.success) { setErro(parsed.error.issues[0]?.message ?? "Confira os campos."); return; }
    setSalvando(true);
    const falha = await chamar(`/api/desempenho/perfis/${perfil.id}/regra`, "PUT", parsed.data);
    setSalvando(false);
    if (falha) { setErro(falha); return; }
    toast(primeira ? "Regra salva: vale a partir deste mês." : "Mudança agendada: vale no mês que vem.");
    await aoSalvar();
  }

  const campoNumero = (campo: keyof typeof f, rotulo: string, sufixo: string) => (
    <FormField label={rotulo}>
      <div className="relative">
        <Input aria-label={rotulo} inputMode="numeric" value={f[campo]} onChange={(e) => set(campo, e.target.value)} className="pr-14 tabular-nums" data-campo={campo} />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted pointer-events-none">{sufixo}</span>
      </div>
    </FormField>
  );

  return (
    <Modal aberto onFechar={aoFechar} titulo={`Regra do grupo ${perfil.nome}`} tamanho="lg">
      <div className="space-y-5" data-modal-regra>
        <p className={cn("text-sm rounded-lg border px-3 py-2", primeira ? "border-surface-border bg-surface-alt text-ink" : "border-atencao/30 bg-atencao-claro text-atencao-texto")} data-vigencia-da-regra={vale}>
          {primeira
            ? <>Vale já em <strong>{rotuloCompetencia(vale)}</strong> e fica travada até o fim do mês. Mudança depois só vale no mês seguinte.</>
            : <>A regra em vigor não muda. Esta mudança vale a partir de <strong>{rotuloCompetencia(vale)}</strong>.</>}
        </p>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink">Pesos das métricas</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {campoNumero("pesoPrazo", rotulos.prazo, "%")}
            {campoNumero("pesoRelatorio", rotulos.relatorio, "%")}
            {campoNumero("pesoAvaliacao", rotulos.avaliacao, "%")}
          </div>
          <p className={cn("text-xs", soma === 100 ? "text-ink-muted" : "text-atrasado-texto")} data-soma-pesos={soma}>Soma dos pesos: {soma} de 100. Peso zero tira a métrica da conta.</p>
          <ToggleSwitch checked={exigirFoto} onChange={setExigirFoto} label="Relatório completo exige foto antes e depois"
            description="Além do checklist, das medições e das fotos que o app já pede em cada equipamento atendido." />
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink flex items-center gap-1.5">Meta mínima e penalidades
            <Dica rotulo="Meta mínima e penalidades" texto="Abaixo da meta mínima não há faixa nem bônus. O desconto só vale para o que a revisão marcou “Conta”." /></legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {campoNumero("metaMinima", "Meta mínima", "%")}
            {campoNumero("penalidadeRetorno", "Desconto por retorno", "pontos")}
            {campoNumero("penalidadeReclamacao", "Desconto por reclamação", "pontos")}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink flex items-center gap-1.5">Faixas e valor do bônus
            <Dica rotulo="Faixas e valor do bônus" texto="O valor é o bônus de quem fecha o mês na faixa. Só a gestão vê os valores." /></legend>
          <ul className="space-y-2" data-faixas>
            {faixas.map((x, i) => (
              <li key={i} className="grid grid-cols-[1fr_6rem_8rem_auto] gap-2 items-end" data-faixa-linha={i}>
                <FormField label={i === 0 ? "Faixa" : ""}><Input aria-label={`Nome da faixa ${i + 1}`} value={x.nome} maxLength={30} onChange={(e) => setFaixa(i, "nome", e.target.value)} data-faixa-nome /></FormField>
                <FormField label={i === 0 ? "A partir de" : ""}>
                  <Input aria-label={`Escore mínimo da faixa ${i + 1}`} inputMode="numeric" value={x.minimo} className={PLANILHA.numero} data-faixa-minimo
                    onChange={(e) => setFaixa(i, "minimo", e.target.value.replace(/\D/g, "").slice(0, 3))} />
                </FormField>
                <FormField label={i === 0 ? "Bônus (R$)" : ""}>
                  <Input aria-label={`Valor do bônus da faixa ${i + 1}`} inputMode="decimal" value={x.valor} className={PLANILHA.numero} data-faixa-valor
                    onChange={(e) => setFaixa(i, "valor", e.target.value.replace(/[^\d.,]/g, "").slice(0, 12))} />
                </FormField>
                <button type="button" title="Excluir faixa" aria-label={`Excluir faixa ${i + 1}`} disabled={faixas.length <= 1} data-excluir-faixa
                  onClick={() => setFaixas((l) => l.filter((_, j) => j !== i))} className="p-2 mb-0.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-atrasado-claro disabled:opacity-40">
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
          {faixas.length < MAX_FAIXAS && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setFaixas((l) => [...l, { nome: "", minimo: "", valor: "0" }])} data-nova-faixa><Plus className="w-3.5 h-3.5" /> Nova faixa</Button>
          )}
        </fieldset>

        <Erro texto={erro} data-erro-regra="" />
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} data-salvar-regra>{primeira ? "Salvar regra" : "Agendar mudança"}</Button>
        </div>
      </div>
    </Modal>
  );
}

/* ───────── ajustes gerais ───────── */

function Ajustes({ cfg, aoMudar }: { cfg: Cfg; aoMudar: () => Promise<void> }) {
  const [dias, setDias] = useState(String(cfg.ajustes.retornoDias));
  const [tipos, setTipos] = useState<string[]>(cfg.ajustes.tiposRetorno);
  const [erro, setErro] = useState("");

  const [salvando, setSalvando] = useState(false);
  const mexeu = () => setErro("");
  const mudou = dias !== String(cfg.ajustes.retornoDias) || [...tipos].sort().join() !== [...cfg.ajustes.tiposRetorno].sort().join();

  async function salvar() {
    const retornoDias = Number(dias);
    if (!Number.isInteger(retornoDias) || retornoDias < 1 || retornoDias > RETORNO_DIAS_MAX) { setErro(`Prazo do retorno: de 1 a ${RETORNO_DIAS_MAX} dias.`); return; }
    setSalvando(true);
    // O prazo é o mesmo das Comissões: outra pessoa pode ter mudado lá enquanto esta tela estava aberta
    const r = await gravarConferindoMudanca("/api/desempenho/configuracao", {
      retornoDias, tiposRetorno: [...tipos].sort(), antes: { retornoDias: cfg.ajustes.retornoDias, tiposRetorno: [...cfg.ajustes.tiposRetorno].sort() },
    }).catch(() => null);
    const falha = r?.ok ? null : r ? ((await r.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo.") : "Sem conexão. Tente de novo.";
    setSalvando(false);
    if (falha) { setErro(falha); return; }
    toast("Ajustes salvos.");
    await aoMudar();
  }

  return (
    <section className="bg-white border border-surface-border rounded-xl overflow-hidden" data-secao-ajustes>
      <div className="px-4 py-3 border-b border-surface-border">
        <h2 className="font-semibold text-ink flex items-center gap-1.5">O que entra na lista “A revisar”
          <Dica rotulo="O que entra na lista A revisar" texto="Estes ajustes só dizem o que vai para a revisão. Nada pesa no escore sem alguém marcar “Conta”." /></h2>
      </div>
      <div className="px-4 py-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Prazo do retorno (dias)" hint={HINT_PRAZO_RETORNO}>
            <Input aria-label="Prazo do retorno em dias" inputMode="numeric" value={dias} className="tabular-nums" data-campo-retorno-dias
              onChange={(e) => { setDias(e.target.value.replace(/\D/g, "").slice(0, 3)); mexeu(); }} />
          </FormField>
          <p className="text-sm text-ink-muted self-center" data-aviso-nota-baixa>
            Nota baixa do cliente não entra aqui: ela já pesa na média da avaliação.
          </p>
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-ink flex items-center gap-1.5 mb-2">Tipos de OS que contam como retorno
            <Dica rotulo="Tipos de OS que contam como retorno" texto="Sem nenhum tipo marcado, nenhum retorno é detectado. É a mesma lista das Comissões." /></legend>
          {cfg.tiposOs.length === 0 ? <PrimeiraVez compacto frase="Nenhum tipo de OS cadastrado." texto="O cadastro fica em Configurações › Tipos de OS." /> : (
            <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3" data-tipos-corretiva>
              {cfg.tiposOs.map((t) => (
                <li key={t.id}>
                  <label className="flex items-center gap-2 text-sm text-ink py-1 cursor-pointer">
                    <input type="checkbox" className="rounded border-surface-border" checked={tipos.includes(t.id)} data-tipo-corretiva={t.nome}
                      onChange={(e) => { setTipos((l) => (e.target.checked ? [...l, t.id] : l.filter((x) => x !== t.id))); mexeu(); }} />
                    {t.nome}{!t.ativo && <span className="text-xs text-ink-muted">(inativo)</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        {mudou && <p className="text-xs text-atencao-texto" data-retorno-passado>{AVISO_RETORNO_PASSADO}</p>}
        <Erro texto={erro} data-erro-ajustes="" />
        <div className="flex items-center justify-end gap-3">
          <Button type="button" loading={salvando} onClick={salvar} data-salvar-ajustes>Salvar ajustes</Button>
        </div>
      </div>
    </section>
  );
}

/* ───────── modo TV ───────── */

function ModoTv({ cfg, aoMudar }: { cfg: Cfg; aoMudar: () => Promise<void> }) {
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [origem, setOrigem] = useState("");
  useEffect(() => { setOrigem(window.location.origin); }, []);
  const link = cfg.tvToken ? `${origem}/relatorio/desempenho/${cfg.tvToken}` : "";

  const fazer = async (metodo: "POST" | "DELETE", aviso: string) => {
    setOcupado(true); setErro(""); setCopiado(false);
    const falha = await chamar("/api/desempenho/tv", metodo);
    if (falha) setErro(falha); else { toast(aviso); await aoMudar(); }
    setOcupado(false);
  };
  const desligar = async () => {
    const ok = await confirmar({ titulo: "Desligar o modo TV", mensagem: "O link para de funcionar e a tela da empresa deixa de mostrar o ranking.", confirmarTexto: "Desligar", perigo: true });
    if (ok) await fazer("DELETE", "Modo TV desligado.");
  };
  // QA-10: o link antigo para na hora e não tem desfazer (a TV que usa ele sai do ar): pergunta antes
  const trocar = async () => {
    const ok = await confirmar({ titulo: "Trocar o link da TV", mensagem: "A TV que usa o link atual vai parar de mostrar o ranking até receber o link novo.", confirmarTexto: "Trocar link", perigo: true });
    if (ok) await fazer("POST", "Link novo gerado: o anterior foi desativado.");
  };
  const copiar = async () => { try { await navigator.clipboard.writeText(link); setCopiado(true); } catch { setErro("Não foi possível copiar. Selecione o link e copie."); } };

  return (
    <section className="bg-white border border-surface-border rounded-xl overflow-hidden" data-secao-tv data-tv={cfg.tvToken ? "ligado" : "desligado"}>
      <div className="px-4 py-3 border-b border-surface-border">
        <h2 className="font-semibold text-ink flex items-center gap-2">
          <Tv className="w-4 h-4" aria-hidden /> Modo TV <Dica texto={AJUDA_TV} rotulo="Modo TV" />
        </h2>
      </div>
      <div className="px-4 py-4 space-y-3">
        {cfg.tvToken ? (
          <>
            <FormField label="Link da TV" hint="Quem tem este link vê o ranking. Trocar o link desativa o anterior.">
              <Input aria-label="Link da TV" readOnly value={link} onFocus={(e) => e.currentTarget.select()} data-link-tv />
            </FormField>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={copiar} data-copiar-link><Copy className="w-3.5 h-3.5" /> {copiado ? "Link copiado" : "Copiar link"}</Button>
              <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-acento px-3 py-1.5 rounded-lg border border-surface-border hover:bg-acento-claro" data-abrir-tv>
                <ExternalLink className="w-3.5 h-3.5" /> Abrir a tela
              </a>
              <Button type="button" size="sm" variant="secondary" loading={ocupado} onClick={() => void trocar()} data-trocar-link>Trocar link</Button>
              <Button type="button" size="sm" variant="ghost" disabled={ocupado} onClick={() => void desligar()} data-desligar-tv>Desligar</Button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted" data-tv-desligado>O modo TV está desligado.</p>
            <Button type="button" size="sm" loading={ocupado} onClick={() => fazer("POST", "Modo TV ligado: o link está pronto para copiar.")} data-gerar-link>Gerar link da TV</Button>
          </div>
        )}
        <Erro texto={erro} data-erro-tv="" />
      </div>
    </section>
  );
}
