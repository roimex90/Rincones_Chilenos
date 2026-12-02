from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import PerfilView, RegistroView, TokenObtainPairViewPersonalizado

urlpatterns = [
    path("registro/", RegistroView.as_view(), name="api_registro"),
    path("token/", TokenObtainPairViewPersonalizado.as_view(), name="token_obtain_pair"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("perfil/", PerfilView.as_view(), name="api_perfil"),
]
