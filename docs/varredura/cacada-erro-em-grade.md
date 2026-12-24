# Caçada: erro em grade e etiquetas do filtro (43ª volta, 24/12/2026)

Dois pedidos do dono, vistos nos prints dos PRs da 34ª e da 35ª volta: o erro do Vencimento cobria o rótulo de baixo, e a
etiqueta de Etapas com prazo mostrava "Status: PENDENTE". Cada um foi procurado no sistema inteiro. Só na base de QA, com
dados fictícios.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| AG1 | A mensagem de data inválida cai em cima do campo de baixo | Editar despesa, digite 20010206 no Vencimento e clique em Salvar. O texto cobre o rótulo de baixo, em 1440 e em 390 | A mensagem ocupa o lugar dela e empurra o que vem abaixo. Vale para todo campo de data do sistema, porque é o mesmo componente |
| AG2 | A mensagem de data inválida some sozinha em 8 segundos | O mesmo caminho, e espere: o campo volta a parecer certo sem ninguém ter corrigido | Fica até a data ser corrigida |
| AG3 | A etiqueta do filtro mostra o valor do banco, de um filtro que a lista nem aplica | Abra `/ordens/etapas?status=PENDENTE`: aparece "Status: PENDENTE" e vêm etapas de todos os status | O valor que não existe na tela não vira etiqueta nem conta no botão Filtrar. O que existe aparece com o nome da tela ("Status: Atrasado") |
| AG4 | A etiqueta mostra o código interno de um cadastro inativado | Filtre Colaboradores por um cargo, guarde o link e inative o cargo. O link abre com "Cargo: cmxyjb0l8…" | "Cargo: Auxiliar técnico (inativo)". Se o cadastro não existe mais, "não encontrado" |

## Onde mais foi corrigido

- **Etiquetas:** cerca de 40 listas foram abertas com valores errados em todos os filtros. A mesma troca foi feita em OS,
  Etapas com prazo, Atividades, Atividades do dia, Solicitações, Ocorrências, Orçamentos, Leads do site, Contratos, PMOC,
  Projetos, Clientes, Colaboradores, Equipes, Equipamentos, Veículos, QR Codes, Estoque, Notas de entrada, Admissões e
  Documentação.
- **Inativo que já está no filtro:** continua na lista de opções, com "(inativo)" ao lado. Onde se escolhe alguém para um
  trabalho novo, ele segue de fora.
- **Contratos:** os links antigos com a situação Inativo e com as frequências Semanal e Quinzenal ainda filtram. Agora a
  etiqueta diz isso com palavras.
- **OS por CEP:** o texto sem nenhum número já era ignorado pela lista. Agora também não vira etiqueta.
- **QR Codes:** a situação que não existe esvaziava a lista. Agora é ignorada, como nas outras.
- **Campos lado a lado:** em Renovar contrato, Renegociar, Reembolso, Checklist diário e Histórico do cliente, a mensagem
  de um campo descia o vizinho. Agora os dois ficam na mesma linha.

## Conferido, e está certo

- A mensagem empurra a tela só depois que o botão do mouse solta, para o clique não errar o alvo. Conferido clicando na
  aba Anexo, logo abaixo do campo. O Salvar com data errada segue segurado, como na 32ª volta: nada é gravado.
- Quando o formulário também acusa o campo, aparece uma mensagem só.
- 25 telas com formulário, em 1440 e em 390, com data impossível em cada campo e Salvar vazio: nenhuma mensagem cobre
  rótulo ou campo, e nenhuma tela ficou mais larga que o aparelho.
- O que a pessoa digitou (número, descrição, cidade, CEP) continua igual na etiqueta.
- Em OS, a origem que não existe continua sem trazer nada, de propósito. A etiqueta diz "não encontrado".

## Prints

`docs/varredura/prints/cacada-erro-em-grade`: antes e depois, em 1440 e 390.
