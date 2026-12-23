"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { BotaoNovo } from "@/components/listagem/cabecalho-lista";

interface Opcao { id: string; nome: string }
type Modo = "CELULAR" | "PLANILHA";
interface Previa {
  produtos: number; semQuantidade: number;
  contadas: { linha: number; nome: string; quantidade?: number; unidade?: string }[];
  erros: { linha: number; nome: string; erro?: string }[];
}

const AJUDA_PLANILHA = "Baixe a planilha com os produtos deste inventário, preencha a coluna quantidade_contada e envie. As diferenças vão para a conferência: nada muda no estoque antes da aprovação.";
const SEM_QUANTIDADE = "sem quantidade (ficam como não contados)";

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
  // Frente F (item 5): inventário por planilha
  const [modo, setModo] = useState<Modo>("CELULAR");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [lendo, setLendo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  const abrir = () => {
    setLocal("ALMOXARIFADO"); setVeiculoId(""); setCategoria(""); setResponsavel(""); setObs(""); setErros({}); setErro(null);
    setModo("CELULAR"); setArquivo(null); setPrevia(null); setAberto(true);
  };

  // "Novo inventário" do Estoque chega com ?nova=1: abre a janela e tira o parâmetro da URL
  const sp = useSearchParams();
  const caminho = usePathname();
  useEffect(() => {
    if (sp.get("nova") !== "1") return;
    abrir();
    router.replace(caminho);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const escopo = (l = local, v = veiculoId, c = categoriaProdutoId) => ({ local: l, veiculoId: l === "VEICULO" ? v : "", categoriaProdutoId: c });
  const hrefPlanilha = `/api/estoque/contagens/planilha/modelo?${new URLSearchParams(escopo()).toString()}`;

  /** Envia a planilha: "previa" (o que ela traz) ou "confirmar" (cria a contagem) */
  async function enviarPlanilha(etapa: "previa" | "confirmar", f = arquivo, esc = escopo()) {
    if (!f) return null;
    const corpo = new FormData();
    corpo.set("arquivo", f); corpo.set("etapa", etapa); corpo.set("observacao", observacao);
    for (const [k, v] of Object.entries(esc)) corpo.set(k, v);
    const r = await fetch("/api/estoque/contagens/planilha", { method: "POST", body: corpo });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErros(j.campos ?? {}); setErro(j.erro ?? "Não foi possível ler a planilha. Tente de novo."); return null; }
    return j;
  }

  async function lerPrevia(f: File | null, esc = escopo()) {
    setArquivo(f); setPrevia(null); setErro(null); setErros({});
    if (!f) return;
    if (esc.local === "VEICULO" && !esc.veiculoId) { setErros({ veiculoId: "Escolha o veículo." }); return; }
    setLendo(true);
    try { setPrevia(await enviarPlanilha("previa", f, esc)); } catch { setErro("Sem conexão. Tente de novo."); } finally { setLendo(false); }
  }

  /** Mudou o local, o veículo ou a categoria com a planilha escolhida: a prévia é refeita para o novo inventário */
  const mudarEscopo = (l: typeof local, v: string, c: string) => {
    setLocal(l); setVeiculoId(v); setCategoria(c);
    if (modo === "PLANILHA" && arquivo) void lerPrevia(arquivo, escopo(l, v, c));
  };

  async function criarPelaPlanilha() {
    if (!previa?.contadas.length || previa.erros.length) return;
    setEnviando(true); setErro(null);
    try {
      const j = await enviarPlanilha("confirmar");
      if (!j) return;
      const contados = `${j.contados} ${j.contados === 1 ? "produto contado" : "produtos contados"}`;
      toast(`Inventário ${j.numero} criado com ${contados}. Confira as diferenças.`);
      setAberto(false);
      router.push(`/estoque/contagens/${j.id}`);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (modo === "PLANILHA") return void criarPelaPlanilha();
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
      if (!r.ok) { setErros(j.campos ?? {}); if (!j.campos) setErro(j.erro ?? "Não foi possível abrir a contagem. Tente de novo."); return; }
      toast(`Contagem CNT-${j.numero} aberta com ${j.itens} produtos.`);
      setAberto(false);
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <>
      <BotaoNovo rotulo="Nova contagem" onClick={abrir} dados={{ "data-nova-contagem": "" }} />
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Nova contagem" tamanho={modo === "PLANILHA" ? "md" : "sm"}>
        <form onSubmit={enviar} className="space-y-4" noValidate data-form-contagem>
          <FormField label="Como contar" name="modo">
            <div role="radiogroup" aria-label="Como contar" className="grid grid-cols-2 gap-2">
              {([["CELULAR", "Pelo celular"], ["PLANILHA", "Por planilha"]] as const).map(([m, rotulo]) => (
                <button key={m} type="button" role="radio" aria-checked={modo === m} data-modo-contagem={m}
                  onClick={() => { setModo(m); setErro(null); setErros({}); }}
                  className={cn("px-3 py-2 rounded-lg border text-sm font-semibold", modo === m ? "border-primary-600 bg-primary-50 text-primary-700" : "border-surface-border text-ink-muted hover:bg-surface-alt")}>
                  {rotulo}
                </button>
              ))}
            </div>
          </FormField>
          <div role="tablist" aria-label="Local" className="grid grid-cols-2 gap-1 p-1 bg-surface-alt rounded-lg">
            {(["ALMOXARIFADO", "VEICULO"] as const).map((l) => (
              <button key={l} type="button" role="tab" aria-selected={local === l} onClick={() => mudarEscopo(l, veiculoId, categoriaProdutoId)} data-local={l}
                className={cn("px-2 py-2 rounded-md text-sm font-semibold", local === l ? "bg-white text-primary-700 shadow-sm" : "text-ink-muted")}>
                {l === "ALMOXARIFADO" ? "Almoxarifado" : "Veículo"}
              </button>
            ))}
          </div>
          {local === "VEICULO" && (
            <FormField label="Veículo" required error={erros.veiculoId} name="veiculoId">
              <Select value={veiculoId} onChange={(e) => mudarEscopo(local, e.target.value, categoriaProdutoId)} placeholder="Escolha" error={!!erros.veiculoId} name="veiculoId">
                {veiculos.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
              </Select>
            </FormField>
          )}
          <FormField label="Categoria" hint="Vazio: todos os produtos." error={erros.categoriaProdutoId} name="categoriaProdutoId">
            <Select value={categoriaProdutoId} onChange={(e) => mudarEscopo(local, veiculoId, e.target.value)} placeholder="Todas" name="categoriaProdutoId">
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </FormField>
          {modo === "PLANILHA" ? (
            <div className="space-y-3" data-inventario-planilha>
              <p className="text-sm text-ink-muted">{AJUDA_PLANILHA}</p>
              <div className="flex flex-wrap gap-2">
                <a href={hrefPlanilha} download data-baixar-inventario
                  className={cn("btn-secondary h-9 py-0 inline-flex items-center gap-1.5", local === "VEICULO" && !veiculoId && "pointer-events-none opacity-50")}
                  aria-disabled={local === "VEICULO" && !veiculoId}>
                  <Download className="w-4 h-4" aria-hidden /> Baixar planilha
                </a>
                <Button type="button" variant="secondary" onClick={() => entrada.current?.click()} loading={lendo} data-escolher-planilha>
                  <FileUp className="w-4 h-4" aria-hidden /> {arquivo ? "Trocar planilha" : "Enviar planilha"}
                </Button>
                <input ref={entrada} type="file" accept=".xlsx,.csv" className="sr-only" data-arquivo-inventario aria-label="Planilha do inventário"
                  onChange={(e) => { void lerPrevia(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              </div>
              {arquivo && <p className="text-xs text-ink-muted truncate">{arquivo.name}</p>}
              {previa && <PreviaInventario previa={previa} />}
            </div>
          ) : (
          <FormField label="Quem vai contar" required error={erros.responsavelId} name="responsavelId"
            hint={pessoas.length ? undefined : "Ninguém tem Estoque › Contar. Ligue em Configurações › Perfis de acesso."}>
            <Select value={responsavelId} onChange={(e) => setResponsavel(e.target.value)} placeholder="Escolha" error={!!erros.responsavelId} name="responsavelId">
              {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </Select>
          </FormField>
          )}
          <FormField label="Observação" name="observacao">
            <Input value={observacao} onChange={(e) => setObs(e.target.value)} maxLength={500} placeholder="Opcional" name="observacao" />
          </FormField>
          {erro && <p role="alert" className="text-sm text-atrasado font-medium">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Cancelar</Button>
            {modo === "PLANILHA"
              ? <Button type="submit" loading={enviando} disabled={!previa?.contadas.length || previa.erros.length > 0 || lendo} data-criar-inventario>Criar inventário</Button>
              : <Button type="submit" loading={enviando}>Abrir contagem</Button>}
          </div>
        </form>
      </Modal>
    </>
  );
}

/** O que a planilha traz: contados, sem quantidade e as linhas com erro (que não entram) */
function PreviaInventario({ previa }: { previa: Previa }) {
  const n = previa.contadas.length;
  return (
    <div className="rounded-card border border-surface-border text-sm" data-previa-inventario>
      <p className="px-3 py-2 border-b border-surface-border" data-previa-resumo>
        <strong>{n}</strong> {n === 1 ? "produto com quantidade" : "produtos com quantidade"} · {previa.semQuantidade} {SEM_QUANTIDADE}
        {previa.erros.length > 0 && <> · <span className="text-atrasado font-semibold">{previa.erros.length} {previa.erros.length === 1 ? "linha com erro" : "linhas com erro"}</span></>}
      </p>
      {previa.erros.length > 0 && (
        <ul className="max-h-48 overflow-y-auto divide-y divide-surface-border" data-erros-inventario>
          {previa.erros.slice(0, 100).map((e) => (
            <li key={e.linha} className="px-3 py-1.5" data-erro-linha={e.linha}>
              <span className="text-ink-muted tabular-nums">Linha {e.linha}</span>{e.nome ? ` · ${e.nome}` : ""}: <span className="text-atrasado">{e.erro}</span>
            </li>
          ))}
        </ul>
      )}
      {previa.erros.length > 0 && <p className="px-3 py-2 text-atrasado border-t border-surface-border" role="alert" data-bloqueada>Nenhuma linha entra enquanto houver erro. Corrija a planilha e envie de novo.</p>}
      {n === 0 && previa.erros.length === 0 && <p className="px-3 py-2 text-atrasado" role="alert">Nenhuma linha com quantidade: preencha a coluna quantidade_contada.</p>}
    </div>
  );
}
