# Histórico de Versões

## [v3.0] - 2026-12-09
### Adicionado
- Substituição de todos os endpoints REST por um único endpoint GraphQL (/graphql) — exceção: comunicação REST/Webhook com o Mock de Pagamento (mantida).
- Queries, mutations e subscriptions GraphQL.
### Alterado
- Remoção da API externa de E-mail (Resend)

#### Exemplificação
<img width="1800" height="1600" alt="736185835-18e12bcb-d23e-4378-aef8-1c34bf12af3c" src="https://github.com/user-attachments/assets/2c5055d0-4d3f-4b76-aace-d74ea4a90795" />


## [v2.0] - 2026-10-23
### Adicionado
- Frontend web.
- Comunicação REST.
- Notificações em tempo real via SSE.
- Mock de Pagamento.
- API externa de E-mail para as promoções geradas (Resend)
### Alterado
- Remoção dos scripts de clientes.


Aplicação Web completa de um sistema distribuído de *e-commerce* baseado em microsserviços para gerenciamento de pedidos, estoque de produtos, pagamentos, entregas e notificações. Comunicação REST entre Frontend e API Gateway, notificações em tempo real via SSE, mensageria com RabbitMQ, integrações com APIs Externas (E-mail e Pagamento via Webhook) e uso de criptografia de Chave Assimétrica.

#### Exemplificação
<img width="726" height="601" alt="image" src="https://github.com/user-attachments/assets/031b0206-9330-4db1-b035-e0138da18efb" />

## [v1.0] - 2026-09-26

*Backend* de um sistema distribuído de *e-commerce* baseado em microsserviços para gerenciamento de pedidos, estoque de produtos, pagamentos, entregas e notificações. Sistema com arquitetura orientada a eventos (*Event-Driven Architecture*), através de um broker RabbitMQ, e uso de criptografia de Chave Assimétrica

#### Exemplificação
<img width="1134" height="626" alt="image" src="https://github.com/user-attachments/assets/bb30c5be-b24e-4a6c-b90c-4661d1008e5b" />
