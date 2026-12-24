# Editores dos cadastros: o que falta aparece no campo

**Defeito:** sete editores próprios (Tabelas de preço, Tipos de equipamento, Etapas com prazo, Modelos de encargos, Perfis de acesso,
Modelos de documento e Kits de produtos) mostravam o que falta só numa faixa no topo, um problema por vez, sem marcar o campo. No
celular, a pessoa corrigia sem ver onde.

**Correção:** o mesmo padrão dos outros formulários. Os campos que faltam aparecem de uma vez, com a mensagem embaixo e o foco no
primeiro. Em Etapas com prazo e Encargos, cada linha acusa a própria falta. O nome recusado pelo servidor também aparece no campo. Em
Etapas com prazo e Perfis, o botão de criar passa a dizer Salvar, como nos outros. No item do kit, os campos ficam alinhados pelo topo.

**Kit na empresa nova:** sem produto cadastrado, o seletor do kit dizia só "Nenhum resultado." e não havia como seguir. Agora oferece
"Novo produto…", como o do orçamento, e o produto criado já fica escolhido.

Teste: `editores-erro-no-campo-ui`. Sem SQL.
