from fastapi import APIRouter

from api.v1 import auth, clients, contracts, equipment, health, orders, search

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(clients.router)
api_router.include_router(equipment.router)
# Поиск регистрируем ДО orders, чтобы /orders/search не был перехвачен /orders/{order_number:int}
api_router.include_router(search.router)
api_router.include_router(contracts.router)
api_router.include_router(orders.router)
api_router.include_router(health.router)
