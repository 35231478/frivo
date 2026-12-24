/** O Início de quem ainda não tem nada: o que vai aparecer ali, só do que o contato vê ("Chamados, visitas e faturas aparecem aqui.") */
export function oQueApareceNoInicio(p: { chamados: boolean; visitas: boolean; orcamentos: boolean; faturas: boolean }): string | undefined {
  const itens = [p.chamados && "chamados", p.visitas && "visitas", p.orcamentos && "orçamentos", p.faturas && "faturas"].filter((x): x is string => !!x);
  if (!itens.length) return undefined;
  const lista = itens.length === 1 ? itens[0] : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
  return `${lista[0].toUpperCase()}${lista.slice(1)} aparecem aqui.`;
}
