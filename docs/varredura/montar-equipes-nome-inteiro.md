# Montar equipes: o nome inteiro no celular

**Defeito:** em 390, o nome da equipe dividia a linha com a contagem e três botões, num campo de uma linha só. "Equipe Ciclo 390" aparecia
como "Equipe Ciclo".

**Correção:** no celular, o nome ocupa a primeira linha; a contagem e os botões ficam na segunda. Nome comprido quebra a linha em qualquer
largura e o campo cresce com o texto. Enter confirma o nome, sem criar linha.

Teste: `montar-equipes-nome-ui`. Sem SQL.
