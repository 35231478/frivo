"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { BuscaSelect } from "@/components/ui/busca-select";
import { CadastroRapidoModal, usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { permissaoCriarCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { CADASTROS } from "@/lib/cadastros/registro";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { deTipo, opcoesDeCategoria, rotuloGrupo, type CategoriaPlano, type TipoCategoria } from "@/lib/financeiro/plano-categorias";

const DEF = CADASTROS["categorias-financeiras"];
type Item = ItemCadastro & CategoriaPlano;

/**
 * Seletor de categoria de uma conta (plano de categorias, PR 2): a receita só oferece categorias de receita e a
 * despesa só as de despesa, agrupadas pelo grupo ("3.01 …"), com as "A classificar" no fim (ainda valem dos dois
 * lados). Grupo nunca é escolhido. O valor que a conta já tem continua aparecendo, mesmo inativo ou do outro tipo.
 * "+ Nova categoria…" cria já do tipo da conta, no grupo escolhido.
 */
export function SeletorCategoria({ tipo, valor, onChange, itens: itensProp, vazio, placeholder, nome, id, disabled, semCriar, className, selo }: {
  tipo: TipoCategoria;
  valor: string | null | undefined;
  onChange: (valor: string) => void;
  /** Lista já carregada (ativas e inativas); sem ela, o seletor busca sozinho */
  itens?: ItemCadastro[];
  vazio?: string;
  placeholder?: string;
  nome?: string;
  id?: string;
  disabled?: boolean;
  semCriar?: boolean;
  className?: string;
  /** Algo dentro do campo (o raio da sugestão nas categorias padrão) */
  selo?: React.ReactNode;
}) {
  const proprio = useCadastro("categorias-financeiras", itensProp);
  const [extras, setExtras] = useState<Item[]>([]);
  const [modal, setModal] = useState(false);
  const [pesquisado, setPesquisado] = useState("");
  const ultimo = useRef<string | null>(null);
  const todos = useMemo(() => {
    const base = (itensProp ?? proprio.itens) as Item[];
    return [...base, ...extras.filter((e) => !base.some((b) => b.id === e.id))];
  }, [itensProp, proprio.itens, extras]);
  const carregando = !itensProp && proprio.carregando;

  const opcoes = useMemo(() => {
    if (carregando) return [];
    const ops = opcoesDeCategoria(todos, tipo, valor).map(({ item, secao }) => ({
      value: item.id, label: item.ativo === false ? `${item.nome} (inativa)` : item.nome, secao, inativo: item.ativo === false,
    }));
    if (valor && !ops.some((o) => o.value === valor)) ops.push({ value: valor, label: "(cadastro removido)", secao: "", inativo: false });
    return ops;
  }, [carregando, todos, tipo, valor]);

  const podeCriar = usePodeCriar(permissaoCriarCadastro(DEF));
  const comCriar = !semCriar && podeCriar;
  const grupos = useMemo(() => todos.filter((c) => c.grupo && c.tipo === tipo && c.ativo !== false)
    .sort((a, b) => (a.codigo ?? "").localeCompare(b.codigo ?? "", "pt-BR", { numeric: true })), [todos, tipo]);

  const criar = useCallback(async (v: Record<string, string>) => {
    const r = await fetch("/api/categorias-financeiras/plano", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: v.nome, tipo, grupo: false, grupoId: v.grupoId || null }),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.id) throw new Error(d?.erro ?? "Não foi possível criar a categoria. Tente de novo.");
    ultimo.current = d.id;
    if (itensProp) setExtras((s) => [...s, d]);
    else proprio.setItens((s) => [...s, d]);
    return { value: d.id as string, label: d.nome as string };
  }, [tipo, itensProp, proprio]);

  return (
    <div>
      <BuscaSelect
        id={id} nome={nome} className={className} disabled={disabled || carregando} selo={selo}
        value={valor ?? ""} rotulo="Categoria"
        placeholder={carregando ? "Carregando…" : vazio ?? placeholder ?? "Selecione…"}
        atributos={{ "data-seletor-cadastro": "categorias-financeiras", "data-seletor-categoria": tipo }}
        options={opcoes.map((o) => ({ value: o.value, label: o.label, inativo: o.inativo, secao: o.secao || undefined }))}
        acao={comCriar && !carregando ? { rotulo: "Nova categoria…", onClick: (texto) => { setPesquisado(texto); setModal(true); } } : undefined}
        onChange={onChange}
      />
      {!itensProp && proprio.erro && <p className="text-xs text-atrasado mt-1">{proprio.erro}</p>}
      {comCriar && (
        <CadastroRapidoModal
          aberto={modal} onFechar={() => setModal(false)} titulo={`Nova categoria ${deTipo(tipo)}`}
          valoresIniciais={pesquisado ? { nome: pesquisado } : undefined}
          campos={[
            { nome: "nome", label: "Nome", obrigatorio: true, maxLength: 120 },
            { nome: "grupoId", label: "Grupo", tipo: "select", opcoes: [{ value: "", label: "Sem grupo" }, ...grupos.map((g) => ({ value: g.id, label: rotuloGrupo(g) }))] },
          ]}
          criar={criar} linkCadastroCompleto={DEF.rota}
          onCriado={(o) => { setModal(false); onChange(o.value); }}
        />
      )}
    </div>
  );
}
