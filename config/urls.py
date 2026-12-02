"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.1/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import include, path
from rest_framework_simplejwt.views import TokenRefreshView
from administracion.views import pagina_admin, pagina_admin_usuarios
from lugares.views import pagina_principal
from usuarios.views import (
    TokenObtainPairViewPersonalizado,
    pagina_dashboard,
    pagina_login,
    pagina_registro,
)

urlpatterns = [
    path("", pagina_principal, name="home"),
    path("ingresar/", pagina_login, name="pagina_login"),
    path("registrarse/", pagina_registro, name="pagina_registro"),
    path("mi-cuenta/", pagina_dashboard, name="usuario_dashboard"),
    path("administracion/", pagina_admin, name="pagina_admin"),
    path("administracion/usuarios/", pagina_admin_usuarios, name="pagina_admin_usuarios"),
    path("admin/", admin.site.urls),
    path("api/auth/", include("usuarios.urls")),
    path("api/administracion/", include("administracion.urls")),
    path(
        "api/token/",
        TokenObtainPairViewPersonalizado.as_view(),
        name="token_obtain_pair_legacy",
    ),
    path(
        "api/token/refresh/",
        TokenRefreshView.as_view(),
        name="token_refresh_legacy",
    ),
    path("", include("lugares.urls")),
]