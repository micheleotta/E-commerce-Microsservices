# E-commerce Microsservices

Aplicação Web completa de um sistema distribuído de *e-commerce* de padaria baseado em microsserviços para gerenciamento de pedidos, estoque de produtos, pagamentos, entregas, promoções e notificações. 

* Comunicação **GraphQL** entre Frontend e API Gateway (queries, mutations e subscriptions)
* Notificações de pedido e promoções em tempo real (GraphQL subscriptions com SSE)
* **Arquitetura orientada a eventos** com mensageria **RabbitMQ**
* Comunicação **REST** pagamento: provedor de pagamento (mock) com retorno por **Webhook**
* **Criptografia de Chave Assimétrica (RSA)**

## Arquitetura
<img width="1800" height="1600" alt="ca8fb4d2-36c4-48da-8dd6-83b2977a4de0" src="https://github.com/user-attachments/assets/18e12bcb-d23e-4378-aef8-1c34bf12af3c" />

## Dependências
* `pip install -r requirements.txt`
* Instalar o RabbitMQ
* Gerar o banco de dados em `microsservicos/estoque/bd/bakery_bd.py`

## Para rodar:
**RabbitMQ**
* (Linux) `sudo systemctl start docker`
* `docker run -it --rm --name rabbitmq -p 5672:5672 -p 15672:15672 rabbitmq:4-management`

**Frontend** -> acessar via `http://localhost:5500`
* front-end/ `python -m http.server 5500`

**Backend**
* `python microsservicos/principal/principal.py`
* `python microsservicos/estoque/estoque.py`
* `python microsservicos/pagamento/pagamento.py`
* `python microsservicos/entrega/entrega.py`
* `python microsservicos/promocoes/promocoes.py`
* `python pagamento-mock/pagamento-mock.py`

## Histórico de versões
Disponível em [`CHANGELOG.md`](E-commerce-Microsservices/CHANGELOG.md)
