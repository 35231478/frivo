"use client";

/**
 * O campo "Conversão de unidade de medida" da linha da compra, como no Conta Azul: "1 rolo = 15 m". Aparece quando a unidade
 * do item não é a do produto; a conversão do cadastro do produto entra sozinha, editável. Na mesma unidade com outro nome
 * ("pç" e "un"), só aparece se já houver conversão, no cadastro ou na linha.
 */
import { useEffect, useRef, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PLANILHA } from "@/lib/planilha";
import { formatarFator } from "@/lib/estoque/preco";
import { aceitaConversao, fatorDigitadoVale, noEstoque, pedeConversao } from "@/lib/compras/item-medida";
import { fatorDoCadastro, type ConversaoCompra } from "@/lib/produtos/conversao-compra";
import { lerNumeroCampo } from "@/lib/compras/pedido";
import { mesmaUnidade } from "@/lib/compras/unidade-do-item";

const DICA = "Quantas unidades do estoque vêm em cada unidade da compra. A entrada no estoque e o custo saem convertidos; a compra e o documento do fornecedor ficam como foi comprado.";
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export function ConversaoDoItem({ produtoId, unidade, unidadeProduto, fator, quantidade, fornecedorId, onFator, name, className }: {
  produtoId: string; unidade: string; unidadeProduto: unknown; fator: string; /** Na unidade da compra */ quantidade: number; fornecedorId?: string;
  onFator: (texto: string) => void; name?: string; /** O lugar na grade de quem chama: sem o campo, nada ocupa a linha */ className?: string;
}) {
  const aceita = aceitaConversao(produtoId, unidade, unidadeProduto), pede = pedeConversao(produtoId, unidade, unidadeProduto);
  // Com conversão na linha, o campo fica mesmo se a pessoa o apagar para digitar outra
  const linha = `${produtoId}|${unidade.trim()}`, preenchido = !!fator.trim() && lerNumeroCampo(fator) !== 1;
  const [comConversao, setComConversao] = useState("");
  useEffect(() => { if (preenchido) setComConversao(linha); }, [preenchido, linha]);
  const atual = useRef({ fator, onFator });
  atual.current = { fator, onFator };
  useEffect(() => {
    if (!aceita || atual.current.fator.trim()) return;
    let vivo = true;
    // Espera a unidade terminar de ser digitada
    const t = setTimeout(() => {
      fetch(`/api/compras/conversoes?produtoId=${encodeURIComponent(produtoId)}`).then((r) => (r.ok ? r.json() : [])).then((cs: ConversaoCompra[]) => {
        const f = Array.isArray(cs) ? fatorDoCadastro(cs, unidade.trim(), fornecedorId) : null;
        if (vivo && f != null && (pede || f !== 1) && !atual.current.fator.trim()) atual.current.onFator(formatarFator(f).replace(/\./g, ""));
      }).catch(() => {});
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
  }, [aceita, pede, produtoId, unidade, fornecedorId]);
  if (!aceita || !(pede || preenchido || comConversao === linha)) return null;
  const f = lerNumeroCampo(fator), vale = fatorDigitadoVale(f);
  const campo = (
    <FormField label="Conversão de unidade de medida" name={name} dica={DICA} className="mt-2">
      <CampoConversao unidade={unidade.trim()} unidadeProduto={unidadeProduto as string} fator={fator} onFator={onFator}
        entra={vale ? `Entra no estoque: ${qtd(noEstoque({ quantidade, fator: f }))} ${unidadeProduto}` : null} 
        semFator={mesmaUnidade(unidade.trim(), unidadeProduto as string) ? `Sem a conversão, entram ${qtd(quantidade)} ${unidadeProduto} no estoque.` : "Informe a conversão. Sem ela, só a NF dá entrada no estoque."} />
    </FormField>
  );
  return className ? <div className={className}>{campo}</div> : campo;
}

function CampoConversao({ unidade, unidadeProduto, fator, onFator, entra, semFator, ...campo }: {
  unidade: string; unidadeProduto: string; fator: string; onFator: (v: string) => void; entra: string | null; semFator: string; id?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink" data-conversao-item>
      <span className="whitespace-nowrap">1 {unidade} =</span>
      <Input {...campo} value={fator} onChange={(e) => onFator(e.target.value)} inputMode="decimal" className={`w-24 ${PLANILHA.numero}`} aria-label={`Quantos ${unidadeProduto} vêm em 1 ${unidade}`} data-campo="fatorConversao" />
      <span>{unidadeProduto}</span>
      {entra ? <span className="text-xs text-ink-muted tabular-nums" data-entra-estoque>{entra}</span>
        : <span className="text-xs text-atencao-texto" role="status" data-sem-conversao>{semFator}</span>}
    </div>
  );
}
(CampoConversao as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;
