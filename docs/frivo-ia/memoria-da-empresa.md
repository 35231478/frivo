# Memória da empresa: o desenho

A Frivo IA aprende com a correção. Quando a pessoa muda sempre a mesma coisa no cartão, na terceira vez o cartão pergunta se deve passar a fazer assim. Só o Sim grava a regra. Nenhum modelo é treinado: são regras gravadas da empresa, que o servidor lê antes de montar o cartão.

## O que se aprende

| Regra | Vale para | Exemplo | Onde é usada |
| --- | --- | --- | --- |
| Outro nome do cliente | O nome dito | "marlene" é o Condomínio Primavera | Cartões e consultas do chat |
| Outro nome do produto | O nome dito | "tubo fino" é o Tubo de cobre 1/4 | Fechar a OS, no material, e Novo orçamento |
| Equipe | O cliente, ou todos | Santa Clara: Equipe Norte | Abrir OS |
| Vencimento | O cliente, ou todos | Santa Clara: 30 dias depois, ou todo dia 10 | Fechar a OS, no Faturar |
| Forma de pagamento | O cliente, ou todos | Santa Clara: PIX | Fechar a OS, no Faturar |

**Nunca se aprende** preço, senha, conta de recebimento ou outro dado bancário. A lista de tipos é fechada no código e no banco. Nome dito com número longo, e-mail, "senha", "conta" ou "chave pix" é descartado antes de virar correção.

## Como aprende

1. **Correção:** a pessoa confirma o cartão com um valor diferente do que veio nele. Também conta o nome que a Frivo IA não achou, ou achou em dobro, e que a pessoa resolveu em seguida.
2. **Três vezes:** a mesma pessoa, a mesma correção, seguidas. Se no meio ela deixar o valor do cartão ou escolher outro, a conta recomeça.
3. **A pergunta** aparece no cartão já confirmado, com Sim e Não. Quando as três faturas saíram no mesmo dia do mês, os botões são os dois prazos que explicam as três, e Não. Sem resposta, volta na próxima correção igual.
4. **Sim** grava a regra, com quem confirmou e quando. **Não** guarda a recusa, e a mesma pergunta não volta.

Três correções iguais em três clientes diferentes viram a pergunta para todos os clientes. Essa só aparece para quem gerencia as configurações.

O nome que a Frivo IA não achou só se liga ao cartão da mesma ação, confirmado pela mesma pessoa em até 15 minutos, e quando sobra um só cadastro possível. Se houver dúvida, nada se aprende. Preparar o cartão só lê: quem anota o nome não achado é a rota do chat, depois de responder, como já faz com o registro de uso. A anotação não vira regra sem o Sim.

O que a pessoa disse na frase não é correção: "em 3x no Pix" vale para aquele cartão.

## Quem ganha de quem

Dito na frase, depois orçamento de origem, depois regra do cliente, depois cadastro do cliente, depois regra de todos os clientes, depois o padrão da empresa. O dia de faturamento 1 é o de fábrica do cadastro e não conta como escolha.

Nome igual ao de um cadastro ganha do nome aprendido. Regra com cadastro inativo ou excluído não é usada, e a tela avisa.

## No cartão

O cartão que usou uma regra diz qual foi. O campo continua editável, e nada é gravado antes do Confirmar. A equipe aprendida que não pode atender, sem colaborador ativo ou habilitado no tipo da OS, deixa o campo em branco.

Um erro da memória nunca impede o cartão nem a gravação.

## A tela

Configurações › Memória da empresa, para quem gerencia as configurações: quando vale, o que usa, onde, quem confirmou, quando e o último uso. As ações são Editar e Excluir. Em Recusadas, Usar grava a regra sem esperar outras correções. Cada mudança fica registrada com a pessoa e a data.

## Permissão e empresa

- A regra é lida e gravada sempre na empresa da sessão.
- Ela só escolhe o que a pessoa já podia escolher: cliente fora do alcance dela continua fora, e quem não vê a cobrança não recebe a regra da cobrança.
- Responder Sim exige a permissão do cartão que a pessoa confirmou. O servidor refaz a pergunta com as correções gravadas e só aceita o valor que saiu delas.
- No app do colaborador, a Frivo IA usa o nome aprendido, mas não aprende nem pergunta.
