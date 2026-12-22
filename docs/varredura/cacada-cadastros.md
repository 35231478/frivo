# Caçada de defeitos: cadastros e Configurações

Varredura no navegador em 1440 e 390 px, só em base local com dados fictícios. Prints em `prints/cacada-cadastros/` (antes = master, depois = esta branch).

## Corrigido

| # | Defeito | Como reproduzir | Correção |
|---|---|---|---|
| 1 | Pesquisa sensível a acento em clientes, equipamentos, colaboradores e veículos | Pesquisar "joao" com "João" cadastrado | `lib/busca-sem-acento.ts`, somada aos filtros das listas, ações em massa e sugestões |
| 2 | Nome repetido aceito nos cadastros do motor, só mudando maiúscula ou acento | Criar dois cargos "Auxiliar" e "AUXILIAR" | `lib/cadastros/nome-repetido.ts`, recusa com 409 no campo |
| 3 | "1.500" gravava R$ 1,50 em preço, quantidade, kit e comissão | Novo produto com valor padrão 1.500 | Leitura única `numeroDigitado` |
| 4 | "45.000" gravava 45 km no veículo e na manutenção | Novo veículo com quilometragem 45.000 | Mesma leitura, em `lib/validations.ts` |
| 5 | "0.369" lido como 369 (campos com `numeroDigitado` e planilha importada) | Importar CSV de produtos com valor 0.369 | Grupo de milhar não começa com zero |
| 6 | Cadastro sem uso não podia ser excluído | Cargo criado por engano só inativava | Excluir quando nada usa; em uso, recusa e diz onde |
| 7 | Equipe com nome repetido e placa repetida sem hífen aceitas | "ABC-1234" e depois "ABC1234" | `lib/equipes/nome-repetido.ts`, `lib/veiculos/placa-repetida.ts` |
| 8 | CPF de colaborador repetido aceito sem a máscara; a importação depois recusava os dois | "111.444.777-35" e depois "11144477735" | `grafiasDoCpf`, no criar e no editar |
| 9 | Exportação com valor gravado em vez do rótulo | Exportar veículos ou colaboradores: CARRO, ATIVO | Rótulos da tela |
| 10 | Mensagem de validação em inglês e texto sem limite | Nome com 3.000 letras | `lib/forms/zod-ptbr.ts` e teto por campo |
| 11 | Três preferências sem nenhum efeito | Preferências: RT, ART e documento obrigatórios do cliente | Saíram da tela; colunas e API continuam |

Testes: `tests/unit/cacada-cadastros-pg.test.ts` e os contratos de tela atualizados.

## Configurações: efeito conferido na tela onde valem

- QR Code: 14 das 15 opções mudam a página pública. "Próxima manutenção" é lida pela página, mas o equipamento usado não tinha visita agendada.
- App do colaborador: "Exibir dados do cliente" muda o que o app recebe. Nas outras 18 chaves ativas, a mudança chega ao app (a versão da configuração muda) e cada uma tem leitor no código, mas o efeito em campo não foi exercitado uma a uma. A chave de contatos do cliente é desligada de propósito e a tela já explica.
- Impressão da OS: 8 das 20 seções somem do relatório da OS usada (resultado, cliente e local, equipe, equipamentos, fotos, horários, assinaturas, executado por). As outras 12 têm leitor no código, mas a OS usada não tinha conteúdo nelas ou elas pertencem ao relatório da atividade: efeito não visto na tela.
- Orçamento (validade e garantias), tela inicial, portal (cor e boas-vindas), campos obrigatórios do cliente: conferidos.
- Numeração: os 11 tipos gravam e o número já usado é recusado.
- Só a gravação conferida (muda, salva, recarrega), sem ver o efeito: retornos, pendências, envio do relatório, reembolso, cobranças, faturar o mês, régua, e-mail, admissão, horário comercial, dados da empresa. O efeito depende de rotina agendada, envio externo ou prazo.
- Comissões, checklists de veículo e modelos de e-mail: criar pela tela conferido.

## Registrado, sem mudança

- O mesmo erro de "1.500" existe fora dos cadastros: materiais da OS e valor mensal do contrato (`lib/validations.ts`), `orcamento/itens-tabela`, `estoque/lancar-estoque`, `lancamento/bloco-rateio`, `renegociar-modal`, `lib/tecnico/despesas`, `admissao/nova-admissao`, `os/os-adicionais`, `lib/financeiro/extrato`, `lib/estoque/contagem-fila`.
- Duas unidades do mesmo cliente com o mesmo nome e dois equipamentos com a mesma série são aceitos.
- Cliente, equipamento, veículo e colaborador só inativam; excluir de vez é decisão de negócio (histórico de OS).
- Exclusão definitiva em lote não existe de propósito.
- Os cadastros padrão voltam quando a lista fica vazia (`garantir…Padrao`).
- Não existe cadastro de ferramentas.
- Duplicar não existe nos cadastros do motor.

## Não coberto

- Frivo IA e WhatsApp (exigem módulo ou serviço externo), convite do contador.
- Formulários, largura das telas e textos: outras sessões.
