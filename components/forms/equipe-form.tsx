"use client";

import { aVista } from "@/components/ui/a-vista";
import { fraseDoErro } from "@/lib/forms/erros";
import { ehFoto } from "@/lib/anexos-enviar";
import { useState, useEffect, useRef } from "react";
import { mensagemDaFoto, reduzirImagem } from "@/lib/imagem-cliente";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useVeiculoNasFuturas } from "@/components/veiculos/caixa-veiculo-futuras";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormSection } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { AlertCircle, AlertTriangle, Check, Search, Trash2, Truck, Upload } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

interface VeiculoOpt { id: string; placa: string; modelo: string; equipe: { id: string; nome: string } | null; inativo: boolean }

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

/**
 * Ficha da equipe (/equipes/[id]/editar). EQ-07 (decisão do Edione, 17/12): nome, cor, líder e membros são do montador
 * (gaveta Equipes de Colaboradores), e "Nova equipe" também; a ficha fica com foto, veículos e observações, e o
 * Inativar do cabeçalho. `voltarPara`: a tela de onde a pessoa veio (a página já conferiu que é um caminho deste sistema)
 */
export function EquipeForm({ initialData, voltarPara = "/equipes" }: { initialData: any; voltarPara?: string }) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const cor: string = initialData.cor;
  // Foto da equipe: o endereço da que já existe, a imagem nova (data URL) ou nenhuma
  const fotoAntes: string | null = initialData.fotoUrl ?? null;
  const [foto, setFoto] = useState<string | null>(fotoAntes);
  const [erroFoto, setErroFoto] = useState("");
  const fotoRef = useRef<HTMLInputElement>(null);
  // Todos os veículos da equipe (antes só 1 — salvar desvinculava os demais sem avisar)
  const vinculadosAntes: string[] = initialData.veiculos?.map((v: any) => v.id) ?? [];
  const [veiculoIds, setVeiculoIds] = useState<string[]>(vinculadosAntes);
  const [buscaVeiculo, setBuscaVeiculo] = useState("");
  const [confirmar, setConfirmar] = useState<string[] | null>(null);
  const [observacoes, setObservacoes] = useState(initialData.observacoes ?? "");

  const [veiculos, setVeiculos] = useState<VeiculoOpt[]>([]);
  // CAMPO-PONTE (Loja de Módulos): a equipe é do núcleo, o veículo é da Frota. Com a Frota
  // desligada o campo SOME — em vez de ficar órfão, vazio, pedindo um cadastro que não existe
  // mais nesta empresa. O que já estava vinculado fica no banco e volta ao religar.
  const { tem } = useModulos();
  const temFrota = tem("veiculos");

  useEffect(() => {
    // Só veículos ativos; os já vinculados continuam aparecendo mesmo se tiverem sido inativados
    fetch("/api/veiculos").then((r) => r.json()).then((d) => setVeiculos(Array.isArray(d)
      ? d.filter((v: any) => v.status !== "INATIVO" || vinculadosAntes.includes(v.id))
        .map((v: any) => ({ id: v.id, placa: v.placa, modelo: v.modelo, equipe: v.equipe ? { id: v.equipe.id, nome: v.equipe.nome } : null, inativo: v.status === "INATIVO" }))
      : [])).catch(() => {});
  }, []);

  const veiculosVisiveis = filtrarVeiculos(veiculos, buscaVeiculo);

  function toggleVeiculo(id: string) {
    setVeiculoIds((p) => (p.includes(id) ? p.filter((v) => v !== id) : [...p, id]));
  }
  const saindo = veiculos.filter((v) => vinculadosAntes.includes(v.id) && !veiculoIds.includes(v.id));
  // Trocou o veículo da equipe? A caixa marcada leva o novo às OS futuras não iniciadas
  const { pode } = usePermissoes();
  const trocouVeiculo = [...veiculoIds].sort().join() !== [...vinculadosAntes].sort().join();
  const futuras = useVeiculoNasFuturas(trocouVeiculo && pode("ordens", "editar") ? `/api/equipes/${initialData.id}/veiculo-futuras?veiculos=${veiculoIds.join(",")}` : null);
  const vindoDeOutra = veiculos.filter((v) => veiculoIds.includes(v.id) && v.equipe && v.equipe.id !== initialData.id);

  async function escolherFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fotoRef.current) fotoRef.current.value = "";
    if (!file) return;
    setErroFoto("");
    if (!(await ehFoto(file))) { setErroFoto("Envie uma imagem (PNG, JPG ou WEBP)."); return; }
    // Reduzida no navegador (lado maior 512 px, JPEG), como a foto do colaborador: fica leve na lista
    try { setFoto((await reduzirImagem(file, 512, 0.85)).imagem.dataUrl); }
    catch (x) { setErroFoto(mensagemDaFoto(x)); }
  }
  /** O que vai no campo `foto`: nada se não mudou; "" para tirar; a imagem nova */
  const fotoParaEnviar = foto === fotoAntes ? {} : { foto: foto ?? "" };

  async function salvar(confirmarDesvinculo = false) {
    setErro("");
    // Desvincular veículo nunca acontece sem a pessoa confirmar
    if (saindo.length && !confirmarDesvinculo) { setConfirmar(saindo.map((v) => v.placa)); return; }
    setSalvando(true);
    try {
      // Só o que é da ficha: nome, cor, líder, membros e situação não vão (o servidor mantém como estão)
      const res = await fetch(`/api/equipes/${initialData.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fotoParaEnviar, veiculoIds, confirmarDesvinculo, observacoes, ...(futuras.levar && { levarVeiculo: true }) }),
      });
      const e = await res.json().catch(() => ({}));
      if (res.status === 409 && e.requerConfirmacao) { setConfirmar(e.desvincular ?? []); return; }
      if (!res.ok) { setErro(fraseDoErro(e, "Não foi possível salvar a equipe. Tente de novo.")); return; }
      toast(`Equipe salva.${e.osVeiculo ?? ""}`);
      router.push(voltarPara);
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-5" data-form-equipe>
      {erro && (
        <div ref={aVista} role="alert" className="flex items-center gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-equipe>
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erro}
        </div>
      )}

      <div className="bg-white rounded-card shadow-card border border-surface-border p-5 sm:p-6 lg:p-8 space-y-8">
        <FormSection title="Foto">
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
        </FormSection>

        {temFrota && (
        <FormSection title="Veículos">
          <FormField label="Veículos da equipe" dica="Marque todos os veículos que ficam com esta equipe. Nas OS dela entra o primeiro em uso, pela ordem da placa.">
            {veiculos.length === 0 ? (
              <PrimeiraVez compacto frase="Nenhum veículo cadastrado." />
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
              {veiculosVisiveis.length === 0 && <SemResultado compacto busca={buscaVeiculo.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBuscaVeiculo("")} data-veiculos-sem-resultado />}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-veiculos-equipe>
                {veiculosVisiveis.map((v) => {
                  const sel = veiculoIds.includes(v.id);
                  const outra = v.equipe && v.equipe.id !== initialData.id ? v.equipe.nome : null;
                  return (
                    <label key={v.id} className={cn("flex items-center gap-3 px-3 py-2 rounded-lg border cursor-pointer transition-colors",
                      sel ? "border-primary-300 bg-primary-50" : "border-surface-border hover:bg-surface-alt")}>
                      <input type="checkbox" checked={sel} onChange={() => toggleVeiculo(v.id)} aria-label={`Veículo ${v.placa}`}
                        className="w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500" />
                      <Truck className="w-4 h-4 text-ink-subtle shrink-0" />
                      <span className="text-sm text-ink truncate" title={`${v.placa} — ${v.modelo}${v.inativo ? " (inativo)" : ""}`}><span className="font-mono font-semibold">{v.placa}</span> — {v.modelo}{v.inativo ? " (inativo)" : ""}</span>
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
            {futuras.caixa && <div className="mt-2">{futuras.caixa}</div>}
          </FormField>
        </FormSection>
        )}

        <FormSection title="Observações">
          <FormField label="Observações"><Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} /></FormField>
        </FormSection>
      </div>

      <div className="flex items-center justify-end gap-3 pt-1">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
        <Button type="button" loading={salvando} onClick={() => salvar()} data-salvar-equipe><Check className="w-4 h-4" aria-hidden /> Salvar alterações</Button>
      </div>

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
