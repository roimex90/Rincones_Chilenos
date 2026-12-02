from django.contrib.auth import get_user_model
from django.shortcuts import render
from rest_framework import generics
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import PerfilUsuario
from .serializers import (
    PerfilUsuarioSerializer,
    RegistroSerializer,
    TokenObtainPairSerializerPersonalizado,
)

User = get_user_model()


def pagina_login(request):
    return render(request, "usuarios/auth.html", {"modo": "login"})


def pagina_registro(request):
    return render(request, "usuarios/auth.html", {"modo": "register"})


def pagina_dashboard(request):
    return render(request, "usuarios/dashboard.html")


class RegistroView(generics.CreateAPIView):
    queryset = User.objects.all()
    permission_classes = [AllowAny]
    serializer_class = RegistroSerializer


class PerfilView(generics.RetrieveUpdateAPIView):
    serializer_class = PerfilUsuarioSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        perfil, _ = PerfilUsuario.objects.get_or_create(usuario=self.request.user)
        return perfil


class TokenObtainPairViewPersonalizado(TokenObtainPairView):
    serializer_class = TokenObtainPairSerializerPersonalizado
