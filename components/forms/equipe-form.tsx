"use client";

import { useState, useEffect, useRef } from "react";
import { reduzirImagem } from "@/lib/imagem-cliente";
import { corDado, paletaSelecao } from "@/lib/ui/tokens";
import { useRouter } from "next/navigation";
import { AvisoInativacaoStatus } from "@/components/ui/aviso-inativacao-status";
import { cn } from "@/lib/utils";
import { useModulos } from "@/components/providers/modulos-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { Modal } from "@/components/ui/modal";
import { AlertCircle, AlertTriangle, Check, Plus, Search, Trash2, Truck, Upload } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { CadastroRapidoModal, SelectCadastroRapido, usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { COLABORADOR } from "@/components/cadastro-rapido/definicoes";

interface Colab { id: string; nome: string; avatar?: string | null }
interface VeiculoOpt { id: string; placa: string; modelo: string; equipe: { id: string; nome: string } | null; inativo: boolean }

const CORES = paletaSelecao;

// Cor que um registro novo recebe (dado salvo no cadastro; o usuário troca no seletor)
const COR_PADRAO = corDado.azul;

/** A pesquisa de veículos aparece quando a lista passa disto (frota pequena não precisa) */
export const BUSCA_VEICULOS_A_PARTIR = 6;
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Filtra por placa (com ou sem hífen) ou modelo, sem diferenciar maiúsculas e acentos. */
export function filtrarVeiculos<T extends { placa: string; modelo: string }>(veiculos: T[], busca: string): T[] {
  const q = semAcento(busca.trim());
  if (!q) return veiculos;
  const qPlaca = q.replace(/[^a-z0-9]/g, "");
  return veiculos.filter((v) => semAcento(v.modelo ?? "").includes(q) || (!!qPlaca && semAcento(v.placa).replace(/[^a-z0-9]/g, "").includes(qPlaca)));
}

/** `voltarPara`: a tela de onde a pessoa veio (a página já conferiu que é um caminho deste sistema) */
export function EquipeForm({ initialData, voltarPara = "/colaboradores?equipes=1" }: { initialData?: any; voltarPara?: string }) {
  const router = useRouter();
  const isEditing = !!initialData;
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const [nome, setNome] = useState(initialData?.nome ?? "");
  const [cor, setCor] = useState(initialData?.cor ?? COR_PADRAO);
  // Foto da equipe: o endereço da que já existe, a imagem nova (data URL) ou nenhuma
  const fotoAntes: string | null = initialData?.fotoUrl ?? null;
  const [foto, setFoto] = useState<string | null>(fotoAntes);
  const [erroFoto, setErroFoto] = useState("");
  const fotoRef = useRef<HTMLInputElement>(null);
  const [liderId, setLiderId] = useState(initialData?.liderId ?? "");
  const [membroIds, setMembroIds] = useState<string[]>(initialData?.membros?.map((m: any) => m.id) ?? []);
  // Todos os veículos da equipe (antes só 1 — salvar desvinculava os demais sem avisar)
  const vinculadosAntes: string[] = initialData?.veiculos?.map((v: any) => v.id) ?? [];
  const [veiculoIds, setVeiculoIds] = useState<string[]>(vinculadosAntes);
  const [buscaVeiculo, setBuscaVeiculo] = useState("");
  const [confirmar, setConfirmar] = useState<string[] | null>(null);
  const [status, setStatus] = useState(initialData?.status ?? "ATIVA");
  // Status → Inativa (editando): mostra o impacto e pede motivo, como o botão Inativar
  const [motivoInativacao, setMotivoInativacao] = useState("");
  const inativandoPeloStatus = !!initialData?.id && status === "INATIVA" && initialData?.status !== "INATIVA";
  const [observacoes, setObservacoes] = useState(initialData?.observacoes ?? "");

  const [colaboradores, setColaboradores] = useState<Colab[]>([]);
  const [veiculos, setVeiculos] = useState<VeiculoOpt[]>([]);
  // CAMPO-PONTE (Loja de Módulos): a equipe é do núcleo, o veículo é da Frota. Com a Frota
  // desligada o campo SOME — em vez de ficar órfão, vazio, pedindo um cadastro que não existe
  // mais nesta empresa. O que já estava vinculado fica no banco e volta ao religar.
  const { tem } = useModulos();
  const temFrota = tem("veiculos");
  // Cadastrar colaborador sem sair da equipe (Equipes › gerenciar, a mesma permissão da rota)
  const podeCadastrarColaborador = usePodeCriar(COLABORADOR.permissao);
  const [novoMembro, setNovoMembro] = useState(false);
  /** Cria o colaborador e o põe na lista (o chamador decide se vira líder ou membro) */
  async function criarColaborador(v: Record<string, string>) {
    const c = await COLABORADOR.criar(v);
    setColaboradores((l) => [...l, { id: c.id, nome: c.nome }].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    toast("Colaborador cadastrado.");
    return { value: c.id, label: c.nome };
  }

  useEffect(() => {
    fetch("/api/tecnicos").then((r) => r.json()).then((d) => setColaboradores(Array.isArray(d) ? d : [])).catch(() => {});
    // Só veículos ativos; os já vinculados continuam aparecendo mesmo se tiverem sido inativados
    fetch("/api/veiculos").then((r) => r.json()).then((d) => setVeiculos(Array.isArray(d)
      ? d.filter((v: any) => v.status !== "INATIVO" || vinculadosAntes.includes(v.id))
        .map((v: any) => ({ id: v.id, placa: v.placa, modelo: v.modelo, equipe: v.equipe ? { id: v.equipe.id, nome: v.equipe.nome } : null, inativo: v.status === "INATIVO" }))
      : [])).catch(() => {});
  }, []);

  const veiculosVisiveis = filtrarVeiculos(veiculos, buscaVeiculo);

  function toggleMembro(id: string) {
    setMembroIds((p) => (p.includes(id) ? p.filter((m) => m !== id) : [...p, id]));
  }

  function toggleVeiculo(id: string) {
    setVeiculoIds((p) => (p.includes(id) ? p.filter((v) => v !== id) : [...p, id]));
  }
  const saindo = veiculos.filter((v) => vinculadosAntes.includes(v.id) && !veiculoIds.includes(v.id));
  const vindoDeOutra = veiculos.filter((v) => veiculoIds.includes(v.id) && v.equipe && v.equipe.id !== initialData?.id);

  async function escolherFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fotoRef.current) fotoRef.current.value = "";
    if (!file) return;
    setErroFoto("");
    if (!file.type.startsWith("image/")) { setErroFoto("Envie uma imagem (PNG, JPG ou WEBP)."); return; }
    // Reduzida no navegador (lado maior 512 px, JPEG), como a foto do colaborador: fica leve na lista
    try { setFoto((await reduzirImagem(file, 512, 0.85)).imagem.dataUrl); }
    catch { setErroFoto("Não foi possível abrir esta imagem."); }
  }
  /** O que vai no campo `foto`: nada se não mudou; "" para tirar; a imagem nova */
  const fotoParaEnviar = foto === fotoAntes ? {} : { foto: foto ?? "" };

  async function salvar(confirmarDesvinculo = false) {
    setErro("");
    if (!nome.trim()) { setErro("Nome da equipe é obrigatório."); return; }
    // Desvincular veículo nunca acontece sem a pessoa confirmar
    if (saindo.length && !confirmarDesvinculo) { setConfirmar(saindo.map((v) => v.placa)); return; }
    setSalvando(true);
    try {
      const url = isEditing ? `/api/equipes/${initialData.id}` : "/api/equipes";
      const res = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, cor, ...fotoParaEnviar, liderId: liderId || null, membroIds, veiculoIds, confirmarDesvinculo, status, observacoes, ...(inativandoPeloStatus && { motivoInativacao }) }),
      });
      const e = await res.json().catch(() => ({}));
      if (res.status === 409 && e.requerConfirmacao) { setConfirmar(e.desvincular ?? []); return; }
      if (!res.ok) { setErro(e.erro ?? "Não foi possível salvar a equipe."); return; }
      toast(isEditing ? "Equipe salva." : "Equipe cadastrada.");
      router.push(voltarPara);
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-5" data-form-equipe>
      {erro && (
        <div role="alert" className="flex items-center gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-equipe>
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erro}
        </div>
      )}

      <div className="bg-white rounded-card shadow-card border border-surface-border p-5 sm:p-6 lg:p-8 space-y-8">
        <FormSection title="Identificação">
          <FormGrid>
            <FormField label="Nome da equipe" required>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Equipe Norte" />
            </FormField>
            <FormField label="Status">
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="ATIVA">Ativa</option>
                <option value="INATIVA">Inativa</option>
              </Select>
            </FormField>
          </FormGrid>
          {initialData?.id && <AvisoInativacaoStatus url={`/api/equipes/${initialData.id}`} mostrar={inativandoPeloStatus} motivo={motivoInativacao} onMotivo={setMotivoInativacao} />}
          <FormField label="Foto da equipe" dica="Aparece na lista de OS no lugar da cor. Opcional.">
            <div className="flex items-center gap-4" data-foto-equipe>
              {foto
                ? <img src={foto} alt="" className="w-14 h-14 rounded-full object-cover border border-surface-border" data-foto-equipe-previa />
                : <span className="w-14 h-14 rounded-full border border-surface-border" style={{ backgroundColor: cor }} aria-hidden="true" />}
              <div className="flex flex-col items-start gap-1.5">
                <input ref={fotoRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={escolherFoto} className="hidden" data-foto-equipe-arquivo />
                <div className="flex items-center gap-2">
                  <Button type="button" variant="secondary" onClick={() => fotoRef.current?.click()} className="text-xs py-1 px-2.5 h-auto">
                    <Upload className="w-3.5 h-3.5" /> {foto ? "Trocar foto" : "Enviar foto"}
                  </Button>
                  {foto && (
                    <Button type="button" variant="ghost" onClick={() => setFoto(null)} className="text-xs text-atrasado hover:text-atrasado-texto py-1 px-2.5 h-auto" data-foto-equipe-tirar>
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </Button>
                  )}
                </div>
                <p className="text-xs text-ink-subtle">PNG, JPG ou WEBP</p>
                {erroFoto && <p className="text-xs text-atrasado" role="alert">{erroFoto}</p>}
              </div>
            </div>
          </FormField>
          <FormField label="Cor de identificação" dica="Usada para destacar a equipe no calendário.">
            <div className="flex items-center gap-2 flex-wrap">
              {CORES.map((c) => (
                <button key={c} type="button" onClick={() => setCor(c)}
                  className={cn("w-8 h-8 rounded-full border-2 transition-transform", cor === c ? "border-ink scale-110" : "border-white shadow-sm")}
                  style={{ backgroundColor: c }} aria-label={c} />
              ))}
              <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} className="w-8 h-8 rounded cursor-pointer border border-surface-border" />
            </div>
          </FormField>
        </FormSection>

        <FormSection title="Composição">
          <FormGrid>
            <FormField label="Líder da equipe">
              <div data-lider-equipe={liderId}>
                <SelectCadastroRapido
                  value={liderId} onChange={setLiderId} placeholder="Sem líder"
                  // Sem colaborador nenhum, o seletor mostra o estado vazio com "Cadastrar agora"
                  opcoes={colaboradores.length ? [{ value: "", label: "Sem líder" }, ...colaboradores.map((c) => ({ value: c.id, label: c.nome }))] : []}
                  entidade={COLABORADOR.entidade} campos={COLABORADOR.campos} campoBusca="nome"
                  permissao={COLABORADOR.permissao} linkCadastroCompleto={COLABORADOR.link} criar={criarColaborador}
                  edicao={liderId ? COLABORADOR.edicao((c) => setColaboradores((l) => l.map((x) => (x.id === c.id ? { ...x, nome: c.nome } : x)))) : undefined}
                />
              </div>
            </FormField>
          </FormGrid>

          {temFrota && (
          <FormField label="Veículos da equipe" dica="Marque todos os veículos que ficam com esta equipe.">
            {veiculos.length === 0 ? (
              <p className="text-sm text-ink-subtle">Nenhum veículo cadastrado.</p>
            ) : (
              <>
              {/* Frota grande: pesquisa por placa ou modelo (os marcados contam à parte, para não sumirem de vista) */}
              {veiculos.length > BUSCA_VEICULOS_A_PARTIR && (
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <div className="relative flex-1 min-w-[12rem]">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" aria-hidden />
                    <Input value={buscaVeiculo} onChange={(e) => setBuscaVeiculo(e.target.value)} placeholder="Pesquisar placa ou modelo" aria-label="Pesquisar veículo" className="pl-9" data-busca-veiculos-equipe />
                  </div>
                  <span className="text-xs text-ink-muted" data-veiculos-marcados>{veiculoIds.length === 1 ? "1 marcado" : `${veiculoIds.length} marcados`}</span>
                </div>
              )}
              {veiculosVisiveis.length === 0 && <p className="text-sm text-ink-subtle" data-veiculos-sem-resultado>Nenhum veículo com “{buscaVeiculo.trim()}”.</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-veiculos-equipe>
                {veiculosVisiveis.map((v) => {
                  const sel = veiculoIds.includes(v.id);
                  const outra = v.equipe && v.equipe.id !== initialData?.id ? v.equipe.nome : null;
                  return (
                    <label key={v.id} className={cn("flex items-center gap-3 px-3 py-2 rounded-lg border cursor-pointer transition-colors",
                      sel ? "border-primary-300 bg-primary-50" : "border-surface-border hover:bg-surface-alt")}>
                      <input type="checkbox" checked={sel} onChange={() => toggleVeiculo(v.id)} aria-label={`Veículo ${v.placa}`}
                        className="w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500" />
                      <Truck className="w-4 h-4 text-ink-subtle shrink-0" />
                      <span className="text-sm text-ink truncate"><span className="font-mono font-semibold">{v.placa}</span> — {v.modelo}{v.inativo ? " (inativo)" : ""}</span>
                      {outra && <span className="ml-auto text-[10px] text-ink-muted bg-surface-alt px-1.5 py-0.5 rounded shrink-0">{outra}</span>}
                    </label>
                  );
                })}
              </div>
              </>
            )}
            {(saindo.length > 0 || vindoDeOutra.length > 0) && (
              <div data-aviso-veiculos className="mt-2 text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2 space-y-0.5">
                {saindo.length > 0 && <p className="flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Ao salvar, {saindo.map((v) => v.placa).join(", ")} {saindo.length === 1 ? "será desvinculado" : "serão desvinculados"} desta equipe.</p>}
                {vindoDeOutra.length > 0 && <p className="flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {vindoDeOutra.map((v) => `${v.placa} sai da equipe ${v.equipe!.nome}`).join("; ")} e passa para esta.</p>}
              </div>
            )}
          </FormField>
          )}

          <FormField label="Membros" dica="Marque os colaboradores que compõem a equipe.">
            {podeCadastrarColaborador && (
              <div className="mb-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setNovoMembro(true)} data-novo-membro><Plus className="w-4 h-4" aria-hidden /> Novo colaborador</Button>
              </div>
            )}
            {colaboradores.length === 0 ? (
              <p className="text-sm text-ink-subtle">Nenhum colaborador cadastrado.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-membros-equipe>
                {colaboradores.map((c) => {
                  const sel = membroIds.includes(c.id);
                  return (
                    <label key={c.id} className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-lg border cursor-pointer transition-colors",
                      sel ? "border-primary-300 bg-primary-50" : "border-surface-border hover:bg-surface-alt",
                    )}>
                      <input type="checkbox" checked={sel} onChange={() => toggleMembro(c.id)} aria-label={`Membro ${c.nome}`}
                        className="w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500" />
                      <AvatarTecnico nome={c.nome} fotoUrl={c.avatar} size={28} />
                      <span className="text-sm text-ink truncate">{c.nome}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </FormField>
        </FormSection>

        <FormSection title="Observações">
          <FormField label="Observações"><Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} /></FormField>
        </FormSection>
      </div>

      <div className="flex items-center justify-end gap-3 pt-1">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
        <Button type="button" loading={salvando} onClick={() => salvar()} data-salvar-equipe><Check className="w-4 h-4" aria-hidden /> {isEditing ? "Salvar alterações" : "Cadastrar equipe"}</Button>
      </div>

      {podeCadastrarColaborador && (
        <CadastroRapidoModal
          aberto={novoMembro} onFechar={() => setNovoMembro(false)} titulo="Novo colaborador" contexto="entra como membro desta equipe"
          campos={COLABORADOR.campos} criar={criarColaborador} linkCadastroCompleto={COLABORADOR.link} rotuloSalvar="Cadastrar e marcar"
          onCriado={(o) => { setNovoMembro(false); setMembroIds((p) => (p.includes(o.value) ? p : [...p, o.value])); }}
        />
      )}

      <Modal aberto={!!confirmar} onFechar={() => setConfirmar(null)} titulo="Desvincular veículo?" tamanho="sm">
        <div className="space-y-4" data-confirmar-desvinculo>
          <p className="text-sm text-ink">
            Ao salvar, {confirmar?.length === 1 ? "o veículo" : "os veículos"} <strong>{confirmar?.join(", ")}</strong> {confirmar?.length === 1 ? "deixa" : "deixam"} de estar vinculado{confirmar && confirmar.length > 1 ? "s" : ""} a esta equipe.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setConfirmar(null)}>Voltar</Button>
            <Button type="button" loading={salvando} onClick={() => { setConfirmar(null); salvar(true); }}>Sim, desvincular e salvar</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
