# Equipamento: o que falta aparece no campo

**Defeito:** Cadastrar equipamento com campos vazios mostrava só a faixa "Preencha marca, modelo e tipo de equipamento.", sem marcar
campo nenhum. O cliente e o local só eram cobrados numa segunda tentativa.

**Correção:** o formulário, novo e edição, passa a usar o padrão de erro dos outros: todos os campos que faltam de uma vez, com a mensagem
embaixo e o foco no primeiro. Na edição, abre a aba do campo. A garantia que termina antes de começar aparece em Fim da garantia. A recusa
do servidor continua na faixa do topo.

Teste: `equipamento-erro-no-campo-ui`. Sem SQL.
