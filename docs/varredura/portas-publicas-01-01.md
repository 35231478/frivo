# Varredura das portas públicas (01/01/2027)

O que abre sem login: link e PDF do orçamento, relatório da OS, fatura, boleto, QR do equipamento, avaliação, convite,
portal, admissão e arquivos. Base local, dados fictícios, servidor com o pacote BO. Nada rodou contra a produção.

Cada texto do banco levou a marca da tabela e da coluna de onde saiu: da própria empresa, de outro cliente dela e de outra
empresa. Cada porta foi aberta em quatro situações (válida, vencida, cancelada e endereço trocado) e a resposta inteira,
com o PDF e os dados que a página carrega sem mostrar, foi lida atrás dessas marcas.

## Resultado

| Porta | Errado, vencido ou excluído | Dado que não devia sair | Arquivo | Repetição | Registro do aceite |
|---|---|---|---|---|---|
| Orçamento e PDF | Página certa; título **corrigido** (P1) | Rota de dados **corrigida** (P6) | Só o do próprio orçamento | **Corrigida** (P4) | Versão lida **corrigida** (P3); CPF **corrigido** (P2) |
| Fatura | Página certa; título **corrigido** (P1) | Nada | Não tem | **Corrigida** (P4) | CPF **corrigido** (P2); origem **corrigida** (P5) |
| Boleto | Já estava certo | Nada | PDF do próprio boleto | **Corrigida** (P4) | Não tem |
| Relatório da OS e da atividade | Página certa; título **corrigido** (P1) | Nada | Só as fotos da própria OS | **Corrigida** (P4) | CPF **corrigido** (P2); origem **corrigida** (P5) |
| Confirmação e avaliação | Página certa; título **corrigido** (P1) | Nada | Só as fotos da própria OS | **Corrigida** (P4) | Já estava certo |
| Obra: medição, aditivo, termo, relatório | Página certa; título **corrigido** (P1) | Nada | Só as fotos da própria obra | **Corrigida** (P4) | Já estava certo |
| Cotação e pedido de compra | Página certa; título **corrigido** (P1) | Nada | Não tem | **Corrigida** (P4) | Não tem |
| PMOC: documento e assinatura | Despublicado ou inativo não abre | Contato do responsável técnico (D3) | Só o do plano | **Corrigida** (P4) | Já estava certo |
| QR do equipamento | Etiqueta cancelada não abre | Nada além do que a empresa liberou | Não tem | Página **corrigida** (P4); chamado já tinha | Não tem |
| Convite e troca de senha | Já estava certo | Nada | Não tem | Já tinha | Não tem |
| Portal do cliente | Pede login | Nada | Só os do cliente | Já tinha | Já estava certo |
| Admissão e documento para assinar | Já estava certo | Nada | Só os da própria admissão | Já tinha | Já estava certo |
| Documentação da equipe | Já estava certo | Só o que a empresa escolheu enviar | Só os do envio | Já tinha | Não tem |

Nenhuma porta trouxe custo, margem, salário, dado de outro cliente ou de outra empresa. Foram pedidos 12.126 endereços de
arquivo: 8.084 apontavam para arquivo de outro cliente ou de outra empresa. Um abriu: a imagem do prêmio no painel de
desempenho, que é da mesma empresa e não é de cliente.
Outros 188 pararam no limite de tentativas antes da conferência, e essa parte vale pelos testes listados abaixo.

## Correções

| | O que era | Como ficou |
|---|---|---|
| P1 | O link encerrado mostrava só o aviso, e o título da aba e a prévia seguiam com dados do documento | O título diz o mesmo que a página |
| P2 | O CPF de quem aprova só tinha a quantidade de números conferida | Dígitos conferidos, como na assinatura do PMOC |
| P3 | Recusa e pedido de ajuste não travavam a versão do orçamento na gravação | Travam, como a aprovação já fazia |
| P4 | Documentos pelo link não tinham limite de tentativas | 30 links inexistentes por hora por IP, somando as portas. Link bom ou vencido não conta |
| P5 | Fatura e relatório não guardavam de onde veio a aprovação | Guardam IP e navegador. SQL: 4 colunas vazias |
| P6 | A rota de dados do orçamento levava documento e contato do cliente | Não leva. Nenhuma tela usava |

P4 também limita o PDF do boleto (30 por hora por boleto, porque cada abertura consulta o banco) e a resposta da cotação (20
por hora por link). A emissão do boleto não mudou.

## Já provado antes, não repetido

| Assunto | Teste ou documento |
|---|---|
| Página vencida ou cancelada | `seg-link-validade-pg`, `seg-link-cancelado-pg`, `links-varredura-pg` |
| Convite, senha e sessão | `links-acesso-pg`, `seg-portal-link-senha-pg`, `definir-senha` |
| Portal entre clientes e entre empresas | `portal-isolamento-total-pg`, `seg-portal-valores-pg` |
| Arquivos entre empresas | `arquivos-duas-empresas-pg` |
| Assinatura aceita só como imagem do quadro | `seg-assinatura-publica` |
| Duas aprovações ao mesmo tempo | `seg-relatorio-aprovacao-atomica-pg` |
| Chamado pelo QR | `seg-qr-limites-pg`, `seg-qr-chamado-anonimo-pg` |
| PMOC pelo link | `seg-pmoc-link-pdf-pg` |
| Boleto pelo link | `inter-link-boleto-pg` |
| Admissão | `admissao-pg` |

## Para decidir

Nada abaixo foi mudado.

| | Ponto | Recomendação |
|---|---|---|
| D1 | CPF ou CNPJ do próprio cliente e CPF de quem assinou saem no orçamento, na fatura e no relatório, e quem tem o link vê | Manter o do cliente, que identifica o documento. Mascarar o de quem assinou |
| D2 | Rascunho de orçamento, fatura, medição ou aditivo abre pelo link, com aviso | Mostrar só o aviso a quem não é da empresa |
| D3 | O documento do PMOC leva telefone e e-mail do cadastro do responsável técnico | Confirmar que é contato profissional |
| D4 | O link do PMOC vale enquanto o plano está publicado, sem os 180 dias dos outros | Manter: o plano fica exposto no local |
