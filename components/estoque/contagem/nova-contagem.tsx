"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { BotaoNovo } from "@/components/listagem/cabecalho-lista";

interface Opcao { id: string; nome: string }

/**
 * Nova contagem (quem tem Estoque › Aprovar contagem): o local (almoxarifado ou um veículo), a categoria (opcional) e
 * quem vai contar (quem tem Estoque › Contar). Os produtos ativos que controlam estoque entram na lista.
 */
export function NovaContagem({ pessoas, veiculos, categorias }: { pessoas: Opcao[]; veiculos: Opcao[]; categorias: Opcao[] }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [local, setLocal] = useState<"ALMOXARIFADO" | "VEICULO">("ALMOXARIFADO");
  const [veiculoId, setVeiculoId] = useState("");
  const [categoriaProdutoId, setCategoria] = useState("");
  const [responsavelId, setResponsavel] = useState("");
  const [observacao, setObs] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const abrir = () => { setLocal("ALMOXARIFADO"); setVeiculoId(""); setCategoria(""); setResponsavel(""); setObs(""); setErros({}); setErro(null); setAberto(true); };

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const daTela: Record<string, string> = {};
    if (local === "VEICULO" && !veiculoId) daTela.veiculoId = "Escolha o veículo.";
    if (!responsavelId) daTela.responsavelId = "Escolha quem vai contar.";
    setErros(daTela); setErro(null);
    if (Object.keys(daTela).length) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/estoque/contagens", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localTipo: local, veiculoId: local === "VEICULO" ? veiculoId : null, categoriaProdutoId: categoriaProdutoId || null, responsavelId, observacao: observacao || null }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(j.campos ?? {}); if (!j.campos) setErro(j.erro ?? "Não foi possível abrir a contagem."); return; }
      toast(`Contagem CNT-${j.numero} aberta com ${j.itens} produtos.`);
      setAberto(false);
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <>
      <BotaoNovo rotulo="Nova contagem" onClick={abrir} dados={{ "data-nova-contagem": "" }} />
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Nova contagem" tamanho="sm">
        <form onSubmit={enviar} className="space-y-4" noValidate data-form-contagem>
          <div role="tablist" aria-label="Local" className="grid grid-cols-2 gap-1 p-1 bg-surface-alt rounded-lg">
            {(["ALMOXARIFADO", "VEICULO"] as const).map((l) => (
              <button key={l} type="button" role="tab" aria-selected={local === l} onClick={() => setLocal(l)} data-local={l}
                className={cn("px-2 py-2 rounded-md text-sm font-semibold", local === l ? "bg-white text-primary-700 shadow-sm" : "text-ink-muted")}>
                {l === "ALMOXARIFADO" ? "Almoxarifado" : "Veículo"}
              </button>
            ))}
          </div>
          {local === "VEICULO" && (
            <FormField label="Veículo" required error={erros.veiculoId} name="veiculoId">
              <Select value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)} placeholder="Escolha" error={!!erros.veiculoId} name="veiculoId">
                {veiculos.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
              </Select>
            </FormField>
          )}
          <FormField label="Categoria" hint="Vazio: todos os produtos." error={erros.categoriaProdutoId} name="categoriaProdutoId">
            <Select value={categoriaProdutoId} onChange={(e) => setCategoria(e.target.value)} placeholder="Todas" name="categoriaProdutoId">
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </FormField>
          <FormField label="Quem vai contar" required error={erros.responsavelId} name="responsavelId"
            hint={pessoas.length ? undefined : "Ninguém tem Estoque › Contar. Ligue em Configurações › Perfis de acesso."}>
            <Select value={responsavelId} onChange={(e) => setResponsavel(e.target.value)} placeholder="Escolha" error={!!erros.responsavelId} name="responsavelId">
              {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </Select>
          </FormField>
          <FormField label="Observação" name="observacao">
            <Input value={observacao} onChange={(e) => setObs(e.target.value)} maxLength={500} placeholder="Opcional" name="observacao" />
          </FormField>
          {erro && <p role="alert" className="text-sm text-atrasado font-medium">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button type="submit" loading={enviando}>Abrir contagem</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
