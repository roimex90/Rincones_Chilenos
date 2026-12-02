from django.urls import path
from rest_framework import routers

from .views import ResenaAdminViewSet, ResumenAdminView, UsuarioAdminViewSet

router = routers.DefaultRouter()
router.register("usuarios", UsuarioAdminViewSet, "admin-usuarios")
router.register("resenas", ResenaAdminViewSet, "admin-resenas")

urlpatterns = [
    path("resumen/", ResumenAdminView.as_view(), name="admin_resumen"),
] + router.urls
