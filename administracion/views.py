from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Q, Value
from django.db.models.functions import Concat
from django.shortcuts import render
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from lugares.models import LugarComida, Resena
from usuarios.models import PerfilUsuario

from .serializers import UsuarioAdminSerializer

User = get_user_model()


def pagina_admin(request):
    return render(request, "administracion/index_admin.html")


def pagina_admin_usuarios(request):
    return render(request, "administracion/usuarios_admin.html")


class ResumenAdminView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        usuarios = User.objects.order_by("-date_joined")[:10]
        lugares = LugarComida.objects.select_related("creado_por").order_by("-creado_en")[:10]
        data = {
            "totales": {
                "usuarios": User.objects.count(),
                "lugares": LugarComida.objects.count(),
                "resenas": Resena.objects.count(),
            },
            "usuarios_recientes": [
                {
                    "id": usuario.id,
                    "username": usuario.username,
                    "email": usuario.email,
                    "nombre": f"{usuario.first_name} {usuario.last_name}".strip(),
                    "is_staff": usuario.is_staff,
                }
                for usuario in usuarios
            ],
            "lugares_recientes": [
                {
                    "id": lugar.id,
                    "nombre": lugar.nombre,
                    "comuna": lugar.comuna,
                    "region": lugar.region,
                    "creado_por": lugar.creado_por.username if lugar.creado_por else "",
                }
                for lugar in lugares
            ],
        }
        return Response(data)


class UsuarioAdminViewSet(viewsets.ModelViewSet):
    serializer_class = UsuarioAdminSerializer
    permission_classes = [IsAdminUser]
    http_method_names = ["get", "patch", "put", "delete", "post"]

    def get_queryset(self):
        qs = User.objects.select_related("perfil").annotate(
            nombre_completo=Concat("first_name", Value(" "), "last_name")
        )
        texto = (self.request.query_params.get("q") or "").strip()
        if texto:
            qs = qs.filter(
                Q(username__icontains=texto)
                | Q(email__icontains=texto)
                | Q(first_name__icontains=texto)
                | Q(last_name__icontains=texto)
                | Q(nombre_completo__icontains=texto)
                | Q(perfil__rut__icontains=texto)
            )
        return qs.order_by("-date_joined")

    def destroy(self, request, *args, **kwargs):
        usuario = self.get_object()
        if usuario.pk == request.user.pk:
            return Response(
                {"error": "No puedes eliminar tu propia cuenta."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if usuario.is_superuser:
            return Response(
                {"error": "No se puede eliminar a un superusuario."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"], url_path="banear")
    def banear(self, request, pk=None):
        usuario = self.get_object()
        if usuario.pk == request.user.pk:
            return Response(
                {"error": "No puedes banear tu propia cuenta."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if usuario.is_superuser:
            return Response(
                {"error": "No se puede banear a un superusuario."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        motivo = (request.data.get("motivo") or "").strip()
        resena_id = request.data.get("resena_id")
        try:
            dias = int(request.data.get("dias") or 0)
        except (TypeError, ValueError):
            dias = 0

        if not motivo:
            return Response(
                {"error": "El motivo del baneo es obligatorio."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if dias < 1:
            return Response(
                {"error": "La cantidad de días debe ser mayor o igual a 1."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        perfil, _ = PerfilUsuario.objects.get_or_create(usuario=usuario)
        perfil.motivo_baneo = motivo
        perfil.baneado_hasta = timezone.now() + timedelta(days=dias)
        perfil.save(update_fields=["motivo_baneo", "baneado_hasta"])
        if resena_id:
            try:
                Resena.objects.filter(pk=int(resena_id), autor=usuario).delete()
            except (TypeError, ValueError):
                pass
        usuario.perfil = perfil
        serializer = self.get_serializer(usuario)
        return Response(serializer.data)

    @action(detail=True, methods=["post"], url_path="desbanear")
    def desbanear(self, request, pk=None):
        usuario = self.get_object()
        perfil, _ = PerfilUsuario.objects.get_or_create(usuario=usuario)
        perfil.baneado_hasta = None
        perfil.motivo_baneo = ""
        perfil.save(update_fields=["baneado_hasta", "motivo_baneo"])
        usuario.perfil = perfil
        serializer = self.get_serializer(usuario)
        return Response(serializer.data)


class ResenaAdminViewSet(
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    queryset = Resena.objects.all()
    permission_classes = [IsAdminUser]
    serializer_class = UsuarioAdminSerializer
    http_method_names = ["delete"]
