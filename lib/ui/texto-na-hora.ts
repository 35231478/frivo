import { startTransition, useEffect, useRef, useState } from "react";

/**
 * O que foi mandado e ainda não voltou. `ehEco(v)`: `v` é uma resposta atrasada ao que a própria pessoa digitou (não
 * mexe no campo) ou uma mudança de fora (Limpar, voltar, link, filtro lembrado), que vale no campo?
 */
export class Enviados {
  private lista: string[] = [];
  mandar(v: string) { this.lista.push(v); }
  get ultimo() { return this.lista.at(-1); }
  esquecer() { this.lista = []; }
  ehEco(v: string) {
    const i = this.lista.indexOf(v);
    if (i < 0) { this.lista = []; return false; }
    this.lista.splice(0, i + 1);
    return true;
  }
}

/**
 * Campo de pesquisa sobre uma tela grande: a letra aparece no campo na hora e a tela em volta (a lista, com dezenas de
 * linhas) acompanha com prioridade menor, sem segurar a próxima letra. Uso: `const [texto, mudar] = useTextoNaHora(valor, onChange)`.
 */
export function useTextoNaHora(valor: string, onChange: (v: string) => void): [string, (v: string) => void] {
  const [texto, setTexto] = useState(valor);
  const enviados = useRef(new Enviados()).current;
  useEffect(() => { if (!enviados.ehEco(valor)) setTexto(valor); }, [valor, enviados]);
  useEffect(() => { if (valor === texto) enviados.esquecer(); }, [valor, texto, enviados]);
  const mudar = (v: string) => { enviados.mandar(v); setTexto(v); startTransition(() => onChange(v)); };
  return [texto, mudar];
}
