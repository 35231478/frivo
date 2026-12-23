# Passada de linguagem (10): app do colaborador, escritório no celular e glossário único

Data: 22/12/2026. Base: master. O app foi aberto no celular (390 px) com os dados de demonstração da Polar Climatização: Primeiro acesso, Meu dia, Agenda, Chat, Desempenho e Perfil. O texto de cada tela do app (`components/tecnico`, `lib/tecnico`) foi lido no código. O escritório no celular usa as mesmas telas do computador (barra de baixo Início, OS, Agenda, Clientes e Mais): o que vale para a tela vale para ele.

Critério: rótulo curto e na língua de quem está em campo, um toque por ação, o porquê na ⓘ e o mesmo termo do escritório.

## Glossário único

- `docs/glossario.md` junta o termo certo de cada coisa e os termos proibidos: nomes, ações, conceitos distintos, termos de campo do app (seção nova), termos proibidos e o que não muda. O `docs/vocabulario.md` fica com o tom, o limite de texto por tela e a grafia, e aponta para o glossário.
- `tests/unit/glossario.test.ts` lê a tabela de termos proibidos e reprova qualquer termo dela em components/, app/ e lib/. Diferente do ratchet, não guarda contagem: a conta é zero.
- O ratchet passa a ler a tabela do glossário. A contagem de termo proibido caiu de 28 para 9, e esses 9 estão em arquivos presos em PRs abertos.
- Os 9 restantes ficam numa lista de pendências do teste, com o número exato e o motivo: 5 na planilha de importação (#1418) e 4 em linhas coladas às do #1404. Limpou o arquivo, a linha sai da lista.
- Termos novos na tabela: "Frivo Técnico" (use "Frivo") e "Gravar" (use "Salvar").

## App do colaborador

| Onde | Antes | Depois |
|---|---|---|
| OS que ainda não abriu no aparelho | Esta OS ainda não está no aparelho / Abra-a uma vez com sinal (ou abra o Meu dia com internet: as OS do dia já ficam guardadas). | OS fora do aparelho / Abra uma vez com sinal. O Meu dia com sinal já guarda as OS do dia. |
| Sincronização, item não enviado | As próximas gravações desta OS esperam esta. Reaberta pelo escritório? Toque em “Sincronizar agora”. | O resto desta OS espera esta. OS reaberta pelo escritório: Sincronizar agora. |
| Checklist do veículo, corrigindo | Duas linhas no meio da tela (vale até o fim do dia…; as fotos já enviadas…) | Correção do checklist de hoje ⓘ (as duas frases foram para a ⓘ) |
| Checklist do veículo, depois do "não vou usar" | Vai usar o veículo, afinal? Faça o checklist: ele substitui o “não vou usar” de hoje. | O checklist substitui o “não vou usar” de hoje. |
| Hoje não vou usar o veículo | Sem o veículo hoje? O app libera e o gestor fica sabendo. | O app libera o dia e avisa o gestor. |
| Contar o que foi feito, campo vazio | Ouça e conte de novo pelo microfone, ou digite. | Conte pelo microfone ou digite. |
| Contar o que foi feito, botão | Confirmar e gravar (N) | Confirmar e salvar (N) |
| Leitor de etiqueta | Gravar a série no cadastro · Abrir sem gravar a série · Vincular e gravar a série no cadastro | Salvar a série no cadastro · Abrir sem salvar a série · Vincular e salvar a série no cadastro |
| Desvincular equipamento | Desvincular e apagar | Desvincular e excluir |
| Desvincular, avisos | …escolha mover ou apagar. · …escolha outro ou apague. | …escolha mover ou excluir. · …escolha outro ou exclua. |
| Material ou foto de outra pessoa | Só quem lançou ou o líder da atividade pode alterar ou tirar. · Só quem tirou a foto pode apagar. | …pode editar ou remover. · Só quem tirou a foto pode excluir. |
| Câmera, foto | Apagar foto · Foto apagada. | Excluir foto · Foto excluída. |
| Áudio da observação | Apagar áudio | Excluir áudio |
| Primeiro acesso, dados sem sinal | Sem conexão para mostrar agora. | Sem sinal: os dados não carregaram. |
| Login sem colaborador | Seu usuário não está ligado a um técnico ativo. | Seu usuário não está ligado a um colaborador ativo. |
| ⓘ do aviso acima | O app liga o login ao técnico pelo mesmo e-mail no cadastro de Colaboradores. | O app liga o login ao colaborador pelo mesmo e-mail do cadastro de Colaboradores. |
| Topo do app (leitor de tela) | Frivo Técnico, Meu dia | Frivo, Meu dia |
| Área do escritório aberta pelo app | Esta área é do painel e não fica disponível no app do técnico. | Área do escritório: não abre no app do colaborador. |
| ⓘ de OS simultâneas (Equipes › App do colaborador) | Quantas OS o técnico pode ter… O local é o endereço de atendimento da OS. | Quantas OS o colaborador pode ter… O local é o Local da OS. |

## Termos proibidos fora do app

| Onde | Antes | Depois |
|---|---|---|
| Login | Painel de gestão e app do técnico | Painel de gestão e app do colaborador |
| Login, "Manter conectado" | (no app do técnico, 30 dias) | (no app do colaborador, 30 dias) |
| Perfis padrão, Técnico | OS, equipamentos, calendário e veículos (app do técnico) | OS, equipamentos, agenda e veículos (app do colaborador) |
| Perfil de acesso sem módulo | apenas o Dashboard | apenas o Painel |
| Tipo de serviço | Recarga de Gás | Recarga de fluido refrigerante |
| Formulário modelo, corretiva | Vazamento de gás | Vazamento de fluido refrigerante |
| Produto novo, exemplo | Ex: Gás R410A | Ex.: Fluido R410A cilindro 11 kg |
| Recusa do orçamento, motivo rápido | Projeto adiado ou cancelado | Serviço adiado ou cancelado |
| Ficha da OS, vínculo | Projeto da OS | Obra da OS |
| Contagem de estoque (leitor de tela) | Procurar produto | Pesquisar produto |
| Nota de compra | Gravar obra | Salvar obra |
| Admissão, documento enviado | Apagar (nome) | Excluir (nome) |
| OS sem conclusão, financeiro | Conclua a OS para faturar. | Conclua a OS antes de faturar. |
| Verificação em duas etapas | Desativar | Desativar a verificação |

O motivo rápido de recusa e os exemplos valem para o que for escolhido daqui em diante. Nada gravado mudou.

## Lido e mantido

- **Telas do app:** Meu dia, Agenda, Chat, Desempenho, Perfil e os passos do Primeiro acesso já estão curtos e com o porquê na ⓘ.
- **Botões do app:** um verbo e a ação inteira ("Cheguei", "Concluir atividade", "Pausar atividade", "Lançar despesa").
- **Avisos que ficam visíveis:** localização (o que a empresa vê), armazenamento do navegador ("Instale o app na tela inicial…") e "Aguardando pedido do cliente" são aviso de segurança ou de bloqueio. Ficam na tela.
- **Orientação do iPhone nas notificações:** aparece uma vez e depois vai para a ⓘ, de propósito.
- **"Técnico":** fica como função da pessoa e nos avisos ao cliente ("Técnico a caminho").

## Fica para depois

- **Planilha de importação** (`lib/importacao/entidades.ts`, no #1418): "Gás refrigerante (R410A, R32, R22…)", "Gás e peças", "Gás R410A cilindro 11 kg" (duas vezes) e "Compra de gás refrigerante" passam a "Fluido refrigerante…". A frase pronta foi comentada no #1418.
- **Faixas sugeridas do checklist** (no #1404): "Gás do equipamento" passa a "Fluido refrigerante do equipamento", e o rótulo do grupo para "Fluido refrigerante". Entra depois do #1404, junto com "app do técnico" nos dois registros de erro da leitura por foto.

- **"Carga de gás refrigerante e verificação de vazamentos":** é o nome gravado do item no checklist de fábrica das empresas que já usam. Trocar exige mudar dado gravado. Está como exceção no glossário, com o motivo.
- **Botão "Pronto (N)" da câmera do app:** foi decisão de um PR anterior, que tem teste. Proposta: "Fechar (N)", porque as fotos já estão guardadas e o botão só fecha a câmera. Pede a decisão do Edione.
- **"Você" em duas ⓘ do primeiro acesso:** "São os dados do seu cadastro…" e "Você fica sabendo…". Já estão corrigidas no #1376.
